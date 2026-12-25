import { Mat } from '../../../../engine';
import { hash } from '../../../../model';
import type { WallCtx } from '../../context';
import { type Choices, choose, clearSpan, type Hole, mixColor, type Piece, roomBehind, spanOf, weave, type Zone, zoneOf } from '../common';
import { type Block, blockOf, type Finish } from './building';
import { filmed } from './signs';

export type Use = 'window' | 'pair' | 'bath' | 'stair' | 'blank' | 'door' | 'fin' | 'balcony' | 'oriel' | 'loggia' | 'slot' | 'ribbon' | 'gallery' | 'dock' | 'screen';
/** What tenants make of a window. */
const WINDOWS = [['none', 9], ['wide', 1.6], ['small', 1.1], ['brick', 0.6], ['board', 1], ['cage', 3.4], ['grille', 1.7], ['hood', 1.8], ['box', 1.4], ['shelf', 1.3], ['fan', 0.9], ['film', 1], ['sheet', 0.5], ['poles', 1.4]] as const;
/** Openings that reach through the floor into the next storey stay as they were built. */
const THROUGH: Choices<Way> = [['none', 3], ['film', 1]];
/** How everything ends up after sixty years. */
const WAYS = {
  window: WINDOWS,
  /** Nothing that has to hang out over the street. */
  pair: WINDOWS.filter(([v]) => !['wide', 'cage', 'box', 'shelf', 'sheet', 'poles'].includes(v)),
  bath: [['none', 4], ['film', 3], ['board', 0.7], ['brick', 0.7], ['grille', 1.4], ['hood', 0.9]],
  stair: [['lit', 9], ['faulty', 1]],
  blank: [['stained', 3], ['patched', 1.2], ['cracked', 1.5], ['vented', 1.4], ['machines', 1.5]],
  door: [['door', 1]],
  fin: [['none', 5], ['film', 1.2], ['board', 0.9], ['brick', 0.6], ['small', 1], ['fan', 1], ['hood', 1], ['grille', 1]],
  balcony: [['glazed', 3], ['tin', 1.6], ['solid', 1.5], ['rail', 1.4], ['half', 1.8], ['mesh', 1.3]],
  oriel: [['none', 4], ['wide', 1], ['board', 0.7], ['brick', 0.4], ['film', 1], ['grille', 1.8], ['hood', 1.1], ['shelf', 1.4]],
  loggia: [['stowed', 2], ['washing', 2.4], ['closed', 2.6], ['barred', 1.4], ['part', 1.2]],
  slot: [['bare', 2], ['cooled', 4], ['racks', 1.2]],
  ribbon: [['clear', 3], ['boarded', 1.6], ['fans', 1.8], ['louvres', 1.2], ['filmed', 1.2], ['split', 1.6]],
  gallery: [['open', 2.4], ['washing', 2], ['taken left', 1.2], ['taken right', 1.2], ['sheeted', 0.8]],
  dock: [['shut', 3], ['open', 1], ['chained', 1.6]],
  screen: [['lower half', 1], ['upper half', 1]],
} as const satisfies Record<Use, Choices<string>>;
export type Way = (typeof WAYS)[Use][number][0];
/** Where the air conditioner went. */
export type Cooler = 'none' | 'below' | 'side' | 'in' | 'above';

export interface Bay {
  use: Use;
  x0: number;
  x1: number;
  /** Openings cut into the wall. */
  holes: Hole[];
  way: Way;
  ac: Cooler;
  /** Paint or render of the tenant's own. */
  own: Finish | null;
  /** The opening goes on in the storey above or below. */
  up: boolean;
  down: boolean;
  /** Stable 0..1 values for this bay of this storey. */
  r(salt: number): number;
}

/**
 * Part of a wall with a depth and a rhythm of its own over several storeys: a room hung on the outside, a light well,
 * a strip for pipes and machines, or the wall between those.
 */
