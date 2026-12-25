import { Mat, type MeshWriter } from '../../../../engine';
import { levelBase, levelTop } from '../../../../model';
import type { RoomCtx, WallCtx } from '../../context';
import { FLUORESCENT, downlight, shade, tubeLight, TUNGSTEN } from '../common';
import { body, chrome, isVapor, lit, type Look, steel, trim } from './look';
import { capEnd, cornerLid, cut, nextAlong, nose, type Opening, openWall, type Path, plate, ROUND, sheetAlong, stand, sweep } from './outline';

type Kind = 'sash' | 'round' | 'bath' | 'blocks' | 'bricked' | 'boarded' | 'doors' | 'door';
export interface Unit {
  kind: Kind;
  u0: number;
  u1: number;
  y0: number;
  y1: number;
  seed: number;
  /** Wears its own eyebrow. */
  brow?: boolean;
}

const DEEP = 0.2;
const SILL = 0.95;
const HEAD = 2.4;
export const BROW = 2.52;
const REACH = 0.46;

/** Free stretch of the wall: where the straight run starts and ends, and where the curve begins if there is one. */
export function free(c: WallCtx, p: Path): { a: number; b: number; arc: number } {
  const curved = p.first > 0;
  return { a: curved ? p.x0 : 0.35, b: p.x1 < c.w - 1e-3 ? p.x1 - 0.12 : c.w - 0.35, arc: curved ? p.u[0]! + 0.16 : 0.35 };
}

/** Steel frame round a pane: rails swept along the wall, a stile at each end. */
export function frame(w: MeshWriter, k: Look, q: Path, y0: number, y1: number, d: number, t = 0.045): void {
  steel(w.stream('detail'), k);
  sweep(w, q, [y0, d + t, y0 + t, d + t, y0 + t, d]);
  sweep(w, q, [y1 - t, d, y1 - t, d + t, y1, d + t]);
  for (const u of [q.u[0]! + t / 2, q.u[q.u.length - 1]! - t / 2]) stand(w, q, u, () => w.box(-t / 2, y0 + t, d, t / 2, y1 - t, d + t, 'ktb'));
}

function sash(w: MeshWriter, k: Look, q: Path, y0: number, y1: number, seed: number): void {
  w.stream('core').surface(Mat.window, k.steel, { seed, wear: 0.85 });
  sheetAlong(w, q, y0, y1, 0.02 - DEEP);
  frame(w, k, q, y0, y1, 0.02 - DEEP);
  if (seed > 0.7) stand(w, q, (q.u[0]! + q.u[q.u.length - 1]!) / 2, () => w.emit(0, (y0 + y1) / 2, 0.4, 0xffb070, 0.7));
}

function fill(w: MeshWriter, c: WallCtx, k: Look, q: Path, o: Unit): void {
  const { u0, u1, y0, y1, seed } = o;
  const back = -DEEP;
  w.stream('core');
  switch (o.kind) {
    case 'bricked':
      w.surface(seed < 0.5 ? Mat.brick : Mat.concrete, seed < 0.5 ? 0x8d6a58 : 0x8d8a82, { wear: 0.8 });
      sheetAlongMetres(w, q, y0, y1, -0.07);
      break;
    case 'boarded':
      w.surface(Mat.plywood, 0x8b7a60, { wear: 0.9 });
      sheetAlongMetres(w, q, y0, y1, -0.12);
      break;
    case 'blocks':
      w.surface(Mat.glassBlock, 0xffd2a0, { seed, wear: 0.7 });
      sheetAlongMetres(w, q, y0, y1, -0.09);
      break;
    case 'bath':
      w.surface(Mat.glassFrosted, k.steel, { seed, wear: 0.8 });
      sheetAlong(w, q, y0, y1, 0.02 - DEEP);
      frame(w, k, q, y0, y1, 0.02 - DEEP);
      break;
    case 'round':
      porthole(w, k, (u0 + u1) / 2, (y0 + y1) / 2, (u1 - u0) / 2, seed);
      break;
    case 'door':
      leaf(w, k, u0, u1, y1, back, seed);
      break;
    default:
      sash(w, k, q, y0, y1, seed);
  }
  if (o.kind === 'door') doorLamp(w, c, (u0 + u1) / 2, y1 + 0.32, seed);
  else if (o.kind !== 'doors' && o.kind !== 'round') sill(w, k, q, y0);
}

