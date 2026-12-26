import { BufferAttribute, BufferGeometry, type Color, IndirectStorageBufferAttribute, type Material, Mesh, type PerspectiveCamera, type Scene, StorageInstancedBufferAttribute, Vector3, Vector4, type WebGPURenderer } from 'three/webgpu';
import { uniformArray } from 'three/tsl';
import type { Fog } from '../../fog/fog';
import type { RadianceVolume } from '../../gi/radianceVolume';
import { G } from '../../globals';
import { LAYER_CASTER } from '../../layers';
import { lend } from '../../lend';
import { gpuDevice } from '../../materials/bake';
import { PictureQueue } from '../../textures/pictureQueue';
import { TextureArray } from '../../textures/textureArray';
import type { ContactShadows } from '../contact';
import type { View } from '../view';
import { type Avatar, type BodyData, type Clip, FITTED, GEAR, type Levels, loadPeople, type PeopleAssets, picture, type Range } from './assets';
import { FarCrowd, Guise, Tint } from './far';
import { BrollyWater } from './brollyWater';
import { ClosePictures, SHARED_AT } from './close';
import { DETAILED } from './lighting';
import { FABRICS, type Layer, Paint, PAINTS, type PeopleBuffers, personMaterial, SHARED, stampNode } from './material';
import { Footwork } from './footwork';
import { Legs } from './legs';
import { Poser } from './poser';
import type { Puppet } from './puppet';
import { Soles } from './soles';
import { LIMB_BONES, LIMBS, LIT, STUMP } from './techwear';
import { WALKERS, Walkers } from './walkers';

/** People with a part to play: vendors, residents, sailors, whoever sits down. They come before the walkers. */
export const CAST = 480;
/** Numbers fit 12 bits. */
const PEOPLE = CAST + WALKERS;
/** People drawn as meshes at once. */
const SLOTS = 1024;
/** Pixels of height above which each mesh is used, off by less than a pixel then. Smaller people are pictures. */
const LEVELS = [460, 280, 170, 95, 55, 28];
const LAST = LEVELS.length - 1;
/** At most this many of the finest. */
const HEROES = 4;
/** Triangles of the whole crowd, shadows included. In a throng simpler bodies begin nearer, at most this much. */
const BUDGET = 250_000;
const STRAIN = 1.3;
/** The mesh for somebody so tall, the second finest at best. */
const levelOf = (tall: number): number => {
  let l = 1;
  while (l < LAST && tall <= LEVELS[l]!) l++;
  return l;
};
/** A picture turns into a mesh only this much later than a mesh into a picture. */
const LATER = 1.15;
const TALL = 1.75;
/** Nobody is drawn smaller than this, in pixels. */
const SPECK = 2.5;
/** Walkers further from the camera than this are looked at in turns, half of them a frame: what they show, how finely and whether at all. Where they are is up to date. */
const TURNS = 30;
/** Whoever is looked at in every frame, and both halves of the others. */
const SETS = 3;
/** So many metres or radians in one frame are a jump, after which everybody is looked at. */
const JUMP = [2, 0.06] as const;
/** Pixels of height from which one sees the shade at somebody's feet. */
const SOLES = 40;
/** Metres around the camera within which people throw shadows: of lamps, and of the sun; and those outside the picture. */
const NEARBY = [15, 28] as const;
const UNSEEN = 9;
/** Nobody is drawn closer to the lens than this, and no clear umbrella, whose ribs would scratch the picture, closer than that. */
const TOUCH = 0.55;
const VEIL = 2;
/** Metres that the picture of a head is wide. */
const HEAD = 0.6;
/** List entries per mesh: body, hair and what they wear, once for the picture and once for shadows. */
const PARTS = 20;

/** Something worn or carried. */
export type Piece = (typeof FITTED)[number] | (typeof GEAR)[number] | 'clearCanopy' | 'clearCoat';
const CLEAR = new Set<Piece>(['clearCoat', 'clearCanopy']);
/** Those that differ from body to body. */
const FIT = new Set<Piece>([...FITTED, 'clearCoat']);

