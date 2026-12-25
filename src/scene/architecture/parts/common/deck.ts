import { Mat, type MatId, type MeshWriter } from '../../../../engine';
import { DECK_Y, hash, type StyleId } from '../../../../model';
import type { DeckCtx } from '../../context';
import { type Rim, swell } from '../../streetPlan';
import { stretchAt } from './character';
import { shade } from './colors';
import { edgeIn } from './frames';
import { Paving, type PavingLook, type Skin } from './paving';
import { furnish } from './furniture';

const GRANITE: Skin = [Mat.concrete, 0x6f7072, 0.35];
const CAST: Skin = [Mat.concrete, 0x7d7c78, 0.7];
const TAR: Skin = [Mat.asphalt, 0x33363a, 0.6];

/** Indexed by StyleId. */
const LOOKS: Record<StyleId, PavingLook> = {
  0: { walk: [Mat.paving, 0x8a8984, 0.7], corner: [Mat.concreteFloor, 0x7f7e79, 0.7], lane: TAR, square: [Mat.paving, 0x75756f, 0.8], kerb: CAST, gutter: [Mat.concreteFloor, 0x5d5c58, 0.9], drain: 'gutter', painted: true, dug: true },
  1: { walk: [Mat.stonePaving, 0x5e5a53, 0.8], corner: [Mat.stonePaving, 0x5e5a53, 0.8], lane: [Mat.cobble, 0x57544e, 0.8], square: [Mat.cobble, 0x57544e, 0.8], kerb: [Mat.concrete, 0x5c5953, 0.8], gutter: [Mat.concreteFloor, 0x6a6863, 0.9], drain: 'lids' },
  2: { walk: [Mat.polishedStone, 0x4a4c4f, 0.35], corner: [Mat.concrete, 0x5a5b5c, 0.35], lane: [Mat.asphalt, 0x2c2e31, 0.35], square: [Mat.polishedStone, 0x3c3e42, 0.35], kerb: GRANITE, gutter: [Mat.concreteFloor, 0x4c4d4f, 0.6], drain: 'gutter', painted: true },
  3: { walk: [Mat.concreteFloor, 0x6b6964, 0.95], corner: [Mat.concreteFloor, 0x6b6964, 0.95], lane: [Mat.crackedAsphalt, 0x3a3835, 0.95], square: [Mat.concreteFloor, 0x5d5b56, 1], kerb: CAST, gutter: [Mat.concreteFloor, 0x4d4b47, 1], drain: 'gutter', painted: true, dug: true },
  4: { walk: [Mat.mossConcrete, 0x6f726a, 0.9], corner: [Mat.mossConcrete, 0x6f726a, 0.9], lane: [Mat.stonePaving, 0x5f6259, 1], square: [Mat.gravel, 0x6b6a62, 0.9], kerb: [Mat.mossConcrete, 0x686b62, 1], gutter: [Mat.gravel, 0x5e5d56, 1], drain: 'gutter' },
  5: { walk: [Mat.terrazzo, 0xc6aca6, 0.5], corner: [Mat.terrazzo, 0xc6aca6, 0.5], lane: [Mat.terrazzo, 0x9fa8a4, 0.5], square: [Mat.terrazzo, 0xb09c98, 0.5], kerb: [Mat.concrete, 0xb0a69c, 0.6], gutter: [Mat.mosaic, 0x7fb0ac, 0.6], drain: 'gutter', damp: 0.5 },
};

