import type { Texture, WebGPURenderer } from 'three/webgpu';
import { G } from '../globals';
import type { N } from '../nodes';
import { input, tap } from './screenPass';
import { atomicAdd, atomicLoad, atomicStore, clamp, exp, exp2, float, Fn, globalId, instancedArray, instanceIndex, log2, Loop, luminance, mix, smoothstep, storage, uint, uniform, vec2 } from './tsl';

const BINS = 64;
/** Metered range in EV relative to a luminance of 1. */
const LOW = -12;
const HIGH = 6;
/** Sample grid laid over the frame, in workgroups of 8 × 8. */
const GRID = [20, 12] as const;
/** Metering is pulled towards this EV, so night stays darker than day. */
const BASE_EV = -4;
const STRENGTH = 0.55;
const DAY_BIAS = 0.65;
const NIGHT_BIAS = -0.75;

/**
 * Eye adaptation from a log-luminance histogram, kept entirely on the GPU.
 * The darkest and brightest shares of the frame are ignored, so neither the night sky nor neon steers it.
 */
export class Exposure {
  private readonly bins: N = instancedArray(BINS, 'uint').toAtomic();
  /** x: adapted exposure multiplier, y: metered EV, z: 1 once started. */
  private readonly state: N = instancedArray(1, 'vec4');
  private readonly read: N = storage(this.state.value, 'vec4', 1).toReadOnly();
  private readonly source: N;
  private readonly dt: N = uniform(1 / 60);
  private readonly bias: N = uniform(0);
  private readonly snap: N = uniform(1);
  private readonly clear: N;
  private readonly count: N;
  private readonly adapt: N;

  constructor(source: Texture) {
    this.source = input(source);
    this.clear = Fn(() => {
      atomicStore(this.bins.element(instanceIndex), uint(0));
    })()
      .compute(BINS)
      .setName('Exposure clear');
    this.count = Fn(() => {
      const at: N = vec2(globalId.xy).add(0.5).div(vec2(GRID[0] * 8, GRID[1] * 8)).toVar();
      const l: N = luminance(tap(this.source, at).rgb).max(1e-6);
      const off: N = at.sub(0.5).toVar();
      const centre: N = exp(off.dot(off).mul(-3)).mul(16);
      const bin: N = clamp(log2(l).sub(LOW).div(HIGH - LOW).mul(BINS), 0, BINS - 1);
      atomicAdd(this.bins.element(uint(bin)), uint(centre));
    })()
      .compute([GRID[0], GRID[1], 1], [8, 8, 1])
      .setName('Exposure histogram');
    this.adapt = Fn(() => {
      const total: N = float(0).toVar();
      Loop(BINS, ({ i }: N) => {
        total.addAssign(float(atomicLoad(this.bins.element(i))));
      });
      const skip: N = total.mul(0.3).toVar();
      const keep: N = total.mul(0.62).toVar();
      const sum: N = float(0).toVar();
      const used: N = float(0).toVar();
      Loop(BINS, ({ i }: N) => {
        const n: N = float(atomicLoad(this.bins.element(i))).toVar();
        const drop: N = n.min(skip).toVar();
        skip.subAssign(drop);
        const take: N = n.sub(drop).min(keep).toVar();
        keep.subAssign(take);
        sum.addAssign(take.mul(float(i).add(0.5).div(BINS).mul(HIGH - LOW).add(LOW)));
        used.addAssign(take);
      });
      const ev: N = sum.div(used.max(1)).toVar();
      const wanted: N = mix(float(BASE_EV), ev, STRENGTH);
      const target: N = float(-2.47).sub(wanted).add(mix(float(DAY_BIAS), float(NIGHT_BIAS), G.night)).clamp(-3.5, 5).toVar();
      const s: N = this.state.element(0);
      const now: N = log2(s.x.max(1e-4)).toVar();
      const rate: N = target.lessThan(now).select(float(3.2), float(1.1));
      const k: N = exp(this.dt.mul(rate).negate()).oneMinus().max(this.snap).max(s.z.lessThan(0.5).select(float(1), float(0)));
      const near: N = smoothstep(0.02, 0.12, target.sub(now).abs()).max(this.snap).max(s.z.lessThan(0.5).select(float(1), float(0)));
      s.x.assign(exp2(mix(now, target, k.mul(near))));
      s.y.assign(ev);
      s.z.assign(1);
    })()
      .compute(1)
      .setName('Exposure adapt');
  }

  /** Multiplier for scene-linear colour, including the photographer's EV offset. */
  get value(): N {
    return this.read.element(0).x.mul(exp2(this.bias));
  }

  /** `source` is a small, blurred copy of the frame. */
  update(renderer: WebGPURenderer, source: Texture, dt: number): void {
    this.source.value = source;
    this.dt.value = dt;
    renderer.compute([this.clear, this.count, this.adapt] as never);
    this.snap.value = 0;
  }

  setBias(ev: number): void {
    this.bias.value = ev;
  }

  /** Adapt instantly on the next frame. */
  jump(): void {
    this.snap.value = 1;
  }

  nodes(): N[] {
    return [this.clear, this.count, this.adapt];
  }
}
