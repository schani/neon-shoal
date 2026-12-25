import type { Texture } from 'three/webgpu';
import { G } from '../globals';
import type { N } from '../nodes';
import { GREY } from './film';
import { input, tap } from './screenPass';
import { atomicAdd, atomicLoad, atomicStore, clamp, exp, exp2, float, Fn, globalId, instancedArray, instanceIndex, log2, Loop, luminance, mix, smoothstep, storage, uint, uniform, vec2, vec3, vec4 } from './tsl';

const BINS = 104;
/** Metered range: log2 of scene luminance. */
const LOW = -14;
const HIGH = 12;
/** Sample grid laid over the frame, in workgroups of 8 × 8. */
const GRID = [20, 12] as const;

/** Samples for white balance. */
const BALANCE = [20, 12] as const;

/** Frames until clouds and bounced light have caught up with a jump. */
const SETTLED = 24;

/** Where the average of the image should land, in stops from middle grey. Night is printed as night. */
const DAY_KEY = -0.3;
const NIGHT_KEY = -1.6;
/** Luminance, as log2, that the eye is adapted to by day and by night. The meter only corrects part of the way from there. */
const DAY_LIGHT = 0.2;
const NIGHT_LIGHT = -5;
const TRUST = 0.88;
/** By day it is set for the sun, so lanes and rooms stay in the shade. */
const DAY_TRUST = 0.75;
/** Scenes with few lamps, by log2 luminance of the brightest two percent: the lens opens this many stops, so their shadows still read. */
const FEW_LAMPS = [-3.5, -5.5] as const;
const OPEN_UP = 1.1;
/** The brightest two percent may sit this many stops above middle grey before they start to hold the exposure down. */
const HEADROOM = 5;
/** The darkest share of the frame that is printed black, how much of its light goes, and the range in stops from middle grey where it may. */
const DARKEST = 0.01;
const DAY_ANCHOR = 0.5;
const NIGHT_ANCHOR = 0.7;
const ANCHORED = [-5.5, -3.8, -2.2] as const;

/**
 * Auto-exposure from a log-luminance histogram, kept entirely on the GPU.
 * The darkest and brightest shares of the frame are ignored, so neither black water nor neon steers it.
 */
export class Exposure {
  private readonly bins: N = instancedArray(BINS, 'uint').toAtomic();
  /** x: exposure multiplier, y: metered average, z: 1 once started, w: highlights. Then stops of white balance, w: the darkest part of the frame. */
  private readonly state: N = instancedArray(2, 'vec4');
  private readonly read: N = storage(this.state.value, 'vec4', 2).toReadOnly();
  private readonly source: N;
  private readonly dt: N = uniform(1 / 60);
  private readonly bias: N = uniform(0);
  private readonly snap: N = uniform(1);
  /** Frames for which it still follows at once. */
  private jumping = SETTLED;
  private readonly correct: N = uniform(0);
  private readonly clear: N;
  private readonly count: N;
  private readonly adapt: N;
  /** Multiplier for scene-linear colour. */
  readonly value: N = this.read.element(0).x.mul(exp2(this.bias));
  /** White balance: leaves some of the prevailing colour of the light, as an eye or a colourist would. */
  readonly balance: N = exp2(this.read.element(1).xyz);

  /** What is left of `level`, a scene luminance, once the black of the print sits on the darkest part of the frame. */
  anchor(level: N): N {
    const gain: N = log2(this.value.div(GREY)).toVar();
    const dark: N = this.read.element(1).w.add(gain).toVar();
    const share: N = smoothstep(ANCHORED[0], ANCHORED[1], dark).mul(mix(float(DAY_ANCHOR), float(NIGHT_ANCHOR), G.night));
    const s: N = exp2(dark.min(ANCHORED[2]).sub(log2(level.max(1e-6)).add(gain))).mul(share).min(8).toVar();
    // 1 - s, without ever reaching zero.
    return exp(s.mul(s.mul(s.div(3).add(0.5)).add(1)).negate());
  }

