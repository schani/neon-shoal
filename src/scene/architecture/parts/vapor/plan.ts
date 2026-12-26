import { hash } from '../../../../model';
import type { WallCtx } from '../../context';
import { type Act, did, type Feature as Tall, lerp, type Mark, type Opening, plan, type Rect, type Slice } from '../../plan';
import { type Aspect, type Building, type Choices, clearSpan, climb, leadOf, type Piece, stands, weave } from '../common';
import { type Look, lookFor } from './look';
import { type Built, siteRules } from './rules';

/** What stands in an opening. `slot`: glass running on into other storeys. `screen`: pierced block. `loggia`: a room open to the air. */
export type Fill = 'sash' | 'slot' | 'round' | 'bath' | 'blocks' | 'bricked' | 'boarded' | 'louvre' | 'screen' | 'sheet' | 'doors' | 'door' | 'loggia';
export interface Unit {
  fill: Fill;
  u0: number;
  u1: number;
  y0: number;
  y1: number;
  deep: number;
  /** Reach of its own eyebrow, 0 for none. */
  brow: number;
  /** What the plan has here, and what its tenants put up. */
  by?: Opening<Built>;
  acts: readonly Act[];
  up?: boolean;
  down?: boolean;
  /** Part of a shaft closed with something else. */
  mended?: { with: 'boards' | 'bricks' | 'vent' | 'render'; y0: number; y1: number };
}
export type Front = 'solid' | 'pipe' | 'glass' | 'bars';
export interface Balcony {
  u0: number;
  u1: number;
  reach: number;
  /** Radius of its corners. */
  round: number;
  front: Front;
  use: 'open' | 'glazed' | 'laundry' | 'plants' | 'boxed';
  /** Follows the wall, round its corner too. */
  along: boolean;
}
/** Rounded bay standing out of the wall. */
export interface Bow {
  x0: number;
  x1: number;
  reach: number;
  round: number;
  /** Panes across its front. */
  panes: number;
  sill: number;
  head: number;
  /** What the tenants did to it. */
  state: 'glass' | 'boarded' | 'blocks' | 'frosted' | 'shaded' | 'lifted' | 'walled';
  up: boolean;
  down: boolean;
}
export interface Feature {
  /** `figure`: a drawing in neon on the wall; `flag`: on a board that stands out into the street. */
  kind: 'stairs' | 'blade' | 'led' | 'escape' | 'scaffold' | 'mural' | 'name' | 'riser' | 'figure' | 'flag';
  x0: number;
  x1: number;
  from: number;
  to: number;
}
export interface Scrap {
  kind: 'grille' | 'mended' | 'bricks' | 'box' | 'vent' | 'plaque';
  x: number;
  y: number;
}
export interface Storey {
  k: Look;
  aspect: Aspect;
  skin: 'body' | 'panel';
  units: Unit[];
  balconies: Balcony[];
  bows: Bow[];
  features: Feature[];
  scraps: Scrap[];
  /** Eyebrow along the wall, broken off outside its parts. */
  brow: { y: number; reach: number; parts: [number, number][] } | null;
  /** Upright ribs. */
  ribs: { x: number; half: number; out: number }[];
  /** Raised lines round the building. */
  lines: { y: number; tall: number; out: number }[];
  /** Fluted or tiled fields, and paint round a row (`stripe`) or a column (`strip`) of windows; `nth` storey of one. */
  fields: { x0: number; x1: number; y0: number; y1: number; kind: 'flutes' | 'tiles' | 'stripe' | 'strip'; nth: number }[];
  marks: readonly Mark[];
}

/** Stretch of wall for windows: the curve starts at `arc`, the straight run at `a`. */
export interface Span {
  a: number;
  b: number;
  arc: number;
}

const DEEP: Readonly<Record<Fill, number>> = { sash: 0.2, slot: 0.24, round: 0.2, bath: 0.2, blocks: 0.12, bricked: 0.06, boarded: 0.14, louvre: 0.16, screen: 0.26, sheet: 0.2, doors: 0.2, door: 0.2, loggia: 1.1 };
const unit = (fill: Fill, u0: number, u1: number, y0: number, y1: number, more: Partial<Unit> = {}): Unit => ({ fill, u0, u1, y0, y1, deep: DEEP[fill], brow: 0, acts: [], ...more });

const ALTERED: Readonly<Record<string, Fill>> = { bricked: 'bricked', boarded: 'boarded', louvred: 'louvre', blocked: 'blocks', frosted: 'bath', sheeted: 'sheet' };
const BUILT: Readonly<Record<Built, Fill>> = {
  sash: 'sash', twin: 'sash', wide: 'sash', high: 'sash', tall: 'sash', slim: 'sash', pane: 'sash', glass: 'sash', bath: 'bath', round: 'round', french: 'doors', cabin: 'doors', entry: 'doors',
  loggia: 'loggia', screen: 'screen', slot: 'slot', slit: 'blocks', shaft: 'blocks', door: 'door',
};
const fillOf = (o: Opening<Built>): Fill => ALTERED[o.acts.find((a) => ALTERED[a.what])?.what ?? ''] ?? BUILT[o.kind];

