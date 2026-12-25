import { Mat, type MeshWriter } from '../../../../engine';
import type { WallCtx } from '../../context';
import type { Feature } from '../../plan';
import { doorLight, mixColor } from '../common';
import { type Lot, pick } from './house';

const RAIL = 1.05;
const STEPS = 14;
/** Half of what the landing takes of a turn. */
const LANDING = 0.62;

/** Spiral stairs on a pole before the wall, a door to each floor. */
export function spiral(w: MeshWriter, c: WallCtx, { x0, x1, on }: Feature, lot: Lot): void {
  const v = (k: number) => lot.rnd(220 + k);
  const s = (k: number) => lot.rnd(420 + c.level * 16 + k);
  const r = Math.min(1.02, (x1 - x0) / 2 - 0.03);
  const [x, z, hand] = [(x0 + x1) / 2, r + 0.1, v(0) < 0.5 ? 1 : -1];
  const steel = lot.tower!.steel;
  const up = on.u && c.flush.up;
  /** On the way round; 0 is towards the wall. */
  const at = (t: number, k: number, y: number): [number, number, number] => [x + hand * Math.sin(t) * k, y, z - Math.cos(t) * k];
  /** Seen from both sides, whichever way the stairs turn. */
  const sheet = (a: [number, number, number], b: [number, number, number], p: [number, number, number], q: [number, number, number]) => w.quad(a, b, p, q).quad(b, a, q, p);

  door(w, c, x, lot, s);
  w.stream('core').surface(Mat.chippedPaint, steel, { wear: 0.6 }).cylinder(x, on.d ? 0 : -0.5, z, up ? c.h : RAIL + 0.1, 0.07, 0.07, 8, 'top');
  w.surface(Mat.grate, mixColor(steel, 0x6c6a64, 0.6), { wear: 0.8 });
  // Landing: a wedge on the pole, squared off to the wall.
  const wide = Math.sin(LANDING) * r;
  w.box(x - wide, -0.06, 0, x + wide, 0, z - 0.1, 'k');
  if (up)
    for (let i = 0; i < STEPS; i++) {
      const [a, b] = [i, i + 1.12].map((k) => LANDING + (k * (2 * Math.PI - 2 * LANDING)) / STEPS) as [number, number];
      const y = (c.h * (i + 1)) / (STEPS + 1);
      sheet(at(a, 0.06, y), at(a, r, y), at(b, r, y), at(b, 0.06, y));
    }
  w.surface(Mat.chippedPaint, steel, { wear: 0.6 });
  /** String and rail follow the climb. */
  const climb = (t: number): [number, number] => [LANDING + t * (2 * Math.PI - 2 * LANDING), c.h * t];
  const rail = v(1) < 0.45 ? 'sheet' : 'bars';
  if (up) {
    const n = 16;
    const rim = Array.from({ length: n + 1 }, (_, i) => climb(i / n));
    for (let i = 0; i < n; i++) {
      const [[a, ya], [b, yb]] = [rim[i]!, rim[i + 1]!];
      sheet(at(a, r, ya - 0.16), at(b, r, yb - 0.16), at(b, r, yb + (rail === 'sheet' ? RAIL : 0.12)), at(a, r, ya + (rail === 'sheet' ? RAIL : 0.12)));
    }
    w.stream('detail').tube(rim.map(([a, y]) => at(a, r, y + RAIL)), 0.022, 5);
    if (rail === 'bars') {
      w.tube(rim.map(([a, y]) => at(a, r, y + RAIL * 0.55)), 0.012, 4);
      for (let i = 0; i <= STEPS; i++) {
        const [a, y] = climb(i / STEPS);
        w.tube([at(a, r, y), at(a, r, y + RAIL)], 0.012, 4);
      }
    }
  }
  w.stream('detail').surface(Mat.chippedPaint, steel, { wear: 0.6 });
  for (const e of [-1, 1]) {
    w.tube([[x + e * wide, RAIL, 0], [x + e * wide, RAIL, z - 0.2]], 0.02, 4).tube([[x + e * wide, 0.5, 0], [x + e * wide, 0.5, z - 0.2]], 0.012, 4);
    // What the pole hangs on.
    w.tube([[x + e * wide * 0.9, -0.95, 0.01], [x + e * 0.05, -0.1, z]], 0.03, 5);
  }
  if (on.d) return;
  // The last flight is a ladder that comes down when somebody stands on it.
  const front = z + 0.14;
  for (const e of [-0.2, 0.2]) w.tube([[x + e, -1.6, front], [x + e, RAIL, front]], 0.018, 4);
  for (let y = -1.45; y < RAIL; y += 0.3) w.tube([[x - 0.2, y, front], [x + 0.2, y, front]], 0.012, 4);
}

/** Painted steel in a frame, a green sign over it, a lamp beside. */
function door(w: MeshWriter, c: WallCtx, x: number, lot: Lot, s: (k: number) => number): void {
  const [a, b] = [x - 0.44, x + 0.44];
  w.stream('core').surface(Mat.metal, 0x4a4c4a, { wear: 0.7 });
  w.box(a - 0.06, 0, 0, a, 2.1, 0.05, 'kb').box(b, 0, 0, b + 0.06, 2.1, 0.05, 'kb').box(a - 0.06, 2.04, 0, b + 0.06, 2.1, 0.05, 'k');
  w.surface(Mat.chippedPaint, pick([lot.tower!.steel, 0x8a8d88, 0x7a3a30, 0x3f5a52], s(0)), { wear: 0.4 + 0.5 * s(1) }).rect(a, 0, b, 2.04, 0.02);
  w.stream('detail').surface(Mat.galvanised, 0xffffff).box(b - 0.13, 1, 0.02, b - 0.1, 1.14, 0.07, 'k');
  if (s(2) < 0.7) {
    w.stream('core').surface(Mat.neon, 0x35d884, { glow: 0.3 }).box(x - 0.2, 2.2, 0, x + 0.2, 2.36, 0.07, 'k');
    w.emit(x, 2.2, 0.3, 0x35d884, 0.5);
  }
  doorLight(w, c, x + (s(3) < 0.5 ? -0.75 : 0.75), 2.15, 0, s(4), c.level < 9 ? 70 : 0);
}
