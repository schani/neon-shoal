import { Mat, type MeshWriter, type SignTag } from '../../../../engine';
import type { WallCtx } from '../../context';
import {
  at,
  barsUp,
  batten,
  cableRun,
  type Choices,
  choose,
  doorLight,
  face,
  flagBanner,
  FLUORESCENT,
  flue,
  glazing,
  type Hole,
  lantern,
  mixColor,
  nook,
  type Piece,
  posterCase,
  roller,
  roomBehind,
  shade,
  sheltered,
  showsRoom,
  signBody,
  newSign,
  signSeed,
  standpipe,
  steps,
  stockedShelves,
  TUNGSTEN,
  wallSign,
  wire,
} from '../common';
import { type Cover, noren, pent } from './eaves';
import { lanternRow } from './hung';
import { casing, houses, type Lot, lotOf, type Parcel, REVEAL, shell, timbers } from './house';

type Trade = 'counter' | 'sliding' | 'bar' | 'shut' | 'back' | 'stairs' | 'kiosk' | 'glass';
const TRADES: Choices<Trade> = [['sliding', 3], ['bar', 2.8], ['shut', 1.7], ['back', 1.2], ['stairs', 1.6], ['kiosk', 1.2], ['glass', 1.4]];
const PASSAGE: Choices<Trade> = [['back', 3], ['bar', 1.6], ['shut', 1.4]];
const HEAD = 2.06;
const PAPER = 0xffc27a;
const RED = 0xd2452a;
/** Cloth dyed long ago. */
const DYES = [0x2f3d55, 0x6b2f28, 0xa39a86, 0x4a4238, 0x3f5148, 0x7a5a34] as const;

interface Front {
  h: Parcel;
  trade: Trade;
  holes: Hole[];
}

function frontsOf(c: WallCtx, lot: Lot): Front[] {
  const e = c.wall.edge;
  const list = houses(c, lot);
  const narrow = c.opposite < 3.5;
  const open = showsRoom(c) ? Math.floor(c.frnd(e, 40) * list.length) : -1;
  let last: Trade | null = null;
  return list.map((h, i): Front => {
    const width = h.x1 - h.x0 - 0.28;
    const stairs = width > 1.1 && roomBehind(c, h.x0 < 0.5 ? { x0: h.x0 + 0.14, x1: h.x0 + 1, y0: 0, y1: 1 } : { x0: h.x1 - 1, x1: h.x1 - 0.14, y0: 0, y1: 1 }, 1.3) > 1.2;
    const trade: Trade = width < 0.9 ? 'back' : i === open && width > 1.7 ? 'counter' : choose(narrow ? PASSAGE : TRADES, h.r(20), last, stairs ? null : 'stairs', width < 1.5 ? 'glass' : null);
    last = trade;
    return plan(h, trade);
  });
}

/** The lane in outline. */
export function laneLayout(c: WallCtx): readonly Piece[] {
  if (!c.door) return [{ what: 'footing', x0: 0, x1: c.w, y0: 0, y1: c.h }];
  return frontsOf(c, lotOf(c)).flatMap(({ h, trade, holes }) => [{ what: `${trade} ${h.skin.mat}`, x0: h.x0, x1: h.x1, y0: 0, y1: c.h }, ...holes.map((o) => ({ what: 'opening', ...o }))]);
}

/** Street level: a bar, a counter, a pair of sliding doors, a shutter, each under a roof of its own. */
export function street(w: MeshWriter, c: WallCtx): void {
  const e = c.wall.edge;
  const lot = lotOf(c);
  const { timber } = lot;
  const narrow = c.opposite < 3.5;
  const fronts = frontsOf(c, lot);
  for (const f of fronts) shell(w, c, f.h, f.holes);
  timbers(w, c, fronts.map((f) => f.h), lot);
  // Doorsteps, under the walls that stand back.
  w.surface(Mat.stonePaving, 0x8a857a, { wear: 0.9 }).box(0, -0.1, -0.3, c.w, 0.012, 0.025, 'kblr');
  let last: Cover | null = null;
  for (const f of fronts) {
    FRONTS[f.trade](w, c, f, timber, lot.paint);
    last = canopy(w, c, f, lot, narrow, last);
  }
  const y = 2.86;
  if (c.crnd(41) < 0.85) cableRun(w, [[-c.ml * 0.07, y, 0.07], [c.w * (0.3 + 0.4 * c.frnd(e, 42)), y - 0.06, 0.07], [c.w + c.mr * 0.07, y, 0.07]], 4, c.crnd(43));
  if (c.wall.right !== 'convex') standpipe(w, c.w - 0.08, 0.08, 0, c.h, 0.035, 0x7d7a70);
}