/** How far things stand out of the wall. */
function reachOf(f: Tall): number {
  switch (f.what) {
    case 'deck':
      return lerp([0.95, 1.35], f.r(100));
    case 'bow':
      return lerp([0.65, 1.05], f.r(100));
    case 'brow':
      return lerp([0.3, 0.75], f.r(100));
    case 'ribs':
      return lerp([0.16, 0.44], f.r(100));
    case 'escape':
      return 1.25;
    case 'scaffold':
      return 1.35;
    default:
      return 0;
  }
}
const RUNS = ['deck', 'brow', 'ribs', 'field', 'stripe'];

/** Part of a rectangle within the straight run, moved there whole if it can be; null if too little of it fits. */
function within<T extends Rect>(o: T, a: number, b: number, least: number): T | null {
  const wide = o.x1 - o.x0;
  if (o.x0 >= a - 0.01 && o.x1 <= b + 0.01) return o;
  if (b - a >= wide && (o.x0 < a ? a - o.x0 : o.x1 - b) < wide * 0.9) {
    const x0 = o.x0 < a ? a : b - wide;
    return { ...o, x0, x1: x0 + wide };
  }
  const [x0, x1] = [Math.max(a, o.x0), Math.min(b, o.x1)];
  return x1 - x0 < least ? null : { ...o, x0, x1 };
}

/** Openings that lie across the joint of two walls go to the one that has more of them. */
function claimed(o: Opening<Built>, w: number): Opening<Built> | null {
  if (o.kind === 'pane' || o.kind === 'glass' || !(o.on.l || o.on.r)) return o;
  const m = (o.whole.x0 + o.whole.x1) / 2;
  return m > 0.001 && m < w - 0.001 ? { ...o, x0: o.whole.x0, x1: o.whole.x1 } : null;
}

const STATES: readonly Bow['state'][] = ['glass', 'walled', 'shaded', 'blocks', 'lifted', 'boarded', 'frosted'];
/** What a house without glass block has in its place. */
const INSTEAD: readonly Fill[] = ['bath', 'louvre', 'bricked', 'sash'];
const PLAIN_STATES = STATES.filter((s) => s !== 'blocks');
const USES: Choices<Balcony['use']> = [['open', 3], ['plants', 2], ['glazed', 1.8], ['laundry', 1.8], ['boxed', 1.1]];
const MENDS: Choices<NonNullable<Unit['mended']>['with'] | null> = [[null, 3], ['boards', 1.4], ['bricks', 1.2], ['vent', 0.8], ['render', 0.8]];
const SCRAPS: Choices<Scrap['kind']> = [['mended', 2.6], ['grille', 1.4], ['bricks', 1.6], ['box', 1], ['vent', 1.2], ['plaque', 0.7]];
const COVERED = ['cage', 'awning', 'hood', 'laundry', 'box'];

const useOf = (o: Opening<Built>): Balcony['use'] => (did(o, 'planted') ? 'plants' : did(o, 'washing') ? 'laundry' : did(o, 'glazed') ? 'glazed' : did(o, 'boxed') ? 'boxed' : 'open');

