import type { Town } from '../../../model';
import type { WallCtx } from '../context';
import { type Piece, zoneOf } from '../parts/common/variety';
import { clearSpan } from '../parts/common/shapes';
import { litness, UP } from './elements/window';
import { Facade, lerp, overlaps, type Row } from './facade';
import type { Act, Feature, Mark, Opening, Place, Range, Rect, Rules, Tenant, Zone, ZoneRule } from './rules';
import { runOf } from './run';

/** What one wall shows of its building's façade, in the wall's own metres. */
export interface Slice<K extends string = string> {
  c: WallCtx;
  rules: Rules<K>;
  zone: Zone;
  rule: ZoneRule<K>;
  /** Clear wall between piers, uncut, with one bay more on either side: columns stand between them. */
  bays: readonly { x0: number; x1: number }[];
  openings: Opening<K>[];
  features: Feature<K>[];
  marks: Mark[];
  /** Position of x = 0 along the façade, and how long that is. For anything that must run through. */
  u: number;
  width: number;
}

/** Plain wall left at a corner. */
const PAD = 0.16;
/** Metres of open air from which a front to the water is seen from the sea. */
const AFAR = 9;
/** The storeys that stand in the picture when a small town fills it. */
const LOW = 3;
/** Somebody this much awake shows until midnight. */
const LATE = 0.62;
/** Furthest a stain is followed down, storeys. */
const DRIPS = 2;
const known = new WeakMap<object, Map<number, Facade<string>>>();
const MANY = 3000;

function facadeOf<K extends string>(c: WallCtx, rules: Rules<K>): Facade<K> {
  let all = known.get(rules);
  if (!all) known.set(rules, (all = new Map()));
  const run = runOf(c.town.grid, c.cell, c.wall.edge);
  const b = c.building;
  const key = (b.id * 65536 + run.id) * 32 + b.from;
  let f = all.get(key);
  if (!f) {
    if (all.size > MANY) all.clear();
    const { id, from, rnd } = b;
    // Walls of a bent run may face differently; the longest speaks for all.
    const main = run.walls.reduce((a, b) => (b.u1 - b.u0 > a.u1 - a.u0 ? b : a));
    all.set(key, (f = new Facade<string>(rules as unknown as Rules, run, { id, from, rnd }, b.aspectsAt(main.cell)[main.edge]!)));
  }
  return f as unknown as Facade<K>;
}

/** Where x = 0 of a wall lies along its run. */
function origin(town: Town, c: WallCtx): number {
  const { quads, verts } = town.grid;
  const { cell, edge, lx, lz, rx, rz } = c.wall;
  const v = quads[cell * 4 + ((edge + 1) % 4)]! * 2;
  const run = runOf(town.grid, cell, edge);
  return run.walls.find((s) => s.cell === cell && s.edge === edge)!.u0 + (lx - verts[v]!) * rx + (lz - verts[v + 1]!) * rz;
}

type Ends = readonly [left: number, right: number];
/** Where it meets the walls beside it, as both of them reckon. */
function endsOf<K extends string>({ run }: Facade<K>, { wall }: WallCtx, u: number): Ends {
  const s = run.walls.find((o) => o.cell === wall.cell && o.edge === wall.edge)!;
  return [s.u0 - u, s.u1 - u];
}

const moved = (r: Rect, dx: number): Rect => ({ x0: r.x0 - dx, x1: r.x1 - dx, y0: r.y0, y1: r.y1 });

/** This wall's part of the building's façade: solved once for the building, then fitted to what stands around this wall. */
export function plan<K extends string>(c: WallCtx, rules: Rules<K>): Slice<K> {
  const facade = facadeOf(c, rules);
  const u = origin(c.town, c);
  const row = facade.row(c.level, c.building.to);
  const openings = fit(c, facade, row, u);
  const features = facade.features(c.level, c.building.to).flatMap((f) => pass(c, facade, f, u));
  if (rules.drawn) for (const { on } of features) Object.assign(on, { u: on.u && rules.drawn(c, c.level + 1), d: on.d && rules.drawn(c, c.level - 1) });
  const pushed = features.filter((f) => f.rule.push || f.rule.clears || f.rule.opening);
  let kept = openings.flatMap((o) => trim(rules, o, pushed.filter((f) => f.rule.clears || f.rule.opening)));
  for (const f of pushed) {
    if (f.rule.opening) kept.push(tall(c, rules, f, row));
    else if (f.z) kept = shift(rules, kept, f, facade.other(row, f, u));
  }
  if (c.door) doorway(c, rules, kept, features, u);
  // Whatever was meant for this wall found no room: something else, now left, now right. One storey in four may stay like that.
  if (!kept.length && !features.length && !c.rise && (c.level + c.cell) % 4) {
    const x0 = c.level % 2 ? 0 : c.w * 0.4;
    kept = [facade.other(row, { x0, x1: x0 + c.w * 0.6, y0: 0, y1: c.h }, u) ?? []].flat();
  }
  kept.sort((a, b) => a.x0 - b.x0 || a.y0 - b.y0);
  hang(c, rules, kept, features);
  if (c.seaside && c.opposite >= AFAR && !c.rise) (rules.night ? work(c, facade, rules.night, kept) : inhabit(c, rules, kept));
  const slice: Slice<K> = { c, rules, zone: row.zone, rule: row.rule, bays: around(c, row, u), openings: kept, features, marks: [], u, width: facade.run.width };
  slice.marks = marks(slice, facade);
  return slice;
}