export interface Region {
  kind: 'wall' | 'box' | 'well' | 'shaft';
  x0: number;
  x1: number;
  /** In front of the wall, or behind it. */
  out: number;
  /** Lowest and highest storey of it. */
  first: boolean;
  last: boolean;
  /** Its own, if it is not the house's. */
  skin: Finish | null;
  bays: Bay[];
}
/** How the edge of a floor shows. */
export type Edge = 'none' | 'line' | 'lip' | 'deep';

export interface Storey {
  /** The wall it is laid out on, `z` in front of that of the room or behind it. */
  c: WallCtx;
  z: number;
  block: Block;
  zone: Zone;
  regions: Region[];
  edge: Edge;
}

type Row = [use: Use, width: number][];
/** How a storey is divided. `p` is the same throughout a zone, `b` throughout the house, `l` for this storey alone. */
interface Draft {
  width: number;
  level: number;
  p(salt: number): number;
  b(salt: number): number;
  l(salt: number): number;
}

const fill = (n: number, draw: (i: number) => [Use, number]): Row => Array.from({ length: n }, (_, i) => draw(i));
const count = (width: number, module: number): number => Math.max(1, Math.round(width / module));
const mirrored = (row: Row, flip: boolean): Row => (flip ? row.reverse() : row);

const ROOMS: Choices<Use> = [['window', 6], ['pair', 1.3], ['bath', 1.2], ['blank', 1.1]];
const plain = (d: Draft, width: number, salt = 10): Row =>
  fill(count(width, 1.55 + 0.7 * d.p(salt)), (i) => [choose(ROOMS, d.p(salt + 1 + i)), 0.8 + 0.7 * d.p(salt + 7 + i)]);
/** Rows with a pattern of their own, broken now and then by a storey that does not care. */
const pattern = <T>(choices: Choices<T>, d: Draft, odd = 0.18): T => {
  const usual = choose(choices, d.p(0));
  return d.l(1) < odd ? choose(choices, d.l(2), usual) : usual;
};

