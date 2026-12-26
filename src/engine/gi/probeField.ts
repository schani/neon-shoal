import { HalfFloatType, Storage3DTexture, StorageBufferAttribute, Vector4, type WebGPURenderer } from 'three/webgpu';
import { Break, cos, cross, float, Fn, hash, If, int, ivec3, localId, Loop, mix, sin, smoothstep, storage, texture3D, texture3DLoad, textureStore, uint, uniform, uniformArray, uvec3, vec3, vec4 } from 'three/tsl';
import type { Emitter } from '../geometry/meshWriter';
import { G } from '../globals';
import { lend } from '../lend';
import { LIFT } from '../lights/light';
import { gpuDevice } from '../materials/bake';
import { finite, type N } from '../nodes';
import { PROBE, PROBE_COUNT, PROBES_X, PROBES_Y, PROBES_Z, VOX_MIN, VOX_X, VOX_Y, VOX_Z, VOXEL } from './grid';
import { brickIndex, type Jobs, kernel } from './jobs';
import { dimmed, type LightTree } from './lightTree';
import { shIrradiance } from './sh';
import { openAir, returned, skyIrradiance, skyRadiance } from './skylight';
import type { SunMap } from './sunMap';
import { EMIT, type VoxelField } from './voxelField';

const RAYS = 16;
/** Dust, papers and people make even black paving return some light. */
const GRIT = 0.5;
/** vec4 per probe: bounced SH × 3, emitted SH × 3 at full night, then (age, usable, openness, share of emission that ignores the hour). */
const STRIDE = 7;
export const MAX_DYNAMIC = 64;
/** Metres beyond which moving lights have no effect. */
export const DYNAMIC_RANGE = 11;
/** Metres above the water between which walls stop getting more light from lamps than those seem to give: the street glows, roofs stay dark. */
const CLIMB = [7, 17] as const;
/** How much more light sunlit fronts and streets throw into the shade than their colours would. */
const BOUNCE = 1.6;
/** How much more the air shows neon than physics allows. */
const HAZE_NEON = 1;

/**
 * Irradiance volume. Emitters reach probes through the light tree, noise-free; bounces, sun-lit walls and
 * sky are sampled with a few rays per update and averaged over time.
 */
export class ProbeField {
  /** SH of red, green and blue side by side along x. */
  private readonly atlas = new Storage3DTexture(PROBES_X * 3, PROBES_Y, PROBES_Z);
  /** Light for the air: mean radiance, and openness to the sky in alpha. */
  private readonly haze = new Storage3DTexture(PROBES_X, PROBES_Y, PROBES_Z);
  /** Direct light of lamps / π on each voxel of a wall, refreshed along with the glow. Spares the rays a walk through all lamps. */
  readonly lampLight = new Storage3DTexture(VOX_X, VOX_Y, VOX_Z);
  private readonly state: StorageBufferAttribute;
  private readonly movers = Array.from({ length: MAX_DYNAMIC * 2 }, () => new Vector4());
  private readonly moverNode: N = uniformArray(this.movers, 'vec4');
  private readonly moverCount: N = uniform(0, 'int');
  readonly trace: N;
  readonly resolve: N;

  constructor(
    renderer: WebGPURenderer,
    private readonly field: VoxelField,
    private readonly sun: SunMap,
    lights: LightTree,
    jobs: Jobs,
  ) {
    const { STORAGE, COPY_SRC, COPY_DST } = GPUBufferUsage;
    this.state = lend(renderer, new StorageBufferAttribute(1, 4), gpuDevice(renderer).createBuffer({ label: 'Probes', size: PROBE_COUNT * STRIDE * 16, usage: STORAGE | COPY_SRC | COPY_DST }));
    for (const t of [this.atlas, this.haze, this.lampLight]) Object.assign(t, { type: HalfFloatType, generateMipmaps: false });
    this.atlas.name = 'gi.probes';
    this.haze.name = 'gi.haze';
    this.lampLight.name = 'gi.lamps';
    this.trace = this.buildTrace(lights, jobs);
    this.resolve = this.buildResolve(jobs);
  }

