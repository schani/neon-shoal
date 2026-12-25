import { BufferAttribute, BufferGeometry, IndirectStorageBufferAttribute, Mesh, type PerspectiveCamera, type Scene, StorageInstancedBufferAttribute, type WebGPURenderer } from 'three/webgpu';
import type { Fog } from '../../fog/fog';
import type { RadianceVolume } from '../../gi/radianceVolume';
import { G } from '../../globals';
import { TextureArray } from '../../textures/textureArray';
import type { ContactShadows } from '../contact';
import type { View } from '../fleet';
import { type Avatar, type Clip, FITTED, GEAR, type Levels, loadPeople, type PeopleAssets, picture } from './assets';
import { type Layer, PAINTS, type PeopleBuffers, personMaterial, SHARED, stampNode } from './material';
import { CHANNELS, Poser } from './poser';

export const CROWD_MAX = 480;
/** Height on screen, as a share of the picture, above which each level of detail is used. */
const LEVELS = [0.3, 0.1, 0.035, 0];
const TALL = 1.75;
/** Nobody is drawn smaller than this. */
const SPECK = 0.004;
/** Metres around the camera within which people out of the picture still throw shadows into it. */
const NEARBY = 14;
/** Nobody is drawn closer to the lens than this. */
const TOUCH = 0.55;
/** List entries per person: body, hair and what they wear. */
const PARTS = 9;

/** Something worn or carried. The clear ones are see-through twins. */
export type Piece = (typeof FITTED)[number] | (typeof GEAR)[number] | 'clearHood' | 'clearCanopy';
const CLEAR = new Set<Piece>(['clearHood', 'clearCanopy']);
/** Those that differ from body to body. */
const FIT = new Set<Piece>([...FITTED, 'clearHood']);

/** Bucket numbers and triangle ranges of everything one material draws. */
class Ranges {
  readonly all: (readonly [number, number])[] = [];
  private readonly first = new Map<string, number>();

  put(name: string, levels: Levels): void {
    this.first.set(name, this.all.length);
    this.all.push(...levels);
  }

  bucket(name: string, level: number): number {
    return this.first.get(name)! + level;
  }
}

/** Triangle ranges of one mesh, drawn for changing sets of people from one set of buffers. */
class Batch {
  readonly mesh: Mesh & { count: number };
  private readonly buckets: number[][];
  private readonly geometry: BufferGeometry;

  constructor(
    source: BufferGeometry,
    material: Mesh['material'],
    private readonly ranges: Ranges,
    /** Where this batch's draws start in the shared argument buffer. */
    private readonly at: number,
    name: string,
  ) {
    this.geometry = new BufferGeometry();
    for (const [k, a] of Object.entries(source.attributes)) this.geometry.setAttribute(k, a);
    this.geometry.setIndex(source.index);
    this.geometry.setIndirect(source.indirect, []);
    this.mesh = Object.assign(new Mesh(this.geometry, material), { count: 1 });
    this.mesh.name = name;
    this.mesh.frustumCulled = false;
    this.mesh.userData.dynamic = true;
    this.buckets = ranges.all.map(() => []);
  }

  begin(): void {
    for (const b of this.buckets) b.length = 0;
  }

  add(name: string, level: number, person: number): void {
    const bucket = this.ranges.bucket(name, level);
    if (this.ranges.all[bucket]![1]) this.buckets[bucket]!.push(person);
  }

  /** Lays the lists out from `cursor`; returns where they end. */
  end(cast: Uint32Array, args: Uint32Array, cursor: number): number {
    const offsets: number[] = [];
    this.buckets.forEach((b, i) => {
      if (!b.length) return;
      const slot = this.at + offsets.length;
      args.set([this.ranges.all[i]![1], b.length, this.ranges.all[i]![0], 0, cursor], slot * 5);
      offsets.push(slot * 20);
      for (const p of b) cast[cursor++] = p;
    });
    this.geometry.indirectOffset = offsets;
    return cursor;
  }
}

/** Everyone on foot. Write `poser.motion` and `paint`, then `update`. */
export class Crowd {
  /** Resolves when people can be drawn, with small pictures. */
  readonly ready: Promise<void>;
  avatars: readonly Avatar[] = [];
  clips: readonly Clip[] = [];
  private poser: Poser | null = null;
  private readonly paints = new Float32Array(CROWD_MAX * PAINTS * 4);
  private readonly paintAttr = new StorageInstancedBufferAttribute(this.paints, 4);
  private readonly cast = new StorageInstancedBufferAttribute(new Uint32Array(CROWD_MAX * PARTS), 1);
  private readonly worn: (readonly Piece[])[] = [];
  private args!: IndirectStorageBufferAttribute;
  private readonly batches = {} as Record<Layer, Batch>;
  private readonly stamp = stampNode();

  constructor(
    private readonly renderer: WebGPURenderer,
    private readonly scene: Scene,
    private readonly gi: RadianceVolume,
    private readonly fog: Fog,
  ) {
    this.ready = loadPeople().then((a) => this.build(a));
  }

  get loaded(): boolean {
    return this.poser !== null;
  }

  get motion(): Float32Array {
    return this.poser!.motion;
  }

  paint(person: number, slot: number, rgb: readonly number[], w = 0): void {
    this.paints.set([rgb[0]!, rgb[1]!, rgb[2]!, w], (person * PAINTS + slot) * 4);
    this.paintAttr.needsUpdate = true;
  }

