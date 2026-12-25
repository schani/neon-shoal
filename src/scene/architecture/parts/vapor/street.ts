import { Mat, type MeshWriter, SIGN_SLOTS } from '../../../../engine';
import type { WallCtx } from '../../context';
import { type Choices, choose, downlight, face, HALOGEN, mixColor, shade, sheet, sheltered, slats, TUNGSTEN, wallSign } from '../common';
import { doorLamp, eyebrow, frame, free, leaf, weather } from './facade';
import { steelLetters, wordWidth } from './letters';
import { line, tubeOf } from './neon';
import { body, chrome, lit, type Look, steel, stone, trim } from './look';
import { cut, nose, type Opening, openWall, type Path, plate, sheetAlong, stand, sweep } from './outline';
import type { Unit } from './plan';

type Front = 'hotel' | 'cinema' | 'shop' | 'shut' | 'flats' | 'back';

/** Height of the stone at the foot of the wall. */
const plinthOf = (k: Look): number => 0.35 + 0.45 * k.rnd(100);
/** Boards with dark lettering on a lit panel. */
const LETTERBOARDS = SIGN_SLOTS.wide.filter((s) => s.kind === 'lightbox');

const TRADES: Choices<Front> = [['shop', 4], ['flats', 2.2], ['shut', 1.8], ['hotel', 1.6], ['cinema', 1.4]];
/** What trades behind this wall. Houses next to each other start the list in different places. */
function kindOf(c: WallCtx, k: Look): Front {
  if (!c.door) return 'back';
  const t = (c.building.family(8) / 8 + c.frnd(c.wall.edge, 40) * 0.7) % 1;
  const kind = choose(TRADES, k.kind === 'blind' && c.w > 5 ? 0.9 : t);
  if ((kind === 'cinema' || kind === 'hotel') && (c.w < 5.2 || c.opposite < 5)) return c.w > 3.4 ? 'shop' : 'flats';
  if (kind === 'shop' && c.w < 3.4) return 'flats';
  if (kind === 'shut' && c.w < 3.2) return 'flats';
  return kind;
}

interface Hole extends Opening {
  unit: Unit;
}

/** Ground floor: a stone plinth and whatever trades here. */
export function groundFloor(w: MeshWriter, c: WallCtx, k: Look, p: Path): void {
  const kind = kindOf(c, k);
  const foot = plinthOf(k);
  const e = c.wall.edge;
  const m = c.w / 2;
  const { a, b, arc } = free(c, p);
  const holes: Hole[] = [];
  const hole = (u0: number, u1: number, y0: number, y1: number, deep: number, fill: (q: Path) => void) => holes.push({ u0, u1, y0, y1, deep, fill, unit: { fill: 'sash', u0, u1, y0, y1, deep, brow: 0, acts: [] } });
  const r = (i: number) => c.rnd(500 + e * 50 + i);

  const small = (u0: number, u1: number, y0: number, y1: number, seed: number, frosted = false) =>
    hole(u0, u1, y0, y1, 0.2, (q) => {
      w.stream('core').surface(frosted ? Mat.glassFrosted : Mat.window, k.steel, { seed, wear: 0.9 });
      sheetAlong(w, q, y0, y1, -0.18);
      frame(w, k, q, y0, y1, -0.18);
      if (seed > 0.4 && u0 > p.x0) bars(w, k, u0, u1, y0, y1);
    });
  const curved = arc < a - 0.5;
  const blocks = (u0: number, u1: number, y0: number, y1: number, seed: number) =>
    hole(u0, u1, y0, y1, 0.14, (q) => {
      w.stream('core').surface(Mat.glassBlock, 0xffc890, { seed, wear: 0.6 });
      sweep(w, q, [y0, -0.08, y1, -0.08]);
    });

  if (kind === 'hotel') hotel(w, c, k, m, hole, blocks);
  else if (kind === 'cinema') cinema(w, c, k, m, hole);
  else if (kind === 'shop') shop(w, c, k, a, b, r, hole);
  else if (kind === 'shut') shut(w, c, k, m, r, hole);
  else if (kind === 'flats') {
    door(w, c, k, m, r(1), hole);
    if (m - 0.95 - a > 0.8) small(Math.max(a, m - 2), m - 0.95, 1.15, 2.35, r(2));
    if (b - m - 0.95 > 0.8) small(m + 0.95, Math.min(b, m + 2), 1.15, 2.35, r(3), r(3) < 0.4);
  } else if (b - a > 1.6 && c.opposite > 3) {
    const n = b - a > 4.4 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const x = a + ((b - a) * (i + 0.5)) / n;
      if (r(i + 4) < 0.7) small(x - 0.6, x + 0.6, 1.2, 2.35, r(i + 2), r(i) < 0.4);
    }
  }
  if (curved) {
    if (kind === 'back' || kind === 'flats') small(arc + 0.2, a - 0.15, 1.15, 2.4, r(8), r(9) < 0.5);
    else blocks(arc + 0.25, a - 0.25, 0.6, 2.7, 0.93);
  }

  body(w.stream('core'), k);
  openWall(w, p, c.h, holes);
  plinth(w, p, k, holes);
  // Over whoever trades here, the owner had a line of it too.
  if (kind !== 'back' && kind !== 'flats' && k.tubes !== 'none' && c.frnd(e, 52) < 0.65) line(w, p, a + 0.1, b - 0.1, c.h - 0.14, tubeOf(k, c.frnd(e, 53), 0.12), 1.3);
  const units = holes.map((o) => o.unit);
  weather(w, c, k, units, a, b, foot, kind === 'back' ? c.h : 3);
  for (let x = a; x < b - 1; x += 1.6) if (units.every((o) => o.y0 > 0.8 || o.u1 < x || o.u0 > x + 1.5)) w.decal('grime', x, foot, x + 1.5, foot + 0.7, 0, { seed: r(20 + Math.round(x)), opacity: 0.7 });
  if (kind === 'flats' || kind === 'back') meters(w, c, k, units, a, b, r(10));
}

