import { Box3, BufferAttribute, BufferGeometry, Frustum, IndirectStorageBufferAttribute, Matrix4, Mesh, type NodeMaterial, type Scene, Sphere, Vector3, WebGPUCoordinateSystem, type WebGPURenderer } from 'three/webgpu';
import { castsShadow, type MeshChunk, type Stream, STREAMS } from '../geometry/meshWriter';
import { CHUNK_VERTICES } from '../geometry/portions';
import { LAYER_REFLECT } from '../layers';
import { lend } from '../lend';
import { gpuDevice } from '../materials/bake';
import type { PartAnim } from '../materials/partAnim';
import { FAR, MID } from '../materials/wgsl/textured';
import type { Sight } from '../textures/sight';
import { ALL_LEVELS, boundsOf, type Clusters, cluster, CLUSTER_WORDS, type Draw, DRAWS, ERRORS, FREE, place, type Point, TOLERANCE } from './clusters';
import type { DepthGrid } from './depthGrid';
import { GrowBuffer } from './growBuffer';
import { Heap } from './heap';
import type { LodAnswer, LodRequest } from './lod.worker';
import { ARGS, copyShader, pickShader, ROWS, VIEW_BYTES } from './pick.wgsl';
import type { SceneView, ViewKind, Views } from './views';

type Chunks = Partial<Record<Stream, MeshChunk>>;

/** Vertex attributes: name, type, items, normalized. */
const LAYOUT = [
  ['position', Float32Array, 3, false],
  ['uv', Float32Array, 2, false],
  ['normal', Int8Array, 4, true],
  ['tint', Uint8Array, 4, true],
  ['data', Uint8Array, 4, true],
  ['part', Uint32Array, 1, false],
] as const;

const mask = (test: (s: Stream) => boolean): number => STREAMS.reduce((m, s, i) => m | (test(s) ? (1 << i) | (1 << (i + STREAMS.length)) : 0), 0);
const ONE_SIDED = mask((s) => s === 'core' || s === 'detail' || s === 'decal');
/**
 * What a view draws, by how many pixels a level may be off, the smallest cluster radius it draws, in pixels, and beyond how many metres it draws
 * what is textured as `mid` and as `far`. Without `bands` all that is solid goes to `near`.
 */
const KINDS: Record<ViewKind, { streams: number; oneSided: number; tolerance: number; least: number; bands?: readonly [number, number] }> = {
  main: { streams: mask(() => true), oneSided: ONE_SIDED, tolerance: TOLERANCE, least: 0.4, bands: [MID, FAR] },
  shadow: { streams: mask(castsShadow), oneSided: 0, tolerance: 1, least: 0.7 },
  mirror: { streams: mask((s) => s !== 'detail'), oneSided: ONE_SIDED, tolerance: 1.5, least: 1.5, bands: [-1e6, -1e6] },
};
const CASTING: readonly Draw[] = ['near', 'foliage'];
const MIRRORED: readonly Draw[] = ['far', 'made', 'foliage', 'decal', 'holo'];
/** Blended, so its triangles keep their order. */
const STABLE = STREAMS.indexOf('decal');
/** Streams whose triangles stand where their positions say, once all parts have arrived. Leaves sway. */
const STILL = mask((s) => s !== 'foliage' && s !== 'decal');
/** Simplified in the background; the others look the same at every level. */
const SOLID = ['core', 'detail'] as const;
/** Where decal kinds start among surface ids. */
export const FIRST_DECAL = 128;
/** Before anything is picked: each row of the copying dispatch is 256 clusters. */
const NOTHING = new Uint32Array(ROWS);
NOTHING.set([256, 0, 1]);
/** Level errors of a unit that waits for its levels. */
const NEVER = [1e9, 1e9, 1e9, 1e9];

interface Range {
  start: number;
  size: number;
}

interface Unit {
  /** Row in the unit table. */
  row: number;
  hash: number;
  vertices: Range;
  /** First vertex of each stream. */
  bases: number[];
  /** In shorts. */
  indices: Range[];
  /** Clusters of all levels, then those of the finest one until the others are there. */
  clusters: Range[];
  fine: Uint32Array;
  /** In triangles, of the stable stream. */
  slots: Range;
  /** Triangles per stream at the finest level. */
  triangles: number[];
  /** Surface ids on it, and decal kinds from `FIRST_DECAL` on. */
  mats: Uint8Array;
  /** Lowest and highest corner of each of them. */
  boxes: Float32Array;
}

