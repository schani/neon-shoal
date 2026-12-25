import { Mat, type MeshWriter } from '../../../../engine';
import { levelBase, levelTop } from '../../../../model';
import type { RoomCtx, WallCtx } from '../../context';
import { bush, vineCurtain } from '../canopy/plants';
import { cafeTable, decoSign } from './props';
import { capEnd, cornerLid, mix, nextAlong, type Path, sweep } from './outline';
import { downlight, face, tubeLight, TUNGSTEN } from '../common';

/** Tangent length of rounded building corners. */
export const ROUND = 1.5;
/** Ribbon windows, eyebrow ledge. */
const SILL = 0.95;
const HEAD = 2.3;
const BROW = 2.56;

export const isVapor = (c: RoomCtx, cell: number, level = c.level): boolean => {
  const r = c.town.get(cell, level);
  return r > 0 && Math.floor((r - 1) / 8) === 5;
};

/** Floors that carry the neon line. The same everywhere, so the tube runs on across neighbours. */
export const neonFloor = (level: number): boolean => level % 2 === 1;

/** Vertical centrepiece running up one side of a column, from the door to a stepped crest above the roof. */
export type Spine = 'none' | 'brick' | 'fins';
export function spine(c: RoomCtx, edge: number): Spine {
  if (c.above + c.under < 2 || !c.grounded) return 'none';
  const t = c.crnd(20 + edge);
  return t < 0.2 ? 'brick' : t < 0.42 ? 'fins' : 'none';
}
export const SPINE_HALF = 0.85;

const warm = (w: MeshWriter, x: number, y: number, z: number, seed: number, power = 0.8) => {
  if (seed > 0.35) w.emit(x, y, z, seed > 0.8 ? 0xff9ac8 : 0xffb070, power);
};

/** Sub-path along the straight run, optionally wrapping round the left corner. */
function stretch(p: Path, x0: number, x1: number, arc: boolean): Path {
  const from = arc ? 0 : p.first;
  const cut = (a: number[]) => a.slice(from, p.first + 1);
  const q: Path = { ...p, x: cut(p.x), z: cut(p.z), mx: cut(p.mx), mz: cut(p.mz), nx: cut(p.nx), nz: cut(p.nz), u: cut(p.u) };
  if (!arc) {
    q.x[0] = x0;
    q.u[0] = x0;
    q.mx[0] = 0;
    q.mz[0] = 1;
  }
  q.first = q.x.length - 1;
  q.x.push(x1);
  q.u.push(x1);
  q.z.push(0);
  q.mx.push(0);
  q.mz.push(1);
  q.nx.push(0);
  q.nz.push(1);
  return q;
}

const post = (w: MeshWriter, x: number, y0: number, y1: number, half: number, d: number) => w.stream('detail').box(x - half, y0, 0, x + half, y1, d, 'ktb');

/** Continuous strip of glazing that bends round the corner, with sill, head and mullions. */
export function ribbon(w: MeshWriter, c: WallCtx, p: Path, x0: number, x1: number, arc: boolean, y0 = SILL, y1 = HEAD): void {
  if (x1 - x0 < 0.5) return;
  const s = stretch(p, x0, x1, arc);
  const edge = c.wall.edge;
  w.stream('core');
  if (arc) {
    const seed = c.rnd(60 + edge);
    w.surface(Mat.window, 0xffffff, { seed });
    let i = 0;
    for (let k = 0; k <= s.first; k++) {
      const u = k / s.first;
      const m = w.vertex(s.x[k]! + s.nx[k]! * 0.03, y0, s.z[k]! + s.nz[k]! * 0.03, s.nx[k]!, 0, s.nz[k]!, u, 0);
      w.vertex(s.x[k]! + s.nx[k]! * 0.03, y1, s.z[k]! + s.nz[k]! * 0.03, s.nx[k]!, 0, s.nz[k]!, u, 1);
      if (k) {
        w.tri(i, m, m + 1);
        w.tri(i, m + 1, i + 1);
      }
      i = m;
    }
    warm(w, 0.1, 1.6, 0.3, seed);
  }
  const from = arc ? p.x0 : x0;
  const n = Math.max(1, Math.round((x1 - from) / 1.35));
  const step = (x1 - from) / n;
  for (let i = 0; i < n; i++) {
    const seed = c.rnd(70 + edge * 8 + i + (x0 > c.w / 2 ? 4 : 0));
    const a = from + step * i;
    w.surface(Mat.window, 0xffffff, { seed }).rect(a, y0, a + step, y1, 0.03, [0, 0, 1, 1]);
    if (i % 2 === 0) warm(w, a + step / 2, 1.6, 0.5, seed);
  }
  w.surface(Mat.stucco, c.swatch.trim, { wear: 0.25 });
  sweep(w, s, [y0 - 0.12, 0, y0 - 0.12, 0.13, y0 + 0.02, 0.13, y0 + 0.02, 0.02]);
  w.stream('detail');
  sweep(w, s, [y1 - 0.02, 0.02, y1 - 0.02, 0.09, y1 + 0.1, 0.09]);
  for (let i = arc ? 0 : 1; i < n; i++) post(w, from + step * i, y0, y1, 0.035, 0.08);
  if (!arc) post(w, x0, y0 - 0.12, y1 + 0.1, 0.06, 0.1);
  post(w, x1, y0 - 0.12, y1 + 0.1, 0.06, 0.1);
}

