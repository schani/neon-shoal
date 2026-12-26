import { type PerspectiveCamera, StorageBufferAttribute, type Texture, type Vector3, type WebGPURenderer } from 'three/webgpu';
import { cameraPosition, float, storage, texture, uint, uniform, vec2, vec3 } from 'three/tsl';
import { RectAreaLightTexturesLib } from 'three/addons/lights/RectAreaLightTexturesLib.js';
import type { Emitter } from '../geometry/meshWriter';
import { VOX_MIN, VOX_X, VOX_Y, VOX_Z, VOXEL } from '../gi/grid';
import type { VoxelField } from '../gi/voxelField';
import { G } from '../globals';
import { partSeed, wakeAt } from '../materials/partAnim';
import type { N } from '../nodes';
import { gatherLamps, shineLamps } from './deferred.wgsl';
import { airLamps, bounceLamps, cloudLamps, LAMP_STRIDE, MAX_LIGHTS, MAX_MOVING, MAX_SHADOWS, seaStreaks, SHADOW_BASE, SHADOW_STRIDE, surfaceLamps } from './lamps.wgsl';
import { LampShadows } from './lampShadows';
import { boost, heirs, type Light, LIFT, luxAt, NIT, sound } from './light';
import { type Box, LightGrid, type Point } from './lightGrid';
import { Veils } from './veils';

const KIND = { point: 0, spot: 1, rect: 2, tube: 3 } as const;
/** Metres within which a surface looks at every lamp it may. */
const FULL = 28;
/** Lamps for what is not lit from the gathered picture. */
const FEW = 5;
/** Lux that nobody notices on a face. */
const DIM = 2;
/** Metres by which signs, awnings and pipes stand out from the walls. */
const OVERHANG = 6;
/** A frame gives a millisecond to so many lamps on their way to new cells, and this many at most: a house moves hundreds, a new town thousands. */
const A_MS = 150;
const RUSH = 24;
/** A town with more lamps than there is room for ranks them by distance, in rings of so many metres, */
const RING = 4;
const RINGS = 256;
/** every so many frames, and then lets so many change places. */
const TERM = 8;
const SWAPS = 32;
const ltc = RectAreaLightTexturesLib.init() as unknown as { LTC_HALF_1: Texture; LTC_HALF_2: Texture };

/** What a surface tells the lamps about itself. World space; `view` points at the eye. */
interface LampSurface {
  position: N;
  normal: N;
  view: N;
  rough: N;
  f0: N;
  /** Light wrapped around and let through: cloth, paper, leaves, skin. */
  soft?: N;
  /** 0..2: how much grazing light small crevices let pass; 1 is open. */
  open?: N;
}

/** What people have and buildings lack. All three may vary per pixel. */
export interface Body {
  /** How far each colour spreads under the surface, 0..1; zero for anything but skin, about (1, 0.36, 0.2) for skin. */
  flesh: N;
  /** 1 where the surface is hair: highlights stretch across the strands. */
  strand: N;
  /** World direction of the hairs, or of what an eye looks at. */
  along: N;
}

/** Light from lamps at a surface: multiply `diffuse` and `through` by albedo; `specular` is ready. */
interface LampLight {
  diffuse: N;
  specular: N;
  through: N;
}

/** Half-resolution picture of the lamps, see `gatherLamps`. */
interface Gathered {
  fill: N;
  flow: N;
  picks: N;
  /** Reflections on the same grid, see `ReflectionPass`. */
  mirrors: N;
}

