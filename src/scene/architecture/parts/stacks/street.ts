import { Mat, type MeshWriter } from '../../../../engine';
import type { WallCtx } from '../../context';
import {
  airCon,
  arrises,
  at,
  band,
  batten,
  cableRun,
  canvasAwning,
  doorUnit,
  downlight,
  face,
  FLUORESCENT,
  glazing,
  type Hole,
  holedWall,
  hood,
  mixColor,
  nook,
  shade,
  standpipe,
  steps,
  stockedShelves,
  TUNGSTEN,
  wallSign,
} from '../common';
import { family, type Family, signColor, slabColor, worn } from './family';

/** Underside of the boards over the shops, and of the canopy. */
const HEAD = 2.5;
type Trade = 'stairs' | 'noodles' | 'grocer' | 'workshop' | 'window' | 'half' | 'shut' | 'plant';

interface Front extends Hole {
  trade: Trade;
}

/** Street level: a row of small shops between tiled piers under a concrete canopy. */
export function street(w: MeshWriter, c: WallCtx): void {
  const f = family(c);
  const e = c.wall.edge;
  const fronts = trades(c);
  const narrow = c.opposite < 6;
  const slab = slabColor(c);

  w.stream('core').surface(f.wall.mat, shade(f.wall.color, -0.08), { wear: 0.85 });
  const [x0, x1] = arrises(w, c, 0, c.h);
  holedWall(w, x0, 0, x1, c.h, fronts, 0.3);
  piers(w, c, fronts, f);

  // One canopy for the whole building.
  const reach = narrow ? 0.12 : 0.95 + 0.2 * (c.hue % 2);
  w.stream('core').surface(Mat.stainedConcrete, slab, { wear: 0.9 });
  band(w, c, c.h - 0.2, c.h, reach, 0.02);

  fronts.forEach((h, i) => {
    const r = (k: number) => c.frnd(e, 420 + i * 40 + k);
    SHOPS[h.trade](w, c, h, f, r);
    if (h.trade !== 'stairs' && h.trade !== 'plant') boards(w, c, h, r, narrow);
  });
  if (!narrow) {
    const lit = c.frnd(e, 402);
    if (lit < 0.6) batten(w, c.w * (0.25 + 0.5 * c.frnd(e, 403)), c.h - 0.2, reach * 0.62, 1.2, { glow: 0.46, mode: lit < 0.08 ? 2 : 1, color: lit < 0.35 ? FLUORESCENT : 0xfff0d6 });
    w.decal('leak', c.w * 0.2, c.h - 0.2, c.w * 0.7, c.h - 0.02, reach, { seed: lit });
  }
  if (c.crnd(65) < 0.8) cableRun(w, [[-c.ml * 0.09, c.h - 0.3, 0.09], [c.w * 0.45, c.h - 0.34, 0.09], [c.w + c.mr * 0.09, c.h - 0.3, 0.09]], 3, c.crnd(68));
  if (c.wall.left === 'concave') standpipe(w, 0.2, 0.12, 0, c.h, 0.06, 0x7d7a70);
  if (c.wall.right === 'concave') standpipe(w, c.w - 0.2, 0.12, 0, c.h, 0.06, 0x7d7a70);
}