/** Too small to matter from the fourth mesh on. */
const SMALL = new Set<Piece>(['mask', 'phones', 'phone', 'glasses', 'cup', 'smoke', 'bowl', 'camera', 'monocle', 'wrist']);
/** So thin or so full of detail that little is left of them in simpler meshes. */
const FINE = new Set<Piece>([...SMALL, 'sling', 'pack', 'rucksack', 'daypack', 'gymsack', 'slab', 'plans', 'headset', 'spine', 'frame']);
/** Things too small to throw a shadow of their own, and sheets, whose shadows would fall on themselves. */
const SHADELESS = new Set<Piece>([...SMALL, 'cap', 'beanie', 'sling', 'straps', 'news', 'cover', 'visor', 'goggles', 'nightvision', 'respirator', 'rebreather', 'headset', 'collar', 'band', 'lightbar', 'beam']);
/** Hair stays under these. */
const HATS = new Set<Piece>(['cap', 'beanie', 'lightbar']);

/** Vertices of all bodies and belongings (position, normal, texture coordinates, bones) and their triangles. */
export interface BodyMesh {
  streams: readonly GPUBuffer[];
  index: GPUBuffer;
}

/** Bytes of finer bodies that a frame takes to the chip. */
const PIECE = 2 ** 21;

/** Triangle ranges of everything one material draws, one per level. */
class Ranges {
  readonly all: Range[] = [];
  private readonly first = new Map<string, number>();

  /** What several wear alike is there once. */
  put(name: string, levels: Levels): void {
    if (!levels.some((r) => r[1])) return;
    const same = this.all.findIndex((r) => r[0] === levels[0]![0] && r[1]);
    this.first.set(name, same < 0 ? this.all.length : same);
    if (same < 0) this.all.push(...levels);
  }

  /** Number of the finest level; none of what there is not. */
  of(name: string): number | undefined {
    return this.first.get(name);
  }
}

/** Triangle ranges of one mesh, drawn for changing sets of people from one set of buffers. */
class Batch {
  readonly mesh: Mesh & { count: number };
  triangles = 0;
  /** Per set. */
  private readonly buckets: readonly number[][][];
  /** Those with somebody in them. */
  private readonly used: readonly number[][] = Array.from({ length: SETS }, () => []);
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
    (material as Material).name ||= name;
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.userData.dynamic = true;
    this.buckets = this.used.map(() => ranges.all.map(() => []));
  }

  begin(set: number): void {
    const used = this.used[set]!;
    for (const b of used) this.buckets[set]![b]!.length = 0;
    used.length = 0;
  }

  add(set: number, bucket: number, who: number): void {
    if (!this.ranges.all[bucket]![1]) return;
    if (this.buckets[set]![bucket]!.push(who) === 1) this.used[set]!.push(bucket);
  }

  /** Lays the lists out from `cursor`; returns where they end. */
  end(cast: Uint32Array, args: IndirectStorageBufferAttribute, cursor: number): number {
    const offsets: number[] = [];
    this.triangles = 0;
    for (let set = 0; set < SETS; set++)
      for (const i of this.used[set]!) {
        // Drawn with an earlier set.
        if ((set > 0 && this.buckets[0]![i]!.length) || (set > 1 && this.buckets[1]![i]!.length)) continue;
        const slot = this.at + offsets.length;
        const [first, count, corner] = this.ranges.all[i]!;
        const from = cursor;
        for (let s = set; s < SETS; s++) {
          const b = this.buckets[s]![i]!;
          for (let k = 0; k < b.length; k++) cast[cursor++] = b[k]!;
        }
        args.array.set([count, cursor - from, first, corner, from], slot * 5);
        this.triangles += (count / 3) * (cursor - from);
        offsets.push(slot * 20);
      }
    this.geometry.indirectOffset = offsets;
    if (offsets.length) args.addUpdateRange(this.at * 5, offsets.length * 5);
    return cursor;
  }
}

/** One thing somebody has on: which batch draws it, its finest level, whether it may be left out at a distance, whether it throws a shadow. */
interface Part {
  layer: Layer;
  bucket: number;
  small: boolean;
  /** Simplified a step before the body is. */
  coarse: boolean;
  shade: boolean;
}