/** Everything about one storey of one wall above the street: the building's plan, fitted to the straight part between its corners. */
export function planStorey(c: WallCtx, { a, b, arc }: Span): Storey {
  const { building, wall, level, h } = c;
  const e = wall.edge;
  const k = lookFor(c);
  const s = plan(c, siteRules(building));
  const r = (n: number) => hash(c.cell * 4 + e, level, 400 + n, 61);
  const curved = arc < a - 0.4;
  const { zone } = s;
  const out: Storey = {
    k,
    aspect: building.aspects[e]!,
    skin: (zone.kind === 'top' && level > 2 && building.to - building.from > 1 && k.rnd(50) < 0.45) || (zone.kind === 'middle' && zone.index % 2 === 0 && k.rnd(51) < 0.5) ? 'panel' : 'body',
    units: [], balconies: [], bows: [], features: [], scraps: [], brow: null, ribs: [], lines: [], fields: [],
    marks: s.marks.filter((m) => m.at.x0 > a && m.at.x1 < b),
  };
  if (k.rnd(54) < 0.35 && zone.kind === 'middle') out.lines = [0.16, 0.3, 0.44].slice(k.rnd(55) < 0.5 ? 0 : 2).map((y) => ({ y, tall: 0.05, out: 0.03 }));
  if (level === zone.to && level < building.to && k.rnd(52) < 0.6) out.lines.push({ y: h - 0.24, tall: 0.24, out: 0.12 + 0.14 * k.rnd(53) });
  if (b - a < 1.3) {
    const from = curved ? arc : a;
    if (b - from > 0.6 && !c.door) out.units = turret(c, k, zone.index, from, b);
    return out;
  }
  const sign = signOf(c, k, a, b);
  const things = s.features.flatMap((f): Tall<Built>[] => {
    const runs = RUNS.includes(f.what);
    const reach = reachOf(f);
    if (reach && !stands(c, f, reach, runs)) return [];
    const at = within(f, a, b, runs ? 1.1 : f.x1 - f.x0 - 0.02);
    if (!at || !sign || at.x0 >= sign.x1 + 0.2 || at.x1 <= sign.x0 - 0.2 || (f.what === 'brow' && !['figure', 'flag'].includes(sign.kind))) return at ? [at] : [];
    if (sign.kind !== 'flag' || !runs) return [];
    // What runs along the wall ends beside the board.
    const [x0, x1] = sign.x0 - at.x0 > at.x1 - sign.x1 ? [at.x0, sign.x0 - 0.2] : [sign.x1 + 0.2, at.x1];
    return x1 - x0 > 1.1 ? [{ ...at, x0, x1 }] : [];
  });
  if (sign) out.features.push(sign);
  if (sign?.kind === 'figure') out.lines = [];
  const solid: Rect[] = [...(sign ? [{ ...sign, y0: 0, y1: h }] : []), ...things.filter((f) => f.rule.clears)];
  for (const f of things) element(out, c, k, s, f, curved && f.x0 < a + 0.4);
  windows(out, c, s, solid, { a, b, arc }, curved);
  if (!k.blocks)
    out.units.forEach((o, i) => {
      if (o.fill !== 'blocks') return;
      o.fill = INSTEAD[Math.floor(hash(c.cell * 4 + e, level, 3580 + i, 61) * INSTEAD.length)]!;
      o.deep = DEEP[o.fill];
    });
  settle(out, a, b, 0.75, level + Math.floor(k.rnd(131) * 7), c.building.family(6), (i, n) => hash(c.cell * 4 + e, level, 3600 + i * 8 + n, 61));
  gather(out);
  const [only] = out.units;
  if (only && out.units.length === 1 && !only.up && !only.down && only.u0 >= a && !out.bows.length && !out.balconies.some((o) => o.along || o.u1 - o.u0 > 3.4)) {
    // The one window of a wall is never quite where it is on the next floor.
    const by = (level % 2 ? 1 : -1) * (0.16 + 0.34 * r(130));
    const wide = only.u1 - only.u0;
    const x = Math.max(a, Math.min(b - wide, only.u0 + by));
    for (const o of out.balconies) (o.u0 += x - only.u0), (o.u1 += x - only.u0);
    only.u0 = x;
    only.u1 = only.u0 + wide;
    only.acts = only.acts.filter((v) => !v.at);
  }
  mend(out, c, a, b, r);
  return out;
}