/** Who rents what between the piers. Every front has one way in. */
function trades(c: WallCtx): Front[] {
  const e = c.wall.edge;
  const [a, b] = [c.wall.left === 'straight' ? 0.2 : 0.4, c.w - (c.wall.right === 'straight' ? 0.2 : 0.4)];
  const narrow = c.opposite < 6;
  const stairs = b - a > 3 && c.frnd(e, 404) < 0.5;
  const span = b - a - (stairs ? 1.35 : 0);
  const n = Math.max(1, Math.round(span / 2.7));
  const pier = 0.3;
  const width = (span - pier * (n - 1)) / n;
  const open = opensShop(c) && c.frnd(e, 405) < (narrow ? 0.4 : 0.75) ? Math.floor(c.frnd(e, 407) * n) : -1;
  const out: Front[] = [];
  let x = a;
  const left = stairs && c.frnd(e, 408) < 0.5;
  const stair = (from: number): Front => ({ x0: from, x1: from + 1.05, y0: 0, y1: 2.35, trade: 'stairs' });
  if (left) {
    out.push(stair(x));
    x += 1.35;
  }
  for (let i = 0; i < n; i++) {
    const r = c.frnd(e, 410 + i);
    const trade: Trade = i === open && width > 1.7 ? (r < 0.5 ? 'noodles' : r < 0.78 ? 'grocer' : 'workshop') : narrow ? (r < 0.5 ? 'plant' : 'shut') : r < 0.34 ? 'window' : r < 0.5 ? 'half' : r < 0.88 ? 'shut' : 'plant';
    out.push({ x0: x, x1: x + width, y0: 0, y1: trade === 'plant' ? 2.3 : HEAD, trade });
    x += width + pier;
  }
  if (stairs && !left) out.push(stair(b - 1.05));
  return out;
}

/** One modelled shop to a room: the other sides end at their glass or shutter. */
function opensShop(c: WallCtx): boolean {
  const sides = [0, 1, 2, 3].filter((k) => !c.town.has(c.town.neighbor(c.cell, k), c.level));
  return sides[Math.floor(c.crnd(406) * sides.length)] === c.wall.edge;
}

/** How deep a shop can be before it breaks through the wall around a sharp corner. */
export function roomBehind(c: WallCtx, h: Hole, want: number): number {
  const cot = (m: number) => (m > 1 ? (m * m - 1) / (2 * m) : 0);
  const [l, r] = [c.wall.left === 'convex' ? cot(c.ml) : 0, c.wall.right === 'convex' ? cot(c.mr) : 0];
  return Math.min(want, l > 0 ? (h.x0 - 0.12) / l - 0.3 : want, r > 0 ? (c.w - h.x1 - 0.12) / r - 0.3 : want);
}

/** Tiled piers between the shops, papered over with stickers and bills. */
function piers(w: MeshWriter, c: WallCtx, fronts: readonly Front[], f: Family): void {
  const e = c.wall.edge;
  const kind = c.crnd(440);
  const [mat, color] = kind < 0.35 ? ([Mat.whiteTile, 0xa9a596] as const) : kind < 0.65 ? ([Mat.grimyTile, mixColor(c.swatch.wall, 0x7a7a70, 0.5)] as const) : kind < 0.85 ? ([Mat.mosaic, mixColor(f.paint, 0x8a867c, 0.35)] as const) : ([Mat.polishedStone, 0x5a5552] as const);
  const edges = [0, ...fronts.flatMap((h) => [h.x0, h.x1]), c.w];
  const z = 0.03;
  for (let i = 0; i < edges.length; i += 2) {
    const [a, b] = [edges[i]! + (i === 0 && c.wall.left === 'convex' ? 0.03 : 0), edges[i + 1]! - (i === edges.length - 2 && c.wall.right === 'convex' ? 0.03 : 0)];
    if (b - a < 0.12) continue;
    w.stream('core').surface(mat, color, { wear: 0.85 }).box(a, 0, 0, b, 2.28, z, 'kb');
    w.surface(Mat.polishedStone, 0x3c3a38, { wear: 0.8 }).box(a, 0, 0, b, 0.16, z + 0.015, 'kb');
    const r = c.frnd(e, 450 + i);
    if (b - a < 0.18) continue;
    const m = (a + b) / 2;
    const half = Math.min(0.24, (b - a) / 2 - 0.015);
    if (r < 0.55) w.decal('stickers', m - half, 1.1 + r * 0.4, m + half, 1.1 + r * 0.4 + half * 2, z, { seed: r });
    if (r > 0.35) w.decal('flyers', m - half, 0.95 + r * 0.3, m + half, 1.75 + r * 0.3, z, { seed: r });
    if (r > 0.7) w.decal('tag', m - half, 0.4, m + half, 0.9, z, { seed: r, tint: 0x20242a });
  }
}