/**
 * The still city on the GPU: all units (rooms, mostly) share one set of vertex and index buffers, and every view takes one indirect
 * call for each of `DRAWS`. Before a view, compute shaders pick its clusters and list their indices (pick.wgsl.ts).
 * An edit uploads its own units and nothing else.
 */
export class CityGeometry {
  readonly meshes: Mesh[];
  private readonly device: GPUDevice;
  private readonly units = new Map<number, Unit>();
  /** Units that the GPU's largest buffers have no room for. */
  private readonly left = new Set<number>();
  private readonly rows = new Heap();
  private readonly vertexHeap = new Heap();
  private readonly indexHeap = new Heap();
  private readonly clusterHeap = new Heap();
  private readonly slotHeap = new Heap();
  private readonly spheres: number[] = [];
  private readonly near = new Float32Array(256);
  private readonly vertexBuffers: GrowBuffer[];
  private readonly shorts: GrowBuffer;
  private readonly clusters: GrowBuffer;
  private readonly unitTable: GrowBuffer;
  private readonly picked: GrowBuffer;
  private readonly drawn: GrowBuffer;
  /** See `ROWS`. */
  private readonly rowArgs: GPUBuffer;
  private readonly args: GPUBuffer;
  private readonly view: GPUBuffer;
  private readonly viewData = new ArrayBuffer(VIEW_BYTES);
  private readonly argData = new Uint32Array(DRAWS.length * ARGS);
  private readonly triangles = STREAMS.map(() => 0);
  private readonly box = new Box3();
  private readonly frustum = new Frustum();
  private readonly pick: GPUComputePipeline;
  private readonly copy: GPUComputePipeline;
  private groups: [GPUBindGroup, GPUBindGroup] | null = null;
  private stale = true;
  private readonly workers: Worker[];
  private turn = 0;

  constructor(
    renderer: WebGPURenderer,
    scene: Scene,
    materials: Record<Draw, NodeMaterial>,
    views: Views,
    private readonly depths: DepthGrid,
    private readonly anim: PartAnim,
  ) {
    const device = (this.device = gpuDevice(renderer));
    const { VERTEX, INDEX, STORAGE, INDIRECT, UNIFORM, COPY_DST, COPY_SRC } = GPUBufferUsage;
    const grow = (label: string, usage: number, size: number): GrowBuffer => {
      const b = new GrowBuffer(device, `City ${label}`, usage, size);
      b.onGrow = () => (this.groups = null);
      return b;
    };
    const follow = <T extends BufferAttribute>(attribute: T, b: GrowBuffer): T => {
      b.onGrow = () => {
        this.groups = null;
        lend(renderer, attribute, b.buffer);
      };
      return lend(renderer, attribute, b.buffer);
    };
    this.vertexBuffers = LAYOUT.map(([name, type, items]) => grow(name, name === 'position' ? VERTEX | STORAGE : VERTEX, (1 << 20) * items * type.BYTES_PER_ELEMENT));
    this.shorts = grow('index store', STORAGE, 1 << 22);
    this.clusters = grow('clusters', STORAGE, 1 << 20);
    this.unitTable = grow('units', STORAGE, 1 << 17);
    this.picked = grow('picked', STORAGE, 1 << 18);
    this.drawn = grow('indices', STORAGE | INDEX, 1 << 22);
    this.view = device.createBuffer({ label: 'City view', size: VIEW_BYTES, usage: UNIFORM | COPY_DST });
    this.args = device.createBuffer({ label: 'City draws', size: this.argData.byteLength, usage: STORAGE | INDIRECT | COPY_DST | COPY_SRC });
    this.rowArgs = device.createBuffer({ label: 'City rows', size: NOTHING.byteLength, usage: STORAGE | INDIRECT | COPY_DST });

    const attributes = LAYOUT.map(([name, type, items, normalized], i) => [name, follow(new BufferAttribute(new type(items), items, normalized), this.vertexBuffers[i]!)] as const);
    const index = follow(new BufferAttribute(new Uint32Array(3), 1), this.drawn);
    const indirect = lend(renderer, new IndirectStorageBufferAttribute(this.argData, 1), this.args);
    this.meshes = DRAWS.map((d, i) => {
      const g = new BufferGeometry();
      for (const [name, a] of attributes) g.setAttribute(name, a);
      g.setIndex(index);
      g.setIndirect(indirect, i * ARGS * 4);
      g.boundingSphere = new Sphere();
      g.boundingBox = this.box;
      const mesh = new Mesh(g, materials[d]);
      mesh.name = `city:${d}`;
      mesh.renderOrder = d === 'decal' ? 1 : 0;
      mesh.frustumCulled = false;
      mesh.castShadow = CASTING.includes(d);
      mesh.receiveShadow = d !== 'holo';
      if (MIRRORED.includes(d)) mesh.layers.enable(LAYER_REFLECT);
      scene.add(mesh);
      return mesh;
    });

    const pipeline = (label: string, code: string): GPUComputePipeline => device.createComputePipeline({ label, layout: 'auto', compute: { module: device.createShaderModule({ label, code }) } });
    this.pick = pipeline('City pick', pickShader);
    this.copy = pipeline('City copy', copyShader);
    views.each((v) => this.prepare(v));
    this.workers = Array.from({ length: Math.min(4, Math.max(1, navigator.hardwareConcurrency >> 2)) }, () => {
      const w = new Worker(new URL('./lod.worker.ts', import.meta.url), { type: 'module' });
      w.onmessage = ({ data }: MessageEvent<LodAnswer>) => this.adopt(data);
      return w;
    });
  }