interface Outfit {
  avatar: number;
  parts: Part[];
  /** Without a clear umbrella. */
  unveiled: Part[];
  guise: number;
  tint: number;
}

/** How the crowd was drawn: people per mesh, finest first, then as pictures; triangles of meshes. */
export interface CrowdStats {
  levels: number[];
  pictures: number;
  triangles: number;
}

/**
 * Everyone on foot. Each frame: `begin`, `show` for each of the cast, `walk`, `end`.
 */
export class Crowd {
  /** Resolves when people can be drawn, with small pictures. */
  readonly ready: Promise<void>;
  /** Resolves when their meshes are in the scene, for shaders to be compiled. */
  readonly built: Promise<void>;
  readonly walkers = new Walkers();
  /** Whoever of the cast is on their feet. */
  readonly troupe = new Walkers(CAST);
  readonly stats: CrowdStats = { levels: LEVELS.map(() => 0), pictures: 0, triangles: 0 };
  /** Everybody there is; of these the first `early` are there from the start, and `known` by now. */
  avatars: readonly Avatar[] = [];
  early = 0;
  known = 0;
  clips: readonly Clip[] = [];
  private poser: Poser | null = null;
  private legs!: Legs;
  private gaits!: Legs;
  private far!: FarCrowd;
  private readonly paints = new Float32Array(PEOPLE * PAINTS * 4);
  private readonly paintAttr = new StorageInstancedBufferAttribute(this.paints, 4);
  private readonly cast = new StorageInstancedBufferAttribute(new Uint32Array(SLOTS * PARTS), 1);
  private readonly outfits: Outfit[] = [];
  private args!: IndirectStorageBufferAttribute;
  private ranges!: Record<Layer, Ranges>;
  private readonly batches = {} as Record<Layer | 'shadow' | 'locks', Batch>;
  private close!: ClosePictures;
  /** Pixels that a metre of the closest person with each body covers on the screen, since the last look. */
  private near = new Float32Array();
  /** How much taller than `LEVELS` somebody has to be for a detailed body. */
  private strain = 1;
  /** The finest mesh there is so far. */
  private finest = 0;
  /** One of `NEARBY`. */
  private nearby: number = NEARBY[0];
  private readonly stamp = stampNode();
  /** Slot of everybody drawn as a mesh, or -1. Slots are kept from frame to frame, so that motion is known. */
  private readonly slotOf = new Int16Array(PEOPLE).fill(-1);
  private readonly owner = new Int16Array(SLOTS).fill(-1);
  private readonly used = new Uint32Array(SLOTS);
  private readonly posed = new Uint32Array(SLOTS);
  private poses = 0;
  private high = 0;
  private frame = 0;
  /** The set in which whoever is looked at just now is drawn, the first of the two sets whose turn it is, and whether it is everybody's. */
  private set = 0;
  private turn = 1;
  private all = true;
  /** The cast of this frame, by number. */
  private readonly puppets: Puppet[] = [];
  /** Walkers who wait for their turn. */
  private readonly waits = new Uint8Array(WALKERS);
  /** Per set, whoever is drawn as a mesh, and the walkers with some shade at their feet. */
  private readonly held: readonly number[][] = Array.from({ length: SETS }, () => []);
  private readonly shaded: readonly number[][] = Array.from({ length: SETS }, () => []);
  private readonly levels: readonly number[][] = Array.from({ length: SETS }, () => LEVELS.map(() => 0));
  private readonly from = { eye: new Vector3(Infinity), way: new Vector3() };
  private readonly heroes: { who: number; tall: number; parts: readonly Part[] }[] = [];
  /** Pixels that a metre covers at a metre's distance. */
  private zoom = 1;
  private readonly eye = new Vector3();
  private readonly way = new Vector3();
  private view!: View;
  private contact!: ContactShadows;
  private water!: BrollyWater;
  private soles!: Soles;

