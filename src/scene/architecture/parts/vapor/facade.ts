import { filmAt, Mat, type MeshWriter, NEON_FIGURES, NEON_NAMES, NEON_WORDS, neonAt, type NeonName, neonShape, screenLight, screenSeed } from '../../../../engine';
import { hash, levelBase, levelTop } from '../../../../model';
import type { WallCtx } from '../../context';
import { type Act, cageOver, coolerAt, grilleOver, hoodOver, litness, painted, stain } from '../../plan';
import { barsUp, buildingOf, buildingSign, cableRun, cloth, damaged, doorLight, extra, face, fireEscape, HALOGEN, holedWall, laundry, lettering, mixColor, mural, neonSign, overhead, riser, type Rung, scaffold, shade, standpipe, streaks, transformer } from '../common';
import { steelLetters } from './letters';
import { body, chrome, isVapor, lit, type Look, panel, roundOf, steel, stone, trim } from './look';
import { has, line, ring, tubeOf, tubes, upright } from './neon';
import { bay, capEnd, cornerLid, cut, edgePath, nose, type Opening, openWall, part, type Path, plate, sheetAlong, stand, sweep } from './outline';
import { type Balcony, type Bow, type Feature, planStorey, type Scrap, type Span, type Storey, type Unit } from './plan';

/** Felt on ledges, like that of the roofs beside them. */
export const FLASHING = 0x56534e;

/** Outline of a wall with the corners of its house. */
export const pathOf = (c: WallCtx): Path => edgePath(c, c.wall.edge, roundOf(c.building));

/** Free stretch of the wall: where the straight run starts and ends, and where the curve begins if there is one. */
export function free(c: WallCtx, p: Path): Span {
  const curved = p.first > 0;
  return { a: curved ? p.x0 : 0.35, b: p.x1 < c.w - 1e-3 ? p.x1 - 0.12 : c.w - 0.35, arc: curved ? p.u[0]! + 0.16 : 0.35 };
}

export const planOf = (c: WallCtx): Storey => planStorey(c, free(c, pathOf(c)));

type Rnd = (n: number) => number;

/** Steel frame round a pane: rails swept along the wall, a stile at each end. */
export function frame(w: MeshWriter, k: Look, q: Path, y0: number, y1: number, d: number, t = 0.045): void {
  steel(w.stream('detail'), k);
  sweep(w, q, [y0, d + t, y0 + t, d + t, y0 + t, d]);
  sweep(w, q, [y1 - t, d, y1 - t, d + t, y1, d + t]);
  for (const u of [q.u[0]! + t / 2, q.u[q.u.length - 1]! - t / 2]) stand(w, q, u, () => w.box(-t / 2, y0 + t, d, t / 2, y1 - t, d + t, 'ktb'));
}

/** Steel window: panes side by side, now and then a leaf standing open. */
function sash(w: MeshWriter, k: Look, q: Path, y0: number, y1: number, d: number, r: Rnd, seed: number): void {
  w.stream('core').surface(Mat.window, k.steel, { seed, wear: 0.85 });
  sheetAlong(w, q, y0, y1, d);
  frame(w, k, q, y0, y1, d);
  const [u0, u1] = [q.u[0]!, q.u[q.u.length - 1]!];
  if (r(2) < 0.22 && q.first === 0 && u1 - u0 > 0.8) {
    // Hinged at its side, pushed out.
    const wide = Math.min(0.62, (u1 - u0) / 2);
    const left = r(3) < 0.5;
    w.push().translate(left ? u0 + 0.03 : u1 - 0.03, 0, d + 0.06).rotate('y', (left ? -1 : 1) * (0.5 + 0.9 * r(4)));
    const [a, b] = left ? [0, wide] : [-wide, 0];
    steel(w.stream('detail'), k).box(a, y0 + 0.03, 0, b, y0 + 0.07, 0.03, '').box(a, y1 - 0.07, 0, b, y1 - 0.03, 0.03, '').box(a, y0 + 0.07, 0, a + 0.035, y1 - 0.07, 0.03, 'tb').box(b - 0.035, y0 + 0.07, 0, b, y1 - 0.07, 0.03, 'tb');
    w.surface(Mat.glass, 0x59686a, { wear: 0.8 }).rect(a + 0.035, y0 + 0.07, b - 0.035, y1 - 0.07, 0.016).quad([b - 0.035, y0 + 0.07, 0.012], [a + 0.035, y0 + 0.07, 0.012], [a + 0.035, y1 - 0.07, 0.012], [b - 0.035, y1 - 0.07, 0.012]);
    w.pop();
  }
  if (seed > 0.7) stand(w, q, (u0 + u1) / 2, () => w.emit(0, (y0 + y1) / 2, 0.4, 0xffb070, 0.7));
}

