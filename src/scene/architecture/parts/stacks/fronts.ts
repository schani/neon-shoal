import { Mat, type MeshWriter } from '../../../../engine';
import type { WallCtx } from '../../context';
import { balcony as slabbed, did, lerp, litness, stowed } from '../../plan';
import { airCon, at, barsUp, batten, clearSpan, doorUnit, eyebrow, face, FLUORESCENT, glazing, grille, type Hole, hood, laundry, mixColor, nook, pick, roomBehind, shade, sheet, sill } from '../common';
import { type Block, type Finish, WASHES, worn } from './building';
import { awake, boards, DUST, type Home, lookOf, ownPaint, panes, shadedTube, SHEETS, STEEL, TARPS, tubeAt } from './homes';

type Draw = (w: MeshWriter, c: WallCtx, o: Home, f: Block) => void;

/** Cantilevered slab with a guard, open, caged or walled in by its tenant. */
export const balcony: Draw = (w, c, o, f) => {
  const glazed = did(o, 'glazed');
  const look = lookOf(o, f);
  const { r, reach } = o;
  // Some builders cast plain slabs, others aprons under a coping.
  if (f.rnd(58) < 0.4) {
    glazing(w, o, o.z - o.reveal + 0.03, look);
    const guard = f.rnd(59) < 0.4 ? 'solid' : f.rnd(59) < 0.75 ? 'bars' : 'low';
    slabbed(w, c, o, { slab: f.slab, paint: f.paint, frame: look.frame, guard, apron: r(1) < 0.65 ? f.wall : f.patch }, glazed ?? did(o, 'tin') ?? did(o, 'half'));
    return;
  }
  const [lo, hi] = clearSpan(c, reach, 0.06);
  const x0 = o.on.l ? 0 : Math.max(lo, o.x0 - 0.1 - 0.5 * r(2));
  const x1 = o.on.r ? c.w : Math.min(hi, o.x1 + 0.1 + 0.5 * r(3));
  const [tin, half, mesh] = [did(o, 'tin'), did(o, 'half'), did(o, 'mesh')];
  const bars = !!mesh || (!tin && !half && !glazed && f.rnd(60) < 0.35);
  w.push().translate(0, 0, o.z);
  w.stream('core').surface(Mat.stainedConcrete, f.slab, { wear: 0.85 }).box(x0 - 0.03, -0.11 - 0.06 * r(4), 0, x1 + 0.03, 0.02, reach + 0.03, 'k');
  const own = r(5);
  const finish: Finish = tin || own > 0.8 ? { mat: pick(SHEETS, r(6)), color: mixColor(ownPaint(f, r), DUST, 0.1 + 0.4 * r(7)), wear: 0.8 } : own < 0.4 ? f.wall : own < 0.6 ? f.patch : { mat: pick([Mat.plaster, Mat.mosaic, Mat.peelingPlaster], r(39)), color: pick(WASHES, r(40)), wear: 0.7 };
  const skin = () => w.stream('core').surface(finish.mat, finish.color, { wear: finish.wear + 0.1 });
  const rail = 0.84 + 0.24 * r(8);
  const wall = 0.09;
  const [head, top] = [2.3 + 0.22 * r(9), c.h - 0.16 - 0.14 * r(10)];
  if (bars) {
    w.stream('detail').surface(Mat.chippedPaint, mixColor(f.paint, DUST, 0.4 * r(11)), { wear: 0.85 });
    barsUp(w, x0 + 0.02, x1 - 0.02, 0.1, rail, reach, 0.11 + 0.05 * r(12), 0.016);
    for (const y of [0.08, rail]) w.box(x0, y, reach - 0.025, x1, y + 0.035, reach + 0.02, 'lr');
    for (const x of [x0, x1 - 0.03]) w.box(x, rail, 0, x + 0.03, rail + 0.035, reach, 'kf').box(x, 0.08, 0, x + 0.02, 0.11, reach, 'kf');
  } else {
    skin().box(x0, 0.02, 0, x1, rail, reach, 'ktb');
    w.surface(Mat.concrete, f.slab, { wear: 0.8 }).box(x0 - 0.02, rail, reach - wall, x1 + 0.02, rail + 0.05, reach + 0.025, '');
    for (const [p, q] of [[x0 - 0.02, x0 + wall], [x1 - wall, x1 + 0.02]] as const) w.box(p, rail, 0, q, rail + 0.05, reach - wall, 'kf');
    if (!glazed && !tin) skin().quad([x1, 0.02, reach - wall], [x0, 0.02, reach - wall], [x0, rail, reach - wall], [x1, rail, reach - wall]);
  }
  /** Glazed in between two heights, over part of the width. */
  const closed = (p: number, q: number) => {
    skin().rect(p, head, q, top, reach).box(p, head, 0, q, top, reach, 'kft');
    const n = Math.max(1, Math.round((q - p) / (0.8 + 1.1 * r(13))));
    for (let i = 0; i < n; i++) {
      const [u, v] = [p + 0.03 + ((q - p - 0.06) * i) / n, p + 0.03 + ((q - p - 0.06) * (i + 1)) / n];
      if (n > 1 && r(14 + i) < 0.24) w.stream('core').surface(boards(r(20 + i)).mat, DUST, { wear: 0.8 }).rect(u, rail + 0.05, v, head, reach - 0.02);
      else glazing(w, { x0: u, x1: v, y0: rail + 0.05, y1: head }, reach - 0.045, look);
    }
    for (const [x, open] of [[p + 0.03, { l: false, r: true }], [q - 0.03, { l: true, r: false }]] as const) panes(w, x - 0.001, x + 0.001, rail + 0.05, head, reach - 0.04, look, open);
    if (r(26) < 0.35) grille(w, { x0: p + 0.05, x1: q - 0.05, y0: rail + 0.05, y1: head }, reach + 0.03, pick(STEEL, r(27)), r(28));
    if (look.seed > 0.8 && c.level < 8) w.emit((p + q) / 2, 1.8, reach + 0.4, 0xffc890, 0.8);
  };
  if (glazed) closed(x0, x1);
  else if (tin) {
    skin().rect(x0, rail, x1, top, reach).box(x0, rail, 0, x1, top, reach, 'kft');
    const [wide, x] = [0.45 + 0.4 * tin.r(100), tin.r(101)];
    const s = { x0: lerp([x0 + 0.1, x1 - 0.1 - wide], x), x1: 0, y0: 1.2 + 0.2 * tin.r(102), y1: 1.85 + 0.25 * tin.r(103) };
    s.x1 = s.x0 + wide;
    glazing(w, s, reach + 0.012, look);
    if (tin.r(104) < 0.5 && x1 - x0 > wide + 0.9) w.prop('vent_fan', x > 0.5 ? s.x0 - 0.36 : s.x1 + 0.36, 1.75, reach, { seed: tin.r(105), wear: 0.9 });
  } else {
    glazing(w, { ...o, y1: Math.min(o.y1, 2.4) }, -o.reveal + 0.03, look);
    let s: Hole = { x0, x1, y0: 0.02, y1: 2.3 };
    if (half) {
      const m = lerp([x0, x1], 0.36 + 0.28 * half.r(100));
      const left = half.r(101) < 0.5;
      closed(left ? x0 : m, left ? m : x1);
      s = { ...s, x0: left ? m : x0, x1: left ? x1 : m };
    }
    if (mesh) {
      w.stream('detail').surface(Mat.chippedPaint, pick(STEEL, mesh.r(100)), { wear: 0.8 });
      barsUp(w, x0 + 0.05, x1 - 0.05, rail, top + 0.18, reach, 0.12 + 0.05 * mesh.r(101), 0.013);
      for (const y of [1.35 + 0.3 * mesh.r(102), 2.1, top]) w.box(x0, y, reach - 0.012, x1, y + 0.022, reach + 0.012, 'klr');
    }
    const wash = did(o, 'washing');
    if (wash) {
      w.stream('detail').surface(Mat.galvanised, 0xffffff, { wear: 0.8 }).tube([[s.x0 + 0.03, 2.3, reach * 0.6], [s.x1 - 0.03, 2.3, reach * 0.6]], 0.012, 4);
      laundry(w, s.x0 + 0.12, s.x1 - 0.1, 2.29, reach * 0.6, (i) => wash.r(20 + i), 0.55 + 0.4 * wash.r(100));
    } else stowed(w, s, reach, (k) => r(110 + k));
    if (awake(o) && r(37) < 0.7) shadedTube(w, c, lerp([s.x0, s.x1], 0.5), 2.62, 0.1, 0.6, r(38));
  }
  if (r(29) < 0.3) airCon(w, lerp([x0 + 0.48, x1 - 0.48], r(30)), 0.02 + 0.12 * r(31), reach, r(32));
  else if (!bars) w.decal('leak', x0 + r(33) * (x1 - x0 - 0.7), 0.05, x0 + 0.7 + r(33) * (x1 - x0 - 0.7), rail - 0.02, reach, { seed: r(34) });
  if (c.level === f.to) hood(w, x0 - 0.1, x1 + 0.1, c.h + 0.1, reach + 0.1 + 0.2 * r(35), 0.14 + 0.16 * r(36), Mat.rustCorrugated, 0xffffff);
  w.pop();
};