  constructor(
    private readonly renderer: WebGPURenderer,
    private readonly scene: Scene,
    private readonly gi: RadianceVolume,
    private readonly fog: Fog,
  ) {
    const parts = loadPeople().then((a) => this.build(a));
    this.built = parts.then(() => {});
    this.ready = parts.then(({ dressed }) => dressed);
  }

  get loaded(): boolean {
    return this.poser !== null;
  }

  get motion(): Float32Array {
    return this.poser!.motion;
  }

  paint(person: number, slot: number, rgb: readonly number[], w = 0): void {
    const at = (person * PAINTS + slot) * 4;
    this.paints[at] = rgb[0]!;
    this.paints[at + 1] = rgb[1]!;
    this.paints[at + 2] = rgb[2]!;
    this.paints[at + 3] = w;
    this.paintAttr.addUpdateRange(at, 4);
    this.paintAttr.needsUpdate = true;
  }

  /** Who somebody is, and what they have on besides their own clothes; at most twelve pieces. What does not fit them is left out. */
  wear(person: number, avatar: number, pieces: readonly Piece[]): void {
    const { ranges } = this;
    const parts: Part[] = [];
    const add = (layer: Layer, name: string, more: Omit<Part, 'layer' | 'bucket'>): void => {
      const bucket = ranges[layer].of(name);
      if (bucket !== undefined) parts.push({ layer, bucket, ...more });
    };
    add('solid', `${avatar}`, { small: false, coarse: false, shade: true });
    add('cards', pieces.some((p) => HATS.has(p)) ? `under${avatar}` : `${avatar}`, { small: false, coarse: false, shade: true });
    for (const p of pieces) {
      if (p === 'raincoat' && pieces.includes('clearCoat')) continue;
      add(CLEAR.has(p) ? 'vinyl' : 'solid', FIT.has(p) ? `${p}${avatar}` : p, { small: SMALL.has(p), coarse: !FINE.has(p), shade: !SHADELESS.has(p) });
    }
    const guise = pieces.includes('umbrella') ? Guise.umbrella : Guise.plain;
    const tint = (pieces.includes('raincoat') ? Tint.coated : 0) + (pieces.includes('clearCanopy') ? Tint.clear : 0);
    const unveiled = pieces.includes('clearCanopy') ? parts.filter((p) => !(p.layer === 'vinyl' ? [ranges.vinyl.of('clearCanopy')] : [ranges.solid.of('umbrella'), ranges.solid.of('beam')]).includes(p.bucket)) : parts;
    this.outfits[person] = { avatar, parts, unveiled, guise, tint };
    const bits = (of: readonly Piece[]): number => of.reduce((sum, p, i) => sum + (pieces.includes(p) ? 1 << i : 0), 0);
    this.paint(person, Paint.worn, [bits(LIMBS), bits(LIT), this.avatars[avatar]?.sex === 'f' ? 1 : 0]);
  }

