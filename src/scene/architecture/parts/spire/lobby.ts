import { Mat, type MeshWriter } from '../../../../engine';
import { dark, lit, metal } from './look';
import { word } from './mark';
import type { Front } from './shaft';
import { cheek, shelf } from './solids';

/** Room one lift takes along the wall. */
const LIFT = 1.62;

/** Lift doors in deep steel portals along the far wall of a hall between x0 and x1, as many as fit up to `most`; `shine` is how brightly they stand in the light of the room. */
export function lifts(w: MeshWriter, f: Front, x0: number, x1: number, z: number, shine: number, most = 3): void {
  const { c, k } = f;
  const n = Math.min(most, Math.floor((x1 - x0) / LIFT));
  const front = z + 0.24;
  const top = 2.28;
  for (let i = 0; i < n; i++) {
    const [m, seed] = [(x0 + x1) / 2 + (i - (n - 1) / 2) * LIFT, c.crnd(455 + i)];
    metal(w, k);
    w.box(m - 0.68, 0.02, z, m - 0.53, top + 0.2, front, 'kb').box(m + 0.53, 0.02, z, m + 0.68, top + 0.2, front, 'kb').box(m - 0.53, top, z, m + 0.53, top + 0.2, front, 'kblr');
    dark(w).rect(m - 0.53, 0.02, m + 0.53, top, z + 0.1);
    // One in six stands open on its lit cabin.
    if (seed < 0.17) {
      lit(w, 0xf2ead8, 0.2).rect(m - 0.5, 0.02, m + 0.5, top, z + 0.105);
      w.surface(Mat.steel, 0x8a9094, { wear: 0.2, glow: 0.12 }).rect(m - 0.5, 0.95, m + 0.5, 1.02, z + 0.11);
      cheek(w, m - 0.5, 0.02, top, z + 0.105, z + 0.2, 1);
      cheek(w, m + 0.5, 0.02, top, z + 0.105, z + 0.2, -1);
    } else {
      w.surface(Mat.steel, 0xa8adb0, { wear: 0.15, glow: shine });
      for (const s of [-1, 1]) w.rect(m + (s < 0 ? -0.525 : 0.008), 0.03, m + (s < 0 ? -0.008 : 0.525), top - 0.01, z + 0.12);
    }
    dark(w).rect(m - 0.11, top + 0.05, m + 0.11, top + 0.15, front + 0.002);
    lit(w, seed < 0.6 ? 0xffa040 : 0xbfd8ff, 0.4).rect(m - 0.03 - 0.05 * seed, top + 0.075, m + 0.05 * seed, top + 0.125, front + 0.004);
    lit(w, 0xfff0d8, 0.4).rect(m + 0.59, 1.08, m + 0.62, 1.11, front + 0.002);
  }
}

/** Desk before the far wall at depth z, seen against the light, and the owner's name over it where the wall is lit. */
export function desk(w: MeshWriter, f: Front, x: number, z: number, back: number, named: boolean): void {
  w.surface(Mat.polishedStone, 0x2a2c2e, { wear: 0.2 }).box(x - 0.95, 0.02, z - 0.3, x + 0.95, 1.08, z + 0.3, 'b');
  w.surface(Mat.steel, 0x9aa0a4, { wear: 0.2 }).box(x - 1, 1.08, z - 0.35, x + 1, 1.12, z + 0.35, '');
  dark(w).box(x + 0.25, 1.2, z - 0.05, x + 0.7, 1.46, z - 0.02, '').box(x + 0.45, 1.12, z - 0.07, x + 0.5, 1.2, z - 0.02, 'b');
  lit(w, f.d.b.rnd(149) < 0.7 ? 0xdfe9ff : 0xffdcae, 0.35);
  shelf(w, x - 0.9, x + 0.9, 1.076, z + 0.31, z + 0.34, false);
  if (named) word(w, f, x, 1.95, 0.24, 1.7, back + 0.24, 0);
}
