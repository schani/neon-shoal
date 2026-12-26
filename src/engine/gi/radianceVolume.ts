import type { WebGPURenderer } from 'three/webgpu';
import { vec4 } from 'three/tsl';
import type { Emitter } from '../geometry/meshWriter';
import { G } from '../globals';
import type { N } from '../nodes';
import { GlowField } from './glowField';
import { sound } from '../lights/light';
import type { Box } from '../lights/lightGrid';
import { Lights } from '../lights/lights';
import { aroundBrick, BRICK, BRICK_COUNT, brickOf, VOX_MIN, VOX_X, VOX_Y, VOX_Z, VOXEL } from './grid';
import { Jobs } from './jobs';
import { LightTree, RANGE } from './lightTree';
import { DYNAMIC_RANGE, MAX_DYNAMIC, ProbeField } from './probeField';
import { openAir } from './skylight';
import { SunMap } from './sunMap';
import { TownLight } from './townLight';
import { STEADY, VoxelField, type Voxels } from './voxelField';

export { VOX_MIN, VOX_X, VOX_Y, VOX_Z, VOXEL } from './grid';

/** Bricks relit per frame in the steady state, and at most after a large change. */
const BUDGET = 60;
const BURST = 480;
/** The same for bricks of open air with nothing near. */
const OPEN = BUDGET / 8;
const OPEN_BURST = 160;
/** Frames whose budget is spent at once in the steady state: many bricks take the GPU hardly longer than few, it waits for the longest ray. */
const ROUND = 4;
/** Bricks per frame that re-gather all emitters, in the same two cases. */
const GATHER = 64;
const GATHER_BURST = 320;
/** Frames for which the surroundings of an edit are relit every frame. */
const HOT_FRAMES = 24;
/** Seconds of history in a steady scene, and while the time of day is being dragged. */
const CALM = 5;
const HASTE = 0.12;
/** Changed bricks that count as a new city rather than an edit. */
const MANY = 200;
/** Bricks an emitter can reach. */
const REACH = Math.ceil(RANGE / (VOXEL * BRICK));
/** Flickering emitters animated at once, nearest first. */
const FLICKERS = 24;

/**
 * Real-time global illumination from a voxelised city.
 * Inputs: per-voxel albedo + opacity, and a list of emitters. Outputs: TSL lookups for any shader.
 */
export class RadianceVolume {
  private readonly field: VoxelField;
  private readonly sun: SunMap;
  private readonly jobs = new Jobs();
  /** Lamps that light surfaces directly. Their bounce and far reach are part of this volume. */
  readonly lamps: Lights;
  private readonly lights: LightTree;
  readonly probes: ProbeField;
  readonly town = new TownLight();
  private readonly glow: GlowField;
  /** Occupied or lit bricks within one brick of each brick. */
  private readonly near = new Uint8Array(BRICK_COUNT);
  private readonly full = new Uint8Array(BRICK_COUNT);
  private readonly hot = new Uint8Array(BRICK_COUNT);
  private readonly stale = new Uint8Array(BRICK_COUNT);
  private readonly lastRun = new Float32Array(BRICK_COUNT).fill(-1e3);
  private readonly queued = new Uint32Array(BRICK_COUNT);
  private stamp = 0;
  private fresh: number[] = [];
  /** Where each kind of sweep left off. */
  private readonly cursors = [0, 0, 0, 0];
  /** Gathers left this frame. */
  private gathers = 0;
  private clock = 0;
  private haste = 1;
  private readonly mood = new Float64Array(8);
  /** Times each brick still has to gather emitters. */
  private readonly gather = new Uint8Array(BRICK_COUNT).fill(1);
  private flickers: readonly Emitter[] = [];
  private movers: readonly Emitter[] = [];
  private moverBricks = new Set<number>();

  constructor(readonly renderer: WebGPURenderer) {
    this.field = new VoxelField(renderer);
    this.sun = new SunMap(this.field);
    this.lamps = new Lights(renderer, this.field);
    this.lights = new LightTree(this.field, this.jobs);
    this.probes = new ProbeField(renderer, this.field, this.sun, this.lights, this.jobs);
    this.glow = new GlowField(this.field, this.probes, this.lamps, this.jobs);
    for (let b = 0; b < BRICK_COUNT; b++) this.fresh.push(b);
  }

  /** RGBA8 per voxel, x fastest then y then z: linear albedo, opacity in alpha. Fill in place, `touch` the box, then `commit`. */
  get voxels(): Uint8Array {
    return this.field.voxels;
  }

  /** Announce that `voxels` changed inside a box, in voxel coordinates with inclusive ends. */
  touch(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): void {
    this.field.touch(x0, y0, z0, x1, y1, z1);
  }

