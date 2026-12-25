import { ClampToEdgeWrapping, HalfFloatType, LinearFilter, Storage3DTexture, Vector4, type WebGPURenderer } from 'three/webgpu';
import type { N } from '../nodes';
import { blend, currentLook, type Look } from './looks';
import { dot, exp, exp2, float, Fn, globalId, log2, max, min, mix, pow, smoothstep, texture3D, textureStore, uniform, uvec3, vec3, vec4 } from './tsl';

/** Middle grey, scene-linear after exposure. */
export const GREY = 0.18;

/** The table spans this many stops around middle grey. */
const LOW = -9;
const HIGH = 11;
const SIZE = 48;

/** Print stock: density of the deepest black, slope and position of the curve, in stops of exposure. */
const BLACK = 3.4;
const SLOPE = 0.57;
const CENTRE = -1.76;
/** The negative holds highlights: above `KNEE` stops it compresses towards `KNEE + LATITUDE`. */
const KNEE = 2.4;
const LATITUDE = 3.5;
/** Stops above middle grey that leave the paper blank: lamps, neon and glints of the sun. */
const WHITE = 3.65;

/** Channels up to `PURE` stops apart print as they are; `PURE + RICH` is as far as they get. */
const PURE = 1.1;
const RICH = 2;

/** Layers of the negative are sensitive to a little of each other's light, which is what walks neon to white. */
const LAYERS = [0.955, 0.03, 0.015, 0.028, 0.95, 0.022, 0.006, 0.035, 0.959] as const;
/** Dyes of the print absorb a little of each other's light, which is what makes saturated colours dense. */
const DYES = [0.955, 0.03, 0.015, 0.035, 0.935, 0.03, 0.01, 0.045, 0.945] as const;

const byRows = (m: readonly number[], c: N): N => vec3(dot(vec3(m[0], m[1], m[2]), c), dot(vec3(m[3], m[4], m[5]), c), dot(vec3(m[6], m[7], m[8]), c));

const encodeSrgb = (c: N): N => c.lessThanEqual(0.0031308).select(c.mul(12.92), pow(c.max(1e-6), vec3(1 / 2.4)).mul(1.055).sub(0.055));

/** White-balance gains in linear RGB, luminance preserving. */
function balance(temperature: number, tint: number): [number, number, number] {
  const r = Math.exp(temperature * 0.5 + tint * 0.12);
  const g = Math.exp(-tint * 0.24);
  const b = Math.exp(-temperature * 0.7 + tint * 0.12);
  const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return [r / l, g / l, b / l];
}

/** The cast at the brightness of white. */
function normalised([r, g, b]: Look['cast'], w: Look['weights']): [number, number, number] {
  const l = r * w[0] + g * w[1] + b * w[2];
  return [r / l, g / l, b / l];
}

const flatten = (l: Look): number[] => [
  ...balance(l.temperature, l.tint), l.contrast,
  ...l.shadows, l.saturation,
  ...l.mids, l.leaning,
  ...l.highlights, l.toe,
  ...normalised(l.cast, l.weights), l.restraint,
  ...l.weights, 0,
  ...l.base, 0,
];

/**
 * Negative, grade and print as one table: exposed scene-linear colour in, display code values out.
 * Baked on the GPU whenever the look changes.
 */
export class Film {
  readonly glow: N = uniform(1);
  readonly halation: N = uniform(1);
  readonly grain: N = uniform(1);
  readonly vignette: N = uniform(1);
  private readonly table = new Storage3DTexture(SIZE, SIZE, SIZE);
  private readonly values = Array.from({ length: 7 }, () => new Vector4());
  private readonly nodes: N[] = this.values.map((v) => uniform(v));
  private readonly bake: N;
  private look: Look = currentLook('');
  private stale = true;

