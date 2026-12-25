import { Mat, type MeshWriter } from '../../../../engine';
import { canvasAwning, laundry } from './cloth';
import { mixColor } from './colors';
import type { Hole } from './facade';
import { hood } from './openings';

/** What a tenant adds to a window without touching the wall. */
export type Extra = 'awning' | 'laundry' | 'blind';

interface ExtraLook {
  /** Of their choosing. */
  paint: number;
  /** Depth of the reveal. */
  deep: number;
  /** 0..1 values, stable. */
  r(n: number): number;
}

/** One addition to the window in hole `o` of the wall at z = 0. No two come out the same size. */
export function extra(w: MeshWriter, kind: Extra, o: Hole, { paint, deep, r }: ExtraLook): void {
  switch (kind) {
    case 'awning': {
      const [a, b, y, reach] = [o.x0 - 0.05 - 0.2 * r(1), o.x1 + 0.05 + 0.2 * r(2), o.y1 + 0.12 + 0.16 * r(3), 0.6 + 0.5 * r(4)];
      if (r(5) < 0.55) canvasAwning(w, a, b, y, reach, 0.28 + 0.2 * r(6), paint, 1);
      else hood(w, a, b, y, reach * 0.8, 0.08 + 0.2 * r(6), r(7) < 0.25 ? Mat.rustCorrugated : r(7) < 0.5 ? Mat.galvanised : Mat.corrugated, r(7) < 0.25 ? 0xffffff : r(7) < 0.5 ? 0x8a877c : paint);
      break;
    }
    case 'laundry':
      laundry(w, o.x0 - 0.2 * r(1), o.x1 + 0.2 * r(2), o.y1 + 0.02, 0.35 + 0.25 * r(3), (i) => r(4 + (i % 20)), 0.6 + 0.3 * r(3));
      break;
    case 'blind': {
      const y = o.y1 - (o.y1 - o.y0) * (0.25 + 0.6 * r(1));
      w.stream('detail').surface(Mat.wood, mixColor(0x8d7c5e, paint, 0.3 * r(2)), { wear: 0.9 }).rect(o.x0 + 0.03, y, o.x1 - 0.03, o.y1 - 0.02, 0.08 - deep).box(o.x0 + 0.03, y - 0.05, 0.05 - deep, o.x1 - 0.03, y, 0.11 - deep, 'k');
      break;
    }
  }
}