const LAYOUTS: Record<Block['structure'] | 'back', (d: Draft) => Row> = {
  /** Openings wherever a room needed one. */
  scatter: (d) => {
    const row = plain(d, d.width);
    row.forEach((b) => (b[1] *= 0.82 + 0.36 * d.l(20 + b[1] * 9)));
    const i = Math.floor(d.l(2) * row.length);
    if (d.l(1) < 0.4) row[i]![0] = choose(ROOMS, d.l(3), row[i]![0]);
    return row;
  },
  /** Cantilevered balconies, some over the whole front, some over part of it. */
  balconies: (d) => {
    const p = pattern([['full', 3], ['part', 4], ['pairs', d.width > 5 ? 1.6 : 0], ['flat', 1]] as const, d);
    if (p === 'flat') return plain(d, d.width);
    if (p === 'full') return d.width < 4.4 ? [['balcony', 1]] : [['balcony', 0.7 + 0.6 * d.p(3)], ['balcony', 1]];
    if (p === 'pairs') return [['balcony', 1.9], [d.p(4) < 0.5 ? 'window' : 'bath', 1.1], ['balcony', 1.6 + 0.6 * d.p(5)]];
    const wide = Math.min(3.2, 1.8 + 1.4 * d.p(3));
    return d.width - wide < 0.9 ? [['balcony', 1]] : mirrored([['balcony', wide], ...plain(d, d.width - wide).map(([u, n]): [Use, number] => [u, (n * (d.width - wide)) / 2])], d.l(4) < 0.12 !== d.b(30) < 0.5);
  },
  /** Flats off an open gallery, a stair at one end. */
  gallery: (d) => {
    const stairs: Row = d.width > 4.2 ? [['stair', 0.95]] : [];
    const rest = d.width - (stairs.length ? 0.95 : 0);
    const p = pattern([['whole', 5], ['half', d.width > 4.8 ? 2.4 : 0], ['flat', 1]] as const, d, 0.14);
    const row: Row = p === 'whole' ? [['gallery', rest]] : p === 'half' ? mirrored([['gallery', rest * 0.62], ['window', rest * 0.38]], d.p(3) < 0.5) : plain(d, rest);
    return mirrored([...stairs, ...row], d.b(31) < 0.5);
  },
  /** Workshops behind strips of steel windows, one bay for the hoist. */
  ribbon: (d) => {
    const dock: Row = d.width > 4.6 && d.b(32) < 0.6 ? [['dock', 2.2]] : [];
    const rest = d.width - (dock.length ? 2.2 : 0);
    const p = pattern([['one', 5], ['two', rest > 4 ? 2.5 : 0], ['squares', 1.3]] as const, d);
    const row: Row = p === 'one' ? [['ribbon', rest]] : p === 'two' ? [['ribbon', rest * (0.35 + 0.3 * d.p(3))], ['ribbon', rest * 0.5]] : fill(count(rest, 1.5), () => ['window', 1.5]);
    return mirrored([...dock, ...row], d.b(33) < 0.5);
  },
  /** Bare columns and beams, every field filled in by somebody else. */
  frame: (d) => {
    const n = count(d.width, 2 + 0.9 * d.b(34));
    const uses = weave<Use>([['window', 4], ['loggia', 2.6], ['pair', 1.6], ['blank', 1], ['bath', 0.8], ['ribbon', 0.9]], n, d.level, (i, l) => d.b(300 + l * 5 + i));
    return uses.map((u) => [u, 1]);
  },
  /** Bay windows one above another, beside a shaft with the pipes. */
  oriels: (d) => {
    const shaft: Row = d.width > 3.6 ? [['slot', 1.05]] : [];
    const room = d.width - (shaft.length ? 1.05 : 0);
    const kind = (i: number): Use => (d.l(5 + i) < 0.13 ? 'window' : d.p(3 + i) < 0.72 ? 'oriel' : d.p(3 + i) < 0.88 ? 'window' : 'pair');
    if (room < 2.6) return mirrored([...shaft, [kind(0), room]], d.b(35) < 0.5);
    const at = d.b(36);
    const [a, b]: Row = [[kind(0), room * (0.4 + 0.2 * d.b(37))], [kind(1), room * 0.5]];
    return at < 0.4 ? [a!, ...shaft, b!] : mirrored([...shaft, a!, b!], at < 0.7);
  },
  /** The wall towards a neighbour that was never built. */
  party: (d) => {
    const wet: Row = fill(d.width > 4 ? 2 : 1, (i) => [d.l(3 + i) < 0.2 ? 'window' : d.l(3 + i) < 0.75 ? 'bath' : 'blank', 0.85 + 0.3 * d.l(6 + i)]);
    const bare = d.width - wet.reduce((s, b) => s + b[1], 0);
    return mirrored(bare > 0.6 ? [['blank', bare], ...wet] : wet, d.b(38) < 0.5);
  },
  /** Deep upright fins from storey to storey, narrow windows between them. */
  fins: (d) => {
    const n = count(d.width, 1.05 + 0.35 * d.b(39));
    if (d.l(1) < 0.1) return plain(d, d.width);
    const gap = d.l(3) < 0.4 ? Math.floor(d.l(4) * n) : -1;
    return fill(n, (i) => [i === gap ? 'blank' : 'fin', 1]);
  },
  /** Kitchens and bathrooms. */
  back: (d) =>
    fill(count(d.width, 1.35 + 0.4 * d.p(10)), (i) => {
      const use = choose([['bath', 4], ['window', 2.6], ['blank', 1.8], ['pair', 0.7]] as Choices<Use>, d.p(11 + i));
      return [d.l(10 + i) < 0.22 ? choose(ROOMS, d.l(20 + i), use) : use, 0.8 + 0.5 * d.p(17 + i)];
    }),
};
/** Fronts for the last storeys, whatever is below them. */
const CROWNS: Choices<'own' | 'loggias' | 'strip' | 'flat'> = [['own', 4], ['loggias', 2.4], ['strip', 1.6], ['flat', 1.4]];

