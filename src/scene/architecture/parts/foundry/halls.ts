import { Mat, type MeshWriter } from '../../../../engine';
import type { WallCtx } from '../../context';
import { jambs, pierced, type Slice, stain } from '../../plan';
import { type Panel, panelAt, sweep } from '../spire/outline';
import { type Planned, planned, rect, shown } from '../spire/planned';
import { bar, cheek } from '../spire/solids';
import { fit, FITTING } from './fittings';
import { dark, type Look, lookOf, sheet, steel, zinc } from './look';
import { opening } from './openings';
import { DRESSED, fillOf, homeFill, type Kind, LATER, RULES } from './rules';
import { brace, flashing, girder, gusset, halfColumn, strut } from './steelwork';
import { openStorey, type Shop, shopOf, type Storey, storeyOf } from './works';
import { gate, planGate } from './yard';

/** One wall of a works, one storey high. */
export interface Bay {
  c: WallCtx;
  p: Panel;
  shop: Shop;
  s: Storey;
  k: Look;
  h: number;
  /** Stable per facade, so that floors agree. */
  col: (salt: number) => number;
  /** Per storey. */
  own: (salt: number) => number;
  left: boolean;
  right: boolean;
  street: boolean;
  /** The longest free wall of its room. */
  longest: boolean;
  /** The building's façade plan where it passes this wall. */
  drafted: Slice<Kind>;
}

/** −1 for what is no opening, FITTING and up for small things on a wall. */
export type Part = Planned<Kind>;

/** One make of storey: what a wall has, and the wall built round exactly that. */
export interface Make {
  plan(f: Bay): Part[];
  draw(w: MeshWriter, f: Bay, parts: readonly Part[]): void;
}

export function bay(c: WallCtx): Bay {
  const e = c.wall.edge;
  const { town, cell, level } = c;
  const shop = shopOf(town, cell, level);
  const p = panelAt(town, cell, level, e);
  const breaks = (o: number) => town.get(o, level) !== town.get(cell, level) || shopOf(town, o, level).b.id !== shop.b.id || shopOf(town, o, level).works !== shop.works || openStorey(town, o, level) !== openStorey(town, cell, level);
  const street = level === 1 && c.grounded;
  const free = [0, 1, 2, 3].map((k) => (town.has(town.neighbor(cell, k), level) ? 0 : Math.hypot(c.foot[((k + 1) % 4) * 2]! - c.foot[k * 2]!, c.foot[((k + 1) % 4) * 2 + 1]! - c.foot[k * 2 + 1]!)));
  const flows = (l: number) => !street && l >= shop.b.from && l <= shop.b.to && !(l === 1 && c.grounded) && !openStorey(town, cell, l) && !town.has(town.neighbor(cell, e), l);
  return {
    c, p, shop, s: storeyOf(town, cell, level), k: lookOf(shop, level), h: c.h, col: (s) => c.frnd(e, s), own: (s) => c.frnd(e, s + 1000 * level), left: breaks(p.left.cell), right: breaks(p.right.cell), street, longest: free.indexOf(Math.max(...free)) === e,
    drafted: planned(c, p, RULES[shop.works], flows(level + 1), flows(level - 1)),
  };
}

const isBrick = ({ s, shop }: Bay): boolean => s.clad === 'brick' || (shop.works === 'brick' && s.clad === 'own');
const inFrame = ({ s, shop }: Bay): boolean => !isBrick({ s, shop } as Bay) && (shop.works !== 'box' || s.clad !== 'own');

/** Size of an opening after what was done to it: leaves for goods reach down to the floor, makeshift covers close what is left of a window. */
function resized(q: Part): Part {
  const { what, x0, x1, y0, y1 } = q;
  const { on, r } = q.o!;
  if (what === 'door') return { ...q, y0: 0 };
  if (on.l || on.r || on.u || on.d) return q;
  if (what === 'hatch') return { ...q, y0: Math.min(y0, 0.32) };
  if (what === 'tarp') return { ...q, y0: y0 + (y1 - y0) * (0.2 + 0.25 * r(130)) };
  if (what !== 'mesh' || x1 - x0 < 0.9) return q;
  const x = x0 + (x1 - x0) * (0.4 + 0.2 * r(130));
  return r(131) < 0.5 ? { ...q, x0: x } : { ...q, x1: x };
}