type AddHole = (u0: number, u1: number, y0: number, y1: number, deep: number, fill: (q: Path) => void) => void;

/** Stone facing at the foot of the wall, broken by whatever reaches the ground. */
function plinth(w: MeshWriter, p: Path, k: Look, holes: readonly Hole[]): void {
  const foot = plinthOf(k);
  let u = p.u[0]!;
  const end = p.u[p.u.length - 1]!;
  const profile = [0, 0.035, foot - 0.02, 0.035, foot, 0.012, foot, 0];
  stone(w.stream('core'), k);
  const run = (to: number) => {
    if (to - u > 0.05) sweep(w, cut(p, u, to), profile);
  };
  for (const o of holes.filter((h) => h.y0 < foot).sort((x, y) => x.u0 - y.u0)) {
    run(o.u0 - 0.02);
    u = o.u1 + 0.02;
  }
  run(end);
}

/** Deco grille: verticals and one sunk arc. */
function bars(w: MeshWriter, k: Look, x0: number, x1: number, y0: number, y1: number): void {
  steel(w.stream('detail'), k);
  const n = Math.round((x1 - x0) / 0.13);
  for (let i = 1; i < n; i++) w.box(x0 + ((x1 - x0) * i) / n - 0.007, y0, -0.05, x0 + ((x1 - x0) * i) / n + 0.007, y1, -0.036, 'ktb');
  for (const y of [y0 + 0.12, y1 - 0.12, (y0 + y1) / 2]) w.box(x0, y - 0.012, -0.034, x1, y + 0.012, -0.026, 'klr');
}

function door(w: MeshWriter, c: WallCtx, k: Look, x: number, seed: number, hole: AddHole): void {
  hole(x - 0.5, x + 0.5, 0, 2.15, 0.22, () => {
    leaf(w, k, x - 0.5, x + 0.5, 2.15, -0.22, seed);
    doorLamp(w, c, x, 2.46, seed);
  });
  if (seed < 0.6) eyebrow(w, k, cut2(x - 0.85, x + 0.85), 2.62, 0.55);
}

/** A straight stretch of wall at z = 0. */
const cut2 = (x0: number, x1: number): Path => ({ x: [x0, x1], z: [0, 0], mx: [0, 0], mz: [1, 1], nx: [0, 0], nz: [1, 1], u: [x0, x1], first: 0, x0, x1, lx: 0, lz: 0, rx: 1, rz: 0, width: x1 - x0 });

