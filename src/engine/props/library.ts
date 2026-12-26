import { BufferAttribute, DataUtils, StorageBufferAttribute, type WebGPURenderer } from 'three/webgpu';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { download } from '../download';
import { lend } from '../lend';
import { gpuDevice } from '../materials/bake';
import { PASSABLE, PictureQueue } from '../textures/pictureQueue';
import { Places } from '../textures/places';
import { TextureArray } from '../textures/textureArray';
import { CATALOG, type PropName } from './catalog';
import data from './library.json';

/** Vertices, indices, deviation in metres, encoded bytes of both. */
type Level = readonly [vertices: number, indices: number, error: number, vertexBytes: number, indexBytes: number];
interface Model {
  hash: string;
  /** Lowest corner and size. */
  box: readonly number[];
  /** Lowest texture coordinate and span. */
  uv: readonly number[];
  radius: number;
  solid?: readonly Level[];
  cut?: readonly Level[];
}
interface Layer {
  key: string;
  /** Pixels that its full picture is wide. */
  size: number;
  /** Linear colour of the paint that a tint replaces. */
  paint?: readonly number[];
  /** Linear light colour at glow 1. */
  lamp?: readonly number[];
}
interface Library {
  solid: readonly Layer[];
  cut: readonly Layer[];
  models: Readonly<Partial<Record<PropName, Model>>>;
}

const LIBRARY = data as unknown as Library;
const ROOT = `${import.meta.env.BASE_URL}assets/props`;
export const STREAMS = ['solid', 'cut'] as const;
export type PropStream = (typeof STREAMS)[number];
export const LEVELS = 4;
/** vec4s per model in the model table. */
export const MODEL_STRIDE = 5;
/** Levels from this one on, and always the last, come in the first file (see pack in tools/assets/props/lods.mjs). */
const EARLY = 2;
/** The second file is fetched when a model is this large on the screen, in times of where its levels are needed. */
const SOON = 0.6;
const PARALLEL = 6;
/** Pixels that every picture has at least, and those of the closest ones, and how many of these there are. */
const COARSE = 256;
const FINE = 1024;
const CLOSE = { solid: 12, cut: 4 } as const;

export const NAMES = Object.keys(CATALOG) as PropName[];
export const MODEL_ID = Object.fromEntries(NAMES.map((n, i) => [n, i])) as Record<PropName, number>;

/** One indexed draw: a level of one stream of one model. */
interface Draw {
  model: number;
  first: number;
  count: number;
  /** The first of its vertices, from which its indices count. */
  vertex: number;
}

/** A layer on a model. */
interface Use {
  model: number;
  /** Metres that its picture is wide. */
  width: number;
  /** Pixels per metre above which the model does without it. */
  most: number;
}

interface Slot {
  level: Level;
  stream: PropStream;
  vertex: number;
  index: number;
}

/** Picture arrays of one stream and size. Masks are half as wide. */
export interface Maps {
  color: TextureArray;
  normal: TextureArray;
  mask: TextureArray;
}

const half = DataUtils.toHalfFloat;
/** Marks a slice among the large ones, see `layers`. */
const LARGE = 256;

/**
 * Geometry and pictures of every scanned model, in a few shared buffers. A model is fetched the first time it is asked for:
 * coarse levels and small pictures first, then the fine levels. The closest get their full pictures.
 */
export class PropLibrary {
  /** Packed vertices as uvec4 (see tools/assets/props/lods.mjs). */
  readonly vertices: Record<PropStream, BufferAttribute>;
  readonly indices: Record<PropStream, BufferAttribute>;
  private readonly buffers: Record<PropStream, { vertex: GPUBuffer; index: GPUBuffer }>;
  private readonly device: GPUDevice;
  readonly draws: Record<PropStream, Draw[]> = { solid: [], cut: [] };
  /**
   * Per model: box low + radius; box size + first level that can be drawn; uv range;
   * pixels per metre below which each level will do; first draw and levels by stream.
   */
  readonly models: StorageBufferAttribute;
  /** Per layer: slice | large << 8 once it has one, paint as rgb10 of square roots, lamp as two halves + one. Solid layers first, then cut ones. */
  readonly layers: StorageBufferAttribute;
  /** Index of the first cut layer. */
  readonly cutLayers = LIBRARY.solid.length;
  readonly maps: Record<PropStream, { large: Maps; small: Maps }>;
  /** Called whenever another level of some model can be drawn. */
  onLoad: () => void = () => {};
  /** Files asked for and not yet in. */
  private pending = 0;
  /** Models without their fine levels so far, how to fetch those, and from how many pixels per metre on they are needed. */
  private readonly finer = new Map<number, { fetch(): void; from: number }>();

