import { Mat, type MeshWriter } from '../../../../engine';
import type { WallCtx } from '../../context';
import {
  at,
  awning,
  band,
  bars,
  bladeSign,
  type Hole,
  holedWall,
  lantern,
  lanternString,
  mixColor,
  noren,
  pane,
  planter,
  railing,
  riser,
  shade,
  sheet,
  slope,
  stool,
  streetClutter,
  tuft,
  wallSign,
  windowUnit,
} from '../common';

export const TILES = [0x6d7884, 0xb0684a, 0x7a5f84, 0x4f6898, 0x6b8a70, 0x91806c, 0x9c4648, 0x595e66] as const;

type Bay = 'lattice' | 'paper' | 'blank' | 'entry' | 'counter';

/** Upper storeys lean out over the street, each a little differently. */
const jetty = (c: WallCtx): number => (c.level < 2 || c.rise > 0 ? 0 : 0.06 + 0.26 * c.rnd(3));

/** Timber frame with infill bays, pent eaves between storeys, and a shop or tavern at street level. */
export function yokochoWall(w: MeshWriter, c0: WallCtx): void {
  const e = c0.wall.edge;
  const j = jetty(c0);
  const c: WallCtx = { ...c0, w: c0.w + (c0.ml + c0.mr) * j };
  const W = c.w;
  const { h, swatch } = c;
  const street = c.level === 1 && c.door;
  w.translate(-c0.ml * j, 0, j);

  const plaster = mixColor(swatch.wall, 0xd9ccb4, 0.5);
  const boards = shade(swatch.wall, 0.06);
  const timber = shade(swatch.trim, 0.1);
  const kind = c.crnd(2);
  const infill = kind < 0.62 && !(c.level === 1 && kind > 0.3) ? plaster : boards;
  const infillMat = infill === plaster ? Mat.stucco : Mat.wood;

  const n = Math.max(1, Math.round(W / 1.8));
  const bay = W / n;
  const balcony = c.level > 1 && c.opposite >= 6 && c.rise === 0 && c.frnd(e, 5) < 0.42 && (c.level + Math.floor(c.frnd(e, 6) * 2)) % 2 === 0;
  const entry = street ? Math.floor(c.frnd(e, 7) * n) : -1;
  const counter = street && n > 1 && c.frnd(e, 8) < 0.55 ? (entry + 1) % n : -1;
  const kinds = Array.from({ length: n }, (_, i): Bay => {
    if (i === entry) return 'entry';
    if (i === counter) return 'counter';
    if (balcony) return 'paper';
    const r = c.frnd(e, 10 + i) * 0.7 + c.rnd(20 + i + e * 5) * 0.3;
    return r < 0.45 ? 'lattice' : r < 0.72 ? 'paper' : 'blank';
  });

  const low = c.rise + 0.15;
  const holes: (Hole | null)[] = kinds.map((t, i) => {
    const m = bay * (i + 0.5);
    const half = bay / 2 - 0.17;
    if (t === 'blank') return null;
    if (t === 'entry') return { x0: m - Math.min(half, 0.75), x1: m + Math.min(half, 0.75), y0: 0.02, y1: 2.15 };
    if (t === 'counter') return { x0: m - half, x1: m + half, y0: 0.95, y1: 2.2 };
    const y0 = Math.max(t === 'paper' ? (balcony ? 0.24 : 0.45) : 0.95, low);
    return { x0: m - half, x1: m + half, y0, y1: Math.max(2.3, y0 + 0.75) };
  });

  w.stream('core').surface(infillMat, infill, { wear: 0.5 });
  holedWall(w, 0, 0, W, h, holes.filter((x) => x !== null), 0.14);
  frame(w, c, j, n, timber);

  kinds.forEach((t, i) => {
    const hole = holes[i];
    const seed = c.rnd(i + e * 7 + 30);
    if (!hole) {
      if (c.opposite < 9 && c.rnd(i + e * 7 + 60) < 0.35) {
        w.stream('detail').surface(Mat.wood, shade(swatch.wall, -0.25), { wear: 0.7 });
        const m = bay * (i + 0.5);
        w.box(m - 0.45, 1.1, 0.02, m + 0.45, 2.0, 0.1);
      }
    } else if (t === 'lattice') {
      windowUnit(w, hole, seed, { frame: timber, cols: 1, deep: 0.14 });
      w.stream('detail').surface(Mat.wood, timber);
      bars(w, hole.x0 + 0.08, hole.x1 - 0.08, hole.y0, hole.y1, 0.03, 0.2, 0.06);
      w.box(hole.x0 - 0.05, hole.y0 - 0.08, 0, hole.x1 + 0.05, hole.y0, 0.1);
    } else if (t === 'paper') {
      windowUnit(w, hole, seed, { frame: timber, cols: 3, rows: 3, deep: 0.14, power: 1 });
      if (!balcony && c.rnd(i + e * 7 + 90) < 0.3) windowBox(w, hole, c, seed);
    } else if (t === 'entry') {
      windowUnit(w, hole, seed, { frame: timber, cols: 2, rows: 4, deep: 0.14, power: 1.6, glow: 0.2 });
      noren(w, hole.x0 + 0.05, hole.x1 - 0.05, 2.12, 0.72, 0.08, mixColor(swatch.neon, 0x20243a, 0.55), 0xfff0d8, seed);
      w.anchor('door', (hole.x0 + hole.x1) / 2, 0, 0.7);
    } else counterBar(w, c, hole, timber, seed);
  });

  const eave = c.above > 0 && (c.level === 1 || c.rnd(4) < 0.6);
  const reach = c.opposite < 6 ? 0.6 : street ? 1 : 0.8;
  if (eave) {
    w.stream('core').surface(Mat.roofTile, TILES[c.hue]!, { wear: 0.5 });
    slope(w, c, h - 0.2, reach, h + 0.26, -j, 0.12);
    rafters(w, W, h - 0.32, reach, timber);
  }
  if (balcony) woodBalcony(w, c, timber);
  if (street) streetFront(w, c, kinds, bay, eave ? reach : 0);
  else if (c.level > 1 && !balcony) upperTrim(w, c, eave);
  if (c.level === 2 && c.opposite >= 4.5 && c.opposite <= 9 && c.wall.outBelow === 0 && c.frnd(e, 60) < 0.5) {
    const x = W * (0.3 + 0.4 * c.frnd(e, 61));
    lanternString(w, [x, 0.75, 0], [W - x, 0.75, c.opposite + 0.7], c.frnd(e, 62) < 0.5 ? [0xff5a30, 0xffb050] : [0xffe0b0, 0xff5a30, 0xffb050]);
  }
  if (c.wall.right === 'concave') riser(w, W - 0.22, 0.12, 0, h, 0.06, 0x5a4a40);
}