/** Round window with a deep white ring. */
export function porthole(w: MeshWriter, c: RoomCtx, x: number, y: number, r: number, seed: number, z = 0): void {
  const n = 12;
  w.stream('core').surface(Mat.window, 0xffffff, { seed });
  const m = w.vertex(x, y, z + 0.03, 0, 0, 1, 0.5, 0.5);
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    w.vertex(x + Math.cos(a) * r, y + Math.sin(a) * r, z + 0.03, 0, 0, 1, 0.5 + Math.cos(a) / 2, 0.5 + Math.sin(a) / 2);
    if (i) w.tri(m, m + i, m + i + 1);
  }
  w.stream('detail').surface(Mat.stucco, c.swatch.trim, { wear: 0.2 });
  const rings = [
    [r - 0.02, 0.03, -0.7, 0.7],
    [r + 0.06, 0.13, 0, 1],
    [r + 0.17, 0, 0.8, 0.6],
  ] as const;
  const base = w.count;
  for (const [rr, d, side, face] of rings)
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2;
      w.vertex(x + Math.cos(a) * rr, y + Math.sin(a) * rr, z + d, Math.cos(a) * side, Math.sin(a) * side, face, a * rr, d);
    }
  for (let k = 0; k < 2; k++)
    for (let i = 0; i < n; i++) {
      const a = base + k * (n + 1) + i;
      const b = a + n + 1;
      w.tri(a, b, b + 1);
      w.tri(a, b + 1, a + 1);
    }
  warm(w, x, y, z + 0.5, seed);
}

/** Eyebrow ledge over the windows. On neon floors a tube runs along its nose. */
export function brow(w: MeshWriter, c: WallCtx, p: Path): void {
  const lit = neonFloor(c.level);
  const d = lit ? 0.46 : 0.16;
  const profile = [BROW, 0, BROW + 0.03, d, BROW + 0.17, d, BROW + 0.2, 0];
  w.stream('core').surface(Mat.stucco, c.swatch.trim, { wear: 0.3 });
  sweep(w, p, profile);
  for (const end of [0, 1] as const) if (!isVapor(c, nextAlong(c, c.wall.edge, end === 1))) capEnd(w, p, profile, end);
  if (!lit) return;
  w.surface(Mat.neon, c.swatch.neon, { glow: 0.36 });
  sweep(w, p, [BROW + 0.03, d - 0.01, BROW + 0.055, d + 0.075, BROW + 0.145, d + 0.075, BROW + 0.17, d - 0.01]);
  tubeLight(w, [p.x0, BROW + 0.1, d + 0.1], [p.x1, BROW + 0.1, d + 0.1], c.swatch.neon, 0.36, 0.12);
}

/** Three speed lines round the corner under the parapet or above the shopfront. */
export function speedLines(w: MeshWriter, p: Path, y: number, color: number): void {
  w.stream('detail').surface(Mat.stucco, color, { wear: 0.2 });
  for (let i = 0; i < 3; i++) sweep(w, p, [y + i * 0.17, 0.02, y + i * 0.17 + 0.08, 0.02]);
}

