import { hash } from '../../../../model';
import type { WallCtx } from '../../context';
import { type Choices, choose, type Hole, type Piece, roomBehind, weave, zoneOf } from '../common';
import { type House, houses, type Kind, type Lot, lotOf } from './house';

export type Use = 'wide' | 'lattice' | 'small' | 'boarded' | 'blank' | 'door' | 'veranda' | 'vault' | 'tall' | 'strip' | 'landing' | 'band';
/** What its tenants made of each. */
const WAYS = {
  wide: [['rail', 2.6], ['futon', 1.6], ['blind', 1.8], ['pole', 1.8], ['shutters', 1.8], ['tin', 1.8], ['bare', 1.8], ['film', 0.8]],
  lattice: [['bars', 2.6], ['curtain', 1.4], ['blind', 1.4], ['half', 1.2], ['tin', 1.4]],
  small: [['bare', 2.6], ['barred', 2.2], ['fan', 1.4], ['film', 1.6], ['tin', 1.8], ['plywood', 1]],
  boarded: [['planks', 2], ['cross', 1.4], ['tarred', 1]],
  blank: [['bare', 2], ['sheet', 1.8], ['vent', 1.6], ['ladder', 0.7], ['patch', 1.4]],
  door: [['door', 1]],
  veranda: [['open', 2.2], ['washing', 2.2], ['blinds', 1.8], ['glazed', 2.2], ['part', 1.6]],
  vault: [['open', 2.4], ['shut', 1.6], ['half', 1.4], ['barred', 1]],
  tall: [['bare', 2.6], ['film', 1.2], ['boarded', 0.9], ['cooler', 1.4], ['awning', 1.8], ['sill', 1.2]],
  strip: [['clear', 2], ['filmed', 1.6], ['posters', 1.4], ['split', 1.4], ['boarded', 1]],
  landing: [['lit', 3], ['dark', 1.4], ['caged', 1.4], ['crates', 1.2]],
  band: [['bars', 2.4], ['half', 1.4], ['glazed', 1.6]],
} as const satisfies Record<Use, Choices<string>>;
export type Way = (typeof WAYS)[Use][number][0];
export type Cooler = 'none' | 'below' | 'side';

export interface Bay {
  use: Use;
  x0: number;
  x1: number;
  hole: Hole | null;
  way: Way;
  ac: Cooler;
  /** Stable 0..1 values for this bay of this storey. */
  r(salt: number): number;
}

export interface Part {
  h: House;
  bays: Bay[];
}

type Row = [use: Use, width: number][];
/** `p` is the same throughout a zone, `b` throughout the house, `l` for this storey alone. */
interface Draft {
  width: number;
  /** Of the parcel along the front. */
  i: number;
  out: boolean;
  p(salt: number): number;
  b(salt: number): number;
  l(salt: number): number;
}

const fill = (n: number, draw: (i: number) => [Use, number]): Row => Array.from({ length: n }, (_, i) => draw(i));
const count = (width: number, module: number): number => Math.max(1, Math.round(width / module));
const mirrored = (row: Row, flip: boolean): Row => (flip ? row.reverse() : row);
/** Usually what the zone does, now and then something of the storey's own. */
const pattern = <T>(choices: Choices<T>, d: Draft, odd = 0.25): T => {
  const usual = choose(choices, d.p(d.i * 5));
  return d.l(1) < odd ? choose(choices, d.l(2), usual) : usual;
};

const ROOMS: Choices<Use> = [['wide', 4], ['small', 2.4], ['lattice', 1.7], ['boarded', 0.7], ['blank', 1.2]];
const SHED: Choices<Use> = [['small', 3.6], ['blank', 2], ['wide', 1.8], ['boarded', 1.4], ['strip', 0.9]];
const BACK: Choices<Use> = [['small', 4], ['blank', 2.4], ['boarded', 1]];

