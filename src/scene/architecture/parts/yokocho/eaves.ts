import { Mat, type MatId, type MeshWriter, signSlot } from '../../../../engine';
import { bulb, canvasAwning, cloth } from '../common';

/** Width of a pantile. */
const TILE = 0.27;
const WAVE = [0, 0.03, 0.012, 0] as const;

/** Front ends of a course of pantiles along local x from x0 to x1: top of the slope at (y, z), facing +z. */
export function tileEnds(w: MeshWriter, x0: number, x1: number, y: number, z: number): void {
  const n = Math.max(1, Math.round((x1 - x0) / TILE));
  const s = (x1 - x0) / n;
  for (let i = 0; i < n; i++)
    for (let k = 0; k < 3; k++) {
      const [a, b] = [x0 + s * (i + k / 3), x0 + s * (i + (k + 1) / 3)];
      const [ya, yb] = [y + WAVE[k]!, y + WAVE[k + 1]!];
      w.quad([a, y - 0.03, z], [b, y - 0.03, z], [b, yb, z], [a, ya, z]);
    }
}

export type Cover = 'tiles' | 'tin' | 'canvas';

/** Small roof over a front or window, leaning on the wall from (y, 0) down to (y - drop, reach). */
export function pent(w: MeshWriter, x0: number, x1: number, y: number, reach: number, drop: number, cover: Cover, color: number, timber: number, seed: number, z = 0): void {
  if (cover === 'canvas') {
    w.push().translate(0, 0, z);
    canvasAwning(w, x0, x1, y, reach, drop, color, 0.9);
    w.pop();
    return;
  }
  const [mat, thick]: [MatId, number] = cover === 'tiles' ? [Mat.roofTile, 0.05] : [seed < 0.5 ? Mat.rustCorrugated : Mat.corrugated, 0.018];
  const [lo, z1] = [y - drop, z + reach];
  const run = Math.hypot(drop, reach);
  w.stream('core').surface(mat, color, { wear: 0.85 });
  w.quad([x0, lo, z1], [x1, lo, z1], [x1, y, z], [x0, y, z], [0, 0, x1 - x0, run]);
  if (cover === 'tiles') tileEnds(w, x0, x1, lo, z1 + 0.012);
  else w.rect(x0, lo - thick, x1, lo, z1);
  // Boards, rafters and a wall plate below.
  w.surface(Mat.wood, timber, { wear: 0.8 });
  const [t, u] = [thick, thick + 0.018];
  w.quad([x0, y - u, z], [x1, y - u, z], [x1, lo - u, z1 - 0.02], [x0, lo - u, z1 - 0.02]);
  for (const [x, s] of [[x0, -1], [x1, 1]] as const) {
    const q = [[x, lo - t - 0.05, z1], [x, y - t - 0.05, z], [x, y + 0.01, z], [x, lo + 0.01, z1]] as const;
    if (s > 0) w.quad(q[0], q[1], q[2], q[3]);
    else w.quad(q[1], q[0], q[3], q[2]);
  }
  w.stream('detail').surface(Mat.wood, timber, { wear: 0.8 });
  const n = Math.max(2, Math.round((x1 - x0) / 0.45));
  for (let i = 0; i <= n; i++) {
    const x = x0 + 0.025 + ((x1 - x0 - 0.05) * i) / n;
    const [a, b] = [x - 0.02, x + 0.02];
    w.quad([a, y - u - 0.05, z], [b, y - u - 0.05, z], [b, lo - u - 0.05, z1 - 0.05], [a, lo - u - 0.05, z1 - 0.05]);
    w.quad([a, y - u - 0.05, z], [a, lo - u - 0.05, z1 - 0.05], [a, lo - u, z1 - 0.05], [a, y - u, z]);
    w.quad([b, lo - u - 0.05, z1 - 0.05], [b, y - u - 0.05, z], [b, y - u, z], [b, lo - u, z1 - 0.05]);
  }
  if (cover === 'tiles') {
    w.stream('core').surface(Mat.galvanised, 0x8f8b80, { wear: 0.9 }).box(x0, y - 0.01, z, x1, y + 0.09, z + 0.03, 'kb');
    w.push().translate((x0 + x1) / 2, y, z).rotate('x', -Math.atan2(reach, drop));
    if (seed < 0.6) w.decal('moss', (seed - 0.5) * (x1 - x0), -run, (seed - 0.5) * (x1 - x0) + 1.1, -run + 0.5, 0, { seed });
    w.pop();
  }
}

/** Split curtain on a bamboo pole, dyed plain or with the name of the house. */
export function noren(w: MeshWriter, x0: number, x1: number, y: number, drop: number, z: number, color: number, seed: number): void {
  w.stream('detail').surface(Mat.timber, 0x8a7448, { wear: 0.6 }).tube([[x0 - 0.08, y, z], [x1 + 0.08, y, z]], 0.014, 5);
  const [u0, v0, u1, v1] = signSlot('noren', (seed * 5.7) % 1, { color }).uv;
  const lettered = seed < 0.7;
  w.stream('core').surface(lettered ? Mat.sign : Mat.fabric, lettered ? 0xffffff : color, { wear: 0.55, seed });
  const n = Math.max(2, Math.round((x1 - x0) / 0.42));
  const s = (x1 - x0) / n;
  for (let i = 0; i < n; i++) {
    const k = (seed * 7.3 + i * 0.41) % 1;
    cloth(w, x0 + s * i + 0.008, x0 + s * (i + 1) - 0.008, y + 0.015, drop + k * 0.015, z, { folds: 0.75, depth: 0.022 + 0.02 * k, lean: 0.05 * (k - 0.3), seed: k, print: lettered ? [u0 + ((u1 - u0) * i) / n, v0, u0 + ((u1 - u0) * (i + 1)) / n, v1] : undefined });
  }
}

/** Paper lantern on its hook below (x, y, z). */
export function lampion(w: MeshWriter, x: number, y: number, z: number, color: number, seed: number, light = true): void {
  const scale = 0.8 + seed * 0.4;
  w.prop(seed > 0.8 ? 'lantern_paper_long' : 'lantern_paper', x, y, z, { tint: color, glow: 0.8 + seed * 0.4, scale, seed, wear: 0.4 + 0.5 * seed, yaw: seed * 6 });
  if (light) bulb(w, x, y - 0.24 * scale, z, color, 26, { w: 0.3, range: 5, shadow: 0.2 });
}
