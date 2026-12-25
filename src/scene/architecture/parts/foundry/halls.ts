import { Mat, type MeshWriter } from '../../../../engine';
import type { WallCtx } from '../../context';
import type { Panel } from '../spire/outline';
import { sweep } from '../spire/outline';
import { bar, cheek, louvres, pierced, shelf } from '../spire/solids';
import { dark, isFoundry, type Look, lookAt, MERCURY, pipeLevel, sheet, SODIUM, steel, walkLevel, zinc } from './look';
import { openStorey } from './plant';
import { duct, pipeRack, risers } from './services';
import { brace, bulkhead, cathead, flashing, flood, girder, gusset, halfColumn, ladder, rainPipe, walkway } from './steelwork';
import { ground } from './yard';

export type Opening = readonly [x0: number, y0: number, x1: number, y1: number];

/** One wall of a works, one storey high. */
export interface Bay {
  c: WallCtx;
  p: Panel;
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

export function bay(c: WallCtx, p: Panel): Bay {
  const e = c.wall.edge;
  const k = lookAt(c.town, c.cell, c.level);
  const breaks = (cell: number) => c.town.get(cell, c.level) !== c.town.get(c.cell, c.level) || openStorey(c.town, cell, c.level);
  return { c, p, k, h: c.h, col: (s) => c.frnd(e, s), own: (s) => c.frnd(e, s + 1000 * c.level), left: breaks(p.left.cell), right: breaks(p.right.cell), street: c.level === 1 && c.grounded };
}

/** Closed wall of a hall. */
export function hall(w: MeshWriter, f: Bay): void {
  const { c, p, k, h, col } = f;
  const structure = k.works === 'mill' || k.works === 'plant';
  const big = climber(f);
  let hole: Opening | null = null;
  if (f.street) hole = ground(w, f);
  else if (c.door) hole = roofDoor(w, f);
  else hole = openings(w, f);
  cladding(w, f, hole);
  if (k.works === 'brick') pilasters(w, f);
  else if (structure) frame(w, f);
  else {
    const o = { left: f.left, right: f.right };
    flashing(w, p, h - 0.12, h, 0.012, o);
    if (p.right.kind === 'convex') corner(w, p, h);
  }
  const near = col(140) < 0.5;
  if (big === 'duct') duct(w, c, k, near ? 0.85 : p.w - 0.85);
  if (big === 'risers') risers(w, c, k, near ? 0.35 : p.w - 1.3, 2 + Math.floor(col(141) * 3));
  if (c.rise === 0 && !c.door && !big) pipeRack(w, c, p, k, 2.3);
  if (!f.street && walkLevel(c.level) && !c.wall.walkOut && c.opposite > 4 && p.w > 2) {
    const on = (cell: number, half: number) => !isFoundry(c.town, cell, c.level) || Math.abs(half) > 1;
    walkway(w, p, k, -0.02, 0.0, 0.95, { left: on(p.left.cell, p.left.half), right: on(p.right.cell, p.right.half) });
  }
  if (c.above + c.under >= 2 && col(35) < 0.2 && c.opposite > 4 && !c.wall.walkOut && !big && p.w > 3) ladder(w, 0.62, 0, c.above === 0 ? h + 1.1 : h, 0.24 + (structure ? 0.12 : 0), c.under > 0);
  if (!f.street) lamps(w, f);
  if (!big && p.w > 3 && col(91) < 0.42 && p.right.kind !== 'concave') rainPipe(w, p.w - 0.3, structure ? 0.27 : 0.18, h, f.street);
  if (c.level === 4 && col(92) < 0.3 && c.opposite > 7 && c.rise === 0 && !c.door && !big && !pipeLevel(4) && p.w > 3) cathead(w, k, p.w / 2, h - 0.62, 1.9, 2 + 4 * col(93));
  weather(w, f);
}

/** A big duct or a bundle of pipes that climbs this facade from the ground to the roof. */
export function climber(f: Bay): 'duct' | 'risers' | null {
  const { c, p } = f;
  if (!c.grounded || c.above + c.under < 2 || p.w < 3.4 || c.opposite < 6 || c.rise > 0) return null;
  const r = f.col(17);
  return r < 0.13 ? 'duct' : r < 0.36 ? 'risers' : null;
}

/** Stretch of the wall that no duct or riser climbs. */
export function clear(f: Bay): readonly [x0: number, x1: number] {
  const big = climber(f);
  const near = f.col(140) < 0.5;
  return [big && near ? 1.45 : 0.32, big && !near ? f.p.w - 1.45 : f.p.w - 0.32];
}

function cladding(w: MeshWriter, f: Bay, hole: Opening | null): void {
  const { p, k, h, col, own } = f;
  const x1 = p.w;
  const base = f.street && k.works !== 'brick' ? 1.1 : 0;
  const deep = k.works === 'brick' ? 0.3 : 0.16;
  const wall = (a: number, b: number) => {
    // The part of the opening within this band.
    if (hole && hole[1] < b && hole[3] > a) pierced(w, 0, a, x1, b, [hole[0], Math.max(a, hole[1]), hole[2], Math.min(b, hole[3])], 0, deep);
    else w.rect(0, a, x1, b, 0);
  };
  if (base) {
    w.surface(Mat.brick, k.brick, { wear: 0.8 });
    wall(0, base);
    w.surface(Mat.concrete, 0x6a6864, { wear: 0.8 });
    const parts = hole && hole[1] < base ? [[0, hole[0]], [hole[2], x1]] : [[0, x1]];
    for (const [a, b] of parts) if (b! - a! > 0.05) bar(w, a!, b!, base - 0.02, base + 0.06, 0, 0.05, 0.01);
  }
  if (k.works === 'brick') w.surface(Mat.brick, k.brick, { wear: 0.8 });
  else sheet(w, k);
  wall(base, h);
  if (k.works === 'brick') return;
  // Overlap of the sheets, and sheets that were replaced.
  if (!hole || hole[1] > 1.7) flashing(w, p, 1.62, 1.68, 0.002, { left: f.left, right: f.right });
  const n = Math.floor(own(150) * 2.6);
  for (let i = 0; i < n; i++) {
    const wide = 0.76 + (own(151 + i) < 0.4 ? 0.76 : 0);
    const a = 0.25 + (x1 - wide - 0.5) * col(155 + i);
    const [b0, b1] = own(158 + i) < 0.5 ? [Math.max(base + 0.06, 0.02), 1.6] : [1.7, h - 0.14];
    if (a < 0.1 || (hole && a < hole[2] + 0.1 && a + wide > hole[0] - 0.1 && b0 < hole[3] && b1 > hole[1])) continue;
    w.surface(k.patch, k.patchColor, { wear: 0.9, seed: own(160 + i) }).rect(a, b0, a + wide, b1, 0.012);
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
  const { c, p, k, h, col, own } = f;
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
  if (c.above + c.under >= 2 && col(36) < 0.34 && !f.street && !c.door && p.w > 3 && c.rise === 0) {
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

/** Steel sash: frame, glazing bars, dirty glass, panes that were boarded up. */
export function sash(w: MeshWriter, f: Bay, o: Opening, z: number, seed: number, glow = 0): void {
  const { own } = f;
  const [x0, y0, x1, y1] = o;
  const cols = Math.max(2, Math.round((x1 - x0) / 0.62));
  const rows = Math.max(1, Math.round((y1 - y0) / 0.62));
  const X = (i: number) => x0 + ((x1 - x0) * i) / cols;
  const Y = (i: number) => y0 + ((y1 - y0) * i) / rows;
  w.surface(own(170) < 0.75 ? Mat.glassFrosted : Mat.window, 0x3a3c3a, { seed, wear: 0.95, glow }).rect(x0, y0, x1, y1, z, [0, 0, 1, 1]);
  dark(w);
  for (let i = 0; i <= cols; i++) {
    const t = i % 3 ? 0.014 : 0.028;
    const x = Math.min(x1 - t, Math.max(x0 + t, X(i)));
    w.box(x - t, y0, z, x + t, y1, z + 0.03, 'ktb');
  }
  for (let i = 0; i <= rows; i++) {
    const y = Math.min(y1 - 0.016, Math.max(y0 + 0.016, Y(i)));
    w.box(x0, y - 0.016, z, x1, y + 0.016, z + 0.028, 'klr');
  }
  for (let i = 0; i < 3; i++) {
    if (own(171 + i) > 0.55) continue;
    const [a, b] = [Math.floor(own(175 + i) * cols), Math.floor(own(178 + i) * rows)];
    w.surface(i ? Mat.galvanised : Mat.plywood, i ? 0x7a7c7a : 0x8a7a64, { wear: 0.9 }).rect(X(a) + 0.02, Y(b) + 0.02, X(a + 1) - 0.02, Y(b + 1) - 0.02, z + 0.012);
  }
}

/** Upper floors: a long sash, a ribbon under the beam, a louvre, or nothing. */
function openings(w: MeshWriter, f: Bay): Opening | null {
  const { c, k, h, own } = f;
  const [x0, x1] = clear(f);
  if (x1 - x0 < 1.7) return null;
  const racked = c.rise === 0 && pipeLevel(c.level) && c.opposite >= 4;
  const top = racked ? 2.1 : h - 0.5;
  const low = Math.max(0.95, c.rise + 0.3);
  const q = c.frnd(c.wall.edge, 20 + (c.level >> 1));
  const kind = q < (k.works === 'brick' ? 0.62 : 0.36) ? 'sash' : q < 0.56 ? 'strip' : q < 0.7 ? 'louvre' : null;
  if (!kind || top - low < 0.6) return null;
  const m = (x0 + x1) / 2;
  const half = Math.min((x1 - x0) / 2 - 0.1, kind === 'louvre' ? 0.95 : 2.1);
  const o: Opening = [m - half, kind === 'strip' ? Math.max(low, top - 0.72) : low, m + half, top];
  const z = k.works === 'brick' ? -0.24 : -0.12;
  if (kind === 'louvre') {
    dark(w).rect(o[0], o[1], o[2], o[3], z);
    zinc(w, 0.9);
    louvres(w, o[0] + 0.03, o[2] - 0.03, o[1] + 0.02, o[3] - 0.02, 0.03, 0.17);
    for (const x of [o[0], m, o[2]]) w.box(x - 0.03, o[1], z, x + 0.03, o[3], 0.045, 'ktb');
  } else sash(w, f, o, z, c.rnd(3 + c.wall.edge));
  if (k.works === 'brick') {
    w.surface(Mat.concrete, 0x74716a, { wear: 0.8 });
    bar(w, o[0] - 0.1, o[2] + 0.1, o[1] - 0.1, o[1], 0, 0.07, 0.015);
    steel(w, k);
    w.box(o[0] - 0.15, o[3], 0, o[2] + 0.15, o[3] + 0.2, 0.012);
  } else {
    zinc(w);
    bar(w, o[0] - 0.05, o[2] + 0.05, o[1] - 0.05, o[1], 0, 0.05, 0.008);
    w.quad([o[0] - 0.08, o[3] - 0.02, 0.1], [o[2] + 0.08, o[3] - 0.02, 0.1], [o[2] + 0.08, o[3] + 0.07, 0], [o[0] - 0.08, o[3] + 0.07, 0]);
  }
  if (own(38) < 0.5) w.decal('rust', o[0] + half * 2 * own(39) * 0.8, Math.max(0, o[1] - 1.3), o[0] + half * 2 * own(39) * 0.8 + 0.4, o[1] - 0.05, 0.002, { seed: own(40) });
  return o;
}

/** Steel door onto a roof. */
function roofDoor(w: MeshWriter, f: Bay): Opening {
  const { p } = f;
  const m = p.w * (0.3 + 0.4 * f.col(41));
  const o: Opening = [m - 0.46, 0, m + 0.46, 2.08];
  w.surface(Mat.chippedPaint, 0x4e5350, { wear: 0.8 }).rect(o[0], 0.02, o[2], o[3], -0.12);
  shelf(w, o[0], o[2], 0.02, -0.12, 0.02, true);
  bulkhead(w, m, 2.42, 0, f.col(42) < 0.5 ? 70 : 0);
  w.anchor('door', m, 0, 0.6);
  return o;
}

/** Sparse lamps: a flood here and there, small ones along the walkways. */
function lamps(w: MeshWriter, f: Bay): void {
  const { c, p, col } = f;
  if (p.w < 2 || c.opposite < 4) return;
  const walk = walkLevel(c.level) && !c.wall.walkOut;
  if (walk && col(43) < 0.45) bulkhead(w, p.w * 0.72, 2.15, 0.2, 80);
  else if (c.level === 3 && col(44) < 0.3 && c.grounded) flood(w, p.w * 0.3, 0.6, 0.18, 1300, col(45) < 0.12 ? MERCURY : SODIUM, 0.35);
}

/** Rust from fixings, dirt under edges. */
function weather(w: MeshWriter, f: Bay): void {
  const { p, h, own, k } = f;
  if (p.w < 2) return;
  if (own(46) < 0.55) {
    const x = 0.3 + (p.w - 1.8) * own(47);
    w.decal('leak', x, h * 0.2, x + 0.6 + own(48), h - 0.35, 0.013, { seed: own(49) });
  }
  if (k.works !== 'brick' && own(50) < 0.6) w.decal('rust', 0.3 + (p.w - 1) * own(51), 0.1, 0.55 + (p.w - 1) * own(51), 1.62, 0.013, { seed: own(52) });
}