const FRONTS: Record<Kind | 'back', (d: Draft) => Row> = {
  /** A room to a parcel. */
  row: (d) => {
    const use = pattern(ROOMS, d, 0.35);
    if (d.width > 2.2 && use === 'small') return mirrored([['small', 1], [d.l(3) < 0.5 ? 'small' : 'blank', 0.8 + 0.4 * d.l(4)]], d.b(20 + d.i) < 0.5);
    return [[use, 1]];
  },
  /** Verandas along the rooms, a closed end with the bath in it. */
  inn: (d) => {
    const p = pattern([['whole', 4], ['end', 3], ['rooms', 1.8]] as const, d);
    if (p === 'whole') return [['veranda', 1]];
    if (p === 'end') return mirrored([['veranda', d.width * (0.6 + 0.14 * d.p(3))], [d.l(3) < 0.6 ? 'small' : 'lattice', d.width * 0.32]], d.b(21) < 0.5);
    return fill(count(d.width, 2), (i) => [i % 2 ? 'lattice' : 'wide', 0.8 + 0.4 * d.p(4 + i)]);
  },
  /** Thick walls, few openings, each with iron shutters. */
  store: (d) => {
    const n = count(d.width, 1.7 + 0.5 * d.b(22));
    const at = Math.floor(d.p(2) * n);
    return fill(n, (i) => [i === at || d.l(3 + i) < 0.42 ? 'vault' : 'blank', 0.8 + 0.4 * d.p(6 + i)]);
  },
  /** Tall windows in a rendered front put up before a timber house. */
  front: (d) => {
    const n = count(d.width, 1.1 + 0.4 * d.b(23));
    const p = pattern([['all', 3], ['middle', n > 2 ? 2 : 0], ['gap', 1.6]] as const, d);
    const gap = Math.floor(d.l(3) * n);
    return fill(n, (i) => [p === 'gap' && i === gap ? 'blank' : 'tall', p === 'middle' && i === Math.floor(n / 2) ? 1.7 : 1]);
  },
  /** One bar to a floor: its landing on the open stairs, and a strip of glass. */
  block: (d) => {
    const rest = d.width - 1.35;
    if (rest < 1.4) return [[d.l(3) < 0.5 ? 'strip' : 'landing', 1]];
    const p = pattern([['strip', 4], ['two', rest > 3 ? 2 : 0], ['small', 1.6]] as const, d);
    const row: Row = p === 'strip' ? [['strip', rest]] : p === 'two' ? [['strip', rest * (0.35 + 0.3 * d.p(3))], ['strip', rest * 0.5]] : fill(count(rest, 1.3), (i) => [d.l(4 + i) < 0.3 ? 'blank' : 'small', rest / 3]);
    return mirrored([['landing', 1.35], ...row], d.b(24) < 0.5);
  },
  /** Holes cut where somebody needed one. */
  tin: (d) => fill(count(d.width, 1.35 + 0.5 * d.l(3)), (i) => [d.l(4 + i) < 0.5 ? choose(SHED, d.p(1 + i)) : choose(SHED, d.l(10 + i)), 0.7 + 0.8 * d.l(16 + i)]),
  /** Bars before everything. */
  lattice: (d) => {
    const p = pattern([['band', 3], ['bays', 3], ['mixed', d.width > 3 ? 2.4 : 0]] as const, d);
    if (p === 'band') return [['band', 1]];
    if (p === 'bays') return fill(count(d.width, 1.9), () => ['lattice', 1]);
    return mirrored([['band', 0.55 + 0.2 * d.p(3)], [d.l(3) < 0.4 ? 'wide' : 'lattice', 0.45]], d.l(4) < 0.2 !== d.b(25) < 0.5);
  },
  boxes: (d) => [[d.out ? (d.l(3) < 0.6 ? 'wide' : d.l(3) < 0.82 ? 'lattice' : 'strip') : choose(BACK, d.l(4)), 1]],
  back: (d) => fill(count(d.width, 1.9), (i) => [d.l(3 + i) < 0.4 ? choose(BACK, d.l(10 + i)) : choose(BACK, d.p(1 + i)), 0.8 + 0.5 * d.p(8 + i)]),
};

const LEAST: Record<Use, number> = { wide: 1.35, lattice: 1.2, small: 0.95, boarded: 0.95, blank: 0, door: 1.05, veranda: 1.8, vault: 1.1, tall: 0.8, strip: 1.3, landing: 1.05, band: 1.2 };
export const VERANDA = 0.85;

/** One storey above the lane, before anything is drawn. */
export function storeyOf(c: WallCtx): { lot: Lot; parts: Part[] } {
  const lot = lotOf(c);
  const e = c.wall.edge;
  const site = c.cell * 4 + e;
  const zone = zoneOf(c.building, c.level);
  const turn = zone.index * 7 + lot.era * 3;
  const list = houses(c, lot);
  const exit = c.door ? Math.floor(c.frnd(e, 50) * list.length) : -1;
  const parts = list.map((h, i): Part => {
    const out = h.z > 0;
    const d: Draft = { width: h.x1 - h.x0, i, out, p: (k) => lot.rnd(400 + turn * 60 + i * 30 + k), b: lot.rnd, l: (k) => hash(site, c.level * 16 + i, k, 221) };
    const rear = c.building.aspects[e] === 'rear' && lot.kind !== 'boxes' && lot.kind !== 'store';
    const row = FRONTS[rear ? 'back' : lot.kind](d);
    if (i === exit) row[Math.floor(c.frnd(e, 51) * row.length)]![0] = 'door';
    const total = row.reduce((s, b) => s + b[1], 0);
    let x = h.x0;
    const bays = row.map(([use, part], k): Bay => {
      const [x0, x1] = [x, (x += (d.width * part) / total)];
      const r = (salt: number) => hash(site, (c.level * 16 + i) * 8 + k, salt, 222);
      const b: Bay = { use, x0, x1, hole: null, way: 'bare', ac: 'none', r };
      settle(b, c, h);
      const woven = <T>(choices: Choices<T>, salt: number): T => weave(choices, k + 1, c.level - c.building.from + 1, (n, l) => hash(site * 8 + i, c.building.from + l, n, salt))[k]!;
      b.way = woven(WAYS[b.use] as Choices<Way>, 223);
      b.hole = cut(b, c, h, lot);
      b.ac = cool(b, c, woven([['none', 4], ['below', 2], ['side', 1.6]] as Choices<Cooler>, 224));
      return b;
    });
    return { h, bays };
  });
  return { lot, parts };
}