  private build(assets: PeopleAssets): { dressed: Promise<void> } {
    const { renderer, scene, gi, fog } = this;
    const { avatars, clips, gear, scale, size } = assets;
    const n = avatars.length;
    const close = (this.close = new ClosePictures(renderer, avatars));
    const color = new TextureArray(renderer, { label: 'people colour', kind: 'color', size: 512, layers: n * 2, counted: true });
    const relief = new TextureArray(renderer, { label: 'people relief', kind: 'mask', size: 256, layers: n * 2, planes: 3, bare: true, counted: true });
    const extra = new TextureArray(renderer, { label: 'people hair', kind: 'color', size: 256, layers: n, cutout: true, counted: true });
    const load = (from: number, to: number): Promise<void>[] =>
      avatars.slice(from, to).flatMap(({ name, cards }, k) => {
        const i = from + k;
        return [
          color.load(i * 2, picture(`cast/${name}.body`)),
          relief.load(i * 2, picture(`cast/${name}.body.n`)),
          color.load(i * 2 + 1, picture(`cast/${name}.head`)),
          relief.load(i * 2 + 1, picture(`cast/${name}.head.n`)),
          ...(cards ? [extra.load(i, picture(`cast/${name}.extra`))] : []),
        ];
      });
    const settled = (all: Promise<void>[]): Promise<unknown> => Promise.all(all.map((p) => p.catch((e: unknown) => console.warn(e))));
    const { soon } = assets;
    const pictures = settled([...close.shared(), ...load(0, soon)]);

    const g = new BufferGeometry();
    const { VERTEX, INDEX, COPY_DST } = GPUBufferUsage;
    const device = gpuDevice(renderer);
    const make = (count: number, stride: number, usage: number): GPUBuffer => device.createBuffer({ label: 'People', size: count * stride, usage: usage | COPY_DST });
    const mesh: BodyMesh = { streams: [8, 4, 4, 12].map((stride) => make(size.corners, stride, VERTEX)), index: make(size.indices, 2, INDEX) };
    /** Writes `PIECE` bytes at a time, or a little more. */
    function* fill({ streams, runs, index, first }: BodyData): Generator<void> {
      const parts: [to: GPUBuffer, at: number, data: ArrayBuffer, from: number, bytes: number][] = [];
      let from = 0;
      for (const [at, n] of runs) {
        streams.forEach((d, i) => {
          const b = mesh.streams[i]!;
          const each = b.size / size.corners;
          parts.push([b, at * each, d.buffer as ArrayBuffer, from * each, n * each]);
        });
        from += n;
      }
      parts.push([mesh.index, first * 2, index.buffer as ArrayBuffer, 0, index.byteLength]);
      let left = PIECE;
      for (const [to, at, data, from, bytes] of parts)
        for (let i = 0; i < bytes; i += PIECE) {
          const n = Math.min(PIECE, bytes - i);
          device.queue.writeBuffer(to, at + i, data, from + i, n);
          if ((left -= n) > 0) continue;
          left = PIECE;
          yield;
        }
    }
    for (const d of assets.mesh) for (const _ of fill(d));
    const stream = (name: string, a: BufferAttribute, i: number) => g.setAttribute(name, lend(renderer, a, mesh.streams[i]!));
    stream('position', new BufferAttribute(new Int16Array(4), 4, true), 0);
    stream('normal', new BufferAttribute(new Int8Array(4), 4, true), 1);
    stream('uv', new BufferAttribute(new Uint16Array(2), 2, true), 2);
    stream('rig', new BufferAttribute(new Uint32Array(3), 3), 3);
    g.setIndex(lend(renderer, new BufferAttribute(new Uint16Array(3), 1), mesh.index));
    const ranges: Record<Layer, Ranges> = { solid: new Ranges(), cards: new Ranges(), vinyl: new Ranges() };
    avatars.forEach((a, i) => {
      ranges.solid.put(`${i}`, a.lods.map((l) => l.solid));
      ranges.cards.put(`${i}`, a.lods.map((l) => l.hair));
      ranges.cards.put(`under${i}`, a.under);
      for (const f of FITTED) ranges.solid.put(`${f}${i}`, a.wear[f]);
      ranges.vinyl.put(`clearCoat${i}`, a.wear.raincoat);
    });
    for (const k of GEAR) ranges.solid.put(k, gear[k]);
    ranges.vinyl.put('clearCanopy', gear.canopy);
    this.args = new IndirectStorageBufferAttribute(new Uint32Array((Object.values(ranges).reduce((sum, r) => sum + r.all.length, 0) + ranges.solid.all.length + ranges.cards.all.length) * 5), 5);
    g.setIndirect(this.args);
    this.ranges = ranges;

    const work = new Footwork(assets);
    this.legs = new Legs(this.walkers, work);
    this.gaits = new Legs(this.troupe, work);
    const poser = new Poser(renderer, assets, SLOTS);
    this.water = new BrollyWater(scene, poser);
    this.soles = new Soles(scene, poser, avatars);
    const cloth = uniformArray(
      avatars.flatMap((a) =>
        a.cloth.flatMap((k, i) => {
          const [rough, down, threads, repeat] = FABRICS[k];
          return [new Vector4(SHARED.indexOf(k), a.span[i]! / repeat), new Vector4(rough, down, threads)];
        }),
      ),
    );
    const limbs = uniformArray(
      (['m', 'f'] as const).flatMap((sex) =>
        (['arm', 'leg'] as const).flatMap((k, i) => {
          const { bind } = avatars.find((a) => a.sex === sex)!;
          const [cut, wide] = STUMP[k];
          const [joint, end] = [0, 1].map((n) => new Vector3(...bind[LIMB_BONES[i * 2]! + n]!)) as [Vector3, Vector3];
          const way = end.sub(joint).normalize();
          return [new Vector4(...joint, wide), new Vector4(...way, cut)];
        }),
      ),
    );
    const buffers: PeopleBuffers = { poser, cast: this.cast, paint: this.paintAttr, shared: SHARED_AT, scale, stamp: this.stamp, cloth, limbs, close: close.places };
    const textures = { color, relief, extra, near: close };
    let first = 0;
    for (const layer of ['solid', 'cards', 'vinyl'] as const) {
      this.batches[layer] = new Batch(g, personMaterial(gi, fog, buffers, textures, layer), ranges[layer], first, `people:${layer}`);
      first += ranges[layer].all.length;
      scene.add(this.batches[layer].mesh);
    }
    for (const [name, layer] of [['shadow', 'solid'], ['locks', 'cards']] as const) {
      const { mesh } = (this.batches[name] = new Batch(g, this.batches[layer].mesh.material, ranges[layer], first, `people:${name}`));
      first += ranges[layer].all.length;
      mesh.castShadow = true;
      mesh.layers.set(LAYER_CASTER);
      scene.add(mesh);
    }
    const far = new FarCrowd(renderer, scene, gi, this.paintAttr, { avatars, soon, clips, gear, scale }, PEOPLE, SETS);
    const dressed = Promise.all([poser.ready, pictures]).then(async () => {
      await far.bake(poser, textures, mesh);
      this.far = far;
      this.avatars = avatars;
      this.early = this.known = soon;
      this.clips = clips;
      this.finest = assets.first;
      this.poser = poser;
      void PictureQueue.of(gpuDevice(renderer)).shown.then(assets.finer).then(async (d) => {
        for (const _ of fill(d)) await new Promise(requestAnimationFrame);
        this.finest = 0;
        await settled(load(soon, n));
        this.known = n;
      });
      this.near = new Float32Array(n);
      PictureQueue.of(gpuDevice(renderer)).each(() => {
        avatars.forEach(({ span }, i) => {
          const near = this.near[i]!;
          for (const t of [color, relief]) {
            t.see(i * 2, near * Math.max(...span));
            t.see(i * 2 + 1, near * HEAD);
          }
          extra.see(i, near * HEAD);
        });
        this.near.fill(0);
      });
    });
    return { dressed };
  }