/** Posts, rails, sill beam and the returns that close a leaning storey against its neighbours. */
function frame(w: MeshWriter, c: WallCtx, j: number, n: number, timber: number): void {
  const { w: W, h } = c;
  w.surface(Mat.wood, timber, { wear: 0.45 });
  if (c.level === 1) {
    w.surface(Mat.concrete, 0x5c5a58, { wear: 0.7 });
    band(w, c, 0, 0.24, 0.1, 0.03);
    w.surface(Mat.wood, timber, { wear: 0.45 });
  } else band(w, c, 0, 0.22, 0.09, 0, -j);
  if (c.above === 0 || c.level > 1) band(w, c, h - 0.2, h, 0.07);
  const rail = Math.max(2.3, c.rise + 0.9);
  w.box(0, rail, 0, W, rail + 0.12, 0.05, 'klr');
  for (let i = 0; i <= n; i++) {
    const x = (W * i) / n;
    const x0 = i === 0 ? -0.05 : x - 0.09;
    const x1 = i === n ? W + 0.05 : x + 0.09;
    w.box(x0, 0.2, 0, x1, h - 0.15, 0.08, 'ktb');
  }
  if (j > 0.01) {
    if (c.wall.left === 'straight') w.quad([0, 0, -j], [0, 0, 0], [0, h, 0], [0, h, -j]);
    if (c.wall.right === 'straight') w.quad([W, 0, 0], [W, 0, -j], [W, h, -j], [W, h, 0]);
  }
}

