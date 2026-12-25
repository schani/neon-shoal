import { Mat, type MatId, type MeshWriter } from '../../../../engine';
import type { WallCtx } from '../../context';
import { laundry } from '../../parts/common/cloth';
import { mixColor } from '../../parts/common/colors';
import { barsUp, cage, grille, hood } from '../../parts/common/openings';
import { clearSpan } from '../../parts/common/shapes';
import { branch, standpipe } from '../../parts/common/services';
import { lerp } from '../facade';
import type { Act, Feature, Opening, Rect } from '../rules';
import { frameOf, litness, type Skin } from './window';

const pick = <T>(list: readonly T[], r: number): T => list[Math.min(list.length - 1, Math.floor(r * list.length))]!;
const SHEETS: readonly MatId[] = [Mat.rustCorrugated, Mat.galvanised, Mat.corrugated];
const STEEL = [0x6f6a5e, 0x59615c, 0x7f7a6c, 0x4d4f4e, 0x5d5148] as const;
const DUST = 0x8a867c;

/** Steel cage over a window with things kept in it. */
export function cageOver(w: MeshWriter, c: WallCtx, o: Opening, a: Act, paint: number): void {
  const reach = lerp([0.28, a.reach], a.r(20));
  const [lo, hi] = clearSpan(c, reach, 0.08);
  const box = { x0: Math.max(lo, o.x0 - 0.04 - 0.16 * a.r(21)), x1: Math.min(hi, o.x1 + 0.04 + 0.16 * a.r(22)), y0: o.y0 - 0.06 - 0.16 * a.r(23), y1: Math.min(c.h - 0.2, o.y1 + 0.02 + 0.2 * a.r(24)) };
  w.push().translate(0, 0, o.z);
  cage(w, box, {
    reach, color: pick(STEEL, a.r(25)), gap: 0.09 + 0.07 * a.r(26),
    roof: a.r(27) < 0.6 ? { mat: pick(SHEETS, a.r(28)), color: 0xa7a294 } : null,
    apron: a.r(29) < 0.4 ? { mat: pick(SHEETS, a.r(30)), color: mixColor(paint, DUST, 0.4), height: 0.18 + 0.3 * a.r(31) } : null,
  });
  stowed(w, box, reach, (k) => a.r(40 + k));
  w.pop();
}

/** What people keep outside: washing, plants, boxes, or nothing. */
export function stowed(w: MeshWriter, h: Rect, reach: number, r: (k: number) => number): void {
  const k = r(0);
  const wide = h.x1 - h.x0;
  if (k < 0.3 && h.y1 - h.y0 > 1) laundry(w, h.x0 + 0.08, h.x1 - 0.06, h.y1 - 0.08, reach * 0.5, (i) => r(10 + i), 0.55 + 0.4 * r(1));
  else if (k < 0.58) {
    for (let i = 0, x = h.x0 + 0.16 + 0.2 * r(2); x < h.x1 - 0.12 && i < 4; i++, x += 0.24 + 0.4 * r(4 + i)) {
      const t = r(20 + i);
      w.stream('detail').prop(t < 0.36 ? 'potted_plant_small' : t < 0.6 ? 'fern' : t < 0.8 ? 'plant_pot' : 'bucket', x, h.y0, reach * (0.35 + 0.3 * r(24 + i)), { yaw: 6 * t, seed: r(28 + i), scale: t > 0.8 ? 0.6 : 0.7 + 0.6 * r(32 + i), wear: 0.6 });
    }
  } else if (k < 0.8) {
    w.stream('detail');
    for (let i = 0, x = h.x0 + 0.06 + 0.3 * r(2); x < h.x1 - 0.3 && i < 3; i++) {
      const size = Math.min(wide * 0.5, 0.22 + 0.3 * r(20 + i));
      w.surface(r(24 + i) < 0.5 ? Mat.plastic : Mat.plywood, pick([0x7a6248, 0x4a5a66, 0x8a8478, 0x5c4038], r(28 + i)), { wear: 0.7 }).box(x, h.y0, 0.05, x + size, h.y0 + 0.16 + 0.4 * r(32 + i), reach - 0.05, 'kb');
      x += size + 0.03 + 0.3 * r(36 + i);
    }
  }
}

/** Flat bars right in front of the glass. */
export const grilleOver = (w: MeshWriter, o: Opening, a: Act): void => grille(w, o, o.z + 0.02, pick(STEEL, a.r(20)), a.r(21));

/** Sheet-metal hood over the head. */
export function hoodOver(w: MeshWriter, o: Opening, a: Act, paint: number): void {
  const mat = pick(SHEETS, a.r(20));
  hood(w, o.x0 - 0.04 - 0.24 * a.r(21), o.x1 + 0.04 + 0.24 * a.r(22), o.y1 + 0.14 + 0.16 * a.r(23), Math.min(a.reach, 0.28 + 0.4 * a.r(24)), 0.08 + 0.2 * a.r(25), mat, mat === Mat.corrugated ? mixColor(paint, DUST, 0.2 + 0.4 * a.r(26)) : 0x8f8a7e, o.z);
}

