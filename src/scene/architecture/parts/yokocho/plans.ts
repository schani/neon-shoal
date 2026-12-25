import type { WallCtx } from '../../context';
import { outline, plan, type Slice } from '../../plan';
import { clearBehind, climbed, oneEscape } from '../common/escape';
import { tiered } from '../common/tiers';
import { leadOf, type Piece } from '../common/variety';
import { drumAt, drumWidth } from './drum';
import { type House, houseAt, type Lot, lotOf, parted, slopeOf, type Tower } from './house';
import { HOUSE_RULES, type Light, OPENINGS } from './rules';
import { signsAt } from './signs';
import { NO_STAIRS, SPIRAL_ON, TOWER_RULES } from './towers';

export function storey(c: WallCtx, lot: Lot): Slice<Light> {
  const own: WallCtx = parted(c.building) ? { ...c, building: houseAt(c.town.grid, c.building, c.cell), beside: [null, null] } : c;
  const lead = own === c ? leadOf(c.town.grid, c.cell) : c.cell;
  const bare = lot.kind === 'spirals' && !(c.opposite > 4 && climbed(own, SPIRAL_ON, lead));
  const s = plan(tiered(own, lot), lot.tower ? (bare ? NO_STAIRS : TOWER_RULES[lot.kind as Tower])[lot.tower.flank] : HOUSE_RULES[lot.kind as House]);
  // Stairs end where the upper floors step back, and nothing stands out of a slope.
  if (c.offset < 0) s.features = s.features.filter((g) => g.what !== 'spiral' && g.what !== 'escape');
  if (slopeOf(c, lot)) {
    s.features = s.features.filter((g) => !g.z && !g.rule.clears);
    for (const o of s.openings) o.acts = o.acts.filter((a) => !a.reach && !a.at);
  }
  oneEscape(own, s, lead);
  for (const g of s.features) if (g.what === 'escape' || g.what === 'spiral') clearBehind(s, g);
  // Meters stay within reach of whoever reads them.
  if (c.level > 3) for (const o of s.openings) o.acts = o.acts.filter((a) => a.what !== 'meters');
  if (lot.tower) hole(s, ends(s, lot)), lone(s), refit(s, lot);
  return s;
}

/** Make room at the ends of a tower's front for round bays and for what holds the signs. */
function ends(s: Slice<Light>, lot: Lot): readonly [number, number] {
  const { c } = s;
  const [near, far] = (['left', 'right'] as const).map((side) => drumAt(c, lot, side));
  const x = signsAt(c, lot, s.features);
  const lo = Math.max(near ? drumWidth(near) + 0.12 : 0, x !== null && x < c.w / 2 ? x + 0.26 : 0);
  const hi = Math.min(far ? c.w - drumWidth(far) - 0.12 : c.w, x !== null && x > c.w / 2 ? x - 0.26 : c.w);
  if (!lo && hi === c.w) return [lo, hi];
  s.openings = s.openings.flatMap((o) => {
    if (o.x0 >= lo && o.x1 <= hi) return [o];
    const cut = { x0: Math.max(o.x0, lo), x1: Math.min(o.x1, hi) };
    if (cut.x1 - cut.x0 < Math.min(OPENINGS[o.kind].least ?? 0.45, o.x1 - o.x0)) return [];
    const [l, r] = [o.on.l && o.x0 >= lo, o.on.r && o.x1 <= hi];
    return [{ ...o, ...cut, whole: { ...o.whole, x0: l ? o.whole.x0 : cut.x0, x1: r ? o.whole.x1 : cut.x1 }, on: { ...o.on, l, r }, acts: o.acts.filter((a) => !a.at || (a.at.x0 > lo && a.at.x1 < hi)) }];
  });
  if (near || far) s.features = s.features.filter((g) => g.x0 > lo && g.x1 < hi);
  return [lo, hi];
}

/** Where nothing fits between a and b somebody knocked one window through, on three storeys of four. */
function hole({ c, openings, features }: Slice<Light>, [a, b]: readonly [number, number]): void {
  if (openings.length || features.length || c.rise || b - a < 1 || !((c.level + c.cell) % 4)) return;
  const e = c.wall.edge;
  const r = (k: number) => c.frnd(e, 760 + c.level * 64 + k);
  const wide = Math.min(b - a - 0.3, 0.5 + 0.9 * r(50));
  const x0 = a + 0.15 + (b - a - 0.3 - wide) * r(51);
  const at = { x0, x1: x0 + wide, y0: 0.6, y1: 2.2 };
  openings.push({ ...at, whole: at, kind: 'small', built: 'small', bay: -1, nth: 0, use: 'common', z: 0, reveal: 0.09, acts: [], reach: 0, tenant: { id: 0, kind: 'trade', neglect: r(52), lit: r(53), taste: r(54), r }, on: { l: false, r: false, u: false, d: false }, r });
}

/** Numbers 0..1 that are far apart on storeys that follow each other, in another order for every wall. */
const climbing = (level: number, r: (k: number) => number) => (k: number) => (r(k) + level * (0.28 + 0.44 * r(k + 4))) % 1;

/** The only window on its floor: each tenant had it cut to their own size. */
function lone({ c, openings }: Slice<Light>): void {
  const [o] = openings;
  if (!o || openings.length > 1 || o.reach || o.z || o.y0 < 0.1 || o.on.l || o.on.r || c.rise) return;
  const v = climbing(c.level, (k) => c.frnd(c.wall.edge, 700 + k));
  [o.y0, o.y1] = [0.35 + 0.95 * v(0), 2 + 0.85 * v(1)];
  o.whole = { x0: o.x0, x1: o.x1, y0: o.y0, y1: o.y1 };
  o.acts = o.acts.filter((a) => !a.at);
}

/** Every floor was fitted out by another builder: sills, heads and ends do not line up from one storey to the next. */
function refit({ c, openings }: Slice<Light>, lot: Lot): void {
  if (c.rise) return;
  const v = climbing(c.level, (k) => lot.rnd(590 + k));
  for (const o of openings) {
    if (o.z || o.acts.some((a) => a.at)) continue;
    if (SASHED.includes(o.kind) && o.y0 >= 0.1 && (openings.length > 1 || o.on.l || o.on.r)) {
      o.y0 = Math.max(0.2, o.y0 - 0.65 + 1.05 * v(0));
      o.y1 = Math.min(c.h - 0.4, Math.max(o.y0 + 0.8, o.y1 - 0.45 + 1.05 * v(1)));
      o.whole = { ...o.whole, y0: o.y0, y1: o.y1 };
    }
    // Every other floor has a store or the toilets at one end, behind a solid wall.
    const wall = (o.x1 - o.x0) * (0.18 + 0.4 * v(3));
    if (!ACROSS.includes(o.kind) || o.x1 - o.x0 < 3 || Math.abs(v(2) - 0.5) < 0.24) continue;
    if (v(2) < 0.5 && !o.on.l) o.whole = { ...o.whole, x0: (o.x0 += wall) };
    if (v(2) > 0.5 && !o.on.r) o.whole = { ...o.whole, x1: (o.x1 -= wall) };
  }
}
const SASHED: readonly Light[] = ['strip', 'glass', 'wide', 'tall'];
const ACROSS: readonly Light[] = ['strip', 'glass', 'stage', 'curtain', 'louvre', 'deck'];

export const layout = (c: WallCtx): readonly Piece[] => outline(storey(c, lotOf(c)));