/** Bay window: a shaft of glass and tile from floor to floor, or a box of its own on each. */
export const oriel: Draw = (w, c, o, f) => {
  const { r, reach, y0, y1 } = o;
  const shaft = f.rnd(52) < 0.45;
  const [lo, hi] = clearSpan(c, reach, 0.12);
  const [x0, x1] = [Math.max(lo, o.x0 - 0.05), Math.min(hi, o.x1 + 0.05)];
  const look = lookOf(o, f);
  const cased = did(o, 'boarded') ?? did(o, 'bricked');
  const skin: Finish = cased || r(1) < 0.16 ? f.patch : f.wall;
  w.push().translate(0, 0, o.z);
  w.stream('core').surface(skin.mat, skin.color, worn(skin));
  // Corbel below and slab above, as heavy as this builder liked them.
  const [low, over] = [0.16 + 0.24 * f.rnd(61), 0.12 + 0.14 * f.rnd(62)];
  if (shaft) w.box(x0, 0, 0, x1, y0, reach, 'ktb').box(x0, y1, 0, x1, c.h, reach, 'ktb');
  else {
    const y = y0 - low - 0.12;
    w.box(x0, y0 - low, 0, x1, y0, reach, 'ktb').box(x0, y1, 0, x1, y1 + over, reach, 'ktb');
    w.surface(Mat.stainedConcrete, f.slab, { wear: 0.85 });
    w.quad([x0, y, 0], [x1, y, 0], [x1, y0 - low, reach], [x0, y0 - low, reach]).quad([x0, y1 + over, reach], [x1, y1 + over, reach], [x1, y1 + over + 0.12, 0], [x0, y1 + over + 0.12, 0]);
    for (const [x, s] of [[x0, 0], [x1, 1]] as const) {
      const [p, q, u] = [[x, y, 0], [x, y0 - low, reach], [x, y0 - low, 0]] as const;
      if (s) w.quad(q, p, u, u);
      else w.quad(p, q, u, u);
    }
  }
  if (cased) {
    const { mat, color } = cased.what === 'bricked' ? { mat: Mat.brick, color: 0xa29c8e } : boards(cased.r(100));
    w.stream('core').surface(mat, color, { wear: 0.8 }).box(x0 + 0.01, y0, 0, x1 - 0.01, y1, reach - 0.02, 'ktb');
    if (cased.r(101) < 0.6) w.prop('vent_fan', lerp([x0 + 0.35, x1 - 0.35], cased.r(102)), y1 - 0.45, reach - 0.02, { seed: cased.r(103), wear: 0.8 });
  } else {
    panes(w, x0, x1, y0, y1, reach, did(o, 'film') ? { ...look, seed: look.seed * 0.5 } : look);
    // Posts of the glazing, no two carpenters agreeing on how many.
    const n = Math.round(1.2 + 1.9 * f.rnd(63) + 0.8 * (r(2) - 0.5));
    w.stream('detail').surface(Mat.paintedWood, look.frame, { wear: 0.6 });
    for (let i = 0; i <= n; i++) w.box(x0 + ((x1 - x0) * i) / n - 0.025, y0, reach - 0.02, x0 + ((x1 - x0) * i) / n + 0.025, y1, reach + 0.012, 'ktb');
  }
  w.stream('core').surface(Mat.concrete, f.slab, { wear: 0.8 }).box(x0 - 0.03, y0 - 0.05, 0, x1 + 0.03, y0, reach + 0.05, 'k');
  if (!shaft && !did(o, 'hood') && r(3) < 0.3) w.prop('ac_unit', lerp([x0 + 0.42, x1 - 0.42], r(4)), Math.min(c.h - 0.42, y1 + over + 0.54), 0.02, { seed: r(5), wear: 0.6 });
  w.decal('leak', x0 + 0.1, shaft ? 0.05 : y0 - low + 0.02, x0 + 0.3 + 0.6 * r(6), y0 - 0.06, reach, { seed: r(7) });
  if (look.seed > 0.8 && c.level < 8 && !cased) w.emit((x0 + x1) / 2, 1.6, reach + 0.4, 0xffb878, 0.8);
  w.pop();
};