/** Every direct light of the city, on the GPU. */
export class Lights {
  /** Lights that move: headlights, drones. Set anew each frame; at most 64, nearest first. */
  dynamic: readonly Light[] = [];
  /** Lamps that show somebody where to build. In no still. */
  readonly guides = new Set<Light>();
  /** Lights of floating projections. They come before the others and may be moved in place. */
  readonly floating = new Set<Light>();
  readonly shadows: LampShadows;
  /** Lamps looked at per pixel, strongest first. */
  readonly most: N = uniform(18);
  /** Samples of the shadow filter. */
  readonly taps: N = uniform(6, 'uint');
  private readonly groups = new Map<string, readonly Light[]>();
  private readonly ids = new Map<Light, number>();
  /** By id. The first ids are kept for lights that move. */
  private readonly lights: (Light | null)[] = Array.from({ length: MAX_MOVING }, () => null);
  private readonly free: number[] = [];
  /** Lamps that there is no room for. */
  private readonly waiting = new Set<Light>();
  private frame = 0;
  private now: readonly Light[] = [];
  /** Grows with every lamp that comes or goes. */
  version = 0;
  /** Lamps whose cells are out of date, with the boxes in which buildings changed. */
  private readonly unplaced = new Map<number, Box[]>();
  /** Those of them whose veils are ready. */
  private readonly traced = new Set<number>();
  /** Parts just built, with the time they began to rise, and the lamps on them that are not yet burning steadily. */
  private readonly rising = new Map<number, number>();
  private readonly waking = new Map<number, { since: number; seed: number; now: number }>();
  private readonly data = new Float32Array((SHADOW_BASE + MAX_SHADOWS * SHADOW_STRIDE) * 4);
  private readonly buffer = new StorageBufferAttribute(this.data, 4);
  private readonly grid: LightGrid;
  private readonly veils: Veils;
  private readonly lamps: N = (storage(this.buffer, 'vec4') as N).toReadOnly();
  private readonly cells: N;

  constructor(
    private readonly renderer: WebGPURenderer,
    private readonly field: VoxelField,
  ) {
    this.grid = new LightGrid((from, x, y, z) => field.sees(from, x, y, z));
    this.cells = (storage(this.grid.buffer, 'uint') as N).toReadOnly();
    this.veils = new Veils(this.buffer, field);
    this.shadows = new LampShadows(renderer, this.buffer, (id, value) => this.write(id, 19, value));
  }

  /** Replace the lights of one group (a city chunk or a set-piece). Empty removes it. One that comes back just as it was burns on. */
  set(group: string, all: readonly Light[]): void {
    const lights = sound(all, group);
    const next = new Set(lights);
    for (const l of this.groups.get(group) ?? []) this.waiting.delete(l);
    const gone = new Set((this.groups.get(group) ?? []).filter((l) => !next.has(l) && this.ids.has(l)));
    const fresh = [...next].filter((l) => !this.ids.has(l));
    const same = heirs(gone, fresh);
    for (const [l, old] of same) {
      this.follow(l, old);
      gone.delete(old);
    }
    for (const l of gone) this.drop(l);
    for (const l of fresh) if (!same.has(l)) this.take(l);
    if (lights.length) this.groups.set(group, lights);
    else this.groups.delete(group);
  }

  /** The lamps on this part come on as a new part's do. */
  wake(part: number, since: number): void {
    this.rising.set(part, since);
  }

  private flicker(): void {
    if (this.rising.size) {
      for (const [l, id] of this.ids) {
        const since = this.rising.get(l.part);
        if (since !== undefined) this.waking.set(id, { since, seed: partSeed(l.part), now: 1 });
      }
      this.rising.clear();
    }
    for (const [id, w] of this.waking) {
      const l = this.lights[id];
      const power = l ? wakeAt(G.time.value - w.since, w.seed) : 1;
      if (l && power !== w.now) for (const [i, v] of [l.r, l.g, l.b].entries()) this.write(id, 4 + i, v * NIT * LIFT * boost(l) * power);
      w.now = power;
      if (power === 1) this.waking.delete(id);
    }
  }

  /** Buildings changed in these boxes (world metres, min and max corners): veils and shadows nearby are stale. */
  invalidate(boxes: readonly Box[]): void {
    if (!boxes.length) return;
    const near = (l: Light, b: Box, more: number) => gap(l.x, b[0], b[3]) ** 2 + gap(l.y, b[1], b[4]) ** 2 + gap(l.z, b[2], b[5]) ** 2 < (l.range + more) ** 2;
    this.lights.forEach((l, id) => {
      if (!l || id < MAX_MOVING) return;
      const by = boxes.filter((b) => near(l, b, 2));
      if (by.length) this.aim(id, l, by);
    });
    this.shadows.invalidate((l) => boxes.some((b) => near(l, b, OVERHANG)), this.lights);
  }

  /** What the lamps add to the bounced light, as emitters for the voxel city. */
  emitters(): Emitter[] {
    const out: Emitter[] = [];
    for (const l of [...this.lights, ...this.waiting]) {
      if (!l) continue;
      const k = NIT * LIFT * boost(l) * mean(l);
      out.push({ x: l.x + l.dir[0] * 0.3, y: l.y + l.dir[1] * 0.3, z: l.z + l.dir[2] * 0.3, r: l.r * k, g: l.g * k, b: l.b * k, mode: l.mode > 2 ? 1 : (l.mode as 0 | 1 | 2), reach: l.range, hooded: l.kind === 'spot' && l.dir[1] < -0.5 });
    }
    return out;
  }