  /** Replace what a unit draws; null removes it. Takes the arrays over. Returns whether anything changed. */
  set(id: number, chunks: Chunks | null): boolean {
    this.left.delete(id);
    const old = this.units.get(id);
    const parts = STREAMS.map((s) => chunks?.[s]);
    const empty = parts.every((c) => !c);
    if (empty) {
      if (old) this.remove(id, old);
      return !!old;
    }
    const hash = hashOf(parts);
    if (old?.hash === hash) return false;
    parts.forEach((c, i) => {
      if (c && c.vertices > CHUNK_VERTICES) throw new Error(`city: ${c.vertices} vertices in one ${STREAMS[i]} chunk`);
    });
    if (old) this.remove(id, old);

    const count = parts.reduce((n, c) => n + (c?.vertices ?? 0), 0);
    const triangles = parts.map((c) => (c?.index.length ?? 0) / 3);
    if (!this.fits(count, sum(triangles) * 3 + STREAMS.length, sum(triangles))) {
      this.left.add(id);
      return true;
    }
    const { centre, radius } = boundsOf(chunks!);
    const row = this.rows.claim(1);
    const vertices = claim(this.vertexHeap, count);
    const slots = claim(this.slotHeap, triangles[STABLE]!);
    const bases: number[] = [];
    parts.reduce((v, c, i) => (bases[i] = v) + (c?.vertices ?? 0), vertices.start);
    LAYOUT.forEach(([name], a) => parts.forEach((c, i) => c && this.vertexBuffers[a]!.write(bases[i]! * STRIDES[a]!, c[name])));

    const unit: Unit = { row, hash, vertices, bases, indices: [], clusters: [], fine: NONE, slots, triangles, ...matsOf(parts) };
    const rows = STREAMS.map((s, i) => {
      const c = parts[i];
      if (!c) return NONE;
      const solid = isSolid(s);
      return this.lay(unit, i, solid ? 0 : ALL_LEVELS, cluster(c, c.index, s, centre, solid));
    });
    this.list(unit, join(rows.filter((_, i) => !isSolid(STREAMS[i]!))));
    unit.fine = join(rows.filter((_, i) => isSolid(STREAMS[i]!)));
    this.list(unit, levelled(unit.fine, ALL_LEVELS));
    this.describe(row, centre, radius, NEVER);
    this.units.set(id, unit);
    triangles.forEach((n, i) => (this.triangles[i]! += n));
    this.stale = true;
    this.refine(id, hash, centre, chunks!);
    return true;
  }