/** Pair of glazed steel doors with push bars. */
function glazedDoors(w: MeshWriter, k: Look, x0: number, x1: number, y1: number, z: number, seed: number, leaves: number): void {
  w.stream('core').surface(Mat.shopWindow, k.steel, { seed, wear: 0.5, glow: 0.12 }).rect(x0, 0.04, x1, y1, z, [0, 0, 1, 1]);
  face(w, x0, 0.4, x1, y1, 0.03, 0xffecd2, 0.25, 0.8, { shadow: 0.5 });
  w.stream('detail');
  for (let i = 0; i <= leaves; i++) {
    const x = x0 + ((x1 - x0) * i) / leaves;
    chrome(w).box(x - 0.035, 0, z, x + 0.035, y1, z + 0.06, 'kbt');
    if (i === leaves) break;
    const [a, b] = [x + 0.1, x + (x1 - x0) / leaves - 0.1];
    w.tube([[a, 1.02, z + 0.07], [b, 1.02, z + 0.07]], 0.016, 5);
  }
  chrome(w).box(x0, y1 - 0.09, z, x1, y1, z + 0.06, 'kt').box(x0, 0, z, x1, 0.16, z + 0.05, 'kb');
}

/** Chrome-banded canopy with bulbs along its lip and in its soffit. */
function canopy(w: MeshWriter, c: WallCtx, k: Look, x0: number, x1: number, reach: number, y0: number, y1: number, r: number, seed: number): Path {
  const q = nose(x0, x1, reach, r, 6);
  trim(w.stream('core'), k);
  sweep(w, q, [y0, 0, y1, 0]);
  plate(w, q, y0, false);
  w.surface(Mat.bitumen, 0x55524c, { wear: 0.9 });
  plate(w, q, y1 - 0.02, true);
  chrome(w.stream('detail'));
  for (const y of [y0 + 0.015, (y0 + y1) / 2 - 0.02, y1 - 0.055]) sweep(w, q, [y, 0, y, 0.022, y + 0.04, 0.022, y + 0.04, 0]);
  // Bulbs under the lip.
  const u1 = q.u[q.u.length - 1]!;
  const n = Math.floor((u1 - 0.3) / 0.24);
  let on = 0;
  for (let i = 0; i <= n; i++) {
    const alive = c.rnd(600 + i + Math.floor(seed * 50)) > 0.16;
    if (alive) on++;
    stand(w, q, 0.15 + i * 0.24, () => {
      w.surface(Mat.darkMetal, 0x4a4640).cylinder(0, y0 - 0.035, -0.12, y0, 0.026, 0.026, 6, 'none');
      if (alive) lit(w, TUNGSTEN, 0.62);
      else w.surface(Mat.plastic, 0x8f8a80, { wear: 0.4 });
      w.cylinder(0, y0 - 0.062, -0.12, y0 - 0.035, 0.03, 0.036, 6, 'none').cylinder(0, y0 - 0.09, -0.12, y0 - 0.062, 0.012, 0.03, 6, 'none');
    });
  }
  downlight(w, (x0 + x1) / 2, y0 - 0.1, reach * 0.6, HALOGEN, 26 * on, 1.35, { w: (x1 - x0) * 0.7, shadow: 0.7 });
  return q;
}

/** Double doors between lit glass-block panels, terrazzo threshold, canopy with the name on it. */
function hotel(w: MeshWriter, c: WallCtx, k: Look, m: number, hole: AddHole, blocks: (u0: number, u1: number, y0: number, y1: number, seed: number) => void): void {
  const e = c.wall.edge;
  const v = (n: number) => k.rnd(110 + n);
  const [half, head] = [0.75 + 0.35 * v(0), 2.3 + 0.25 * v(1)];
  hole(m - half, m + half, 0, head, 0.3, () => glazedDoors(w, k, m - half, m + half, head, -0.27, 0.95, v(2) < 0.7 ? 2 : 1));
  const [gap, wide, low] = [0.2 + 0.25 * v(3), 0.35 + 0.35 * v(4), 0.25 + 0.7 * v(5)];
  for (const s of v(6) < 0.6 ? [-1, 1] : v(6) < 0.8 ? [-1] : [1]) blocks(s < 0 ? m - half - gap - wide : m + half + gap, s < 0 ? m - half - gap : m + half + gap + wide, low, head, 0.96);
  const [out, y0, y1] = [half + gap + wide + 0.15, head + 0.28, head + 0.52 + 0.2 * v(7)];
  const reach = 1.1 + 0.8 * v(8);
  canopy(w, c, k, m - out, m + out, reach, y0, y1, 0.25 + 0.65 * v(9), c.frnd(e, 41));
  sheltered(w, m - out, m + out);
  const h = 0.32 + 0.14 * v(10);
  if (wordWidth(k.name, h) < out * 1.8) steelLetters(w, k.name, m, y1, reach - 0.2, h, { paint: k.steel, lamp: k.letters, seed: k.rnd(31), alive: 0.88 });
  threshold(w, m - half - 0.4, m + half + 0.4, 0.5 + 0.5 * v(11));
  w.anchor('door', m, 0, 0.9);
  for (const s of [-1, 1]) if (c.frnd(e, 42 + s) < 0.7) w.prop(c.frnd(e, 48 + s) < 0.5 ? 'pachira_tall' : 'pachira', m + s * (out + 0.2), 0, 0.45, { yaw: s * 2, seed: c.frnd(e, 43) });
  if (c.w / 2 > out + 0.95) poster(w, m + out + 0.3, m + out + 0.85, 1, 1.9, c.frnd(e, 44));
}