/** What the plan puts on a closed wall: parts that stand out or lie back, openings, and what was hung beside them. */
export function drafts({ drafted, p, shop }: Bay): Part[] {
  const parts = drafted.features.filter((q) => q.z).map((part): Part => ({ what: part.what, i: -1, part, ...rect(part) }));
  const holes: Part[] = shop.low ? shown(drafted, 0.1, p.w - 0.1, 0.45, homeFill, DRESSED) : shown(drafted, 0.1, p.w - 0.1, 0.45, fillOf, LATER);
  const hung = holes.flatMap(({ o }) => o!.acts.flatMap((a): Part[] => {
    if (!a.at) return [];
    const { x0, x1, y0, y1 } = a.at;
    return [{ what: a.what, i: FITTING, ...(a.what === 'stage' ? { x0: x0 - 0.15, x1: x1 + 0.15, y0: y0 - 0.1, y1: y0 + 1 } : { x0, x1, y0, y1 }) }];
  }));
  return [...parts, ...holes.map(resized), ...hung];
}

/** Closed wall of sheets or bricks. */
export const hall: Make = {
  plan: (f) => (f.street ? planGate(f) : drafts(f)),
  draw(w, f, parts) {
    const holes = parts.filter((o) => o.i >= 0 && o.i < FITTING);
    const brick = isBrick(f);
    const deep = brick ? 0.24 : 0.12;
    const flush = holes.filter((q) => !q.o?.z);
    const moved = parts.filter((q) => q.part);
    if (f.street) for (const o of holes) gate(w, f, o);
    else for (const o of flush) opening(w, f, o, -deep, brick);
    cladding(w, f, [...flush, ...moved], deep);
    for (const q of moved) shifted(w, f, q, holes.filter(({ o }) => o?.z === q.part!.z), () => (brick ? w.surface(Mat.brick, f.k.brick, { wear: 0.8 }) : sheet(w, f.k)), brick);
    if (brick) pilasters(w, f);
    else if (inFrame(f)) frame(w, f);
    else {
      flashing(w, f.p, f.h - 0.12, f.h, 0.012, { left: f.left, right: f.right });
      if (f.p.right.kind === 'convex') corner(w, f.p, f.h);
    }
    for (const o of parts) if (o.i === FITTING) fit(w, f, o, 0.013);
    weather(w, f);
  },
};

/** Part of a wall that stands out on struts under a sheet-metal lid, or lies back. */
export function shifted(w: MeshWriter, f: Bay, q: Part, holes: readonly Part[], skin: () => MeshWriter, brick: boolean): void {
  const { x0, y0, x1, y1 } = q;
  const { z, on } = q.part!;
  const deep = brick ? 0.24 : 0.12;
  skin();
  w.push().translate(0, 0, z);
  pierced(w, q, holes);
  for (const o of holes) jambs(w, o, 0, -deep, o.o!.on);
  for (const o of holes) opening(w, f, o, -deep, brick);
  w.pop();
  skin();
  if (z < 0) {
    jambs(w, q, 0, z, on);
    steel(w, f.k);
    if (!on.u) w.box(x0 - 0.1, y1, 0, x1 + 0.1, y1 + 0.2, 0.05, 'k');
    if (!on.d) w.box(x0 - 0.05, y0 - 0.12, 0, x1 + 0.05, y0, 0.05, 'k');
    return;
  }
  if (!on.l) cheek(w, x0, y0, y1, 0, z, -1);
  if (!on.r) cheek(w, x1, y0, y1, 0, z, 1);
  steel(w, f.k);
  for (const [x, shut] of [[x0, on.l], [x1, on.r]] as const) if (!shut) w.box(x - 0.04, y0, z - 0.07, x + 0.04, y1, z + 0.025, 'tbk');
  if (!on.d) {
    w.box(x0 - 0.04, y0 - 0.14, 0, x1 + 0.04, y0, z + 0.03, 'k');
    for (const x of [x0 + 0.1, x1 - 0.1]) strut(w, [x, y0 - 0.14 - z * 1.1, 0], [x, y0 - 0.2, z - 0.05], 0.045);
  }
  if (on.u) return;
  zinc(w, 0.9);
  const [a, b, lip] = [x0 - 0.1, x1 + 0.1, z + 0.12];
  w.quad([a, y1, lip], [b, y1, lip], [b, y1 + 0.3, 0], [a, y1 + 0.3, 0]).rect(a, y1 - 0.05, b, y1, lip);
  w.quad([b, y1 - 0.05, lip], [a, y1 - 0.05, lip], [a, y1 - 0.05, 0], [b, y1 - 0.05, 0]);
  w.quad([a, y1 - 0.05, 0], [a, y1 - 0.05, lip], [a, y1, lip], [a, y1 + 0.3, 0]).quad([b, y1 - 0.05, lip], [b, y1 - 0.05, 0], [b, y1 + 0.3, 0], [b, y1, lip]);
}