const sheetAlongMetres = (w: MeshWriter, q: Path, y0: number, y1: number, d: number) => sweep(w, q, [y0, d, y1, d]);

/** Cast sill with a drip. */
function sill(w: MeshWriter, k: Look, q: Path, y: number): void {
  if (y < 0.1) return;
  const profile = [y - 0.07, 0, y - 0.08, 0.075, y - 0.012, 0.075, y + 0.004, -0.02];
  trim(w.stream('detail'), k);
  sweep(w, q, profile);
  capEnd(w, q, profile, 0);
  capEnd(w, q, profile, 1);
}

/** Concrete eyebrow with a drip along its lip. */
export function eyebrow(w: MeshWriter, k: Look, q: Path, y: number, reach: number, ends: readonly [boolean, boolean] = [true, true]): void {
  const profile = [y, 0, y, reach - 0.07, y - 0.022, reach - 0.05, y - 0.022, reach - 0.012, y - 0.01, reach, y + 0.07, reach, y + 0.085, reach - 0.015, y + 0.14, 0];
  trim(w.stream('core'), k);
  sweep(w, q, profile);
  if (ends[0]) capEnd(w, q, [y, 0, y, reach, y + 0.08, reach, y + 0.14, 0], 0);
  if (ends[1]) capEnd(w, q, [y, 0, y, reach, y + 0.08, reach, y + 0.14, 0], 1);
}

/** Round window of real glass in a cast ring; the wall has a square hole behind it. */
function porthole(w: MeshWriter, k: Look, x: number, y: number, r: number, seed: number): void {
  const n = 14;
  const point = (i: number, s: number, z: number): [number, number, number] => [x + Math.cos((i / n) * 6.2832) * r * s, y + Math.sin((i / n) * 6.2832) * r * s, z];
  body(w.stream('core'), k);
  // Wall between the square hole and the ring.
  for (let i = 0; i < n; i++) {
    const [a, b] = [i / n, (i + 1) / n];
    const edge = (t: number): [number, number, number] => {
      const [cx, cy] = [Math.cos(t * 6.2832), Math.sin(t * 6.2832)];
      const m = Math.max(Math.abs(cx), Math.abs(cy));
      return [x + (cx / m) * r, y + (cy / m) * r, 0];
    };
    const [p0, p1, p2, p3] = [point(i, 0.94, 0), edge(a), edge(b), point(i + 1, 0.94, 0)];
    w.quad(p0, p1, p2, p3, [p0[0], p0[1], p2[0], p2[1]]);
  }
  trim(w.stream('detail'), k);
  for (let i = 0; i < n; i++) {
    w.quad(point(i, 0.8, 0.05), point(i, 1.02, 0.05), point(i + 1, 1.02, 0.05), point(i + 1, 0.8, 0.05));
    w.quad(point(i, 1.02, 0.05), point(i, 1.06, 0), point(i + 1, 1.06, 0), point(i + 1, 1.02, 0.05));
    w.quad(point(i, 0.8, -0.14), point(i, 0.8, 0.05), point(i + 1, 0.8, 0.05), point(i + 1, 0.8, -0.14));
  }
  w.stream('core').surface(Mat.window, k.steel, { seed, wear: 0.8 }).rect(x - r * 0.82, y - r * 0.82, x + r * 0.82, y + r * 0.82, -0.13, [0, 0, 1, 1]);
}