function fill(w: MeshWriter, c: WallCtx, k: Look, q: Path, o: Unit, r: Rnd): void {
  const { u0, u1, y0, y1 } = o;
  const d = -o.deep;
  w.stream('core');
  switch (o.fill) {
    case 'bricked':
      w.surface(r(1) < 0.5 ? Mat.brick : r(1) < 0.75 ? Mat.concrete : k.body, r(1) < 0.5 ? 0x8d6a58 : r(1) < 0.75 ? 0x8d8a82 : shade(k.wall, r(9) < 0.4 ? 0.14 : -0.3), { wear: 0.8 });
      sheetAlongMetres(w, q, y0, y1, d);
      break;
    case 'boarded':
      w.surface(r(2) < 0.7 ? Mat.plywood : Mat.planks, 0x8b7a60, { wear: 0.9 });
      sheetAlongMetres(w, q, y0, y1, d);
      if (r(3) < 0.4 && u1 - u0 > 0.9) w.decal('tag', u0 + 0.05, y0 + 0.1, u1 - 0.05, y0 + 0.9, d + 0.004, { seed: r(4) });
      break;
    case 'sheet':
      w.surface(Mat.window, k.steel, { seed: 0.05, wear: 1 });
      sheetAlong(w, q, y0, y1, d);
      if (o.u0 >= 0.3) cloth(w.surface(Mat.tarp, k.cloth, { wear: 0.9 }), u0 - 0.06, u1 + 0.06, y1 + 0.08, (y1 - y0) * (0.7 + 0.5 * r(5)), 0.03, { folds: 3, depth: 0.05, seed: r(6) });
      break;
    case 'blocks':
      w.surface(Mat.glassBlock, r(7) < 0.7 ? 0xffd2a0 : 0xd7e4d6, { seed: o.up || o.down ? 0.97 : r(8), wear: 0.7 });
      sheetAlongMetres(w, q, y0, y1, d + 0.02);
      break;
    case 'bath':
      w.surface(Mat.glassFrosted, k.steel, { seed: r(1), wear: 0.8 });
      sheetAlong(w, q, y0, y1, d);
      frame(w, k, q, y0, y1, d);
      break;
    case 'louvre':
      louvre(w, k, q, y0, y1, d, r);
      break;
    case 'screen':
      screen(w, k, o, r);
      break;
    case 'slot':
      slot(w, k, q, o, r);
      break;
    case 'round':
      porthole(w, k, (u0 + u1) / 2, (y0 + y1) / 2, (u1 - u0) / 2, r(1));
      if (has(c, k, 'rings')) ring(w, (u0 + u1) / 2, (y0 + y1) / 2, (u1 - u0) / 2 + 0.1, tubeOf(k, r(9), 0.08));
      break;
    case 'door':
      leaf(w, k, u0, u1, y1, d, r(1));
      if (c.door) doorLamp(w, c, (u0 + u1) / 2, y1 + 0.32, r(1));
      break;
    case 'loggia':
      loggia(w, k, o, r);
      break;
    default:
      sash(w, k, q, y0, y1, d, r, o.by ? 0.22 + 0.78 * litness(o.by) : r(1));
  }
  if (o.mended) {
    const { with: by, y0: l, y1: u } = o.mended;
    const z = o.fill === 'screen' ? 0.17 - o.deep : 0.05 - o.deep;
    w.stream('core');
    if (by === 'vent') louvre(w, k, q, l, u, z - 0.03, r);
    else w.surface(by === 'boards' ? Mat.plywood : by === 'bricks' ? Mat.brick : Mat.concrete, by === 'boards' ? 0x8b7a60 : by === 'bricks' ? 0x8d6a58 : 0x9a958a, { wear: 0.9 }).rect(u0, l, u1, u, z);
  }
  if (y0 > 0.3 && !o.down && o.fill !== 'round') sill(w, k, q, y0);
}

/** Bent slats in a steel frame. */
function louvre(w: MeshWriter, k: Look, q: Path, y0: number, y1: number, d: number, r: Rnd): void {
  w.stream('core').surface(Mat.rubber, 0x0d0e0f, { wear: 1 });
  sheetAlongMetres(w, q, y0, y1, d);
  w.surface(r(1) < 0.5 ? Mat.galvanised : Mat.chippedPaint, r(1) < 0.5 ? 0x9a978d : k.steel, { wear: 0.9 });
  const n = Math.max(3, Math.round((y1 - y0) / (0.1 + 0.08 * r(2))));
  const h = (y1 - y0) / n;
  for (let i = 0; i < n; i++) if ((r(3) * 97 + i * 0.377) % 1 > 0.06) sweep(w, q, [y0 + i * h, d + 0.1, y0 + (i + 0.95) * h, d + 0.02]);
  frame(w, k, q, y0, y1, d, 0.05);
}

/** Pierced concrete blocks in running bond before a dark landing. */
function screen(w: MeshWriter, k: Look, { u0, u1, y0, y1, deep }: Unit, r: Rnd): void {
  w.stream('core').surface(Mat.rubber, r(1) < 0.25 ? 0x4a3c2a : 0x121110, { wear: 1 }).rect(u0, y0, u1, y1, -deep);
  // Air behind the blocks.
  const d = deep - 0.16;
  const size = 0.24 + 0.12 * k.rnd(60);
  const rows = Math.max(1, Math.round((y1 - y0) / size));
  const cols = Math.max(2, Math.round((u1 - u0) / (size * (k.rnd(61) < 0.5 ? 1 : 1.5))));
  const [h, s, t] = [(y1 - y0) / rows, (u1 - u0) / cols, 0.024];
  trim(w.stream('detail'), k);
  for (let j = 0; j <= rows; j++) w.box(u0, y0 + j * h - t, -d - 0.05, u1, y0 + j * h + t, 0.01 - d, 'klr');
  const bond = k.rnd(62) < 0.6 ? 0.5 : 0;
  for (let j = 0; j < rows; j++) {
    for (let i = bond && j % 2 ? 0 : 1; i < cols; i++) {
      const x = u0 + (i + (j % 2 ? bond : 0)) * s;
      if (x < u1 - 0.05) w.box(x - t, y0 + j * h + t, -d - 0.05, x + t, y0 + (j + 1) * h - t, -d, 'ktb');
    }
  }
  w.stream('core');
  // Where some have fallen out, somebody put a board.
  if (r(2) < 0.3) w.surface(Mat.plywood, 0x8b7a60, { wear: 1 }).rect(u0 + s * Math.floor(r(3) * (cols - 1)), y0 + h * Math.floor(r(4) * (rows - 1)), u0 + s * Math.floor(r(3) * (cols - 1)) + s, y0 + h * Math.floor(r(4) * (rows - 1)) + 2 * h, 0.014 - d);
}

/** One storey of glass that runs through several: panes, and a panel before every floor. */
function slot(w: MeshWriter, k: Look, q: Path, o: Unit, r: Rnd): void {
  const d = -o.deep;
  const [low, high] = [o.down ? 0.32 + 0.3 * k.rnd(63) : o.y0, o.up ? o.y1 - 0.3 : o.y1];
  sash(w, k, q, low, high, d, r, r(1));
  if (o.down || o.up) panel(w.stream('core'), k);
  if (o.down) sweep(w, q, [o.y0, d + 0.05, low, d + 0.05, low, d]);
  if (o.up) sweep(w, q, [high, d, high, d + 0.05, o.y1, d + 0.05]);
}