/** Pavements laid by the owners of the houses behind them, and roads as they were last resurfaced. Indexed by StyleId. */
const OTHERS: Record<StyleId, { walks: readonly Skin[]; lanes: readonly Skin[] }> = {
  0: { walks: [[Mat.concreteFloor, 0x7c7a74, 0.8], [Mat.grimyTile, 0x6f6a60, 0.8], [Mat.terrazzo, 0x86817a, 0.8], [Mat.mosaic, 0x7a6f66, 0.8], [Mat.paving, 0x76655c, 0.8]], lanes: [[Mat.crackedAsphalt, 0x3b3c3d, 0.8], [Mat.asphalt, 0x292b2e, 0.3], [Mat.concreteFloor, 0x5f5e5a, 0.9]] },
  1: { walks: [[Mat.cobble, 0x625e57, 0.8], [Mat.concreteFloor, 0x66635c, 0.9], [Mat.brick, 0x5e4a42, 0.8], [Mat.mosaic, 0x5a5a58, 0.8]], lanes: [[Mat.stonePaving, 0x5a5750, 0.9], [Mat.asphalt, 0x35373a, 0.7]] },
  2: { walks: [[Mat.terrazzo, 0x5c5e60, 0.3], [Mat.paving, 0x606264, 0.4], [Mat.polishedStone, 0x5a5856, 0.35]], lanes: [[Mat.asphalt, 0x35373a, 0.5], [Mat.stonePaving, 0x4a4b4d, 0.4]] },
  3: { walks: [[Mat.crackedAsphalt, 0x44423e, 1], [Mat.diamondPlate, 0x4a4641, 0.9], [Mat.paving, 0x66625b, 1]], lanes: [[Mat.concreteFloor, 0x55534e, 1], [Mat.asphalt, 0x2e2d2b, 0.8]] },
  4: { walks: [[Mat.stonePaving, 0x676a60, 1], [Mat.brick, 0x66564a, 1], [Mat.gravel, 0x6a6a60, 1]], lanes: [[Mat.cobble, 0x5a5c54, 1], [Mat.crackedAsphalt, 0x44463f, 1]] },
  5: { walks: [[Mat.mosaic, 0xb09a92, 0.5], [Mat.terrazzo, 0xa3b4ae, 0.5], [Mat.polishedStone, 0x9a8a86, 0.4]], lanes: [[Mat.terrazzo, 0xa8958f, 0.5], [Mat.mosaic, 0x94a39e, 0.5], [Mat.polishedStone, 0x7d7a78, 0.4]] },
};

/** Older ground that shows through a road, and what holes in it were closed with. Indexed by StyleId. */
const INFILL: Record<StyleId, readonly Skin[]> = {
  0: [[Mat.cobble, 0x55534f, 0.9], [Mat.concreteFloor, 0x62605b, 0.9], [Mat.paving, 0x66645f, 0.9]],
  1: [[Mat.stonePaving, 0x625d54, 0.9], [Mat.concreteFloor, 0x5d5a54, 1], [Mat.brick, 0x5a463c, 0.9], [Mat.asphalt, 0x303235, 0.6]],
  2: [[Mat.cobble, 0x46474a, 0.6], [Mat.stonePaving, 0x505254, 0.5]],
  3: [[Mat.cobble, 0x4c4843, 1], [Mat.concreteFloor, 0x5a5751, 1], [Mat.brick, 0x553d33, 1]],
  4: [[Mat.cobble, 0x5d6055, 1], [Mat.mossConcrete, 0x646a5c, 1], [Mat.gravel, 0x5b5a51, 1], [Mat.brick, 0x5d4a3e, 1]],
  5: [[Mat.mosaic, 0x6fb4b0, 0.5], [Mat.mosaic, 0xc48f8c, 0.5], [Mat.terrazzo, 0x7f8f8c, 0.5]],
};

/** The gutter follows the road, the kerb, or neither, from stretch to stretch. */
function gutterOf(look: PavingLook, lane: Skin, x: number, z: number): Skin {
  const r = stretchAt(x, z, 14, 10);
  if (r < 0.4) return [lane[0], shade(lane[1], -0.12), lane[2]];
  if (r < 0.7) return [Mat.cobble, shade(look.gutter[1], 0.12), 0.9];
  return look.gutter;
}