/** Marquee with a letterboard and a field of bulbs, doors, a poster case on each side. */
function cinema(w: MeshWriter, c: WallCtx, k: Look, m: number, hole: AddHole): void {
  const e = c.wall.edge;
  const v = (n: number) => k.rnd(110 + n);
  const half = Math.min(1.4 + 0.5 * v(0), c.w / 2 - 0.95);
  hole(m - half, m + half, 0, 2.45, 0.35 + 0.3 * v(1), () => glazedDoors(w, k, m - half, m + half, 2.45, -0.3 - 0.3 * v(1), 0.94, 3 + Math.floor(3 * v(2))));
  threshold(w, m - half, m + half, 0.6);
  const [x0, x1, y0, y1, reach] = [m - half - 0.3 - 0.3 * v(3), m + half + 0.3 + 0.3 * v(4), 2.66, 3.18 + 0.2 * v(5), 1.3 + 0.7 * v(6)];
  canopy(w, c, k, x0, x1, reach, y0, y1, 0.15 + 0.6 * v(7), c.frnd(e, 42));
  sheltered(w, x0, x1);
  const board = LETTERBOARDS[Math.floor(c.frnd(e, 45) * LETTERBOARDS.length)]!;
  const bw = Math.min(x1 - x0 - 0.2 - 1.3 * v(7), (y1 - y0 - 0.12) * board.aspect);
  const bh = bw / board.aspect;
  const y = (y0 + y1 - bh) / 2;
  w.stream('core').surface(Mat.sign, 0xffffff, { glow: 0.3, seed: c.frnd(e, 46) }).rect(m - bw / 2, y, m + bw / 2, y + bh, reach + 0.03, board.uv);
  chrome(w.stream('detail'));
  for (const yy of [y - 0.04, y + bh]) w.box(m - bw / 2 - 0.04, yy, reach, m + bw / 2 + 0.04, yy + 0.04, reach + 0.05, 'k');
  face(w, m - bw / 2, y, m + bw / 2, y + bh, reach + 0.1, 0xfff0d8, 0.3, 0.6);
  for (const s of [-1, 1]) if (c.frnd(e, 49 + s) < 0.8) poster(w, m + s * (half + 0.4) - 0.28, m + s * (half + 0.4) + 0.28, 0.85 + 0.2 * v(8), 1.8 + 0.2 * v(8), c.frnd(e, 47 + s));
  w.anchor('door', m, 0, 0.9);
}

/** Terrazzo laid in front of an entrance, edged in brass. */
function threshold(w: MeshWriter, x0: number, x1: number, reach: number): void {
  w.stream('core').surface(Mat.terrazzo, 0x9a9186, { wear: 0.7 }).quad([x0, 0.022, reach], [x1, 0.022, reach], [x1, 0.022, -0.5], [x0, 0.022, -0.5]);
  w.rect(x0, 0, x1, 0.022, reach);
  w.stream('detail').surface(Mat.steel, 0x9a8250, { wear: 0.6 }).quad([x0, 0.024, reach - 0.06], [x1, 0.024, reach - 0.06], [x1, 0.024, reach - 0.085], [x0, 0.024, reach - 0.085]);
}