const LEAST: Record<Use, number> = { window: 0.92, pair: 1.5, bath: 0.62, stair: 0.85, blank: 0, door: 1.05, fin: 0.7, balcony: 1.55, oriel: 1.35, loggia: 1.5, slot: 0.8, ribbon: 1.7, gallery: 2.3, dock: 1.9, screen: 0 };
const COOLERS: Choices<Cooler> = [['none', 4], ['below', 2.4], ['side', 1.6], ['in', 1.2], ['above', 0.8]];
const CROWDED: Choices<Cooler> = [['none', 0.6], ['below', 3], ['side', 2.4], ['in', 1.6], ['above', 1.4]];
/** What there is more of where machines and washing gather. */
const BUSY = new Set<Way>(['cage', 'box', 'shelf', 'poles', 'machines', 'washing', 'cooled', 'fans']);
/** Colours tenants paint their own piece of the street front. */
const OWN = [[Mat.plaster, 0xa9a08c], [Mat.whiteTile, 0xb1ab9a], [Mat.peelingPlaster, 0x7f938c], [Mat.plaster, 0x8c7a6b], [Mat.mosaic, 0x7d8a86], [Mat.paintedBrick, 0x96897c], [Mat.stucco, 0x6e7a80]] as const;

const EDGES: Choices<Edge> = [['none', 4], ['line', 1.6], ['lip', 1.4], ['deep', 0.7]];
const SKINS = [Mat.corrugated, Mat.rustCorrugated, Mat.galvanised, Mat.plaster, Mat.whiteTile, Mat.boxProfile] as const;

/** Cuts a wall into regions. Each keeps its place for as many storeys as it lasts. */
function massing(c: WallCtx, f: Block, free: boolean): Region[] {
  const e = c.wall.edge;
  const site = c.cell * 4 + e;
  const side = (kind: string): number => (kind === 'straight' ? 0.14 : 0.26);
  const [a, z] = [side(c.wall.left), c.w - side(c.wall.right)];
  const marks: Region[] = [];
  const add = (kind: Region['kind'], salt: number, share: number, least: number, most: number, wide: number, out: (r: number) => number) => {
    const s = spanOf(c.building, c.level, salt + e, share, least, most);
    if (!s) return;
    const r = (k: number) => hash(site, s.from, k, salt);
    const [reach, width] = [out(r(0)), wide * (0.8 + 0.6 * r(1))];
    const [lo, hi] = reach > 0 ? clearSpan(c, reach, 0.3) : [a + 0.1, z - 0.1];
    if (hi - lo < width + 0.7) return;
    // Against one end more often than in the middle.
    const u = r(2) < 0.35 ? 0 : r(2) < 0.7 ? 1 : r(3);
    const x0 = lo + (hi - lo - width) * u;
    if (marks.some((m) => m.x0 < x0 + width + 0.3 && m.x1 > x0 - 0.3)) return;
    if (reach < 0 && roomBehind(c, { x0, x1: x0 + width, y0: 0, y1: 1 }, -reach) < -reach) return;
    const mat = SKINS[Math.floor(r(4) * SKINS.length)]!;
    const skin: Finish = kind === 'box' ? { mat, color: mixColor(f.paint, 0x9a958a, 0.45 + 0.4 * r(5)), wear: 0.8 } : f.patch;
    marks.push({ kind, x0, x1: x0 + width, out: reach, first: c.level === s.from || c.level === 2, last: c.level === s.to, skin, bays: [] });
  };
  if (c.rise === 0 && !c.door && c.w > 3.6) {
    const rear = c.building.aspects[e] !== 'front';
    if (c.opposite >= 3) add('shaft', 120, rear ? 0.75 : 0.45, 4, 12, 0.85, () => 0);
    if (free && hash(site, 118) < 0.6) add('box', 124, 0.42, 2, 5, 2, (r) => 0.45 + 0.5 * r);
    else if (c.opposite >= 3) add('well', 128, 0.5, 2, 7, 1.5, (r) => -0.6 - 0.5 * r);
  }
  marks.sort((p, q) => p.x0 - q.x0);
  const out: Region[] = [];
  let x = a;
  const wall = (x1: number) => x1 - x > 0.02 && out.push({ kind: 'wall', x0: x, x1, out: 0, first: false, last: false, skin: null, bays: [] });
  for (const m of marks) {
    wall(m.x0);
    out.push(m);
    x = m.x1;
  }
  wall(z);
  return out;
}