/** The road as it is on this stretch, half of the time the district's own. */
function laneOf(style: StyleId, x: number, z: number): Skin {
  const { lanes } = OTHERS[style];
  const r = stretchAt(x, z, 30, 6) * 2 - 1;
  return r < 0 ? LOOKS[style].lane : lanes[Math.floor(r * lanes.length)]!;
}

/** Whoever built the house also laid the pavement in front of it. */
function walkOf(c: DeckCtx, side: number): Skin {
  const { walks } = OTHERS[c.style];
  const n = c.town.neighbor(c.cell, side);
  const r = hash(n >= 0 ? c.town.get(n, 1) : 0, Math.floor(stretchAt(c.cx, c.cz, 13, 7) * 9973), 861) * 1.8 - 0.8;
  return r < 0 ? LOOKS[c.style].walk : walks[Math.floor(r * walks.length)]!;
}

/** Street between buildings: ground, traces of use, and whatever stands around. A cell that a formation furnishes gets the ground only. */
export function streetDeck(w: MeshWriter, c: DeckCtx): Paving {
  const own = LOOKS[c.style];
  const lane = laneOf(c.style, c.cx, c.cz);
  const look = { ...own, lane, gutter: own.drain === 'lids' ? own.gutter : gutterOf(own, lane, c.cx, c.cz) };
  const p = new Paving(w, c, look, [0, 1, 2, 3].map((k) => walkOf(c, k)));
  p.lay();
  joints(p, c, look);
  pieced(p, c, look);
  repairs(p, c, look);
  mended(p, c, look);
  if (!c.reserved) markings(p, c, look);
  furnish(w, c, p);
  return p;
}

/** Tar where one road surface was cut off square against the next. */
function joints(p: Paving, c: DeckCtx, look: PavingLook): void {
  const { centers } = c.town.grid;
  for (let k = 0; k < 4; k++) {
    const n = c.town.neighbor(c.cell, k);
    if (p.plan.sides[k] !== 'joined' || p.plan.square || p.plan.differs(k) || n < c.cell || laneOf(c.style, centers[n * 2]!, centers[n * 2 + 1]!) === look.lane) continue;
    p.w.stream('core');
    p.ribbon([0, 0.25, 0.5, 0.75, 1].map((t) => gate(p, k, t)), 0.11, [Mat.bitumen, 0x131416, 0.4], 0.009);
  }
}

type Spot = readonly [x: number, z: number];

/** Paving in pieces large enough to sink one by one. */
const SLABS = new Set<MatId>([Mat.stonePaving, Mat.paving, Mat.concreteFloor]);

