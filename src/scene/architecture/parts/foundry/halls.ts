import { Mat, type MeshWriter } from '../../../../engine';
import type { WallCtx } from '../../context';
import type { Piece } from '../common/variety';
import { type Panel, panelAt, sweep } from '../spire/outline';
import { bar, cheek, pierced } from '../spire/solids';
import { fit, FITTING } from './fittings';
import { dark, type Look, lookOf, sheet, steel, zinc } from './look';
import { kinds, opening, type Opening } from './openings';
import { brace, flashing, girder, gusset, halfColumn } from './steelwork';
import { clear } from './services';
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
}

/** Something on a wall, counted from the left; −1 for what is no opening, FITTING and up for small things on it. */
export interface Part extends Piece {
  i: number;
}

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
  const breaks = (o: number) => town.get(o, level) !== town.get(cell, level) || shopOf(town, o, level).b.id !== shop.b.id || openStorey(town, o, level) !== openStorey(town, cell, level);
  return { c, p, shop, s: storeyOf(town, cell, level), k: lookOf(shop, level), h: c.h, col: (s) => c.frnd(e, s), own: (s) => c.frnd(e, s + 1000 * level), left: breaks(p.left.cell), right: breaks(p.right.cell), street: level === 1 && c.grounded };
}

const isBrick = ({ s, shop }: Bay): boolean => s.clad === 'brick' || (shop.works === 'brick' && s.clad === 'own');
const inFrame = ({ s, shop }: Bay): boolean => !isBrick({ s, shop } as Bay) && (shop.works !== 'box' || s.clad !== 'own');

/** Closed wall of sheets or bricks. */
export const hall: Make = {
  plan(f) {
    if (f.street) return planGate(f);
    const { c, p, s, h, shop } = f;
    const [x0, x1] = clear(f);
    const wide = x1 - x0;
    if (c.door) {
      const m = x0 + wide * (0.3 + 0.4 * f.col(41));
      return [{ what: 'door', i: 0, x0: m - 0.46, x1: m + 0.46, y0: 0, y1: 2.08 }];
    }
    const low = Math.max(0.75 + 0.5 * s.v[0]!, c.rise + 0.3);
    const top = h - 0.45 - 0.25 * s.v[1]!;
    if (wide < 0.7 || top - low < 0.55) return [];
    const side = shop.b.aspects[c.wall.edge] === 'front' ? 0 : 0.3;
    const make = isBrick(f) ? 'tall' : s.v[2]! + side < (shop.works === 'box' ? 0.24 : 0.36) ? 'pair' : s.v[2]! + side < 0.6 ? 'ribbon' : s.v[2]! + side < 0.82 ? 'long' : 'none';
    const row = (n: number, share: number, y0: number, y1: number): Part[] => {
      const slot = wide / n;
      return kinds(f, n).map((what, i) => {
        const half = (slot * share * (0.88 + 0.24 * f.col(210 + i + 10 * s.zone))) / 2;
        const m = x0 + slot * (i + 0.5);
        return { what, i, x0: m - half, x1: m + half, y0, y1 };
      }).filter((o) => o.what !== 'none');
    };
    if (make === 'tall') {
      // Windows of one storey, or of two under one lintel.
      const [n, two] = [Math.max(1, Math.round(wide / (1.5 + 1.2 * s.v[3]!))), s.v[4]! < 0.45 && s.of > 1];
      const upper = two && s.at % 2 === 1;
      const lower = two && !upper && s.at < s.of - 1;
      return row(n, 0.56 + 0.2 * s.v[5]!, upper ? 0 : low, lower ? h : top);
    }
    if (make === 'ribbon') return row(Math.max(1, Math.round(wide / 2.4)), 0.97, Math.max(low, top - 0.5 - 0.6 * s.v[3]!), top);
    if (make === 'pair') return row(p.w > 4.4 && s.v[3]! < 0.6 ? 2 : 1, 0.4 + 0.45 * s.v[4]!, low, top);
    if (make === 'long') {
      // One opening that moves along the wall from floor to floor.
      const what = kinds(f, 1)[0]!;
      const own = Math.min(wide, 0.9 + 1.7 * f.own(212));
      const a = x0 + (wide - own) * f.own(213);
      return what === 'none' ? [] : [{ what, i: 0, x0: a, x1: a + own, y0: low, y1: top - 0.4 * f.own(214) }];
    }
    return [];
  },
  draw(w, f, parts) {
    const holes = parts.filter((o) => o.i < FITTING);
    if (f.street) for (const o of holes) gate(w, f, o);
    else for (const o of holes) opening(w, f, o, isBrick(f) ? -0.24 : -0.12, isBrick(f));
    cladding(w, f, holes);
    if (isBrick(f)) pilasters(w, f);
    else if (inFrame(f)) frame(w, f);
    else {
      flashing(w, f.p, f.h - 0.12, f.h, 0.012, { left: f.left, right: f.right });
      if (f.p.right.kind === 'convex') corner(w, f.p, f.h);
    }
    for (const o of parts) if (o.i === FITTING) fit(w, f, o, 0.013);
    weather(w, f);
  },
};