  constructor(source: Texture) {
    this.source = input(source);
    this.clear = Fn(() => {
      atomicStore(this.bins.element(instanceIndex), uint(0));
    })()
      .compute(BINS)
      .setName('Exposure clear');
    this.count = Fn(() => {
      const at: N = vec2(globalId.xy).add(0.5).div(vec2(GRID[0] * 8, GRID[1] * 8)).toVar();
      const l: N = luminance(tap(this.source, at).rgb);
      const off: N = at.sub(0.5).toVar();
      const centre: N = exp(off.dot(off).mul(-3)).mul(16);
      const bin: N = clamp(log2(l.max(1e-6)).sub(LOW).div(HIGH - LOW).mul(BINS), 0, BINS - 1);
      atomicAdd(this.bins.element(uint(bin)), uint(centre));
    })()
      .compute([GRID[0], GRID[1], 1], [8, 8, 1])
      .setName('Exposure histogram');
    this.adapt = Fn(() => {
      const ev = (i: N): N => float(i).add(0.5).div(BINS).mul(HIGH - LOW).add(LOW);
      const total: N = float(0).toVar();
      Loop(BINS, ({ i }: N) => {
        total.addAssign(float(atomicLoad(this.bins.element(i))));
      });
      const skip: N = total.mul(0.25).toVar();
      const keep: N = total.mul(0.65).toVar();
      const below: N = float(0).toVar();
      const sum: N = float(0).toVar();
      const used: N = float(0).toVar();
      const bright: N = float(LOW).toVar();
      const dark: N = float(LOW).toVar();
      Loop(BINS, ({ i }: N) => {
        const n: N = float(atomicLoad(this.bins.element(i))).toVar();
        const drop: N = n.min(skip).toVar();
        skip.subAssign(drop);
        const take: N = n.sub(drop).min(keep).toVar();
        keep.subAssign(take);
        sum.addAssign(take.mul(ev(i)));
        used.addAssign(take);
        below.addAssign(n);
        dark.assign(below.lessThan(total.mul(DARKEST)).select(ev(i.add(1)), dark));
        bright.assign(below.lessThan(total.mul(0.98)).select(ev(i), bright));
      });
      const average: N = sum.div(used.max(1)).toVar();
      const usual: N = mix(float(DAY_LIGHT), float(NIGHT_LIGHT), G.night);
      const wanted: N = mix(float(DAY_KEY), float(NIGHT_KEY), G.night).sub(mix(usual, average, mix(float(DAY_TRUST), float(TRUST), G.night))).add(smoothstep(...FEW_LAMPS, bright).mul(G.night).mul(OPEN_UP)).toVar();
      const glaring: N = bright.add(wanted).sub(HEADROOM).max(0);
      const target: N = wanted.sub(glaring.min(4).mul(0.3)).clamp(-9, 7).add(Math.log2(GREY)).toVar();
      const s: N = this.state.element(0);
      const now: N = log2(s.x.max(1e-5)).toVar();
      const jump: N = this.snap.max(s.z.lessThan(0.5).select(float(1), float(0))).toVar();
      const k: N = exp(this.dt.mul(target.lessThan(now).select(float(2.4), float(0.9))).negate()).oneMinus();
      // A dead band keeps the picture from breathing.
      const awake: N = smoothstep(0.04, 0.25, target.sub(now).abs());
      s.x.assign(exp2(mix(now, target, k.mul(awake).max(jump))));
      s.y.assign(average);
      s.z.assign(1);
      s.w.assign(bright);

      // Colour of whatever is neither black nor shining, in stops against green.
      const tint: N = vec2(0).toVar();
      const seen: N = float(0).toVar();
      Loop(BALANCE[0] * BALANCE[1], ({ i }: N) => {
        const p: N = vec2(float(i.mod(BALANCE[0])), float(i.div(BALANCE[0]))).add(0.5).div(vec2(...BALANCE));
        const c: N = tap(this.source, p).rgb.max(1e-5).toVar();
        const off: N = log2(luminance(c)).sub(average).sub(0.5).toVar();
        const w: N = exp(off.mul(off).mul(-0.25)).toVar();
        tint.addAssign(log2(vec2(c.r, c.b).div(c.g)).clamp(-1.6, 1.6).mul(w));
        seen.addAssign(w);
      });
      const shift: N = tint.div(seen.max(1e-3)).mul(this.correct.negate()).clamp(-0.8, 0.8).toVar();
      // Brightness stays where the meter put it.
      const level: N = shift.x.mul(0.2126).add(shift.y.mul(0.0722));
      const b: N = this.state.element(1);
      b.assign(mix(b, vec4(vec3(shift.x, 0, shift.y).sub(level), dark), exp(this.dt.mul(-0.7)).oneMinus().max(jump)));
    })()
      .compute(1)
      .setName('Exposure adapt');
  }

  /** Compute steps of one frame. `source` is a small, blurred copy of it. */
  steps(source: Texture, dt: number): N[] {
    this.source.value = source;
    this.dt.value = dt;
    this.snap.value = this.jumping ? 1 : 0;
    this.jumping = Math.max(0, this.jumping - 1);
    return this.computes();
  }

  /** Stops on top of the metered exposure. */
  setBias(stops: number): void {
    this.bias.value = stops;
  }

  /** Share of the light's colour to take out, 0..1. */
  setBalance(share: number): void {
    this.correct.value = share;
  }

  /** Adapt instantly on the next frame. */
  jump(): void {
    this.jumping = SETTLED;
  }

  computes(): N[] {
    return [this.clear, this.count, this.adapt];
  }
}