/** Setts, brick or old concrete let into the road, slabs that have sunk and hold water, a drain in the middle. */
function pieced(p: Paving, c: DeckCtx, look: PavingLook): void {
  const { plan } = p;
  const s = (i: number) => c.crnd(110 + i);
  const ways = [0, 1, 2, 3].filter((k) => plan.sides[k] === 'joined');
  if (!ways.length) return;
  const [a, b]: [Spot, Spot] = [gate(p, ways[0]!), ways.length > 1 ? gate(p, ways.at(-1)!) : [c.cx, c.cz]];
  const turn = Math.atan2(b[0] - a[0], a[1] - b[1]);
  const spot = (i: number, wide: number): Spot => {
    const t = 0.2 + 0.6 * s(i);
    const off = (s(i + 1) - 0.5) * wide;
    return [a[0] + (b[0] - a[0]) * t + Math.cos(turn) * off, a[1] + (b[1] - a[1]) * t + Math.sin(turn) * off];
  };
  const kinds = INFILL[c.style].filter(([mat]) => mat !== (plan.square ? look.square : look.lane)[0]);
  const infill = kinds[Math.floor(s(1) * kinds.length)]!;
  const kind = s(0);
  p.w.stream('core');
  if (kind < 0.2 && !plan.square) {
    // From kerb to kerb, where an older street crossed.
    const [x, z] = spot(2, 0);
    const r = across(p, x, z, turn) / 2 + 0.25;
    p.ribbon([-1, -0.5, 0, 0.5, 1].map((t): Spot => [x + Math.cos(turn) * r * t, z + Math.sin(turn) * r * t]), 0.9 + s(4) * 1.1, infill, 0.004);
  } else if (kind < 0.62) {
    const [x, z] = spot(2, 1.6);
    p.patch(x, z, 1.1 + s(4) * 1.5, 0.9 + s(5) * 1.7, turn + (s(6) - 0.5) * 0.1, infill, 0.004);
    if (kind < 0.4) p.patch(x + Math.cos(turn) * 0.9, z + Math.sin(turn) * 0.9, 0.7 + s(7) * 0.5, 0.6 + s(8) * 0.9, turn, infill, 0.0045);
  }
  if (SLABS.has(look.lane[0]) || plan.square)
    for (let i = 0; i < 1 + Math.floor(s(10) * 3); i++) {
      const [x, z] = spot(11 + i * 2, 2.4);
      if (!plan.paved(x, z)) p.patch(x, z, 0.55 + s(17 + i) * 0.5, 0.5 + s(20 + i) * 0.4, s(23) < 0.5 ? 0 : turn, [look.lane[0], shade(look.lane[1], -0.3), 0.6], 0.0055, 0.55 + 0.4 * s(24 + i));
    }
  if (s(28) < 0.16) {
    const [x, z] = spot(29, 0.8);
    if (plan.paved(x, z)) return;
    p.patch(x, z, 0.62, 0.62, turn, [Mat.darkMetal, 0x1c1e1f, 0.9], 0.0065);
    p.patch(x, z, 0.52, 0.52, turn, [Mat.grate, 0x4a4c4c, 0.9], 0.0075);
  }
}

/** Middle of the way across a seam. */
export function gate(p: Paving, side: number, t = 0.5): Spot {
  const seam = p.plan.rim().filter((r) => r.side === side && p.plan.sides[side] === 'joined');
  const [a, b] = [seam[0]!, seam.at(-1)!];
  return [a.gx + (b.gx - a.gx) * t, a.gz + (b.gz - a.gz) * t];
}

/** Trenches that run on from cell to cell and end at a manhole, squares of newer asphalt, covers in the pavement. */
function repairs(p: Paving, c: DeckCtx, look: PavingLook): void {
  const { w } = p;
  const { quads } = c.town.grid;
  const ends: Spot[] = [];
  if (look.dug)
    for (let k = 0; k < 4; k++) {
      if (p.plan.sides[k] !== 'joined' || p.plan.differs(k)) continue;
      const [a, b] = [quads[c.cell * 4 + k]!, quads[c.cell * 4 + ((k + 1) & 3)]!];
      if (hash(Math.min(a, b), Math.max(a, b), 815) > 0.42) continue;
      const t = 0.3 + 0.4 * hash(Math.min(a, b), Math.max(a, b), 816);
      ends.push(gate(p, k, a < b ? t : 1 - t));
    }
  const mid: Spot = [c.cx + (c.crnd(81) - 0.5) * 1.2, c.cz + (c.crnd(82) - 0.5) * 1.2];
  w.stream('core');
  const fresh = (i: number): Skin => [Mat.asphalt, shade(look.lane[1], [-0.35, 0.1, -0.15][i % 3]!), 0.2];
  if (ends.length === 2) p.ribbon(bend(ends[0]!, mid, ends[1]!), 0.75, fresh(c.cell));
  else ends.forEach((e, i) => p.ribbon(bend(e, [(e[0] + mid[0]) / 2, (e[1] + mid[1]) / 2], mid), 0.7, fresh(c.cell + i)));
  if (look.dug && c.crnd(99) < 0.08 && !p.plan.square) {
    // Ramp over a cable laid across the road.
    const turn = c.crnd(100) * 6.3;
    const r = across(p, c.cx, c.cz, turn) / 2;
    p.ribbon([-1, -0.5, 0, 0.5, 1].map((t): Spot => [c.cx + Math.cos(turn) * r * t, c.cz + Math.sin(turn) * r * t]), 0.3, [Mat.rubber, 0x17181a, 0.9], 0.028);
  }
  const lids = c.crnd(83);
  if (ends.length % 2 || lids < 0.22) manhole(p, c, mid);
  if (look.dug && lids > 0.6) {
    const [x, z] = [c.cx + (c.crnd(84) - 0.5) * 3, c.cz + (c.crnd(85) - 0.5) * 3];
    if (!p.plan.paved(x, z)) p.patch(x, z, 0.8 + c.crnd(86) * 1.4, 0.7 + c.crnd(87) * 1.6, c.crnd(88) * 6.3, fresh(c.cell + 1));
  }
  if (c.crnd(89) < 0.5 && !p.plan.paved(c.cx, c.cz)) p.mark('crack', c.cx + (c.crnd(90) - 0.5) * 2, c.cz + (c.crnd(91) - 0.5) * 2, 1.6, 2.6, c.crnd(92) * 6.3, { seed: c.crnd(93) });
  if (c.crnd(94) < 0.4) p.mark('oil', c.cx + (c.crnd(95) - 0.5) * 2.5, c.cz + (c.crnd(96) - 0.5) * 2.5, 0.9, 0.7, c.crnd(97) * 6.3, { seed: c.crnd(98), opacity: 0.8 });
}

