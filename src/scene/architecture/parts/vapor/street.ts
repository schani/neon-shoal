import { Mat, type MeshWriter } from '../../../../engine';
import type { WallCtx } from '../../context';
import { type Choices, choose, doorLight, downlight, face, HALOGEN, letterFace, lineWidth, mixColor, setLine, shade, sheet, sheltered, slats, TUNGSTEN, wallSign } from '../common';
import { doorLamp, eyebrow, frame, free, leaf, weather } from './facade';
import { steelLetters, wordWidth } from './letters';
import { hasWaves, line, tubeOf, waves, wrap } from './neon';
import { body, chrome, lit, type Look, steel, stone, trim } from './look';
import { cut, nose, type Opening, openWall, type Path, plate, sheetAlong, stand, sweep } from './outline';
import type { Unit } from './plan';

type Front = 'hotel' | 'cinema' | 'parlour' | 'shop' | 'shut' | 'flats' | 'back';

/** Height of the stone at the foot of the wall. */
const plinthOf = (k: Look): number => 0.35 + 0.45 * k.rnd(100);
/** What is on, in the letters the house still has. */
const FILMS = ['THE LAST TYPHOON', 'BLACK WATER', 'KISS THE LANTERN', 'WAKE UP IN KOBE', 'FIVE WINTERS', 'MOON OVER MACAU', 'LADY IN TRANSIT', 'THE IRON TIDE', 'SLEEPER TO CANTON', 'SALT AND SILVER', 'HOTEL ORIENT', 'NO PORT IN A STORM', 'THE OTHER SISTER', 'A ROOM TO LET'] as const;
const TIMES = ['TODAY 7:10  9:45', 'LAST DAYS', 'MATINEE 2:15', 'NEW PRINT', 'LATE SHOW 11:40', 'COOL AIR INSIDE', 'ALL SEATS 12', '5:30  8:00  11:15'] as const;

const TRADES: Choices<Front> = [['shop', 3.6], ['flats', 1.8], ['parlour', 1.8], ['shut', 1.4], ['hotel', 1.6], ['cinema', 1.4]];
/** What trades behind this wall. Houses next to each other start the list in different places. */
function kindOf(c: WallCtx, k: Look): Front {
  if (!c.door) return 'back';
  const t = (c.building.family(8) / 8 + c.frnd(c.wall.edge, 40) * 0.7) % 1;
  const kind = choose(TRADES, k.kind === 'blind' && c.w > 5 ? 0.9 : t);
  if ((kind === 'cinema' || kind === 'hotel') && (c.w < 5.2 || c.opposite < 5)) return c.w > 3.4 ? 'shop' : 'flats';
  if ((kind === 'shop' || kind === 'parlour') && c.w < 3.4) return 'flats';
  if (kind === 'shut' && c.w < 3.2) return 'flats';
  return kind;
}