/** How far the ends of a wall move when it stands `z` out of its house, or behind it. */
export function shiftOf(c: WallCtx, z: number): readonly [number, number] {
  // Inner corners run on into the house next door when it stands out.
  const side = (kind: string, m: number) => (kind !== 'concave' ? m : z > 0 ? 0.3 : 0) * z;
  return [side(c.wall.left, c.ml), side(c.wall.right, c.mr)];
}

/** One storey of one wall, before anything is drawn. */
export function storeyOf(outside: WallCtx): Storey {
  const block = blockOf(outside);
  const z = block.jut < 0 || (outside.rise === 0 && outside.opposite >= 4.5) ? block.jut : 0;
  const [l, r] = shiftOf(outside, z);
  const c = z ? { ...outside, w: outside.w + l + r } : outside;
  const zone = zoneOf(c.building, c.level);
  const e = c.wall.edge;
  const site = c.cell * 4 + e;
  const aspect = c.building.aspects[e]!;
  const flat = c.rise > 0 || c.opposite < 4.5;
  const turn = zone.index * 7 + block.era * 3;
  const p = (k: number) => block.rnd(400 + turn * 40 + k);
  const crown = zone.kind === 'top' && aspect !== 'rear' ? choose(CROWNS, p(39)) : 'own';
  const regions = massing(c, block, !flat);
  const half = filmed(c);
  if (half >= 0 && ![...regions, ...massing({ ...c, level: c.level + 1 - 2 * half }, block, !flat)].some((g) => g.out)) {
    const bay: Bay = { use: 'screen', x0: 0, x1: c.w, holes: [], way: half ? 'upper half' : 'lower half', ac: 'none', own: null, up: false, down: false, r: () => 0 };
    return { c, z, block, zone, regions: [{ kind: 'wall', x0: 0, x1: c.w, out: 0, first: false, last: false, skin: null, bays: [bay] }], edge: 'none' };
  }
  // Some rows of windows run through two or three storeys.
  const tall = c.rise === 0 && !c.door && ['ribbon', 'fins', 'scatter', 'party'].includes(block.structure) ? spanOf(c.building, c.level, 132 + e, 0.3, 2, 3) : null;
  const through = tall && tall.from >= block.from && tall.to <= block.to ? tall : null;
  const story = through?.from ?? c.level;
  // Machines gather around one line of the wall.
  const [heart, busy] = [c.w * hash(site, 119), spanOf(c.building, c.level, 136 + e, 0.7, 2, 8) !== null];
  const quiet = aspect === 'front' ? 0.1 : 0.2;

  regions.forEach((g, n) => {
    const width = g.x1 - g.x0;
    const d: Draft = { width, level: story, p: (k) => block.rnd(400 + turn * 40 + n * 57 + k), b: block.rnd, l: (k) => hash(site, story * 4 + n, Math.floor(k), 211) };
    const row: Row =
      g.kind === 'shaft' ? [['blank', 1]]
      : g.kind === 'box' ? (width > 2.2 && d.p(1) < 0.4 ? plain(d, width) : [[d.l(1) < 0.55 ? 'ribbon' : d.l(1) < 0.85 ? 'window' : 'pair', 1]])
      : g.kind === 'well' ? fill(count(width, 1.1), (i) => [d.l(3 + i) < 0.7 ? 'bath' : 'window', 1])
      : crown === 'loggias' ? fill(count(width, 2.4), () => ['loggia', 1])
      : crown === 'strip' ? [['ribbon', 1]]
      : crown === 'flat' ? plain(d, width)
      : LAYOUTS[aspect === 'rear' && block.structure !== 'gallery' ? 'back' : block.structure](d);
    const scale = width / row.reduce((s, b) => s + b[1], 0);
    const doorAt = c.door && n === 0 ? Math.floor(c.frnd(e, 6) * row.length) : -1;
    // Neither the flat below nor the one next door did the same.
    const woven = <T>(choices: Choices<T>, salt: number, i: number): T => weave(choices, i + 1, c.level - c.building.from + 1, (k, l) => hash(site, (c.building.from + l) * 4 + n, k, salt))[i]!;
    let x = g.x0;
    g.bays = row.map(([use, share], i): Bay => {
      const [x0, x1] = [x, (x += share * scale)];
      const r = (k: number) => hash(site, (c.level * 4 + n) * 16 + i, k, 214);
      const bay: Bay = { use: i === doorAt ? 'door' : use, x0, x1, holes: [], way: 'none', ac: 'none', own: null, up: false, down: false, r };
      const near = busy && Math.abs((x0 + x1) / 2 - heart) < 1.4;
      settle(bay, c, block, flat || g.kind !== 'wall', aspect === 'side', g.kind);
      if (through && g.kind === 'wall' && (bay.use === 'window' || bay.use === 'ribbon' || bay.use === 'fin')) {
        bay.way = choose(bay.use === 'ribbon' ? [['clear', 2], ['filmed', 1], ['split', 1]] : THROUGH, hash(site, story, i, 215));
        [bay.up, bay.down] = [c.level < through.to, c.level > through.from];
      } else {
        const ways: Choices<Way> = WAYS[(flat || g.out < 0) && bay.use === 'window' ? 'pair' : bay.use];
        bay.way = woven(near ? ways.map(([v, k]) => [v, BUSY.has(v) ? k * 3 : k] as const) : ways, 212, i);
        if (c.opposite > 3 && r(2) >= quiet) bay.ac = woven(near ? CROWDED : COOLERS, 213, i);
      }
      cut(bay, c, block, site, story, i);
      cool(bay, c, flat || g.out < 0);
      if (g.kind === 'wall' && !through && r(3) < 0.17 && ['window', 'pair', 'bath', 'blank'].includes(bay.use)) {
        const [mat, color] = OWN[Math.floor(r(4) * OWN.length)]!;
        bay.own = { mat, color: mixColor(color, block.wall.color, 0.3), wear: 0.6 + 0.3 * r(5) };
      }
      return bay;
    });
  });
  return { c, z, block, zone, regions, edge: through && c.level < through.to ? 'none' : choose(EDGES, p(38)) };
}

