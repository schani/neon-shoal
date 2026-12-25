import { Mat, type MeshWriter } from '../../../../engine';
import type { WallCtx } from '../../context';
import { airCon, at, barsUp, batten, branch, doorUnit, eyebrow, face, FLUORESCENT, glazing, grille, type Hole, hood, laundry, louvre, mixColor, nook, shade, sheet, sill, standpipe } from '../common';
import { type Block, type Finish, frameColor, worn } from './building';
import { balconyReach, type Bay, GALLERY, LOGGIA, orielReach, outer, SHAFT } from './plan';
import { panes, REVEAL, stowed, waking } from './tenant';

const DUSTY = 0x8a867c;
type Draw = (w: MeshWriter, c: WallCtx, b: Bay, f: Block) => void;

/** Cantilevered slab with an apron, open, caged or walled in by its tenant. */
export const balcony: Draw = (w, c, b, f) => {
  const { r } = b;
  const reach = balconyReach(f);
  const [x0, x1] = outer(c, b, reach, 0.02);
  const h = b.holes[0]!;
  const look = { frame: frameColor(r(22)), seed: waking(r(20)), wear: 0.5 + 0.4 * r(24) };
  const { way } = b;
  w.stream('core').surface(Mat.stainedConcrete, f.slab, { wear: 0.85 }).box(x0 - 0.03, -0.14, 0, x1 + 0.03, 0.02, reach + 0.03, 'k');
  const own = r(17);
  const finish: Finish = way === 'tin' || own > 0.8 ? { mat: r(18) < 0.5 ? Mat.corrugated : Mat.rustCorrugated, color: mixColor(f.paint, DUSTY, 0.4), wear: 0.8 } : own < 0.5 ? f.wall : f.patch;
  const skin = () => w.stream('core').surface(finish.mat, finish.color, { wear: finish.wear + 0.1 });
  const rail = 0.86 + 0.2 * r(16);
  const wall = 0.09;
  const [head, top] = [2.38 + 0.12 * r(15), c.h - 0.2];
  if (way === 'rail' || way === 'mesh') {
    w.stream('detail').surface(Mat.chippedPaint, f.paint, { wear: 0.85 });
    barsUp(w, x0 + 0.02, x1 - 0.02, 0.1, rail, reach, 0.13, 0.016);
    for (const y of [0.08, rail]) w.box(x0, y, reach - 0.025, x1, y + 0.035, reach + 0.02, 'lr');
    for (const x of [x0, x1 - 0.03]) w.box(x, rail, 0, x + 0.03, rail + 0.035, reach, 'kf').box(x, 0.08, 0, x + 0.02, 0.11, reach, 'kf');
  } else {
    skin().box(x0, 0.02, 0, x1, rail, reach, 'ktb');
    w.surface(Mat.concrete, f.slab, { wear: 0.8 }).box(x0 - 0.02, rail, reach - wall, x1 + 0.02, rail + 0.05, reach + 0.025, '');
    for (const [p, q] of [[x0 - 0.02, x0 + wall], [x1 - wall, x1 + 0.02]] as const) w.box(p, rail, 0, q, rail + 0.05, reach - wall, 'kf');
    if (way === 'solid' || way === 'half') skin().quad([x1, 0.02, reach - wall], [x0, 0.02, reach - wall], [x0, rail, reach - wall], [x1, rail, reach - wall]);
  }
  /** Glazed in between two heights, over part of the width. */
  const closed = (p: number, q: number) => {
    skin().rect(p, head, q, top, reach).box(p, head, 0, q, top, reach, 'kft');
    const n = q - p > 1.9 && r(14) < 0.55 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const [u, v] = [p + 0.03 + ((q - p - 0.06) * i) / n, p + 0.03 + ((q - p - 0.06) * (i + 1)) / n];
      if (n > 1 && r(12 + i) < 0.3) w.stream('core').surface(r(11) < 0.5 ? Mat.corrugated : Mat.plywood, DUSTY, { wear: 0.8 }).rect(u, rail + 0.05, v, head, reach - 0.02);
      else if (i === 0 && n === 1) panes(w, u, v, rail + 0.05, head, reach - 0.035, look);
      else glazing(w, { x0: u, x1: v, y0: rail + 0.05, y1: head }, reach - 0.045, look);
    }
    if (n > 1) panes(w, p + 0.03, p + 0.031, rail + 0.05, head, reach - 0.04, look), panes(w, q - 0.031, q - 0.03, rail + 0.05, head, reach - 0.04, look);
    if (r(10) < 0.35) grille(w, { x0: p + 0.05, x1: q - 0.05, y0: rail + 0.05, y1: head }, reach + 0.03, 0x67635a, r(9));
    if (look.seed > 0.8 && c.level < 8) w.emit((p + q) / 2, 1.8, reach + 0.4, 0xffc890, 0.8);
  };
  const m = (x0 + x1) / 2;
  if (way === 'glazed') closed(x0, x1);
  else if (way === 'tin') {
    skin().rect(x0, rail, x1, top, reach).box(x0, rail, 0, x1, top, reach, 'kft');
    const s = { x0: m - 0.35 + (r(8) - 0.5) * 0.6, x1: 0, y0: 1.3, y1: 1.95 };
    s.x1 = s.x0 + 0.62;
    glazing(w, s, reach + 0.012, look);
    if (r(7) < 0.5) w.prop('vent_fan', s.x1 + 0.36 < x1 ? s.x1 + 0.34 : s.x0 - 0.34, 1.75, reach, { seed: r(6), wear: 0.9 });
  } else {
    if (way === 'half') closed(r(13) < 0.5 ? x0 : m, r(13) < 0.5 ? m : x1);
    glazing(w, h, -REVEAL + 0.04, look);
    const s: Hole = way === 'half' ? { x0: r(13) < 0.5 ? m : x0, x1: r(13) < 0.5 ? x1 : m, y0: 0.02, y1: 2.35 } : { x0, x1, y0: 0.02, y1: 2.35 };
    w.stream('detail').surface(Mat.galvanised, 0xffffff, { wear: 0.8 }).tube([[s.x0 + 0.03, 2.3, reach * 0.6], [s.x1 - 0.03, 2.3, reach * 0.6]], 0.012, 4);
    if (way === 'mesh') {
      w.surface(Mat.chippedPaint, 0x6b675c, { wear: 0.8 });
      barsUp(w, x0 + 0.05, x1 - 0.05, rail, top + 0.18, reach, 0.14, 0.013);
      for (const y of [1.5, 2.1, top]) w.box(x0, y, reach - 0.012, x1, y + 0.022, reach + 0.012, 'klr');
    }
    if (r(5) < 0.65) laundry(w, s.x0 + 0.12, s.x1 - 0.1, 2.29, reach * 0.6, (i) => r(80 + i), 0.85);
    else stowed(w, s, reach, r);
  }
  if (b.ac !== 'none' && r(4) < 0.6) airCon(w, x0 + 0.5 + r(3) * Math.max(0, x1 - x0 - 1), 0.02, reach, r(53));
  else if (way !== 'rail' && way !== 'mesh') w.decal('leak', x0 + r(26) * (x1 - x0 - 0.7), 0.05, x0 + 0.7 + r(26) * (x1 - x0 - 0.7), rail - 0.02, reach, { seed: r(27) });
  if (c.above === 0) hood(w, x0 - 0.1, x1 + 0.1, c.h + 0.1, reach + 0.14, 0.22, Mat.rustCorrugated, 0xffffff);
};