/** Light of the machines. */
const PARLOUR = [0xffb05a, 0xff7a9a, 0xffd9a0, 0xb48aff] as const;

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
    !k.blocks ? small(u0, u1, y0, y1, seed, true) : hole(u0, u1, y0, y1, 0.14, (q) => {
      w.stream('core').surface(Mat.glassBlock, 0xffc890, { seed, wear: 0.6 });
      sweep(w, q, [y0, -0.08, y1, -0.08]);
    });

  let named: Named = [b, b];
  if (kind === 'hotel') named = hotel(w, c, k, m, hole, blocks);
  else if (kind === 'cinema') named = cinema(w, c, k, m, hole);
  else if (kind === 'parlour') named = parlour(w, c, k, a, b, r, hole);
  else if (kind === 'shop') named = shop(w, c, k, a, b, r, hole);
  else if (kind === 'shut') named = shut(w, c, k, m, r, hole);
  else if (kind === 'flats') {
    door(w, c, k, m, r(1), hole);
    // The hall is lit all night, seen through a strip of glass block.
    const [side, wide] = [r(5) < 0.5 ? -1 : 1, 0.28 + 0.3 * r(6)];
    const hall = r(4) < 0.6 && (side < 0 ? m - 0.7 - wide > a : m + 0.7 + wide < b);
    if (hall) blocks(m + side * 0.7 - (side < 0 ? wide : 0), m + side * 0.7 + (side < 0 ? 0 : wide), 0.3 + 0.5 * r(7), 2.15, 0.95);
    if (m - 0.95 - a > 0.8 && !(hall && side < 0)) small(Math.max(a, m - 2), m - 0.95, 1.15, 2.35, r(2));
    if (b - m - 0.95 > 0.8 && !(hall && side > 0)) small(m + 0.95, Math.min(b, m + 2), 1.15, 2.35, r(3), r(3) < 0.4);
  } else if (b - a > 1.6 && c.opposite > 3) {
    const n = b - a > 4.4 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const x = a + ((b - a) * (i + 0.5)) / n;
      if (r(i + 4) < 0.88) small(x - 0.6, x + 0.6, 1.2, 2.35, r(i + 2), r(i) < 0.4);
    }
  }
  if (curved) {
    if (kind === 'back' || kind === 'flats') small(arc + 0.2, a - 0.15, 1.15, 2.4, r(8), r(9) < 0.5);
    else blocks(arc + 0.25, a - 0.25, 0.6, 2.7, 0.93);
  }

  body(w.stream('core'), k);
  openWall(w, p, c.h, holes);
  plinth(w, p, k, holes);
  // Over whoever trades here, the owner had a line of it too, clear of their names.
  if (kind !== 'back' && kind !== 'flats' && k.tubes !== 'none' && c.frnd(e, 52) < 0.65) {
    for (const [from, to] of [[a + 0.1, Math.min(b, named[0]) - 0.1], [named[1] + 0.1, b - 0.1]] as const) {
      if (hasWaves(k) && to - from > 1.5) waves(w, p, from, to, c.h - 0.26, 0.4, k, c.frnd(e, 53));
      else if (to - from > 0.9) line(w, p, from, to, c.h - 0.14, tubeOf(k, c.frnd(e, 53), 0.12), 1.3);
    }
  }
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
  face(w, x0, 0.4, x1, y1, 0.03, 0xffecd2, 0.23, 0.8, { shadow: 0.5 });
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
  downlight(w, (x0 + x1) / 2, y0 - 0.1, reach * 0.6, HALOGEN, 24 * on, 1.35, { w: (x1 - x0) * 0.7, shadow: 0.7 });
  return q;
}

/** Double doors between lit glass-block panels, terrazzo threshold, canopy with the name on it. */
function hotel(w: MeshWriter, c: WallCtx, k: Look, m: number, hole: AddHole, blocks: (u0: number, u1: number, y0: number, y1: number, seed: number) => void): Named {
  const e = c.wall.edge;
  const v = (n: number) => k.rnd(110 + n);
  const [half, head] = [0.75 + 0.35 * v(0), 2.3 + 0.25 * v(1)];
  hole(m - half, m + half, 0, head, 0.3, () => glazedDoors(w, k, m - half, m + half, head, -0.27, 0.95, v(2) < 0.7 ? 2 : 1));
  const [gap, wide, low] = [0.2 + 0.25 * v(3), 0.35 + 0.35 * v(4), 0.25 + 0.7 * v(5)];
  for (const s of v(6) < 0.6 ? [-1, 1] : v(6) < 0.8 ? [-1] : [1]) blocks(s < 0 ? m - half - gap - wide : m + half + gap, s < 0 ? m - half - gap : m + half + gap + wide, low, head, 0.96);
  const [out, y0, y1] = [half + gap + wide + 0.15, head + 0.28, head + 0.52 + 0.2 * v(7)];
  const reach = 1.1 + 0.8 * v(8);
  canopy(w, c, k, m - out, m + out, reach, y0, y1, 0.25 + 0.65 * v(9), c.frnd(e, 41));
  if (v(12) < 0.6) wrap(w, m - out, m + out, reach, 0.25 + 0.65 * v(9), 0, y0, y1, k, c.frnd(e, 54));
  sheltered(w, m - out, m + out);
  const h = 0.32 + 0.14 * v(10);
  if (wordWidth(k.name, h) < out * 1.8) steelLetters(w, k.name, m, y1, reach - 0.2, h, { paint: k.steel, lamp: k.letters, seed: k.rnd(31), alive: 0.88 });
  threshold(w, m - half - 0.4, m + half + 0.4, 0.5 + 0.5 * v(11));
  w.anchor('door', m, 0, 0.9);
  for (const s of [-1, 1]) if (c.frnd(e, 42 + s) < 0.7) w.prop(c.frnd(e, 48 + s) < 0.5 ? 'pachira_tall' : 'pachira', m + s * (out + 0.2), 0, 0.45, { yaw: s * 2, seed: c.frnd(e, 43) });
  if (c.w / 2 > out + 0.95) poster(w, m + out + 0.3, m + out + 0.85, 1, 1.9, c.frnd(e, 44));
  return [m - out, m + out];
}