/** Flush steel or panelled door. */
export function leaf(w: MeshWriter, k: Look, x0: number, x1: number, y1: number, z: number, seed: number): void {
  const paint = [0x4a5a55, 0x6b4a3d, 0x566069, 0x8a8072][Math.floor(seed * 4)]!;
  w.stream('core').surface(Mat.chippedPaint, paint, { wear: 0.85 }).rect(x0, 0, x1, y1, z + 0.03);
  steel(w.stream('detail'), k);
  w.box(x0, 0, z, x0 + 0.05, y1, z + 0.07, 'kbl').box(x1 - 0.05, 0, z, x1, y1, z + 0.07, 'kbr').box(x0 + 0.05, y1 - 0.05, z, x1 - 0.05, y1, z + 0.07, 'klrt');
  w.surface(Mat.chippedPaint, shade(paint, -0.2), { wear: 0.9 });
  const m = (x0 + x1) / 2;
  const h = (x1 - x0) / 2 - 0.16;
  for (const [a, b] of [[0.22, 0.95], [1.1, y1 - 0.2]] as const) w.box(m - h, a, z + 0.03, m + h, b, z + 0.045, 'k');
  chrome(w).box(x1 - 0.16, 0.98, z + 0.03, x1 - 0.12, 1.14, z + 0.085, 'k').box(m - 0.13, 0.99, z + 0.045, m + 0.13, 1.05, z + 0.055, 'k');
  w.decal('hands', x0 + 0.1, 0.75, x1 - 0.05, 1.45, z + 0.047, { seed }).decal('grime', x0 + 0.05, 0, x1 - 0.05, 0.5, z + 0.047, { seed, opacity: 0.8 });
}

/** Bulkhead lamp over a door, and the place people come out. */
export function doorLamp(w: MeshWriter, c: WallCtx, x: number, y: number, seed: number): void {
  w.stream('detail').surface(Mat.darkMetal, 0x3a3c3b, { wear: 0.8 }).box(x - 0.11, y - 0.05, 0, x + 0.11, y + 0.06, 0.06, 'k');
  const cold = seed < 0.4;
  lit(w, cold ? FLUORESCENT : TUNGSTEN, 0.42).box(x - 0.085, y - 0.035, 0.06, x + 0.085, y + 0.045, 0.12, 'k');
  downlight(w, x, y, 0.16, cold ? FLUORESCENT : TUNGSTEN, c.level === 1 ? 110 : 60, 1.25, { shadow: 0.5 });
  w.anchor('door', x, 0, 0.7);
}

/** Runs of water, cracks and repairs on the bare parts of a wall. */
export function weather(w: MeshWriter, c: WallCtx, k: Look, units: readonly Unit[], a: number, b: number, y0: number, y1: number): void {
  const e = c.wall.edge;
  const clear = (x0: number, x1: number, lo: number, hi: number) => units.every((o) => o.u1 < x0 || o.u0 > x1 || o.y1 < lo || o.y0 > hi);
  for (const o of units) {
    if (o.y0 < 0.5 || o.u0 < a) continue;
    const s = c.rnd(300 + e * 40 + Math.round(o.u0 * 10));
    if (s < 0.75) w.decal('leak', o.u0 - 0.15, Math.max(y0, o.y0 - 0.5 - s * 1.2), o.u0 + 0.35, o.y0 - 0.07, 0, { seed: s, opacity: 0.55 + 0.4 * s });
    if (s > 0.35) w.decal('leak', o.u1 - 0.4, Math.max(y0, o.y0 - 1.6 + s), o.u1 + 0.2, o.y0 - 0.07, 0, { seed: 1 - s, opacity: 0.9 - 0.4 * s });
  }
  for (let i = 0; i < 4; i++) {
    const s = c.rnd(340 + e * 40 + i);
    const t = c.rnd(344 + e * 40 + i);
    const x = a + (b - a) * ((i + s) / 4);
    const wide = 0.35 + t * 0.7;
    const tall = 0.8 + s * 1.4;
    if (x + wide > b || !clear(x, x + wide, y1 - tall, y1)) continue;
    if (t < 0.5) w.decal('leak', x, y1 - tall, x + wide, y1, 0, { seed: s, opacity: 0.5 + 0.5 * k.wear });
    else if (t < 0.62) w.decal('crack', x, y1 - tall, x + wide, y1, 0, { seed: s });
    else if (t < 0.72) w.decal('patch', x, y1 - tall * 0.7, x + wide * 1.3, y1 - 0.2, 0, { seed: s, tint: shade(k.wall, t < 0.67 ? 0.02 : 0.16), opacity: 0.8 });
  }
}