/** Air conditioner in the place found for it, with its hose going somewhere. */
export function coolerAt(w: MeshWriter, o: Opening, a: Act): void {
  const at = a.at!;
  const x = (at.x0 + at.x1) / 2;
  const y = at.y0 + 0.04;
  w.stream('detail').prop(a.r(20) < 0.35 + 0.4 * o.tenant.neglect ? 'ac_unit_rusty' : 'ac_unit', x, y + 0.4, o.z, { seed: a.r(21), wear: 0.3 + 0.6 * o.tenant.neglect });
  // To the nearer jamb of its window.
  const jamb = Math.abs(x - o.x0) < Math.abs(x - o.x1) ? o.x0 - 0.04 : o.x1 + 0.04;
  const s = Math.sign(jamb - x) || 1;
  const to = Math.min(o.y1 - 0.15, Math.max(o.y0 + 0.15, y + 0.6));
  w.surface(Mat.rubber, 0x8f8b80, { wear: 0.8 }).tube([[x + s * 0.36, y + 0.6, o.z + 0.16], [x + s * 0.45, y + 0.62, o.z + 0.09], [x + s * 0.46, (y + to) / 2 + 0.3, o.z + 0.03], [jamb, to, o.z + 0.03], [jamb + s * 0.03, to, o.z - 0.04]], 0.015 + 0.006 * a.r(22), 5);
}

/** Different render or paint around a window, as far up as the tenant could reach. */
export function painted(w: MeshWriter, c: WallCtx, o: Opening, a: Act, skin: Skin): void {
  const side = (k: number) => 0.08 + 0.4 * a.r(k);
  const p: Rect = { x0: Math.max(0.03, o.x0 - side(20)), x1: Math.min(c.w - 0.03, o.x1 + side(21)), y0: Math.max(0.03, o.y0 - 0.1 - 0.9 * a.r(22)), y1: Math.min(c.h - 0.05, o.y1 + 0.05 + 0.3 * a.r(23)) };
  const z = o.z + 0.006;
  w.stream('core').surface(skin.mat, skin.color, { wear: skin.wear });
  w.rect(p.x0, p.y0, o.x0, p.y1, z).rect(o.x1, p.y0, p.x1, p.y1, z).rect(o.x0, p.y0, o.x1, o.y0, z).rect(o.x0, o.y1, o.x1, p.y1, z);
}

export interface BalconyLook {
  slab: number;
  paint: number;
  apron: Skin;
  /** railing, solid apron, or half of each. */
  guard: 'bars' | 'solid' | 'low';
  frame: number;
}

/** Slab with a guard, and what its tenants made of it: open, washing, half walled in, closed with glass or tin. */
export function balcony(w: MeshWriter, c: WallCtx, o: Opening, look: BalconyLook, act?: Act): void {
  const r = (k: number) => o.r(70 + k);
  const reach = o.reach;
  const [lo, hi] = clearSpan(c, reach, 0.06);
  const x0 = o.on.l ? 0 : Math.max(lo, o.x0 - 0.12 - 0.5 * r(0));
  const x1 = o.on.r ? c.w : Math.min(hi, o.x1 + 0.12 + 0.5 * r(1));
  const rail = 0.92 + 0.16 * r(2);
  w.push().translate(0, 0, o.z);
  w.stream('core').surface(Mat.stainedConcrete, look.slab, { wear: 0.8 }).box(x0, -0.11 - 0.06 * r(3), 0, x1, 0.02, reach + 0.03, 'k');
  if (look.guard === 'bars') {
    w.stream('detail').surface(Mat.chippedPaint, mixColor(look.paint, DUST, 0.3 * r(4)), { wear: 0.85 });
    barsUp(w, x0 + 0.03, x1 - 0.03, 0.09, rail, reach - 0.01, 0.1 + 0.05 * r(5), 0.015);
    for (const y of [0.07, rail]) w.box(x0, y, reach - 0.03, x1, y + 0.035, reach + 0.012, 'lr');
    for (const x of [x0, x1 - 0.03]) w.box(x, rail, 0, x + 0.03, rail + 0.035, reach - 0.03, 'kf').box(x, 0.07, 0, x + 0.02, 0.1, reach - 0.03, 'kf');
  } else {
    const top = look.guard === 'solid' ? rail : 0.45;
    w.stream('core').surface(look.apron.mat, look.apron.color, { wear: look.apron.wear }).box(x0, 0.02, reach - 0.09, x1, top, reach, 'b').box(x0, 0.02, 0, x0 + 0.08, top, reach - 0.09, 'kfb').box(x1 - 0.08, 0.02, 0, x1, top, reach - 0.09, 'kfb');
    if (top < rail) {
      w.stream('detail').surface(Mat.chippedPaint, look.paint, { wear: 0.8 });
      for (const y of [(top + rail) / 2, rail]) w.box(x0, y, reach - 0.06, x1, y + 0.03, reach - 0.03, '');
      for (const x of [x0 + 0.02, x1 - 0.05]) w.box(x, top, reach - 0.06, x + 0.03, rail, reach - 0.03, 'tb');
    }
  }
  if (act) enclosed(w, c, o, look, act, x0, x1, rail);
  else {
    if (r(6) < 0.55) stowed(w, { x0: x0 + 0.1, x1: x1 - 0.1, y0: 0.02, y1: 2.3 }, reach, (k) => r(10 + k));
  }
  w.pop();
}

