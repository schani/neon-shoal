import type { Texture } from 'three/webgpu';
import { G } from '../globals';
import type { RadianceVolume } from '../gi/radianceVolume';
import type { N } from '../nodes';
import { SKY } from '../sky/skyState';
import { GREY } from './film';
import { input, tap } from './screenPass';
import { V, worldAt } from './view';
import { atomicAdd, atomicLoad, atomicStore, clamp, exp, exp2, float, Fn, globalId, If, instancedArray, instanceIndex, log2, Loop, luminance, mix, smoothstep, storage, uint, uniform, vec2, vec3, vec4 } from './tsl';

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

/** Where the average of the image should land, in stops from middle grey. Night is printed as night: from above, and down in the streets. */
const DAY_KEY = -0.3;
const NIGHT_KEY = [-0.85, -1.6] as const;
/** The same for a large town from above. A small one lies in a black sea and stays brighter. */
const CITY_KEY = -1.05;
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
/** Where a grey card facing the sun may print, in stops from middle grey: far away, and close, where faces have to keep their features. */
const SUNLIT = [2.4, 1.75] as const;
/** Those distances, in metres. */
const FACES = [50, 15] as const;
const CARD = 0.2;
/** Share of the frame the sun has to light before it sets the exposure, and where it does so alone. */
const SUNNY = [0.01, 0.05] as const;
/** Cover of the sky from which there is no sun to speak of. */
const CLOUDED = [0.3, 0.6] as const;
/** Farther away than this many metres is sky. */
const SKY_FROM = 400;
/** The darkest share of the frame that is printed black, how much of its light goes (by day in the street and from above, at night, and at night from above, where that is roofs and trees; in a hamlet it is whole houses, and none goes), and the range in stops from middle grey where it may. */
const DARKEST = 0.01;
const DAY_ANCHOR = [0.8, 0.5] as const;
const NIGHT_ANCHOR = 0.7;
const ROOF_ANCHOR = 0.65;
const ANCHORED = [-5.5, -3.8, -2.2] as const;

/** 1 for a night seen from above, once lamps are its light. */
export const OVERHEAD: N = smoothstep(0.5, 0.72, G.night).mul(G.street.oneMinus());

/**
 * Auto-exposure from a log-luminance histogram, kept entirely on the GPU.
 * The darkest and brightest shares of the frame are ignored, so neither black water nor neon steers it.
 */
export class Exposure {
  /** Two more than the histogram has: what the sun lights, and what of it is close. */
  private readonly bins: N = instancedArray(BINS + 2, 'uint').toAtomic();
  /** x: exposure multiplier, y: metered average, z: 1 once started, w: highlights. Then stops of white balance, w: the darkest part of the frame. Then x: `held`. */
  private readonly state: N = instancedArray(3, 'vec4');
  private readonly read: N = storage(this.state.value, 'vec4', 3).toReadOnly();
  private readonly source: N;
  private readonly image: N;
  private readonly dt: N = uniform(1 / 60);
  private readonly bias: N = uniform(0);
  private readonly key: N = uniform(0);
  private readonly snap: N = uniform(1);
  /** Frames for which it still follows at once. */
  private jumping = SETTLED;
  private readonly correct: N = uniform(0);
  private readonly clear: N;
  private readonly count: N;
  private readonly adapt: N;
  /** Multiplier for scene-linear colour. */
  readonly value: N = this.read.element(0).x.mul(exp2(this.bias.add(this.key)));
  /** The same without the photographer's own stops. */
  readonly metered: N = this.read.element(0).x.mul(exp2(this.key));
  /** White balance: leaves some of the prevailing colour of the light, as an eye or a colourist would. */
  readonly balance: N = exp2(this.read.element(1).xyz);

  /** Stops by which the sun holds the exposure down. The shade gets them back. */
  readonly held: N = this.read.element(2).x;

  /** What is left of `level`, a scene luminance, once the black of the print sits on the darkest part of the frame. */
  anchor(level: N): N {
    const gain: N = log2(this.value.div(GREY)).add(this.held).toVar();
    const dark: N = this.read.element(1).w.add(gain).toVar();
    const share: N = smoothstep(ANCHORED[0], ANCHORED[1], dark).mul(mix(mix(mix(float(DAY_ANCHOR[0]), float(DAY_ANCHOR[1]), G.aloft), float(NIGHT_ANCHOR), G.night), float(ROOF_ANCHOR).mul(G.homely.oneMinus()), OVERHEAD));
    const s: N = exp2(dark.min(ANCHORED[2]).sub(log2(level.max(1e-6)).add(gain))).mul(share).min(8).toVar();
    // 1 - s, without ever reaching zero.
    return exp(s.mul(s.mul(s.div(3).add(0.5)).add(1)).negate());
  }