/** The openings a trade needs in this house. */
function plan(h: Parcel, trade: Trade): Front {
  const [a, b] = [h.x0 + 0.14, h.x1 - 0.14];
  const width = b - a;
  const flip = h.r(21) < 0.5;
  const top = HEAD - 0.06 + 0.2 * h.r(22);
  const left = (n: number, y1 = top): Hole => ({ x0: flip ? b - n : a, x1: flip ? b : a + n, y0: 0, y1 });
  if (width < 0.9) return { h, trade, holes: [] };
  if (trade === 'counter') return { h, trade, holes: [{ x0: a, x1: b, y0: 0, y1: top + 0.16 }] };
  if (trade === 'sliding') return { h, trade, holes: [left(Math.min(width, 1.6 + 1 * h.r(23)))] };
  if (trade === 'shut') return { h, trade, holes: [left(Math.min(width, 1.7 + 0.9 * h.r(23)))] };
  if (trade === 'stairs') return { h, trade, holes: [h.x0 < 0.5 ? { x0: a, x1: a + 0.86, y0: 0, y1: top } : { x0: b - 0.86, x1: b, y0: 0, y1: top }] };
  if (trade === 'kiosk') return { h, trade, holes: [{ x0: a + 0.1, x1: b - 0.1, y0: 0.86, y1: top - 0.04 }] };
  const door = left(0.72 + 0.12 * h.r(24));
  const from = flip ? a + 0.1 : door.x1 + 0.35;
  const to = flip ? door.x0 - 0.35 : b - 0.1;
  if (trade === 'glass') return { h, trade, holes: to - from > 0.6 ? [door, { x0: from - 0.2, x1: to + 0.05, y0: 0.4 + 0.3 * h.r(25), y1: top }] : [door] };
  const size = trade === 'bar' ? 0.34 + 0.2 * h.r(26) : 0.62;
  const m = (from + to) / 2;
  const small: Hole[] = to - from > size + 0.1 ? [{ x0: m - size / 2, x1: m + size / 2, y0: trade === 'bar' ? 1.32 : 1.55, y1: trade === 'bar' ? 1.86 : 1.95 }] : [];
  return { h, trade, holes: [door, ...small] };
}

/** What the name over the door is about. */
const TAGS: Record<Trade, readonly SignTag[]> = { counter: ['food'], sliding: ['food', 'drink'], bar: ['drink', 'play'], shut: ['shop', 'repair', 'food'], back: ['notice'], stairs: ['drink', 'way'], kiosk: ['shop'], glass: ['drink', 'shop', 'play'] };

type Draw = (w: MeshWriter, c: WallCtx, f: Front, timber: number, paint: number) => void;