/** Somebody's balcony turned into a room, all of it or a part, in glass, tin or board. */
function enclosed(w: MeshWriter, c: WallCtx, o: Opening, look: BalconyLook, a: Act, x0: number, x1: number, rail: number): void {
  const reach = o.reach;
  const part = a.r(20) < 0.35 ? 0.42 + 0.25 * a.r(21) : 1;
  const [p, q] = a.r(22) < 0.5 ? [x0, x0 + (x1 - x0) * part] : [x1 - (x1 - x0) * part, x1];
  const [head, top] = [2.1 + 0.4 * a.r(23), Math.min(c.h - 0.2, 2.75 + 0.4 * a.r(24))];
  const tin = a.r(25) < 0.3;
  const skin: Skin = tin || a.r(26) < 0.3 ? { mat: pick(SHEETS, a.r(27)), color: mixColor(look.paint, DUST, 0.5), wear: 0.8 } : look.apron;
  w.stream('core').surface(skin.mat, skin.color, { wear: skin.wear });
  if (look.guard !== 'solid') w.box(p, 0.02, 0, q, rail, reach, 'ktb');
  w.box(p, head, 0, q, top, reach, 'kb');
  const n = Math.max(1, Math.round((q - p) / (0.8 + 0.9 * a.r(28))));
  const frame = frameOf(o, look.frame);
  for (let i = 0; i < n; i++) {
    const [u, v] = [p + ((q - p) * i) / n + 0.02, p + ((q - p) * (i + 1)) / n - 0.02];
    if (tin && i !== Math.floor(a.r(29) * n)) w.stream('core').surface(skin.mat, skin.color, { wear: 0.9 }).rect(u - 0.02, rail, v + 0.02, head, reach - 0.01);
    else if (!tin && a.r(30 + i) < 0.18) w.stream('core').surface(Mat.plywood, 0x8f8876, { wear: 0.8 }).rect(u, rail, v, head, reach - 0.03);
    else w.stream('core').surface(Mat.window, frame, { seed: litness(o), wear: 0.4 + 0.5 * o.tenant.neglect }).rect(u, rail, v, head, reach - 0.03, [0, 0, 1, 1]);
  }
  w.stream('core').surface(tin ? skin.mat : Mat.window, tin ? skin.color : frame, { seed: litness(o), wear: 0.7 });
  w.quad([p + 0.01, rail, 0], [p + 0.01, rail, reach], [p + 0.01, head, reach], [p + 0.01, head, 0], [0, 0, 1, 1]).quad([q - 0.01, rail, reach], [q - 0.01, rail, 0], [q - 0.01, head, 0], [q - 0.01, head, reach], [0, 0, 1, 1]);
  w.stream('detail').surface(Mat.metal, frame, { wear: 0.7 });
  for (let i = 0; i <= n; i++) w.box(p + ((q - p) * i) / n - 0.025, rail, reach - 0.04, p + ((q - p) * i) / n + 0.025, head, reach + 0.005, 'ktb');
  w.box(p, rail, reach - 0.05, q, rail + 0.04, reach + 0.015, 'klr');
}

/** Waste pipe from the lowest storey of a feature to the highest, with a branch to whatever wet room lies near. */
export function riser(w: MeshWriter, c: WallCtx, f: Feature, openings: readonly Opening[], tone: number): void {
  const x = (f.x0 + f.x1) / 2;
  const r = 0.04 + 0.025 * f.r(5);
  const z = r * 1.9;
  standpipe(w, x, z, f.y0, f.y1, r, tone);
  if (f.r(6) < 0.6) standpipe(w, x + 0.12 + 0.08 * f.r(7), 0.07, f.y0, f.y1, 0.02 + 0.015 * f.r(8), mixColor(tone, 0, 0.25), Mat.rust);
  const wet = openings.filter((o) => (o.use === 'bath' || o.use === 'kitchen') && o.z === 0 && !o.on.d).map((o) => (o.x0 > x ? o.x0 : o.x1)).filter((e) => Math.abs(e - x) < 1.6 && Math.abs(e - x) > 0.15);
  for (const e of wet.slice(0, 1)) branch(w, x, z, e, Math.max(c.rise + 0.4, 0.7 + 0.5 * f.r(9 + c.level)), r * 0.62, tone);
}