/** Room open to the air behind a rail. */
function loggia(w: MeshWriter, k: Look, o: Unit, r: Rnd): void {
  const { u0, u1, y0, y1 } = o;
  const z = -o.deep;
  const left = r(1) < 0.5;
  const door = left ? [u0 + 0.18, u0 + 1] : [u1 - 1, u1 - 0.18];
  const pane = left ? [u0 + 1.2, u1 - 0.2] : [u0 + 0.2, u1 - 1.2];
  const holes = [{ x0: door[0]!, x1: door[1]!, y0: y0 + 0.02, y1: Math.min(y1 - 0.1, 2.15) }];
  if (pane[1]! - pane[0]! > 0.5) holes.push({ x0: pane[0]!, x1: pane[1]!, y0: 0.9, y1: Math.min(y1 - 0.1, 2.15) });
  panel(w.stream('core'), k);
  holedWall(w, u0, y0, u1, y1, holes, 0.1, z);
  holes.forEach((h, i) => w.surface(i ? Mat.window : Mat.chippedPaint, i ? k.steel : k.cloth, { seed: r(2), wear: 0.9 }).rect(h.x0, h.y0, h.x1, h.y1, z - 0.1, [0, 0, 1, 1]));
  if (r(3) < 0.5) trim(w, k).box(u0, y0, -0.16, u1, 0.9, -0.05, 'lrb');
  else {
    steel(w.stream('detail'), k).box(u0, 0.94, -0.1, u1, 0.98, -0.05, 'lr');
    barsUp(w, u0 + 0.08, u1 - 0.08, y0, 0.94, -0.075, 0.11 + 0.04 * r(4), 0.014);
  }
  const t = r(5);
  if (t < 0.4) w.prop((['pachira', 'shrub', 'fern_large'] as const)[Math.floor(t * 7.4)]!, u0 + (u1 - u0) * (0.2 + 0.6 * r(6)), y0, -0.5, { yaw: t * 30, scale: 0.8, seed: t });
  else if (t < 0.7) laundry(w, u0 + 0.12, u1 - 0.12, 2.2, -0.3, (i) => r(10 + (i % 20)), 0.7);
  if (r(7) < 0.2) {
    lit(w.stream('detail'), HALOGEN, 0.42).cylinder((u0 + u1) / 2, y1 - 0.1, -0.5, y1 - 0.02, 0.09, 0.09, 9, 'both');
    w.light('point', (u0 + u1) / 2, y1 - 0.2, -0.5, { color: HALOGEN, power: 34, w: 0.15 });
  }
}

const sheetAlongMetres = (w: MeshWriter, q: Path, y0: number, y1: number, d: number) => sweep(w, q, [y0, d, y1, d]);

/** Cast sill with a drip. */
function sill(w: MeshWriter, k: Look, q: Path, y: number): void {
  const profile = [y - 0.07, 0, y - 0.08, 0.075, y - 0.012, 0.075, y + 0.004, -0.02];
  trim(w.stream('detail'), k);
  sweep(w, q, profile);
  capEnd(w, q, profile, 0);
  capEnd(w, q, profile, 1);
}

/** Concrete eyebrow with a drip along its lip. */
export function eyebrow(w: MeshWriter, k: Look, q: Path, y: number, reach: number): void {
  const profile = [y, 0, y, reach - 0.07, y - 0.022, reach - 0.05, y - 0.022, reach - 0.012, y - 0.01, reach, y + 0.07, reach, y + 0.085, reach - 0.015, y + 0.14, 0];
  trim(w.stream('core'), k);
  sweep(w, q, profile);
  for (const end of [0, 1] as const) capEnd(w, q, [y, 0, y, reach, y + 0.08, reach, y + 0.14, 0], end);
}