  /** Upload touched voxels and replace all emitters. Lamps join in by themselves. */
  commit(all: readonly Emitter[]): void {
    const own = sound(all, 'emitters of the city');
    const emitters = [...own, ...this.lamps.emitters()];
    this.town.set(emitters);
    const { changed, walls } = this.field.commit(emitters);
    this.lamps.invalidate(boxes(walls));
    for (const b of changed) {
      const full = this.field.solid[b]! | this.field.lit[b]!;
      if (full !== this.full[b]) aroundBrick(b, 1, (n) => (this.near[n] = this.near[n]! + (full ? 1 : -1)));
      this.full[b] = full;
      aroundBrick(b, 1, (n) => {
        this.hot[n] = changed.length > MANY ? 0 : HOT_FRAMES;
        this.stale[n] = 1;
      });
    }
    const want = (b: number, r: number, times: number) => aroundBrick(b, r, (n) => (this.gather[n] = Math.max(this.gather[n]!, times)));
    if (changed.length > MANY) this.gather.fill(1);
    else
      for (const b of changed) {
        want(b, REACH, 1);
        want(b, 3, 2);
        want(b, 1, 4);
      }
    this.fresh = [...new Set([...this.fresh, ...changed])];
    this.flickers = own.filter((e) => e.mode === 2);
  }

  /** Lights that move every frame (vehicles, drones, lightning). At most 64 are used. */
  setDynamicEmitters(emitters: readonly Emitter[]): void {
    this.movers = sound(emitters, 'moving emitters');
  }

  /** The time of day jumps: light everything anew with the next frame. */
  renew(): void {
    this.stale.fill(1);
    // Even a hundredth of noon would outshine the night.
    this.lastRun.fill(-1e3);
    this.fresh = Array.from(this.stale.keys());
  }

  update(dt: number): void {
    this.clock += dt;
    this.senseMood(dt);
    this.sun.update(this.renderer, this.fresh.length > 0);

    const { jobs } = this;
    jobs.clear();
    this.stamp++;
    const { fresh } = this;
    this.fresh = [];
    const burst = this.haste > 0.3 || fresh.length > MANY;
    this.gathers = burst ? GATHER_BURST : GATHER;
    for (const b of fresh) this.enqueue(b);
    this.sweep(0, BURST, (b) => this.hot[b]! > 0);
    this.sweep(1, jobs.count + this.gathers, (b) => this.gather[b]! > 0 && this.near[b]! > 0);
    // The sea mirrors the city in even frames.
    if (burst || G.frame.value % ROUND === 1) {
      const frames = burst ? 1 : ROUND;
      this.sweep(2, Math.max(jobs.count + (BUDGET * frames) / 5, burst ? BURST : BUDGET * frames), (b) => this.near[b]! > 0);
      this.sweep(3, jobs.count + (burst ? OPEN_BURST : OPEN * frames), (b) => this.near[b] === 0);
    }
    const lit = jobs.count;
    this.placeMovers();
    const all = jobs.count;
    jobs.upload();

    const list: N[] = [];
    const run = (node: N, x: number, y = 1): void => {
      if (!x) return;
      node.dispatchSize = [x, y, 1];
      list.push(node);
    };
    for (const k of this.lights.kernels) run(k, fresh.length);
    run(this.probes.trace, lit);
    run(this.probes.resolve, all);
    for (const k of this.glow.kernels) run(k.node, lit, k.groups);
    if (list.length) this.renderer.compute(list);
  }

  /** Diffuse irradiance / π arriving at a surface: multiply by albedo. Includes sky light and occlusion. */
  irradiance(pos: N, normal: N): N {
    return this.probes.irradiance(pos, normal);
  }

  /** What shines on a wall / π, the sun included, to within a voxel. */
  coarse(pos: N, normal: N): N {
    return this.probes.irradiance(pos, normal).add(this.probes.sunlight(pos.add(normal.mul(VOXEL * 0.8)), normal));
  }

  /** Glossy radiance along `dir`, blurred by roughness: voxel-traced fallback for screen-space reflections. */
  reflection(pos: N, dir: N, roughness: N): N {
    return this.glow.cone(pos, dir, roughness);
  }

  /** Isotropic in-scattered light at a point in the air, for fog, rain and particles. */
  inscatter(pos: N): N {
    return this.probes.air(pos).rgb;
  }

  /** Light for the city's haze: like `inscatter`, but fading to `G.fogColor` in open air. Openness to the sky, 0..1, in alpha. */
  haze(pos: N): N {
    const a: N = this.probes.air(pos).toVar();
    return vec4(a.rgb.add(G.fogColor.sub(openAir()).mul(a.a)).max(0), a.a);
  }

  /** 0 open sea → 1 platform, for a world xz. */
  ground(xz: N): N {
    return this.field.ground(xz);
  }

  /** 0 in the city's shadow → 1 in direct sun or moon light. Voxel resolution, for volumes. */
  sunVisibility(pos: N): N {
    return this.sun.visibility(pos);
  }