/** Bay window: a shaft of glass and tile, or a box of its own on each floor. */
export const oriel: Draw = (w, c, b, f) => {
  const { r } = b;
  const reach = orielReach(f);
  const shaft = f.rnd(52) < 0.45;
  const [x0, x1] = outer(c, b, reach, shaft ? 0.05 : 0.14);
  const look = { frame: frameColor(f.rnd(53) < 0.6 ? f.rnd(54) : r(22)), seed: waking(r(20)), wear: 0.5 + 0.4 * r(24) };
  const [y0, y1] = [0.72 + 0.3 * f.rnd(55), 2.3 + 0.3 * f.rnd(56)];
  const cased = b.way === 'board' || b.way === 'brick';
  const skin: Finish = b.way === 'wide' || cased ? f.patch : f.wall;
  w.stream('core').surface(skin.mat, skin.color, worn(skin));
  if (shaft) w.box(x0, 0, 0, x1, y0, reach, 'ktb').box(x0, y1, 0, x1, c.h, reach, 'ktb');
  else {
    w.box(x0, 0.42, 0, x1, y0, reach, 'ktb').box(x0, y1, 0, x1, y1 + 0.16, reach, 'ktb');
    w.surface(Mat.stainedConcrete, f.slab, { wear: 0.85 });
    w.quad([x0, 0.24, 0], [x1, 0.24, 0], [x1, 0.42, reach], [x0, 0.42, reach]).quad([x0, y1 + 0.16, reach], [x1, y1 + 0.16, reach], [x1, y1 + 0.3, 0], [x0, y1 + 0.3, 0]);
    for (const [x, s] of [[x0, 0], [x1, 1]] as const) {
      const [p, q, u] = [[x, 0.24, 0], [x, 0.42, reach], [x, 0.42, 0]] as const;
      if (s) w.quad(q, p, u, u);
      else w.quad(p, q, u, u);
    }
  }
  if (cased) {
    w.stream('core').surface(b.way === 'brick' ? Mat.brick : Mat.corrugated, 0xa29c8e, { wear: 0.8 }).box(x0 + 0.01, y0, 0, x1 - 0.01, y1, reach - 0.02, 'ktb');
    w.prop('vent_fan', (x0 + x1) / 2, y1 - 0.45, reach - 0.02, { seed: r(6), wear: 0.8 });
  } else panes(w, x0, x1, y0, y1, reach, b.way === 'film' ? { ...look, seed: look.seed * 0.5 } : look);
  w.surface(Mat.concrete, f.slab, { wear: 0.8 }).box(x0 - 0.03, y0 - 0.05, 0, x1 + 0.03, y0, reach + 0.05, 'k');
  if (b.way === 'grille' || b.way === 'cage') grille(w, { x0: x0 + 0.03, x1: x1 - 0.03, y0, y1 }, reach + 0.04, 0x67635a, r(34));
  if (b.way === 'hood') hood(w, x0 - 0.1, x1 + 0.1, y1 + 0.3, reach + 0.3, 0.2, Mat.rustCorrugated, 0xffffff);
  if (b.way === 'shelf') {
    w.stream('detail').surface(Mat.galvanised, 0xffffff, { wear: 0.7 }).tube([[x0, y0 - 0.25, reach + 0.42], [x1, y0 - 0.25, reach + 0.42]], 0.011, 4);
    for (const x of [x0 + 0.05, x1 - 0.05]) w.tube([[x, y0 - 0.32, reach], [x, y0 - 0.25, reach + 0.42]], 0.011, 4);
    laundry(w, x0 + 0.1, x1 - 0.05, y0 - 0.26, reach + 0.4, (i) => r(80 + i), 0.8);
  }
  if (b.ac !== 'none' && !shaft && y1 + 0.3 + 0.95 < c.h + 0.3 && r(4) < 0.5) w.prop('ac_unit', (x0 + x1) / 2, y1 + 0.62, 0.02, { seed: r(53), wear: 0.6 });
  w.decal('leak', x0 + 0.1, shaft ? 0.05 : 0.44, x0 + 0.8, y0 - 0.06, reach, { seed: r(27) });
  if (look.seed > 0.8 && c.level < 8 && !cased) w.emit((x0 + x1) / 2, 1.6, reach + 0.4, 0xffb878, 0.8);
};