/** Poster behind glass in a steel case, lit from its head. */
function poster(w: MeshWriter, x0: number, x1: number, y0: number, y1: number, seed: number): void {
  chrome(w.stream('detail'));
  w.box(x0 - 0.05, y0 - 0.05, 0, x1 + 0.05, y0, 0.08, 'k').box(x0 - 0.05, y1, 0, x1 + 0.05, y1 + 0.07, 0.1, 'k').box(x0 - 0.05, y0, 0, x0, y1, 0.08, 'ktb').box(x1, y0, 0, x1 + 0.05, y1, 0.08, 'ktb');
  w.surface(Mat.plywood, 0x6b5a44).rect(x0, y0, x1, y1, 0.012);
  w.decal('poster', x0 + 0.02, y0 + 0.02, x1 - 0.02, y1 - 0.02, 0.014, { seed });
  lit(w, 0xffe2bc, 0.4).quad([x0, y1 - 0.002, 0.07], [x0, y1 - 0.002, 0.03], [x1, y1 - 0.002, 0.03], [x1, y1 - 0.002, 0.07]);
}

/** Shop: plate glass over a low stall riser, a door beside it, a tired awning. */
function shop(w: MeshWriter, c: WallCtx, k: Look, a: number, b: number, r: (i: number) => number, hole: AddHole): void {
  const m = c.w / 2;
  const right = r(11) < 0.5;
  const [low, high] = [0.2 + 0.6 * r(18), 2.3 + 0.25 * r(19)];
  const wide = Math.min(1.9, (b - a) / 2 - 0.35);
  const [g0, g1] = right ? [m + 0.7, m + 0.7 + wide] : [m - 0.7 - wide, m - 0.7];
  const open = r(12) < 0.7;
  const seed = open ? 0.75 + 0.25 * r(13) : 0.1;
  const end = Math.min(b, g1);
  const from = Math.max(a, g0);
  if (end - from > 0.3) hole(from, end, low, high, 0.16, (q) => {
    w.stream('core').surface(Mat.shopWindow, k.steel, { seed, wear: 0.7 });
    sheetAlong(w, q, low, high, -0.14);
    frame(w, k, q, low, high, -0.14, 0.06);
    if (open) face(w, from, low + 0.1, end, high, 0.03, 0xffecd2, 0.25, 0.8, { shadow: 0.5 });
  });
  hole(m - 0.5, m + 0.5, 0, 2.2, 0.2, () => {
    w.stream('core').surface(Mat.shopWindow, k.steel, { seed: seed * 0.98, wear: 0.8 }).rect(m - 0.5, 0.04, m + 0.5, 2.2, -0.18, [0, 0, 1, 1]);
    steel(w.stream('detail'), k);
    for (const [x0, x1, y0, y1] of [[m - 0.5, m - 0.42, 0, 2.2], [m + 0.42, m + 0.5, 0, 2.2], [m - 0.42, m + 0.42, 0, 0.22], [m - 0.42, m + 0.42, 2.12, 2.2]] as const) w.box(x0, y0, -0.18, x1, y1, -0.13, 'k');
    chrome(w).box(m + 0.34, 0.9, -0.13, m + 0.38, 1.3, -0.08, 'k');
  });
  w.anchor('door', m, 0, 0.8);
  w.anchor('counter', (from + end) / 2, 0.9, 0.5);
  const [x0, x1] = [Math.max(a - 0.1, Math.min(from, m - 0.55) - 0.1), Math.min(b + 0.1, Math.max(end, m + 0.55) + 0.1)];
  if (r(14) < 0.62) {
    const drop = 0.2 + 0.2 * r(21);
    awning(w, x0, x1, Math.max(high + 0.3, 2.6 + drop), 0.8 + 0.6 * r(20), drop, r(15) < 0.6 ? k.cloth : mixColor(k.cloth, 0x7a7468, 0.5));
    sheltered(w, x0, x1);
  }
  else {
    eyebrow(w, k, cut2(x0, x1), high + 0.14, 0.45 + 0.35 * r(20));
    if (open) downlight(w, m, 2.55, 0.35, HALOGEN, 140, 1.2, { shadow: 0.5 });
  }
  wallSign(w, 'wide', r(16), (x0 + x1) / 2, high + 0.38, 0.34 + 0.14 * r(22), (x1 - x0) * (0.6 + 0.4 * r(23)), open ? k.lamp : 0x9a948a, open ? 0.3 : 0.02);
  if (!right && b - m > 1.3) w.prop('ac_condenser', b - 0.6, 0.02, 0.56, { seed: r(17), wear: 0.8 });
}

