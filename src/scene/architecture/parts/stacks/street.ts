import { Mat, type MeshWriter, type SignTag } from '../../../../engine';
import type { WallCtx } from '../../context';
import { arrises, band, batten, cableRun, canvasAwning, type Choices, choose, FLUORESCENT, glazing, type Hole, holedWall, hood, mixColor, type Piece, roomBehind, shade, sheltered, showsRoom, signSeed, slope, standpipe, swanNeck, wallSign } from '../common';
import { type Block, blockOf, signColor, worn } from './building';
import { type Front, SHOPS, type Trade } from './shops';

/** What runs over the shops of a building. */
const HEADS = ['slab', 'fascia', 'tin', 'canvas', 'arcade', 'lintel'] as const;
type Head = (typeof HEADS)[number];
/** How far the shops of an arcade stand back. */
const ARCADE = 1.15;

interface Frontage {
  block: Block;
  head: Head;
  /** The wall the shops are in, `x` along and `set` behind the wall of the building. */
  c: WallCtx;
  x: number;
  set: number;
  fronts: Front[];
}

/** In a hamlet everybody is still open. */
const tradesOf = (homely: number): Choices<Trade> => [['window', 3 + 4 * homely], ['shut', 2.6 - 2.4 * homely], ['hatch', 1.8], ['lattice', 1.6], ['parlour', 1.5], ['half', 1.2 - homely], ['plant', 0.7 - 0.6 * homely]];
const ALLEY: Choices<Trade> = [['shut', 3], ['plant', 2.4], ['parlour', 1.2], ['lattice', 1]];
const ROOMS: Choices<Trade> = [['noodles', 5], ['grocer', 2.8], ['workshop', 2.2]];
const WAYS: Partial<Record<Trade, Choices<string>>> = {
  shut: [['roller', 5], ['leaves', 2.4], ['planks', 1.6]],
  hatch: [['flap', 1], ['open', 1.4]],
  parlour: [['mosaic', 2], ['tile', 2], ['stone', 1]],
};

function frontageOf(c: WallCtx): Frontage {
  const block = blockOf(c);
  const narrow = c.opposite < 6;
  const end = (kind: string, m: number) => (kind === 'convex' ? Math.max(0.35, m * ARCADE + 0.05) : 0.25);
  const [l, r] = [end(c.wall.left, c.ml), end(c.wall.right, c.mr)];
  let head = HEADS[c.building.family(HEADS.length)]!;
  if (head === 'arcade' && (narrow || c.w - l - r < 2.4)) head = 'lintel';
  if (narrow && (head === 'tin' || head === 'slab')) head = 'fascia';
  if (head !== 'arcade') return { block, head, c, x: 0, set: 0, fronts: trades(c, 2.36 + 0.2 * block.rnd(70)) };
  const inner = { ...c, w: c.w - l - r };
  return { block, head, c: inner, x: l, set: ARCADE, fronts: trades(inner, 2.3) };
}

/** Who rents what between the piers. Every front has one way in. */
function trades(c: WallCtx, top: number): Front[] {
  const e = c.wall.edge;
  const [a, b] = [c.wall.left === 'straight' ? 0.2 : 0.4, c.w - (c.wall.right === 'straight' ? 0.2 : 0.4)];
  const narrow = c.opposite < 6;
  const left = c.frnd(e, 408) < 0.5;
  const flight: Front = { x0: left ? a : b - 1.05, x1: left ? a + 1.05 : b, y0: 0, y1: Math.min(top, 2.35), trade: 'stairs', way: '' };
  const stairs = b - a > 3 && c.frnd(e, 404) < 0.5 && roomBehind(c, flight, 1.75) > 1.4;
  const span = b - a - (stairs ? 1.35 : 0);
  const n = Math.max(1, Math.round(span / (2.3 + 0.8 * c.building.rnd(71))));
  const pier = 0.24 + 0.14 * c.building.rnd(72);
  const room = span - pier * (n - 1);
  const shares = Array.from({ length: n }, (_, i) => 0.75 + 0.5 * c.frnd(e, 480 + i));
  const total = shares.reduce((s, v) => s + v, 0);
  const open = showsRoom(c) && c.frnd(e, 405) < (narrow ? 0.4 : 0.75) + c.homely ? Math.floor(c.frnd(e, 407) * n) : -1;
  const out: Front[] = [];
  let x = a;
  if (stairs && left) {
    out.push(flight);
    x += 1.35;
  }
  let last: Trade | null = null;
  let way = '';
  for (let i = 0; i < n; i++) {
    const width = (room * shares[i]!) / total;
    const trade: Trade = choose(i === open && width > 1.7 ? ROOMS : narrow ? ALLEY : tradesOf(c.homely), c.frnd(e, 410 + i), last, width < 1.8 ? 'parlour' : null, width < 1.6 ? 'plant' : null);
    way = WAYS[trade] ? choose(WAYS[trade]!, c.frnd(e, 430 + i), way) : '';
    out.push({ x0: x, x1: x + width, y0: 0, y1: trade === 'plant' ? Math.min(top, 2.3) : top, trade, way });
    x += width + pier;
    last = trade;
  }
  if (stairs && !left) out.push(flight);
  return out;
}

