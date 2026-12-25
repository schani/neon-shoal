import type { Texture } from 'three/webgpu';
import { G } from '../globals';
import type { N } from '../nodes';
import { Computed } from './computed';
import type { DepthOfFieldPass } from './depthOfField';
import type { Exposure } from './exposure';
import { GREY } from './film';
import { input, tap } from './screenPass';
import { float, int, max, mix, texture, vec2, vec3, vec4 } from './tsl';

const LEVELS = 7;
/** Share of each level that comes from the next wider one: slow fall-off, like light scattered inside a lens. */
const SPREAD = 0.74;
/** The same for halation, which stays close to its source. */
const HALO = [0.9, 0.72, 0.4, 0.15, 0, 0] as const;
/** Exposed values, as multiples of middle grey, above which film base reflects and anamorphic glass flares. */
const HALATES = 9;
const FLARES = 90;
/** By day both take this many times more: a sunlit wall is no lamp. */
const DAYLIGHT = 4.5;
const above = (threshold: number): N => mix(float(threshold * DAYLIGHT), float(threshold), G.night);

const texelOf = (t: N): N => vec2(1).div(vec2(t.size(int(0))));

/**
 * Light that goes astray in the lens and in the film. The frame is blurred at seven scales and mixed back without a
 * threshold, so energy is kept. Alpha carries halation: red light that passes the film, bounces off its base and
 * exposes the layers again, around highlights only.
 * The very brightest points additionally smear into horizontal anamorphic streaks.
 */
export class GlarePass {
  private readonly down: Computed[] = [];
  private readonly up: Computed[] = [];
  private readonly streaks: Computed[] = [];
  private readonly ghost: Computed;
  private readonly sharp: N;
  /** Streaks and ghosts. */
  flares = true;

  constructor(sharp: Texture, dof: DepthOfFieldPass, exposure: Exposure) {
    this.sharp = input(sharp);
    const of = (s: Computed): N => texture(s.texture);
    for (let i = 0; i < LEVELS; i++) this.down.push(new Computed(`Glare down ${i}`, (here) => (i ? this.shrink(of(this.down[i - 1]!), here) : this.first(dof, exposure, here))));
    for (let i = LEVELS - 2; i >= 0; i--) this.up[i] = new Computed(`Glare up ${i}`, (here) => this.grow(of(this.up[i + 1] ?? this.down[i + 1]!), of(this.down[i]!), HALO[i]!, here));
    for (let i = 0; i < 3; i++) this.streaks.push(new Computed(`Streak ${i}`, (here) => this.streak(of(this.streaks[i - 1] ?? this.down[1]!), i, exposure, here)));
    this.ghost = new Computed('Lens ghosts', (here) => this.bounce(of(this.down[3]!), exposure, here));
  }

  /** Wide, normalised glare. a: exposed halation. */
  get texture(): Texture {
    return this.up[0]!.texture;
  }
  get streakTexture(): Texture {
    return this.streaks[2]!.texture;
  }
  /** Exposed light of the very brightest points, out of focus, as it bounces between lens elements. */
  get ghostTexture(): Texture {
    return this.ghost.texture;
  }
  /** Half-resolution copy of the frame. */
  get half(): Texture {
    return this.down[0]!.texture;
  }
  /** 1/16 resolution copy of the frame. */
  get small(): Texture {
    return this.down[3]!.texture;
  }

  resize(width: number, height: number): void {
    const size = (i: number): [number, number] => [Math.max(2, width >> (i + 1)), Math.max(2, height >> (i + 1))];
    for (const level of [this.down, this.up]) level.forEach((s, i) => s.resize(...size(i)));
    for (const s of this.streaks) s.resize(size(3)[0], size(1)[1]);
    this.ghost.resize(...size(4));
  }

  watch(sharp: Texture): void {
    this.sharp.value = sharp;
  }

  steps(flares = this.flares): Computed[] {
    return [...this.down, ...this.up.toReversed(), ...(flares ? [...this.streaks, this.ghost] : [])];
  }

  dispose(): void {
    for (const s of this.steps(true)) s.dispose();
  }