const FRONTS: Record<Trade, Draw> = {
  /** Seven stools, one cook: open to the lane, bottles to the ceiling, smoke out through the wall. */
  counter(w, c, { h, holes }, timber) {
    const r = h.r;
    const o = holes[0]!;
    const deep = roomBehind(c, o, 1.9);
    const m = (o.x0 + o.x1) / 2;
    const z0 = h.z - REVEAL;
    nook(w, { ...o, y1: 2.42, z0, depth: deep, wall: r(30) < 0.5 ? Mat.planks : Mat.plaster, wallColor: r(30) < 0.5 ? 0xb8a084 : 0x9a8056, floor: Mat.concreteFloor, floorColor: 0x4a443c, ceiling: 0x5c4e3c });
    casing(w, o, h.z, timber, 0.07, 0.035);
    const back = z0 - deep;
    stockedShelves(w, o.x0 + 0.08, o.x1 - 0.08, [1.12, 1.52, 1.92], back, 0.17, (i) => r(100 + i), BOTTLES, 0x5a4430, true);
    // Counter across the front, a way in beside it.
    const door = r(31) < 0.5;
    const [a, b] = door ? [o.x0 + 0.62, o.x1] : [o.x0, o.x1 - 0.62];
    w.stream('core').surface(Mat.planks, shade(timber, 0.12), { wear: 0.8 }).box(a, 0, z0 - 0.42, b, 0.95, z0 - 0.02, 'kb');
    w.surface(Mat.timber, 0xb89468, { wear: 0.5 }).box(a - 0.02, 0.95, z0 - 0.5, b, 1.0, h.z + 0.16, 'k');
    w.surface(Mat.steel, 0xffffff, { wear: 0.7 }).box(a, 1.0, z0 - 0.62, b, 1.14, z0 - 0.44, 'k');
    // Hood over the grill, paper strips with the menu along the beam.
    const g = door ? b - 0.5 : a + 0.5;
    w.surface(Mat.galvanised, 0xb0a690, { wear: 0.9 });
    w.quad([g - 0.42, 1.72, z0 - 0.55], [g + 0.42, 1.72, z0 - 0.55], [g + 0.2, 2.1, z0 - 0.75], [g - 0.2, 2.1, z0 - 0.75]);
    w.box(g - 0.42, 1.66, back + 0.2, g + 0.42, 1.72, z0 - 0.55, 'k').box(g - 0.2, 2.1, back + 0.3, g + 0.2, 2.42, z0 - 0.75, 'ktb');
    w.prop('wok_burner', g, 0.2, z0 - 1, { seed: r(32), wear: 0.8 });
    for (let i = 0, x = o.x0 + 0.1; x < o.x1 - 0.2; i++, x += 0.17) if (r(150 + i) < 0.75) w.decal('poster', x, 1.98, x + 0.12, 2.24, z0 + 0.02 - 0.03, { seed: r(160 + i), tint: r(170 + i) < 0.2 ? 0xc8643c : 0xd8ccaa });
    for (let i = 0, x = a + 0.28; x < b - 0.15; i++, x += 0.5 + r(180 + i) * 0.08) {
      w.prop(r(33) < 0.5 ? 'stool_wood' : 'stool_metal', x, 0, h.z + 0.42 + r(190 + i) * 0.14, { yaw: r(200 + i) * 6, wear: 0.8 });
      const t = r(210 + i);
      if (t < 0.7) w.prop(t < 0.2 ? 'bowl_noodle' : t < 0.4 ? 'bottle_dark' : t < 0.55 ? 'plate' : 'teacup', x + 0.05, 1, h.z, { yaw: t * 9 });
    }
    w.prop('pot_enamel', a + 0.3, 1.14, z0 - 0.53).prop('steamer', a + 0.75, 1, z0 - 0.3, { scale: 0.8, yaw: 1 });
    const bulbs = o.x1 - o.x0 > 2.2 ? 2 : 1;
    for (let i = 0; i < bulbs; i++) {
      const x = o.x0 + ((o.x1 - o.x0) * (i + 0.5)) / bulbs + (r(34 + i) - 0.5) * 0.2;
      w.prop('bulb_bare', x, 2.42, z0 - 0.35, { glow: 1.1 });
      w.light('point', x, 1.95, z0 - 0.35, { color: TUNGSTEN, power: 190, w: 0.1, shadow: 0.6, range: 7 });
    }
    if (r(36) < 0.45) batten(w, m, 2.4, back + 0.45, 0.6, { glow: 0.42 });
    if (r(37) < 0.55) noren(w, o.x0 + 0.05, o.x1 - 0.05, HEAD + 0.12, 0.34, h.z + 0.05, DYES[Math.floor(r(38) * DYES.length)]!, r(39));
    w.anchor('door', door ? o.x0 + 0.3 : o.x1 - 0.3, 0, 0.8).anchor('counter', (a + b) / 2, 0, 0.85).anchor('seat', a + 0.28, 0.46, 0.45).anchor('steam', a + 0.75, 1.3, z0 - 0.3, 0.32, 0xffe2c4);
  },

  /** Lattice doors with frosted glass, a curtain when the pots are on. */
  sliding(w, c, { h, holes }, timber) {
    const r = h.r;
    const o = holes[0]!;
    const lit = h.s(30) < 0.72;
    const glow = lit ? 0.12 + r(31) * 0.05 : 0;
    casing(w, o, h.z, timber, 0.07, 0.03);
    const n = Math.max(2, Math.round((o.x1 - o.x0) / 0.82));
    const s = (o.x1 - o.x0) / n;
    const base = 0.42;
    const wood = shade(timber, 0.1);
    for (let i = 0; i < n; i++) {
      const [x0, x1] = [o.x0 + s * i, o.x0 + s * (i + 1)];
      const z = h.z - REVEAL + (i % 2 ? 0.035 : 0);
      glazing(w, { x0, x1, y0: base, y1: o.y1 }, z, { frame: wood, seed: r(32), glow, mat: Mat.glassFrosted, wear: 0.7 });
      w.surface(Mat.wood, wood, { wear: 0.75 }).rect(x0, 0, x1, base, z + 0.012);
      for (const x of [x0, x1 - 0.05]) w.box(x, 0, z, x + 0.05, o.y1, z + 0.028, 'ktb');
      for (const y of [0.02, base, o.y1 - 0.07]) w.box(x0 + 0.05, y, z, x1 - 0.05, y + 0.055, z + 0.026, 'klr');
      w.stream('detail');
      if (r(40) < 0.6) barsUp(w, x0 + 0.13, x1 - 0.13, base + 0.05, o.y1 - 0.07, z + 0.012, 0.085, 0.014);
      else for (const y of [0.85, 1.28, 1.7]) w.box(x0 + 0.05, y, z, x1 - 0.05, y + 0.02, z + 0.02, 'klr');
      w.box(i % 2 ? x0 + 0.07 : x1 - 0.1, 0.92, z + 0.02, i % 2 ? x0 + 0.1 : x1 - 0.07, 1.08, z + 0.034, 'k');
    }
    if (lit && r(41) < 0.8) noren(w, o.x0 + 0.1, o.x1 - 0.1, o.y1 + 0.04, 0.42 + 0.35 * r(42), h.z + 0.07, DYES[Math.floor(r(43) * DYES.length)]!, r(44));
    if (lit) face(w, o.x0, base, o.x1, o.y1, h.z + 0.02, PAPER, glow * 1.7, 0.7, { shadow: 0.6, range: 8 });
    const m = (o.x0 + o.x1) / 2;
    w.anchor('door', m, 0, 0.75);
    if (lit) w.anchor('counter', m + 0.4, 0, 0.9);
    menu(w, h, o, r);
    clutter(w, c, h, o);
  },

  /** A door, a bell, a window the size of a face. */
  bar(w, c, { h, holes }, timber, tone) {
    const r = h.r;
    const [o, eye] = holes as [Hole, Hole | undefined];
    const paint = mixColor(tone, 0x3a332c, r(30) * 0.5);
    const z = h.z - REVEAL;
    casing(w, o, h.z, timber);
    w.stream('core').surface(r(31) < 0.6 ? Mat.paintedWood : Mat.chippedPaint, paint, { wear: 0.6 }).rect(o.x0, 0, o.x1, o.y1, z);
    const m = (o.x0 + o.x1) / 2;
    const pane = { x0: m - 0.14, x1: m + 0.14, y0: 1.3, y1: 1.72 };
    casing(w, pane, z, shade(paint, -0.2), 0.03, 0.015);
    glazing(w, pane, z + 0.006, { frame: paint, seed: h.s(31), glow: h.s(32) < 0.75 ? 0.13 : 0, mat: Mat.glassFrosted });
    w.stream('detail').surface(Mat.steel, 0xd8b070, { wear: 0.6 }).box(o.x1 - 0.12, 0.92, z, o.x1 - 0.09, 1.16, z + 0.05, 'k');
    if (eye) {
      casing(w, eye, h.z, timber, 0.04);
      glazing(w, eye, z, { frame: timber, seed: h.s(33), glow: h.s(32) < 0.6 ? 0.1 : 0, mat: Mat.glassFrosted });
      if (r(33) < 0.6) barsUp(w.stream('detail').surface(Mat.darkMetal, 0x2a2826), eye.x0, eye.x1, eye.y0, eye.y1, h.z - 0.02, 0.1, 0.012);
    }
    // Lamp over the door, name beside it.
    if (h.s(34) < 0.8) {
      doorLight(w, c, m, HEAD + 0.3, Math.max(0, h.z), r(34), 70);
    }
    w.anchor('door', m, 0, 0.7);
    menu(w, h, o, r);
    clutter(w, c, h, o);
  },

  /** Nobody home, or not until nine. */
  shut(w, c, { h, holes }, _timber) {
    const r = h.r;
    const o = holes[0]!;
    if (r(30) < 0.6) {
      w.push().translate(0, 0, h.z);
      roller(w, o, 0.02, [0x8a877c, 0x6d7a74, 0x7a5f50][Math.floor(r(31) * 3)]!, r(32));
      w.pop();
      if (r(33) < 0.6) w.decal('tag', o.x0 + 0.2, 0.5, o.x0 + 1.5, 1.4, h.z - 0.2 + 0.1, { seed: r(34), tint: 0x23262c });
    } else {
      // Storm boards slid across.
      w.stream('core');
      for (let i = 0, n = Math.max(2, Math.round((o.x1 - o.x0) / 0.88)); i < n; i++) {
        const s = (o.x1 - o.x0) / n;
        w.surface(Mat.wood, shade(0xa89880, -r(35 + i) * 0.35), { wear: 0.9 }).box(o.x0 + s * i, 0.02, h.z - 0.12, o.x0 + s * (i + 1) + 0.02, o.y1, h.z - 0.09 + (i % 2) * 0.03, 'kb');
      }
    }
    w.anchor('door', (o.x0 + o.x1) / 2, 0, 0.8);
    clutter(w, c, h, null);
  },

  /** Stairs as steep as a ladder to the bars above, a lit name for each of them. */
  stairs(w, c, { h, holes }, timber) {
    const r = h.r;
    const o = holes[0]!;
    const z0 = h.z - REVEAL;
    const deep = roomBehind(c, o, 1.7);
    const m = (o.x0 + o.x1) / 2;
    casing(w, o, h.z, timber, 0.06);
    nook(w, { ...o, y1: 2.6, z0, depth: deep, wall: r(30) < 0.5 ? Mat.planks : Mat.plaster, wallColor: r(30) < 0.5 ? 0x9a7f64 : 0x8a4a40, floor: Mat.concreteFloor, floorColor: 0x4a443c, ceiling: 0x5c4e3c });
    w.stream('core').surface(Mat.timber, 0x8a6f52, { wear: 0.8 });
    steps(w, o.x0, o.x1, 0, z0 - 0.12, 8, 0.2, (deep - 0.15) / 8);
    const color = r(31) < 0.6 ? TUNGSTEN : 0xff7a5a;
    w.prop('bulb_bare', m, 2.6, z0 - 0.5, { glow: 1 }).light('point', m, 2.1, z0 - 0.5, { color, power: 60, w: 0.1, shadow: 0.5, range: 5 });
    // The names beside the door, one box over another.
    const right = h.x1 - o.x1 > o.x0 - h.x0;
    const room = right ? h.x1 - o.x1 : o.x0 - h.x0;
    if (room > 0.62) for (let i = 0, n = 2 + Math.floor(r(32) * 3); i < n; i++) wallSign(w, 'wide', signSeed(c, 60 + c.wall.edge * 7 + i), right ? o.x1 + 0.1 + (room - 0.15) / 2 : o.x0 - 0.1 - (room - 0.15) / 2, 1.95 - i * 0.34, 0.28, Math.min(0.95, room - 0.2), r(40 + i) < 0.5 ? 0xffd9a8 : r(40 + i) < 0.75 ? c.swatch.neon : c.swatch.neon2, r(44 + i) < 0.75 ? 0.36 : 0, h.z + 0.04, { tags: ['drink', 'play', 'food'], color: undefined });
    w.anchor('door', m, 0, 0.7);
  },

  /** Cigarettes and batteries, sold over a sill. */
  kiosk(w, c, { h, holes }, timber, tone) {
    const r = h.r;
    const o = holes[0]!;
    const z0 = h.z - REVEAL;
    const deep = roomBehind(c, o, 0.8);
    const m = (o.x0 + o.x1) / 2;
    w.stream('core').surface(Mat.mosaic, mixColor(tone, 0x8f8a7c, 0.4), { wear: 0.8 }).box(o.x0 - 0.08, 0, h.z, o.x1 + 0.08, o.y0 - 0.05, h.z + 0.04, 'kb');
    nook(w, { ...o, z0, depth: deep, wall: Mat.plaster, wallColor: 0x9a917c, floor: Mat.steel, floorColor: 0x8a8c88 });
    casing(w, o, h.z, timber, 0.06);
    stockedShelves(w, o.x0 + 0.05, o.x1 - 0.05, [1.2, 1.5, 1.8], z0 - deep, 0.18, (i) => r(100 + i), GOODS);
    w.stream('core').surface(Mat.timber, 0xa08460, { wear: 0.6 }).box(o.x0 - 0.05, o.y0 - 0.05, z0, o.x1 + 0.05, o.y0, h.z + 0.2, 'k');
    const p = r(31) < 0.5 ? o.x0 : m;
    glazing(w, { x0: p, x1: p + (o.x1 - o.x0) / 2, y0: o.y0, y1: o.y1 }, z0 + 0.02, { frame: timber, seed: r(32), glow: 0.02, wear: 0.6, mat: Mat.shopWindow });
    batten(w, m, o.y1 - 0.01, z0 - 0.3, Math.min(0.9, o.x1 - o.x0 - 0.2), { glow: 0.46, color: r(33) < 0.5 ? FLUORESCENT : 0xffe0b0 });
    if (c.opposite > 3) w.prop('payphone', r(31) < 0.5 ? h.x1 - 0.22 : h.x0 + 0.22, 1.15, Math.max(0, h.z), { seed: r(34) });
    w.anchor('counter', m, 0, 0.8).anchor('door', m, 0, 0.85);
  },

  /** Taken over last year: one sheet of glass, a painted door. */
  glass(w, c, { h, holes }, timber, tone) {
    const r = h.r;
    const [o, win] = holes as [Hole, Hole | undefined];
    const z = h.z - REVEAL;
    const lit = h.s(30) < 0.8;
    casing(w, o, h.z, timber, 0.05);
    w.stream('core').surface(Mat.paintedWood, mixColor(tone, [0x2f4a52, 0x7a5a2c, 0x5a2f34][Math.floor(r(30) * 3)]!, 0.6), { wear: 0.4 }).rect(o.x0, 0, o.x1, o.y1, z);
    glazing(w, { x0: o.x0 + 0.12, x1: o.x1 - 0.12, y0: 0.9, y1: o.y1 - 0.14 }, z + 0.01, { frame: 0x2c2a28, seed: r(31), glow: lit ? 0.09 : 0, mat: Mat.shopWindow });
    if (win) {
      casing(w, win, h.z, 0x35312c, 0.05);
      glazing(w, win, z, { frame: 0x2c2a28, seed: r(32), glow: lit ? 0.12 : 0, mat: Mat.shopWindow, wear: 0.4 });
      if (lit) face(w, win.x0, win.y0, win.x1, win.y1, h.z + 0.02, r(33) < 0.7 ? 0xffc890 : 0xff8a70, 0.2, 0.55, { shadow: 0.6, range: 7 });
      w.prop('planter_box', (win.x0 + win.x1) / 2, 0, Math.max(0, h.z) + 0.24, { wear: 0.6 }).prop('fern', (win.x0 + win.x1) / 2, 0.3, Math.max(0, h.z) + 0.24, { yaw: r(34) * 6, scale: 0.8 });
    }
    w.anchor('door', (o.x0 + o.x1) / 2, 0, 0.75);
    if (lit && win) w.anchor('counter', (win.x0 + win.x1) / 2, 0, 0.9);
  },

  /** Kitchen side: meters, gas, a fan that has seen everything. */
  back(w, c, { h, holes }, timber) {
    const r = h.r;
    const [o, win] = holes as [Hole | undefined, Hole | undefined];
    const z = Math.max(0, h.z);
    if (o) {
      casing(w, o, h.z, timber);
      w.stream('core').surface(Mat.plywood, 0x9a8c74, { wear: 0.9 }).rect(o.x0, 0, o.x1, o.y1, h.z - REVEAL);
      w.stream('detail').surface(Mat.steel, 0xffffff, { wear: 0.8 }).box(o.x0 + 0.07, 0.95, h.z - REVEAL, o.x0 + 0.1, 1.1, h.z - 0.05, 'k');
      w.anchor('door', (o.x0 + o.x1) / 2, 0, 0.7);
    }
    if (win) glazing(w, win, h.z - REVEAL, { frame: 0x7d827f, seed: h.s(30), mat: Mat.glassFrosted, wear: 0.9 });
    const m = win ? (win.x0 + win.x1) / 2 : (h.x0 + h.x1) / 2;
    if (h.x1 - h.x0 > 1.4) w.prop('meter_electric', m + 0.1, 1.2, z).prop('meter_electric', m - 0.16, 1.2, z, { seed: r(31) }).prop('switch_box', m + 0.42, 1.1, z);
    if (win && r(32) < 0.7) w.prop('vent_fan_box', win.x0 - 0.02, 2.3, z, { wear: 1 }).decal('grime', win.x0 - 0.35, 2.4, win.x0 + 0.3, 3.2, h.z, { seed: r(33) }).anchor('steam', win.x0, 2.3, z + 0.14, 0.3, 0xe8e2d8);
    clutter(w, c, h, o ?? null);
  },
};