/** Whether a room can lie behind an opening here without breaking through the next wall. */
const deep = (c: WallCtx, b: Bay, want: number): boolean => roomBehind(c, { x0: b.x0, x1: b.x1, y0: 0, y1: 1 }, want) >= want;
export const GALLERY = 1.05;
export const LOGGIA = 0.9;
export const SHAFT = 0.85;
export const balconyReach = (f: Block): number => 0.72 + 0.26 * f.rnd(50);
export const orielReach = (f: Block): number => 0.36 + 0.24 * f.rnd(51);
/** Where something standing `reach` out of a bay starts and ends. */
export function outer(c: WallCtx, b: Bay, reach: number, pad: number): readonly [number, number] {
  const [lo, hi] = clearSpan(c, reach, 0.14);
  return [Math.max(lo, b.x0 + pad), Math.min(hi, b.x1 - pad)];
}
const clear = (c: WallCtx, b: Bay, reach: number, pad: number): number => {
  const [x0, x1] = outer(c, b, reach, pad);
  return x1 - x0;
};

/** Give way to what stands outside. */
function settle(b: Bay, c: WallCtx, f: Block, flat: boolean, side: boolean, kind: Region['kind']): void {
  const width = b.x1 - b.x0;
  if (kind !== 'wall' && !['window', 'pair', 'bath', 'blank', 'ribbon'].includes(b.use)) b.use = 'window';
  if (side && (b.use === 'balcony' || b.use === 'oriel') && b.r(6) < 0.7) b.use = 'window';
  if (b.use === 'balcony' && (flat || c.opposite < 6 || c.door || clear(c, b, balconyReach(f), 0.02) < 1.4)) b.use = 'window';
  if (b.use === 'oriel' && (flat || c.door || clear(c, b, orielReach(f), 0.14) < 0.9)) b.use = 'window';
  if (c.rise > 0 && !['window', 'pair', 'bath', 'blank', 'door'].includes(b.use)) b.use = b.use === 'slot' ? 'blank' : 'window';
  if ((b.use === 'gallery' && !deep(c, b, GALLERY)) || (b.use === 'loggia' && !deep(c, b, LOGGIA))) b.use = width > 2.4 ? 'ribbon' : 'window';
  if (b.use === 'slot' && !deep(c, b, SHAFT)) b.use = 'bath';
  if (c.rise > 2) b.use = 'blank';
  if (width < LEAST[b.use]) b.use = width >= LEAST.window ? 'window' : width >= LEAST.bath ? 'bath' : 'blank';
}