function rafters(w: MeshWriter, W: number, y: number, reach: number, timber: number): void {
  w.stream('detail').surface(Mat.wood, shade(timber, 0.08));
  const n = Math.max(2, Math.round(W / 0.9));
  for (let i = 0; i < n; i++) {
    const x = (W * (i + 0.5)) / n;
    w.box(x - 0.045, y - 0.1, 0, x + 0.045, y, reach - 0.1, 'kt');
  }
}

function woodBalcony(w: MeshWriter, c: WallCtx, timber: number): void {
  const e = c.wall.edge;
  const inset = (kind: string) => (kind === 'convex' ? 0.1 : kind === 'concave' ? 0.95 : 0.25);
  const x0 = inset(c.wall.left);
  const x1 = c.w - inset(c.wall.right);
  const reach = 0.8;
  w.stream('core').surface(Mat.wood, shade(timber, 0.12));
  w.box(x0, 0.08, 0, x1, 0.22, reach);
  for (const x of [x0 + 0.12, x1 - 0.12]) w.tube([[x, 0.1, reach - 0.12], [x, -0.65, 0.02]], 0.05, 4);
  railing(w, x0 + 0.05, x1 - 0.05, 0.22, reach - 0.06, timber, 0.85, 1, Mat.wood);
  w.surface(Mat.wood, timber);
  bars(w, x0 + 0.12, x1 - 0.12, 0.22, 1.02, reach - 0.06, 0.24, 0.06);
  for (const x of [x0 + 0.05, x1 - 0.05]) w.box(x - 0.03, 1.0, 0, x + 0.03, 1.07, reach, 'k');
  const r = c.frnd(e, 40);
  if (r < 0.4) futon(w, c, x0, x1, reach);
  else if (r < 0.75) for (let x = x0 + 0.5; x < x1 - 0.3; x += 0.75) tuft(w, x, 0.22, 0.45, 0.75, 0x6f9a52, (x * 0.37 + r) % 1, 2);
  if (c.rnd(41 + e) < 0.55) lantern(w, x0 + 0.35, 2.35, 0.55, 0.17, 0.42, 0xff8a3c, 1.4);
}

/** Bedding and shirts aired over the rail. */
function futon(w: MeshWriter, c: WallCtx, x0: number, x1: number, z: number): void {
  const colors = [0xe6dfd2, 0x7fa2b8, 0xc9705e, 0xd8b45a];
  w.stream('detail');
  for (let i = 0, x = x0 + 0.3; x < x1 - 0.8; i++, x += 1.15) {
    w.surface(Mat.fabric, colors[Math.floor(c.rnd(44 + i) * 4)]!, { wear: 0.3 });
    w.box(x, 0.45, z - 0.02, x + 0.75, 1.13, z + 0.05, 'k');
  }
}

function windowBox(w: MeshWriter, h: Hole, c: WallCtx, seed: number): void {
  w.stream('detail').surface(Mat.wood, shade(c.swatch.trim, 0.2));
  w.box(h.x0, h.y0 - 0.34, 0.04, h.x1, h.y0 - 0.06, 0.32);
  for (let x = h.x0 + 0.25; x < h.x1; x += 0.45) tuft(w, x, h.y0 - 0.1, 0.18, 0.42, 0x6f9a52, (seed + x) % 1, 2);
}