/** Give way to roofs that lean here, and to rooms too shallow for a veranda. */
function settle(b: Bay, c: WallCtx, h: House): void {
  const width = b.x1 - b.x0;
  const deep = () => h.z <= 0 && c.rise === 0 && roomBehind(c, { x0: b.x0, x1: b.x1, y0: 0, y1: 1 }, VERANDA) >= VERANDA;
  if (b.use === 'veranda' && !deep()) b.use = 'wide';
  if (b.use === 'landing' && !deep()) b.use = 'small';
  if (b.use === 'door' && c.rise === 0) return;
  if (c.rise > 1.5) b.use = 'blank';
  else if (c.rise > 0 && b.use !== 'blank') b.use = 'small';
  if (width < LEAST[b.use]) b.use = width >= LEAST.small ? 'small' : 'blank';
}

function cut(b: Bay, c: WallCtx, h: House, lot: Lot): Hole | null {
  const width = b.x1 - b.x0;
  const m = (b.x0 + b.x1) / 2;
  const low = c.rise > 0 ? c.rise + 0.25 : 0;
  const { r } = b;
  const hole = (half: number, y0: number, y1: number, slide = 0): Hole => ({ x0: m + slide - half, x1: m + slide + half, y0: Math.max(low, y0), y1: Math.min(c.h - 0.42, Math.max(y1, low + 0.6)) });
  const loose = (half: number) => (r(1) - 0.5) * Math.max(0, width - half * 2 - 0.4);
  switch (b.use) {
    case 'blank':
      return null;
    case 'door':
      return hole(0.42, 0, 2);
    case 'wide':
    case 'lattice': {
      const half = Math.min(0.75 + 0.45 * h.r(121), width / 2 - 0.24);
      const y0 = 0.66 + 0.22 * lot.rnd(30) + 0.14 * (r(2) - 0.5);
      return hole(half, y0, y0 + 1.1 + 0.4 * h.r(123), loose(half));
    }
    case 'boarded':
    case 'small': {
      const half = Math.min(0.3 + 0.22 * r(3), width / 2 - 0.16);
      const y0 = 1 + 0.5 * r(4);
      return hole(half, y0, y0 + 0.55 + 0.4 * r(5), loose(half));
    }
    case 'vault': {
      const half = 0.3 + 0.12 * lot.rnd(31);
      return hole(half, 1 + 0.3 * lot.rnd(32), 1.85 + 0.4 * lot.rnd(33), loose(half + 0.35));
    }
    case 'tall': {
      const half = Math.min(width / 2 - 0.16, width > 1.7 ? 0.8 : 0.4);
      return hole(half, 0.5 + 0.4 * lot.rnd(34), 2.3 + 0.5 * lot.rnd(35));
    }
    case 'strip':
      return { x0: b.x0 + 0.14, x1: b.x1 - 0.14, y0: 0.8 + 0.3 * lot.rnd(36), y1: 2.05 + 0.5 * lot.rnd(37) };
    case 'band':
      return { x0: b.x0 + 0.18, x1: b.x1 - 0.18, y0: 1.2 + 0.4 * lot.rnd(38), y1: 2.2 + 0.4 * lot.rnd(39) };
    case 'veranda':
      return { x0: b.x0 + 0.12, x1: b.x1 - 0.12, y0: 0.06, y1: 2.3 + 0.35 * lot.rnd(40) };
    case 'landing':
      return { x0: b.x0 + 0.1, x1: b.x1 - 0.1, y0: 0.02, y1: 2.4 + 0.35 * lot.rnd(41) };
  }
}

function cool(b: Bay, c: WallCtx, wish: Cooler): Cooler {
  if (wish === 'none' || c.rise > 0 || c.opposite < 2.5 || !b.hole || !['wide', 'lattice', 'small', 'boarded', 'vault', 'strip', 'band'].includes(b.use)) return 'none';
  if (wish === 'below' && b.hole.y0 > 1.02) return 'below';
  return Math.max(b.hole.x0 - b.x0, b.x1 - b.hole.x1) > 0.92 ? 'side' : b.hole.y0 > 1.02 ? 'below' : 'none';
}

/** The storey in outline, for comparing one with another. */
export function layout(c: WallCtx): readonly Piece[] {
  const { lot, parts } = storeyOf(c);
  return parts.flatMap(({ h, bays }) => [
    { what: `${lot.kind} ${h.skin.mat} ${h.z > 0 ? 'out' : 'in'}`, x0: h.x0, x1: h.x1, y0: 0, y1: c.h },
    ...bays.map((b): Piece => ({ what: `${b.use} ${b.way} ${b.ac}`, ...(b.hole ?? { x0: b.x0, x1: b.x1, y0: 0, y1: 0 }) })),
  ]);
}