/** What the features of the façade put on this storey. */
function element(p: Storey, c: WallCtx, k: Look, s: Slice<Built>, f: Tall<Built>, corner: boolean): void {
  const { level, h } = c;
  const { x0, x1 } = f;
  const [up, down] = [level < f.to, level > f.from];
  const own = (n: number, l = level) => hash(Math.floor(f.r(99) * 0x3fffffff), l, n, 64);
  switch (f.what) {
    case 'slot':
    case 'slit':
    case 'shaft': {
      const t = f.r(101);
      if (f.what === 'shaft') p.features.push({ kind: 'stairs', x0, x1, from: f.from, to: f.to });
      if (f.what !== 'slot' && !k.blocks && t < 0.45) {
        // A window to most landings, to one side or the other as the flights turn.
        const what = weave<Fill | null>([['sash', 2], ['bath', 2], ['louvre', 1], ['bricked', 0.7], [null, 1.2]], 1, level, (_, l) => own(7, l))[0]!;
        if (!what) return;
        const wide = Math.min(x1 - x0, 0.5 + 0.5 * f.r(112) + 0.5 * own(8));
        const at = (x1 - x0 - wide) * (level % 2 ? 0.3 * own(9) : 1 - 0.3 * own(9));
        const y0 = 0.35 + 1.1 * own(5);
        return void p.units.push(unit(what, x0 + at, x0 + at + wide, y0, Math.min(h - 0.35, y0 + 0.7 + 1.3 * own(6))));
      }
      const fill: Fill = f.what === 'slot' ? 'slot' : k.blocks && t < 0.6 ? 'blocks' : f.what === 'shaft' && t < 0.75 ? 'screen' : 'slot';
      const [y0, y1] = [f.y0, up ? h : Math.min(f.y1, h - 0.35)];
      const by = climb(MENDS, level, (l) => own(1, l));
      const m = y0 + (y1 - y0) * 0.6 * own(2);
      p.units.push(unit(fill, x0, x1, y0, y1, { up, down, ...(by && { mended: { with: by, y0: m, y1: Math.min(y1, m + 0.4 + 1.6 * own(3)) } }) }));
      return;
    }
    case 'deck': {
      const uses = weave(USES, 1, level, (_, l) => own(4, l));
      const front: Front = f.r(102) < 0.45 ? 'solid' : f.r(102) < 0.7 ? 'pipe' : f.r(102) < 0.85 ? 'bars' : 'glass';
      const use = x1 - x0 > 4 && uses[0] === 'glazed' ? 'open' : uses[0]!;
      p.balconies.push({ u0: corner ? -9 : x0, u1: x1, reach: reachOf(f), round: 0.3 + 0.6 * f.r(103), front, use, along: corner });
      return;
    }
    case 'bow': {
      const [wide, reach] = [x1 - x0, reachOf(f)];
      p.bows.push({
        x0, x1, reach, up, down,
        round: Math.min(wide / 2 - 0.1, reach * (0.6 + 0.35 * f.r(104))), panes: Math.max(1, Math.round(wide / (0.7 + 0.8 * own(8)))),
        sill: 0.4 + 0.3 * f.r(105) + 0.55 * own(5), head: 1.95 + 0.35 * f.r(106) + 0.5 * own(6), 
        // Every storey of a bay another one, until all have had their turn.
        state: k.blocks ? STATES[(Math.floor(f.r(110) * 7) + level * (1 + Math.floor(f.r(111) * 6))) % 7]! : PLAIN_STATES[(Math.floor(f.r(110) * 6) + level * (f.r(111) < 0.5 ? 1 : 5)) % 6]!,
      });
      p.units.push(unit('doors', x0 + 0.3, x1 - 0.3, 0.05, 2.2));
      return;
    }
    case 'brow': {
      const high = Math.max(2.1, ...s.openings.filter((o) => o.x1 > x0 && o.x0 < x1 && o.bay >= 0).map((o) => o.y1));
      const part: [number, number] = [corner ? -9 : x0, x1];
      if (high > 2.75) return;
      if (p.brow) p.brow.parts.push(part);
      else p.brow = { y: high + 0.12, reach: reachOf(f), parts: [part] };
      return;
    }
    case 'ribs': {
      const every = f.r(107) < 0.5 ? 1 : 2;
      const [half, out] = [0.05 + 0.08 * f.r(108), reachOf(f)];
      s.bays.slice(1).forEach((v, i) => {
        const x = (s.bays[i]!.x1 + v.x0) / 2;
        if (Math.round((s.u + x) / 1.4) % every === 0 && x > x0 + half && x < x1 - half) p.ribs.push({ x, half, out });
      });
      return;
    }
    case 'field':
      if (f.y1 - f.y0 > 0.4) p.fields.push({ x0, x1, y0: f.y0, y1: f.y1, kind: f.r(109) < 0.6 ? 'flutes' : 'tiles', nth: level - f.from });
      return;
    case 'stripe':
    case 'strip':
      p.fields.push({ x0, x1, y0: down ? 0 : 0.3, y1: up ? h : h - 0.35, kind: f.what, nth: level - f.from });
      return;
    case 'escape':
    case 'scaffold':
    case 'mural':
    case 'riser':
      p.features.push({ kind: f.what, x0, x1, from: f.from, to: f.to });
  }
}

/** Fit the paint to the windows it draws together, and drop it where there are none. */
function gather(p: Storey): void {
  p.fields = p.fields.flatMap((f) => {
    if (f.kind !== 'stripe') return [f];
    const own = p.units.filter((o) => o.u1 > f.x0 && o.u0 < f.x1 && o.y0 > 0.3 && !o.up);
    if (!own.length) return [];
    const [x0, x1] = [Math.min(f.x0, own[0]!.u0 - 0.12), Math.max(f.x1, own.at(-1)!.u1 + 0.12)];
    return p.fields.some((o) => o !== f && o.x0 < x1 && o.x1 > x0) ? [] : [{ ...f, x0, x1, y0: Math.min(...own.map((o) => o.y0)) - 0.09, y1: Math.max(...own.map((o) => o.y1)) + 0.09 }];
  });
}

/** Sills and heads of the windows on a narrow wall. */
const BANDS = [[0.4, 2.1], [1.6, 2.8], [0.95, 1.9], [0.5, 2.75], [1.25, 2.3], [0.35, 1.45], [1, 2.65]] as const;
/** How far along the wall they move from one storey to the next. */
const DRIFTS = [0.618, 0.414, 0.268, 0.732, 0.54, 0.35] as const;
/** Metres from jamb to jamb: every house has bought its windows in one size. */
const WIDTHS = [0.9, 1.6, 1.15, 2.3, 1.35, 1.95] as const;

/**
 * Flats that had their windows made another size and height: `share` of them. On a narrow wall, where they stand one above the other,
 * all of them; `turn` counts its storeys, and `way`, 0 to 5, is the order this house has them in: no two orders have two storeys running in common.
 */