/** Parapet or bars before something set back into the wall. */
function guard(w: MeshWriter, h: Hole, f: Block, z: number): void {
  if (h.y0 > 0.5) {
    w.stream('core').surface(Mat.concrete, f.slab, { wear: 0.8 }).box(h.x0, h.y0 - 0.06, z - 0.12, h.x1, h.y0, z + 0.04, 'lr');
    return;
  }
  w.stream('detail').surface(Mat.chippedPaint, f.paint, { wear: 0.8 });
  barsUp(w, h.x0 + 0.06, h.x1 - 0.06, h.y0, 1.02, z - 0.06, 0.125, 0.016);
  for (const y of [h.y0 + 0.02, 1.02]) w.box(h.x0, y, z - 0.085, h.x1, y + 0.035, z - 0.04, 'klr');
}

/** Balcony within the wall. */
export const loggia: Draw = (w, c, b, f) => {
  const { r } = b;
  const h = b.holes[0]!;
  const look = { frame: frameColor(r(22)), seed: waking(r(20)), wear: 0.5 + 0.4 * r(24) };
  if (b.way === 'closed' || b.way === 'part') {
    // Closed off flush with the front.
    const y = h.y0 > 0.5 ? h.y0 : 0.95;
    if (y > h.y0) w.stream('core').surface(r(18) < 0.5 ? Mat.corrugated : f.patch.mat, mixColor(f.paint, DUSTY, 0.5), { wear: 0.8 }).rect(h.x0, h.y0, h.x1, y, -0.08);
    const cut = h.x0 + (h.x1 - h.x0) * (b.way === 'closed' ? 1 : 0.55 + 0.2 * r(16));
    glazing(w, { x0: h.x0, x1: cut, y0: y, y1: h.y1 }, -0.1, look);
    if (cut < h.x1) w.surface(Mat.plywood, 0x8f8876, { wear: 0.8 }).rect(cut, y, h.x1, h.y1, -0.09);
    return;
  }
  const z = -REVEAL - LOGGIA;
  const own = r(14) < 0.4 ? f.patch : f.wall;
  nook(w, { x0: h.x0, x1: h.x1, y0: 0.02, y1: h.y1, z0: -REVEAL, depth: LOGGIA, wall: own.mat, wallColor: shade(own.color, -0.06), floor: Mat.tile, floorColor: 0x7a746a });
  const door = r(13) < 0.5 ? h.x0 + 0.15 : h.x1 - 0.95;
  glazing(w, { x0: door, x1: door + 0.8, y0: 0.05, y1: 2.15 }, z + 0.03, look);
  const [p, q] = door < (h.x0 + h.x1) / 2 ? [door + 0.95, h.x1 - 0.15] : [h.x0 + 0.15, door - 0.15];
  if (q - p > 0.45) glazing(w, { x0: p, x1: q, y0: 0.95, y1: 2.1 }, z + 0.03, look);
  guard(w, h, f, 0);
  if (b.way === 'washing') {
    w.stream('detail').surface(Mat.galvanised, 0xffffff, { wear: 0.8 }).tube([[h.x0, 2.32, -0.3], [h.x1, 2.32, -0.3]], 0.012, 4);
    laundry(w, h.x0 + 0.12, h.x1 - 0.1, 2.31, -0.3, (i) => r(80 + i), 0.85);
  } else at(w, 0, 0, -0.75, 0, () => stowed(w, { ...h, y0: 0.02 }, 0.5, r));
  if (b.way === 'barred') grille(w, { ...h, y0: Math.max(h.y0, 1.02) }, -0.05, 0x67635a, r(34));
  if (b.ac !== 'none') w.prop('ac_unit_rusty', r(11) < 0.5 ? h.x0 + 0.55 : h.x1 - 0.55, 0.9, z, { seed: r(53), wear: 0.7 });
};