/** Parapet or bars before something set back into the wall. */
function guard(w: MeshWriter, h: Hole, f: Block, z: number, r: number): void {
  if (h.y0 > 0.6) {
    w.stream('core').surface(Mat.concrete, f.slab, { wear: 0.8 }).box(h.x0, h.y0 - 0.06, z - 0.12, h.x1, h.y0, z + 0.04, 'lr');
    return;
  }
  const top = 0.98 + 0.12 * r;
  w.stream('detail').surface(Mat.chippedPaint, f.paint, { wear: 0.8 });
  barsUp(w, h.x0 + 0.06, h.x1 - 0.06, h.y0, top, z - 0.06, 0.105 + 0.05 * r, 0.016);
  for (const y of [h.y0 + 0.02, top]) w.box(h.x0, y, z - 0.085, h.x1, y + 0.035, z - 0.04, 'klr');
}

/** Room for a recess, clear of the reveals round the corner. */
const deep = (c: WallCtx, o: Home, want: number): boolean => o.z >= 0 && roomBehind(c, { x0: o.x0 - 0.3, x1: o.x1 + 0.3, y0: 0, y1: 1 }, want + o.reveal) >= want + o.reveal;

/** Something that used to be open, closed flush with the front over part of its width. */
function infill(w: MeshWriter, o: Home, f: Block, x0: number, x1: number, r: (k: number) => number): void {
  const y = o.y0 > 0.5 ? o.y0 : 0.85 + 0.25 * r(0);
  const z = o.z - 0.05 - 0.06 * r(1);
  const low = r(2) < 0.5 ? boards(r(3)) : f.patch;
  if (y > o.y0) w.stream('core').surface(low.mat, mixColor(ownPaint(f, r), DUST, 0.15 + 0.35 * r(4)), { wear: 0.8 }).rect(x0, o.y0, x1, y, z);
  const n = Math.max(1, Math.round((x1 - x0) / (0.7 + 0.8 * r(5))));
  for (let i = 0; i < n; i++) {
    const h = { x0: x0 + ((x1 - x0) * i) / n, x1: x0 + ((x1 - x0) * (i + 1)) / n, y0: y, y1: o.y1 };
    if (n > 1 && r(6 + i) < 0.22) w.stream('core').surface(boards(r(12 + i)).mat, 0x8f8876, { wear: 0.8 }).rect(h.x0, h.y0, h.x1, h.y1, z);
    else glazing(w, h, z, lookOf(o, f));
  }
}