  /** Queue bricks that match, round robin, until the list holds `cap`. */
  private sweep(kind: 0 | 1 | 2 | 3, cap: number, match: (b: number) => boolean): void {
    let b = this.cursors[kind]!;
    for (let k = 0; k < BRICK_COUNT && this.jobs.count < cap; k++) {
      b = (b + 1) % BRICK_COUNT;
      if (this.queued[b] !== this.stamp && match(b)) {
        this.enqueue(b);
        this.cursors[kind] = b;
      }
    }
  }

  private enqueue(b: number): void {
    if (this.queued[b] === this.stamp) return;
    this.queued[b] = this.stamp;
    const memory = CALM + (HASTE - CALM) * this.haste;
    const gather = this.gathers > 0 ? this.gather[b]! : 0;
    if (gather) {
      this.gathers--;
      this.gather[b]!--;
    }
    this.jobs.add(b, 1 - Math.exp(-(this.clock - this.lastRun[b]!) / memory), this.stale[b] === 1, gather);
    this.lastRun[b] = this.clock;
    this.stale[b] = 0;
    if (this.hot[b]) this.hot[b]!--;
  }

  /** Notice when the light outside changes quickly, so the history gives way. */
  private senseMood(dt: number): void {
    const now = [G.night.value, ...G.sunDir.value.toArray(), lum(G.sunColor.value), lum(G.skyZenith.value) * 4, lum(G.skyHorizon.value) * 4, G.skyHorizon.value.r * 4];
    let change = 0;
    now.forEach((v, i) => {
      change = Math.max(change, Math.abs(v - this.mood[i]!));
      this.mood[i] = v;
    });
    this.haste = Math.max(this.haste * Math.exp(-dt / 0.5), Math.min(1, (change / Math.max(dt, 1e-3)) * 3 - 0.1));
  }

  /** The unsteady part of the nearest flickering emitters. */
  private flicker(): Emitter[] {
    const { x, z } = G.focus.value;
    const t = G.time.value;
    return this.flickers
      .map((e) => ({ e, d: (e.x - x) ** 2 + (e.z - z) ** 2 }))
      .sort((a, b) => a.d - b.d)
      .slice(0, FLICKERS)
      .map(({ e }) => {
        const seed = e.x * 1.3 + e.z;
        const dip = Math.max(0, Math.min(1, Math.sin(t * 1.9 + seed) * Math.sin(t * 3.7 + seed * 1.7) * 2.5 - 0.4));
        const k = (1 - STEADY) * (1 - dip * (0.7 + 0.3 * Math.sin(t * 50 + seed)));
        return { ...e, r: e.r * k, g: e.g * k, b: e.b * k };
      });
  }

  /** Refresh the air around moving lights, and where they were a frame ago. */
  private placeMovers(): void {
    const now = new Set<number>();
    const lights = [...this.movers, ...this.flicker()].slice(0, MAX_DYNAMIC);
    for (const e of lights) {
      const lo = [0, 1, 2].map((i) => Math.max(0, Math.floor(([e.x, e.y, e.z][i]! - DYNAMIC_RANGE - VOX_MIN[i as 0 | 1 | 2]) / VOXEL)));
      const hi = [VOX_X, VOX_Y, VOX_Z].map((n, i) => Math.min(n - 1, Math.floor(([e.x, e.y, e.z][i]! + DYNAMIC_RANGE - VOX_MIN[i as 0 | 1 | 2]) / VOXEL)));
      for (let z = lo[2]! & ~7; z <= hi[2]!; z += 8) for (let y = lo[1]! & ~7; y <= hi[1]!; y += 8) for (let x = lo[0]! & ~7; x <= hi[0]!; x += 8) now.add(brickOf(x, y, z));
    }
    this.probes.setMovers(lights);
    for (const b of new Set([...now, ...this.moverBricks]))
      if (this.queued[b] !== this.stamp) {
        this.queued[b] = this.stamp;
        this.jobs.add(b, 0, false, 0);
      }
    this.moverBricks = now;
  }
}

/** Boxes of voxels in world metres, or the whole grid when there are many. */
function boxes(walls: readonly Voxels[]): Box[] {
  const all: Voxels = [0, 0, 0, VOX_X - 1, VOX_Y - 1, VOX_Z - 1];
  return (walls.length > MANY ? [all] : walls).map(([x0, y0, z0, x1, y1, z1]) => {
    const at = (v: number, axis: 0 | 1 | 2) => VOX_MIN[axis] + v * VOXEL;
    return [at(x0, 0), at(y0, 1), at(z0, 2), at(x1 + 1, 0), at(y1 + 1, 1), at(z1 + 1, 2)];
  });
}

const lum = (c: { r: number; g: number; b: number }): number => c.r * 0.3 + c.g * 0.6 + c.b * 0.1;