/** Tall central bay: glass brick or a neon strip between two fins. */
export function spineBay(w: MeshWriter, c: WallCtx, kind: Spine, y0: number, y1: number): void {
  const m = c.w / 2;
  const a = SPINE_HALF;
  const { swatch } = c;
  w.stream('core').surface(Mat.stucco, swatch.trim, { wear: 0.25 });
  for (const s of [-1, 1]) w.box(m + s * a - 0.11, y0, 0, m + s * a + 0.11, y1, 0.62, 'ktb');
  if (kind === 'brick') {
    const pale = mix(swatch.neon2, 0xffffff, 0.55);
    w.surface(Mat.neon, pale, { glow: 0.14, seed: c.rnd(33) }).rect(m - a + 0.1, y0, m + a - 0.1, y1, 0.16);
    w.stream('detail').surface(Mat.tile, 0xdfeeee, { wear: 0.15 });
    for (let i = 1; i < 4; i++) w.rect(m - a + (i * a) / 2 - 0.025, y0, m - a + (i * a) / 2 + 0.025, y1, 0.2);
    const rows = Math.round((y1 - y0) / 0.42);
    for (let i = 0; i < rows; i++) {
      const y = y0 + ((y1 - y0) * i) / rows;
      w.rect(m - a + 0.1, y, m + a - 0.1, y + 0.05, 0.21);
    }
    w.emit(m, (y0 + y1) / 2, 0.8, pale, 1.8);
  } else {
    w.surface(Mat.stucco, mix(swatch.wall, swatch.trim, 0.5), { wear: 0.3 }).box(m - a + 0.1, y0, 0, m + a - 0.1, y1, 0.14, 'klrtb');
    w.surface(Mat.stucco, swatch.trim, { wear: 0.25 }).box(m - 0.14, y0, 0.14, m + 0.14, y1, 0.44, 'ktb');
    w.surface(Mat.neon, swatch.neon2, { glow: 0.38 }).box(m - 0.05, y0, 0.44, m + 0.05, y1, 0.52, 'ktb');
    for (const s of [-0.48, 0.48]) porthole(w, c, m + s, (y0 + y1) / 2, 0.17, c.rnd(35 + s * 2), 0.14);
    tubeLight(w, [m, y0, 0.56], [m, y1, 0.56], swatch.neon2, 0.38, 0.1);
  }
}

/** Fabric awning in bold stripes, hung at height y. */
export function awning(w: MeshWriter, x0: number, x1: number, y: number, depth: number, a: number, b: number): void {
  const n = Math.max(3, Math.round((x1 - x0) / 0.42));
  const drop = depth * 0.45;
  w.stream('detail');
  for (let i = 0; i < n; i++) {
    const p = x0 + ((x1 - x0) * i) / n;
    const q = x0 + ((x1 - x0) * (i + 1)) / n;
    w.surface(Mat.fabric, i % 2 ? a : b, { wear: 0.15 });
    w.quad([p, y - drop, depth], [q, y - drop, depth], [q, y, 0], [p, y, 0]);
    w.quad([p, y - drop - 0.2, depth], [q, y - drop - 0.2, depth], [q, y - drop, depth], [p, y - drop, depth]);
  }
  w.surface(Mat.fabric, mix(a, 0x403848, 0.55)).quad([x0, y - 0.04, 0], [x1, y - 0.04, 0], [x1, y - drop - 0.2, depth - 0.02], [x0, y - drop - 0.2, depth - 0.02]);
}

/** Door leaf with a porthole and a lit surround. */
function door(w: MeshWriter, c: WallCtx, x: number, color: number): void {
  w.stream('core').surface(Mat.stucco, c.swatch.trim, { wear: 0.2 }).box(x - 0.72, 0, 0, x + 0.72, 2.36, 0.16, 'kb');
  w.surface(Mat.plastic, color, { wear: 0.2 }).rect(x - 0.52, 0.02, x + 0.52, 2.16, 0.18);
  w.surface(Mat.window, 0xffffff, { seed: 0.95 });
  const n = 8;
  const m = w.vertex(x, 1.52, 0.2, 0, 0, 1, 0.5, 0.5);
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI * 2;
    w.vertex(x + Math.cos(a) * 0.26, 1.52 + Math.sin(a) * 0.26, 0.2, 0, 0, 1, 0.5 + Math.cos(a) / 2, 0.5 + Math.sin(a) / 2);
    if (i) w.tri(m, m + i, m + i + 1);
  }
  w.stream('detail').surface(Mat.metal, 0xf0f0ea).box(x + 0.34, 0.7, 0.18, x + 0.4, 1.25, 0.24);
  w.anchor('door', x, 0, 0.3);
}