function settle(p: Storey, a: number, b: number, share: number, turn: number, way: number, r: (i: number, n: number) => number): void {
  const narrow = b - a < 6;
  const inRow = (o: Unit): boolean => o.by?.kind === 'pane' || o.by?.kind === 'glass';
  // Of a band of glass, somebody has walled up and plastered over a part.
  if (p.units.filter(inRow).length > 1) p.units = p.units.filter((o, i) => !inRow(o) || r(i, 5) > 0.24);
  p.units.forEach((o, i) => {
    const row = inRow(o);
    if (((!narrow || row) && r(i, 4) >= share) || !o.by || o.up || o.down || o.u0 < a || !['sash', 'bath', 'blocks', 'bricked', 'boarded', 'louvre', 'sheet', 'screen'].includes(o.fill)) return;
    const boards = p.features.filter((f) => f.kind === 'figure' || f.kind === 'led');
    const [lo, hi] = [Math.max(a, (p.units[i - 1]?.u1 ?? a) + 0.15, ...boards.filter((f) => f.x0 < o.u0).map((f) => f.x1 + 0.12)), Math.min(b, (p.units[i + 1]?.u0 ?? b) - 0.15, ...boards.filter((f) => f.x0 >= o.u0).map((f) => f.x0 - 0.12))];
    if (hi - lo < 0.5) return;
    if (p.bows.some((t) => t.x0 < o.u1 && t.x1 > o.u0) || p.balconies.some((t) => t.u0 < hi && t.u1 > lo)) return;
    const wide = Math.min(hi - lo, narrow && !row ? WIDTHS[way]! * (0.9 + 0.2 * r(i, 0)) : Math.max(0.6, (o.u1 - o.u0) * (0.8 + 0.9 * r(i, 0))));
    const band = narrow && !row ? BANDS[(turn * (way + 1) + i * 2) % 7]! : null;
    const u0 = band ? lo + (hi - wide - lo) * ((turn * DRIFTS[way]! + r(i, 1) * 0.3) % 1) : Math.max(lo, Math.min(hi - wide, o.u0 + (r(i, 1) - 0.5) * 0.7));
    const y0 = band ? band[0] + 0.2 * (r(i, 2) - 0.5) : Math.max(0.35, Math.min(1.7, o.y0 + (r(i, 2) - 0.5) * 0.8));
    const y1 = band ? band[1] - 0.2 * r(i, 3) : Math.max(y0 + 0.55, Math.min(2.8, o.y1 + (r(i, 3) - 0.5) * 0.5));
    Object.assign(o, { u0, u1: u0 + wide, y0, y1, by: { ...o.by, x0: u0, x1: u0 + wide, y0, y1 }, acts: o.acts.filter((v) => !v.at) });
  });
}

/** The openings of the plan beside what is there already. */
function windows(p: Storey, c: WallCtx, s: Slice<Built>, solid: readonly Rect[], { a, b, arc }: Span, curved: boolean): void {
  const { k } = p;
  const own = s.openings.flatMap((o) => (o.bay < 0 && o.kind !== 'door' ? [] : (claimed(o, c.w) ?? [])));
  const brow = k.kind === 'pairs' || k.rnd(56) < 0.35 ? 0.28 + 0.25 * k.rnd(22) : 0;
  if (curved && !own.some((o) => (o.kind === 'pane' || o.kind === 'glass') && o.x0 < a + 0.3)) p.units.push(...rounded(c, k, s.zone.index, arc, a - 0.15, b - a < 1.8));
  let edge = a;
  for (const o of own) {
    const pane = o.kind === 'pane' || o.kind === 'glass';
    const wide = o.x1 - o.x0;
    let at = pane ? { ...o, x0: Math.max(a, o.x0), x1: Math.min(b, o.x1) } : within(o, a, b, Math.max(0.4, wide * 0.6));
    if (!at) continue;
    if (at.x0 < edge && !pane) at = { ...at, x0: edge };
    for (const f of solid) if (at.x0 < f.x1 + 0.12 && at.x1 > f.x0 - 0.12) at = f.x0 - at.x0 > at.x1 - f.x1 ? { ...at, x1: Math.min(at.x1, f.x0 - 0.12) } : { ...at, x0: Math.max(at.x0, f.x1 + 0.12) };
    if (at.x1 - at.x0 < (o.kind === 'door' ? 0.8 : Math.max(0.36, Math.min(wide * 0.55, 1)))) continue;
    edge = at.x1 + 0.12;
    if (curved && pane && at.x0 < a + 0.3) {
      // Glass goes on round the corner.
      const n = Math.max(1, Math.round((at.x0 - arc) / 1.2));
      const gap = Math.max(0.08, 0.3 * k.rnd(57));
      for (let i = 0; i < n; i++) {
        const [u0, u1] = [arc + ((at.x0 - arc) * i) / n, arc + ((at.x0 - arc) * (i + 1)) / n - gap];
        const t = o.r(110 + i);
        p.units.push(unit(t < 0.62 ? 'sash' : t < 0.74 ? 'bricked' : t < 0.84 ? 'blocks' : t < 0.92 ? 'louvre' : 'boarded', u0, u1, o.y0 + 0.1 * o.r(114 + i), o.y1));
      }
    }
    put(p, c, k, at, brow);
  }
  p.units.sort((x, y) => x.u0 - y.u0);
}