  private readonly table = new Float32Array(NAMES.length * MODEL_STRIDE * 4);
  private readonly slots = new Map<number, Slot[]>();
  /** Where the small pictures of each layer are. */
  private readonly slices: { stream: PropStream; slice: number; key: string; size: number }[] = [];
  private readonly taken = { solid: 0, cut: 0 };
  /** Pixels that each is wide on the screen. */
  private readonly needs: Record<PropStream, Float32Array>;
  private readonly places: Record<PropStream, Places>;
  private readonly wanted = new Set<number>();
  private readonly pictures = new Map<number, Promise<unknown>>();
  /** Where each layer is to be seen. */
  private readonly uses = new Map<number, Use[]>();
  /** How far each model goes from its origin, metres. */
  readonly reach = new Float32Array(NAMES.length);
  /** Pixels that a metre of each model covers on the screen, in its largest copy. */
  readonly near = new Float32Array(NAMES.length);
  private readonly queue: { url: string; model: number; late: boolean; done(data: Promise<ArrayBuffer>): void }[] = [];
  private active = 0;
  private settled: (() => void)[] = [];

  constructor(renderer: WebGPURenderer) {
    const total = { solid: [0, 0], cut: [0, 0] };
    const bits = new Uint32Array(this.table.buffer);
    NAMES.forEach((name, id) => {
      const at = id * MODEL_STRIDE * 4;
      const m = LIBRARY.models[name];
      this.table[at + 7] = LEVELS;
      if (!m) return;
      this.reach[id] = m.radius + Math.hypot(...[0, 1, 2].map((k) => m.box[k]! + m.box[k + 3]! / 2));
      this.table.set([m.box[0]!, m.box[1]!, m.box[2]!, m.radius, m.box[3]!, m.box[4]!, m.box[5]!, LEVELS, ...m.uv], at);
      const slots: Slot[] = [];
      STREAMS.forEach((stream, s) => {
        const levels = m[stream] ?? [];
        bits[at + 16 + s * 2] = this.draws[stream].length;
        bits[at + 17 + s * 2] = levels.length;
        for (const level of levels) {
          const [vertex, index] = total[stream] as [number, number];
          slots.push({ level, stream, vertex, index });
          this.draws[stream].push({ model: id, first: index, count: level[1], vertex });
          // Copies to the GPU start at every fourth byte.
          total[stream] = [vertex + level[0], index + level[1] + (level[1] % 2)];
        }
      });
      for (let l = 0; l < LEVELS; l++) this.table[at + 12 + l] = threshold(m, l);
      this.slots.set(id, slots);
    });
    const device = (this.device = gpuDevice(renderer));
    const { VERTEX, INDEX, COPY_DST } = GPUBufferUsage;
    const buffers = (stream: PropStream) => ({
      vertex: device.createBuffer({ label: `Prop vertices, ${stream}`, size: Math.max(1, total[stream][0]!) * 16, usage: VERTEX | COPY_DST }),
      index: device.createBuffer({ label: `Prop indices, ${stream}`, size: Math.max(2, total[stream][1]!) * 2, usage: INDEX | COPY_DST }),
    });
    this.buffers = { solid: buffers('solid'), cut: buffers('cut') };
    const { solid: s, cut: c } = this.buffers;
    const vertices = (b: GPUBuffer) => lend(renderer, new BufferAttribute(new Uint32Array(4), 4), b);
    const indices = (b: GPUBuffer) => lend(renderer, new BufferAttribute(new Uint16Array(1), 1), b);
    this.vertices = { solid: vertices(s.vertex), cut: vertices(c.vertex) };
    this.indices = { solid: indices(s.index), cut: indices(c.index) };
    this.models = new StorageBufferAttribute(this.table, 4);

    const { solid, cut } = LIBRARY;
    const sizes = (label: string, count: number, large: number, cutout: boolean) => ({
      large: maps(renderer, `${label} close by`, FINE, large, { cutout }),
      small: maps(renderer, label, COARSE, count, { cutout, bare: true, fixed: true }),
    });
    this.maps = { solid: sizes('Prop', solid.length, CLOSE.solid, false), cut: sizes('Prop cut-out', cut.length, CLOSE.cut, true) };
    const all = [...solid, ...cut];
    const layers = new Uint32Array(all.length * 4);
    all.forEach((l, i) => {
      const stream = i < solid.length ? 'solid' : 'cut';
      this.slices.push({ stream, slice: 0, key: l.key, size: l.size });
      const [r = 1, g = 1, b = 1] = (l.paint ?? []).map((c) => Math.sqrt(c));
      const [x = 0, y = 0, z = 0] = l.lamp ?? [];
      const byte = (c: number) => Math.round(Math.min(1, c) * 1023);
      layers.set([0, byte(r) | (byte(g) << 10) | (byte(b) << 20), half(x) | (half(y) << 16), half(z)], i * 4);
    });
    this.layers = new StorageBufferAttribute(layers, 4);
    this.needs = { solid: new Float32Array(solid.length), cut: new Float32Array(cut.length) };
    const places = (stream: PropStream, first: number) =>
      new Places(
        CLOSE[stream],
        COARSE,
        (i, at) => this.fill(this.maps[stream].large, at, first + i, false),
        (i, at) => this.show(first + i, at < 0 ? this.slices[first + i]!.slice : at | LARGE),
      );
    this.places = { solid: places('solid', 0), cut: places('cut', this.cutLayers) };
  }