/** Something wrong with one window in ten. */
function troubled(o: Unit, s: number): Unit {
  return s < 0.03 ? { ...o, kind: 'bricked' } : s < 0.065 ? { ...o, kind: 'boarded' } : o;
}

/** Windows of an upper storey for this building's scheme, clear of anything below `low`. */
function windows(c: WallCtx, k: Look, p: Path, low: number): Unit[] {
  const e = c.wall.edge;
  const { a, b, arc } = free(c, p);
  const out: Unit[] = [];
  const add = (u0: number, u1: number, y0: number, y1: number, kind: Kind, brow = false) => {
    const y = Math.max(y0, low);
    if (y1 - y < 0.6 && kind !== 'round') return;
    const i = Math.round(u0 * 8);
    const o: Unit = { kind, u0, u1, y0: y, y1, brow, seed: c.rnd(100 + e * 60 + i) };
    out.push(kind === 'sash' ? troubled(o, c.rnd(101 + e * 60 + i)) : o);
  };
  const row = (from: number, to: number, wide: number, pier: number, draw: (u0: number, u1: number, i: number) => void) => {
    const n = Math.max(1, Math.floor((to - from + pier) / (wide + pier)));
    const each = (to - from - pier * (n - 1)) / n;
    for (let i = 0; i < n; i++) draw(from + i * (each + pier), from + i * (each + pier) + each, i);
  };
  const curved = arc < a - 0.5;

  // Close to the wall opposite nobody pays for windows: a bathroom, a landing.
  if (c.opposite < 4 && !curved) {
    const x = a + 0.3 + (b - a - 1.2) * c.frnd(e, 11);
    if (b - a > 1.4) add(x, x + 0.55, 1.45, 2.25, 'bath');
    return out;
  }
  if (k.scheme === 'ribbon') {
    if (curved) add(arc, a + 0.45, SILL, HEAD, 'sash');
    const from = curved ? a + 0.8 : a;
    if (b - from > 0.8) row(from, b, 1.75, 0.34, (u0, u1) => add(u0, u1, SILL, HEAD, 'sash'));
  } else if (k.scheme === 'pairs') {
    if (curved) add(arc + 0.7, a - 0.35, 0.55, 2.75, 'blocks');
    if (b - a < 1.6) add((a + b) / 2 - 0.36, (a + b) / 2 + 0.36, 1.35, 2.07, 'round');
    else
      row(a, b, 2.25, 0.5, (u0, u1) => {
        const m = (u0 + u1) / 2;
        const half = Math.min(1.12, (u1 - u0) / 2);
        add(m - half, m - 0.1, SILL - 0.1, HEAD, 'sash', true);
        add(m + 0.1, m + half, SILL - 0.1, HEAD, 'sash', true);
      });
  } else if (k.scheme === 'fins') {
    if (curved) row(arc + 0.1, a, 0.6, 0.3, (u0, u1) => add(u0, u1, 0.6, 2.75, 'sash'));
    row(curved ? a + 0.35 : a, b, 0.75, 0.55, (u0, u1) => {
      const m = (u0 + u1) / 2;
      add(m - 0.4, m + 0.4, 0.6, 2.75, 'sash');
    });
  } else {
    const n = b - a > 4 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const x = a + ((b - a) * (i + 0.25 + 0.5 * c.frnd(e, 12 + i))) / n;
      const r = c.frnd(e, 14 + i);
      if (r < 0.55) add(Math.max(a, x - 0.6), Math.min(b, x + 0.6), SILL, HEAD, 'sash', true);
      else if (r < 0.8) add(x - 0.35, x + 0.35, 1.4, 2.1, 'round');
      else add(x - 0.3, x + 0.3, 1.45, 2.25, 'bath');
    }
  }
  return out;
}

/** Glass-block stair well: one bay of a tall building, from the ground to the roof. */
export const stairs = (c: WallCtx, k: Look): boolean => c.grounded && c.above + c.under >= 2 && c.w > 4.4 && k.rnd(20) < 0.6 && Math.floor(c.crnd(21) * 4) === c.wall.edge;
const WELL = 0.55;