  setMovers(emitters: readonly Emitter[]): void {
    const n = Math.min(MAX_DYNAMIC, emitters.length);
    for (let i = 0; i < n; i++) {
      const e = emitters[i]!;
      this.movers[i * 2]!.set((e.x - VOX_MIN[0]) / VOXEL, (e.y - VOX_MIN[1]) / VOXEL, (e.z - VOX_MIN[2]) / VOXEL, e.mode === 1 ? 0 : 1);
      this.movers[i * 2 + 1]!.set(e.r, e.g, e.b, 0);
    }
    this.moverCount.value = n;
  }

  private buildTrace(lights: LightTree, jobs: Jobs): N {
    return kernel(
      Fn(() => {
        const state: N = storage(this.state, 'vec4');
        const { at, blend, reset, gather } = jobs.read();
        const probe: N = at.mul(4).add(ivec3(localId)).toConst();
        const base: N = slot(at, ivec3(localId)).toConst();
        const old: N = state.element(base.add(6)).toConst();
        // Slide out of walls, towards the free voxels among the eight around the probe.
        const free: N = vec4(0).toVar();
        (Loop as N)(2, 2, 2, ({ i, j, k }: N) => {
          const o: N = ivec3(i, j, k).toConst();
          const w: N = this.field.load(probe.mul(2).add(o)).a.oneMinus().toConst();
          free.addAssign(vec4(vec3(o).sub(0.5) as N, 1).mul(w.mul(w)));
        });
        const usable: N = free.w.greaterThan(0.5).and(probe.y.greaterThan(0)).toConst();
        If(usable.not(), () => {
          state.element(base.add(6)).assign(vec4(0));
        }).Else(() => {
          const pos: N = vec3(probe).add(0.5).mul(2).add(free.xyz.div(free.w).mul(0.9)).toConst();
          const fixed: N = old.w.toVar();
          const climb: N = mix(float(1), float(1 / LIFT), smoothstep(...CLIMB, pos.y.mul(VOXEL).add(VOX_MIN[1]))).toConst();
          const night: N = mix(float(1), climb, G.night).toConst();
          If(gather.greaterThan(0).or(old.y.equal(0)), () => {
            const emitted = [vec4(0).toVar(), vec4(0).toVar(), vec4(0).toVar()] as const;
            const sum = lights.gather(pos, probe, emitted);
            const k: N = old.y.equal(0).select(float(1), float(1).div(gather.max(uint(1)).toFloat())).toConst();
            for (let c = 0; c < 3; c++) {
              const e: N = state.element(base.add(3 + c));
              e.assign(mix(finite(e), finite(emitted[c]!).mul(climb), k));
            }
            If(sum.total.greaterThan(0), () => {
              fixed.assign(mix(fixed, sum.fixed.div(sum.total), k));
            });
          });

          const bounced = [vec4(0).toVar(), vec4(0).toVar(), vec4(0).toVar()] as const;
          const open: N = float(0).toVar();
          const seed: N = base.add(uint(G.frame).mul(7919)).toConst();
          const spin: N = rotation(vec3(hash(seed), hash(seed.add(1)), hash(seed.add(2)))).toConst();
          (Loop as N)({ start: int(0), end: int(RAYS), name: 'ray' }, ({ ray }: N) => {
            const z: N = float(ray).mul(2).add(1).div(RAYS).oneMinus().toConst();
            const phi: N = float(ray).mul(2.399963);
            const r: N = z.mul(z).oneMinus().max(0).sqrt();
            const dir: N = turn(spin, (vec3 as N)(cos(phi).mul(r), sin(phi).mul(r), z)).normalize().toConst();
            const light: N = vec3(0).toVar();
            const blocked: N = float(0).toVar();
            const threshold: N = hash(seed.add(uint(ray)).add(11)).mul(0.9).add(0.05).toConst();
            const first: N = ivec3(pos.floor()).toConst();
            this.field.walk(pos, dir, float(110), 56, (cell, t) => {
              const s: N = this.field.load(cell).toConst();
              If(s.a.greaterThan(threshold).and(cell.notEqual(first).any()), () => {
                blocked.assign(1);
                const hit: N = pos.add(dir.mul(t)).toConst();
                // Entry face: the axis on which the hit point touches the voxel's border.
                const edge: N = hit.sub(vec3(cell).add(0.5)).abs().toConst();
                const n: N = edge.x.greaterThan(edge.y).and(edge.x.greaterThan(edge.z)).select(vec3(1, 0, 0), edge.y.greaterThan(edge.z).select(vec3(0, 1, 0), vec3(0, 0, 1))).mul(dir.sign().negate()).toConst();
                const world: N = hit.mul(VOXEL).add(vec3(...VOX_MIN)).toConst();
                light.assign(mix(s.rgb, vec3(GRIT), 0.1).mul(night).mul(this.irradiance(world, n).add(this.sunlight(world.add(n.mul(VOXEL * 0.8)), n).mul(BOUNCE)).add(texture3DLoad(this.lampLight, cell).rgb)));
                Break();
              });
            });
            If(blocked.equal(0), () => {
              light.assign(skyRadiance(dir).add(returned(dir)));
              open.addAssign(dir.y.greaterThan(0).select(float(2 / RAYS), float(0)));
            });
            const w: N = vec4(dir, 1).div(RAYS).toConst();
            bounced[0].addAssign(w.mul(light.r));
            bounced[1].addAssign(w.mul(light.g));
            bounced[2].addAssign(w.mul(light.b));
          });

          const age: N = old.y.equal(0).select(float(0), reset.select(old.x.min(3), old.x)).toConst();
          const slow: N = blend.max(float(1).div(age.add(1))).toConst();
          for (let c = 0; c < 3; c++) {
            const b: N = state.element(base.add(c));
            b.assign(mix(finite(b), finite(bounced[c]!), slow));
          }
          state.element(base.add(6)).assign(finite(vec4(age.add(1).min(250), 1, mix(old.z, open, slow), fixed)));
        });
      }),
      [4, 4, 4],
      'gi.trace',
    );
  }