/** Open passage along the whole floor with the front doors on it. */
export const gallery: Draw = (w, c, b, f) => {
  const { r } = b;
  const h = b.holes[0]!;
  const z = -REVEAL - GALLERY;
  const width = h.x1 - h.x0;
  nook(w, { x0: h.x0, x1: h.x1, y0: 0.02, y1: h.y1, z0: -REVEAL, depth: GALLERY, wall: f.patch.mat, wallColor: mixColor(f.patch.color, f.wall.color, 0.5), floor: Mat.concreteFloor, floorColor: 0x6d6a62 });
  const n = Math.max(1, Math.round(width / 2.5));
  for (let i = 0; i < n; i++) {
    const x = h.x0 + (width * i) / n;
    const flip = r(40 + i) < 0.5;
    const span = width / n;
    const door = flip ? x + 0.2 : x + span - 1.02;
    const color = r(43 + i) < 0.4 ? f.paint : [0x5b4a3c, 0x7a7a72, 0x49606a, 0x6e3e34][Math.floor(r(46 + i) * 4)]!;
    w.stream('core').surface(r(49 + i) < 0.5 ? Mat.paintedWood : Mat.chippedPaint, color, { wear: 0.7 }).rect(door, 0.03, door + 0.82, 2.1, z + 0.02);
    const [p, q] = flip ? [door + 1.05, x + span - 0.2] : [x + 0.2, door - 0.2];
    if (q - p > 0.5) {
      glazing(w, { x0: p, x1: q, y0: 1.05, y1: 2.12 }, z + 0.03, { frame: frameColor(r(52 + i)), seed: waking(r(55 + i)), wear: 0.8, mat: r(58 + i) < 0.4 ? Mat.glassFrosted : Mat.window });
      if (r(61 + i) < 0.55) grille(w, { x0: p, x1: q, y0: 1.05, y1: 2.12 }, z + 0.06, 0x67635a, r(64 + i));
    }
    // The gate each family put before its own door.
    if (r(67 + i) < 0.5) grille(w, { x0: door, x1: door + 0.82, y0: 0.05, y1: 2.1 }, z + 0.09, mixColor(color, 0x6a6a64, 0.4), r(70 + i));
    if (r(73 + i) < 0.4) w.prop(r(76 + i) < 0.5 ? 'cardboard_box' : 'bucket', (p + q) / 2, 0.02, z + 0.3, { yaw: r(76 + i) * 3, seed: r(73 + i) });
  }
  // One lamp a floor has to do.
  const lit = r(8) < 0.8;
  batten(w, h.x0 + width * (0.3 + 0.4 * f.rnd(57)), h.y1 - 0.01, -0.55, 0.6, { glow: lit ? 0.4 : 0, light: lit && c.level % 2 === 0 && c.level < 12, mode: r(8) < 0.08 ? 2 : 1 });
  if (width > 3.4) {
    w.stream('core').surface(f.wall.mat, f.wall.color, worn(f.wall));
    for (let i = 1, k = Math.round(width / 2.9); i < k; i++) w.box(h.x0 + (width * i) / k - 0.14, 0.02, -0.26, h.x0 + (width * i) / k + 0.14, h.y1, 0, 'tb');
  }
  guard(w, h, f, 0);
  // Somebody's half of it has become a room.
  if (b.way === 'taken left' || b.way === 'taken right') {
    const [p, q] = b.way === 'taken left' ? [h.x0, h.x0 + width * 0.38] : [h.x1 - width * 0.38, h.x1];
    const y = Math.max(h.y0, 0.98);
    if (y > h.y0) w.stream('core').surface(Mat.plywood, 0x857f70, { wear: 0.9 }).rect(p, h.y0, q, y, -0.04);
    glazing(w, { x0: p, x1: q, y0: y, y1: h.y1 }, -0.05, { frame: frameColor(r(6)), seed: waking(r(5)), wear: 0.8 });
  } else if (b.way === 'washing') laundry(w, h.x0 + width * 0.2 * r(4), h.x1 - 0.2, h.y1 - 0.1, -0.14, (i) => r(80 + i), 0.5);
  else if (b.way === 'sheeted') {
    w.stream('core').surface(Mat.tarp, [0x3d5468, 0x5b5a48, 0x6b4a3a][Math.floor(r(3) * 3)]!, { wear: 0.8 });
    const p = h.x0 + width * 0.5 * r(2);
    sheet(w, p, Math.max(h.y0 + 0.02, 0.9), p + 1.5, h.y1 - 0.03, -0.1, 0.06);
  }
  if (c.wall.edge === 0) w.anchor('perch', (h.x0 + h.x1) / 2, h.y0, 0);
};