/** Standing bar: hatch, counter, stools, steam. */
function counterBar(w: MeshWriter, c: WallCtx, h: Hole, timber: number, seed: number): void {
  w.stream('core');
  pane(w, h, -0.14, seed, 2.6, timber, 0.35);
  w.surface(Mat.wood, shade(c.swatch.wall, 0.22), { wear: 0.35 }).box(h.x0 - 0.1, 0.84, 0, h.x1 + 0.1, 0.94, 0.48);
  w.surface(Mat.wood, timber).box(h.x0, 0.24, 0, h.x1, 0.84, 0.12, 'kb');
  const m = (h.x0 + h.x1) / 2;
  noren(w, h.x0, h.x1, 2.2, 0.42, 0.1, mixColor(c.swatch.neon2, 0x5a1a14, 0.45), 0xffe8c8, seed);
  for (const x of [m - 0.38, m + 0.38]) stool(w, x, 0, 0.78, 0xa8402e);
  w.stream('detail').surface(Mat.plastic, 0xe8e0d0);
  w.cylinder(m - 0.3, 0.94, 0.25, 1.03, 0.07, 0.1, 6, 'top').cylinder(m + 0.35, 0.94, 0.2, 1.14, 0.045, 0.04, 5, 'top');
  w.anchor('counter', m, 0, 0.8);
  w.anchor('steam', m, 2.2, 0.35, 0.35, 0xffe2c4);
}

/** Lantern row, name board, blade sign and clutter under the first eave. */
function streetFront(w: MeshWriter, c: WallCtx, kinds: readonly Bay[], bay: number, eave: number): void {
  const e = c.wall.edge;
  const { swatch } = c;
  const open = c.opposite > 4;
  if (eave > 0 && c.frnd(e, 50) < 0.7) {
    const n = Math.max(2, Math.round(c.w / 1.1));
    const color = c.crnd(51) < 0.6 ? 0xff5a30 : 0xffb050;
    for (let i = 0; i < n; i++) lantern(w, (c.w * (i + 0.5)) / n, c.h - 0.36, eave - 0.22, 0.17, 0.4, color, i % 2 ? 0 : 1.8);
  } else if (eave === 0) awning(w, 0.3, c.w - 0.3, 2.75, 0.95, mixColor(swatch.neon, 0x402020, 0.4));
  const entry = kinds.indexOf('entry');
  if (c.frnd(e, 52) < 0.75) wallSign(w, 'wide', c.frnd(e, 53), bay * (entry + 0.5), 2.38, 0.52, bay - 0.1, swatch.neon, 0.36);
  if (open && c.above > 0 && c.frnd(e, 54) < 0.45) bladeSign(w, c.frnd(e, 55), c.frnd(e, 56) < 0.5 ? 0.35 : c.w - 0.35, c.h + 0.6, 2.1, Math.min(1.3, c.opposite * 0.25), swatch.neon2, 0.38);
  const spans = kinds.flatMap((t, i) => (t === 'entry' || t === 'counter' ? [] : [[bay * i + 0.15, bay * (i + 1) - 0.15] as const]));
  streetClutter(w, spans, { swatch, rnd: (i) => c.frnd(e, 500 + i), leaf: 0x6f9a52 }, 0.55);
}

/** Small life on plain upper walls. */
function upperTrim(w: MeshWriter, c: WallCtx, eave: boolean): void {
  const e = c.wall.edge;
  const r = c.rnd(70 + e);
  if (c.opposite < 9 && r < 0.4) {
    // Washing pole over the alley.
    const z = 0.55;
    w.stream('detail').surface(Mat.wood, 0x8a7050).box(0.5, 2.55, z - 0.025, c.w - 0.5, 2.6, z + 0.025, '');
    for (const x of [0.6, c.w - 0.6]) w.box(x - 0.025, 2.5, 0, x + 0.025, 2.55, z + 0.1, 'k');
    const colors = [0xd8d2c4, 0x5f86a0, 0xb85c4c, 0xcaa24c, 0x86a078];
    for (let i = 0, x = 0.8; x < c.w - 1.1; i++, x += 0.72) {
      w.surface(Mat.fabric, colors[Math.floor(c.rnd(80 + i + e * 9) * colors.length)]!);
      sheet(w, x, 1.75 + c.rnd(90 + i) * 0.3, x + 0.5, 2.56, z, 0.06);
    }
  } else if (!eave && r > 0.72) lantern(w, c.w / 2, 3.1, 0.35, 0.16, 0.4, 0xffb050, 1.2);
  else if (r > 0.6 && c.rise === 0) at(w, c.w * 0.5, 0.22, 0, 0, () => planter(w, 0, 0, 0, 1, 0x5a4a40, r, 0x6f9a52));
}