  begin(camera: PerspectiveCamera, view: View, contact: ContactShadows): void {
    Object.assign(this, { view, contact });
    this.eye.copy(camera.position);
    this.nearby = NEARBY[Math.max(...(G.sunColor.value as Color).toArray()) > 0.05 ? 1 : 0];
    this.zoom = (camera.projectionMatrix.elements[5]! * this.renderer.domElement.height) / 2;
    this.frame++;
    const { from, eye, way } = this;
    camera.getWorldDirection(way);
    this.all = eye.distanceTo(from.eye) > JUMP[0] || way.angleTo(from.way) > JUMP[1];
    from.eye.copy(eye);
    from.way.copy(way);
    this.turn = 1 + (this.frame & 1);
    this.poses = this.heroes.length = this.puppets.length = this.troupe.high = 0;
    this.troupe.seen.fill(0);
    for (let set = 0; set < SETS; set++) {
      if (set && set !== this.turn && !this.all) continue;
      for (const b of Object.values(this.batches)) b.begin(set);
      this.far.begin(set);
      this.held[set]!.length = this.shaded[set]!.length = 0;
      this.levels[set]!.fill(0);
    }
    const load = this.stats.triangles / BUDGET;
    if (load > 1 || load < 0.8) this.strain = Math.min(STRAIN, Math.max(1, this.strain * Math.max(load, 0.1) ** 0.1));
  }