/** Round window of real glass in a cast ring; the wall has a square hole behind it. */
function porthole(w: MeshWriter, k: Look, x: number, y: number, r: number, seed: number): void {
  // A multiple of eight, so that the corners of the square hole fall on points.
  const n = 16;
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

/** Lamp over a door, and the place people come out. */
export function doorLamp(w: MeshWriter, c: WallCtx, x: number, y: number, seed: number): void {
  doorLight(w, c, x, y, 0, seed, c.level === 1 ? 140 : 60);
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
  if (y0 < 0.1) streaks(w, c, 2 + Math.round(3 * k.wear), y1);
  const s = c.rnd(340 + e * 40);
  const x = a + (b - a - 1) * s;
  if (s < 0.4 && b - a > 1.4 && clear(x, x + 1, y1 - 1.6, y1)) w.decal('crack', x, y1 - 1.6, x + 1, y1, 0, { seed: s });
}

/** Wall and windows of an upper storey, and what has become of them. */
export function storey(w: MeshWriter, c: WallCtx, p: Path): void {
  const { h } = c;
  const e = c.wall.edge;
  const { a, b, arc } = free(c, p);
  const s = planStorey(c, { a, b, arc });
  const { k, units } = s;
  const at = (i: number): Rnd => (n) => hash(c.cell * 4 + e, c.level * 64 + i, n, 67);
  (s.skin === 'panel' ? panel : body)(w.stream('core'), k);
  openWall(w, p, h, units.map((o, i): Opening => ({ ...o, fill: (q) => fill(w, c, k, q, o, at(i)) })));

  for (const o of units) if (o.brow && !(units.some((v) => v.brow && o.u0 - v.u1 > 0 && o.u0 - v.u1 < 0.25))) {
    // A pair shares one.
    const pair = units.find((v) => v.brow && v.u0 - o.u1 > 0 && v.u0 - o.u1 < 0.25) ?? o;
    eyebrow(w, k, cut(p, Math.max(p.x0, o.u0 - 0.2), Math.min(p.x1, pair.u1 + 0.2)), Math.max(o.y1, pair.y1) + 0.1, o.brow);
  }
  const [first, last] = [p.u[0]!, p.u[p.u.length - 1]!];
  if (s.brow) for (const [x0, x1] of s.brow.parts) if (Math.min(x1, last) - Math.max(x0, first) > 0.4) eyebrow(w, k, cut(p, Math.max(x0, first), Math.min(x1, last)), s.brow.y, s.brow.reach);
  trim(w.stream('core'), k);
  for (const { y, tall, out } of s.lines) moulding(w, p, y, tall, out);
  for (const r of s.ribs) w.box(r.x - r.half, 0, 0, r.x + r.half, h, r.out, 'ktb');
  for (const f of s.fields) field(w, k, f, units);
  s.balconies.forEach((o, i) => balcony(w, c, k, p, o, at(20 + i)));
  s.bows.forEach((o, i) => bow(w, c, k, o, at(30 + i)));
  for (const f of s.features) feature(w, c, k, f);
  s.scraps.forEach((o, i) => scrap(w, k, o, at(40 + i)(1), s.brow?.y ?? h));
  for (const o of units) for (const v of o.acts) act(w, c, k, o, v);
  for (const m of s.marks) stain(w, m);
  weather(w, c, k, units, a, b, 0, s.brow ? s.brow.y : h);
  tubes(w, c, k, p, s, a, b);
  if (c.above === 0 && c.opposite >= 3 && c.opposite < 14 && !k.round) overhead(w, c, 0x8a877c);
  if (c.grounded && c.frnd(e, 16) < 0.5 && units.every((o) => o.u1 < b - 0.16) && s.balconies.every((o) => o.u1 < b - 0.2) && s.bows.every((o) => o.x1 < b - 0.2)) standpipe(w, b - 0.07, 0.1, 0, h, 0.045, shade(k.wall, -0.15), Mat.chippedPaint);
  if (at(41)(1) < 0.3) cableRun(w, [[a, 0.3, 0.03], [a + (b - a) * at(41)(2), 0.22, 0.03], [b, 0.34, 0.03]], 2, at(41)(3));
}

/** Raised course with a slope on top, closed at its ends. */
function moulding(w: MeshWriter, p: Path, y: number, tall: number, out: number): void {
  const profile = [y, 0, y, out, y + tall, out, y + tall + out * 0.3, 0];
  sweep(w, p, profile);
  for (const end of [0, 1] as const) capEnd(w, p, profile, end);
}

/** Fluted render, tiles in a frame, or a coat of the second colour between windows. */
function field(w: MeshWriter, k: Look, { x0, x1, y0, y1, kind }: Storey['fields'][number], units: readonly Unit[]): void {
  if (kind === 'stripe' || kind === 'strip') {
    const holes = units.flatMap((o) => {
      const at = { x0: Math.max(x0, o.u0), x1: Math.min(x1, o.u1), y0: Math.max(y0, o.y0), y1: Math.min(y1, o.y1) };
      return at.x1 - at.x0 > 0.01 && at.y1 > at.y0 ? [at] : [];
    });
    panel(w.stream('core'), k);
    holedWall(w, x0, y0, x1, y1, holes, 0.012, 0.012);
    trim(w.stream('detail'), k);
    if (kind === 'stripe') w.box(x0, y0 - 0.06, 0, x1, y0, 0.05, 'k').box(x0, y1, 0, x1, y1 + 0.06, 0.05, 'k');
    else for (const x of [x0 - 0.05, x1]) w.box(x, y0, 0, x + 0.05, y1, 0.045, 'k');
    return;
  }
  if (kind === 'tiles') {
    w.stream('core').surface(Mat.mosaic, shade(k.second, -0.1), { wear: 0.7 }).rect(x0, y0, x1, y1, 0.012);
    trim(w.stream('detail'), k).box(x0, y0 - 0.05, 0, x1, y0, 0.05, 'k').box(x0, y1, 0, x1, y1 + 0.05, 0.05, 'k');
    return;
  }
  const n = Math.round((x1 - x0) / (0.16 + 0.12 * k.rnd(64)));
  const s = (x1 - x0) / n;
  trim(w.stream('detail'), k);
  for (let i = 0; i < n; i++) {
    const x = x0 + i * s;
    w.quad([x + s * 0.12, y0, 0.002], [x + s * 0.5, y0, 0.05], [x + s * 0.5, y1, 0.05], [x + s * 0.12, y1, 0.002]).quad([x + s * 0.5, y0, 0.05], [x + s * 0.88, y0, 0.002], [x + s * 0.88, y1, 0.002], [x + s * 0.5, y1, 0.05]);
  }
}

/** What a tenant put up at an opening. */
function act(w: MeshWriter, c: WallCtx, k: Look, u: Unit, a: Act): void {
  if (!u.by) return;
  const o = { ...u.by, x0: u.u0, x1: u.u1, y0: u.y0, y1: u.y1, reveal: u.deep };
  const paint = ([k.cloth, k.steel, 0x7a6b58, 0x6f7d78] as const)[Math.floor(a.r(60) * 4)]!;
  switch (a.what) {
    case 'cooler':
      return coolerAt(w, o, a);
    case 'cage':
      return cageOver(w, c, o, a, paint);
    case 'hood':
      return hoodOver(w, o, a, paint);
    case 'grille':
      return grilleOver(w, o, a);
    case 'paint':
      return painted(w, c, o, a, { mat: a.r(61) < 0.5 ? Mat.plaster : Mat.peelingPlaster, color: mixColor(paint, k.wall, 0.5), wear: 0.85 });
    case 'awning':
    case 'laundry':
    case 'blind':
      return extra(w, a.what, o, { paint, deep: o.reveal, r: (n) => a.r(70 + n) });
    case 'box': {
      // Two pots on a bracket, or a long one.
      const [x, y] = [(o.x0 + o.x1) / 2, o.y0 - 0.1];
      steel(w.stream('detail'), k).box(o.x0, y - 0.03, 0, o.x1, y, 0.3, 'k');
      if (a.r(62) < 0.5) w.prop('planter_box_long', x, y, 0.16, { scale: Math.min(1, (o.x1 - o.x0) / 1.1), seed: a.r(63), wear: 0.9 });
      else for (const s of [-0.25, 0.3]) w.prop(a.r(64) < 0.5 ? 'potted_plant_broad' : 'potted_plant_tall', x + s, y, 0.15, { yaw: a.r(65) * 6 + s, seed: a.r(66) + s, scale: 0.55 });
    }
  }
}

/** Balcony with rounded corners, or a deck along the whole wall; some have been closed in. */
function balcony(w: MeshWriter, c: WallCtx, k: Look, p: Path, o: Balcony, r: Rnd): void {
  const u0 = Math.max(o.u0, p.u[0]!);
  const { u1, reach } = o;
  const q = o.along ? along(p, u0, u1, reach) : nose(u0, u1, reach, Math.min(o.round, reach - 0.05, (u1 - u0) / 2 - 0.05));
  const shut = o.use === 'glazed' || o.use === 'boxed';
  const rail = shut ? 'solid' : o.front;
  const wall = { solid: 0.86 + 0.1 * k.rnd(65), pipe: 0.3 + 0.2 * k.rnd(65), glass: 0.12, bars: 0.06 }[rail];
  const n = q.x.length;
  const ring = (d: number, y: number) => q.x.map((x, i) => [x + q.mx[i]! * d, y, q.z[i]! + q.mz[i]! * d] as const);
  (k.rnd(66) < 0.6 ? body : panel)(w.stream('core'), k);
  sweep(w, q, [-0.02, 0, wall, 0]);
  trim(w, k);
  sweep(w, q, [-0.17, -0.02, -0.17, 0.03, -0.02, 0.03, -0.02, 0]);
  sweep(w, q, [wall, 0, wall, 0.02, wall + 0.05, 0.02, wall + 0.05, -0.12, wall, -0.12, wall, -0.1, 0, -0.1]);
  floor(w, p, q, o, -0.17, false);
  if (has(c, k, 'decks')) line(w, q, q.u[1]!, q.u[n - 2]!, -0.23, { ...tubeOf(k, r(7)), z: -0.1 }, 1.4);
  w.surface(Mat.concreteFloor, 0x8f877b, { wear: 0.8 });
  floor(w, p, q, o, 0.012, true);
  w.stream('detail');
  if (shut) {
    const glass = o.use === 'glazed';
    const top = c.h - 0.3;
    if (glass) w.stream('core').surface(Mat.window, k.steel, { seed: r(1), wear: 0.9 });
    else w.stream('core').surface(r(2) < 0.5 ? Mat.corrugated : Mat.plywood, r(2) < 0.5 ? k.cloth : 0x8b7a60, { wear: 0.95 });
    for (let i = 0; i + 1 < n; i++) {
      const [a, b] = [ring(-0.06, wall + 0.05)[i]!, ring(-0.06, wall + 0.05)[i + 1]!];
      const parts = glass ? Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / 1.1)) : 1;
      for (let j = 0; j < parts; j++) {
        const at = (t: number): [number, number] => [a[0] + (b[0] - a[0]) * t, a[2] + (b[2] - a[2]) * t];
        const [[x0, z0], [x1, z1]] = [at(j / parts), at((j + 1) / parts)];
        if (glass) w.quad([x0, wall + 0.05, z0], [x1, wall + 0.05, z1], [x1, top, z1], [x0, top, z0], [0, 0, 1, 1]);
        else w.quad([x0, wall + 0.05, z0], [x1, wall + 0.05, z1], [x1, top, z1], [x0, top, z0]);
      }
    }
    trim(w.stream('core'), k);
    sweep(w, q, [top, -0.12, top, 0.06, top + 0.07, 0.06, top + 0.09, -0.12]);
    floor(w, p, q, o, top + 0.09, true);
  } else if (rail === 'pipe') {
    chrome(w);
    for (const y of [wall + (0.98 - wall) * 0.5, 0.98]) w.tube(ring(-0.05, y), y > 0.9 ? 0.024 : 0.016, 6);
  } else if (rail === 'bars') {
    steel(w, k).tube(ring(-0.05, 1), 0.02, 5);
    for (let i = 0; i + 1 < n; i++) {
      const [a, b] = [ring(-0.05, 0)[i]!, ring(-0.05, 0)[i + 1]!];
      const m = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / 0.13));
      for (let j = 0; j < m; j++) w.box(a[0] + ((b[0] - a[0]) * j) / m - 0.007, wall, a[2] + ((b[2] - a[2]) * j) / m - 0.007, a[0] + ((b[0] - a[0]) * j) / m + 0.007, 1, a[2] + ((b[2] - a[2]) * j) / m + 0.007, 'tb');
    }
  } else if (rail === 'glass') {
    w.stream('core').surface(Mat.glassFrosted, 0x9fb0ac, { seed: 0.1, wear: 0.8 });
    sweep(w, q, [wall + 0.05, -0.04, 0.96, -0.04]);
    sweep(w, q, [0.96, -0.055, wall + 0.05, -0.055]);
    chrome(w.stream('detail')).tube(ring(-0.05, 0.98), 0.022, 6);
  }
  if (!shut && rail !== 'solid') for (let i = 1; i < n - 1; i += i === 1 || i === n - 3 ? 1 : 5) w.cylinder(ring(-0.05, 0)[i]![0], wall, ring(-0.05, 0)[i]![2], 0.98, 0.014, 0.014, 5, 'none');
  // Streaks from the slab, and what is kept on it.
  const m = (Math.max(u0, p.x0) + u1) / 2;
  const half = u1 - m;
  w.push().translate(0, 0, reach);
  w.decal('leak', m - half * 0.7, -0.17, m - half * 0.7 + 0.6, 0.4, 0.034, { seed: r(3), opacity: 0.8 }).decal('rust', m + half * 0.3 * r(4), -0.17, m + half * 0.3 * r(4) + 0.4, 0.3, 0.034, { seed: r(5), opacity: 0.6 });
  w.pop();
  if (shut) return;
  if (o.use === 'laundry') laundry(w, m - half + 0.25, m + half - 0.25, 2.15 + 0.15 * r(6), reach * 0.6, (i) => r(10 + (i % 20)), 0.75);
  const things = half > 1.6 ? 3 : 2;
  for (let i = 0; i < things; i++) {
    const t = r(30 + i);
    const x = m - half + 0.4 + ((2 * half - 0.8) * (i + r(34 + i))) / things;
    if (o.use === 'plants' || t < 0.3) w.prop((['pachira', 'shrub_tall', 'shrub', 'fern_large', 'potted_plant_tall'] as const)[Math.floor(t * 47) % 5]!, x, 0.02, reach * 0.5, { yaw: t * 40, scale: 0.65 + 0.3 * t, seed: t });
    else if (t > 0.72) w.prop(t > 0.86 ? 'chair_plastic' : 'chair_bistro', x, 0.02, reach * 0.45, { yaw: t * 9 - 3, seed: t, wear: 0.8 });
  }
  if (half > 2.4) {
    // Party wall between two flats.
    trim(w.stream('core'), k).box(m + r(40) - 0.55, 0.01, 0, m + r(40) - 0.49, 1.9, reach - 0.12, 'kb');
  }
}