  /** Models or pictures that show are still on their way. */
  get loading(): boolean {
    return this.pending > 0 || PictureQueue.of(this.device).loading;
  }

  /** Resolves when everything asked for so far is in. */
  settle(): Promise<void> {
    return this.pending ? new Promise((done) => this.settled.push(done)) : Promise.resolve();
  }

  /** Fetch a model unless that is under way or done. */
  want(id: number): void {
    if (this.wanted.has(id)) return;
    this.wanted.add(id);
    const m = LIBRARY.models[NAMES[id]!];
    if (!m) return;
    const slots = this.slots.get(id)!;
    const late = (stream: PropStream): number => Math.max(0, Math.min(EARLY, (m[stream]?.length ?? 1) - 1));
    const fine = slots.filter((s) => m[s.stream]!.indexOf(s.level) < late(s.stream));
    const file = `${ROOT}/m/${NAMES[id]!}.${m.hash}`;
    const ready = (level: number) => {
      this.table[id * MODEL_STRIDE * 4 + 7] = level;
      this.models.addUpdateRange(id * MODEL_STRIDE * 4, MODEL_STRIDE * 4);
      this.models.needsUpdate = true;
    };
    /** Bring in some levels; those from `first` on can be drawn then. Fine ones come `after` the others. */
    const load = async (url: string, levels: readonly Slot[], first: number, after?: Promise<void>): Promise<void> => {
      this.pending++;
      try {
        await Promise.all([this.fetch(url, id, !!after).then((bytes) => this.decode(id, bytes, levels)), after]);
        ready(first);
      } finally {
        if (--this.pending === 0) for (const done of this.settled.splice(0)) done();
      }
    };
    const shown = load(`${file}.bin`, slots.filter((s) => !fine.includes(s)), Math.max(...STREAMS.map(late)));
    shown.then(() => this.onLoad(), (e: unknown) => {
      console.warn(e);
      this.finer.delete(id);
      this.wanted.delete(id);
    });
    if (!fine.length) return;
    const fetch = () => void load(`${file}.fine.bin`, fine, 0, shown).catch((e: unknown) => console.warn(e));
    this.finer.set(id, { fetch, from: this.table[id * MODEL_STRIDE * 4 + 12 + Math.max(...STREAMS.map(late))]! });
  }