/** Wall and windows of an upper storey. */
export function storey(w: MeshWriter, c: WallCtx, k: Look, p: Path): void {
  const { h, w: width } = c;
  const e = c.wall.edge;
  const m = width / 2;
  const low = c.rise > 0.1 ? c.rise + 0.25 : 0;
  const well = stairs(c, k);
  const { a, b } = free(c, p);
  const loggia = !well && !c.door && c.opposite > 6 && !c.wall.walkOut && width > 4.2 && c.frnd(e, 15) < (k.scheme === 'calm' ? 0.25 : 0.42);
  let units = windows(c, k, p, low);
  const clear = (x0: number, x1: number) => {
    units = units.flatMap((o) => {
      if (o.u1 <= x0 || o.u0 >= x1) return [o];
      const left = { ...o, u1: Math.min(o.u1, x0) };
      const right = { ...o, u0: Math.max(o.u0, x1) };
      return o.kind === 'round' ? [] : [left, right].filter((r) => r.u1 - r.u0 > 0.55);
    });
  };
  if (well) {
    clear(m - WELL - 0.5, m + WELL + 0.5);
    units.push({ kind: 'blocks', u0: m - WELL, u1: m + WELL, y0: c.door ? 2.45 : 0.24, y1: h, seed: 0.97 });
  }
  if (c.door) {
    clear(m - 0.75, m + 0.75);
    units.push({ kind: 'door', u0: m - 0.48, u1: m + 0.48, y0: 0, y1: 2.12, seed: c.rnd(5 + e) });
  } else if (loggia) {
    clear(m - 1.25, m + 1.25);
    units.push({ kind: 'doors', u0: m - 1, u1: m + 1, y0: 0.03, y1: 2.3, seed: c.rnd(6 + e) });
  }

  body(w.stream('core'), k);
  openWall(w, p, h, units.map((o): Opening => ({ ...o, deep: DEEP, fill: (q) => fill(w, c, k, q, o) })));

  const long = k.scheme === 'ribbon' && units.some((o) => o.kind === 'sash');
  if (long) eyebrow(w, k, p, BROW, REACH, [!isVapor(c, nextAlong(c, e, false)), !isVapor(c, nextAlong(c, e, true))]);
  else {
    for (const [i, o] of units.entries()) {
      if (!o.brow) continue;
      const pair = units[i + 1]?.brow && units[i + 1]!.u0 - o.u1 < 0.3;
      if (units[i - 1]?.brow && o.u0 - units[i - 1]!.u1 < 0.3) continue;
      eyebrow(w, k, cut(p, Math.max(p.x0, o.u0 - 0.22), Math.min(p.x1, (pair ? units[i + 1]! : o).u1 + 0.22)), BROW, 0.4);
    }
  }
  if (k.scheme === 'fins') {
    const slots = units.filter((o) => o.kind === 'sash' && o.u0 >= p.x0).sort((x, y) => x.u0 - y.u0);
    trim(w.stream('core'), k);
    for (let i = 0; i + 1 < slots.length; i++) {
      const [l, r] = [slots[i]!.u1, slots[i + 1]!.u0];
      if (r - l < 0.8) w.box((l + r) / 2 - 0.06, 0, 0, (l + r) / 2 + 0.06, h, 0.3, 'ktb');
    }
  }
  if (well) {
    trim(w.stream('core'), k);
    for (const s of [-1, 1]) w.box(m + s * (WELL + 0.14) - 0.07, c.door ? 2.3 : 0, 0, m + s * (WELL + 0.14) + 0.07, h, 0.42, 'ktb');
    if (!c.door) w.box(m - WELL, 0, -0.08, m + WELL, 0.24, 0.05, 'klr');
  }
  if (loggia) balcony(w, c, k, m);
  weather(w, c, k, units, a, b, long ? BROW + 0.14 : 0, h);
  if (c.level === lightLevel(c, k)) glow(w, k, p, a, b, long || k.scheme === 'pairs');
  services(w, c, k, units, a, b);
}

/** The storey that wears the building's one line of light: high enough to be seen, the same for all its walls. */
const lightLevel = (c: RoomCtx, k: Look): number => (k.light === 'none' ? -1 : c.level + c.above > 3 && k.rnd(22) < 0.4 ? 3 : c.level + c.above);