/** Outline of a deck that follows the wall at `reach`, closed at its ends. */
function along(p: Path, u0: number, u1: number, reach: number): Path {
  const s = cut(p, u0, u1);
  const n = s.x.length - 1;
  const q: Path = { ...s, x: [], z: [], mx: [], mz: [], nx: [], nz: [], u: [], first: 0 };
  const put = (x: number, z: number, nx: number, nz: number, mx = nx, mz = nz) => {
    const i = q.x.length;
    q.u.push(i ? q.u[i - 1]! + Math.hypot(x - q.x[i - 1]!, z - q.z[i - 1]!) : 0);
    for (const [list, v] of [[q.x, x], [q.z, z], [q.nx, nx], [q.nz, nz], [q.mx, mx], [q.mz, mz]] as const) list.push(v);
  };
  // Sides at right angles to the wall's ends.
  put(s.x[0]!, s.z[0]!, -s.nz[0]!, s.nx[0]!);
  for (let i = 0; i <= n; i++) {
    const [x, z] = [s.x[i]! + s.mx[i]! * reach, s.z[i]! + s.mz[i]! * reach];
    if (!i) put(x, z, -s.nz[0]!, s.nx[0]!, s.mx[0]! - s.nz[0]!, s.mz[0]! + s.nx[0]!);
    put(x, z, s.nx[i]!, s.nz[i]!, i ? (i < n ? s.mx[i]! : s.mx[n]! + s.nz[n]!) : s.mx[0]! - s.nz[0]!, i ? (i < n ? s.mz[i]! : s.mz[n]! - s.nx[n]!) : s.mz[0]! + s.nx[0]!);
    if (i === n) put(x, z, s.nz[n]!, -s.nx[n]!, s.mx[n]! + s.nz[n]!, s.mz[n]! - s.nx[n]!);
  }
  put(s.x[n]!, s.z[n]!, s.nz[n]!, -s.nx[n]!);
  return q;
}