function put(p: Storey, c: WallCtx, k: Look, o: Opening<Built>, brow: number): void {
  const deck = p.balconies.find((t) => t.u0 < o.x0 - 0.05 && t.u1 > o.x1 + 0.05);
  const under = deck || p.brow?.parts.some(([x0, x1]) => x0 < o.x1 && x1 > o.x0);
  const acts = o.acts.filter((v) => !ALTERED[v.what] && !(under && COVERED.includes(v.what)) && !(v.what !== 'cooler' && v.reach && p.ribs.some((q) => q.x > o.x0 - 0.4 && q.x < o.x1 + 0.4)));
  const own = !under && o.r(105) < 0.75 && !acts.some((v) => v.reach) ? brow : 0;
  const base = { by: o, acts, brow: own };
  const fill = fillOf(o);
  const { x0, x1, y0, y1 } = o;
  const room = clearSpan(c, 1.3, 0.1);
  switch (o.kind) {
    case 'french':
    case 'cabin': {
      const side = o.kind === 'french' ? 0.14 + 0.12 * o.r(106) : 0.2 + 0.35 * o.r(106);
      const [u0, u1] = [Math.max(room[0], x0 - side), Math.min(room[1], x1 + side)];
      if (deck) p.units.push(unit('doors', x0, x1, y0, y1, base));
      else if (o.reach && u1 - u0 > x1 - x0 + 0.1 && !p.balconies.some((t) => t.u0 < u1 + 0.1 && t.u1 > u0 - 0.1) && !p.bows.some((t) => t.x0 < u1 + 0.1 && t.x1 > u0 - 0.1)) {
        p.units.push(unit('doors', x0, x1, y0, y1, base));
        const t = k.rnd(21);
        const front: Front = o.kind === 'french' ? (t < 0.6 ? 'bars' : 'pipe') : t < 0.4 ? 'solid' : t < 0.75 ? 'pipe' : 'glass';
        p.balconies.push({ u0, u1, reach: o.reach, round: o.kind === 'french' ? 0.2 : 0.15 + ((u1 - u0) / 2 - 0.25) * k.rnd(24), front, use: useOf(o), along: false });
      } else p.units.push(unit('sash', x0, x1, 0.85, Math.max(2.1, y1), base));
      return;
    }
    case 'entry':
      return void p.units.push(deck ? unit('doors', x0, x1, y0, y1, base) : unit('sash', x0, x1, 0.8 + 0.2 * o.r(107), y1 + 0.1, base));
    case 'round': {
      const half = Math.min(x1 - x0, 0.84) / 2;
      const [x, y] = [(x0 + x1) / 2, Math.min(y0 + half, 2.2) + (c.level % 2 ? 0.16 : -0.16)];
      return void p.units.push(unit(fill, x - half, x + half, y - half, y + half, { ...base, brow: 0, acts: [] }));
    }
    case 'twin': {
      const m = (x0 + x1) / 2;
      const half = did(o, 'halved');
      const [l, q]: [Fill, Fill] = half ? (half.r(60) < 0.5 ? ['bricked', 'sash'] : ['sash', 'blocks']) : [fill, o.r(108) < 0.7 ? fill : 'sash'];
      return void p.units.push(unit(l, x0, m - 0.07, y0, y1, { ...base, acts: [] }), unit(q, m + 0.07, x1, y0, y1, { ...base, by: { ...o, x0: m + 0.07 } }));
    }
    case 'loggia': {
      const [u0, u1] = [Math.max(1.3, x0), Math.min(c.w - 0.5, x1)];
      const m = did(o, 'halved') ? u0 + (u1 - u0) * 0.55 : u1;
      if (u1 - u0 < 1.2 || c.wall.walkOut || c.opposite < 4.4) {
        const wide = (x1 - x0) * (0.45 + 0.5 * o.r(113));
        const u = x0 + (x1 - x0 - wide) * o.r(114);
        return void p.units.push(unit(o.r(115) < 0.7 ? 'sash' : 'blocks', u, u + wide, 0.7 + 0.4 * o.r(116), y1 - 0.5 * o.r(117), base));
      }
      if (m < u1 && m - u0 > 1.1) p.units.push(unit('bricked', m + 0.14, u1, 0.9, y1 - 0.3));
      const [near, far] = [u0, m - u0 > 1.1 ? m : u1];
      const less = Math.max(0, Math.min(0.9, far - near - 1.2));
      return void p.units.push(unit('loggia', near + less * o.r(118), far - less * (1 - o.r(118)) * o.r(119), y0, y1, base));
    }
    default:
      p.units.push(unit(fill, x0, x1, y0, y1, base));
  }
}

