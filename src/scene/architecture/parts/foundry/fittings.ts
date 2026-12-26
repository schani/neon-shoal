import { Mat, type MeshWriter } from '../../../../engine';
import { louvres } from '../spire/solids';
import type { Bay, Part } from './halls';
import { dark, lit, railing, steel, zinc } from './look';
import { wallLamp } from './steelwork';

/** Number of a part that is a fitting. */
export const FITTING = 90;
/** Small things on closed shells, in the order they turn up from floor to floor. */
const FITTINGS = ['manhole', 'lamp', 'gauge', 'patch', 'lamp', 'vent', 'stage', 'number'] as const;
const SIZES: Record<(typeof FITTINGS)[number], readonly [w: number, h: number]> = { manhole: [0.7, 0.7], gauge: [0.2, 1.6], patch: [1.1, 0.9], lamp: [0.2, 0.3], vent: [0.6, 0.5], stage: [1.7, 1.1], number: [0.9, 1.1] };

/** The one between x0 and x1 on this storey, not that of the storey below. */
export function fitting(f: Bay, x0: number, x1: number): Part[] {
  const { c, own } = f;
  if (x1 - x0 < 0.3) return [];
  const what = FITTINGS[(Math.floor(c.frnd(c.wall.edge, 240) * 8) + c.level * 3) % 8]!;
  const [wide, high] = SIZES[what];
  const w2 = Math.min(wide * (0.85 + 0.3 * own(241)), x1 - x0);
  const x = x0 + (x1 - x0 - w2) * own(242);
  const y = 0.35 + (2.9 - high - 0.35) * own(243);
  return [{ what, i: FITTING, x0: x, x1: x + w2, y0: y, y1: y + high }];
}

export function fit(w: MeshWriter, f: Bay, o: Part, z: number): void {
  const { k, own } = f;
  const { what, x0, y0, x1, y1 } = o;
  const [m, y] = [(x0 + x1) / 2, (y0 + y1) / 2];
  if (what === 'manhole') {
    const r = (x1 - x0) / 2;
    w.push().translate(m, y, z).rotate('x', Math.PI / 2);
    steel(w, k).cylinder(0, 0, 0, 0.12, r * 0.85, r * 0.85, 14, 'none').cylinder(0, 0.12, 0, 0.17, r, r, 14, 'both');
    w.pop();
    w.stream('detail').box(m - r - 0.12, y - 0.03, z + 0.1, m - r + 0.05, y + 0.03, z + 0.16, 'k').stream('core');
  } else if (what === 'gauge') {
    // Sight glass with its cocks, a strip of light behind a few.
    w.stream('detail');
    dark(w).box(x0, y0, z, x1, y1, z + 0.05, 'k');
    if (own(244) < 0.4) lit(w, 0x9fe8b0, 0.35).rect(m - 0.025, y0 + 0.1, m + 0.025, y1 - 0.1, z + 0.055);
    else w.surface(Mat.glass, 0x1a2220, { glow: 0 }).rect(m - 0.025, y0 + 0.1, m + 0.025, y1 - 0.1, z + 0.055);
    w.stream('core');
  } else if (what === 'patch') {
    w.surface(Mat.steel, 0x7a6a5c, { wear: 0.95 }).box(x0, y0, z - 0.02, x1, y1, z + 0.02, 'k');
    w.stream('detail');
    dark(w);
    for (let i = 0; i < 4; i++) for (const q of [y0 + 0.07, y1 - 0.07]) w.box(x0 + 0.08 + ((x1 - x0 - 0.16) * i) / 3 - 0.018, q - 0.018, z + 0.02, x0 + 0.08 + ((x1 - x0 - 0.16) * i) / 3 + 0.018, q + 0.018, z + 0.036, 'k');
    w.stream('core');
  } else if (what === 'light') {
    // Window in a steel box let into the round of a cell.
    steel(w, k).box(x0, y0, z - 0.35, x1, y1, z + 0.06);
    const on = own(245) < 0.45;
    w.surface(Mat.window, on ? 0xffc98e : 0x33383a, { seed: own(246), wear: 0.8, glow: on ? 0.1 : 0 }).rect(x0 + 0.07, y0 + 0.07, x1 - 0.07, y1 - 0.07, z + 0.062, [0, 0, 1, 1]);
    dark(w).box(m - 0.015, y0 + 0.07, z + 0.06, m + 0.015, y1 - 0.07, z + 0.085, 'ktb').box(x0 + 0.07, y - 0.015, z + 0.06, x1 - 0.07, y + 0.015, z + 0.085, 'klr');
  } else if (what === 'lamp') wallLamp(w, f.shop, m, y, z, 70);
  else if (what === 'vent') {
    dark(w).rect(x0, y0, x1, y1, z + 0.004);
    zinc(w, 0.9);
    louvres(w, x0, x1, y0, y1, z + 0.12, 0.13);
    w.box(x0 - 0.04, y0 - 0.04, z, x0, y1 + 0.04, z + 0.13, 'k').box(x1, y0 - 0.04, z, x1 + 0.04, y1 + 0.04, z + 0.13, 'k').box(x0, y1, z, x1, y1 + 0.04, z + 0.13, 'klr');
  } else if (what === 'stage') {
    // Grated landing on two brackets, its rail rusted through in one place.
    steel(w, k).box(x0, y0, z, x1, y0 + 0.07, z + 0.7, 'k');
    for (const x of [x0 + 0.1, x1 - 0.16]) w.quad([x, y0 - 0.5, z], [x + 0.06, y0 - 0.5, z], [x + 0.06, y0, z + 0.62], [x, y0, z + 0.62]);
    w.stream('detail');
    railing(w);
    for (const x of [x0 + 0.02, m, x1 - 0.06]) w.box(x, y0 + 0.07, z + 0.64, x + 0.04, y1, z + 0.68, 'b');
    w.box(x0, y1 - 0.04, z + 0.64, own(246) < 0.4 ? m : x1, y1, z + 0.68, '').box(x0, y0 + 0.55, z + 0.645, x1, y0 + 0.585, z + 0.675, '');
    w.stream('core');
  } else w.decal('line', x0, y0, x0 + 0.16, y1, z + 0.004, { tint: 0xb8b4a6, opacity: 0.8 }).decal('line', x0 + 0.34, y0, x1, y0 + 0.16, z + 0.004, { tint: 0xb8b4a6, opacity: 0.8 }).decal('line', x0 + 0.34, y1 - 0.16, x1, y1, z + 0.004, { tint: 0xb8b4a6, opacity: 0.8 });
  if (what !== 'lamp' && what !== 'number') w.decal('rust', x0 + 0.05, Math.max(0, y0 - 1.1), x0 + 0.45, y0 + 0.05, z + 0.006, { seed: own(247) });
}