  update(dt: number, camera: PerspectiveCamera): void {
    const moving = (this.now = sound([...this.guides, ...this.floating, ...this.dynamic], 'moving').slice(0, MAX_MOVING));
    moving.forEach((l, id) => {
      this.pack(id, l);
      this.veils.add(id);
    });
    if (moving.length) this.touch(0, moving.length * LAMP_STRIDE * 4);
    this.grid.move(moving);
    if (this.waiting.size && this.frame++ % TERM === 0) this.rank(camera.position);
    this.flicker();
    this.shadows.update(dt, camera, this.lights);
    this.grid.flush();
    // The veil tracer reads the lamps, so it goes last and its results are published with the next frame.
    for (const id of this.veils.update(this.renderer)) this.traced.add(id);
  }

  /** Where the shaders find a lamp. */
  id(l: Light): number {
    return this.ids.get(l) ?? this.now.indexOf(l);
  }

  /** The lamps that stay put. */
  still(): Light[] {
    return [...this.ids.keys()];
  }

  /** The lamp that does most for a face at a point, and the lux it gives; walls are in the way. */
  brightest(x: number, y: number, z: number): { lamp: Light; lux: number } | null {
    const night = G.night.value;
    const lit: { lamp: Light; lux: number }[] = [];
    for (const lamp of this.ids.keys()) {
      const lux = luxAt(lamp, x - lamp.x, y - lamp.y, z - lamp.z, night);
      if (lux > DIM) lit.push({ lamp, lux });
    }
    const [a, b, c] = [x, y, z].map((v, i) => Math.round((v - VOX_MIN[i as 0 | 1 | 2]) / VOXEL) - 1) as [number, number, number];
    const from = (l: Light): Point => this.data.slice(this.ids.get(l)! * 24 + 20, this.ids.get(l)! * 24 + 23) as unknown as Point;
    return lit.sort((p, q) => q.lux - p.lux).find(({ lamp }) => this.field.sees(from(lamp), a, b, c)) ?? null;
  }

  /** Those that move this frame, without guides and projections: they have no bulb. */
  moving(): Light[] {
    return this.now.filter((l) => !this.guides.has(l) && !this.floating.has(l));
  }

  /** Milliseconds per frame that lamps need to get to their places in good time. */
  get rush(): number {
    return Math.min(RUSH, this.traced.size / A_MS);
  }

  /** Find the cells of lamps whose light has been traced, for up to `ms` milliseconds. */
  settle(ms: number): void {
    const end = performance.now() + ms;
    for (const id of this.traced) {
      this.traced.delete(id);
      const l = this.lights[id];
      if (l) this.grid.place(id, l, this.data.slice(id * 24 + 20, id * 24 + 23) as unknown as Point, this.unplaced.get(id) ?? []);
      this.unplaced.delete(id);
      if (performance.now() > end) break;
    }
  }

  /** A lamp more or less is not seen from afar. */
  private count(away: N, most: N): N {
    return most.mul(float(FULL).div(away).clamp(0.4, 1));
  }

  /** Shader: everything lamps do to a surface, on the spot. */
  shade(s: LampSurface): LampLight {
    const rough: N = float(s.rough).toVar();
    const m: N = (surfaceLamps as N)(
      s.position, s.normal, s.view, rough, s.f0, (float as N)(s.soft ?? 0), (float as N)(s.open ?? 1).mul(2).sub(1),
      ...lobe(rough, s.normal, s.view), vec3(clock, this.count(s.position.distance(cameraPosition), this.most.min(FEW))), this.lamps, this.cells, texture(this.veils.atlas), texture(this.shadows.map), texture(this.shadows.map),
    ).toVar();
    const column = (i: number): N => m.element(uint(i));
    return { diffuse: column(0), specular: column(1), through: column(2) };
  }

  /** Shader: the lamps at one point of the picture, `away` metres from the eye, see `gatherLamps`. */
  gather(s: { position: N; away: N; normal: N; view: N; rough: N; matter: N; gloss: N; noise: N }, back: N): N {
    return (gatherLamps as N)(
      s.position, s.normal, s.view, s.rough, s.matter, s.gloss, back, vec3(clock, this.count(s.away, this.most).add(s.noise.x)), s.noise, this.taps,
      this.lamps, this.cells, texture(this.veils.atlas), texture(this.shadows.map), texture(this.shadows.map),
    );
  }