/** Strip of steel windows, each trade behind it with a mind of its own. */
export const ribbon: Draw = (w, _c, b, f) => {
  const { r } = b;
  const h = b.holes[0]!;
  const width = h.x1 - h.x0;
  const n = Math.max(2, Math.round(width / (0.85 + 0.4 * f.rnd(58))));
  const frame = frameColor(f.rnd(59));
  const z = -0.14;
  const odd = Math.floor(r(19) * n);
  const also = Math.floor(r(18) * n);
  for (let i = 0; i < n; i++) {
    const p: Hole = { x0: h.x0 + (width * i) / n, x1: h.x0 + (width * (i + 1)) / n, y0: h.y0, y1: h.y1 };
    // Neighbouring lights belong to one workshop.
    const shop = Math.floor(i / 2 + r(39));
    const kind = i === odd || (i === also && b.way !== 'boarded') ? b.way : 'clear';
    const film = b.way === 'filmed' || (b.way === 'split' && i < n / 2);
    if (kind === 'clear' || film || kind === 'split') glazing(w, p, z, { frame, seed: Math.max(0, waking(r(50 + shop)) - i * 0.002), wear: 0.6 + 0.3 * r(60 + i), mat: film ? Mat.glassFrosted : Mat.window });
    else if (kind === 'boarded') w.stream('core').surface(r(55 + i) < 0.5 ? Mat.plywood : Mat.galvanised, 0x8f8a7c, { wear: 0.8 }).rect(p.x0, p.y0, p.x1, p.y1, z + 0.03);
    else if (kind === 'louvres') {
      w.stream('core').surface(Mat.galvanised, 0x8d8a80, { wear: 0.85 });
      for (let y = p.y0; y < p.y1 - 0.02; y += 0.13) w.quad([p.x0, y, z + 0.09], [p.x1, y, z + 0.09], [p.x1, y + 0.13, z], [p.x0, y + 0.13, z]);
    } else {
      const y = p.y1 - 0.55;
      glazing(w, { ...p, y1: y }, z, { frame, seed: Math.max(0, waking(r(50 + shop)) - i * 0.002), wear: 0.8 });
      w.stream('core').surface(Mat.plywood, 0x8a8576, { wear: 0.8 }).rect(p.x0, y, p.x1, p.y1, z + 0.02);
      w.prop(r(56 + i) < 0.6 ? 'vent_fan' : 'vent_fan_box', (p.x0 + p.x1) / 2, y + 0.28, z + 0.02, { seed: r(56 + i), wear: 0.9, scale: 0.92 });
    }
  }
  w.stream('detail').surface(Mat.chippedPaint, frame, { wear: 0.7 });
  for (let i = 1; i < n; i++) w.box(h.x0 + (width * i) / n - 0.03, h.y0, z, h.x0 + (width * i) / n + 0.03, h.y1, z + 0.07, 'ktb');
  if (!b.down) sill(w, h, 0, f.slab, r(26));
  if (f.eyebrows && !b.up) eyebrow(w, h.x0 - 0.05, h.x1 + 0.05, h.y1 + 0.08, 0.36, f.slab);
  if (b.ac !== 'none') for (let i = 0, x = h.x0 + 0.5 + r(30) * 0.6; x < h.x1 - 0.4 && i < 3; i++, x += 0.95 + r(31 + i) * 1.4) airCon(w, x, h.y0 - 1 > 0.02 ? h.y0 - 1 : 0.02, 0, r(34 + i));
  else if (r(37) < 0.3) louvre(w, h.x1 - 0.8, 0.25, h.x1 - 0.2, 0.65);
};