/** Balcony within the wall. */
export const loggia: Draw = (w, c, o, f) => {
  const { r } = o;
  const DEEP = 0.75 + 0.25 * f.rnd(64);
  const shut = did(o, 'closed');
  if (shut || !deep(c, o, DEEP)) return infill(w, o, f, o.x0, o.x1, shut ? (k) => shut.r(100 + k) : (k) => r(60 + k));
  const look = lookOf(o, f);
  const front = o.z - o.reveal;
  const back = front - DEEP;
  const own = r(1) < 0.4 ? f.patch : f.wall;
  nook(w, { x0: o.x0, x1: o.x1, y0: 0.02, y1: o.y1, z0: front, depth: DEEP, wall: own.mat, wallColor: shade(own.color, -0.02 - 0.1 * r(2)), floor: Mat.tile, floorColor: 0x7a746a });
  const [wide, tall] = [0.72 + 0.2 * r(3), 2.02 + 0.16 * r(4)];
  const left = r(5) < 0.5;
  const door = left ? o.x0 + 0.1 + 0.15 * r(6) : o.x1 - wide - 0.1 - 0.15 * r(6);
  glazing(w, { x0: door, x1: door + wide, y0: 0.05, y1: tall }, back + 0.03, look);
  const [p, q] = left ? [door + wide + 0.12, o.x1 - 0.15] : [o.x0 + 0.15, door - 0.12];
  if (q - p > 0.45) glazing(w, { x0: p, x1: q, y0: 0.85 + 0.25 * r(7), y1: tall - 0.04 }, back + 0.03, look);
  const taken = did(o, 'taken');
  if (taken) {
    const m = lerp([o.x0, o.x1], 0.38 + 0.24 * taken.r(100));
    if (taken.r(101) < 0.5) infill(w, o, f, o.x0, m, (k) => taken.r(102 + k));
    else infill(w, o, f, m, o.x1, (k) => taken.r(102 + k));
  }
  if (awake(o)) tubeAt(w, c, lerp([o.x0, o.x1], 0.35 + 0.3 * r(13)), o.y1 - 0.01, back + 0.3, 0.6, r(14));
  guard(w, o, f, o.z, r(8));
  aired(w, o, r);
  if (r(9) < 0.4) w.prop('ac_unit_rusty', r(10) < 0.5 ? o.x0 + 0.5 : o.x1 - 0.5, 0.9 + 0.2 * r(11), back, { seed: r(12), wear: 0.7 });
};