/** The wall round its openings, sheets lapped at mid-height, on a brick plinth at street level. */
function cladding(w: MeshWriter, f: Bay, holes: readonly Part[], deep: number): void {
  const { p, k, h, s, drafted } = f;
  const brick = isBrick(f);
  const low = f.shop.b.rnd(310);
  const base = !f.street || brick ? 0 : low < 0.4 ? 0.7 + 1.75 * low : h - 0.4;
  const wall = (y0: number, y1: number) => {
    pierced(w, { x0: 0, x1: p.w, y0, y1 }, holes);
    for (const q of holes) if (!q.part && q.y0 < y1 && q.y1 > y0) jambs(w, { ...rect(q), y0: Math.max(y0, q.y0), y1: Math.min(y1, q.y1) }, 0, -deep - 0.04, { l: false, r: false, ...q.o?.on, u: !!q.o?.on.u || q.y1 > y1, d: !!q.o?.on.d || q.y0 < y0 });
  };
  if (base) {
    w.surface(Mat.brick, k.brick, { wear: 0.8 });
    wall(0, base);
    w.surface(Mat.concrete, 0x6a6864, { wear: 0.8 });
    const hole = holes.find((o) => o.y0 < base && o.y1 > base);
    for (const [a, b] of hole ? [[0, hole.x0], [hole.x1, p.w]] : [[0, p.w]]) if (b! - a! > 0.05) bar(w, a!, b!, base - 0.02, base + 0.06, 0, 0.05, 0.01);
  }
  if (brick) w.surface(Mat.brick, k.brick, { wear: 0.8 });
  else if (s.clad === 'patch') w.surface(k.patch, k.patchColor, { wear: 0.9 });
  else if (s.clad === 'sheet') w.surface(Mat.corrugated, k.color, { wear: 0.85 });
  else sheet(w, k);
  wall(base, h);
  if (f.street) return;
  for (const m of drafted.marks) stain(w, { ...m, z: m.z + 0.012 });
  if (brick) return;
  // Overlap of the sheets, and what a year's repair replaced, whatever floor it was on.
  const lap = 1.45 + 0.4 * f.shop.b.rnd(311);
  if (!holes.some((o) => o.y0 < lap)) flashing(w, p, lap, lap + 0.06, 0.002, { left: f.left, right: f.right });
  for (const q of drafted.features) {
    if (q.what !== 'sheets') continue;
    const t = q.r(110);
    w.surface(t < 0.45 ? k.patch : t < 0.8 ? Mat.corrugated : Mat.boxProfile, t < 0.45 ? k.patchColor : t < 0.8 ? 0x8a8c8a : k.color, { wear: 0.5 + 0.5 * q.r(111), seed: q.r(112) });
    pierced(w, q, holes.map((o) => ({ x0: o.x0 - 0.06, x1: o.x1 + 0.06, y0: o.y0 - 0.06, y1: o.y1 + 0.08 })), 0.016);
    if (!q.on.l) cheek(w, q.x0, q.y0, q.y1, 0, 0.016, -1);
    if (!q.on.r) cheek(w, q.x1, q.y0, q.y1, 0, 0.016, 1);
  }
}