/** Slabs that have been changed, rock or have sunk, and trenches filled in from the kerb to a house. */
function mended(p: Paving, c: DeckCtx, look: PavingLook): void {
  const { w, plan } = p;
  const rim = plan.rim().filter((r) => r.kerb && r.side >= 0 && plan.sides[r.side] === 'wall');
  rim.forEach((r, i) => {
    const s = (n: number) => c.crnd(320 + i * 7 + n);
    const deep = Math.hypot(r.x - r.sx, r.z - r.sz);
    if (deep < 0.6 || s(0) > 0.45) return;
    const turn = Math.atan2(-r.ox, r.oz);
    if (look.dug && s(0) < 0.09) {
      const t = 0.06 / deep;
      p.patch(r.sx + (r.x - r.sx) * (0.5 - t), r.sz + (r.z - r.sz) * (0.5 - t), 0.5 + s(1) * 0.3, deep - 0.2, turn, [Mat.asphalt, 0x303236, 0.4], 0.005);
      return;
    }
    if (s(0) < 0.12) return p.patch(r.sx + (r.x - r.sx) * 0.5, r.sz + (r.z - r.sz) * 0.5, 0.6 + s(1) * 0.3, 0.55, turn, [Mat.diamondPlate, 0x8d8f8a, 0.9], 0.012);
    const t = 0.3 + s(1) * 0.4;
    const [x, z] = [r.sx + (r.x - r.sx) * t, r.sz + (r.z - r.sz) * t];
    const [mat, tint, wear] = p.walkBeside(r.side);
    const h = (s(2) < 0.5 ? 0.42 : 0.3) / 2;
    const [a, b] = [(s(3) - 0.5) * 0.05, (s(4) - 0.5) * 0.05];
    const y = (u: number, v: number) => 0.012 + u * a + v * b;
    w.push().frame(x, DECK_Y + plan.walkway(x, z), z, Math.cos(turn), Math.sin(turn)).stream('detail');
    w.surface(mat === Mat.paving || mat === Mat.stonePaving ? Mat.concrete : mat, shade(tint, (s(5) - 0.5) * 0.3), { wear });
    const at = [[-h, h], [h, h], [h, -h], [-h, -h]].map(([u, v]) => [u!, y(u!, v!), v!] as const);
    w.quad(at[0]!, at[1]!, at[2]!, at[3]!, [x, z, x + h * 2, z + h * 2]);
    for (let k = 0; k < 4; k++) {
      const [e, f] = [at[k]!, at[(k + 1) & 3]!];
      w.quad([e[0], -0.01, e[2]], [f[0], -0.01, f[2]], f, e);
    }
    w.pop();
  });
}

