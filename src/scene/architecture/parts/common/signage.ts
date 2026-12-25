import { Mat, type MeshWriter, type SignShape, signSlot } from '../../../../engine';
import { bulb, face, nits, tubeLight } from './lamps';
import { raised } from './shapes';

/** Board lying on a wall, centred at x, bottom at y. Returns its width. */
export function wallSign(w: MeshWriter, shape: SignShape, seed: number, x: number, y: number, height: number, maxWidth: number, color: number, glow = 0.42, z = 0.02): number {
  const slot = signSlot(shape, seed);
  const width = Math.min(maxWidth, height * slot.aspect);
  const h = width / slot.aspect;
  w.stream('core').surface(Mat.darkMetal, 0x1c1f22);
  raised(w, x - width / 2 - 0.05, y - 0.05, x + width / 2 + 0.05, y + h + 0.05, z, z + 0.14, 0.03);
  w.surface(Mat.sign, color, { glow, seed }).rect(x - width / 2, y, x + width / 2, y + h, z + 0.15, [...slot.uv]);
  if (glow > 0) face(w, x - width / 2, y, x + width / 2, y + h, z + 0.2, color, glow, 0.4);
  return width;
}

/** Double-sided sign standing out from the wall at x, bottom at y, clear of anything closer than z. Returns its reach. */
export function bladeSign(w: MeshWriter, seed: number, x: number, y: number, height: number, maxReach: number, color: number, glow = 0.42, z = 0): number {
  const slot = signSlot('tall', seed);
  const width = Math.min(maxReach - 0.3, height * slot.aspect);
  const h = width / slot.aspect;
  y += (height - h) / 2;
  const z0 = z + 0.28;
  const t = 0.1;
  w.stream('core').surface(Mat.darkMetal, 0x1c1f22);
  w.box(x - t, y - 0.06, z0 - 0.06, x + t, y + h + 0.06, z0 + width + 0.06, '');
  for (const by of [y + h * 0.15, y + h * 0.85]) w.box(x - 0.04, by - 0.04, 0, x + 0.04, by + 0.04, z0 - 0.06, 'kf');
  w.surface(Mat.sign, color, { glow, seed });
  const [u0, v0, u1, v1] = slot.uv;
  const s = t + 0.01;
  w.quad([x - s, y, z0], [x - s, y, z0 + width], [x - s, y + h, z0 + width], [x - s, y + h, z0], [u0, v0, u1, v1]);
  w.quad([x + s, y, z0 + width], [x + s, y, z0], [x + s, y + h, z0], [x + s, y + h, z0 + width], [u0, v0, u1, v1]);
  if (glow > 0) for (const e of [-1, 1]) w.light('rect', x + e * 0.15, y + h / 2, z0 + width / 2, { color, power: nits(glow) * 0.4, dir: [e, 0, 0], along: [0, 0, 1], w: width, h });
  return z0 + width;
}

const distance = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);

/** Exposed neon tube along a local path, standing off its support. */
export function neonTube(w: MeshWriter, path: readonly (readonly [number, number, number])[], color: number, power = 1.5, r = 0.035, glow = 0.55): void {
  w.stream('core').surface(Mat.neon, color, { glow }).tube(path, r, 4);
  if (power <= 0) return;
  // The bends of a drawn figure count as one bar through its ends.
  const straight = path.length > 6 ? [path[0]!, path[Math.floor(path.length / 2)]!] : path;
  for (let i = 0; i + 1 < straight.length; i++) if (distance(straight[i]!, straight[i + 1]!) > 0.4) tubeLight(w, straight[i]!, straight[i + 1]!, color, glow, r * 2);
}

/** Flat LED strip on the wall plane. */
export function strip(w: MeshWriter, x0: number, y0: number, x1: number, y1: number, z: number, color: number, power = 1.2, glow = 0.45): void {
  w.stream('core').surface(Mat.neon, color, { glow }).rect(x0, y0, x1, y1, z);
  if (power <= 0) return;
  const [m, n] = [(x0 + x1) / 2, (y0 + y1) / 2];
  if (x1 - x0 > y1 - y0) tubeLight(w, [x0, n, z + 0.05], [x1, n, z + 0.05], color, glow, y1 - y0);
  else tubeLight(w, [m, y0, z + 0.05], [m, y1, z + 0.05], color, glow, x1 - x0);
}

/** Flush LED advert with a bezel. */
export function screen(w: MeshWriter, x0: number, y0: number, x1: number, y1: number, z: number, seed: number, color: number, glow = 0.4): void {
  w.stream('core').surface(Mat.darkMetal, 0x15181b);
  raised(w, x0 - 0.1, y0 - 0.1, x1 + 0.1, y1 + 0.1, z, z + 0.2, 0.05);
  w.surface(Mat.screen, color, { glow, seed }).rect(x0, y0, x1, y1, z + 0.21, [0, 0, 1, 1]);
  face(w, x0, y0, x1, y1, z + 0.25, color, glow, 0.35, { shadow: 0.4 });
}

/** Paper lantern of height h hanging from (x, y, z). */
export function lantern(w: MeshWriter, x: number, y: number, z: number, r: number, h: number, color: number, power = 1.5, glow = 0.3): void {
  const long = h > r * 2.9;
  const seed = Math.abs(x * 0.731 + y * 0.317 + z * 0.553) % 1;
  w.stream('detail').prop(long ? 'lantern_paper_long' : 'lantern_paper', x, y, z, { tint: color, glow: glow * 3, scale: h / (long ? 0.8 : 0.42), seed, yaw: seed * 6, wear: 0.4 + seed * 0.5 });
  if (power > 0) bulb(w, x, y - h * 0.55, z, color, 24, { w: r * 2, shadow: 0.15 });
}