  /** One of the cast is there. */
  show(person: number, puppet: Puppet): void {
    this.puppets[person] = puppet;
    puppet.tell(this.troupe, person);
    this.troupe.high = person + 1;
  }

  /** Draws the cast. */
  private play(time: number): void {
    const { troupe, gaits, puppets, motion } = this;
    gaits.update(time, this.eye, this.zoom);
    this.set = 0;
    for (let person = 0; person < puppets.length; person++) {
      const puppet = puppets[person];
      if (!puppet) continue;
      const pinned = gaits.pinned[person];
      if (pinned) puppet.step = troupe.step[person]!;
      else troupe.step[person] = Math.max(0, puppet.step);
      const { x, y, z } = puppet;
      const slot = this.draw(person, x, y, z, puppet.yaw, puppet.speed, puppet.step, puppet.size, this.view.sees(x, y + 1, z, 1.6));
      if (slot < 0) continue;
      puppet.write(motion, slot);
      if (pinned) gaits.write(person, motion, slot);
    }
  }

  /** Moves everybody's legs and draws them. */
  walk(time: number): void {
    const { walkers: w, legs, clips, waits, eye, all, turn, motion } = this;
    const { seen, rows } = w;
    this.play(time);
    legs.update(time, eye, this.zoom);
    for (let k = 0; k < rows; k++) {
      const i = w.row(k);
      const set = 1 + (i & 1);
      const due = all || set === turn;
      if (!due && waits[i]) continue;
      const shown = seen[i]!;
      let far = false;
      if (shown) {
        const [x, y, z] = [w.x[i]!, w.y[i]!, w.z[i]!];
        const [ox, oy, oz] = [x - eye.x, y - eye.y, z - eye.z];
        far = due && !legs.pinned[i] && ox * ox + oy * oy + oz * oz > TURNS * TURNS;
        this.set = far ? set : 0;
        const slot = this.draw(CAST + i, x, y, z, w.yaw[i]!, w.speed[i]!, w.still[i]! > 0.6 ? -1 : w.step[i]!, w.gaits[i]!.size, shown === 2);
        if (slot >= 0) {
          w.write(i, motion, slot, clips, time);
          if (legs.pinned[i]) legs.write(i, motion, slot);
        }
      }
      waits[i] = far ? 1 : 0;
    }
    if (!all) this.carry(3 - turn, time);
  }

  /** Whoever's turn it is not goes on as they were. */
  private carry(set: number, time: number): void {
    const { walkers: w, clips, motion } = this;
    for (const who of this.held[set]!) {
      const slot = who >>> 12;
      this.used[slot] = this.frame;
      this.posed[this.poses++] = slot;
      w.carry((who & 4095) - CAST, motion, slot, clips, time);
    }
    for (const i of this.shaded[set]!) this.shade(w.x[i]!, w.y[i]!, w.z[i]!, w.yaw[i]!);
    this.far.carry(set, w, CAST);
  }

  /** What little light reaches the ground between somebody's feet. */
  private shade(x: number, y: number, z: number, yaw: number): void {
    this.contact.add(x, y, z, yaw, 0.36, 0.4, 0.55);
  }