/** The shops in outline. */
export const streetLayout = (c: WallCtx): readonly Piece[] =>
  c.door ? frontageOf(c).fronts.map(({ trade, way, ...h }) => ({ what: `${trade} ${way}`, ...h })) : [{ what: 'plinth', x0: 0, x1: c.w, y0: 0, y1: c.h }];

/** Street level: a row of small shops between piers. */
export function street(w: MeshWriter, c: WallCtx): void {
  const s = frontageOf(c);
  const { block: f, head, fronts } = s;
  const e = c.wall.edge;
  w.stream('core').surface(f.wall.mat, shade(f.wall.color, -0.08), { wear: 0.85 });
  const [x0, x1] = arrises(w, c, 0, c.h);
  if (head === 'arcade') arcade(w, c, s, x0, x1);
  else holedWall(w, x0, 0, x1, c.h, fronts, 0.3);
  w.push().translate(s.x, 0, -s.set);
  piers(w, s.c, fronts, f);
  fronts.forEach((h, i) => SHOPS[h.trade](w, s.c, h, f, (k) => c.frnd(e, 420 + i * 40 + k)));
  over(w, s.c, s);
  w.pop();
  if (c.crnd(65) < 0.8 && head !== 'tin') cableRun(w, [[-c.ml * 0.09, c.h - 0.3, 0.09], [c.w * 0.45, c.h - 0.34, 0.09], [c.w + c.mr * 0.09, c.h - 0.3, 0.09]], 3, c.crnd(68));
  if (c.wall.left === 'concave') standpipe(w, 0.2, 0.12, 0, c.h, 0.06, 0x7d7a70);
  if (c.wall.right === 'concave') standpipe(w, c.w - 0.2, 0.12, 0, c.h, 0.06, 0x7d7a70);
}

/** Shops stand back behind columns, under the storey above. */
function arcade(w: MeshWriter, c: WallCtx, { c: inner, x, block: f }: Frontage, x0: number, x1: number): void {
  const [a, b, top] = [x, x + inner.w, 2.92];
  holedWall(w, x0, 0, x1, c.h, [{ x0: a, x1: b, y0: 0, y1: top }], 0.34);
  const back = -ARCADE;
  w.quad([a, 0, -0.34], [a, 0, back], [a, top, back], [a, top, -0.34]).quad([b, 0, back], [b, 0, -0.34], [b, top, -0.34], [b, top, back]);
  w.surface(Mat.plaster, 0x8f8b7e, { wear: 0.9 }).quad([a, top, back], [b, top, back], [b, top, -0.34], [a, top, -0.34]);
  w.surface(f.rnd(73) < 0.5 ? Mat.terrazzo : Mat.grimyTile, 0x7d786c, { wear: 0.9 }).quad([a, 0.02, 0], [b, 0.02, 0], [b, 0.02, back], [a, 0.02, back]);
  const n = Math.round((b - a) / (2.1 + 0.9 * f.rnd(74)));
  const half = 0.16 + 0.05 * f.rnd(75);
  for (let i = 1; i < n; i++) {
    const m = a + ((b - a) * i) / n;
    w.surface(f.wall.mat, f.wall.color, { wear: 0.8 }).box(m - half, 0, -half * 2, m + half, top, 0, 'tb');
    w.surface(Mat.polishedStone, 0x3c3a38, { wear: 0.8 }).box(m - half - 0.012, 0, -half * 2 - 0.012, m + half + 0.012, 0.9, 0.012, 'b');
    w.decal('flyers', m - half + 0.02, 1, m + half - 0.02, 1.7, 0.002, { seed: c.frnd(c.wall.edge, 460 + i) });
  }
  for (let i = 0; i < Math.max(1, n); i++) batten(w, a + ((b - a) * (i + 0.5)) / Math.max(1, n), top, -0.7, 0.9, { glow: 0.48, color: f.rnd(76) < 0.5 ? FLUORESCENT : 0xffe9c4, mode: c.frnd(c.wall.edge, 465 + i) < 0.12 ? 2 : 1, light: i < 2 });
}

