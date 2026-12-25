import { Vector4 } from 'three/webgpu';
import type { N } from '../nodes';
import { uniform } from './tsl';

type Rgb = readonly [number, number, number];

/** A colour grade. Every field interpolates, so grades cross-fade. */
interface Grade {
  /** -1 cold … 1 warm, and -1 green … 1 magenta. */
  temperature: number;
  tint: number;
  contrast: number;
  saturation: number;
  /** Extra saturation for muted colours only. */
  vibrance: number;
  /** Multipliers for dark and bright tones. */
  shadows: Rgb;
  highlights: Rgb;
  /** Added to black, display-linear. */
  lift: Rgb;
  gain: number;
  /** Channel weights the saturation pivots around: a coloured filter for monochrome. */
  weights: Rgb;
  /** How far the hottest highlights travel towards white. */
  bleach: number;
  /** Multipliers on the lens settings. */
  glow: number;
  grain: number;
  vignette: number;
}

const NEUTRAL: Grade = {
  temperature: 0,
  tint: 0,
  contrast: 1.16,
  saturation: 1.04,
  vibrance: 0.12,
  shadows: [0.95, 0.99, 1.07],
  highlights: [1.03, 1, 0.97],
  lift: [0, 0, 0],
  gain: 1,
  weights: [0.2126, 0.7152, 0.0722],
  bleach: 0.42,
  glow: 1,
  grain: 1,
  vignette: 1,
};

const TABLE: Record<string, Grade> = {
  neutral: NEUTRAL,
  'Teal rain': { ...NEUTRAL, temperature: -0.22, contrast: 1.24, saturation: 0.92, vibrance: 0, shadows: [0.5, 1, 1.14], highlights: [1.2, 1, 0.78], lift: [0, 0.004, 0.007] },
  'Kodak night': { ...NEUTRAL, temperature: 0.14, tint: 0.04, contrast: 1.28, saturation: 1, vibrance: 0.3, shadows: [0.8, 0.96, 1.2], highlights: [1.24, 1.02, 0.7], lift: [0.007, 0.004, 0.01], bleach: 0.6, grain: 1.9 },
  Vapor: { ...NEUTRAL, tint: 0.18, contrast: 1, saturation: 1.12, vibrance: 0.3, shadows: [0.94, 0.84, 1.3], highlights: [1.12, 0.93, 1.05], lift: [0.014, 0.006, 0.026], glow: 1.35 },
  Bleach: { ...NEUTRAL, contrast: 1.44, saturation: 0.4, vibrance: 0, shadows: [0.94, 1, 1.07], highlights: [1.05, 1.01, 0.94], gain: 1.12, bleach: 0.8, grain: 1.6 },
  Sodium: { ...NEUTRAL, temperature: 0.55, tint: -0.1, contrast: 1.24, saturation: 0.6, vibrance: 0, shadows: [1.05, 0.95, 0.78], highlights: [1.22, 0.98, 0.58], lift: [0.006, 0.002, 0] },
  Mono: { ...NEUTRAL, contrast: 1.26, saturation: 0, vibrance: 0, shadows: [0.98, 1, 1.03], highlights: [1.02, 1, 0.98], weights: [0.45, 0.42, 0.13], gain: 1.12, bleach: 0.2, grain: 2.2, vignette: 1.3 },
  Dream: { ...NEUTRAL, temperature: 0.06, tint: 0.08, contrast: 0.9, saturation: 1.06, vibrance: 0.25, shadows: [0.98, 0.96, 1.12], highlights: [1.06, 0.99, 1.02], lift: [0.02, 0.015, 0.028], gain: 1.05, glow: 2.1, grain: 0.6, vignette: 0.8 },
};

/** Grade names, neutral first. */
export const GRADES: readonly string[] = Object.keys(TABLE);

/** White-balance gains in linear RGB, luminance preserving. */
function balance(temperature: number, tint: number): Rgb {
  const r = Math.exp(temperature * 0.5 + tint * 0.12);
  const g = Math.exp(-tint * 0.24);
  const b = Math.exp(-temperature * 0.7 + tint * 0.12);
  const l = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return [r / l, g / l, b / l];
}

const flatten = (g: Grade): number[] => [
  ...balance(g.temperature, g.tint), g.contrast,
  ...g.shadows, g.saturation,
  ...g.highlights, g.vibrance,
  ...g.lift, g.gain,
  ...g.weights, g.bleach,
  g.glow, g.grain, g.vignette, 0,
];

/** The grade in use as shader uniforms, easing towards the chosen one. */
export class GradeUniforms {
  private readonly values = Array.from({ length: 6 }, () => new Vector4());
  private readonly nodes: N[] = this.values.map((v) => uniform(v));
  private now = flatten(NEUTRAL);

  readonly balance: N = this.nodes[0].xyz;
  readonly contrast: N = this.nodes[0].w;
  readonly shadows: N = this.nodes[1].xyz;
  readonly saturation: N = this.nodes[1].w;
  readonly highlights: N = this.nodes[2].xyz;
  readonly vibrance: N = this.nodes[2].w;
  readonly lift: N = this.nodes[3].xyz;
  readonly gain: N = this.nodes[3].w;
  readonly weights: N = this.nodes[4].xyz;
  readonly bleach: N = this.nodes[4].w;
  readonly glow: N = this.nodes[5].x;
  readonly grain: N = this.nodes[5].y;
  readonly vignette: N = this.nodes[5].z;

  constructor() {
    this.update('neutral', 1e3);
  }

  update(name: string, dt: number): void {
    const goal = flatten(TABLE[name] ?? NEUTRAL);
    const k = 1 - Math.exp(-dt * 4);
    this.now = this.now.map((v, i) => v + (goal[i]! - v) * k);
    this.values.forEach((v, i) => v.fromArray(this.now, i * 4));
  }
}