/** A tube under the eyebrow, or one along the wall top on its holders. Some lengths have burnt out. */
function glow(w: MeshWriter, k: Look, p: Path, a: number, b: number, eaves: boolean): void {
  const cove = k.light === 'cove' && eaves;
  const [y, z] = cove ? [BROW - 0.035, 0.09] : [3.02, 0.1];
  const from = p.first ? p.u[0]! + 0.05 : 0.2;
  const to = Math.min(p.x1, b + 0.2);
  const n = Math.max(1, Math.round((to - from) / 1.35));
  let start = -1;
  for (let i = 0; i <= n; i++) {
    const on = i < n && k.rnd(400 + Math.round((p.lx + p.lz) * 3) + i) > (cove ? 0.12 : 0.24);
    const u = from + ((to - from) * i) / n;
    if (i < n) {
      const q = cut(p, u + 0.03, u + (to - from) / n - 0.03);
      if (on) lit(w.stream('detail'), k.lamp, 0.46);
      else w.stream('detail').surface(Mat.plastic, 0x9a958c, { wear: 0.7 });
      const path = q.x.map((x, j) => [x + q.mx[j]! * z, y, q.z[j]! + q.mz[j]! * z] as const);
      w.tube(path, 0.014, 5);
      w.surface(Mat.darkMetal, 0x4a4845, { wear: 0.8 });
      for (const v of [q.u[0]! + 0.02, q.u[q.u.length - 1]! - 0.02]) stand(w, p, v, () => w.box(-0.018, y - 0.03, 0, 0.018, y + 0.022, z + 0.012, 'k'));
    }
    if (on && u >= a - 1e-3 && start < 0) start = u;
    if (!on && start >= 0) {
      if (u - start > 0.5) tubeLight(w, [start, y, z + 0.03], [Math.min(u, to), y, z + 0.03], k.lamp, 0.46, 0.03);
      start = -1;
    }
  }
  if (b - a < 1.5) return;
  // Transformer and its feed.
  const x = b - 0.25;
  const yy = cove ? BROW + 0.2 : 2.62;
  w.surface(Mat.galvanised, 0x9c998f, { wear: 0.9 }).box(x - 0.15, yy, 0, x + 0.15, yy + 0.24, 0.13, 'k');
  w.surface(Mat.rubber, 0x1c1d1e).tube([[x - 0.1, yy + (cove ? 0 : 0.24), 0.06], [x - 0.12, (yy + y) / 2, 0.03], [x - 0.12, y, z - 0.02]], 0.008, 4);
}

/** Curved concrete balcony with a pipe rail. */
function balcony(w: MeshWriter, c: WallCtx, k: Look, m: number): void {
  const e = c.wall.edge;
  const half = Math.min(1.75, c.w / 2 - 0.4);
  const reach = 1.12;
  const q = nose(m - half, m + half, reach, 0.6);
  body(w.stream('core'), k);
  sweep(w, q, [-0.02, 0, 0.42, 0]);
  trim(w, k);
  sweep(w, q, [-0.17, -0.02, -0.17, 0.03, -0.02, 0.03, -0.02, 0]);
  sweep(w, q, [0.42, 0, 0.42, 0.02, 0.47, 0.02, 0.47, -0.12, 0.42, -0.12, 0.42, -0.1, 0, -0.1]);
  plate(w, q, -0.17, false);
  w.surface(Mat.concreteFloor, 0x8f877b, { wear: 0.8 });
  plate(w, q, 0.012, true, -0.05);
  chrome(w.stream('detail'));
  for (const y of [0.7, 0.98]) w.tube(q.x.map((x, i) => [x - q.mx[i]! * 0.05, y, q.z[i]! - q.mz[i]! * 0.05] as const), y > 0.9 ? 0.024 : 0.016, 6);
  for (let i = 1; i < q.x.length - 1; i += i === 1 || i === q.x.length - 3 ? 1 : 5) w.cylinder(q.x[i]! - q.mx[i]! * 0.05, 0.47, q.z[i]! - q.mz[i]! * 0.05, 0.98, 0.014, 0.014, 5, 'none');
  w.surface(Mat.rust, 0x8a5a3c, { wear: 0.9 }).cylinder(m + half - 0.3, -0.24, reach - 0.35, -0.16, 0.025, 0.025, 6, 'both');
  w.push().translate(0, 0, reach);
  w.decal('leak', m - half + 0.7, -0.17, m - half + 1.3, 0.4, 0.004, { seed: c.rnd(31 + e), opacity: 0.8 }).decal('rust', m + 0.2, -0.17, m + 0.6, 0.4, 0.004, { seed: c.rnd(32 + e), opacity: 0.6 });
  w.pop();
  const s = c.rnd(33 + e);
  if (s < 0.7) w.prop((['pachira', 'shrub_tall', 'shrub', 'fern_large'] as const)[Math.floor(s * 5.7)]!, m - half + 0.45, 0.02, 0.5, { yaw: s * 40, scale: 0.8, seed: s });
  if (s > 0.45) w.prop('chair_plastic', m + half - 0.6, 0.02, 0.45, { yaw: s * 9 - 3, seed: s });
}