/** Loading doors one above another; a hoist beam where they end. */
export const dock: Draw = (w, c, b, f) => {
  const { r } = b;
  const h = b.holes[0]!;
  const m = (h.x0 + h.x1) / 2;
  const open = b.way === 'open';
  w.stream('core').surface(open ? Mat.darkMetal : [Mat.chippedPaint, Mat.metal, Mat.corrugated][Math.floor(r(14) * 3)]!, open ? 0x0f0f10 : mixColor(f.paint, 0x7a766c, 0.2 + 0.3 * r(18)), { wear: 0.85 }).rect(h.x0, h.y0, h.x1, h.y1, -REVEAL + 0.02);
  if (open) glazing(w, h, -REVEAL + 0.03, { frame: 0x3b3a38, seed: waking(r(20)), wear: 0.9, mat: Mat.window });
  w.stream('detail').surface(Mat.rust, 0xffffff, { wear: 0.8 });
  if (!open) for (const x of [h.x0 + 0.05, m - 0.02, h.x1 - 0.09]) w.box(x, h.y0, -REVEAL + 0.02, x + 0.04, h.y1, -REVEAL + 0.055, 'ktb');
  for (const y of [0.45, 0.95]) w.box(h.x0, y, -0.04, h.x1, y + 0.035, -0.005, 'klr');
  w.surface(Mat.diamondPlate, 0x8a867c, { wear: 0.9 }).box(h.x0 - 0.1, -0.06, 0, h.x1 + 0.1, 0.02, 0.32, 'k');
  w.decal('grime', h.x0, h.y0, h.x1, h.y1, -REVEAL + 0.025, { seed: r(17) });
  if (r(16) < 0.6) w.decal('leak', h.x0 - 0.1, -0.9, h.x1, -0.08, 0, { seed: r(15) });
  if (c.level !== f.to) return;
  w.stream('core').surface(Mat.rust, 0xffffff, { wear: 0.7 }).box(m - 0.07, 2.86, -0.1, m + 0.07, 3.08, 1.25, 'k');
  w.stream('detail').surface(Mat.darkMetal, 0x2a2c2e).box(m - 0.1, 2.62, 0.92, m + 0.1, 2.86, 1.14, 't').tube([[m, 2.62, 1.03], [m, 1.7, 1.03]], 0.012, 4);
};