/** Street-level glazing with a chrome dado, doors in the middle, awning and lettering above. */
export function diner(w: MeshWriter, c: WallCtx, x0: number, x1: number): void {
  const m = (x0 + x1) / 2;
  const { swatch } = c;
  const e = c.wall.edge;
  for (const [a, b, k] of [
    [x0, m - 0.8, 0],
    [m + 0.8, x1, 1],
  ] as const) {
    if (b - a < 0.6) continue;
    const seed = 0.7 + 0.3 * c.rnd(80 + e * 2 + k);
    w.stream('core').surface(Mat.window, 0xffffff, { seed }).rect(a, 0.78, b, 2.34, 0.05, [0, 0, 1, 1]);
    w.surface(Mat.metal, 0xe8eef0, { wear: 0.1 }).box(a - 0.05, 0.62, 0, b + 0.05, 0.78, 0.14, 'k').box(a - 0.05, 0.3, 0, b + 0.05, 0.4, 0.09, 'kb');
    w.surface(Mat.tile, swatch.neon2, { wear: 0.1 }).rect(a, 0.02, b, 0.62, 0.04);
    warm(w, (a + b) / 2, 1.5, 0.7, seed, 1.6);
  }
  door(w, c, m, mix(swatch.neon, 0xffffff, 0.15));
  if (c.opposite > 7 && x1 - m > 2.2) cafeTable(w, c.frnd(e, 6) < 0.5 ? x0 + 0.75 : x1 - 0.75, 0, 0.85, mix(swatch.neon2, 0xffffff, 0.2));
  awning(w, x0 - 0.1, x1 + 0.1, 2.52, 1.15, mix(swatch.neon, 0xffffff, 0.2), 0xfff8f0);
  const slot = decoSign(c.rnd(90 + e));
  const sw = Math.min(3.6, x1 - x0 - 0.2, 0.85 * slot.aspect);
  const sh = sw / slot.aspect;
  w.stream('core').surface(Mat.darkMetal, 0x3a3442).box(m - sw / 2 - 0.08, 2.84, 0, m + sw / 2 + 0.08, 2.92 + sh, 0.6);
  w.surface(Mat.sign, swatch.neon2, { glow: 0.42, seed: c.rnd(91 + e) }).rect(m - sw / 2, 2.88, m + sw / 2, 2.88 + sh, 0.62, [...slot.uv]);
  face(w, m - sw / 2, 2.88, m + sw / 2, 2.88 + sh, 0.66, swatch.neon2, 0.42, 0.45);
  downlight(w, m, 2.8, 0.45, TUNGSTEN, 500, 1.15, { shadow: 0.9 });
}

/** Dark arcade front with two cabinets' worth of moving light. */
export function arcade(w: MeshWriter, c: WallCtx, x0: number, x1: number): void {
  const m = (x0 + x1) / 2;
  const { swatch } = c;
  w.stream('core').surface(Mat.tile, 0x2c2440, { wear: 0.2 }).rect(x0, 0, x1, 2.5, 0.03);
  for (const s of [-1, 1]) {
    const x = m + s * (0.95 + (x1 - x0 - 1.9) / 4);
    const half = Math.min(0.62, (x1 - x0 - 1.9) / 4 - 0.08);
    if (half < 0.3) continue;
    w.surface(Mat.screen, 0xffffff, { glow: 0.3, seed: c.rnd(95 + s) }).rect(x - half, 0.75, x + half, 2.05, 0.07, [0, 0, 1, 1]);
    w.surface(Mat.neon, s > 0 ? swatch.neon : swatch.neon2, { glow: 0.4 });
    w.rect(x - half - 0.09, 0.66, x + half + 0.09, 0.73, 0.08).rect(x - half - 0.09, 2.07, x + half + 0.09, 2.14, 0.08);
    face(w, x - half, 0.75, x + half, 2.05, 0.1, s > 0 ? swatch.neon : swatch.neon2, 0.35, 0.7);
  }
  door(w, c, m, swatch.neon);
}