/** Cut the openings, above anything that leans against this wall. */
function cut(b: Bay, c: WallCtx, f: Block, site: number, story: number, i: number): void {
  const width = b.x1 - b.x0;
  const low = c.rise > 0 ? c.rise + 0.25 : 0;
  const m = (b.x0 + b.x1) / 2;
  const y = (v: number) => Math.max(v, low);
  const hole = (x0: number, x1: number, y0: number, y1: number) => void b.holes.push({ x0, x1, y0, y1 });
  const r = (k: number) => hash(site, story * 16 + i, k, 216);
  const [tall, wide, u] = [f.rnd(40), f.rnd(41), r(7)];
  switch (b.use) {
    case 'window':
    case 'balcony': {
      let half = Math.min(width / 2 - 0.13, 0.42 + 0.3 * wide + 0.14 * u);
      let [y0, y1] = [1.08 - 0.42 * tall, 2.16 + 0.34 * f.rnd(42)];
      if (b.use === 'balcony') y0 = 0.9;
      else if (b.way === 'wide') {
        half = Math.min(width / 2 - 0.1, half * 1.4);
        y0 -= 0.16;
      }
      // Rooms moved since: so did a window in five.
      const lift = r(8) < 0.2 ? (r(9) - 0.5) * 0.5 : 0;
      const slide = (width / 2 - half - 0.1) * (r(10) < 0.3 ? (r(11) - 0.5) * 1.6 : (f.rnd(43) - 0.5) * 0.8);
      y0 = y(y0 + Math.max(-0.2, lift));
      const reach = clearSpan(c, 0.7, 0.1);
      if ((b.way === 'cage' || b.way === 'box') && Math.min(reach[1], m + slide + half) - Math.max(reach[0], m + slide - half) < 0.6) b.way = 'grille';
      hole(m + slide - half, m + slide + half, y0, Math.min(3, Math.max(y1 + lift * 0.6, y0 + 0.75)));
      break;
    }
    case 'pair': {
      const half = Math.min(0.36, width / 4 - 0.14);
      const gap = 0.1 + 0.12 * wide;
      const [y0, y1] = [y(1.1 - 0.4 * tall), Math.max(2.2 + 0.2 * u, low + 0.8)];
      hole(m - gap - half * 2, m - gap, y0, y1);
      hole(m + gap, m + gap + half * 2, y0 + (u < 0.25 ? 0.3 : 0), y1);
      break;
    }
    case 'bath': {
      const y0 = y(1.35 + 0.3 * u);
      const slide = (width / 2 - 0.36) * (r(10) - 0.5);
      hole(m + slide - 0.2 - 0.09 * wide, m + slide + 0.2 + 0.09 * wide, y0, y0 + 0.45 + 0.35 * tall);
      break;
    }
    case 'stair': {
      const half = Math.min(0.42, width / 2 - 0.12);
      if (f.rnd(44) < 0.6) hole(m - half, m + half, 0.35, 2.95);
      // Lights of the landings, half a storey off everything else.
      else hole(m - half, m + half, 1.75, 2.45 + 0.6 * f.rnd(45));
      break;
    }
    case 'door':
      hole(m - 0.45, m + 0.45, 0.02, 2.1);
      break;
    case 'fin':
      hole(b.x0 + 0.13, b.x1 - 0.13, 0.5 + 0.5 * tall, 2.6 + 0.25 * wide);
      break;
    case 'ribbon':
      hole(b.x0 + 0.08, b.x1 - 0.08, 0.85 + 0.35 * tall, 2.25 + 0.4 * wide);
      break;
    case 'dock':
      hole(m - 0.92, m + 0.92, 0.04, 2.5);
      break;
    case 'loggia':
    case 'gallery':
      hole(b.x0 + 0.1, b.x1 - 0.1, f.rnd(46) < 0.55 ? 1 : 0.1, 2.62 + 0.14 * wide);
      break;
  }  // Through the floor.
  for (const h of b.holes) {
    if (b.up) h.y1 = c.h;
    if (b.down) h.y0 = 0;
  }
}