const GOODS = [0xb0443a, 0xd0c8b0, 0x3f5a7a, 0x8a7a3c, 0x4a6a50, 0xe0d8c8] as const;
const BOTTLES = [0x3a2a1c, 0x24402e, 0x8a8f86, 0x5a3a1e, 0x2c3a44, 0xb0a680, 0x6a2a22] as const;

/** What is on tonight: a lit case, a flag at the kerb, or bills pasted over bills. */
function menu(w: MeshWriter, h: Parcel, o: Hole, r: (k: number) => number): void {
  const right = h.x1 - o.x1 > o.x0 - h.x0;
  const [a, b] = right ? [o.x1 + 0.1, h.x1 - 0.1] : [h.x0 + 0.1, o.x0 - 0.1];
  if (b - a < 0.45) return;
  const m = right ? a + 0.26 : b - 0.26;
  if (r(60) < 0.42) posterCase(w, r(61), m, 1.02, 0.56, h.z, { tags: ['food', 'drink'] });
  else if (r(60) < 0.7) w.decal('flyers', m - 0.25, 0.9, m + 0.25, 1.7, h.z, { seed: r(61) });
}

/** Crates, gas, bicycles, plants in fish boxes: everything that does not fit indoors, clear of the door. */
function clutter(w: MeshWriter, c: WallCtx, h: Parcel, door: Hole | null): void {
  if (c.opposite < 2.5) return;
  const right = !door || h.x1 - door.x1 > door.x0 - h.x0;
  const [a, b] = door ? (right ? [door.x1 + 0.08, h.x1 - 0.05] : [h.x0 + 0.05, door.x0 - 0.08]) : [h.x0 + 0.1, h.x1 - 0.1];
  const width = b - a;
  if (width < 0.45) return;
  const s = h.s;
  const z = Math.max(0, h.z);
  const k = s(60);
  if (k < 0.3) {
    // Beer crates by the wall, stacked by someone in a hurry.
    for (let i = 0, n = Math.min(3, Math.floor(width / 0.42)); i < n; i++)
      for (let j = 0, up = 1 + Math.floor(s(61 + i) * 3.6); j < up; j++) w.prop(s(65) < 0.6 ? 'crate_plastic_yellow' : 'crate_plastic_red', a + 0.27 + i * 0.52, j * 0.25, z + 0.26, { yaw: (s(66 + i * 4 + j) - 0.5) * 0.18, seed: s(66 + j), wear: 0.7 });
  } else if (k < 0.52) {
    for (let i = 0, n = Math.min(2, Math.floor(width / 0.38)); i < n; i++) w.prop('gas_bottle', a + 0.22 + i * 0.37, 0, z + 0.2, { yaw: s(70 + i) * 6, wear: 0.8, tint: i ? 0xc8c4b8 : 0xffffff });
    w.stream('detail').surface(Mat.rubber, 0x9a5a34).tube([[a + 0.22, 0.56, z + 0.2], [a + 0.3, 0.8, z + 0.12], [a + 0.28, 1.1, z + 0.02]], 0.01, 4);
  } else if (k < 0.7 && width > 1.5) w.prop('bicycle', (a + b) / 2, 0, z + 0.36, { yaw: Math.PI / 2 + (s(72) - 0.5) * 0.2, seed: s(73), wear: 0.8 });
  else if (k < 0.88) {
    for (let i = 0, x = a + 0.3; x < b - 0.2 && i < 3; i++, x += 0.5) {
      const t = s(74 + i);
      w.prop('styrofoam_box', x, 0, z + 0.24, { scale: 0.75, wear: 0.8 }).prop(t < 0.4 ? 'potted_plant_small' : t < 0.7 ? 'fern' : 'pachira_small', x, 0.2, z + 0.24, { yaw: t * 6, scale: t < 0.4 ? 1.6 : 0.8 });
    }
  } else w.prop('trash_bag', a + 0.3, 0, z + 0.3, { seed: s(77), yaw: s(78) * 6 }).prop('bucket', Math.min(b - 0.1, a + 0.75), 0, z + 0.22, { scale: 0.7 });
}