/** Motel door between small windows, with a number lamp. */
export function motel(w: MeshWriter, c: WallCtx, p: Path, x0: number, x1: number, arc: boolean): void {
  const m = c.w / 2;
  const { swatch } = c;
  door(w, c, m, mix(swatch.neon2, swatch.wall, 0.35));
  ribbon(w, c, p, x0, m - 1.05, arc);
  ribbon(w, c, p, m + 1.05, x1, false);
  w.surface(Mat.neon, 0xffe2b0, { glow: 0.3 }).box(m - 0.16, 2.4, 0.1, m + 0.16, 2.5, 0.3);
  downlight(w, m, 2.38, 0.2, TUNGSTEN, 260, 1.15, { shadow: 0.8 });
}

/** Solid sun balcony with a rounded front, reached through a glass door. */
export function balcony(w: MeshWriter, c: WallCtx): void {
  const m = c.w / 2;
  const { swatch } = c;
  const seg = 8;
  const p: Path = { x: [], z: [], mx: [], mz: [], nx: [], nz: [], u: [], first: 0, x0: 0, x1: 0, lx: 0, lz: 0, rx: 1, rz: 0, width: 0 };
  for (let i = 0; i <= seg; i++) {
    const a = Math.PI * (1 - i / seg);
    const flat = Math.sign(Math.cos(a)) * Math.min(1, Math.abs(Math.cos(a)) * 1.25) * 1.45;
    const nx = Math.cos(a);
    const nz = Math.sin(a);
    p.x.push(m + flat);
    p.z.push(nz * 1.1);
    p.mx.push(nx);
    p.mz.push(nz);
    p.nx.push(nx);
    p.nz.push(nz);
    p.u.push(i * 0.45);
  }
  w.stream('core').surface(Mat.window, 0xffffff, { seed: c.rnd(44) }).rect(m - 0.75, 0.1, m + 0.75, 2.3, 0.03, [0, 0, 1, 1]);
  w.surface(Mat.stucco, swatch.trim, { wear: 0.25 }).box(m - 0.05, 0.1, 0, m + 0.05, 2.3, 0.09, 'ktb');
  sweep(w, p, [0.95, -0.12, 0.06, -0.12]);
  sweep(w, p, [0.83, 0, 0.83, 0.05, 0.95, 0.05, 0.95, -0.12]);
  w.surface(Mat.stucco, swatch.wall, { wear: 0.35 });
  sweep(w, p, [-0.14, 0, 0.83, 0]);
  for (const [y, up] of [
    [0.06, 1],
    [-0.14, -1],
  ] as const) {
    const base = w.vertex(m, y, 0, 0, up, 0, 0, 0);
    for (let i = 0; i <= seg; i++) {
      w.vertex(p.x[i]!, y, p.z[i]!, 0, up, 0, p.x[i]! - m, p.z[i]!);
      if (i) {
        if (up > 0) w.tri(base, base + i, base + i + 1);
        else w.tri(base, base + i + 1, base + i);
      }
    }
  }
  w.surface(Mat.neon, swatch.neon2, { glow: 0.36 });
  sweep(w, p, [0.2, 0.01, 0.23, 0.06, 0.29, 0.06, 0.32, 0.01]);
  tubeLight(w, [p.x0, 0.26, 0.08], [p.x1, 0.26, 0.08], swatch.neon2, 0.36, 0.06);
  if (c.rnd(45) < 0.6) {
    bush(w, m - 1, 0.06, 0.45, c.rnd(46), 0.8);
    vineCurtain(w, m - 1.1, 0.95, 0.75, 1, 1.1, c.rnd(47), BOUGAINVILLEA);
  }
}

export const BOUGAINVILLEA = 0xf04a9c;

/** Close the rounded corner left of this wall against a storey below or above that is square there. */
export function cornerLids(w: MeshWriter, c: WallCtx): void {
  const { town, cell, level } = c;
  const k = c.leftCorner;
  const rounded = (l: number) => isVapor(c, cell, l) && !town.has(town.neighbor(cell, k), l) && !town.has(town.neighbor(cell, (k + 3) % 4), l);
  w.stream('core').surface(Mat.stucco, mix(c.swatch.trim, 0x9a9498, 0.35), { wear: 0.4 });
  if (town.has(cell, level - 1) && (level === 1 || !rounded(level - 1))) cornerLid(w, c, k, ROUND, levelBase(level), true);
  if (town.has(cell, level + 1) && !rounded(level + 1)) cornerLid(w, c, k, ROUND, levelTop(level), false);
}