/** Top or underside of a balcony. */
function floor(w: MeshWriter, p: Path, q: Path, o: Balcony, y: number, up: boolean): void {
  if (!o.along) return plate(w, q, y, up, up ? -0.05 : 0);
  const s = cut(p, Math.max(o.u0, p.u[0]!), o.u1);
  sweep(w, s, up ? [y, o.reach - 0.03, y, 0] : [y, 0, y, o.reach]);
}

/** Storey of a rounded bay: a band of glass all round it. */
function bow(w: MeshWriter, c: WallCtx, k: Look, o: Bow, r: Rnd): void {
  const q = bay(o.x0, o.x1, o.reach, o.round, o.panes);
  const n = q.x.length - 1;
  const top = o.up ? c.h : o.head + 0.42;
  const low = o.down ? 0 : -0.12;
  (k.rnd(66) < 0.6 ? body : panel)(w.stream('core'), k);
  sweep(w, q, [low, 0, o.sill, 0, o.sill, -0.08]);
  sweep(w, q, [o.head, -0.08, o.head, 0, top, 0]);
  // Glass: one pane for each corner, the rest across the front.
  const seams = [0, 1, 5, ...Array.from({ length: o.panes - 1 }, (_, i) => 6 + i), n - 5, n - 1, n].filter((v, i, all) => all.indexOf(v) === i).sort((a, b) => a - b);
  const odd = Math.floor(r(1) * (seams.length + 3));
  const sill = o.state === 'lifted' ? o.sill + 0.3 + 0.35 * r(9) : o.sill;
  if (sill > o.sill) {
    // The lower panes gave way to panels.
    w.stream('core').surface(r(10) < 0.5 ? Mat.chippedPaint : Mat.plywood, r(10) < 0.5 ? shade(k.steel, 0.15) : 0x8b7a60, { wear: 0.9 });
    sheetAlongMetres(w, q, o.sill, sill, -0.04);
  }
  for (let i = 0; i + 1 < seams.length; i++) {
    const g = part(q, seams[i]!, seams[i + 1]!);
    const [mat, tint] = i === odd || (o.state === 'boarded' && r(20 + i) < 0.7) ? ([Mat.plywood, 0x8b7a60] as const) : o.state === 'walled' && i !== seams.length >> 1 ? ([k.body, shade(k.wall, -0.05)] as const) : o.state === 'blocks' ? ([Mat.glassBlock, 0xffd2a0] as const) : ([o.state === 'frosted' ? Mat.glassFrosted : Mat.window, k.steel] as const);
    w.stream('core').surface(mat, tint, { seed: r(4 + (i % 3)), wear: 0.85 });
    (mat === Mat.window || mat === Mat.glassFrosted ? sheetAlong : sheetAlongMetres)(w, g, sill, o.head, -0.07);
    if (o.state === 'shaded' && i !== odd && r(30 + i) < 0.75) {
      // Bamboo blinds hung outside, let down as far as each needs.
      w.surface(Mat.tarp, shade(k.cloth, -0.1), { wear: 0.9 });
      sheetAlongMetres(w, g, o.head - (o.head - sill) * (0.3 + 0.6 * r(40 + i)), o.head, -0.015);
    }
    steel(w.stream('detail'), k);
    stand(w, g, g.u[0]!, () => w.box(-0.03, o.sill, -0.09, 0.03, o.head, -0.01, 'ktb'));
  }
  steel(w, k);
  for (const y of [o.sill, o.head - 0.05]) sweep(w, q, [y, -0.03, y + 0.05, -0.03, y + 0.05, -0.08]);
  trim(w.stream('core'), k);
  sweep(w, q, [o.sill - 0.09, 0, o.sill - 0.09, 0.05, o.sill - 0.01, 0.05, o.sill, 0]);
  if (!o.down) {
    plate(w, q, low, false);
    sweep(w, q, [low, 0, low, 0.03, low + 0.14, 0.03, low + 0.15, 0]);
  }
  if (has(c, k, 'bows')) line(w, q, q.u[0]! + 0.1, q.u[n]! - 0.1, o.head + 0.2, tubeOf(k, r(11), 0.09), 1.3);
  if (!o.up) {
    sweep(w, q, [top, 0, top, 0.07, top + 0.1, 0.07, top + 0.12, 0]);
    w.surface(Mat.bitumen, FLASHING, { wear: 0.9 });
    plate(w, q, top + 0.11, true);
  }
  w.push().translate(0, 0, o.reach);
  w.decal('leak', o.x0 + o.round, low, o.x0 + o.round + 0.6, o.sill - 0.1, 0.003, { seed: r(8), opacity: 0.8 });
  w.pop();
}

/** The part of something tall that crosses this storey. */
function feature(w: MeshWriter, c: WallCtx, k: Look, f: Feature): void {
  const { h, level } = c;
  const e = c.wall.edge;
  const rung: Rung = { x0: f.x0, x1: f.x1, h, index: level - f.from, count: f.to - f.from + 1, r: (n) => hash(c.cell * 4 + e, f.from, n, 68), s: (n) => hash(c.cell * 4 + e, level, n, 69) };
  switch (f.kind) {
    case 'escape':
      return fireEscape(w, rung);
    case 'scaffold':
      return scaffold(w, rung);
    case 'mural':
      return mural(w, rung, k.wall, buildingSign(c, 'tall', rung.r(4), { kinds: ['painted'], tags: rung.r(20) < 0.6 ? ['deco', 'play', 'drink'] : ['food'] }));
    case 'name':
      return lettering(w, rung, k.name, k.wall);
    case 'riser':
      return riser(w, rung);
    case 'stairs':
      trim(w.stream('core'), k);
      if (rung.r(1) < 0.6) for (const x of [f.x0 - 0.1, f.x1 + 0.1]) w.box(x - 0.06, 0, 0, x + 0.06, h, 0.14 + 0.3 * rung.r(2), 'ktb');
      return;
    case 'blade':
      return blade(w, c, k, f);
    case 'led':
      return ledWall(w, k, rung);
    case 'figure':
      if (!rung.index) figure(w, k, rung);
      return;
    case 'flag':
      if (!rung.index) flag(w, k, rung, Math.min(3.1, Math.max(2.4, 0.3 * c.opposite)));
  }
}