/** Rainwater pipe, air conditioners and cables, in the same place on every floor. */
function services(w: MeshWriter, c: WallCtx, k: Look, units: readonly Unit[], a: number, b: number): void {
  const e = c.wall.edge;
  const free_ = (x0: number, x1: number, y0: number, y1: number) => units.every((o) => o.u1 + 0.1 < x0 || o.u0 - 0.1 > x1 || o.y1 + 0.1 < y0 || o.y0 - 0.1 > y1);
  if (c.grounded && c.frnd(e, 16) < 0.5 && k.scheme !== 'ribbon') {
    const x = b - 0.08;
    if (free_(x - 0.05, x + 0.05, 0, c.h)) {
      w.stream('detail').surface(Mat.chippedPaint, shade(k.wall, -0.15), { wear: 0.9 }).cylinder(x, 0, 0.08, c.h, 0.045, 0.045, 7, 'none');
      for (const y of [0.4, 2.1]) w.cylinder(x, y, 0.08, y + 0.1, 0.056, 0.056, 7, 'none').box(x - 0.07, y + 0.02, 0, x + 0.07, y + 0.05, 0.06, 'k');
      w.decal('rust', x - 0.2, 0.3, x + 0.2, 1.9, 0, { seed: c.rnd(40 + e), opacity: 0.6 });
    }
  }
  for (const o of units) {
    const s = c.rnd(200 + e * 30 + Math.round(o.u0 * 7));
    if (o.kind !== 'sash' || o.y0 < 0.8 || o.u0 < a || s > 0.24) continue;
    const x = s < 0.12 ? o.u0 + 0.45 : o.u1 - 0.45;
    w.prop(s < 0.1 ? 'ac_unit_rusty' : 'ac_unit', x, o.y0 - 0.3, 0, { seed: s * 4, wear: 0.8 });
  }
  if (c.frnd(e, 17) < 0.35) {
    const y = 0.35;
    w.stream('detail').surface(Mat.rubber, 0x25272a);
    for (const d of [0, 0.03]) {
      const path: [number, number, number][] = [];
      for (let i = 0; i <= 8; i++) path.push([a + ((b - a) * i) / 8, y + d - 0.05 * Math.sin((i % 4) * 0.785), 0.02]);
      w.tube(path, 0.009, 3);
    }
  }
}

/** Where only one of two storeys is rounded, close the corner between them. */
export function cornerLids(w: MeshWriter, c: WallCtx, k: Look): void {
  const { town, cell, level } = c;
  const j = c.leftCorner;
  const rounded = (l: number) => isVapor(c, cell, l) && !town.has(town.neighbor(cell, j), l) && !town.has(town.neighbor(cell, (j + 3) % 4), l);
  trim(w.stream('core'), k);
  if (town.has(cell, level - 1) && (level === 1 || !rounded(level - 1))) cornerLid(w, c, j, ROUND, levelBase(level), true);
  if (town.has(cell, level + 1) && !rounded(level + 1)) cornerLid(w, c, j, ROUND, levelTop(level), false);
}