/** Cover strip on the corner of a sheeted building. */
function corner(w: MeshWriter, p: Panel, h: number): void {
  zinc(w);
  const x = p.w - 0.16;
  sweep(w, p, [[0, 0.022], [h, 0.022]], { from: x });
  cheek(w, x, 0, h, 0, 0.022, -1);
}

/** Steel skeleton: columns, floor beam, bracing on some facades. */
function frame(w: MeshWriter, f: Bay): void {
  const { c, p, k, h, own } = f;
  steel(w, k);
  halfColumn(w, p, false, f.street ? 0.3 : 0, h, 0.2);
  halfColumn(w, p, true, f.street ? 0.3 : 0, h, 0.2);
  girder(w, p, h - 0.32, h, 0.16, { left: f.left, right: f.right });
  if (f.street) {
    w.surface(Mat.concrete, 0x74726c, { wear: 0.8 });
    for (const right of [false, true]) {
      if ((right ? p.right : p.left).kind === 'concave') continue;
      const [a, b] = right ? [p.w - 0.26, undefined] : [undefined, 0.26];
      sweep(w, p, [[0, 0.32], [0.26, 0.32], [0.32, 0.26], [0.32, 0]], { ...(a !== undefined && { from: a, left: true }), ...(b !== undefined && { to: b, right: true }) });
    }
  }
  if (c.above + c.under >= 2 && f.s.v[5]! < 0.4 && !f.street && !c.door && p.w > 3 && c.rise === 0) {
    steel(w, k);
    const m = p.w / 2;
    const up = c.level % 2 === 0;
    const [lo, hi] = [0.06, h - 0.36];
    brace(w, [0.14, up ? lo : hi], [m, up ? hi : lo], 0.15);
    brace(w, [m, up ? hi : lo], [p.w - 0.14, up ? lo : hi], 0.15);
    w.stream('detail');
    steel(w, k);
    gusset(w, m, up ? hi - 0.04 : lo + 0.1, 0.15);
    w.stream('core');
  }
  if (c.level <= 3 && own(37) < 0.8) {
    w.stream('detail');
    steel(w, k);
    if (p.left.kind !== 'concave') gusset(w, 0.1, h - 0.16, 0.2, 0.13);
    if (p.right.kind !== 'concave') gusset(w, p.w - 0.1, h - 0.16, 0.2, 0.13);
    w.stream('core');
  }
}

/** Brick piers, a string course and tie plates. */
function pilasters(w: MeshWriter, f: Bay): void {
  const { p, k, h, c } = f;
  const o = { left: f.left, right: f.right };
  w.surface(Mat.brick, k.brick, { wear: 0.8 });
  for (const right of [false, true]) {
    if ((right ? p.right : p.left).kind === 'concave') continue;
    const x = right ? p.w - 0.32 : 0.32;
    sweep(w, p, [[0, 0.11], [h, 0.11]], right ? { from: x } : { to: x });
    cheek(w, x, 0, h, 0, 0.11, right ? -1 : 1);
  }
  sweep(w, p, [[h - 0.42, 0], [h - 0.42, 0.06], [h - 0.34, 0.06], [h - 0.34, 0.13], [h - 0.2, 0.13], [h - 0.12, 0.05], [h - 0.12, 0]], o);
  if (c.level % 2 === 0) return;
  w.stream('detail');
  dark(w);
  for (const x of [0.16, p.w - 0.16]) w.push().translate(x, h - 0.75, 0.11).rotate('x', Math.PI / 2).cylinder(0, 0, 0, 0.03, 0.13, 0.1, 10, 'top').pop();
  w.stream('core');
}

/** Rust from fixings, dirt under edges. */
function weather(w: MeshWriter, f: Bay): void {
  const { p, h, own } = f;
  if (p.w < 2) return;
  if (own(46) < 0.55) {
    const x = 0.3 + (p.w - 1.8) * own(47);
    w.decal('leak', x, h * 0.2, x + 0.6 + own(48), h - 0.35, 0.013, { seed: own(49) });
  }
  if (!isBrick(f) && own(50) < 0.6) w.decal('rust', 0.3 + (p.w - 1) * own(51), 0.1, 0.55 + (p.w - 1) * own(51), 1.62, 0.013, { seed: own(52) });
}