/** Enamel of sign boards. */
const BOARDS = [0x1b2230, 0x2a1518, 0x14262a, 0x241c2c, 0x1d1d1f] as const;

/** Neon for a field of this size: which drawing, and metres to its square. The house's own name may be among them. */
function neonFor(w: MeshWriter, k: Look, x: number, z: number, wide: number, high: number): { name: NeonName; size: number; wide: number; high: number } | null {
  const fit = (n: NeonName) => {
    const [x0, y0, x1, y1] = neonShape(n).box;
    const size = Math.min(wide / (x1 - x0), high / (y1 - y0), 6.4);
    return { name: n, size, wide: size * (x1 - x0), high: size * (y1 - y0) };
  };
  const [px, , pz] = w.point(x, 0, z);
  const name = neonAt(px, pz, [...NEON_FIGURES, ...NEON_WORDS, ...NEON_NAMES.filter((n) => n.toUpperCase() === k.name)], (n) => Math.sqrt((fit(n).wide * fit(n).high) / (wide * high)) + (isWord(n) ? 0 : 0.25));
  return name && fit(name);
}
const fault = (name: NeonName, t: number) => {
  const { length } = neonShape(name).glows;
  const group = Math.floor(t * 97) % length;
  return length < 2 || t > 0.42 ? null : t < 0.2 ? { dead: group } : t < 0.32 ? { faulty: group } : 'stuck' as const;
};
const isWord = (n: NeonName): boolean => !NEON_FIGURES.includes(n);

/** Neon on the wall, over two storeys where it finds the room. */
function figure(w: MeshWriter, k: Look, o: Rung): void {
  const [m, room] = [(o.x0 + o.x1) / 2, o.count * o.h - 0.75];
  const sign = neonFor(w, k, m, 0, o.x1 - o.x0 - 0.15, room);
  if (!sign) return;
  const y = 0.4 + sign.high / 2 + (room - sign.high) * 0.3;
  const board = o.r(20) < 0.15 ? 0.05 : 0;
  if (board) w.stream('core').surface(Mat.chippedPaint, BOARDS[Math.floor(o.r(21) * BOARDS.length)]!, { wear: 0.75 }).box(m - sign.wide / 2 - 0.16, y - sign.high / 2 - 0.16, 0, m + sign.wide / 2 + 0.16, y + sign.high / 2 + 0.16, board, 'k');
  w.push().translate(0, 0, board);
  neonSign(w, sign.name, m, y, sign.size, { seed: 0.89 * o.r(22), ails: fault(sign.name, o.r(23)), mirror: !isWord(sign.name) && o.r(24) < 0.5 });
  w.pop();
  const side = o.r(25) < 0.5 ? -1 : 1;
  if (o.r(26) < 0.5) transformer(w, m + side * (sign.wide / 2 - 0.2), Math.max(0.02, y - sign.high / 2 - 0.5), [m + side * (sign.wide / 2 - 0.55), y - sign.high / 2, 0]);
}

/** Neon on both sides of a board that stands out over the pavement, stayed with rods. */
function flag(w: MeshWriter, k: Look, o: Rung, reach: number): void {
  const [x, room] = [(o.x0 + o.x1) / 2, o.count * o.h - 1.2];
  const sign = neonFor(w, k, x, 0.6, reach - 0.3, room);
  if (!sign) return;
  const [wide, high] = [sign.wide + 0.34, sign.high + 0.34];
  const [y0, z0] = [0.5 + (room - sign.high) * 0.3, 0.32];
  const [y1, z1] = [y0 + high, z0 + wide];
  w.stream('core').surface(Mat.chippedPaint, BOARDS[Math.floor(o.r(21) * BOARDS.length)]!, { wear: 0.75 }).box(x - 0.06, y0, z0, x + 0.06, y1, z1);
  steel(w.stream('detail'), k);
  for (const y of [y0 + 0.2, y1 - 0.2]) w.box(x - 0.03, y - 0.03, 0, x + 0.03, y + 0.03, z0, 'k');
  for (const s of [-1, 1]) w.tube([[x + s * 0.5, y1 + 0.1, 0], [x + s * 0.06, y1 - 0.05, z1 - 0.3]], 0.009, 4);
  for (const s of [-1, 1]) {
    w.push().translate(x + s * 0.06, (y0 + y1) / 2, (z0 + z1) / 2).rotate('y', (s * Math.PI) / 2);
    neonSign(w, sign.name, 0, 0, sign.size, { seed: 0.89 * o.r(22), ails: fault(sign.name, o.r(23)), mirror: !isWord(sign.name) && s < 0, lamps: 2 });
    w.pop();
  }
}

/** Fin that carries the name of the house from top to bottom, past the roof if nothing stands on it. */
function blade(w: MeshWriter, c: WallCtx, k: Look, f: Feature): void {
  const { h, level } = c;
  const out = 0.3;
  const m = (f.x0 + f.x1) / 2;
  const over = level === f.to && c.above === 0 ? 1.2 + 0.6 * k.rnd(67) : 0;
  (k.rnd(68) < 0.5 ? stone : panel)(w.stream('core'), k);
  w.box(f.x0, 0, over ? -0.3 : 0, f.x1, h + over, out, level === f.from ? 'k' : 'kb');
  if (over) w.quad([f.x1, h, -0.3], [f.x0, h, -0.3], [f.x0, h + over, -0.3], [f.x1, h + over, -0.3]);
  chrome(w.stream('detail'));
  for (const x of [f.x0, f.x1 - 0.04]) w.box(x, 0, out, x + 0.04, h + over, out + 0.025, 'ktb');
  if (k.rnd(72) < 0.6) for (const x of [f.x0 - 0.05, f.x1 + 0.05]) upright(w, x, 0.02, h + over - 0.05, tubeOf(k, k.rnd(73) + x * 0.01, 0.14), level, x < m === (level % 2 > 0) ? 1.4 : 0);
  const word = k.name;
  const tall = (f.to - f.from + 1) * h + 1.2;
  const pitch = Math.min(1.3, (tall - 0.9) / word.length);
  const size = Math.min(0.8, pitch * 0.72);
  for (let i = 0; i < word.length; i++) {
    const y = (f.to - level + 1) * h + 0.75 - (i + 1) * pitch;
    const mine = y + size / 2 >= 0 && (y + size / 2 < h || (level === f.to && over > 0));
    if (mine) steelLetters(w, word[i]!, m, y, out, size, { paint: k.steel, lamp: k.letters, seed: k.rnd(69) + i * 0.013, alive: 0.8 });
  }
}