/** Windows on the curve itself: the same all the way up a stretch of storeys, but for what became of each. `most`: it is most of the wall. */
function rounded(c: WallCtx, k: Look, zone: number, from: number, to: number, most: boolean): Unit[] {
  const v = (n: number) => hash(c.building.id, zone, c.wall.edge, 460 + n);
  const t = (n: number) => hash(c.cell * 4 + c.wall.edge, c.level, 3960 + n, 61);
  const room = to - from;
  if (room < 0.9 || (!most && v(0) < (k.kind === 'blind' ? 0.7 : 0.16))) return [];
  const whole = v(1) < 0.4;
  // Now and then somebody had it their own way.
  if (!most && t(26) < 0.16) return [];
  const odd = t(20) < (most ? 0.8 : 0.5);
  const n = whole ? Math.max(1, Math.round(room / (0.9 + 0.7 * (odd ? t(21) : v(2))))) : room > 2 && (odd ? t(21) : v(2)) < 0.5 ? 2 : 1;
  const wide = whole ? room / n : Math.min(room / n - 0.2, 0.7 + 0.8 * (odd ? t(22) : v(3)));
  const [low, high] = [0.4 + 0.6 * (odd ? t(23) : v(4)) + 0.3 * (c.level % 2), 2 + 0.7 * (odd ? t(25) : v(5))];
  return Array.from({ length: n }, (_, i) => {
    const m = from + (room * (i + 0.5)) / n + (whole ? 0 : (room / n - wide) * 0.5 * (t(24) - 0.5));
    const s = t(i);
    const fill: Fill = s < 0.54 ? 'sash' : s < 0.7 ? 'blocks' : s < 0.8 ? 'bricked' : s < 0.9 ? 'louvre' : 'boarded';
    const trim = fill === 'sash' ? 0 : 0.3 * t(10 + i);
    return unit(fill, m - wide / 2 + 0.05, m + wide / 2 - 0.05 - trim * 0.4, low + trim, high);
  });
}

/** A wall that is little more than the curve at its corner. */
function turret(c: WallCtx, k: Look, zone: number, arc: number, b: number): Unit[] {
  const e = c.wall.edge;
  const v = (n: number) => hash(c.building.id, zone, e, 440 + n);
  const n = Math.max(1, Math.round((b - arc) / (0.9 + 0.9 * v(0))));
  const fills = weave<Fill | null>([['sash', 4], ['blocks', 1.6], ['bath', 1.2], [null, 1.6], ['bricked', 1], ['louvre', 0.8]], n, c.level, (i, l) => hash(c.cell * 4 + e, l, 3900 + i, 61));
  const [low, high, wide] = [0.6 + 0.6 * v(1), 2 + 0.6 * v(2), (b - arc) / n];
  return fills.flatMap((fill, i) => {
    const t = hash(c.cell * 4 + e, c.level, 3950 + i, 61);
    return fill ? [unit(fill, arc + wide * (i + 0.08 + 0.1 * t), arc + wide * (i + 1) - 0.08, low + 0.2 * t, high)] : [];
  });
}

/** Whether the name of the house runs down its front. */
export const named = (b: Building, k: Look): boolean => b.to - b.from > 3 && !lined(b, k) && b.rnd(740) < (k.kind === 'blind' ? 0.95 : 0.3);
/** Whether a casino has hung a wall of LEDs there instead. */
export const lined = (b: Building, k: Look): boolean => k.kind === 'blind' && b.to - b.from > 2 && b.rnd(744) < 0.42;

/** The house's sign where it passes this storey: LEDs or a fin on the front, painted letters on a side. */
function signOf(c: WallCtx, k: Look, a: number, b: number): Feature | null {
  const { building: v, level } = c;
  const e = c.wall.edge;
  const [l, r] = clearSpan(c, 0.4, 0.2);
  const [near, far] = [Math.max(l, a), Math.min(r, b)];
  const main = v.aspects.indexOf('front') === e && c.cell === leadOf(c.town.grid, c.cell);
  if (level < 2 || c.door) return null;
  if (main && lined(v, k) && c.opposite > 6) {
    const wide = Math.min(far - near, 2.4 + 2.2 * v.rnd(745));
    const from = 2 + Math.floor(v.rnd(746) * Math.max(1, Math.min(4, v.to - v.from - 2)));
    const to = Math.min(v.to, from + 1 + Math.floor(3 * v.rnd(747)));
    const x0 = near + (far - near - wide) * v.rnd(748);
    return wide > 2 && level >= from && level <= to ? { kind: 'led', x0, x1: x0 + wide, from, to } : null;
  }
  if (main && named(v, k)) {
    // The name of the house, read from top to bottom.
    const wide = 0.95;
    const x0 = near + (far - near - wide) * (v.rnd(741) < 0.5 ? 0.06 + 0.2 * v.rnd(742) : 0.94 - 0.2 * v.rnd(742));
    const from = Math.max(v.from + 1, v.to - 2 - Math.floor(3 * v.rnd(743)));
    return far - near > 2.4 && level >= from ? { kind: 'blade', x0, x1: x0 + wide, from, to: v.to } : null;
  }
  const figure = figureOf(c, main, near, far);
  if (figure) return level >= figure.from && level <= figure.to ? figure : null;
  if (v.aspects[e] !== 'side' || c.frnd(e, 430) > 0.22) return null;
  // A letter a storey, high up.
  const wide = 1.4 + 0.7 * c.frnd(e, 433);
  const to = v.to - Math.floor(2 * v.rnd(749));
  const from = to - k.name.length + 1;
  const x0 = near + (far - near - wide) * c.frnd(e, 432);
  return from > 2 && far - near > wide + 0.7 && level >= from && level <= to ? { kind: 'name', x0, x1: x0 + wide, from, to } : null;
}