function around<K extends string>(c: WallCtx, row: Row<K>, u: number): Slice<K>['bays'] {
  const all = row.bays.map((b) => ({ x0: b.u0 - u, x1: b.u1 - u }));
  const here = all.flatMap((b, i) => (b.x1 > 0 && b.x0 < c.w ? [i] : []));
  return here.length ? all.slice(Math.max(0, here[0]! - 1), here.at(-1)! + 2) : [];
}

/** Whether the building goes on past an end of this wall with the same storey, so that an element may be drawn half here and half there. */
function goesOn(c: WallCtx, side: 0 | 1): boolean {
  const n = c.beside[side];
  if (!n || (c.level > 1 && c.wall.walkOut) || n.walkOut !== c.wall.walkOut || n.from !== c.building.from || n.offset !== c.offset) return false;
  return zoneOf({ ...c.building, to: n.to }, c.level).index === zoneOf(c.building, c.level).index;
}

/** Air in front of a piece of wall, the shorter where it is shared with the wall next door. */
const airOf = (c: WallCtx, on: Opening['on']): number => Math.min(c.opposite, on.l ? c.beside[0]!.opposite : 99, on.r ? c.beside[1]!.opposite : 99);
/** Room to stand out by `reach`. */
const free = (c: WallCtx, reach: number, on: Opening['on']): boolean => c.rise === 0 && (c.level === 1 || !c.wall.walkOut) && airOf(c, on) > reach + 2.6;

/** What reaches less than this past a joint ends there. */
const SLIVER = 0.05;
/** Cut something to this wall, joined to the next ones at `ends`, whether it stands out by `reach` or lies back by less than 0. Null if too little is left. */
function clip<T extends Rect & { on: Opening['on']; whole: Rect }>(c: WallCtx, ends: Ends, it: T, least: number, reach = 0): T | null {
  const on = { ...it.on };
  const [near, far] = reach > 0 ? clearSpan(c, reach, PAD) : [PAD + Math.max(0, -c.ml * reach), c.w - PAD - Math.max(0, -c.mr * reach)];
  const out = { ...it, on };
  const crosses = (x: number) => it.x0 < x - SLIVER && it.x1 > x + SLIVER;
  if (crosses(ends[0]) && goesOn(c, 0)) [out.x0, on.l] = [0, true];
  else out.x0 = Math.max(it.x0, near);
  if (crosses(ends[1]) && goesOn(c, 1)) [out.x1, on.r] = [c.w, true];
  else out.x1 = Math.min(it.x1, far);
  return out.x1 - out.x0 < (on.l || on.r ? 0.01 : least) ? null : out;
}