/** Washing, sheets, bars and boxes between the front and the wall behind. */
function aired(w: MeshWriter, o: Home, r: (k: number) => number): void {
  const [wash, tarp, bars] = [did(o, 'washing'), did(o, 'sheeted'), did(o, 'barred')];
  const wide = o.x1 - o.x0;
  if (wash) {
    const y = o.y1 - 0.12 - 0.12 * wash.r(100);
    const [a, b] = [o.x0 + 0.1 + wide * 0.3 * wash.r(101), o.x1 - 0.1 - wide * 0.3 * wash.r(102)];
    w.stream('detail').surface(Mat.galvanised, 0xffffff, { wear: 0.8 }).tube([[o.x0, y, o.z - 0.3], [o.x1, y, o.z - 0.3]], 0.012, 4);
    laundry(w, a, b, y - 0.01, o.z - 0.3, (i) => wash.r(20 + i), 0.5 + 0.4 * wash.r(103));
  } else if (tarp) {
    w.stream('core').surface(Mat.tarp, pick(TARPS, tarp.r(100)), { wear: 0.8 });
    const [p, long] = [o.x0 + wide * 0.5 * tarp.r(101), Math.min(wide * 0.5, 0.9 + 1.1 * tarp.r(102))];
    sheet(w, p, Math.max(o.y0 + 0.02, 0.6 + 0.6 * tarp.r(103)), p + long, o.y1 - 0.03, o.z - 0.1, 0.06);
  } else at(w, 0, 0, o.z - o.reveal - 0.55, 0, () => stowed(w, { ...o, y0: 0.02 }, 0.5, (k) => r(110 + k)));
  if (bars) grille(w, { ...o, y0: Math.max(o.y0, 1.02) }, o.z - 0.05, pick(STEEL, bars.r(100)), bars.r(101));
}

/** Open passage along the floor with the front doors on it. */
export const gallery: Draw = (w, c, o, f) => {
  const { r } = o;
  const DEEP = 1 + 0.2 * f.rnd(64);
  const wide = o.x1 - o.x0;
  if (!deep(c, o, DEEP)) return infill(w, o, f, o.x0, o.x1, (k) => r(60 + k));
  const front = o.z - o.reveal;
  const z = front - DEEP;
  nook(w, { x0: o.x0, x1: o.x1, y0: 0.02, y1: o.y1, z0: front, depth: DEEP, wall: f.patch.mat, wallColor: mixColor(f.patch.color, f.wall.color, 0.5), floor: Mat.concreteFloor, floorColor: 0x6d6a62 });
  const n = Math.max(1, Math.round(wide / (2.2 + 0.8 * f.rnd(65))));
  for (let i = 0; i < n; i++) {
    const t = (k: number) => r(130 + i * 16 + k);
    const [x, span] = [o.x0 + (wide * i) / n, wide / n];
    const left = t(0) < 0.5;
    const size = 0.76 + 0.12 * t(1);
    const door = left ? x + 0.1 + 0.2 * t(2) : x + span - size - 0.1 - 0.2 * t(2);
    const color = t(3) < 0.4 ? f.paint : pick([0x6b4a34, 0x7a7a72, 0x3f6f8c, 0x8a3f2e, 0x4f7a5a, 0xa8823c], t(4));
    w.stream('core').surface(t(5) < 0.5 ? Mat.paintedWood : Mat.chippedPaint, color, { wear: 0.7 }).rect(door, 0.03, door + size, 2.1, z + 0.02);
    const [p, q] = left ? [door + size + 0.15, x + span - 0.12] : [x + 0.12, door - 0.15];
    const h = { x0: p, x1: Math.min(q, p + 0.9 + 1 * t(6)), y0: 0.95 + 0.25 * t(7), y1: 2 + 0.2 * t(8) };
    if (q - p > 0.5) {
      glazing(w, h, z + 0.03, { ...lookOf(o, f), seed: Math.max(0, litness(o) - 0.25 * t(9)), mat: t(10) < 0.4 ? Mat.glassFrosted : Mat.window });
      if (t(11) < 0.55) grille(w, h, z + 0.06, pick(STEEL, t(12)), t(13));
    }
    // The gate each family put before its own door.
    if (t(14) < 0.5) grille(w, { x0: door, x1: door + size, y0: 0.05, y1: 2.1 }, z + 0.09, mixColor(color, 0x6a6a64, 0.4), t(15));
  }
  // One lamp a floor has to do.
  const lit = r(8) < 0.8;
  batten(w, lerp([o.x0 + 0.5, o.x1 - 0.5], 0.3 + 0.4 * f.rnd(57)), o.y1 - 0.01, front - 0.35, 0.6, { glow: lit ? 0.4 : 0, light: lit && c.level % 2 === 0 && c.level < 12, mode: r(8) < 0.08 ? 2 : 1 });
  if (wide > 3.4) {
    w.stream('core').surface(f.wall.mat, f.wall.color, worn(f.wall));
    for (let i = 1, k = Math.round(wide / (2.4 + 1.2 * f.rnd(66))); i < k; i++) w.box(o.x0 + (wide * i) / k - 0.13, 0.02, o.z - 0.26, o.x0 + (wide * i) / k + 0.13, o.y1, o.z, 'tb');
  }
  guard(w, o, f, o.z, f.rnd(67));
  // Somebody's half of it has become a room.
  const taken = did(o, 'taken');
  if (taken) {
    const part = wide * (0.25 + 0.3 * taken.r(100));
    if (taken.r(101) < 0.5) infill(w, o, f, o.x0, o.x0 + part, (k) => taken.r(102 + k));
    else infill(w, o, f, o.x1 - part, o.x1, (k) => taken.r(102 + k));
  }
  aired(w, o, r);
  if (c.wall.edge === 0) w.anchor('perch', (o.x0 + o.x1) / 2, o.y0, o.z);
};