  /** Fetch the fine levels that are needed soon and, when nothing else is on its way, the next that might be. */
  private refine(): void {
    const { finer, near } = this;
    const { opening } = PictureQueue.of(this.device);
    const want = [...finer].filter(([id, f]) => near[id]! > f.from * (opening ? PASSABLE : SOON));
    if (!want.length && finer.size && !this.pending && !opening) want.push([...finer].reduce((a, b) => (near[b[0]]! > near[a[0]]! ? b : a)));
    for (const [id, f] of want) {
      finer.delete(id);
      f.fetch();
    }
  }

  /** Unpack levels into the shared buffers. Resolves when their pictures are in. */
  private async decode(id: number, file: ArrayBuffer, slots: readonly Slot[]): Promise<void> {
    const m = LIBRARY.models[NAMES[id]!]!;
    const layers = new Set<number>();
    let at = 0;
    for (const { level, stream, vertex, index } of slots) {
      const [n, count, , vertexBytes, indexBytes] = level;
      if (!count) continue;
      const packed = new Uint32Array(n * 4);
      MeshoptDecoder.decodeVertexBuffer(new Uint8Array(packed.buffer), n, 16, new Uint8Array(file, at, vertexBytes));
      const even = new Uint16Array(count + (count % 2));
      const small = even.subarray(0, count);
      MeshoptDecoder.decodeIndexBuffer(new Uint8Array(even.buffer, 0, count * 2), count, 2, new Uint8Array(file, at + vertexBytes, indexBytes));
      at += vertexBytes + indexBytes;
      const first = stream === 'cut' ? this.cutLayers : 0;
      const here = new Set<number>();
      for (let i = 0; i < n; i++) if (((packed[i * 4 + 1]! >>> 26) & 7) !== GLASS) here.add(first + ((packed[i * 4 + 1]! >>> 16) & 1023));
      const nr = m[stream]!.indexOf(level);
      const most = nr ? this.table[id * MODEL_STRIDE * 4 + 12 + nr]! : Infinity;
      for (const layer of here) {
        const uses = this.uses.get(layer) ?? [];
        this.uses.set(layer, uses);
        const known = uses.find((u) => u.model === id);
        if (known) known.most = Math.max(known.most, most);
        else uses.push({ model: id, width: widthOf(m, packed, small, layer - first), most });
        layers.add(layer);
      }
      const { queue } = this.device;
      queue.writeBuffer(this.buffers[stream].vertex, vertex * 16, packed);
      queue.writeBuffer(this.buffers[stream].index, index * 2, even);
    }
    await Promise.all([...layers].map((l) => this.paint(l)));
  }

  /** Resolves when the pictures of a layer are in. */
  private paint(layer: number): Promise<unknown> {
    let shown = this.pictures.get(layer);
    if (!shown) {
      const place = this.slices[layer]!;
      this.show(layer, (place.slice = this.taken[place.stream]++));
      shown = this.fill(this.maps[place.stream].small, place.slice, layer, true).catch((e: unknown) => console.warn(e));
      this.pictures.set(layer, shown);
    }
    return shown;
  }

  /** Load a layer's pictures into a slice. */
  private fill({ color, normal, mask }: Maps, slice: number, layer: number, small: boolean): Promise<unknown> {
    const load = (t: TextureArray, k: string) => {
      const file = `${ROOT}/t/${this.slices[layer]!.key}.${k}`;
      return t.load(slice, small ? { small: `${file}.s.avif`, full: `${file}.avif` } : { full: `${file}.avif`, meanwhile: COARSE }, this.pixels(layer));
    };
    return Promise.all([load(color, 'c'), load(normal, 'n'), load(mask, 'm')]);
  }

  private show(layer: number, where: number): void {
    this.layers.array[layer * 4] = where;
    this.layers.addUpdateRange(layer * 4, 1);
    this.layers.needsUpdate = true;
  }