/** Canvas on a folding frame, faded along the front, sagging between its arms. */
export function awning(w: MeshWriter, x0: number, x1: number, y: number, reach: number, drop: number, color: number): void {
  const n = Math.max(2, Math.round((x1 - x0) / 0.55));
  w.stream('core');
  for (let i = 0; i < n; i++) {
    const [a, b] = [x0 + ((x1 - x0) * i) / n, x0 + ((x1 - x0) * (i + 1)) / n];
    w.surface(Mat.tarp, i % 2 ? color : mixColor(color, 0xb9ae9c, 0.7), { wear: 0.9 });
    const mid = y - drop * 0.5 - 0.07;
    for (const [ya, za, yb, zb] of [[y, 0.03, mid, reach * 0.5], [mid, reach * 0.5, y - drop, reach]] as const) {
      w.quad([a, yb, zb], [b, yb, zb], [b, ya, za], [a, ya, za]);
      w.quad([a, ya - 0.008, za], [b, ya - 0.008, za], [b, yb - 0.008, zb], [a, yb - 0.008, zb]);
    }
    sheet(w, a, y - drop - 0.15 - 0.03 * (i % 2), b, y - drop, reach);
  }
  w.stream('detail').surface(Mat.galvanised, 0x9a978e, { wear: 0.9 }).tube([[x0, y - drop, reach - 0.01], [x1, y - drop, reach - 0.01]], 0.018, 5);
  for (const x of [x0 + 0.05, x1 - 0.05]) w.tube([[x, y - drop - 0.4, 0], [x, y - drop, reach - 0.02]], 0.014, 4).tube([[x, y - 0.02, 0.03], [x, y - drop - 0.01, reach - 0.02]], 0.01, 4);
}

/** Shop given up or closed for the night. */
function shut(w: MeshWriter, c: WallCtx, k: Look, m: number, r: (i: number) => number, hole: AddHole): void {
  const half = Math.min(1.5, c.w / 2 - 0.5);
  hole(m - half, m + half, 0, 2.5, 0.2, () => {
    w.stream('core').surface(Mat.shutter, mixColor(k.steel, 0x8a857a, 0.5), { wear: 0.9 });
    slats(w, m - half, 0, m + half, 2.5, -0.1);
    w.stream('detail').surface(Mat.galvanised, 0x8b887e, { wear: 0.9 }).box(m - half, 0, -0.1, m + half, 0.06, -0.06, 'kb').box(m - half, 2.28, -0.1, m + half, 2.5, 0.02, 'kt');
    for (const s of [-1, 1]) w.box(m + s * half - (s > 0 ? 0.05 : 0), 0, -0.12, m + s * half + (s > 0 ? 0 : 0.05), 2.28, -0.04, 'ktb');
    if (r(20) < 0.7) w.decal('tag', m - half + 0.2 + r(21), 0.6, m - half + 1.5 + r(21), 1.5, -0.085, { seed: r(22) });
    if (r(23) < 0.6) w.decal('flyers', m + 0.1, 0.9, m + 0.9, 1.7, -0.085, { seed: r(24) });
    w.decal('rust', m - half, 0, m + half, 0.7, -0.085, { seed: r(25), opacity: 0.8 });
  });
  w.anchor('door', m, 0, 0.8);
  eyebrow(w, k, cut2(m - half - 0.15, m + half + 0.15), 2.68, 0.5);
  wallSign(w, 'wide', r(26), m, 2.9, 0.36, half * 2, 0x9a958c, 0.02);
  if (r(27) < 0.4) doorLamp(w, c, m + half + 0.25, 2.4, r(28));
}

/** Electricity meters, their conduits, and whatever leans against a side wall. */
function meters(w: MeshWriter, c: WallCtx, k: Look, units: readonly Unit[], a: number, b: number, seed: number): void {
  const x = seed < 0.5 ? a + 0.3 : b - 0.6;
  if (!units.every((o) => o.u1 < x - 0.4 || o.u0 > x + 0.7)) return;
  w.prop(seed < 0.25 || seed > 0.75 ? 'meter_row' : 'electric_box', x + 0.15, 1.35, 0, { seed, wear: 0.8 });
  w.stream('detail').surface(Mat.galvanised, 0x8f8c84, { wear: 0.9 });
  for (const d of [0, 0.07]) w.cylinder(x + d, 1.6, 0.035, c.h, 0.014, 0.014, 5, 'none');
  w.surface(Mat.plastic, shade(k.wall, -0.25), { wear: 0.8 }).cylinder(x + 0.35, 0, 0.07, c.h, 0.05, 0.05, 7, 'none');
}