/** Marquee with a letterboard and a field of bulbs, doors, a poster case on each side. */
function cinema(w: MeshWriter, c: WallCtx, k: Look, m: number, hole: AddHole): Named {
  const e = c.wall.edge;
  const v = (n: number) => k.rnd(110 + n);
  const half = Math.min(1.4 + 0.5 * v(0), c.w / 2 - 0.95);
  hole(m - half, m + half, 0, 2.45, 0.35 + 0.3 * v(1), () => glazedDoors(w, k, m - half, m + half, 2.45, -0.3 - 0.3 * v(1), 0.94, 3 + Math.floor(3 * v(2))));
  threshold(w, m - half, m + half, 0.6);
  const [x0, x1, y0, y1, reach] = [m - half - 0.3 - 0.3 * v(3), m + half + 0.3 + 0.3 * v(4), 2.66, 3.18 + 0.2 * v(5), 1.3 + 0.7 * v(6)];
  canopy(w, c, k, x0, x1, reach, y0, y1, 0.15 + 0.6 * v(7), c.frnd(e, 42));
  sheltered(w, x0, x1);
  const [bw, bh] = [x1 - x0 - 0.3 - 1.3 * v(7), y1 - y0 - 0.1];
  const y = (y0 + y1 - bh) / 2;
  wrap(w, x0, x1, reach, 0.15 + 0.6 * v(7), bw, y0, y1, k, c.frnd(e, 54));
  lit(w.stream('core'), 0xffdcae, 0.36).rect(m - bw / 2, y, m + bw / 2, y + bh, reach + 0.03);
  const film = Math.floor(v(9) * FILMS.length);
  w.stream('detail');
  lettering(w, FILMS[(film + e * 3 + c.cell) % FILMS.length]!, m, y + bh * 0.52, reach + 0.036, bh * 0.4, bw - 0.16, (i) => c.frnd(e, 520 + i));
  lettering(w, TIMES[Math.floor(c.frnd(e, 45) * TIMES.length)]!, m, y + bh * 0.09, reach + 0.036, bh * 0.32, bw - 0.16, (i) => c.frnd(e, 550 + i));
  chrome(w.stream('detail'));
  for (const yy of [y - 0.04, y + bh]) w.box(m - bw / 2 - 0.04, yy, reach, m + bw / 2 + 0.04, yy + 0.04, reach + 0.05, 'k');
  face(w, m - bw / 2, y, m + bw / 2, y + bh, reach + 0.1, 0xffdcae, 0.32, 0.6);
  for (const s of [-1, 1]) if (c.frnd(e, 49 + s) < 0.8) poster(w, m + s * (half + 0.4) - 0.28, m + s * (half + 0.4) + 0.28, 0.85 + 0.2 * v(8), 1.8 + 0.2 * v(8), c.frnd(e, 47 + s));
  w.anchor('door', m, 0, 0.9);
  return [x0, x1];
}