function fit<K extends string>(c: WallCtx, facade: Facade<K>, row: Row<K>, u: number): Opening<K>[] {
  const { rules } = facade;
  const low = c.rise > 0 ? c.rise + 0.22 : 0;
  const ends = endsOf(facade, c, u);
  return row.openings.flatMap((o): Opening<K>[] => {
    const at = { ...o, ...moved(o, u), whole: moved(o, u), acts: o.acts.map((a) => ({ ...a })) };
    if (at.x1 < 0 || at.x0 > c.w) return [];
    const rule = rules.openings[o.kind];
    let kind = o.kind;
    let cut = clip(c, ends, at, rule.least ?? 0.45, o.reach);
    // No room to stand out, or a roof leaning on the wall where its foot would be.
    if (rule.reach && (!cut || !free(c, o.reach, cut.on))) {
      if (!rule.instead) return [];
      kind = rule.instead as K;
      const flat = rules.openings[kind];
      const wide = flat.width === 'bay' ? at.x1 - at.x0 : Math.min(at.x1 - at.x0, lerp(flat.width, o.r(40)));
      const m = (at.x0 + at.x1) / 2;
      Object.assign(at, { x0: m - wide / 2, x1: m + wide / 2, y0: lerp(flat.sill, o.r(41)), y1: lerp(flat.head, o.r(42)), reach: 0 });
      cut = clip(c, ends, at, flat.least ?? 0.45);
    }
    if (!cut) return [];
    if (cut.y0 < low) [cut.y0, cut.y1] = [low, Math.max(cut.y1, low + 0.5)];
    if (cut.y1 > c.h - 0.25) return [];
    // What needs the floor becomes a window above the roof next door.
    if (low && rules.openings[kind].sill[1] < 0.3) kind = (rules.openings[kind].instead as K | undefined) ?? kind;
    const acts = cut.acts.filter((a) => !a.reach || (free(c, a.reach, cut.on) && cut.x0 > clearSpan(c, a.reach, 0.05)[0] && cut.x1 < clearSpan(c, a.reach, 0.05)[1]));
    return [{ ...cut, kind, acts, whole: cut.on.l || cut.on.r ? at.whole : cut }];
  });
}

function pass<K extends string>(c: WallCtx, facade: Facade<K>, f: Feature<K>, u: number): Feature<K>[] {
  const at = { ...f, ...moved(f, u), whole: moved(f.whole, u), y0: Math.max(0, f.y0), y1: Math.min(c.h, f.y1) };
  if (at.x1 < 0 || at.x0 > c.w || at.y1 - at.y0 < 0.05) return [];
  const wide = at.x1 - at.x0;
  const cut = clip(c, endsOf(facade, c, u), at, Math.min(wide, 0.6) * 0.8, f.z);
  if (!cut) return [];
  // The other half must be there and as tall, or its end would stand open.
  for (const side of [0, 1] as const)
    if (side ? cut.on.r : cut.on.l) {
      const there = facade.features(c.level, c.beside[side]!.to).find((o) => o.whole.x0 === f.whole.x0 && o.what === f.what);
      if (there && Math.max(0, there.y0) === cut.y0 && Math.min(c.h, there.y1) === cut.y1) continue;
      if (side) [cut.x1, cut.on.r] = [c.w - PAD, false];
      else [cut.x0, cut.on.l] = [PAD, false];
    }
  if (f.z > 0 && !free(c, f.z, cut.on)) return [];
  if (!cut.on.l && !cut.on.r && cut.x1 - cut.x0 < Math.min(wide, 1) * 0.7) return [];
  if (c.rise > cut.y0 && f.z) return [];
  // Where the storey above or below stands in another plane, it ends at the floor line.
  if (f.z) Object.assign(cut.on, { u: cut.on.u && c.flush.up, d: cut.on.d && c.flush.down });
  return [cut];
}

/** What is left of an opening beside things that need the wall to themselves. */
function trim<K extends string>(rules: Rules<K>, o: Opening<K>, by: readonly Rect[]): Opening<K>[] {
  let { x0, x1 } = o;
  for (const f of by) {
    if (!overlaps({ ...o, x0, x1 }, f, 0.08)) continue;
    if (f.x0 - x0 > x1 - f.x1) x1 = f.x0 - 0.08;
    else x0 = f.x1 + 0.08;
  }
  if (x0 === o.x0 && x1 === o.x1) return [o];
  const least = Math.max(Math.min(rules.openings[o.kind].least ?? 0.45, o.x1 - o.x0), (o.x1 - o.x0) * 0.55);
  return x1 - x0 < least ? [] : [{ ...o, x0, x1, whole: { ...o.whole, x0, x1 } }];
}