  constructor() {
    const t = this.table;
    t.name = 'Film';
    t.type = HalfFloatType;
    t.minFilter = t.magFilter = LinearFilter;
    t.wrapS = t.wrapT = t.wrapR = ClampToEdgeWrapping;
    this.bake = Fn(() => {
      const u: N = vec3(globalId).div(SIZE - 1);
      const light: N = exp2(u.mul(HIGH - LOW).add(LOW)).sub(2 ** LOW).mul(GREY);
      textureStore(t, uvec3(globalId), vec4(this.expose(light), 1)).toWriteOnly();
    })()
      .compute([SIZE / 4, SIZE / 4, SIZE / 4], [4, 4, 4])
      .setName('Film');
  }

  /** Stops the look adds to the metered exposure. */
  get key(): number {
    return this.look.key;
  }

  /** Share of the light's colour to balance out. */
  get balance(): number {
    return this.look.balance;
  }

  /** Ease towards the look for `film`; `dt` of a second or more arrives at once. */
  update(renderer: WebGPURenderer, film: string, dt: number): void {
    this.look = blend(this.look, currentLook(film), dt >= 1 ? 1 : 1 - Math.exp(-dt * 4));
    const flat = flatten(this.look);
    this.values.forEach((v, i) => {
      const [x, y, z, w] = flat.slice(i * 4, i * 4 + 4) as [number, number, number, number];
      if (Math.abs(v.x - x) + Math.abs(v.y - y) + Math.abs(v.z - z) + Math.abs(v.w - w) < 1e-4) return;
      v.set(x, y, z, w);
      this.stale = true;
    });
    this.glow.value = this.look.glow;
    this.halation.value = this.look.halation;
    this.grain.value = this.look.grain;
    this.vignette.value = this.look.vignette;
    if (!this.stale) return;
    this.stale = false;
    renderer.compute(this.bake);
  }

  /** Exposed scene-linear colour → display code values. */
  develop(c: N): N {
    const u: N = log2(c.max(0).div(GREY).add(2 ** LOW)).sub(LOW).div(HIGH - LOW).clamp(0, 1);
    return texture3D(this.table, u.mul((SIZE - 1) / SIZE).add(0.5 / SIZE), 0).rgb;
  }

  computes(): N[] {
    return [this.bake];
  }

  dispose(): void {
    this.table.dispose();
  }

  private expose(light: N): N {
    const [a, b, c, d, e, f, g] = this.nodes as [N, N, N, N, N, N, N];
    const lit: N = light.mul(a.xyz).toVar();
    lit.assign(mix(lit, e.xyz.mul(dot(lit, f.xyz)), c.w));
    lit.assign(byRows(LAYERS, lit));

    const x: N = log2(lit.div(GREY).max(2 ** -14)).toVar();
    const level: N = log2(dot(lit, f.xyz).div(GREY).max(2 ** -14)).toVar();
    x.addAssign(c.xyz);
    x.addAssign(b.xyz.mul(smoothstep(0, -4.5, level)));
    x.addAssign(d.xyz.mul(smoothstep(-1, 4, level)));
    const pivot: N = mix(level, max(x.x, x.y, x.z), 0.75).toVar();
    x.assign(pivot.add(x.sub(pivot).mul(b.w)));
    const apart: N = max(x.x, x.y, x.z).sub(min(x.x, x.y, x.z)).max(1e-3).toVar();
    const held: N = apart.min(PURE).add(exp(apart.sub(PURE).max(0).div(-RICH)).oneMinus().mul(RICH));
    x.assign(level.add(x.sub(level).mul(mix(float(1), held.div(apart), e.w))));
    x.addAssign(d.w.mul(smoothstep(-1.5, -3.5, level)).mul(smoothstep(-7, -4, level)));
    x.assign(x.add(1).mul(a.w).sub(1));

    const over: N = x.sub(KNEE).max(0);
    x.assign(x.min(KNEE).add(exp(over.div(-LATITUDE)).oneMinus().mul(LATITUDE)));
    const density: N = float(BLACK).div(exp(x.sub(CENTRE).mul(SLOPE)).add(1)).sub(BLACK / (Math.exp((WHITE - CENTRE) * SLOPE) + 1)).max(0).toVar();
    const shown: N = pow(vec3(10), byRows(DYES, density).negate()).toVar();
    return encodeSrgb(shown.mul(g.xyz.oneMinus()).add(g.xyz).clamp(0, 1));
  }
}