/** A line of loose letters on a lit board: black print on clear cards that stand in a rail, none of them quite straight, one or two lost. */
function lettering(w: MeshWriter, text: string, m: number, y: number, z: number, high: number, room: number, r: (i: number) => number): void {
  const air = 0.1;
  const tall = Math.min(high, (high * room) / lineWidth(text, high, 'poster', air));
  const half = lineWidth(text, tall, 'poster', air) / 2 + 0.06;
  chrome(w).box(m - half, y - 0.016, z - 0.006, m + half, y - 0.004, z + 0.008, 'k').box(m - half, y + tall + 0.012, z - 0.006, m + half, y + tall + 0.022, z + 0.008, 'k');
  setLine(text, m, tall, 'poster', air, (ch, left, i) => {
    if (r(i) < 0.04) return;
    const wide = lineWidth(ch, tall, 'poster');
    w.push().translate(left + wide / 2, y, z).rotate('z', 0.05 * (r(i + 20) - 0.5) ** 3 * 8);
    lit(w, mixColor(0xffdcae, 0xe8c79a, r(i + 20)), 0.32 + 0.03 * r(i)).rect(-wide / 2 - tall * 0.04, -0.004, wide / 2 + tall * 0.04, tall + 0.012);
    w.surface(Mat.plastic, r(i) > 0.94 ? 0x8a1a16 : 0x1d1a1a, { wear: 0.5 });
    letterFace(w, 'poster', ch, -wide / 2, 0.004, tall, 0.003);
    w.pop();
  });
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

/** Row of slot machines with their backs to the hall. */
function machines(w: MeshWriter, c: WallCtx, x0: number, x1: number, z: number, r: (i: number) => number): void {
  const n = Math.floor((x1 - x0) / 0.62);
  const gap = Math.floor(r(24) * n);
  for (let i = 0; i < n; i++) {
    if (i === gap) continue;
    const x = x0 + ((x1 - x0) * (i + 0.5)) / n;
    const s = c.rnd(660 + i);
    const color = PARLOUR[Math.floor(s * 7) % PARLOUR.length]!;
    w.stream('detail').surface(Mat.panel, [0x5c2a30, 0x2f3a4a, 0x4a4438, 0x3a2c44][Math.floor(s * 13) % 4]!, { wear: 0.6 });
    w.box(x - 0.24, 0, z, x + 0.24, 0.78, z + 0.42, 'kb').box(x - 0.24, 0.78, z, x + 0.24, 1.6, z + 0.2, 'kb');
    w.surface(Mat.screen, 0xffffff, { seed: s, glow: 0.35 }).rect(x - 0.19, 0.86, x + 0.19, 1.26, z + 0.205, [0, 0, 1, 1]);
    lit(w, color, 0.42).rect(x - 0.2, 1.34, x + 0.2, 1.54, z + 0.205);
    chrome(w).box(x - 0.2, 0.79, z + 0.2, x + 0.2, 0.83, z + 0.4, 'kb');
    if (c.rnd(670 + i) < 0.6) w.prop('stool_metal', x, 0, z + 0.7, { yaw: s * 6, seed: s, wear: 0.8 });
  }
}

/** Where a name or a canopy hangs over an entrance, from and to. */
type Named = readonly [number, number];
const nameBoard = (w: MeshWriter, seed: number, x: number, y: number, high: number, most: number, color: number, glow: number): Named => {
  const half = wallSign(w, 'wide', seed, x, y, high, most, color, glow) / 2;
  return [x - half, x + half];
};

/** Slot machines and pinball behind folding doors that never close, bulbs around the opening. */
function parlour(w: MeshWriter, c: WallCtx, k: Look, a: number, b: number, r: (i: number) => number, hole: AddHole): Named {
  // A round corner may leave only one side of the wall.
  const m = (a + b) / 2;
  const half = Math.min(1.1 + 1.1 * r(11), b - m);
  const [high, deep] = [2.35 + 0.2 * r(12), 0.8 + 0.2 * r(13)];
  const color = PARLOUR[Math.floor(r(14) * PARLOUR.length)]!;
  hole(m - half, m + half, 0, high, deep, () => {
    w.stream('core').surface(Mat.shopWindow, k.steel, { seed: 0.9 + 0.1 * r(15), wear: 0.4, glow: 0.2 }).rect(m - half, 0.04, m + half, high, 0.02 - deep, [0, 0, 1, 1]);
    chrome(w.stream('detail')).box(m - half, high - 0.07, -deep, m + half, high, 0.03, 'kt');
    lit(w, color, 0.5).box(m - half + 0.2, high - 0.1, -deep * 0.6, m + half - 0.2, high - 0.07, -deep * 0.6 + 0.05, 't');
    machines(w, c, m - half + 0.25, m + half - 0.25, 0.03 - deep, r);
    // Leaves folded back to both sides.
    for (const s of [-1, 1]) for (let i = 0; i < 2; i++) {
      const x = m + s * (half - 0.05 - 0.09 * i);
      w.box(x - 0.02, 0.02, 0.05 - deep, x + 0.02, high - 0.07, 0.02, 'kb');
    }
  });
  const n = Math.round((2 * half) / 0.26);
  w.stream('detail');
  for (let i = -2; i <= n + 2; i++) {
    const [x, y] = i < 0 ? [m - half - 0.1, high + 0.1 + i * 0.26] : i > n ? [m + half + 0.1, high + 0.1 - (i - n) * 0.26] : [m - half + (2 * half * i) / n, high + 0.1];
    if (c.rnd(640 + i) < 0.18) w.surface(Mat.plastic, 0x8f8a80, { wear: 0.4 });
    else lit(w, i % 2 ? TUNGSTEN : color, 0.6);
    w.box(x - 0.028, y - 0.028, 0, x + 0.028, y + 0.028, 0.06, 'k');
  }
  face(w, m - half, 0.4, m + half, high, 0.1, color, 0.4, 0.6, { shadow: 0.5 });
  threshold(w, m - half, m + half, 0.4 + 0.3 * r(18));
  w.anchor('door', m, 0, 0.9);
  if (half > 1.3) w.anchor('counter', m - half * 0.6, 0.9, 0.4);
  if (b - m - half > 0.95) poster(w, m + half + 0.3, m + half + 0.85, 1, 1.85, r(19));
  return nameBoard(w, r(16), m, high + 0.3, 0.4 + 0.12 * r(17), half * 2, color, 0.3);
}

/** Shop: plate glass over a low stall riser, a door beside it, a tired awning. Next door they are of another make. */
function shop(w: MeshWriter, c: WallCtx, k: Look, a: number, b: number, r: (i: number) => number, hole: AddHole): Named {
  const make = b - a < 2.6 ? 0 : c.building.family(6) % 3;
  if (make === 1) return hatch(w, c, k, a, b, r, hole);
  if (make === 2) return folding(w, c, k, a, b, r, hole);
  const right = r(11) < 0.5;
  // The door gives way to the window.
  const m = c.w / 2 + (right ? -1 : 1) * 0.45 * r(24) * Math.min(1, Math.max(0, (b - a) / 2 - 1));
  const [low, high] = [0.2 + 0.6 * r(18), 2.1 + 0.5 * r(19)];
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
    if (open) face(w, from, low + 0.1, end, high, 0.03, 0xffecd2, 0.23, 0.8, { shadow: 0.5 });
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
    if (open) downlight(w, m, 2.55, 0.35, HALOGEN, 125, 1.2, { shadow: 0.5 });
  }
  if (!right && b - m > 1.3) w.prop('ac_condenser', b - 0.6, 0.02, 0.56, { seed: r(17), wear: 0.8 });
  return nameBoard(w, r(16), (x0 + x1) / 2, high + 0.38, 0.34 + 0.14 * r(22), (x1 - x0) * (0.6 + 0.4 * r(23)), open ? k.lamp : 0x9a948a, open ? 0.3 : 0.02);
}