/** Name boards over a shop: old ones stay up behind the new. */
function boards(w: MeshWriter, c: WallCtx, h: Front, r: (k: number) => number, narrow: boolean): void {
  const m = (h.x0 + h.x1) / 2;
  const width = h.x1 - h.x0;
  const open = h.trade !== 'shut';
  const color = signColor(c, r(20));
  if (r(21) < (open ? 0.92 : 0.6)) wallSign(w, 'wide', r(22), m + (r(23) - 0.5) * 0.3, HEAD + 0.08, 0.5, width * (0.75 + 0.25 * r(24)), color, open && r(25) < 0.85 ? 0.42 : 0, 0.05);
  if (narrow || !open) return;
  if (r(26) < 0.42) canvasAwning(w, h.x0 - 0.12, h.x1 + 0.12, HEAD + 0.06, 0.8, 0.2, mixColor([0x3f5f58, 0x6b3d33, 0x5a5648, 0x37495e][Math.floor(r(27) * 4)]!, 0x7a766c, 0.25), 0.9);
}

type Shop = (w: MeshWriter, c: WallCtx, h: Front, f: Family, r: (k: number) => number) => void;

/** Roller shutter in its guides, `gap` metres off the ground. */
function roller(w: MeshWriter, h: Hole, gap: number, color: number, r: (k: number) => number): void {
  const z = -0.2;
  w.stream('core').surface(Mat.shutter, color, { wear: 0.55 + r(1) * 0.35 }).rect(h.x0, gap, h.x1, h.y1 - 0.24, z);
  w.surface(Mat.galvanised, 0x9a968a, { wear: 0.85 }).box(h.x0, h.y1 - 0.26, z - 0.02, h.x1, h.y1, -0.02, 'klrt');
  for (const x of [h.x0, h.x1 - 0.07]) w.box(x, 0, z - 0.02, x + 0.07, h.y1 - 0.26, z + 0.05, 'ktb');
  w.box(h.x0 + 0.07, gap, z - 0.02, h.x1 - 0.07, gap + 0.07, z + 0.03, 'klr');
  if (gap > 0.3) w.surface(Mat.shutter, color, { wear: 0.8 }).quad([h.x1, gap, z - 0.012], [h.x0, gap, z - 0.012], [h.x0, h.y1 - 0.24, z - 0.012], [h.x1, h.y1 - 0.24, z - 0.012]);
}

/** Night light from an open shop falling into the street. */
const spill = (w: MeshWriter, h: Hole, color: number, glow: number, share: number): void => face(w, h.x0, Math.max(0.4, h.y0), h.x1, h.y1, 0.02, color, glow, share, { shadow: 0.7, range: 9 });

const TINS = [0x6b3a30, 0x8f7f58, 0x4a574a, 0x8b867a, 0x3f4d5a, 0x7a5a42, 0x9d978a, 0x57504a] as const;