  /** What somebody has on besides their own clothes; at most seven pieces. */
  wear(person: number, pieces: readonly Piece[]): void {
    this.worn[person] = pieces;
  }

  private async build(assets: PeopleAssets): Promise<void> {
    const { renderer, scene, gi, fog } = this;
    const { avatars, vertices: v } = assets;
    const n = avatars.length;
    const color = new TextureArray(renderer, { label: 'people colour', kind: 'color', size: 1024, layers: n * 2 });
    const relief = new TextureArray(renderer, { label: 'people relief', kind: 'mask', size: 1024, layers: n * 2 + SHARED.length, planes: 3 });
    const extra = new TextureArray(renderer, { label: 'people hair', kind: 'color', size: 1024, layers: n, cutout: true });
    const pictures = [
      ...SHARED.map((name, i) => relief.load(n * 2 + i, picture(`${name}.n`), 23)),
      ...avatars.flatMap(({ name, hat, lods }, i) => [
        color.load(i * 2, picture(`${name}.body`), 20),
        relief.load(i * 2, picture(`${name}.body.n`), 22),
        color.load(i * 2 + 1, picture(`${name}.head`), 20),
        relief.load(i * 2 + 1, picture(`${name}.head.n`), 22),
        ...(lods[0]!.hair[1] || hat ? [extra.load(i, picture(`${name}.extra`), 21)] : []),
      ]),
    ];

    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(v.position, 4, true));
    g.setAttribute('normal', new BufferAttribute(v.normal, 4, true));
    g.setAttribute('uv', new BufferAttribute(v.uv, 2, true));
    g.setAttribute('rig', new BufferAttribute(v.rig, 3));
    g.setIndex(new BufferAttribute(assets.index, 1));
    const ranges: Record<Layer, Ranges> = { solid: new Ranges(), cards: new Ranges(), vinyl: new Ranges() };
    avatars.forEach((a, i) => {
      ranges.solid.put(`${i}`, a.lods.map((l) => l.solid));
      ranges.cards.put(`${i}`, a.lods.map((l) => l.hair));
      for (const f of FITTED) ranges.solid.put(`${f}${i}`, a.wear[f]);
      ranges.vinyl.put(`clearHood${i}`, a.wear.hood);
    });
    for (const k of GEAR) ranges.solid.put(k, assets.gear[k]);
    ranges.vinyl.put('clearCanopy', assets.gear.canopy);
    this.args = new IndirectStorageBufferAttribute(new Uint32Array(Object.values(ranges).reduce((sum, r) => sum + r.all.length, 0) * 5), 5);
    g.setIndirect(this.args);

    const poser = new Poser(renderer, assets, CROWD_MAX);
    const buffers: PeopleBuffers = { poser, cast: this.cast, paint: this.paintAttr, shared: n * 2, scale: assets.scale, stamp: this.stamp };
    const textures = { color, relief, extra };
    let first = 0;
    for (const layer of ['solid', 'cards', 'vinyl'] as const) {
      this.batches[layer] = new Batch(g, personMaterial(gi, fog, buffers, textures, layer), ranges[layer], first, `people:${layer}`);
      first += ranges[layer].all.length;
      scene.add(this.batches[layer].mesh);
    }
    this.batches.solid.mesh.castShadow = true;
    await Promise.all([poser.ready, ...pictures]);
    this.avatars = avatars;
    this.clips = assets.clips;
    this.poser = poser;
  }

  /** Pose and draw the first `count` people. */
  update(count: number, camera: PerspectiveCamera, view: View, contact: ContactShadows): void {
    const { poser } = this;
    if (!poser) return;
    poser.update(count);
    this.stamp.value = G.frame.value + 1;
    const { solid, cards, vinyl } = this.batches;
    const order = [solid, cards, vinyl];
    for (const b of order) b.begin();
    const m = poser.motion;
    const eye = camera.position;
    const share = (TALL * camera.projectionMatrix.elements[5]!) / 2;
    for (let i = 0; i < count; i++) {
      const k = i * CHANNELS * 4;
      const [x, y, z] = [m[k]!, m[k + 1]!, m[k + 2]!];
      const here = m[k + 24]!;
      if (here < 0.02) continue;
      const aside = Math.hypot(x - eye.x, z - eye.z);
      const d = Math.hypot(aside, y + 1 - eye.y);
      if (aside < TOUCH && eye.y > y - 0.3 && eye.y < y + 2.3) continue;
      const seen = view.sees(x, y + 1, z, 1.8);
      if (!seen && d > NEARBY) continue;
      const tall = share / Math.max(d, 0.1);
      if (tall < SPECK) continue;
      const level = seen ? LEVELS.findIndex((l) => tall > l) : 2;
      const avatar = m[k + 7]!;
      solid.add(`${avatar}`, level, i);
      cards.add(`${avatar}`, level, i);
      for (const p of this.worn[i] ?? []) {
        (CLEAR.has(p) ? vinyl : solid).add(FIT.has(p) ? `${p}${avatar}` : p, level, i);
      }
      if (seen && d < 120) contact.add(x, y, z, m[k + 3]!, 0.36, 0.4, 0.55 * here);
    }
    const cast = this.cast.array as Uint32Array;
    const args = this.args.array as Uint32Array;
    order.reduce((cursor, b) => b.end(cast, args, cursor), 0);
    this.cast.needsUpdate = true;
    this.args.needsUpdate = true;
  }
}