/** Move what lies in front of a feature that stands out or lies back into its plane, and the rest out of its way. */
function shift<K extends string>(rules: Rules<K>, openings: readonly Opening<K>[], f: Feature<K>, spare: Opening<K> | null): Opening<K>[] {
  const least = (o: Opening<K>) => Math.min(rules.openings[o.kind].least ?? 0.45, o.x1 - o.x0);
  const [a, b] = [f.x0 + 0.1, f.x1 - 0.1];
  const inside = (o: Rect) => o.x0 >= a - 0.01 && o.x1 <= b + 0.01;
  let any = openings.some((o) => !o.z && overlaps(o, f) && inside(o));
  const into = (o: Opening<K>): Opening<K>[] => {
    const wide = Math.min(o.x1 - o.x0, b - a);
    const x = Math.max(a, Math.min(b - wide, o.x0));
    const rect = { x0: x, x1: x + wide, y0: Math.max(o.y0, f.y0 + 0.12), y1: Math.min(o.y1, f.y1 - 0.12) };
    if (wide < Math.min(0.4, least(o)) || rect.y1 - rect.y0 < 0.4) return [];
    any = true;
    return [{ ...o, ...rect, whole: rect, z: f.z, reach: 0, on: { l: false, r: false, u: false, d: false }, acts: o.acts.filter((v) => !v.reach) }];
  };
  const out = openings.flatMap((o): Opening<K>[] => {
    if (o.z || !overlaps(o, f, 0.08)) return [o];
    if (overlaps(o, f) && inside(o)) return into(o);
    const m = (o.x0 + o.x1) / 2;
    if (m > f.x0 && m < f.x1) return any ? [] : into(o);
    const cut = m < f.x0 ? { x0: o.x0, x1: Math.min(o.x1, f.x0 - 0.1) } : { x0: Math.max(o.x0, f.x1 + 0.1), x1: o.x1 };
    return cut.x1 - cut.x0 < least(o) ? [] : [{ ...o, ...cut, whole: { ...o.whole, ...cut } }];
  });
  return any || !spare ? out : [...out, ...into(spare)];
}

/** Wall left at either side of an opening in something that stands out. */
const CHEEK: Range = [0.14, 0.32];

/** The one opening of a feature that spans storeys. */
function tall<K extends string>(c: WallCtx, rules: Rules<K>, f: Feature<K>, row: Row<K>): Opening<K> {
  const kind = f.rule.opening!;
  const like = row.openings[0];
  const r = (salt: number) => f.r(20 + salt);
  const [a, b, up] = f.z ? [lerp(CHEEK, r(4)), lerp(CHEEK, r(5)), lerp(CHEEK, r(6)) * 2] : [0, 0, 0];
  const { on } = f;
  const whole = { x0: f.whole.x0 + a, x1: f.whole.x1 - b, y0: f.whole.y0 + up, y1: f.whole.y1 - up };
  const cut = { x0: on.l ? f.x0 : f.x0 + a, x1: on.r ? f.x1 : f.x1 - b, y0: on.d ? f.y0 : Math.max(f.y0 + up, 0.05), y1: on.u ? f.y1 : Math.min(f.y1 - up, c.h - 0.25) };
  return {
    ...cut, kind, built: kind, bay: -1, nth: 0, use: rules.openings[kind].use ?? 'common',
    tenant: like?.tenant ?? { id: 0, kind: 'trade', neglect: 0.5, lit: r(1), taste: r(2), r }, z: f.z, reveal: lerp(rules.openings[kind].reveal, r(3)), acts: [], reach: 0, on, whole, r,
  };
}

/** Somebody walks out here: the opening nearest to a stable place becomes a door. */
function doorway<K extends string>(c: WallCtx, rules: Rules<K>, openings: Opening<K>[], features: Feature<K>[], u: number): void {
  const rule = rules.openings[rules.door];
  const e = c.wall.edge;
  const wide = Math.min(c.w - 0.5, lerp(rule.width === 'bay' ? [0.9, 1.1] : rule.width, c.frnd(e, 6)));
  const want = c.w * (0.25 + 0.5 * c.frnd(e, 7));
  const m = (o: Rect) => (o.x0 + o.x1) / 2;
  const inside = openings.filter((o) => !o.on.l && !o.on.r && !o.on.d && o.z >= 0 && m(o) > wide / 2 + 0.2 && m(o) < c.w - wide / 2 - 0.2);
  const near = inside.sort((a, b) => Math.abs(m(a) - want) - Math.abs(m(b) - want))[0];
  const x = near ? m(near) : Math.max(wide / 2 + 0.2, Math.min(c.w - wide / 2 - 0.2, want));
  const y0 = 0.02;
  const rect = { x0: x - wide / 2, x1: x + wide / 2, y0, y1: Math.max(2.02, lerp(rule.head, c.frnd(e, 8))) };
  for (let i = openings.length - 1; i >= 0; i--) if (overlaps(openings[i]!, rect, 0.12)) openings.splice(i, 1);
  for (let i = features.length - 1; i >= 0; i--) if (overlaps(features[i]!, rect, 0.05)) features.splice(i, 1);
  const r = (salt: number) => c.frnd(e, 900 + salt);
  openings.push({
    ...rect, kind: rules.door, built: rules.door, bay: -1, nth: 0, use: 'common', z: 0, reveal: lerp(rule.reveal, r(0)), acts: [], reach: 0,
    tenant: near?.tenant ?? { id: 0, kind: 'family', neglect: r(1), lit: r(2), taste: r(3), r }, on: { l: false, r: false, u: false, d: false }, whole: rect, r: (salt) => c.frnd(e, 940 + salt + Math.round(u)),
  });
}