  /** Pixels that a metre covers on the screen at the closest spot of each surface id or decal kind (from `FIRST_DECAL` on). */
  measure(sight: Sight): Float32Array {
    const { near, spheres } = this;
    near.fill(0);
    for (const { row, mats, boxes } of this.units.values()) {
      const most = sight.scale(spheres[row * 4]!, spheres[row * 4 + 1]!, spheres[row * 4 + 2]!, spheres[row * 4 + 3]!);
      mats.forEach((m, i) => {
        if (near[m]! < most) near[m] = Math.max(near[m]!, sight.box(boxes, i * 6));
      });
    }
    return near;
  }

  /** Hands out six numbers per material of every unit: the lowest corner of what is made of it, and the highest. */
  boxes(each: (boxes: Float32Array) => void): void {
    for (const u of this.units.values()) each(u.boxes);
  }

  /** Part of the city stays undrawn, because the GPU cannot hold more. */
  get full(): boolean {
    return this.left.size > 0;
  }

  /** Whether the GPU can hold this much more: `indices` stored, `triangles` drawn at the finest level. */
  private fits(vertices: number, indices: number, triangles: number): boolean {
    return (
      this.vertexBuffers.every((b, i) => (this.vertexHeap.high + vertices) * STRIDES[i]! <= b.limit) &&
      (this.indexHeap.high + indices) * 2 <= this.shorts.limit &&
      (this.most + triangles) * 12 <= this.drawn.limit
    );
  }

  /** Triangles that a view may draw, those of the stable stream at their slots. */
  private get most(): number {
    return sum(this.triangles) - this.triangles[STABLE]! + this.slotHeap.high;
  }

  private remove(id: number, u: Unit): void {
    this.depths.forget();
    this.units.delete(id);
    for (const c of u.clusters) this.unlist(c);
    this.spheres[u.row * 4 + 3] = -1;
    this.rows.release(u.row, 1);
    this.vertexHeap.release(u.vertices.start, u.vertices.size);
    for (const i of u.indices) this.indexHeap.release(i.start, i.size);
    this.slotHeap.release(u.slots.start, u.slots.size);
    u.triangles.forEach((n, i) => (this.triangles[i]! -= n));
    this.stale = true;
  }

  /** Store the indices of one stream of a unit. Returns its rows. */
  private lay(unit: Unit, stream: number, levels: number, { index, rows }: Clusters): Uint32Array {
    const range = claim(this.indexHeap, index.length);
    unit.indices.push(range);
    this.shorts.write(range.start * 2, index);
    return place(rows, unit.row, levels, range.start, unit.bases[stream]!, stream === STABLE ? unit.slots.start : 0);
  }

  private list(unit: Unit, rows: Uint32Array): void {
    const range = claim(this.clusterHeap, rows.length / CLUSTER_WORDS);
    unit.clusters.push(range);
    this.clusters.write(range.start * CLUSTER_WORDS * 4, rows);
  }

  private unlist({ start, size }: Range): void {
    this.clusters.write(start * CLUSTER_WORDS * 4, new Uint32Array(size * CLUSTER_WORDS).fill(FREE));
    this.clusterHeap.release(start, size);
  }

  private describe(row: number, centre: Point, radius: number, errors: readonly number[]): void {
    this.spheres.splice(row * 4, 4, ...centre, radius);
    this.unitTable.write(row * 32, new Float32Array([...centre, radius, ...errors]));
  }

  /** Ask a worker for coarser levels. The chunks go with the request. */
  private refine(id: number, hash: number, centre: Point, chunks: Chunks): void {
    const solids: LodRequest['solids'] = {};
    const buffers: ArrayBufferLike[] = [];
    for (const s of SOLID) {
      const c = chunks[s];
      if (!c) continue;
      const { vertices, position, normal, tint, data, index } = c;
      solids[s] = { vertices, position, normal, tint, data, index };
      buffers.push(position.buffer, normal.buffer, tint.buffer, data.buffer, index.buffer);
    }
    if (buffers.length) this.workers[this.turn++ % this.workers.length]?.postMessage({ id, hash, centre, solids } satisfies LodRequest, buffers as ArrayBuffer[]);
  }