/** The wall round its openings, sheets lapped at mid-height, on a brick plinth at street level. */
function cladding(w: MeshWriter, f: Bay, holes: readonly Opening[]): void {
  const { p, k, h, own, s } = f;
  const brick = isBrick(f);
  const base = f.street && !brick ? 0.7 + 0.7 * f.shop.b.rnd(310) : 0;
  const deep = brick ? 0.3 : 0.16;
  const sorted = [...holes].sort((a, b) => a.x0 - b.x0);
  const wall = (a: number, b: number) => {
    let x = 0;
    sorted.forEach((o, i) => {
      const next = i < sorted.length - 1 ? (o.x1 + sorted[i + 1]!.x0) / 2 : p.w;
      if (o.y0 < b && o.y1 > a) pierced(w, x, a, next, b, [o.x0, Math.max(a, o.y0), o.x1, Math.min(b, o.y1)], 0, deep);
      else w.rect(x, a, next, b, 0);
      x = next;
    });
    if (!sorted.length) w.rect(0, a, p.w, b, 0);
  };
  if (base) {
    w.surface(Mat.brick, k.brick, { wear: 0.8 });
    wall(0, base);
    w.surface(Mat.concrete, 0x6a6864, { wear: 0.8 });
    const hole = sorted.find((o) => o.y0 < base);
    for (const [a, b] of hole ? [[0, hole.x0], [hole.x1, p.w]] : [[0, p.w]]) if (b! - a! > 0.05) bar(w, a!, b!, base - 0.02, base + 0.06, 0, 0.05, 0.01);
  }
  if (brick) w.surface(Mat.brick, k.brick, { wear: 0.8 });
  else if (s.clad === 'patch' || s.clad === 'open') w.surface(k.patch, k.patchColor, { wear: 0.9 });
  else if (s.clad === 'sheet') w.surface(Mat.corrugated, k.color, { wear: 0.85 });
  else sheet(w, k);
  wall(base, h);
  if (brick) return;
  // Overlap of the sheets, and sheets that were replaced.
  const lap = 1.45 + 0.4 * f.shop.b.rnd(311);
  if (!holes.some((o) => o.y0 < lap)) flashing(w, p, lap, lap + 0.06, 0.002, { left: f.left, right: f.right });
  const n = Math.floor(own(150) * (f.shop.care > 0.5 ? 1.8 : 3.2));
  for (let i = 0; i < n; i++) {
    const wide = 0.76 + (own(151 + i) < 0.4 ? 0.76 : 0);
    const a = 0.25 + (p.w - wide - 0.5) * own(155 + i);
    const [b0, b1] = own(158 + i) < 0.5 ? [Math.max(base + 0.06, 0.02), lap - 0.02] : [lap + 0.08, h - 0.14];
    if (a < 0.1 || holes.some((o) => a < o.x1 + 0.1 && a + wide > o.x0 - 0.1 && b0 < o.y1 && b1 > o.y0)) continue;
    w.surface(own(162 + i) < 0.5 ? k.patch : Mat.corrugated, own(162 + i) < 0.5 ? k.patchColor : 0x8a8c8a, { wear: 0.9, seed: own(160 + i) }).rect(a, b0, a + wide, b1, 0.012);
    cheek(w, a, b0, b1, 0, 0.012, -1);
    cheek(w, a + wide, b0, b1, 0, 0.012, 1);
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