  private buildResolve(jobs: Jobs): N {
    return kernel(
      Fn(() => {
        const state: N = storage(this.state, 'vec4').toReadOnly();
        const { at } = jobs.read();
        const probe: N = at.mul(4).add(ivec3(localId)).toConst();
        const own: N = slot(at, ivec3(localId)).toConst();
        const sh = [vec4(0).toVar(), vec4(0).toVar(), vec4(0).toVar()] as const;
        const air: N = vec4(0).toVar();
        const take = (from: N, w: N): void => {
          const mean: N[] = [];
          const glow: N[] = [];
          const info: N = state.element(from.add(6)).toConst();
          const night: N = dimmed(info.w).toConst();
          for (let c = 0; c < 3; c++) {
            const b: N = state.element(from.add(c)).toConst();
            const e: N = state.element(from.add(3 + c)).mul(night).toConst();
            sh[c]!.addAssign(b.add(e).mul(w));
            mean.push(b.w);
            glow.push(e.w);
          }
          // Haze that showed what the clouds send back would lie over the town like milk.
          const milk: N = returned(vec3(0, 1, 0)).mul(info.z).mul(0.5);
          air.addAssign(vec4(vec3(mean[0], mean[1], mean[2]).sub(milk).max(0).add(vec3(glow[0], glow[1], glow[2]).mul(HAZE_NEON)), info.z).mul(w));
        };
        If(state.element(own.add(6)).y.greaterThan(0), () => take(own, float(1))).Else(() => {
          // Inside a wall: borrow from the free side, so interpolation at the surface never meets black.
          const total: N = float(0).toVar();
          (Loop as N)({ start: int(-1), end: int(1), name: 'x', condition: '<=' }, { start: int(-1), end: int(1), name: 'y', condition: '<=' }, { start: int(-1), end: int(1), name: 'z', condition: '<=' }, ({ x, y, z }: N) => {
            const o: N = ivec3(x, y, z).toConst();
            const q: N = probe.add(o).clamp(ivec3(0), ivec3(PROBES_X - 1, PROBES_Y - 1, PROBES_Z - 1)).toConst();
            const from: N = slot(q.shiftRight(ivec3(2)), q.bitAnd(ivec3(3))).toConst();
            const d2: N = float(o.x.mul(o.x).add(o.y.mul(o.y)).add(o.z.mul(o.z)));
            const w: N = state.element(from.add(6)).y.div(d2.mul(d2).max(1)).toConst();
            If(w.greaterThan(0), () => {
              take(from, w);
              total.addAssign(w);
            });
          });
          const k: N = float(1).div(total.max(1e-3)).toConst();
          for (const c of sh) c.mulAssign(k);
          air.mulAssign(k);
        });
        const pos: N = vec3(probe).add(0.5).mul(2).toConst();
        (Loop as N)({ start: int(0), end: this.moverCount, name: 'm' }, ({ m }: N) => {
          const a: N = this.moverNode.element(m.mul(2)).toConst();
          const v: N = a.xyz.sub(pos).mul(VOXEL).toConst();
          const d2: N = v.dot(v).toConst();
          If(d2.lessThan(DYNAMIC_RANGE * DYNAMIC_RANGE), () => {
            const fade: N = float(1).sub(d2.div(DYNAMIC_RANGE * DYNAMIC_RANGE));
            const lum: N = this.moverNode.element(m.mul(2).add(1)).rgb.mul(dimmed(a.w)).mul(fade.mul(fade)).mul(EMIT / (4 * Math.PI)).div(d2.add(1.5)).mul(this.field.visibility(pos, a.xyz)).toConst();
            const dir: N = vec4(v.div(d2.add(0.75).sqrt()), 1).toConst();
            sh[0].addAssign(dir.mul(lum.r));
            sh[1].addAssign(dir.mul(lum.g));
            sh[2].addAssign(dir.mul(lum.b));
            air.addAssign(vec4(lum.mul(HAZE_NEON), 0));
          });
        });
        for (let c = 0; c < 3; c++) textureStore(this.atlas, uvec3(probe.add(ivec3(PROBES_X * c, 0, 0))), sh[c]!);
        textureStore(this.haze, uvec3(probe), air);
      }),
      [4, 4, 4],
      'gi.resolve',
    );
  }