/** Strip of steel windows, each trade behind it with a mind of its own. */
export const ribbon: Draw = (w, c, o, f) => {
  const { whole, r } = o;
  const width = whole.x1 - whole.x0;
  const n = Math.max(2, Math.round(width / (0.75 + 0.5 * f.rnd(58))));
  const look = lookOf(o, f);
  const z = o.z - Math.min(o.reveal, 0.16);
  const [board, fan, louvred, split, film] = [did(o, 'boarded'), did(o, 'fan'), did(o, 'louvred'), did(o, 'split'), did(o, 'film')];
  const hit = (a: { r(k: number): number }, i: number, share: number) => a.r(100) * n > i - share * n * a.r(101) - 0.5 && a.r(100) * n < i + 1;
  for (let i = 0; i < n; i++) {
    const p: Hole = { x0: Math.max(o.x0, whole.x0 + (width * i) / n), x1: Math.min(o.x1, whole.x0 + (width * (i + 1)) / n), y0: o.y0, y1: o.y1 };
    if (p.x1 - p.x0 < 0.01) continue;
    // Neighbouring lights belong to one workshop.
    const shop = Math.floor(i / (1.5 + 2 * r(1)) + r(2));
    const seed = Math.max(0, look.seed * (0.45 + 0.55 * r(130 + shop)) - i * 0.002);
    const frosted = film || (split && (split.r(100) < 0.5 ? i < n * split.r(101) : i > n * split.r(101)));
    if (board && hit(board, i, 0.4)) w.stream('core').surface(boards(board.r(110 + i)).mat, 0x8f8a7c, { wear: 0.8 }).rect(p.x0, p.y0, p.x1, p.y1, z + 0.03);
    else if (louvred && hit(louvred, i, 0.4)) {
      w.stream('core').surface(Mat.galvanised, 0x8d8a80, { wear: 0.85 });
      for (let y = p.y0; y < p.y1 - 0.02; y += 0.13) w.quad([p.x0, y, z + 0.09], [p.x1, y, z + 0.09], [p.x1, y + 0.13, z], [p.x0, y + 0.13, z]);
    } else if (fan && hit(fan, i, 0.3) && p.x1 - p.x0 > 0.5) {
      const y = p.y1 - 0.45 - 0.15 * fan.r(110);
      glazing(w, { ...p, y1: y }, z, { ...look, seed });
      w.stream('core').surface(Mat.plywood, 0x8a8576, { wear: 0.8 }).rect(p.x0, y, p.x1, p.y1, z + 0.02);
      w.prop(fan.r(111 + i) < 0.6 ? 'vent_fan' : 'vent_fan_box', (p.x0 + p.x1) / 2, (y + p.y1) / 2, z + 0.02, { seed: fan.r(120 + i), wear: 0.9, scale: 0.85 });
    } else glazing(w, p, z, { ...look, seed, wear: 0.5 + 0.4 * r(160 + i), mat: frosted ? Mat.glassFrosted : Mat.window });
  }
  w.stream('detail').surface(Mat.chippedPaint, look.frame, { wear: 0.7 });
  for (let i = 1; i < n; i++) {
    const x = whole.x0 + (width * i) / n;
    if (x > o.x0 + 0.02 && x < o.x1 - 0.02) w.box(x - 0.03, o.y0, z, x + 0.03, o.y1, z + 0.07, 'ktb');
  }
  if (f.rnd(68) < 0.6) w.box(o.x0, lerp([o.y0, o.y1], 0.62 + 0.14 * f.rnd(69)), z, o.x1, lerp([o.y0, o.y1], 0.62 + 0.14 * f.rnd(69)) + 0.05, z + 0.05, 'klr');
  if (!o.on.l && !o.on.r) sill(w, o, o.z, f.slab, r(3));
  else w.stream('core').surface(Mat.concrete, f.slab, { wear: 0.8 }).box(o.x0, o.y0 - 0.06, o.z - 0.1, o.x1, o.y0, o.z + 0.05, 'k');
  if (f.eyebrows && !did(o, 'hood')) eyebrow(w, o.x0 - (o.on.l ? 0 : 0.05), o.x1 + (o.on.r ? 0 : 0.05), o.y1 + 0.08, 0.2 + 0.24 * f.rnd(54), f.slab, o.z);
  if (c.opposite > 3 && r(4) < 0.35) for (let i = 0, x = o.x0 + 0.5 + r(5) * 1.2; x < o.x1 - 0.45 && i < 3; i++, x += 0.95 + r(6 + i) * 2.2) if (o.y0 > 0.95) airCon(w, x, o.y0 - 1 + 0.1 * r(10 + i), o.z, r(14 + i));
};

