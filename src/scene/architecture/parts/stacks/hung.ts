import { Mat, type MeshWriter } from '../../../../engine';
import type { WallCtx } from '../../context';
import { type Act, type Feature, lerp, stowed } from '../../plan';
import { barsUp, batten, clearSpan, FLUORESCENT, hood, laundry, mixColor, signSeed, TUNGSTEN, wallSign } from '../common';
import { type Block, signColor } from './building';
import { boards, DUST, type Home, pick, SHEETS, STEEL } from './homes';
import type { Kind } from './rules';

/*
 * What tenants hang on the outside of a wall, beside their windows or across several of them.
 */

/** Air in front of the wall for something that anybody could still walk under. */
const airy = (c: WallCtx, reach: number): boolean => c.opposite > reach + 2.8 && c.rise === 0 && !c.wall.walkOut;

/** Whether a rack hangs on this wall. */
export const racked = (c: WallCtx, g: Feature<Kind>): boolean => g.what === 'rack' && airy(c, 0.8) && Math.min(g.x1, c.w - 0.1) - Math.max(g.x0, 0.1) > 1.2;

/** Tubes come from the market: cold, green, or the colour of tea. */
const TUBES = [FLUORESCENT, 0xd6f0e4, TUNGSTEN, 0xffd2a0, 0xe4ecff] as const;

/** Bars, trays and sheets before a whole stretch of flats: one frame, and everybody's own idea of what to do with a piece of it. */
export function rack(w: MeshWriter, c: WallCtx, g: Feature<Kind>, f: Block): void {
  const { r, whole, y0, y1, on } = g;
  const reach = 0.46 + 0.32 * r(100);
  const [lo, hi] = clearSpan(c, reach, 0.08);
  const [x0, x1] = [Math.max(lo, on.l ? 0.06 : g.x0), Math.min(hi, on.r ? c.w - 0.06 : g.x1)];
  if (x1 - x0 < 0.9 || y1 - y0 < 0.6) return;
  const steel = () => w.stream('detail').surface(Mat.chippedPaint, r(101) < 0.4 ? mixColor(f.paint, DUST, 0.3) : pick(STEEL, r(102)), { wear: 0.6 });
  steel();
  barsUp(w, x0, x1, y0, y1, reach, 0.11 + 0.09 * r(103), 0.014);
  for (const x of [x0, x1]) for (const z of [0.36, 0.68]) w.box(x - 0.008, y0, reach * z - 0.008, x + 0.008, y1, reach * z + 0.008, 'tb');
  const lift = 0.86 + 0.5 * r(104);
  const n = Math.max(1, Math.round((x1 - x0) / (0.85 + 0.6 * r(105))));
  for (let k = Math.floor((y0 - whole.y0) / lift + 1e-3); whole.y0 + k * lift < y1 - 0.1; k++) {
    const t = (i: number) => r(200 + k * 24 + i);
    const y = Math.max(y0, whole.y0 + k * lift);
    const top = Math.min(y1, whole.y0 + (k + 1) * lift);
    if (y === whole.y0 + k * lift) {
      steel().box(x0, y - 0.02, reach - 0.02, x1, y + 0.02, reach + 0.02, 'lr');
      for (const x of [x0, x1]) w.box(x - 0.015, y - 0.02, 0, x + 0.015, y + 0.02, reach - 0.02, 'kf');
      // Trays where somebody needed one.
      if (!k || t(0) < 0.5) {
        const [a, b] = !k || t(1) < 0.4 ? [x0, x1] : t(1) < 0.7 ? [x0, lerp([x0, x1], 0.3 + 0.4 * t(2))] : [lerp([x0, x1], 0.3 + 0.4 * t(2)), x1];
        w.stream('core').surface(Mat.galvanised, 0x8d8a80, { wear: 0.8 }).box(a, y - 0.012, 0, b, y + 0.012, reach - 0.02, 'k');
        stowed(w, { x0: a + 0.04, x1: b - 0.04, y0: y + 0.012, y1: top }, reach, (i) => t(1000 + i));
        if (t(3) < 0.4) w.decal('rust', lerp([a, b], 0.6 * t(4)), y - 0.8 - 1.4 * t(5), lerp([a, b], 0.6 * t(4)) + 0.2 + 0.5 * t(6), y, 0, { seed: t(7) });
      }
    }
    for (let i = 0; i < n; i++) {
      const v = t(8 + i);
      if (v > 0.24 || top - y < 0.3) continue;
      const [a, b] = [lerp([x0, x1], i / n) + 0.02, lerp([x0, x1], (i + 1) / n) - 0.02];
      const { mat, color } = v < 0.14 ? boards(v / 0.14) : { mat: Mat.tarp, color: pick([0x3d5468, 0x5b5a48, 0x6b4a3a, 0x3f5f58], (v - 0.14) / 0.1) };
      w.stream('core').surface(mat, color, { wear: 0.6 }).box(a, y + 0.03, reach + 0.01, b, top - 0.03 - (v > 0.18 ? 0.3 * t(16) * (top - y) : 0), reach + 0.025, '');
    }
  }
  if (r(112) < 0.4) batten(w, lerp([x0, x1], 0.3 + 0.4 * r(113)), y1 - 0.12, 0.2, Math.min(1.1, x1 - x0 - 0.3), { color: pick(TUBES, r(114)), glow: 0.55, light: c.level < 9 });
  if (!on.u) hood(w, x0 - 0.06, x1 + 0.06, y1 + 0.12 + 0.12 * r(106), reach + 0.08 + 0.14 * r(107), 0.12 + 0.12 * r(108), pick(SHEETS, r(109)), 0x9a9488);
}