/** Shaft let into the wall for light, waste pipes and machines; it runs from the ground to the roof. */
export const slot: Draw = (w, c, b, f) => {
  const { r, x0, x1 } = b;
  const z = -SHAFT;
  w.stream('core').surface(f.patch.mat, shade(f.patch.color, -0.12), { wear: 0.95 });
  w.rect(x0, 0, x1, c.h, z).quad([x0, 0, 0], [x0, 0, z], [x0, c.h, z], [x0, c.h, 0]).quad([x1, 0, z], [x1, 0, 0], [x1, c.h, 0], [x1, c.h, z]);
  if (c.level === f.from || c.level === 2) w.quad([x0, 0.01, 0], [x1, 0.01, 0], [x1, 0.01, z], [x0, 0.01, z]);
  const m = (x0 + x1) / 2;
  glazing(w, { x0: m - 0.24, x1: m + 0.24, y0: 1.45, y1: 2.05 }, z + 0.02, { frame: frameColor(r(22)), seed: waking(r(20)), mat: Mat.glassFrosted, wear: 0.9 });
  const s = f.rnd(47) < 0.5 ? -1 : 1;
  standpipe(w, m + s * ((x1 - x0) / 2 - 0.12), z + 0.12, 0, c.h, 0.055, 0x8d8a80);
  standpipe(w, m + s * ((x1 - x0) / 2 - 0.27), z + 0.1, 0, c.h, 0.034, 0x6b5a4a, Mat.rust);
  w.push().translate(0, 0, z);
  branch(w, m + s * ((x1 - x0) / 2 - 0.12), 0.12, m - s * 0.1, 1.2, 0.032, 0x8d8a80);
  w.pop();
  if (b.way === 'cooled') {
    w.prop(r(18) < 0.5 ? 'ac_unit' : 'ac_unit_rusty', m - s * 0.05, 0.6 + 0.2 * r(17), z, { seed: r(53), wear: 0.8, scale: Math.min(1, (x1 - x0) / 0.95) });
    w.decal('leak', x0 + 0.1, 0, x1 - 0.1, 0.5, z, { seed: r(16) });
  }
  if (b.way === 'racks') {
    w.stream('detail').surface(Mat.galvanised, 0x9a968a, { wear: 0.8 });
    for (let i = 0; i < 4; i++) w.box(x0, 0.05, z + 0.25 + i * 0.16, x1, 0.075, z + 0.27 + i * 0.16, 'lr');
  }
};

/** Public stairs behind a concrete screen, lit all night by a tube on each landing. */
export const stairwell: Draw = (w, c, b, f) => {
  const h = b.holes[0]!;
  const kind = f.rnd(48);
  if (h.y1 - h.y0 < 2) {
    // A light for every landing.
    w.stream('core').surface(Mat.glassFrosted, 0x9a978c, { seed: 0.99, glow: 0.16, wear: 0.8 }).rect(h.x0, h.y0, h.x1, h.y1, -0.12, [0, 0, 1, 1]);
    sill(w, h, 0, f.slab, b.r(26));
    return;
  }
  if (kind < 0.35) {
    w.stream('core').surface(Mat.glassBlock, 0xd8ffe6, { seed: 0.99, glow: 0.12, wear: 0.8 }).rect(h.x0, h.y0, h.x1, h.y1, -0.08);
    if (c.level < 10) face(w, h.x0, h.y0, h.x1, h.y1, -0.04, FLUORESCENT, 0.2, 0.5, { mode: 0, range: 7 });
    return;
  }
  w.stream('core').surface(Mat.plaster, 0xa9b0a2, { wear: 0.9 }).rect(h.x0 - 0.2, h.y0, h.x1 + 0.2, h.y1, -0.55);
  w.quad([h.x0 - 0.2, h.y0, -REVEAL], [h.x0 - 0.2, h.y0, -0.55], [h.x0 - 0.2, h.y1, -0.55], [h.x0 - 0.2, h.y1, -REVEAL]).quad([h.x1 + 0.2, h.y0, -0.55], [h.x1 + 0.2, h.y0, -REVEAL], [h.x1 + 0.2, h.y1, -REVEAL], [h.x1 + 0.2, h.y1, -0.55]);
  w.surface(Mat.concrete, 0x86837a, { wear: 0.8 });
  const rows = kind < 0.7 ? 9 : 5;
  for (let i = 1; i < rows; i++) {
    const y = h.y0 + ((h.y1 - h.y0) * i) / rows;
    w.box(h.x0, y - 0.03, -0.14, h.x1, y + 0.03, -0.04, 'klr');
  }
  for (const x of kind < 0.7 ? [h.x0 + 0.24, h.x1 - 0.24] : [(h.x0 + h.x1) / 2]) w.box(x - 0.025, h.y0, -0.13, x + 0.025, h.y1, -0.05, 'ktb');
  batten(w, (h.x0 + h.x1) / 2, h.y1 - 0.04, -0.36, 0.6, { glow: 0.42, mode: b.way === 'faulty' ? 2 : 0, light: c.level < 10 });
};