  constructor(source: Texture, gi: RadianceVolume) {
    this.source = input(source);
    // Inputs that start with the same texture would share one binding.
    this.image = input(source.clone());
    // Light the sun throws on a grey card, as log2.
    const sun: N = log2(luminance(G.sunColor).mul(CARD / Math.PI).max(1e-6));
    this.clear = Fn(() => {
      atomicStore(this.bins.element(instanceIndex), uint(0));
    })()
      .compute(BINS + 2)
      .setName('Exposure clear');
    this.count = Fn(() => {
      const at: N = vec2(globalId.xy).add(0.5).div(vec2(GRID[0] * 8, GRID[1] * 8)).toVar();
      const l: N = luminance(tap(this.source, at).rgb);
      const off: N = at.sub(0.5).toVar();
      const centre: N = exp(off.dot(off).mul(-3)).mul(16);
      const bin: N = clamp(log2(l.max(1e-6)).sub(LOW).div(HIGH - LOW).mul(BINS), 0, BINS - 1);
      atomicAdd(this.bins.element(uint(bin)), uint(centre));
      const near: N = tap(this.image, at).a.toVar();
      If(G.night.lessThan(1).and(near.greaterThan(1 / SKY_FROM)).and(log2(l.max(1e-6)).greaterThan(sun.sub(1.5))), () => {
        const ray: N = worldAt(at, float(0.5)).sub(V.position).toVar();
        const along: N = ray.dot(V.invView.element(2).xyz).negate().toVar();
        // A little before the surface, in the open air.
        const pos: N = V.position.add(ray.mul(near.reciprocal().sub(0.5).max(0).div(along)));
        const lit: N = centre.mul(gi.sunVisibility(pos)).toVar();
        atomicAdd(this.bins.element(uint(BINS)), uint(lit));
        atomicAdd(this.bins.element(uint(BINS + 1)), uint(lit.mul(smoothstep(...FACES, near.reciprocal()))));
      });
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
      const key: N = mix(mix(float(DAY_KEY), mix(float(NIGHT_KEY[0]), float(NIGHT_KEY[1]), G.street), G.night), float(CITY_KEY), OVERHEAD.mul(SKY.city));
      const wanted: N = key.sub(mix(usual, average, mix(float(DAY_TRUST), float(TRUST), G.night))).add(smoothstep(...FEW_LAMPS, bright).mul(G.night).mul(OPEN_UP)).toVar();
      const glaring: N = bright.add(wanted).sub(HEADROOM).max(0);
      const lit: N = float(atomicLoad(this.bins.element(uint(BINS)))).toVar();
      const close: N = float(atomicLoad(this.bins.element(uint(BINS + 1)))).div(lit.max(1));
      const sunny: N = smoothstep(...SUNNY, lit.div(total.max(1))).mul(smoothstep(...CLOUDED, SKY.cover).oneMinus()).mul(G.night.oneMinus());
      const held: N = sun.add(wanted).add(this.key).sub(mix(float(SUNLIT[0]), float(SUNLIT[1]), close)).clamp(0, 2).mul(sunny).toVar();
      const target: N = wanted.sub(glaring.min(4).mul(0.3)).sub(held).clamp(-9, 7).add(Math.log2(GREY)).toVar();
      const s: N = this.state.element(0);
      const now: N = log2(s.x.max(1e-5)).toVar();
      const jump: N = this.snap.max(s.z.lessThan(0.5).select(float(1), float(0))).toVar();
      const k: N = exp(this.dt.mul(target.lessThan(now).select(float(2.4), float(0.9))).negate()).oneMinus();
      // A dead band keeps the picture from breathing.
      const follow = (from: N, to: N): N => mix(from, to, k.mul(smoothstep(0.04, 0.25, to.sub(from).abs())).max(jump));
      s.x.assign(exp2(follow(now, target)));
      s.y.assign(average);
      s.z.assign(1);
      s.w.assign(bright);
      const h: N = this.state.element(2);
      h.x.assign(follow(h.x, held));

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

  /** Compute steps of one frame. `source` is a small, blurred copy of `image`, whose alpha is inverse depth. */
  steps(source: Texture, image: Texture, dt: number): N[] {
    this.source.value = source;
    this.image.value = image;
    this.dt.value = dt;
    this.snap.value = this.jumping ? 1 : 0;
    this.jumping = Math.max(0, this.jumping - 1);
    return this.computes();
  }

  /** Stops on top of the metered exposure: the photographer's and the colourist's. */
  setBias(stops: number, key: number): void {
    this.bias.value = stops;
    this.key.value = key;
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