/** The front's own little roof, its lanterns, its name. */
function canopy(w: MeshWriter, c: WallCtx, { h, trade, holes }: Front, lot: Lot, narrow: boolean, last: Cover | null): Cover | null {
  const r = h.r;
  const { timber } = lot;
  const z = Math.max(0, h.z);
  const awake = trade === 'counter' || trade === 'sliding' || trade === 'stairs';
  const m = (h.x0 + h.x1) / 2;
  const cover = trade === 'back' ? null : choose([['tiles', 3], ['tin', 2.6], ['canvas', 2.2], [null, 1.6]] as Choices<Cover | null>, r(80), last);
  const reach = Math.min(narrow ? 0.4 : 1, cover === 'canvas' ? 0.8 : 0.5 + 0.4 * r(82));
  const drop = 0.14 + 0.12 * r(89);
  // Umbrellas pass below it.
  const y = Math.max(HEAD + 0.5, (holes[0]?.y1 ?? 0) + 0.36, 2.56 + drop) + r(81) * 0.12;
  const [a, b] = [h.x0 + 0.05 + 0.15 * r(90), h.x1 - 0.05 - 0.15 * r(91)];
  if (cover) pent(w, a, b, y, reach, drop, cover, cover === 'tiles' ? 0x6a6e72 : cover === 'tin' ? (r(83) < 0.5 ? 0xffffff : 0x6f7a74) : mixColor(DYES[Math.floor(r(84) * DYES.length)]!, 0x807868, 0.25), timber, r(83), z);
  if (cover) sheltered(w, a, b);
  const under = cover ? y - drop - 0.1 : HEAD + 0.35;
  if (cover && !narrow && trade !== 'shut' && r(109) < 0.42) lanternRow(w, a + 0.08, b - 0.08, y - drop + 0.02, z + reach + 0.06, (k) => r(200 + k), lot, true);
  else if (awake && !narrow) {
    const n = 1 + Math.floor(r(85) * 2.4);
    const color = r(86) < 0.62 ? RED : 0xffcf94;
    for (let i = 0; i < n; i++) {
      const x = r(87) < 0.5 ? a + 0.25 + i * (0.42 + 0.2 * r(88 + i)) : b - 0.25 - i * (0.46 + 0.3 * r(88 + i));
      if (x > a + 0.15 && x < b - 0.15) {
        const size = 0.85 + 0.35 * r(95 + i);
        lantern(w, x, under + 0.08 - r(92 + i) * 0.12, z + (cover ? reach - 0.2 : 0.28), 0.155 * size, 0.38 * size, color, i ? 0 : 1);
      }
    }
  }
  // Whoever sells to the street lights it.
  if (cover && awake && !narrow && r(110) < 0.55) batten(w, a + (b - a) * (0.35 + 0.3 * r(111)), under + 0.06, z + reach * 0.45, Math.min(1.2, (b - a) * 0.6), { color: r(112) < 0.7 ? TUNGSTEN : FLUORESCENT, glow: 0.42 });
  // The hood's duct climbs the front of the house; the name board keeps clear of it.
  const duct = trade === 'counter' && c.above > 0;
  const side = r(31) < 0.5 ? 1 : -1;
  if (duct) {
    const x = m + side * ((h.x1 - h.x0) / 2 - 0.3);
    flue(w, x, z + 0.17, y + 0.12, c.h - 0.05, 0.24, 'cowl');
    w.decal('grime', x - 0.4, y - 0.1, x + 0.4, c.h - 0.1, h.z, { seed: r(98) });
  }
  if (trade !== 'back' && r(99) < 0.75) {
    const room = h.x1 - h.x0 - (duct ? 0.75 : 0.3);
    const x = duct ? m - side * 0.25 : m + (r(101) - 0.5) * 0.3;
    const color = r(104) < 0.6 ? 0xffd9a8 : r(104) < 0.8 ? c.swatch.neon : c.swatch.neon2;
    wallSign(w, 'wide', signSeed(c, 30 + c.wall.edge * 7 + Math.floor(h.x0)), x, y + 0.1, 0.4 + 0.12 * r(102), room * (0.65 + 0.35 * r(103)), color, trade !== 'shut' && h.s(80) < 0.6 ? 0.36 : 0, z + 0.05, { tags: TAGS[trade], color: undefined });
  }
  if (awake && !narrow && holes[0] && r(105) > 0.86) flagBanner(w, r(106), holes[0].x1 + 0.1, 0, 0.55, 1.5, { tags: ['food', 'drink'] });
  if (awake && !narrow && holes[0] && r(105) < 0.45) standSign(w, r(106) < 0.5 ? holes[0].x0 - 0.02 : holes[0].x1 + 0.02, 0.75, (r(107) - 0.5) * 0.9, signSeed(c, 60 + c.wall.edge * 7 + Math.floor(h.x0)), 0.68 + 0.5 * r(108));
  return cover;
}