/** Shop without a window: it sells over a board through a hole in the wall, under the shutter it props up by day. The door is for the staff. */
function hatch(w: MeshWriter, c: WallCtx, k: Look, a: number, b: number, r: (i: number) => number, hole: AddHole): Named {
  const left = r(11) < 0.5;
  const x = left ? a + 0.5 : b - 0.5;
  const [low, high] = [0.95 + 0.12 * r(18), 1.98 + 0.16 * r(19)];
  const wide = Math.min(1.5 + 1.1 * r(24), b - a - 1.35);
  const from = left ? Math.min(x + 0.8 + 0.5 * r(23), b - wide - 0.05) : Math.max(x - 0.8 - 0.5 * r(23) - wide, a + 0.05);
  const [to, m] = [from + wide, from + wide / 2];
  const open = r(12) < 0.8;
  const paint = mixColor(k.cloth, 0x8a857a, 0.4);
  hole(x - 0.45, x + 0.45, 0, 2.08, 0.16, () => leaf(w, k, x - 0.45, x + 0.45, 2.08, -0.16, r(15)));
  hole(from, to, low, high, 0.3, () => {
    if (open) {
      w.stream('core').surface(Mat.shopWindow, k.steel, { seed: 0.75 + 0.25 * r(13), wear: 0.7 }).rect(from, low, to, high, -0.28, [0, 0.3, 1, 0.8]);
      face(w, from, low, to, high, 0.03, 0xffecd2, 0.23, 0.8, { shadow: 0.5 });
    } else {
      w.stream('core').surface(Mat.shutter, paint, { wear: 0.9 });
      slats(w, from, low, to, high, -0.1);
    }
  });
  w.stream('detail').surface(Mat.planks, 0x7d6a52, { wear: 0.9 }).box(from - 0.1, low - 0.05, 0, to + 0.1, low, 0.34, 'b');
  for (const u of [from + 0.12, to - 0.12]) w.surface(Mat.galvanised, 0x8b887e, { wear: 0.9 }).tube([[u, low - 0.06, 0.28], [u, low - 0.4, 0.02]], 0.014, 5);
  if (open) {
    const [y, z] = [high + 0.26, 0.82];
    w.stream('core').surface(Mat.corrugated, paint, { wear: 0.9 });
    w.quad([from, y, z], [to, y, z], [to, high, 0.03], [from, high, 0.03]).quad([from, high - 0.02, 0.03], [to, high - 0.02, 0.03], [to, y - 0.02, z], [from, y - 0.02, z]);
    w.stream('detail').surface(Mat.galvanised, 0x8b887e, { wear: 0.9 });
    for (const u of [from + 0.06, to - 0.06]) w.tube([[u, low + 0.45, 0.02], [u, y - 0.03, z - 0.12]], 0.012, 5);
  }
  w.anchor('counter', m, 0.9, 0.5);
  doorLamp(w, c, x, 2.42, r(20));
  return nameBoard(w, r(16), m, high + 0.62, 0.3 + 0.12 * r(22), wide * (0.8 + 0.4 * r(21)), open ? k.lamp : 0x9a948a, open ? 0.3 : 0.02);
}