/** Strip of tin or canvas over several windows, against sun and what the floors above throw out. */
export function awning(w: MeshWriter, c: WallCtx, g: Feature<Kind>, f: Block): void {
  const { r } = g;
  const reach = 0.45 + 0.5 * r(100);
  const [lo, hi] = clearSpan(c, reach, 0.08);
  const [x0, x1] = [Math.max(lo, g.x0), Math.min(hi, g.x1)];
  if (!airy(c, reach) || x1 - x0 < 1) return;
  const mat = pick([...SHEETS, Mat.tarp, Mat.corrugated], r(101));
  hood(w, x0, x1, c.h - 0.14 - 0.12 * r(102), reach, 0.14 + 0.26 * r(103), mat, mat === Mat.tarp ? pick([0x3d5468, 0x6b4a3a, 0x5d6a4a, 0x7a6a4c], r(104)) : mat === Mat.corrugated ? mixColor(f.paint, DUST, 0.2 + 0.4 * r(104)) : 0x9a9488);
}

/** Air conditioner of the kind that sits in a hole of the wall, with a roof of its own and a hose that ends in mid-air. */
export function unit(w: MeshWriter, o: Home, a: Act): void {
  const { r } = a;
  const at = a.at!;
  const m = (at.x0 + at.x1) / 2;
  const [half, tall, y] = [0.27 + 0.06 * r(20), 0.34 + 0.07 * r(21), at.y0 + 0.05];
  const { z } = o;
  const front = z + 0.24 + 0.2 * r(22);
  const old = r(23) < 0.3 + 0.4 * o.tenant.neglect;
  w.stream('core').surface(old ? Mat.chippedPaint : Mat.plastic, pick([0xc4bda8, 0xaeaca0, 0xa1977f, 0x8b938c, 0xb8b4aa], r(24)), { wear: old ? 0.75 : 0.5 }).box(m - half, y, z, m + half, y + tall, front, 'k');
  w.stream('detail').surface(Mat.grate, 0x5a5850, { wear: 0.8 }).rect(m - half + 0.035, y + 0.035, m + half - 0.035, y + tall - 0.035, front + 0.003);
  if (r(25) < 0.55) w.surface(pick(SHEETS, r(26)), 0x9a9488, { wear: 0.8 }).box(m - half - 0.05, y + tall + 0.02, z, m + half + 0.05, y + tall + 0.035, front + 0.08, 'k');
  w.surface(Mat.rust, 0xffffff, { wear: 0.8 });
  for (const s of [-1, 1]) w.tube([[m + s * (half - 0.05), y - 0.24, z], [m + s * (half - 0.05), y - 0.005, front - 0.05]], 0.012, 3);
  const s = r(27) < 0.5 ? -1 : 1;
  w.surface(Mat.rubber, 0x8f8b80).tube([[m + s * half * 0.6, y, z + 0.1], [m + s * half * 0.7, y - 0.2, z + 0.05], [m + s * half * 0.8, y - 0.35 - 0.6 * r(28), z + 0.03]], 0.009, 3);
}

/** Tube somebody screwed to the wall to see by, and leaves on. */
export function tube(w: MeshWriter, c: WallCtx, o: Home, a: Act): void {
  const { x0, x1, y1 } = a.at!;
  batten(w, (x0 + x1) / 2, y1, o.z + 0.06, 0.4 + 0.3 * a.r(20), { color: pick(TUBES, a.r(21)), glow: 0.6, light: c.level < 9 });
}

/** Washing on a rod along the wall. */
export function line(w: MeshWriter, o: Home, a: Act): void {
  const { x0, x1, y1 } = a.at!;
  const z = o.z + lerp([0.26, a.reach], a.r(20));
  w.stream('detail').surface(Mat.galvanised, 0xb8b4a8, { wear: 0.8 }).tube([[x0, y1 - 0.05, z], [x1, y1 - 0.05, z]], 0.012, 4);
  for (const x of [x0 + 0.06, x1 - 0.06]) w.tube([[x, y1 - 0.2, o.z], [x, y1 - 0.05, z]], 0.01, 3);
  laundry(w, x0 + 0.05, x1 - 0.03, y1 - 0.06, z, (i) => a.r(30 + i), 0.6 + 0.4 * a.r(21));
}

/** Name of somebody who works up here, lit while they do. */
export function plate(w: MeshWriter, c: WallCtx, o: Home, a: Act): void {
  const { x0, x1, y0, y1 } = a.at!;
  wallSign(w, 'wide', signSeed(c, 70 + c.level * 11 + c.wall.edge * 3 + o.bay), (x0 + x1) / 2, y0, (y1 - y0) * (0.75 + 0.25 * a.r(20)), x1 - x0, signColor(c, a.r(21)), a.r(22) < 0.66 ? 0.36 : 0, o.z + 0.03, { color: undefined });
}