/** Find room for what needs a place beside its opening; what finds none was never put up. */
function hang<K extends string>(c: WallCtx, rules: Rules<K>, openings: Opening<K>[], features: readonly Feature<K>[]): void {
  const low = c.rise > 0 ? c.rise + 0.1 : 0.03;
  const sized = (a: Act) => rules.events.find((v) => v.what === a.what)?.size;
  /** An opening with what was put up over it. */
  const clad = (o: Opening<K>): Rect => (o.reach || o.acts.some((a) => a.reach && !sized(a)) ? { x0: o.x0 - 0.22, x1: o.x1 + 0.22, y0: o.y0 - 0.24, y1: o.y1 + 0.32 } : o);
  const taken: Rect[] = [...openings.map(clad), ...features.filter((f) => f.rule.clears || f.z)];
  const fits = (r: Rect): boolean => r.x0 > 0.1 && r.x1 < c.w - 0.1 && r.y0 >= low && r.y1 < c.h - 0.02 && !taken.some((t) => overlaps(r, t, 0.03));
  for (const o of openings) {
    const all = clad(o);
    o.acts = o.acts.filter((a) => {
      const e = rules.events.find((v) => v.what === a.what)!;
      if (!e.size) return true;
      const [w, h] = e.size;
      const place = (p: Place): Rect | null => {
        const mid = (o.x0 + o.x1) / 2 + (a.r(5) - 0.5) * Math.max(0.1, o.x1 - o.x0 - w * 0.6);
        const box = (x: number, y: number): Rect => ({ x0: x - w / 2, x1: x + w / 2, y0: y, y1: y + h });
        if (p === 'front') return o;
        if (p === 'in') return o.y1 - o.y0 > h + 0.4 && o.x1 - o.x0 > w ? { ...box(Math.max(o.x0 + w / 2, Math.min(o.x1 - w / 2, mid)), 0), y0: o.y1 - h, y1: o.y1 } : null;
        const y = p === 'below' ? all.y0 - h - 0.08 - 0.12 * a.r(6) : p === 'above' ? all.y1 + 0.06 + 0.1 * a.r(6) : o.y0 + (o.y1 - o.y0 - h) * a.r(6);
        const at = p !== 'side' ? [mid, o.x0 + w / 2, o.x1 - w / 2] : a.r(7) < 0.5 ? [all.x0 - w / 2 - 0.08, all.x1 + w / 2 + 0.08] : [all.x1 + w / 2 + 0.08, all.x0 - w / 2 - 0.08];
        return at.map((x) => box(x, Math.max(low, y))).find(fits) ?? null;
      };
      const wish = e.places ?? ['below', 'side', 'above'];
      const first = Math.floor(a.r(8) ** 2 * wish.length);
      for (let i = 0; i < wish.length && !a.at; i++) a.at = place(wish[(first + i) % wish.length]!);
      if (a.at && a.at !== o) taken.push(a.at);
      return !!a.at;
    });
  }
}

/** All of it is drawn here, no half of it by the next wall or storey. */
const whole = ({ on }: Opening<string>): boolean => !on.l && !on.r && !on.u && !on.d;

/** Of a front to the water the lower storeys have a light, and two in three of the upper ones: if nobody is up behind a clear window, the largest gets somebody who is. */
function inhabit<K extends string>(c: WallCtx, rules: Rules<K>, openings: readonly Opening<K>[]): void {
  if (c.level > LOW && (c.level + c.cell) % 3 === 0) return;
  const blind = (a: Act) => rules.events.some((e) => e.blind && e.what === a.what);
  const clear = (o: Opening<K>) => !o.acts.some(blind);
  if (openings.some((o) => clear(o) && litness(o) > LATE)) return;
  const size = (o: Opening<K>) => (o.x1 - o.x0) * (o.y1 - o.y0) * (clear(o) ? 4 : 1);
  const own = openings.filter(whole).sort((a, b) => size(b) - size(a))[0];
  if (!own) return;
  own.acts = own.acts.filter((a) => !blind(a));
  const { id, kind } = own.tenant;
  const late: Tenant = { ...own.tenant, kind: kind === 'gone' ? 'single' : kind, lit: UP };
  for (const o of openings) if (o.tenant.id === id && whole(o)) o.tenant = late;
}