  /** 13-tap downsample of overlapping boxes. `weigh` tames single hot pixels on the first level. */
  private boxes(read: (offset: N) => N, weigh: boolean): N {
    const at = (x: number, y: number): N => read(vec2(x, y)).toVar();
    const c = [at(-2, -2), at(0, -2), at(2, -2), at(-1, -1), at(1, -1), at(-2, 0), at(0, 0), at(2, 0), at(-1, 1), at(1, 1), at(-2, 2), at(0, 2), at(2, 2)] as N[];
    const groups: [number, number[]][] = [[0.5, [3, 4, 8, 9]], [0.125, [0, 1, 5, 6]], [0.125, [1, 2, 6, 7]], [0.125, [5, 6, 10, 11]], [0.125, [6, 7, 11, 12]]];
    const sum: N = vec4(0).toVar();
    const total: N = float(0).toVar();
    for (const [w, ids] of groups) {
      const mean: N = ids.map((i) => c[i]!).reduce((a, b) => a.add(b)).mul(0.25).toVar();
      const k: N = weigh ? float(w).div(mean.a.mul(0.002).add(1)) : float(w);
      sum.addAssign(mean.mul(k));
      total.addAssign(k);
    }
    return sum.div(total);
  }

  private first(dof: DepthOfFieldPass, exposure: Exposure, here: N): N {
    const px: N = texelOf(this.sharp).toVar();
    const gain: N = exposure.value.div(GREY).toVar();
    return this.boxes((o) => {
      const q: N = here.add(o.mul(px)).toVar();
      const c: N = dof.compose(tap(this.sharp, q), q).toVar();
      const over: N = c.r.mul(gain).sub(above(HALATES)).max(0);
      return vec4(c, over.div(over.mul(0.004).add(1)));
    }, true);
  }

  private shrink(source: N, here: N): N {
    const px: N = texelOf(source).toVar();
    return this.boxes((o) => tap(source, here.add(o.mul(px))), false);
  }

  private grow(smaller: N, own: N, halo: number, here: N): N {
    const px: N = texelOf(smaller).toVar();
    const sum: N = tap(smaller, here).mul(4).toVar();
    for (const [x, y, w] of [[-1, 0, 2], [1, 0, 2], [0, -1, 2], [0, 1, 2], [-1, -1, 1], [1, -1, 1], [-1, 1, 1], [1, 1, 1]] as const) {
      sum.addAssign(tap(smaller, here.add(vec2(x, y).mul(px))).mul(w));
    }
    return mix(tap(own, here), sum.div(16), vec4(vec3(SPREAD), halo));
  }

  /** What is left of the brightest points, spread over a disc of the iris' shape. */
  private bounce(source: N, exposure: Exposure, here: N): N {
    const px: N = texelOf(source).toVar();
    const sum: N = vec3(0).toVar();
    for (let i = 0; i < 16; i++) {
      const r = Math.sqrt((i + 0.5) / 16) * 5;
      const a = i * 2.39996323;
      const c: N = tap(source, here.add(vec2(Math.cos(a) * r * 0.8, Math.sin(a) * r * 1.25).mul(px))).rgb.mul(exposure.value).toVar();
      const peak: N = max(c.r, c.g, c.b).toVar();
      const over: N = peak.sub(above(FLARES * GREY * 0.25)).max(0);
      sum.addAssign(c.mul(over.div(over.mul(0.05).add(1)).div(peak.max(1e-3))));
    }
    return vec4(sum.div(16), 1);
  }

  /** Three passes of seven taps, each four times wider, reach a fifth of the frame. */
  private streak(source: N, pass: number, exposure: Exposure, here: N): N {
    const stride = 4 ** pass;
    const px: N = pass ? texelOf(source).x.toVar() : texelOf(source).x.mul(4).toVar();
    const sum: N = vec3(0).toVar();
    const total: N = float(0).toVar();
    for (let i = -3; i <= 3; i++) {
      const w = 0.965 ** Math.abs(i * stride);
      const c: N = tap(source, here.add(vec2(px.mul(i * stride), 0))).rgb.toVar();
      if (pass === 0) {
        const peak: N = max(c.r, c.g, c.b).mul(exposure.value).div(GREY).toVar();
        const over: N = peak.sub(above(FLARES)).max(0);
        c.mulAssign(over.div(over.mul(0.002).add(1)).div(peak.max(1e-3)));
      }
      sum.addAssign(c.mul(w));
      total.addAssign(w);
    }
    return vec4(sum.div(total), 1);
  }
}