/** The big neon of a street hangs over its shops, from the second storey to the fourth: on nearly every front, and on most gables that can be seen. */
function figureOf(c: WallCtx, main: boolean, near: number, far: number): Feature | null {
  const { building: v } = c;
  const e = c.wall.edge;
  const rear = v.aspects[e] === 'rear';
  if (c.opposite < 5 || c.frnd(e, 440) > (rear ? 0.6 : 0.95)) return null;
  const from = v.to > 3 && c.frnd(e, 445) < 0.25 ? 3 : 2;
  const to = Math.min(v.to, from + 1);
  if (c.frnd(e, 441) < (c.opposite < 9 ? 0.92 : 0.5)) {
    const [l, r] = clearSpan(c, 2.2, 0.4);
    const [lo, hi] = [Math.max(l, near), Math.min(r, far)];
    const x = c.frnd(e, 442) < 0.5 ? lo : hi - 0.5;
    if (hi - lo > 0.9) return { kind: 'flag', x0: x, x1: x + 0.5, from, to };
  }
  if (rear) return null;
  const wide = far - near;
  // To one side of the wall: beside it people have their windows.
  const span = Math.min(wide, Math.max(2.3, Math.min(wide * 0.62, 2.6 + 1.6 * c.frnd(e, 443))));
  const x0 = c.frnd(e, 444) < 0.5 ? near : far - span;
  return span > 2.1 ? { kind: 'figure', x0, x1: x0 + span, from, to: span > 2.9 ? to : from } : null;
}

/** What eighty years left on stretches of bare wall, the wider the likelier. A storey without windows always has something. */
function mend(p: Storey, c: WallCtx, a: number, b: number, r: (n: number) => number): void {
  const taken = [...p.units.map((o) => [o.u0, o.u1]), ...p.bows.map((o) => [o.x0, o.x1]), ...p.fields.filter((o) => o.kind !== 'strip').map((o) => [o.x0, o.x1]), ...p.features.map((f) => [f.x0, f.x1]), [b, b]].sort((x, y) => x[0]! - y[0]!);
  const bare: [number, number][] = [];
  let x = a;
  for (const [u, v] of taken) {
    if (u! - x > 0.8) bare.push([x, u! - x]);
    x = Math.max(x, v!);
  }
  const kinds = weave(SCRAPS, bare.length, c.level, (i, l) => hash(c.cell * 4 + c.wall.edge, l, 3700 + i, 61));
  const blind = p.units.every((o) => o.fill === 'bricked');
  bare.forEach(([from, wide], i) => {
    if (!blind && r(140 + i * 3) > 0.12 + 0.14 * wide) return;
    p.scraps.push({ kind: kinds[i]!, x: from + 0.4 + (wide - 0.8) * r(141 + i * 3), y: 0.5 + 1.5 * r(142 + i * 3) });
  });
}

export const pieces = (p: Storey, level: number): Piece[] => [
  ...p.units.map((o) => ({ what: [o.fill, o.mended?.with, ...o.acts.map((v) => v.what)].join(' '), x0: o.u0, x1: o.u1, y0: o.y0, y1: o.y1 })),
  ...p.balconies.map((o) => ({ what: `balcony ${o.use}`, x0: Math.max(0, o.u0), x1: Math.min(99, o.u1), y0: 0, y1: o.reach })),
  ...p.bows.map((o) => ({ what: `bow ${o.state}`, x0: o.x0, x1: o.x1, y0: o.sill, y1: o.head })),
  ...p.fields.map((o) => ({ what: `${o.kind} ${o.nth}`, x0: o.x0, x1: o.x1, y0: o.y0, y1: o.y1 })),
  ...p.scraps.map((o) => ({ what: o.kind, x0: o.x, x1: o.x, y0: o.y, y1: o.y })),
  // Every storey of something tall shows another part of it.
  ...p.features.map((f) => ({ what: `${f.kind} ${level - f.from}`, x0: f.x0, x1: f.x1, y0: 0, y1: 0 })),
  ...(p.brow?.parts ?? []).map(([a, b]) => ({ what: 'brow', x0: Math.max(0, a), x1: Math.min(99, b), y0: p.brow!.y, y1: p.brow!.reach })),
];
