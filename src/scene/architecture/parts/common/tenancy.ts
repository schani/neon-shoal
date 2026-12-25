import { Mat, type MeshWriter } from '../../../../engine';
import { canvasAwning, laundry } from './cloth';
import { mixColor } from './colors';
import type { Hole } from './facade';
import { cage, grille, hood } from './openings';
import { airCon } from './services';
import { type Choices, choose } from './variety';

/** What a tenant adds to a window without touching the wall. */
export type Extra = 'cage' | 'awning' | 'ac' | 'laundry' | 'dish' | 'grille' | 'blind' | 'paint';

export interface ExtraLook {
  /** Of their choosing. */
  paint: number;
  /** Depth of the reveal. */
  deep: number;
  /** 0..1 values, stable. */
  r(n: number): number;
}

/** One addition to the window in hole `o` of the wall at z = 0. No two come out the same size. */
export function extra(w: MeshWriter, kind: Extra, o: Hole, { paint, deep, r }: ExtraLook): void {
  const [wide, tall] = [o.x1 - o.x0, o.y1 - o.y0];
  switch (kind) {
    case 'cage':
      cage(w, { x0: o.x0 - 0.06 - 0.08 * r(1), x1: o.x1 + 0.06 + 0.08 * r(2), y0: o.y0 - 0.05 - 0.15 * r(3), y1: o.y1 + 0.06 }, {
        reach: 0.35 + 0.35 * r(4),
        color: r(5) < 0.5 ? 0x7c776a : paint,
        roof: r(6) < 0.7 ? { mat: r(6) < 0.4 ? Mat.rustCorrugated : Mat.corrugated, color: r(6) < 0.4 ? 0xffffff : paint } : null,
        apron: r(7) < 0.4 ? { mat: Mat.corrugated, color: paint, height: 0.2 + 0.3 * r(8) } : null,
        gap: 0.1 + 0.05 * r(9),
      });
      break;
    case 'awning': {
      const [a, b, y, reach] = [o.x0 - 0.05 - 0.2 * r(1), o.x1 + 0.05 + 0.2 * r(2), o.y1 + 0.12 + 0.16 * r(3), 0.6 + 0.5 * r(4)];
      if (r(5) < 0.55) canvasAwning(w, a, b, y, reach, 0.28 + 0.2 * r(6), paint, 1);
      else hood(w, a, b, y, reach * 0.8, 0.08 + 0.2 * r(6), r(7) < 0.25 ? Mat.rustCorrugated : r(7) < 0.5 ? Mat.galvanised : Mat.corrugated, r(7) < 0.25 ? 0xffffff : r(7) < 0.5 ? 0x8a877c : paint);
      break;
    }
    case 'ac':
      airCon(w, (o.x0 + o.x1) / 2 + (r(1) - 0.5) * Math.max(0, wide - 0.8), o.y0 - 0.98 - 0.08 * r(2), 0, r(3));
      break;
    case 'laundry':
      laundry(w, o.x0 - 0.2 * r(1), o.x1 + 0.2 * r(2), o.y1 + 0.02, 0.35 + 0.25 * r(3), (i) => r(4 + (i % 20)), 0.6 + 0.3 * r(3));
      break;
    case 'dish':
      w.prop('satellite_dish', o.x1 + 0.45, o.y1 - 0.2 - 0.3 * r(1), 0, { yaw: r(4) - 0.5, tint: 0x9a968c, seed: r(2), wear: 1, scale: 0.6 + 0.45 * r(3) });
      break;
    case 'grille':
      grille(w, o, -Math.min(0.06, deep * 0.4), paint, r(1));
      break;
    case 'blind': {
      const y = o.y1 - tall * (0.25 + 0.6 * r(1));
      w.stream('detail').surface(Mat.wood, mixColor(0x8d7c5e, paint, 0.3 * r(2)), { wear: 0.9 }).rect(o.x0 + 0.03, y, o.x1 - 0.03, o.y1 - 0.02, 0.08 - deep).box(o.x0 + 0.03, y - 0.05, 0.05 - deep, o.x1 - 0.03, y, 0.11 - deep, 'k');
      break;
    }
    case 'paint': {
      // As far as they could reach.
      const [a, b, l, u, z] = [o.x0 - 0.12 - 0.35 * r(1), o.x1 + 0.12 + 0.35 * r(2), Math.max(0.02, o.y0 - 0.25 - 0.4 * r(3)), o.y1 + 0.1 + 0.2 * r(4), 0.005];
      w.stream('detail').surface(Mat.peelingPlaster, mixColor(paint, 0xb0ab9c, 0.35), { wear: 0.9 }).rect(a, l, o.x0, u, z).rect(o.x1, l, b, u, z).rect(o.x0, l, o.x1, o.y0 - 0.08, z).rect(o.x0, o.y1, o.x1, u, z);
    }
  }
}

/**
 * What tenants did to the openings of a storey: null where all is as built, else one of `choices`, never that of the
 * opening below or beside. `share` of them are altered, and at least one wherever the storey below is untouched.
 */
export function tenants<T>(choices: Choices<T>, count: number, level: number, share: number, roll: (i: number, level: number) => number): (T | null)[] {
  let row: (T | null)[] = [];
  for (let l = 1; l <= level; l++) {
    const below = row;
    row = [];
    for (let i = 0; i < count; i++) row.push(roll(i, l) < share ? choose(choices, (roll(i, l) / share + roll(i, l + 57)) % 1, below[i], row[i - 1]) : null);
    if (count && !below.some((v) => v !== null) && !row.some((v) => v !== null)) {
      const i = Math.floor(roll(count, l) * count);
      row[i] = choose(choices, roll(i, l + 57));
    }
  }
  return row;
}