/** Loading doors one above another; a hoist beam where they end. */
export const dock: Draw = (w, c, o, f) => {
  const { r, z } = o;
  const m = (o.x0 + o.x1) / 2;
  const back = z - o.reveal + 0.02;
  const open = did(o, 'opened');
  w.stream('core').surface(open ? Mat.darkMetal : pick([Mat.chippedPaint, Mat.metal, Mat.corrugated], r(1)), open ? 0x0f0f10 : mixColor(f.paint, 0x7a766c, 0.15 + 0.45 * r(2)), { wear: 0.85 }).rect(o.x0, o.y0, o.x1, o.y1, back);
  if (open) glazing(w, o, back + 0.01, { ...lookOf(o, f), frame: 0x3b3a38, wear: 0.9 });
  w.stream('detail').surface(Mat.rust, 0xffffff, { wear: 0.8 });
  if (!open) for (const x of [o.x0 + 0.05, m - 0.02, o.x1 - 0.09]) w.box(x, o.y0, back, x + 0.04, o.y1, back + 0.035, 'ktb');
  if (did(o, 'chained')) w.surface(Mat.galvanised, 0x9a968a, { wear: 0.8 }).tube([[m - 0.12, 1.25, back + 0.05], [m, 1.05, back + 0.09], [m + 0.12, 1.25, back + 0.05]], 0.012, 4);
  for (const y of [0.45, 0.95]) w.box(o.x0, y, z - 0.04, o.x1, y + 0.035, z - 0.005, 'klr');
  const out = 0.22 + 0.24 * r(3);
  w.surface(Mat.diamondPlate, 0x8a867c, { wear: 0.9 }).box(o.x0 - 0.1, -0.06, z, o.x1 + 0.1, 0.02, z + out, 'k');
  w.decal('grime', o.x0, o.y0, o.x1, o.y1, back + 0.005, { seed: r(4) });
  if (c.level !== f.to) return;
  w.stream('core').surface(Mat.rust, 0xffffff, { wear: 0.7 }).box(m - 0.07, 2.86, z - 0.1, m + 0.07, 3.08, z + 1.25, 'k');
  w.stream('detail').surface(Mat.darkMetal, 0x2a2c2e).box(m - 0.1, 2.62, z + 0.92, m + 0.1, 2.86, z + 1.14, 't').tube([[m, 2.62, z + 1.03], [m, 1.7, z + 1.03]], 0.012, 4);
};