/** Lit box on castors at the kerb, its cable trailing indoors. */
function standSign(w: MeshWriter, x: number, z: number, turn: number, seed: number, height: number): void {
  const slot = newSign(w, 'tall', { tags: ['food', 'drink', 'play'], kinds: ['lightbox', 'channel', 'painted'] });
  const width = Math.min(0.46, height * slot.aspect);
  at(w, x, 0, z, turn, () => {
    w.stream('core').surface(Mat.metal, 0x2c2a28, { wear: 0.8 }).box(-width / 2 - 0.03, 0.06, -0.085, width / 2 + 0.03, 0.13, 0.085, 'b');
    w.push().translate(0, 0.16, 0);
    for (const s of [0, Math.PI]) {
      w.rotate('y', s);
      signBody(w, slot, 0, 0, width, { z: -0.1, seed, glow: 0.34, lamps: false });
    }
    w.pop();
  });
  w.stream('detail').surface(Mat.rubber, 0x1a1a1a);
  wire(w, [x, 0.1, z - 0.08], [x + 0.3, 0.012, 0.02], 0.03, 0.006, 4);
}

/** Street-level wall over water or behind something: boards on a mossy footing. */
export function footing(w: MeshWriter, c: WallCtx): void {
  const lot = lotOf(c);
  const { timber } = lot;
  const list = houses(c, lot);
  for (const h of list) {
    const m = (h.x0 + h.x1) / 2;
    const win: Hole = { x0: m - 0.4, x1: m + 0.4, y0: 1.5, y1: 2.05 };
    const has = h.x1 - h.x0 > 1.4 && h.s(10) < 0.6;
    shell(w, c, h, has ? [win] : []);
    if (has) {
      casing(w, win, h.z, timber, 0.04);
      glazing(w, win, h.z - REVEAL, { frame: timber, seed: h.s(11) * 0.9, mat: Mat.glassFrosted, wear: 0.9 });
    }
    w.stream('core').surface(Mat.mossConcrete, 0x8a877c, { wear: 0.9 }).box(h.x0, 0, h.z, h.x1, 0.42, 0.03, 'klrb');
    w.decal('leak', h.x0 + 0.3, 0.3, h.x1 - 0.3, 2.9, h.z, { seed: h.s(12) });
  }
  timbers(w, c, list, lot);
  if (c.frnd(c.wall.edge, 30) < 0.3) batten(w, c.w / 2, 2.6, 0.12, 0.6, { glow: 0.4, color: FLUORESCENT });
}