/** Curve from a to b, pulled towards m. */
export const bend = (a: Spot, m: Spot, b: Spot, parts = 6): Spot[] =>
  Array.from({ length: parts + 1 }, (_, i) => {
    const t = i / parts;
    const [p, q, r] = [(1 - t) * (1 - t), 2 * t * (1 - t), t * t];
    return [a[0] * p + m[0] * q + b[0] * r, a[1] * p + m[1] * q + b[1] * r] as const;
  });

function manhole(p: Paving, c: DeckCtx, [x, z]: Spot): void {
  if (p.plan.paved(x, z)) return;
  const { w } = p;
  w.frame(x, DECK_Y + p.plan.lane(x, z).y, z);
  w.stream('detail').prop('manhole_cover', 0, -0.055, 0, { yaw: c.crnd(79) * 6.3, seed: c.crnd(78) });
  if (c.headroom > 20 && c.crnd(46) < 0.4) w.anchor('mist', 0, 0.05, 0, 0.95, 0xcfd8dd);
}

/** Paint runs over every patch in the road. */
const OVER = 0.0115;

/** Paint where cars once went: edge lines along the kerb, a crossing, a stop. */
function markings(p: Paving, c: DeckCtx, look: PavingLook): void {
  const { plan } = p;
  if (!look.painted || plan.square) return;
  const white = { tint: 0xb9b6aa, seed: c.crnd(70), opacity: 0.8 };
  // Whole stretches of road have lost their lines; they fade out rather than stop.
  const left = Math.min(0.8, 3 * swell(c.cx / 24, c.cz / 24) - 1.05);
  if (left > 0.08) for (const { points, closed } of plan.kerbs()) if (!closed) p.line(points, 0.42, 0.1, { ...white, opacity: left });
  const through = [0, 1].find((k) => plan.sides[k] === 'joined' && plan.sides[k + 2] === 'joined' && plan.sides[k + 1] !== 'joined' && plan.sides[(k + 3) & 3] !== 'joined');
  if (through === undefined) return;
  const [a, b] = [gate(p, through), gate(p, through + 2)];
  const turn = Math.atan2(b[0] - a[0], a[1] - b[1]);
  const [m, n]: Spot = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const kind = c.crnd(71);
  if (kind < 0.12) p.mark('crossing', m, n, across(p, m, n, turn), 2.6, turn, white, OVER);
  else if (kind < 0.24) p.mark('stop', m, n, 1.3, Math.min(5.2, Math.hypot(b[0] - a[0], b[1] - a[1]) - 0.4), turn, white, OVER);
  else if (kind < 0.4) p.mark('tyre', m, n, 1.6, 4.5, turn + (c.crnd(72) - 0.5) * 0.3, { seed: c.crnd(73), opacity: 0.6 });
}

/** Clear width of the lane at a point, seen along `turn`. */
export function across(p: Paving, x: number, z: number, turn: number): number {
  const [dx, dz] = [Math.cos(turn), Math.sin(turn)];
  let r = 0.6;
  while (r < 4 && !p.plan.paved(x + dx * (r + 0.6), z + dz * (r + 0.6)) && !p.plan.paved(x - dx * (r + 0.6), z - dz * (r + 0.6))) r += 0.2;
  return r * 2;
}

/** Points of the kerb line beside one wall or quay, with the frame set along it: x from corner to corner, z inwards. */
export const kerbOf = (p: Paving, side: number): Rim[] => p.plan.rim().filter((r) => r.kerb && r.side === side);

/** Frame on one side of the deck, z inwards. Returns its length. */
export const sideFrame = (w: MeshWriter, c: DeckCtx, k: number): number => edgeIn(w, c.foot, k, DECK_Y);
