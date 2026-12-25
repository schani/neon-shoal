import { BufferAttribute, BufferGeometry, IndirectStorageBufferAttribute, Mesh, type PerspectiveCamera, type Scene, StorageInstancedBufferAttribute, type WebGPURenderer } from 'three/webgpu';
import type { RadianceVolume } from '../../gi/radianceVolume';
import { G } from '../../globals';
import { TextureArray } from '../../textures/textureArray';
import type { ContactShadows } from '../contact';
import type { View } from '../fleet';
import { type Avatar, type Clip, loadPeople, type PeopleAssets, picture } from './assets';
import { PAINTS, type PeopleBuffers, personMaterial, stampNode } from './material';
import { CHANNELS, Poser } from './poser';

export const CROWD_MAX = 480;
/** Height on screen, as a share of the picture, above which each level of detail is used. */
const LEVELS = [0.3, 0.1, 0.035, 0];
const TALL = 1.75;
/** Nobody is drawn smaller than this. */
const SPECK = 0.004;

/** Triangle ranges of one mesh, drawn for changing sets of people from one set of buffers. */
class Batch {
  readonly mesh: Mesh & { count: number };
  private readonly buckets: number[][];
  private readonly geometry: BufferGeometry;

  constructor(
    source: BufferGeometry,
    material: Mesh['material'],
    /** [first index, index count] per bucket. */
    private readonly ranges: readonly (readonly [number, number])[],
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
    this.buckets = ranges.map(() => []);
  }

  begin(): void {
    for (const b of this.buckets) b.length = 0;
  }

  add(bucket: number, person: number): void {
    if (this.ranges[bucket]![1]) this.buckets[bucket]!.push(person);
  }

  /** Lays the lists out from `cursor`; returns where they end. */
  end(cast: Uint32Array, args: Uint32Array, cursor: number): number {
    const offsets: number[] = [];
    this.buckets.forEach((b, i) => {
      if (!b.length) return;
      const slot = this.at + offsets.length;
      args.set([this.ranges[i]![1], b.length, this.ranges[i]![0], 0, cursor], slot * 5);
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
  private readonly cast = new StorageInstancedBufferAttribute(new Uint32Array(CROWD_MAX * 3), 1);
  private args!: IndirectStorageBufferAttribute;
  private solid!: Batch;
  private hair!: Batch;
  private readonly stamp = stampNode();

  constructor(
    private readonly renderer: WebGPURenderer,
    private readonly scene: Scene,
    private readonly gi: RadianceVolume,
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

  private async build(assets: PeopleAssets): Promise<void> {
    const { renderer, scene, gi } = this;
    const { avatars, vertices: v } = assets;
    const n = avatars.length;
    const color = new TextureArray(renderer, { label: 'people colour', kind: 'color', size: 1024, layers: n * 2 });
    const relief = new TextureArray(renderer, { label: 'people relief', kind: 'mask', size: 1024, layers: n * 2, planes: 3 });
    const extra = new TextureArray(renderer, { label: 'people hair', kind: 'color', size: 1024, layers: n, cutout: true });
    const pictures = avatars.flatMap(({ name }, i) => [
      color.load(i * 2, picture(name, 'body'), 20),
      relief.load(i * 2, picture(name, 'body.n'), 22),
      color.load(i * 2 + 1, picture(name, 'head'), 20),
      relief.load(i * 2 + 1, picture(name, 'head.n'), 22),
      ...(avatars[i]!.lods[0]!.hair[1] || avatars[i]!.hat ? [extra.load(i, picture(name, 'extra'), 21)] : []),
    ]);

    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(v.position, 4, true));
    g.setAttribute('normal', new BufferAttribute(v.normal, 4, true));
    g.setAttribute('uv', new BufferAttribute(v.uv, 2, true));
    g.setAttribute('rig', new BufferAttribute(v.rig, 3));
    g.setIndex(new BufferAttribute(assets.index, 1));
    const buckets = n * LEVELS.length;
    this.args = new IndirectStorageBufferAttribute(new Uint32Array(buckets * 2 * 5), 5);
    g.setIndirect(this.args);

    const poser = new Poser(renderer, assets, CROWD_MAX);
    const buffers: PeopleBuffers = { poser, cast: this.cast, paint: this.paintAttr, scale: assets.scale, stamp: this.stamp };
    const textures = { color, relief, extra };
    const ranges = avatars.flatMap((a) => a.lods);
    this.solid = new Batch(g, personMaterial(gi, buffers, textures, false), ranges.map((l) => l.solid), 0, 'people');
    this.hair = new Batch(g, personMaterial(gi, buffers, textures, true), ranges.map((l) => l.hair), buckets, 'people:hair');
    this.solid.mesh.castShadow = true;
    scene.add(this.solid.mesh, this.hair.mesh);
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
    this.solid.begin();
    this.hair.begin();
    const m = poser.motion;
    const eye = camera.position;
    const share = (TALL * camera.projectionMatrix.elements[5]!) / 2;
    for (let i = 0; i < count; i++) {
      const k = i * CHANNELS * 4;
      const [x, y, z] = [m[k]!, m[k + 1]!, m[k + 2]!];
      const here = m[k + 24]!;
      if (here < 0.02 || !view.sees(x, y + 1, z, 1.8)) continue;
      const d = Math.hypot(x - eye.x, y + 1 - eye.y, z - eye.z);
      const tall = share / Math.max(d, 0.1);
      if (tall < SPECK) continue;
      const level = LEVELS.findIndex((l) => tall > l);
      const bucket = m[k + 7]! * LEVELS.length + level;
      this.solid.add(bucket, i);
      this.hair.add(bucket, i);
      if (d < 120) contact.add(x, y, z, m[k + 3]!, 0.36, 0.4, 0.55 * here);
    }
    const cast = this.cast.array as Uint32Array;
    const args = this.args.array as Uint32Array;
    this.hair.end(cast, args, this.solid.end(cast, args, 0));
    this.cast.needsUpdate = true;
    this.args.needsUpdate = true;
  }
}