/** Public stairs behind a concrete screen, lit all night by a tube on each landing. */
export const stairwell: Draw = (w, c, o, f) => {
  const [y0, y1] = [o.y0, o.y1];
  const kind = f.rnd(48);
  const back = o.z - o.reveal;
  const [m, tall] = [(o.x0 + o.x1) / 2, y1 - y0];
  if (did(o, 'boarded')) return void w.stream('core').surface(boards(o.r(1)).mat, 0x8a867a, { wear: 0.9 }).rect(o.x0, y0, o.x1, y1, back + 0.05);
  if (tall < 1.6) {
    // A light for every landing.
    w.stream('core').surface(Mat.glassFrosted, 0x9a978c, { seed: 0.99, glow: 0.16, wear: 0.8 }).rect(o.x0, y0, o.x1, y1, back + 0.05, [0, 0, 1, 1]);
    return;
  }
  if (kind < 0.35) {
    w.stream('core').surface(Mat.glassBlock, 0xd8ffe6, { seed: 0.99, glow: 0.12, wear: 0.8 }).rect(o.x0, y0, o.x1, y1, back + 0.08);
    if (c.level < 10) face(w, o.x0, y0, o.x1, y1, o.z - 0.04, FLUORESCENT, 0.2, 0.5, { mode: 0, range: 7 });
    return;
  }
  const z = back - 0.35;
  w.stream('core').surface(Mat.plaster, 0xa9b0a2, { wear: 0.9 }).rect(o.x0 - 0.1, y0, o.x1 + 0.1, y1, z);
  w.quad([o.x0 - 0.1, y0, back], [o.x0 - 0.1, y0, z], [o.x0 - 0.1, y1, z], [o.x0 - 0.1, y1, back]).quad([o.x1 + 0.1, y0, z], [o.x1 + 0.1, y0, back], [o.x1 + 0.1, y1, back], [o.x1 + 0.1, y1, z]);
  w.surface(Mat.concrete, 0x86837a, { wear: 0.8 });
  // Slats run through from floor to floor.
  const pitch = 0.24 + 0.34 * f.rnd(49);
  for (let y = o.whole.y0 + pitch * Math.ceil((y0 - o.whole.y0 + 0.01) / pitch); y < y1; y += pitch) w.box(o.x0, y - 0.03, back + 0.04, o.x1, y + 0.03, back + 0.13, 'klr');
  for (const x of kind < 0.7 ? [o.x0 + 0.24, o.x1 - 0.24] : [m]) w.box(x - 0.025, y0, back + 0.05, x + 0.025, y1, back + 0.12, 'ktb');
  batten(w, m, Math.min(y1, 2.9), back - 0.18, Math.min(0.6, o.x1 - o.x0 - 0.1), { glow: 0.42, mode: o.r(2) < 0.1 ? 2 : 0, light: c.level < 10 });
};

export const terraceDoor: Draw = (w, c, o, f) => doorUnit(w, c, o, mixColor(f.paint, 0x6a6a64, 0.3), o.r(20), o.z, o.reveal);

/** Tall light between two fins, with a panel below it. */
export const fin: Draw = (w, _c, o, f) => {
  const { z } = o;
  const look = lookOf(o, f);
  const back = z - o.reveal + 0.05;
  const [closed, fan] = [did(o, 'boarded') ?? did(o, 'bricked'), did(o, 'fan')];
  if (closed) {
    const { mat, color } = closed.what === 'bricked' ? { mat: Mat.brick, color: 0xa79f90 } : boards(closed.r(100));
    w.stream('core').surface(mat, color, { wear: 0.8 }).rect(o.x0, o.y0, o.x1, o.y1, z - 0.03 - 0.06 * closed.r(101));
    return;
  }
  if (fan) {
    const y = lerp([o.y0, o.y1], 0.45 + 0.25 * fan.r(100));
    glazing(w, { ...o, y1: y }, back, look);
    w.stream('core').surface(Mat.galvanised, 0x9a968a, { wear: 0.8 }).rect(o.x0, y, o.x1, o.y1, back + 0.03);
    w.prop('vent_fan', (o.x0 + o.x1) / 2, y + 0.3, back + 0.03, { seed: fan.r(101), wear: 0.8, scale: Math.min(1, (o.x1 - o.x0) / 0.62) });
  } else glazing(w, o, back, { ...look, mat: did(o, 'film') ? Mat.glassFrosted : Mat.window });
  const y = lerp([o.y0, o.y1], 0.6 + 0.12 * f.rnd(70));
  w.stream('core').surface(Mat.metal, look.frame, { wear: 0.6 }).box(o.x0, y, back, o.x1, y + 0.05, back + 0.05, 'klr');
};