  /** Coarser levels have come. */
  private adopt({ id, hash, levels }: LodAnswer): void {
    const unit = this.units.get(id);
    // A unit that changed and changed back has asked twice.
    if (unit?.hash !== hash || !unit.fine.length) return;
    const indices = SOLID.flatMap((s) => levels[s] ?? []).reduce((n, c) => n + (c?.index.length ?? 0), 0);
    if (!this.fits(0, indices, 0)) return;
    const rows: Uint32Array[] = [];
    let finest = 0;
    for (const s of SOLID) {
      const list = levels[s];
      if (!list) continue;
      // A level that is missing is drawn with the one before it.
      const spans: { clusters: Clusters | null; levels: number }[] = [{ clusters: null, levels: 1 }];
      list.forEach((clusters, i) => (clusters ? spans.push({ clusters, levels: 2 << i }) : (spans.at(-1)!.levels |= 2 << i)));
      finest = spans[0]!.levels;
      const at = STREAMS.indexOf(s);
      rows.push(levelled(unit.fine.filter((_, i) => ((unit.fine[i - (i % CLUSTER_WORDS)]! >>> 21) & 7) % STREAMS.length === at), finest));
      for (const { clusters, levels: mask } of spans) if (clusters) rows.push(this.lay(unit, at, mask, clusters));
    }
    this.unlist(unit.clusters.pop()!);
    unit.fine = NONE;
    this.list(unit, join(rows));
    const [x, y, z, r] = this.spheres.slice(unit.row * 4, unit.row * 4 + 4) as [number, number, number, number];
    this.describe(unit.row, [x, y, z], r, ERRORS);
    this.stale = true;
  }

  /** Bring buffers, draw arguments and bounds up to date with the units. */
  private settle(): void {
    this.stale = false;
    for (const b of [...this.vertexBuffers, this.shorts, this.clusters, this.unitTable]) b.flush();
    DRAWS.forEach((d, i) => this.argData.set([d === 'decal' ? this.slotHeap.high * 3 : 0, 1, 0, 0, 0], i * ARGS));
    this.drawn.reserve(this.most * 12);
    this.picked.reserve(this.clusterHeap.high * 4);
    this.box.makeEmpty();
    for (let i = 0; i < this.spheres.length; i += 4) {
      const [x, y, z, r] = [this.spheres[i]!, this.spheres[i + 1]!, this.spheres[i + 2]!, this.spheres[i + 3]!];
      if (r > 0) this.box.expandByPoint(corner.set(x - r, y - r, z - r)).expandByPoint(corner.set(x + r, y + r, z + r));
    }
    for (const m of this.meshes) this.box.getBoundingSphere(m.geometry.boundingSphere!);
  }

  /** List what one view sees, ahead of its draws. */
  private prepare(view: SceneView): void {
    if (this.stale) this.settle();
    const { device } = this;
    const { camera } = view;
    const kind = KINDS[view.kind];
    const f = new Float32Array(this.viewData);
    const u = new Uint32Array(this.viewData);
    this.frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), WebGPUCoordinateSystem);
    this.frustum.planes.forEach(({ normal: n, constant }, i) => {
      f[i * 4] = n.x;
      f[i * 4 + 1] = n.y;
      f[i * 4 + 2] = n.z;
      f[i * 4 + 3] = constant;
    });
    const eye = camera.matrixWorld.elements;
    f[24] = eye[12]!;
    f[25] = eye[13]!;
    f[26] = eye[14]!;
    f[27] = view.zoom;
    u[28] = view.ortho ? 1 : 0;
    u[29] = kind.streams;
    u[30] = kind.oneSided;
    u[31] = this.clusterHeap.high;
    // The main view is scaled up over time, and its scale changes with the load: levels must not.
    f[32] = kind.tolerance * view.loose * (view.kind === 'main' ? view.scale : 1);
    f[33] = kind.least * view.loose;
    this.depths.lens.toArray(f, 36);
    this.depths.was.toArray(f, 40);
    matrix.toArray(f, 56);
    f[72] = view.width;
    f[73] = view.height;
    u[74] = this.anim.still ? STILL : 0;
    u[75] = kind.bands ? 0 : 1;
    f.set(kind.bands ?? [0, 0], 76);
    u[78] = this.slotHeap.high * 3;
    device.queue.writeBuffer(this.view, 0, this.viewData);
    device.queue.writeBuffer(this.args, 0, this.argData);
    device.queue.writeBuffer(this.rowArgs, 0, NOTHING);
    if (!this.clusterHeap.high) return;

    const [pick, copy] = (this.groups ??= this.bind());
    const encoder = device.createCommandEncoder({ label: 'City view' });
    if (this.slotHeap.high) encoder.clearBuffer(this.drawn.buffer, 0, this.slotHeap.high * 12);
    const pass = encoder.beginComputePass({ label: 'City view' });
    pass.setPipeline(this.pick);
    pass.setBindGroup(0, pick);
    pass.dispatchWorkgroups(Math.ceil(this.clusterHeap.high / 64));
    pass.setPipeline(this.copy);
    pass.setBindGroup(0, copy);
    pass.dispatchWorkgroupsIndirect(this.rowArgs, 0);
    pass.end();
    device.queue.submit([encoder.finish()]);
  }

  private bind(): [GPUBindGroup, GPUBindGroup] {
    const group = (pipeline: GPUComputePipeline, ...buffers: GPUBuffer[]): GPUBindGroup =>
      this.device.createBindGroup({ layout: pipeline.getBindGroupLayout(0), entries: buffers.map((buffer, binding) => ({ binding, resource: { buffer } })) });
    return [
      group(this.pick, this.view, this.unitTable.buffer, this.clusters.buffer, this.rowArgs, this.picked.buffer, this.depths.buffer),
      group(this.copy, this.view, this.clusters.buffer, this.rowArgs, this.picked.buffer, this.shorts.buffer, this.vertexBuffers[0]!.buffer, this.args, this.drawn.buffer),
    ];
  }
}