const SHOPS: Record<Trade, Shop> = {
  /** Stairs to the flats: mailboxes, meters, a bare tube, a steel gate that never shuts. */
  stairs(w, c, h, f, r) {
    const deep = roomBehind(c, h, 1.75);
    const m = (h.x0 + h.x1) / 2;
    nook(w, { ...h, y1: 3, z0: -0.3, depth: deep, wall: Mat.grimyTile, wallColor: 0x8f9c8c, floor: Mat.terrazzo, floorColor: 0x77726a });
    w.stream('core').surface(Mat.plaster, 0x77756a, { wear: 0.9 }).quad([h.x0, 2.42, -1.05], [h.x1, 2.42, -1.05], [h.x1, 2.42, -0.3], [h.x0, 2.42, -0.3]).rect(h.x0, 2.42, h.x1, 3, -1.05);
    w.surface(Mat.terrazzo, 0x8a857a, { wear: 0.9 });
    steps(w, h.x0, h.x1, 0, -0.72, 6);
    batten(w, m, 2.41, -0.62, 0.62, { glow: 0.52, mode: r(2) < 0.15 ? 2 : 0 });
    // Mailboxes on one side, meters on the other.
    w.push().translate(h.x0, 1.05, -0.36).rotate('y', Math.PI / 2);
    w.stream('detail').surface(Mat.chippedPaint, mixColor(f.paint, 0x8d9188, 0.35), { wear: 0.6 });
    for (let i = 0; i < 6; i++) w.box((i % 3) * 0.17, Math.floor(i / 3) * 0.24, 0, (i % 3) * 0.17 + 0.158, Math.floor(i / 3) * 0.24 + 0.225, 0.09, 'k');
    w.surface(Mat.darkMetal, 0x1c1d1e);
    for (let i = 0; i < 6; i++) w.rect((i % 3) * 0.17 + 0.03, Math.floor(i / 3) * 0.24 + 0.16, (i % 3) * 0.17 + 0.13, Math.floor(i / 3) * 0.24 + 0.18, 0.092);
    w.decal('stickers', 0.02, -0.5, 0.42, -0.08, 0, { seed: r(3) }).pop();
    at(w, h.x1, 1.55, -0.62, -Math.PI / 2, () => w.prop('meter_row', 0, 0, 0, { wear: 0.8, scale: 0.6 }));
    // Gate folded back against the reveal.
    w.stream('detail').surface(Mat.chippedPaint, f.paint, { wear: 0.85 });
    const s = r(4) < 0.5;
    const hinge = s ? h.x0 + 0.03 : h.x1 - 0.03;
    for (let i = 0; i < 8; i++) w.box(hinge - 0.009, 0.05, 0.02 + i * 0.115, hinge + 0.009, 2.2, 0.038 + i * 0.115, 'tb');
    for (const y of [0.05, 0.9, 2.2]) w.box(hinge - 0.014, y, -0.02, hinge + 0.014, y + 0.03, 0.86, 'b');
    wallSign(w, 'label', r(5), m, 2.42, 0.22, 0.7, 0xf2e6c4, r(6) < 0.5 ? 0.3 : 0, 0.03);
    w.anchor('door', m, 0, 0.8);
  },

  /** Counter to the street, stools, a cook lit from above, broth on the glass. */
  noodles(w, c, h, f, r) {
    const deep = roomBehind(c, h, 1.9);
    const m = (h.x0 + h.x1) / 2;
    nook(w, { ...h, z0: -0.3, depth: deep, wall: Mat.whiteTile, wallColor: 0xb3ad98, floor: Mat.paving, floorColor: 0x4a4640 });
    const back = -0.3 - deep;
    stockedShelves(w, h.x0 + 0.2, h.x1 - 0.2, [1.35, 1.75], back, 0.26, (i) => r(100 + i), TINS, 0x5a4a38);
    for (let i = 0, x = h.x0 + 0.15; x < h.x1 - 0.25; i++, x += 0.27) if (r(200 + i) < 0.8) w.decal('poster', x, 2.02, x + 0.2, 2.42, back, { seed: r(210 + i), tint: r(220 + i) < 0.25 ? 0xc89a40 : 0xd6ceb8 });
    // Counter with a glazed front half and a steamed-up screen.
    const door = r(7) < 0.5 ? h.x0 : h.x1 - 0.75;
    const [a, b] = door === h.x0 ? [h.x0 + 0.8, h.x1] : [h.x0, h.x1 - 0.8];
    w.stream('core').surface(Mat.mosaic, mixColor(f.paint, 0x7a766a, 0.3), { wear: 0.8 }).box(a, 0, -0.62, b, 0.92, -0.22, 'kb');
    w.surface(Mat.steel, 0xffffff, { wear: 0.6 }).box(a - 0.02, 0.92, -0.66, b, 0.97, 0.14, 'k');
    glazing(w, { x0: a, x1: b, y0: 0.97, y1: 1.36 }, -0.6, { frame: 0x8a8d88, seed: r(8), glow: 0.015, mat: Mat.glassFrosted, wear: 0.8 });
    w.prop('wok_burner', a + 0.5, 0, -1.3, { seed: r(9) }).prop('steamer', a + 0.95, 0.97, -0.4, { yaw: r(10) }).prop('pot_brass', b - 0.3, 0.97, -0.42);
    for (let i = 0, x = a + 0.3; x < b - 0.1; i++, x += 0.52 + r(230 + i) * 0.1) {
      w.prop(r(11) < 0.5 ? 'stool_metal' : 'stool_plastic', x, 0, 0.5 + r(240 + i) * 0.12, { yaw: r(250 + i) * 6, tint: 0xb05a48 });
      if (r(260 + i) < 0.5) w.prop('bowl_noodle', x, 0.97, -0.05, { yaw: i });
    }
    batten(w, m, h.y1 - 0.02, -0.95, 1.15, { glow: 0.5, color: r(12) < 0.6 ? FLUORESCENT : 0xffe6bd });
    downlight(w, m + 0.3, h.y1 - 0.1, -0.35, TUNGSTEN, 120, 1.2, { shadow: 0.7, range: 6 });
    w.prop('bulb_bare', m + 0.3, h.y1, -0.35, { glow: 1 });
    w.anchor('door', (door === h.x0 ? h.x0 : h.x1) + (door === h.x0 ? 0.4 : -0.4), 0, 0.8);
    w.anchor('counter', (a + b) / 2, 0, 0.95).anchor('seat', a + 0.3, 0.46, 0.55).anchor('steam', a + 0.6, 2.2, 0.1, 0.5, 0xe8f0e4);
  },

  /** Crates of fruit under a tube, shelves to the ceiling. */
  grocer(w, c, h, _f, r) {
    const deep = roomBehind(c, h, 1.7);
    const m = (h.x0 + h.x1) / 2;
    nook(w, { ...h, z0: -0.3, depth: deep, wall: Mat.plaster, wallColor: 0x8d9a84, floor: Mat.grimyTile, floorColor: 0x7a7468 });
    stockedShelves(w, h.x0 + 0.05, h.x1 - 0.05, [0.5, 0.95, 1.4, 1.85], -0.3 - deep, 0.34, (i) => r(100 + i), TINS);
    const goods = ['fruit_pears', 'fruit_limes', 'veg_onions', 'fruit_lychees', 'veg_sweet_potatoes'] as const;
    for (let i = 0, x = h.x0 + 0.3; x < h.x1 - 0.8; i++, x += 0.56) {
      const low = i % 2 ? 0.27 : 0.35;
      w.prop(i % 2 ? 'crate_plastic_yellow' : 'crate_wood', x + 0.02, 0, 0.26, { seed: r(110 + i), yaw: i % 2 ? 0 : 0.02 });
      w.prop('styrofoam_box', x, low, 0.24, { seed: r(120 + i), scale: 0.85 }).prop(goods[Math.floor(r(130 + i) * 5)]!, x, low + 0.24, 0.24);
    }
    batten(w, m, h.y1 - 0.02, -0.6, 1.15, { glow: 0.52 });
    batten(w, m, h.y1 - 0.02, -1.5, 1.15, { glow: 0.5, light: false });
    spill(w, h, FLUORESCENT, 0.2, 0.45);
    w.anchor('counter', m, 0, 1.05).anchor('door', h.x1 - 0.4, 0, 0.9);
  },

  /** Repair shop: bench, tyres, tools, one lamp. */
  workshop(w, c, h, f, r) {
    const deep = roomBehind(c, h, 1.9);
    const m = (h.x0 + h.x1) / 2;
    nook(w, { ...h, z0: -0.3, depth: deep, wall: Mat.peelingPlaster, wallColor: 0x7d8378, floor: Mat.concreteFloor, floorColor: 0x4c4a46, ceiling: 0x55534c });
    w.prop('shelves_steel', m + 0.1, 0, -0.3 - deep + 0.38, { wear: 0.9, seed: r(8), scale: Math.min(1, (h.x1 - h.x0 - 0.1) / 2.4) });
    w.prop('tool_chest', h.x0 + 0.5, 0, -0.75, { yaw: 0.5 }).prop('hand_truck', h.x1 - 0.45, 0, -0.5, { yaw: -0.6 });
    for (let i = 0; i < 4; i++) w.prop('tyre', h.x1 - 0.42, i * 0.16, 0.36, { yaw: i, seed: r(140 + i) });
    w.prop('cardboard_box', h.x0 + 0.36, 0, 0.3, { yaw: 0.3 }).prop('gas_bottle', h.x0 + 0.85, 0, 0.24, { tint: f.paint });
    batten(w, m, h.y1 - 0.02, -1, 1.15, { glow: 0.5, color: 0xf0fff0, mode: r(9) < 0.2 ? 2 : 1 });
    spill(w, h, FLUORESCENT, 0.17, 0.35);
    w.anchor('door', m, 0, 0.9);
  },

  /** Plate glass over a tiled riser, door beside it. */
  window(w, c, h, f, r) {
    const width = h.x1 - h.x0;
    const door = r(1) < 0.5 ? h.x0 : h.x1 - 0.85;
    const [a, b] = width < 1.9 ? [h.x0, h.x1] : door === h.x0 ? [h.x0 + 0.88, h.x1] : [h.x0, h.x1 - 0.88];
    const lit = c.frnd(c.wall.edge, 460) < 0.7;
    const frame = [0x6d706c, 0x3b3a38, 0x4a5a50][Math.floor(r(3) * 3)]!;
    w.stream('core').surface(Mat.mosaic, mixColor(f.paint, 0x7a766a, 0.3), { wear: 0.85 }).box(a, 0, -0.3, b, 0.42, -0.1, 'klrb');
    glazing(w, { x0: a, x1: b, y0: 0.42, y1: h.y1 }, -0.24, { frame, seed: r(4), glow: lit ? 0.12 : 0, mat: Mat.shopWindow, wear: 0.7 });
    if (width >= 1.9) glazing(w, { x0: door, x1: door + 0.85, y0: 0.02, y1: h.y1 }, -0.26, { frame, seed: r(5), glow: lit ? 0.1 : 0, mat: r(6) < 0.4 ? Mat.glassFrosted : Mat.shopWindow, wear: 0.8 });
    if (r(7) < 0.6) w.decal('stickers', a + 0.1, 0.55, a + 0.5, 0.95, -0.235, { seed: r(7) });
    if (lit) spill(w, h, r(4) < 0.5 ? 0xffd9a6 : FLUORESCENT, 0.24, 0.5);
    w.anchor('door', width >= 1.9 ? door + 0.42 : (a + b) / 2, 0, 0.8);
    if (lit) w.anchor('counter', (a + b) / 2, 0, 0.9);
    if (r(8) < 0.5) w.prop(r(9) < 0.4 ? 'chalkboard' : r(9) < 0.7 ? 'crate_plastic_red' : 'potted_plant_broad', (a + b) / 2 + 0.4, 0, 0.5, { yaw: (r(10) - 0.5) * 0.8, seed: r(11) });
  },

  /** Closing time: the shutter halfway down, light on the pavement. */
  half(w, c, h, _f, r) {
    const m = (h.x0 + h.x1) / 2;
    const gap = 0.75 + r(2) * 0.65;
    nook(w, { ...h, z0: -0.3, depth: roomBehind(c, h, 1.2), wall: Mat.whiteTile, wallColor: 0xa9a28e, floor: Mat.grimyTile, floorColor: 0x7a7468 });
    w.prop('stool_plastic', m - 0.3, 0, -0.9, { yaw: 1 }).prop('stool_plastic', m - 0.3, 0.06, -0.9, { yaw: 1.4 }).prop('crate_plastic_red', m + 0.4, 0, -1, { yaw: 0.2 }).prop('trash_bag', h.x1 - 0.35, 0, 0.28, { seed: r(3) });
    roller(w, h, gap, 0x8a877c, r);
    batten(w, m, 1.9, -0.85, 0.9, { glow: 0.5, shadow: 0.9 });
    if (r(4) < 0.7) w.decal('tag', m - 0.8, gap + 0.1, m + 0.7, gap + 0.8, -0.2, { seed: r(5), tint: 0x23262c });
    w.anchor('door', m, 0, 0.8);
  },

  shut(w, _c, h, _f, r) {
    const m = (h.x0 + h.x1) / 2;
    const width = h.x1 - h.x0;
    roller(w, h, 0.02, [0x8a877c, 0x6a7d7a, 0x7a5f50, 0x5f6a72][Math.floor(r(2) * 4)]!, r);
    if (r(3) < 0.75) w.decal('tag', m - width * 0.42, 0.45, m + width * (0.1 + 0.3 * r(4)), 1.55, -0.2, { seed: r(5), tint: [0x1f2226, 0x8a2f2a, 0x2f4f7a, 0xb9b2a0][Math.floor(r(6) * 4)]! });
    if (r(7) < 0.5) w.decal('flyers', h.x0 + 0.15, 0.9, h.x0 + 0.95, 1.7, -0.2, { seed: r(7) });
    if (r(8) < 0.3) w.prop('trash_bag_pile', m, 0, 0.45, { yaw: r(9) * 3 });
    else if (r(8) < 0.5) w.prop('scooter', m, 0, 0.6, { yaw: Math.PI / 2 + (r(9) - 0.5) * 0.3 });
    else if (r(8) < 0.62) w.prop('pallet', m, 0, 0.42, { yaw: 0.1 }).prop('cardboard_flat', m, 0.14, 0.42, { yaw: r(9) });
    w.anchor('door', m, 0, 0.8);
  },

  /** Switch room, condensers, meters. */
  plant(w, c, h, f, r) {
    const m = (h.x0 + h.x1) / 2;
    const split = h.x0 + 0.95;
    doorUnit(w, { ...h, x0: h.x0, x1: split - 0.05 }, mixColor(f.paint, 0x70706a, 0.3), r(1) < 0.5 ? FLUORESCENT : 0xffb46b, 0, 0.3);
    w.stream('core').surface(Mat.galvanised, 0x8d8a80, { wear: 0.9 });
    for (let y = 0.12; y < h.y1 - 0.05; y += 0.105) w.quad([split, y, -0.14], [h.x1, y, -0.14], [h.x1, y + 0.1, -0.24], [split, y + 0.1, -0.24]);
    w.surface(Mat.darkMetal, 0x0c0d0d).rect(split, 0, h.x1, h.y1, -0.3).box(split - 0.05, 0, -0.3, split, h.y1, -0.05, 'ktb');
    if (r(2) < 0.6) w.prop('electric_cabinet', (split + h.x1) / 2, 0, 0.22, { seed: r(3), wear: 0.9 });
    if (c.opposite > 3) {
      airCon(w, m + 0.35, h.y1 + 0.02, 0, r(4));
      if (r(5) < 0.4) hood(w, h.x0 - 0.05, split, h.y1 + 0.3, 0.6, 0.2, Mat.rustCorrugated, 0xffffff);
    }
  },
};

/** Street-level wall nobody can reach from the pavement: over water or behind something. */
export function plinth(w: MeshWriter, c: WallCtx): void {
  const f = family(c);
  w.stream('core').surface(Mat.stainedConcrete, slabColor(c), { wear: 0.9 });
  const [x0, x1] = arrises(w, c, 0, c.h);
  w.surface(f.wall.mat, f.wall.color, worn(f.wall));
  const m = c.w / 2;
  const h: Hole = { x0: m - 0.6, x1: m + 0.6, y0: 1.5, y1: 2.3 };
  holedWall(w, x0, 0, x1, c.h, c.w > 2 ? [h] : [], 0.2);
  if (c.w > 2) glazing(w, h, -0.16, { frame: 0x5b5f5c, seed: c.rnd(1) * 0.8, mat: Mat.glassFrosted, wear: 0.9 });
  w.decal('leak', 0.3, 0.2, c.w - 0.3, c.h, 0, { seed: c.rnd(2) });
  standpipe(w, c.w * 0.2, 0.1, 0, c.h, 0.055, 0x7d7a70);
}