/** The same for a works, on every other storey: a shift is on behind a window that is dark above and below. */
function work<K extends string>(c: WallCtx, facade: Facade<K>, night: string, openings: readonly Opening<K>[]): void {
  if ((c.level + c.cell) % 2) return;
  const lit = (o: Opening<K>) => o.acts.some((a) => a.what === night);
  if (openings.some(lit)) return;
  const beyond = [c.level - 1, c.level + 1].filter((l) => l >= c.building.from && l <= c.building.to).flatMap((l) => facade.row(l, c.building.to).openings.filter(lit));
  const own = openings.filter((o) => whole(o) && o.bay >= 0 && !beyond.some((b) => b.bay === o.bay)).sort((a, b) => (b.x1 - b.x0) * (b.y1 - b.y0) - (a.x1 - a.x0) * (a.y1 - a.y0))[0];
  if (own) own.acts = [{ what: night, at: null, reach: 0, r: (salt) => own.r(500 + salt) }, ...own.acts.filter((a) => facade.event(a)?.as !== 'alter')];
}

/** What has run down this wall from here and from the storeys above, and the soot that rose from here and from below. */
function marks<K extends string>(s: Slice<K>, facade: Facade<K>): Mark[] {
  const { c, rules } = s;
  const out: Mark[] = [];
  const above: WallCtx = { ...c, door: false, rise: 0 };
  for (let up = c.level > c.building.from ? -1 : 0; up <= Math.min(DRIPS, c.building.to - c.level); up++) {
    let list = s.openings;
    if (up) {
      const row = facade.row(c.level + up, c.building.to);
      if (!row.openings.some((o) => o.x1 > s.u && o.x0 < s.u + c.w && o.acts.some((a) => (facade.event(a)?.leaves?.length[1] ?? 0) > (Math.abs(up) - 1) * c.h + 1))) continue;
      list = fit(above, facade, row, s.u);
      hang(above, rules, list, []);
    }
    for (const o of list)
      for (const a of o.acts) {
        const leaves = facade.event(a)?.leaves;
        const rises = leaves?.mark === 'grime';
        if (!leaves || (rises ? up > 0 : up < 0)) continue;
        const from = a.at ?? o;
        const wide = lerp(leaves.width, a.r(10));
        const m = (from.x0 + from.x1) / 2 + (a.r(11) - 0.5) * (from.x1 - from.x0) * 0.6;
        const long = lerp(leaves.length, a.r(12) * (0.5 + 0.5 * o.tenant.neglect));
        const y0 = up * c.h + (rises ? from.y1 - 0.05 : from.y0 + 0.05 - long);
        const whole = { x0: m - wide / 2, x1: m + wide / 2, y0, y1: y0 + long };
        const at = { x0: Math.max(0.02, whole.x0), x1: Math.min(c.w - 0.02, whole.x1), y0: Math.max(0, whole.y0), y1: Math.min(c.h, whole.y1) };
        // Water stops at the next lintel, soot at the next sill.
        for (const v of s.openings) {
          if (v.x0 >= at.x1 || v.x1 <= at.x0 || v.y0 >= at.y1 || v.y1 <= at.y0 || v === o) continue;
          if (rises) at.y1 = Math.min(at.y1, v.y0);
          else at.y0 = Math.max(at.y0, v.y1);
        }
        if (at.y1 - at.y0 > 0.15 && at.x1 - at.x0 > 0.1) out.push({ kind: leaves.mark, at, whole, z: o.z, seed: a.r(13) });
      }
  }
  return out;
}

/** The slice in outline, for telling two storeys apart. */
export const outline = <K extends string>(s: Slice<K>): Piece[] => [
  ...s.openings.map((o) => ({ what: [o.kind, ...o.acts.filter((a) => !a.at).map((a) => a.what)].join(' '), x0: o.x0, x1: o.x1, y0: o.y0, y1: o.y1 })),
  ...s.openings.flatMap((o) => o.acts.flatMap((a): Piece[] => (a.at ? [{ what: a.what, ...a.at }] : []))),
  // One thing over several storeys is not a repetition: each shows another part of it.
  ...s.features.map((f) => ({ what: f.what, x0: f.x0, x1: f.x1, y0: f.whole.y0, y1: f.whole.y1 })),
];

export type { Act };