  /** Shader: light of the gathered lamps from a pixel of the full picture towards the eye, see `shineLamps`. */
  shine(at: { pixel: N; shift: N; depth: N; grain: N; gain: N; position: N; normal: N; view: N; rough: N; paint: N; tilt: N; matter: N; noise: N; staged: N; surface: N }, g: Gathered): N {
    return (shineLamps as N)(
      at.pixel, at.shift, at.depth, at.grain, at.gain, at.position, at.normal, at.view, at.rough, at.paint, at.tilt, at.matter, clock, at.noise, at.staged,
      g.fill, g.flow, g.picks, g.mirrors, at.surface, this.lamps,
    );
  }

  /** Shader: diffuse light / π on a wall of the voxel city, for the bounce tracer. */
  bounce(position: N, normal: N): N {
    return bounceLamps(position, normal, vec3(clock, 99), this.lamps, this.cells, texture(this.veils.atlas));
  }

  /** Shader: lamps mirrored by the waves at `position`, out of the `cells` of the sea, see `seaStreaks`. */
  streaks(position: N, view: N, slope: N, variance: N, cells: N): N {
    return seaStreaks(position, view, slope, variance, clock, cells, this.lamps, texture(this.veils.atlas));
  }

  /** Shader: light a grain of air at `position` sends along `ray` back to the eye, averaged over `size` metres, from the strongest lamps there. */
  air(position: N, ray: N, size: N, lamps = 8): N {
    return this.scattered(airLamps, position, ray, size, lamps);
  }

  /** Shader: the same by where the light comes from, see `cloudLamps`. */
  cloud(position: N, ray: N, size: N, lamps = 8): N {
    return this.scattered(cloudLamps, position, ray, size, lamps);
  }

  private scattered(sum: N, position: N, ray: N, size: N, lamps: number): N {
    return sum(position, ray, size, vec3(clock, this.most.min(lamps)), this.lamps, this.cells, texture(this.veils.atlas), texture(this.shadows.map), texture(this.shadows.map));
  }

  /** Give the room to the lamps nearest to the eye. */
  private rank({ x, y, z }: Vector3): void {
    const ring = (l: Light) => Math.min(RINGS - 1, Math.floor(Math.sqrt((l.x - x) ** 2 + (l.y - y) ** 2 + (l.z - z) ** 2) / RING));
    const lit = new Uint32Array(RINGS);
    const dark = new Uint32Array(RINGS);
    for (const l of this.ids.keys()) lit[ring(l)]!++;
    for (const l of this.waiting) dark[ring(l)]!++;
    // Rings that there is room for, and those of them whose turn it is.
    let full = 0;
    for (let n = MAX_LIGHTS - MAX_MOVING; full < RINGS; full++) if ((n -= lit[full]! + dark[full]!) < 0) break;
    let turn = 0;
    for (let n = 0; turn < full && n < SWAPS; turn++) n += dark[turn]!;
    const next = pick(this.waiting, SWAPS, (l) => ring(l) < turn);
    const short = next.length - this.free.length - (MAX_LIGHTS - this.lights.length);
    let last = RINGS;
    for (let n = 0; last > full && n < short; ) n += lit[--last]!;
    for (const l of pick(this.ids.keys(), short, (l) => ring(l) >= last)) {
      this.drop(l);
      this.waiting.add(l);
    }
    for (const l of next) this.take(l);
  }

  private take(l: Light): void {
    const id = this.free.pop() ?? this.lights.length;
    if (id >= MAX_LIGHTS) {
      this.waiting.add(l);
      return;
    }
    this.waiting.delete(l);
    this.version++;
    this.lights[id] = l;
    this.waking.delete(id);
    this.ids.set(l, id);
    this.pack(id, l);
    this.touch(id * 24, 24);
    this.veils.add(id);
  }

  private follow(l: Light, old: Light): void {
    const id = this.ids.get(old)!;
    this.ids.delete(old);
    this.ids.set(l, id);
    this.lights[id] = l;
    this.shadows.redraw(id);
  }

