import { Mat, type MeshWriter, type PropName } from '../../../../engine';
import { boss } from './solids';

/** What the firm is proud of having made, and how much larger than life its replica is. */
const RELICS: readonly (readonly [PropName, number])[] = [['film_camera', 2.2], ['radio_transceiver', 1.1], ['tv_wood', 0.8], ['boombox', 0.9], ['jug', 1.7], ['statue_cat', 1.6], ['alarm_clock', 2.2], ['multimeter', 1.3], ['laptop', 1]];

/** Fills a lit case from x0 to x1 and y0 to y1, its back wall at depth z. */
export function exhibit(w: MeshWriter, x0: number, x1: number, y0: number, y1: number, z: number, seed: number): void {
  const m = (x0 + x1) / 2;
  const r = (i: number) => (seed * (31 + i * 17)) % 1;
  const half = Math.min(0.3, (x1 - x0) * 0.3);
  const top = y0 + 0.35 + 0.3 * r(0);
  boss(w.surface(Mat.polishedStone, 0x3a3d40, { wear: 0.2 }), m - half, y0, m + half, top, z + 0.02, z + 0.32, 0.01);
  if (seed < 0.4) {
    // The next tower, in white card.
    w.surface(Mat.plaster, 0xe8e6e0, { wear: 0, glow: 0.07 });
    const n = 4 + Math.floor(3 * r(1));
    for (let i = 0; i < n; i++) {
      const [x, d, high] = [m - half * 0.8 + (half * 1.6 * (i + 0.5)) / n, 0.03 + 0.03 * r(2 + i), (i === n >> 1 ? 0.62 : 0.08 + 0.26 * r(5 + i)) * Math.min(1, (y1 - top) / 0.8)];
      const back = z + 0.08 + 0.1 * r(9 + i);
      w.box(x - d, top, back, x + d, top + high, back + d * 2, 'b');
    }
    return;
  }
  const [name, scale] = RELICS[Math.floor(r(3) * RELICS.length)]!;
  w.prop(name, m, top, z + 0.17, { scale, seed, yaw: 0.8 * (r(4) - 0.5), wear: 0.3 });
}