  /** `near` has changed: tell the arrays how large their pictures are. */
  look(): void {
    const { needs } = this;
    for (const layer of this.pictures.keys()) {
      const { stream, slice, size } = this.slices[layer]!;
      const width = this.pixels(layer);
      if (size > COARSE) needs[stream][layer - (stream === 'cut' ? this.cutLayers : 0)] = width;
      const { color, normal, mask } = this.maps[stream].small;
      for (const t of [color, normal, mask]) t.see(slice, width);
    }
    for (const stream of STREAMS) {
      const { color, normal, mask } = this.maps[stream].large;
      this.places[stream].update(needs[stream]).forEach((i, at) => {
        if (i >= 0) for (const t of [color, normal, mask]) t.see(at, needs[stream][i]!);
      });
    }
    this.refine();
  }

  /** Pixels that a layer's pictures are wide on the screen. */
  private pixels(layer: number): number {
    return this.uses.get(layer)!.reduce((most, u) => Math.max(most, Math.min(this.near[u.model]!, u.most) * u.width), 0);
  }

  private fetch(url: string, model: number, late: boolean): Promise<ArrayBuffer> {
    return new Promise((done) => {
      this.queue.push({ url, model, late, done });
      this.pump();
    });
  }

  private pump(): void {
    while (this.active < PARALLEL && this.queue.length) {
      // Coarse levels first, then what is largest on the screen.
      const rank = ({ late, model }: (typeof this.queue)[number]) => (late ? 0 : 1e9) + this.near[model]!;
      const job = this.queue.reduce((a, b) => (rank(b) > rank(a) ? b : a));
      this.queue.splice(this.queue.indexOf(job), 1);
      this.active++;
      job.done(
        Promise.all([download(job.url, (r) => r.arrayBuffer()), MeshoptDecoder.ready])
          .then(([data]) => data)
          .finally(() => {
            this.active--;
            this.pump();
          }),
      );
    }
  }
}

/** A level will do once its deviation is below a pixel, or below three where its triangles are only a few pixels large. */
function threshold(m: Model, level: number): number {
  const streams = STREAMS.flatMap((s) => (m[s] ? [m[s]] : []));
  if (streams.every((s) => s.length <= level)) return 0;
  const at = streams.map((s) => s[Math.min(level, s.length - 1)]!);
  const triangles = at.reduce((s, l) => s + l[1] / 3, 0);
  const error = Math.max(1e-5, ...at.map((l) => l[2]));
  return Math.max(0.9 / error, Math.min(3 / error, (2.1 * Math.sqrt(triangles)) / m.radius));
}

/** Kind of a vertex that needs no pictures. */
const GLASS = 1;

/** Metres that the picture of a layer is wide on a model, on average. */
function widthOf({ box, uv }: Model, vertices: Uint32Array, index: Uint16Array, layer: number): number {
  const at = (v: number, k: number): number => ((vertices[v * 4 + (k >> 1)]! >>> ((k & 1) * 16)) & 0xffff) / 65535;
  let area = 0;
  let share = 0;
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i]!, index[i + 1]!, index[i + 2]!];
    if (((vertices[a * 4 + 1]! >>> 16) & 1023) !== layer) continue;
    const side = (v: number, k: number, size: number): number => (at(v, k) - at(a, k)) * size;
    const p = [0, 1, 2].map((k) => side(b, k, box[k + 3]!)) as [number, number, number];
    const q = [0, 1, 2].map((k) => side(c, k, box[k + 3]!)) as [number, number, number];
    area += Math.hypot(p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]);
    share += Math.abs(side(b, 6, uv[2]!) * side(c, 7, uv[3]!) - side(c, 6, uv[2]!) * side(b, 7, uv[3]!));
  }
  return Math.sqrt(area / Math.max(share, 1e-9));
}

function maps(renderer: WebGPURenderer, label: string, size: number, count: number, { cutout = false, bare = false, fixed = false } = {}): Maps {
  const layers = Math.max(1, count);
  return {
    color: new TextureArray(renderer, { label: `${label} colour`, kind: 'color', size, layers, cutout, bare, fixed, counted: true, grows: true }),
    normal: new TextureArray(renderer, { label: `${label} normal`, kind: 'normal', size, layers, planes: 2, bare: true, fixed, counted: true, grows: true }),
    mask: new TextureArray(renderer, { label: `${label} mask`, kind: 'mask', size: size / 2, layers, planes: 4, bare: true, fixed, counted: true, grows: true }),
  };
}