  private draw(person: number, x: number, y: number, z: number, yaw: number, speed: number, step: number, size: number, seen: boolean): number {
    const { eye, strain, set } = this;
    const [ax, ay, az] = [x - eye.x, y + 1 - eye.y, z - eye.z];
    const aside = Math.sqrt(ax * ax + az * az);
    const d = Math.sqrt(aside * aside + ay * ay);
    const near = d < (seen ? this.nearby : UNSEEN);
    if (!seen && !near) return -1;
    const tall = (TALL * this.zoom) / Math.max(d, 0.1);
    if (tall < SPECK) return -1;
    const { avatar, parts, unveiled, guise, tint } = this.outfits[person]!;
    if (seen && tall > SOLES) {
      this.shade(x, y, z, yaw);
      if (set) this.shaded[set]!.push(person - CAST);
    }
    const held = this.slotOf[person]! >= 0;
    const slot = tall > LEVELS[LAST]! * Math.sqrt(strain) * (held ? 1 : LATER) ? this.claim(person) : -1;
    if (slot < 0) {
      this.far.add(set, true, person, avatar, guise, tint, x, y, z, yaw, step, size, speed);
      return -1;
    }
    if (!near && this.nearby > NEARBY[0]) this.far.add(set, false, person, avatar, guise, tint, x, y, z, yaw, step, size, speed);
    const who = person | (slot << 12);
    if (set) this.held[set]!.push(who);
    if (seen && !(aside < TOUCH && eye.y > y - 0.3 && eye.y < y + 2.3)) {
      if (tall > LEVELS[0]! && !this.finest) this.heroes.push({ who, tall, parts: aside < VEIL ? unveiled : parts });
      else this.dress(who, aside < VEIL ? unveiled : parts, Math.max(levelOf(tall / strain), this.finest));
    }
    if (seen) {
      this.close.see(avatar, d);
      if (guise === Guise.umbrella) this.water.add(slot, d);
      this.soles.add(slot, avatar, y, d);
      this.near[avatar] = Math.max(this.near[avatar]!, tall / TALL);
    }
    if (near) {
      const level = Math.max(d < 2 ? 1 : d < DETAILED ? 2 : d < UNSEEN ? 4 : LAST, this.finest);
      for (const p of parts) if (p.layer === 'solid' && p.shade) this.batches.shadow.add(set, p.bucket + level, who);
      if (d < DETAILED) for (const p of parts) if (p.layer === 'cards') this.batches.locks.add(set, p.bucket + level, who);
      if (d < NEARBY[0]) for (const { mesh } of d < DETAILED ? [this.batches.shadow, this.batches.locks] : [this.batches.shadow]) this.gi.lamps.shadows.stir(mesh, x, y + 1, z, 1.2);
    }
    return slot;
  }

  private dress(who: number, parts: readonly Part[], level: number): void {
    this.levels[this.set]![level]!++;
    for (const p of parts) if (!p.small || level < 3) this.batches[p.layer].add(this.set, p.bucket + (level === 2 && p.coarse ? 3 : level), who);
  }

  private claim(person: number): number {
    let slot = this.slotOf[person]!;
    const fresh = slot < 0;
    if (fresh) {
      slot = this.owner.indexOf(-1);
      if (slot < 0) return -1;
      this.owner[slot] = person;
      this.slotOf[person] = slot;
      this.high = Math.max(this.high, slot + 1);
    }
    this.used[slot] = this.frame;
    this.posed[this.poses++] = fresh ? (slot | 0x80000000) >>> 0 : slot;
    return slot;
  }

  end(): void {
    const { batches, heroes, stats } = this;
    this.set = 0;
    heroes.sort((a, b) => b.tall - a.tall).forEach(({ who, parts }, i) => this.dress(who, parts, i < HEROES ? 0 : 1));
    for (let s = 0; s < this.high; s++) {
      if (this.owner[s]! < 0 || this.used[s] === this.frame) continue;
      this.slotOf[this.owner[s]!] = -1;
      this.owner[s] = -1;
    }
    while (this.high && this.owner[this.high - 1]! < 0) this.high--;
    this.close.update();
    this.water.end();
    this.soles.end();
    this.poser!.update(this.posed, this.poses, this.high);
    this.stamp.value = G.frame.value + 1;
    const all = Object.values(batches);
    this.args.clearUpdateRanges();
    const count = all.reduce((cursor, b) => b.end(this.cast.array as Uint32Array, this.args, cursor), 0);
    this.cast.clearUpdateRanges();
    this.cast.addUpdateRange(0, count);
    this.cast.needsUpdate = true;
    this.args.needsUpdate = true;
    stats.pictures = this.far.end();
    stats.levels = LEVELS.map((_, l) => this.levels.reduce((sum, set) => sum + set[l]!, 0));
    stats.triangles = all.reduce((sum, b) => sum + b.triangles, 0);
  }
}
