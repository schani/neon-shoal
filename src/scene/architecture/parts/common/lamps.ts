import { type LightOptions, Mat, type MeshWriter } from '../../../../engine';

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

/** Bulbs on a slack cable from a to b, a few of them out. */
export function festoon(w: MeshWriter, a: V3, b: V3, sag: number, seed: number, color = TUNGSTEN): void {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const at = (t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
  w.stream('detail').surface(Mat.rubber, 0x16181a, { wear: 0.6 }).tube(Array.from({ length: 7 }, (_, i) => at(i / 6)), 0.008, 3);
  const n = Math.max(2, Math.round(l / 0.45));
  let on = 0;
  for (let i = 0; i < n; i++) {
    const [x, y, z] = at((i + 0.5) / n);
    if ((seed * 13.7 + i * 0.381) % 1 < 0.13) w.surface(Mat.plastic, 0x8f8a80, { wear: 0.5 });
    else w.surface(Mat.neon, color, { glow: 0.62 }), on++;
    w.box(x - 0.024, y - 0.085, z - 0.024, x + 0.024, y - 0.02, z + 0.024, 't');
  }
  const parts = Math.max(1, Math.round(l / 4));
  for (let i = 0; i < parts; i++) {
    const [p, q] = [at((i + 0.08) / parts), at((i + 0.92) / parts)];
    const long = (0.84 * l) / parts;
    w.light('tube', (p[0] + q[0]) / 2, (p[1] + q[1]) / 2 - 0.06, (p[2] + q[2]) / 2, { color, power: (18 * on) / parts / (long * 0.1), along: [(q[0] - p[0]) / long, (q[1] - p[1]) / long, (q[2] - p[2]) / long], w: long, h: 0.1 });
  }
}