  private drop(l: Light): void {
    const id = this.ids.get(l);
    if (id === undefined) return;
    this.version++;
    this.ids.delete(l);
    this.lights[id] = null;
    this.free.push(id);
    this.grid.remove(id);
    this.unplaced.delete(id);
    this.traced.delete(id);
    this.veils.drop(id);
    this.shadows.release(id);
  }

  /** The city around a lamp changed: choose the origin of its veil again and trace it. */
  private aim(id: number, l: Light, changed: readonly Box[]): void {
    this.data.set(this.clearing(l), id * 24 + 20);
    this.touch(id * 24 + 20, 3);
    this.unplaced.set(id, [...(this.unplaced.get(id) ?? []), ...changed]);
    this.veils.add(id);
  }

  private pack(id: number, l: Light): void {
    const o = id * 24;
    const kind = KIND[l.kind];
    const area = kind > 1;
    const more = boost(l);
    const k = NIT * LIFT * more;
    this.data.set([l.x, l.y, l.z, l.range, l.r * k, l.g * k, l.b * k, kind, ...l.dir, Math.cos(l.angle), ...l.along, l.w / 2, l.h / 2, l.mode, l.x * 1.3 + l.z, -1], o);
    if (!area) this.data[o + 16] = l.core ?? 0;
    this.data[o + 23] = more;
    if (id < MAX_MOVING) this.data.set([l.x, l.y, l.z], o + 20);
    else this.data.set(this.clearing(l), o + 20);
  }

  /** A point near the lamp in open air: lamps hang on walls, and voxels there are half solid. */
  private clearing(l: Light): [number, number, number] {
    const p: [number, number, number] = [l.x, l.y, l.z];
    const f = p.map((v, i) => (v - VOX_MIN[i as 0 | 1 | 2]) / VOXEL);
    const c = f.map(Math.floor) as [number, number, number];
    if (c[0] < 1 || c[1] < 1 || c[2] < 1 || c[0] > VOX_X - 2 || c[1] > VOX_Y - 2 || c[2] > VOX_Z - 2) return p;
    const { voxels } = this.field;
    const solid = (x: number, y: number, z: number) => voxels[(x + VOX_X * (y + VOX_Y * z)) * 4 + 3]!;
    let least = solid(...c);
    if (least < 60) return p;
    let best = -1;
    let step = 0;
    for (let axis = 0; axis < 3; axis++)
      for (const s of [-1, 1]) {
        const n = [...c] as [number, number, number];
        n[axis]! += s;
        // Prefer the side the lamp faces, then the nearest.
        const cost = solid(...n) + 26 - l.dir[axis]! * s * 24 - (f[axis]! - c[axis]! - 0.5) * s * 20;
        if (cost < least) [least, best, step] = [cost, axis, s];
      }
    if (best >= 0) p[best] = VOX_MIN[best as 0 | 1 | 2] + (c[best]! + step + 0.5) * VOXEL;
    return p;
  }

  private write(id: number, slot: number, value: number): void {
    this.data[id * 24 + slot] = value;
    this.touch(id * 24 + slot, 1);
  }

  private touch(at: number, count: number): void {
    this.buffer.addUpdateRange(at, count);
    this.buffer.needsUpdate = true;
  }
}

const clock: N = vec2(G.night, G.time);
/** Shape and strength of the highlight, for area lights. */
const lobe = (rough: N, normal: N, view: N): [N, N] => {
  const at: N = (vec2 as N)(rough, normal.dot(view).clamp(0, 1).oneMinus().sqrt()).mul(63 / 64).add(0.5 / 64).toVar();
  return [(texture as N)(ltc.LTC_HALF_1, at).level(0), (texture as N)(ltc.LTC_HALF_2, at).level(0)];
};
/** The first `most` that fit. */
function pick(from: Iterable<Light>, most: number, fits: (l: Light) => boolean): Light[] {
  const out: Light[] = [];
  if (most > 0) for (const l of from) if (fits(l) && out.push(l) >= most) break;
  return out;
}

const gap = (v: number, lo: number, hi: number): number => Math.max(0, lo - v, v - hi);

/** Average over all directions of a lamp's intensity, as a share of its colour. */
function mean(l: Light): number {
  if (l.kind === 'point') return 1;
  if (l.kind === 'spot') return (1 - Math.cos(l.angle)) / 2;
  return l.kind === 'rect' ? (l.w * l.h) / 4 : (l.w * l.h * Math.PI) / 4;
}