/** Shop that is all front: glass from wall to wall in leaves that fold away. */
function folding(w: MeshWriter, c: WallCtx, k: Look, a: number, b: number, r: (i: number) => number, hole: AddHole): Named {
  const half = Math.min(1.5 + 0.9 * r(24), (b - a) / 2 - 0.05);
  const m = (a + b) / 2;
  const [high, open] = [2.45 + 0.3 * r(19), r(12) < 0.75];
  hole(m - half, m + half, 0, high, 0.14 + 0.2 * r(18), () => glazedDoors(w, k, m - half, m + half, high, -0.12 - 0.2 * r(18), open ? 0.75 + 0.25 * r(13) : 0.1, Math.round(half / (0.36 + 0.12 * r(21)))));
  threshold(w, m - half, m + half, 0.3 + 0.3 * r(20));
  w.anchor('door', m, 0, 0.8).anchor('counter', m + (r(11) - 0.5) * half, 0.9, 0.5);
  return nameBoard(w, r(16), m, high + 0.36, 0.4 + 0.12 * r(22), half * (1.4 + 0.6 * r(23)), open ? k.lamp : 0x9a948a, open ? 0.3 : 0.02);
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
function shut(w: MeshWriter, c: WallCtx, k: Look, m: number, r: (i: number) => number, hole: AddHole): Named {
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
  eyebrow(w, k, cut2(m - half - 0.15, m + half + 0.15), 2.68, 0.5);
  if (r(27) < 0.75) doorLight(w, c, m + half + 0.25, 2.4, 0, r(28), 140);
  return nameBoard(w, r(26), m, 2.9, 0.36, half * 2, 0x9a958c, 0.02);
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