/** An air conditioner goes only where one fits. */
function cool(b: Bay, c: WallCtx, flat: boolean): void {
  const h = b.holes.at(-1);
  if (!h || b.ac === 'none') return;
  const out = b.way === 'cage' || b.way === 'box';
  const beside = Math.max(b.x1 - h.x1, h.x0 - b.x0);
  const below = h.y0 - (out ? 1.16 : 1) >= (c.rise > 0 ? c.rise + 0.1 : -0.1);
  const fits: Partial<Record<Cooler, boolean>> = {
    below,
    side: beside > 0.86,
    above: c.h - h.y1 > 0.96 && b.way !== 'hood',
    in: !flat && h.y1 - h.y0 > 1 && h.x1 - h.x0 > 0.7 && ['none', 'wide', 'film', 'grille'].includes(b.way),
  };
  if (['window', 'pair', 'bath'].includes(b.use) && !fits[b.ac]) b.ac = below ? 'below' : fits.in ? 'in' : 'none';
  else if (b.use === 'fin' && (h.y0 < 0.92 || h.x1 - h.x0 < 0.78)) b.ac = 'none';
}

/** The storey in outline, for comparing one with another. */
export function layout(c: WallCtx): readonly Piece[] {
  const { c: { h: height }, z, block, regions } = storeyOf(c);
  const parts = regions.filter((g) => g.kind !== 'wall').map((g): Piece => ({ what: g.kind, x0: g.x0, x1: g.x1, y0: 0, y1: height }));
  return regions.flatMap((g) => g.bays).flatMap((b) => {
    const h = b.holes[0] ?? { y0: 0, y1: 0 };
    const all: Piece[] = [{ what: `${block.structure} ${z.toFixed(1)} ${b.use} ${b.way}`, x0: b.x0, x1: b.x1, y0: h.y0, y1: h.y1 }];
    for (const o of b.holes) all.push({ what: 'opening', ...o });
    if (b.ac !== 'none') all.push({ what: `ac ${b.ac}`, x0: b.x0, x1: b.x1, y0: 0, y1: 0 });
    if (b.own) all.push({ what: `paint ${b.own.mat} ${b.own.color}`, x0: b.x0, x1: b.x1, y0: 0, y1: 0 });
    return all;
  }).concat(parts);
}