export const terraceDoor: Draw = (w, _c, b, f) => doorUnit(w, b.holes[0]!, mixColor(f.paint, 0x6a6a64, 0.3), b.r(20) < 0.5 ? 0xffd2a0 : FLUORESCENT, 0, REVEAL);

/** Tall light between two fins, with a panel below it. */
export const fin: Draw = (w, _c, b, f) => {
  const { r } = b;
  const h = b.holes[0]!;
  const look = { frame: frameColor(f.rnd(59)), seed: waking(r(20)), wear: 0.5 + 0.4 * r(24) };
  const odd = b.way;
  if (odd === 'board' || odd === 'brick') w.stream('core').surface(odd === 'brick' ? Mat.brick : Mat.plywood, 0xa79f90, { wear: 0.8 }).rect(h.x0, h.y0, h.x1, h.y1, -0.07);
  else if (odd === 'small' || odd === 'fan') {
    const y = h.y0 + (h.y1 - h.y0) * (odd === 'small' ? 0.45 : 0.65);
    glazing(w, { ...h, y1: y }, -REVEAL + 0.05, look);
    w.stream('core').surface(Mat.galvanised, 0x9a968a, { wear: 0.8 }).rect(h.x0, y, h.x1, h.y1, -REVEAL + 0.08);
    w.prop('vent_fan', (h.x0 + h.x1) / 2, y + 0.3, -REVEAL + 0.08, { seed: r(31), wear: 0.8, scale: Math.min(1, (h.x1 - h.x0) / 0.62) });
  } else glazing(w, h, -REVEAL + 0.05, { ...look, mat: odd === 'film' ? Mat.glassFrosted : Mat.window });
  w.stream('core').surface(Mat.metal, look.frame, { wear: 0.6 }).box(h.x0, h.y0 + (h.y1 - h.y0) * 0.66, -REVEAL + 0.05, h.x1, h.y0 + (h.y1 - h.y0) * 0.66 + 0.05, -REVEAL + 0.1, 'klr');
  if (b.ac !== 'none') airCon(w, (h.x0 + h.x1) / 2, h.y0 - 0.99, 0, r(53), false);
  else if (odd === 'hood') hood(w, h.x0 - 0.02, h.x1 + 0.02, h.y1 + 0.16, 0.42, 0.16, Mat.corrugated, mixColor(f.paint, DUSTY, 0.4));
  else if (odd === 'grille') grille(w, h, -0.03, 0x67635a, r(34));
};

/** Wall nobody touched for decades. */
export const blank: Draw = (w, c, b, f) => {
  const { r } = b;
  const width = b.x1 - b.x0;
  if (c.rise > 1 || width < 0.6) return;
  const seed = r(20);
  if (b.way === 'patched') {
    // An opening somebody closed.
    const [x, y] = [b.x0 + 0.08 + r(24) * width * 0.3, 0.4 + 0.9 * r(29)];
    w.stream('core').surface(seed < 0.4 ? Mat.brick : f.patch.mat, seed < 0.4 ? 0xb8aca0 : mixColor(f.patch.color, f.wall.color, 0.4 * r(30)), { wear: 0.9 }).rect(x, y, x + Math.min(width - 0.16, 0.6 + 0.9 * r(31)) - (x - b.x0 - 0.08), y + 0.8 + 0.9 * seed, 0.006);
  }
  else if (b.way === 'cracked') w.decal('crack', b.x0, 0.4, b.x1, 2.9, 0, { seed });
  else if (b.way === 'machines' && c.opposite > 3 && width > 0.95) {
    // Two or three over one another, on whatever brackets were left.
    for (let i = 0, y = 0.1 + 0.3 * r(25); y < c.h - 0.9; i++, y += 0.98 + 0.3 * r(28 + i)) airCon(w, b.x0 + 0.48 + (width - 0.96) * r(32 + i), y, 0, r(36 + i), i === 0);
  } else if (b.way === 'vented') w.prop('vent_grille', b.x0 + 0.3 + (width - 0.6) * r(21), 0.5 + 2 * r(22), 0, { seed, wear: 0.9 });
  w.decal('leak', b.x0 + width * 0.6 * r(23), 0.1, b.x0 + width * (0.4 + 0.6 * r(23)), c.h - 0.18, 0, { seed: 1 - seed });
};