  /** Direct key light / π on a surface facing `n`, shadowed by the voxel city. `pos` should already sit clear of the surface. */
  sunlight(pos: N, n: N): N {
    return G.sunColor.mul(n.dot(G.sunDir).max(0)).mul(this.sun.visibility(pos)).div(Math.PI);
  }

  /** Irradiance / π at a surface point. Multiply by albedo. */
  readonly irradiance: N = Fn(([pos, normal]: N[]) => {
    const p: N = pos.add(normal.mul(PROBE * 0.4)).sub(vec3(...VOX_MIN)).div(PROBE).toConst();
    const x: N = p.x.clamp(0.5, PROBES_X - 0.5).toConst();
    const at = (c: number): N => texture3D(this.atlas, vec3(x.add(PROBES_X * c).div(PROBES_X * 3), p.y.div(PROBES_Y), p.z.div(PROBES_Z)), 0);
    return mix(skyIrradiance(normal), shIrradiance(at(0), at(1), at(2), normal), inside(p.mul(2)));
  }, { pos: 'vec3', normal: 'vec3', return: 'vec3' });

  /** rgb: light scattered by air at a point. a: how open it is to the sky. */
  readonly air: N = Fn(([pos]: N[]) => {
    const p: N = pos.sub(vec3(...VOX_MIN)).div(PROBE).toConst();
    const s: N = texture3D(this.haze, p.div(vec3(PROBES_X, PROBES_Y, PROBES_Z)), 0).toConst();
    return mix(vec4(openAir(), 1), s, inside(p.mul(2)));
  }, { pos: 'vec3', return: 'vec4' });
}

/** 1 inside the grid, fading to 0 over its outermost metres. Takes voxel units. Open below, where the sea is. */
export const inside = (p: N): N => {
  const x: N = p.x.min(float(VOX_X).sub(p.x));
  const z: N = p.z.min(float(VOX_Z).sub(p.z));
  return x.min(z).min(float(VOX_Y).sub(p.y)).div(8).saturate();
};

function slot(brick: N, local: N): N {
  return brickIndex(brick).mul(64).add(local.x.add(local.y.mul(4)).add(local.z.mul(16))).mul(STRIDE).toUint();
}

/** Uniform random rotation as a quaternion (Shoemake). */
function rotation(u: N): N {
  const a: N = u.x.oneMinus().max(0).sqrt();
  const b: N = u.x.sqrt();
  const s: N = u.y.mul(Math.PI * 2);
  const t: N = u.z.mul(Math.PI * 2);
  return vec4(a.mul(sin(s)), a.mul(cos(s)), b.mul(sin(t)), b.mul(cos(t)));
}

const turn = (q: N, v: N): N => v.add(cross(q.xyz, cross(q.xyz, v).add(v.mul(q.w))).mul(2));
