import type { LightOptions, MeshWriter } from '../../../../engine';

type V3 = readonly [number, number, number];
type Extra = Partial<LightOptions>;

/** Luminance of a surface drawn with this glow. */
export const nits = (glow: number): number => glow * glow * 3200;

/** Believable lamp colours. */
export const SODIUM = 0xff8a2a;
export const TUNGSTEN = 0xffb46b;
export const HALOGEN = 0xffd6a4;
export const FLUORESCENT = 0xe6ffe0;
export const LED = 0xdfe9ff;
/** Mercury vapour behind old glass: white with a cast of green. */
export const MERCURY = 0xdcf6e0;
/** Neon behind milk glass, as the resort likes its evenings. */
export const ROSE = 0xffb9c6;
export const AQUA = 0xb4f2ee;
/** The same in bare tubes. */
export const ROSE_TUBE = 0xff6f9f;
export const AQUA_TUBE = 0x55e6e4;
/** Neutral white of a well-kept promenade. */
export const NEUTRAL = 0xfff1de;

/** Bare bulb, lantern or anything round: light in every direction. */
export function bulb(w: MeshWriter, x: number, y: number, z: number, color: number, candela: number, opt: Extra = {}): void {
  w.light('point', x, y, z, { color, power: candela, w: 0.2, ...opt });
}

/** Lamp in a shade, pointing down unless told otherwise. */
export function downlight(w: MeshWriter, x: number, y: number, z: number, color: number, candela: number, angle = 1.05, opt: Extra = {}): void {
  w.light('spot', x, y, z, { color, power: candela, angle, core: 0.4, w: 0.25, ...opt });
}

/** Glowing rectangle in a wall plane, facing out. `share` is how much of it is lit: signs are mostly dark. */
export function face(w: MeshWriter, x0: number, y0: number, x1: number, y1: number, z: number, color: number, glow: number, share = 1, opt: Extra = {}): void {
  w.light('rect', (x0 + x1) / 2, (y0 + y1) / 2, z, { color, power: nits(glow) * share, w: x1 - x0, h: y1 - y0, ...opt });
}

/** Straight tube from a to b. */
export function tubeLight(w: MeshWriter, a: V3, b: V3, color: number, glow: number, diameter = 0.05, opt: Extra = {}): void {
  const [x, y, z] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const length = Math.hypot(x, y, z);
  if (length < 0.05) return;
  w.light('tube', (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2, { color, power: nits(glow), along: [x / length, y / length, z / length], w: length, h: diameter, ...opt });
}