/** One storey of a wall of LEDs: the film runs over all of them. */
function ledWall(w: MeshWriter, k: Look, o: Rung): void {
  const [x, , z] = w.point((o.x0 + o.x1) / 2, 0, 0);
  const film = filmAt(x, z);
  const [y0, y1] = [o.index ? 0 : 0.4, o.index === o.count - 1 ? o.h - 0.5 : o.h];
  const tall = o.count * o.h - 0.9;
  const v = (y: number) => (o.index * o.h + y - 0.4) / tall;
  const deep = 0.24;
  w.stream('core').surface(Mat.darkMetal, 0x15171a, { wear: 0.6 });
  for (const x of [o.x0 - 0.06, o.x1]) w.box(x, y0, 0, x + 0.06, y1, deep + 0.012, 'ktb');
  if (!o.index) w.box(o.x0 - 0.06, y0 - 0.06, 0, o.x1 + 0.06, y0, deep + 0.012, 'k');
  if (o.index === o.count - 1) w.box(o.x0 - 0.06, y1, 0, o.x1 + 0.06, y1 + 0.06, deep + 0.012, 'k');
  w.surface(Mat.screen, 0xffffff, { glow: 0.3, seed: screenSeed(film, k.rnd(71)) }).rect(o.x0, y0, o.x1, y1, deep, [0, v(y0), 1, v(y1)]);
  face(w, o.x0, y0, o.x1, y1, deep + 0.03, screenLight(film), 0.3, 0.25, { shadow: 0.4 });
  // Cabinet seams, and a maintenance walk under the lowest row.
  w.stream('detail').surface(Mat.darkMetal, 0x0c0d0f, { wear: 0.5 }).box(o.x0 - 0.06, y1 - 0.012, deep, o.x1 + 0.06, y1 + 0.012, deep + 0.012, 'k');
  if (!o.index) w.surface(Mat.galvanised, 0x8f8c84, { wear: 0.9 }).box(o.x0 - 0.1, 0.1, 0, o.x1 + 0.1, 0.14, 0.62, 'k').tube([[o.x0 - 0.08, 0.14, 0.6], [o.x0 - 0.08, 1.0, 0.6], [o.x1 + 0.08, 1.0, 0.6], [o.x1 + 0.08, 0.14, 0.6]], 0.016, 5);
}

/** What was hung on a blank stretch, or put right on it. */
function scrap(w: MeshWriter, k: Look, { kind, x, y }: Scrap, s: number, high: number): void {
  switch (kind) {
    case 'grille':
      w.prop('vent_grille', x, y + 0.6, 0, { seed: s, wear: 0.9 }).decal('leak', x - 0.3, y - 0.9, x + 0.3, y + 0.5, 0.001, { seed: s });
      break;
    case 'vent':
      w.prop('vent_fan_box', x, y + 0.7, 0, { seed: s, wear: 0.9 }).decal('grime', x - 0.4, y, x + 0.4, y + 1.2, 0.001, { seed: s });
      break;
    case 'box':
      w.prop('electric_box', x, y, 0, { seed: s, wear: 1 });
      cableRun(w, [[x, y + 0.25, 0.03], [x + (s - 0.5) * 0.6, 3.1, 0.03]], 2, s);
      break;
    case 'plaque': {
      // Cast rosette of three rings, the fashion of 1938.
      trim(w.stream('detail'), k).push().translate(x, y + 0.8, 0).rotate('x', Math.PI / 2);
      for (const [r, z] of [[0.42, 0.02], [0.3, 0.045], [0.16, 0.07]] as const) w.cylinder(0, 0, 0, z, r, r * 0.97, 18, 'top');
      w.pop();
      break;
    }
    case 'mended': {
      const tall = 0.6 + 1.4 * ((s * 13) % 1);
      const wide = 0.5 + 1.2 * ((s * 7) % 1);
      damaged(w, y > 1.4 ? { x, y: high - 0.2 * tall, wide, tall, top: high } : { x, y: 0.15 * tall, wide, tall, foot: 0 }, s, k.body, k.wall);
      break;
    }
    case 'bricks': {
      const [a, b, t] = [0.34 + 0.22 * s, y - 0.1, y + 0.9 + 0.5 * s];
      w.stream('detail').surface(s < 0.5 ? Mat.brick : Mat.concrete, s < 0.5 ? 0x94705f : 0x9a958a, { wear: 0.9 }).rect(x - a, b, x + a, t, 0.006);
      trim(w, k).box(x - a - 0.08, b - 0.07, 0, x + a + 0.08, b, 0.06, 'k').box(x - a - 0.06, t, 0, x + a + 0.06, t + 0.07, 0.045, 'k');
      for (const e of [x - a - 0.05, x + a]) w.box(e, b, 0, e + 0.05, t, 0.04, 'ktb');
      w.decal('grime', x - a, b, x + a, t, 0.008, { seed: s });
      w.decal('leak', x - a, b - 0.9, x, b, 0.002, { seed: s });
    }
  }
}

/** Where the corners of two storeys differ, close what is left between them. */
export function cornerLids(w: MeshWriter, c: WallCtx, k: Look): void {
  const { town, cell, level } = c;
  const j = c.leftCorner;
  const round = (l: number) => (isVapor(c, cell, l) && !town.has(town.neighbor(cell, j), l) && !town.has(town.neighbor(cell, (j + 3) % 4), l) ? roundOf(buildingOf(town, cell, l)) : 0);
  w.stream('core').surface(Mat.bitumen, FLASHING);
  if (town.has(cell, level - 1) && (level === 1 || round(level - 1) < k.round)) cornerLid(w, c, j, k.round, levelBase(level), true);
  trim(w, k);
  if (town.has(cell, level + 1) && round(level + 1) < k.round) cornerLid(w, c, j, k.round, levelTop(level), false);
}