/** Canopy, fascia or awnings, and the name boards that go with them. */
function over(w: MeshWriter, c: WallCtx, { block: f, head, fronts }: Frontage): void {
  const e = c.wall.edge;
  const shops = fronts.filter((h) => h.trade !== 'stairs' && h.trade !== 'plant');
  const top = shops[0]?.y1 ?? 2.4;
  const own = (h: Front, k: number) => c.frnd(e, 420 + fronts.indexOf(h) * 40 + k);
  const board = (h: Front, y: number, z: number, height = 0.5) => {
    const open = h.trade !== 'shut';
    if (own(h, 21) > (open ? 0.92 : 0.6)) return;
    const width = h.x1 - h.x0;
    wallSign(w, 'wide', signSeed(c, 30 + e * 7 + fronts.indexOf(h)), (h.x0 + h.x1) / 2 + (own(h, 23) - 0.5) * 0.3, y, height * (0.85 + 0.25 * own(h, 28)), width * (0.75 + 0.25 * own(h, 24)), signColor(c, own(h, 20)), open && own(h, 25) < 0.85 ? 0.42 : 0, z, { tags: TAGS[h.trade], color: undefined });
  };
  const lamp = (y: number, z: number) => {
    const lit = c.frnd(e, 402);
    if (lit < 0.6 + 0.4 * c.homely) batten(w, c.w * (0.25 + 0.5 * c.frnd(e, 403)), y, z, 1.2, { glow: 0.46, mode: lit < 0.08 ? 2 : 1, color: lit < 0.35 ? FLUORESCENT : 0xfff0d6 });
  };
  if (head === 'slab') {
    // One canopy for the whole building.
    const reach = 0.85 + 0.4 * f.rnd(77);
    w.stream('core').surface(Mat.stainedConcrete, f.slab, { wear: 0.9 });
    band(w, c, c.h - 0.2, c.h, reach, 0.02);
    lamp(c.h - 0.2, reach * 0.62);
    w.decal('leak', c.w * 0.2, c.h - 0.2, c.w * 0.7, c.h - 0.02, reach, { seed: f.rnd(78) });
    for (const h of shops) board(h, top + 0.08, 0.05);
  } else if (head === 'fascia') {
    // A board as long as the front, one sign after another on it.
    w.stream('core').surface(f.rnd(79) < 0.5 ? Mat.paintedWood : Mat.panel, mixColor(f.paint, 0x55524c, 0.3), { wear: 0.8 });
    band(w, c, top + 0.04, c.h - 0.12, 0.14, 0.015);
    for (const h of shops) {
      board(h, top + 0.14, 0.16, 0.56);
      if (own(h, 29) < 0.4) swanNeck(w, (h.x0 + h.x1) / 2, c.h - 0.16, 0.14, 0.55);
    }
  } else if (head === 'tin') {
    // Lean-to on angle iron; the names stand on its edge.
    const reach = 1 + 0.35 * f.rnd(77);
    w.stream('core').surface(f.rnd(79) < 0.6 ? Mat.rustCorrugated : Mat.corrugated, f.rnd(79) < 0.6 ? 0xffffff : mixColor(f.paint, 0x8a867c, 0.4), { wear: 0.9 });
    slope(w, c, top + 0.12, reach, top + 0.5, 0, 0.03);
    w.stream('detail').surface(Mat.rust, 0xffffff, { wear: 0.7 });
    for (const x of [0.12, ...fronts.map((h) => h.x1 + 0.1)]) if (x < c.w) w.tube([[x, top - 0.45, 0.02], [x, top + 0.1, reach - 0.08]], 0.017, 4);
    lamp(top + 0.12, reach * 0.55);
    for (const h of shops) if (h.trade !== 'shut') board(h, top + 0.2, reach - 0.06, 0.46);
  } else if (head === 'canvas') {
    // Everyone brought an awning of their own.
    const tones = [0x2f7462, 0xa0442f, 0x6f6a4c, 0x2f5a8a, 0xb08434, 0x7a4560];
    let last = -1;
    for (const h of shops) {
      const k = own(h, 26);
      let tone = Math.floor(own(h, 27) * tones.length);
      if (tone === last) tone = (tone + 2) % tones.length;
      last = tone;
      const color = mixColor(tones[tone]!, 0x7a766c, 0.12);
      const drop = 0.07 + 0.11 * own(h, 32);
      if (h.trade !== 'hatch' && k < 0.55) canvasAwning(w, h.x0 - 0.1, h.x1 + 0.1, Math.max(top + 0.06 + 0.1 * own(h, 30), 2.57 + drop), 0.65 + 0.5 * own(h, 31), drop, color, 0.9);
      else if (h.trade !== 'hatch' && k < 0.75) hood(w, h.x0 - 0.05, h.x1 + 0.05, top + 0.2, 0.7, 0.24, Mat.corrugated, color);
      if (h.trade !== 'hatch' && k < 0.75) sheltered(w, h.x0, h.x1);
      board(h, top + 0.3, 0.05, 0.46);
    }
  } else if (head === 'lintel') {
    w.stream('core').surface(Mat.castConcrete, f.slab, { wear: 0.85 });
    band(w, c, top, top + 0.3, 0.1, 0.02);
    for (const h of shops) board(h, top + 0.36, 0.05, 0.46);
  } else for (const h of shops) board(h, top + 0.06, 0.05, 0.42);
}