/** Bytes per vertex and attribute. */
const STRIDES = LAYOUT.map(([, type, items]) => type.BYTES_PER_ELEMENT * items);
const NONE = new Uint32Array(0);
const sum = (list: readonly number[]): number => list.reduce((a, b) => a + b, 0);
const isSolid = (s: Stream): boolean => (SOLID as readonly Stream[]).includes(s);
const claim = (heap: Heap, size: number): Range => ({ start: heap.claim(size), size });

export function matsOf(parts: readonly (MeshChunk | undefined)[]): Pick<Unit, 'mats' | 'boxes'> {
  const places = new Int16Array(256).fill(-1);
  const mats: number[] = [];
  const boxes: number[] = [];
  parts.forEach((c, i) =>
    c?.data.forEach((word, v) => {
      const m = (word & 255) + (i === STABLE ? FIRST_DECAL : 0);
      if (places[m]! < 0) {
        places[m] = mats.push(m) - 1;
        boxes.push(Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity);
      }
      const at = places[m]! * 6;
      for (let k = 0; k < 3; k++) {
        const p = c.position[v * 3 + k]!;
        if (p < boxes[at + k]!) boxes[at + k] = p;
        if (p > boxes[at + k + 3]!) boxes[at + k + 3] = p;
      }
    }),
  );
  return { mats: Uint8Array.from(mats), boxes: Float32Array.from(boxes) };
}

/** Rows with their levels filled in, as a copy. */
const levelled = (rows: Uint32Array, levels: number): Uint32Array => rows.map((v, i) => (i % CLUSTER_WORDS ? v : (v | (levels << 16)) >>> 0));

function join(parts: readonly Uint32Array[]): Uint32Array {
  const out = new Uint32Array(parts.reduce((n, p) => n + p.length, 0));
  parts.reduce((at, p) => (out.set(p, at), at + p.length), 0);
  return out;
}

/** 53 bits over everything a unit's chunks hold. */
function hashOf(parts: readonly (MeshChunk | undefined)[]): number {
  let a = 0x811c9dc5;
  let b = 0x1b873593;
  for (const c of parts) {
    a = Math.imul(a ^ (c?.vertices ?? 0), 0x01000193);
    if (!c) continue;
    for (const array of [c.position, c.uv, c.normal, c.tint, c.data, c.part, c.index]) {
      const words = new Uint32Array(array.buffer, array.byteOffset, array.byteLength >> 2);
      for (let i = 0; i < words.length; i++) {
        a = Math.imul(a ^ words[i]!, 0x01000193);
        b = Math.imul(b ^ (words[i]! + (b >>> 15)), 0x5bd1e995);
      }
    }
  }
  return (a >>> 0) * 0x200000 + ((b >>> 0) & 0x1fffff);
}

const matrix = new Matrix4();
const corner = new Vector3();
