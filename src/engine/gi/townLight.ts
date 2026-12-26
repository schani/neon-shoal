import { Color, Vector3 } from 'three/webgpu';
import { exp, uniform, vec4 } from 'three/tsl';
import type { Emitter } from '../geometry/meshWriter';
import type { N } from '../nodes';

/** Metres around a lone lamp that its light fills. */
const LONE = 15;
/** Lamplight per square metre of a dense city, as `sumLamps` counts it. */
const DENSE = 7.5;
/** What the haze over a dense city sends back of it. */
const RETURNED = 0.018 / DENSE;
/** Haze reaches this many times as far as the lamps lie from their middle, and as high. */
const WIDE = 1.2;
const HIGH = 0.66;

export interface TownLamps {
  /** Lamplight per square metre, red, green and blue. */
  light: [number, number, number];
  /** Middle of the lamps by strength, xz. */
  middle: [number, number];
  /** How far from it they lie, metres. */
  reach: number;
  /** 0 no lamps → 1 as many to the square metre as in a dense city. */
  share: number;
}

const lum = (r: number, g: number, b: number): number => r * 0.3 + g * 0.6 + b * 0.1;

/** All lamps of the town taken together. */
export function sumLamps(lamps: readonly Emitter[]): TownLamps {
  let [r, g, b, all, x, z, square] = [0, 0, 0, 0, 0, 0, 0];
  for (const l of lamps) {
    const w = lum(l.r, l.g, l.b);
    r += l.r;
    g += l.g;
    b += l.b;
    all += w;
    x += l.x * w;
    z += l.z * w;
    square += (l.x * l.x + l.z * l.z) * w;
  }
  if (!(all > 0)) return { light: [0, 0, 0], middle: [0, 0], reach: LONE, share: 0 };
  x /= all;
  z /= all;
  const area = Math.max(0, square / all - x * x - z * z) + LONE * LONE;
  return { light: [r / area, g / area, b / area], middle: [x, z], reach: Math.sqrt(area), share: Math.min(1, all / area / DENSE) };
}

/** The haze a town gathers over itself, and its lamplight in it. */
export class TownLight {
  private readonly light: N = (uniform as N)(new Color(0, 0, 0));
  private readonly middle: N = (uniform as N)(new Vector3());
  private readonly size: N = (uniform as N)(new Vector3(1, 1, 1));
  private readonly share: N = (uniform as N)(0);

  set(lamps: readonly Emitter[]): void {
    const { light, middle, reach, share } = sumLamps(lamps);
    // Paler than the lamps: most of it has met a wall or the ground.
    const grey = lum(...light) * 0.4;
    this.light.value.fromArray(light).multiplyScalar(0.6).add(pale.setRGB(grey, grey, grey)).multiplyScalar(RETURNED);
    this.middle.value.set(middle[0], 0, middle[1]);
    this.size.value.set(reach * WIDE, reach * HIGH, reach * WIDE);
    this.share.value = share;
  }

  /** Light in the haze at a point (rgb) and how dense it is, 0..1 (a). */
  at(pos: N): N {
    const d: N = pos.sub(this.middle).div(this.size).toConst();
    const away: N = d.dot(d).toConst();
    return vec4(this.light.mul(exp(away.negate())), exp(away.mul(away).negate()).mul(this.share));
  }
}

const pale = new Color();