/** Piers between the shops, papered over with stickers and bills. */
function piers(w: MeshWriter, c: WallCtx, fronts: readonly Front[], f: Block): void {
  const e = c.wall.edge;
  const kind = f.rnd(80);
  const [mat, color] =
    kind < 0.25 ? ([Mat.whiteTile, 0xa9a596] as const)
    : kind < 0.45 ? ([Mat.grimyTile, mixColor(c.swatch.wall, 0x7a7a70, 0.5)] as const)
    : kind < 0.65 ? ([Mat.mosaic, mixColor(f.paint, 0x8a867c, 0.35)] as const)
    : kind < 0.8 ? ([Mat.polishedStone, 0x5a5552] as const)
    : ([Mat.chippedPaint, mixColor(f.paint, 0x8a867c, 0.5)] as const);
  const [height, plinth] = [1.2 + 1.1 * f.rnd(81), 0.12 + 0.3 * f.rnd(82)];
  const edges = [0, ...fronts.flatMap((h) => [h.x0, h.x1]), c.w];
  const z = 0.03;
  for (let i = 0; i < edges.length; i += 2) {
    const [a, b] = [edges[i]! + (i === 0 && c.wall.left === 'convex' ? 0.03 : 0), edges[i + 1]! - (i === edges.length - 2 && c.wall.right === 'convex' ? 0.03 : 0)];
    if (b - a < 0.12) continue;
    w.stream('core').surface(mat, color, { wear: 0.85 }).box(a, 0, 0, b, height, z, 'kb');
    w.surface(Mat.polishedStone, 0x3c3a38, { wear: 0.8 }).box(a, 0, 0, b, plinth, z + 0.015, 'kb');
    const r = c.frnd(e, 450 + i);
    if (b - a < 0.18 || height < 1.75) continue;
    const m = (a + b) / 2;
    const half = Math.min(0.24, (b - a) / 2 - 0.015);
    if (r < 0.55) w.decal('stickers', m - half, 1.1 + r * 0.4, m + half, 1.1 + r * 0.4 + half * 2, z, { seed: r });
    if (r > 0.35) w.decal('flyers', m - half, 0.95 + r * 0.3, m + half, Math.min(height, 1.75 + r * 0.3), z, { seed: r });
    if (r > 0.7) w.decal('tag', m - half, 0.5, m + half, 0.95, z, { seed: r, tint: 0x20242a });
  }
}

const TAGS: Record<Trade, readonly SignTag[]> = {
  stairs: ['way'],
  noodles: ['food'],
  grocer: ['shop', 'food'],
  workshop: ['repair'],
  window: ['shop', 'health', 'repair', 'play'],
  half: ['food', 'shop'],
  shut: ['shop', 'repair', 'health', 'food', 'stay'],
  plant: ['notice'],
  lattice: ['shop', 'health', 'repair'],
  hatch: ['food'],
  parlour: ['play', 'health', 'stay'],
};

/** Street-level wall nobody can reach from the pavement: over water or behind something. */
export function plinth(w: MeshWriter, c: WallCtx): void {
  const f = blockOf(c);
  w.stream('core').surface(Mat.stainedConcrete, f.slab, { wear: 0.9 });
  const [x0, x1] = arrises(w, c, 0, c.h);
  w.surface(f.wall.mat, f.wall.color, worn(f.wall));
  const m = c.w / 2;
  const h: Hole = { x0: m - 0.6, x1: m + 0.6, y0: 1.5, y1: 2.3 };
  holedWall(w, x0, 0, x1, c.h, c.w > 2 ? [h] : [], 0.2);
  if (c.w > 2) glazing(w, h, -0.16, { frame: 0x5b5f5c, seed: c.rnd(1) * 0.8, mat: Mat.glassFrosted, wear: 0.9 });
  w.decal('leak', 0.3, 0.2, c.w - 0.3, c.h, 0, { seed: c.rnd(2) });
  standpipe(w, c.w * 0.2, 0.1, 0, c.h, 0.055, 0x7d7a70);
}
