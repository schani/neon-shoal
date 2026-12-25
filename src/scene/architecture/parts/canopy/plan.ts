import { hash } from '../../../../model';
import type { WallCtx } from '../../context';
import { type Aspect, type Choices, choose, clearSpan, climb, type Extra, type Hole, MURAL, type Piece, spanOf, tenants, weave, type Zone, zoneOf } from '../common';
import { type Look, lookFor, type Rail, roll } from './look';

/** What fills an opening. `infill`: brick with a smaller window left in it. `dark`: nothing, plants have moved in. */
export type Fill = 'window' | 'glass' | 'louvre' | 'dark' | 'block' | 'brick' | 'infill' | 'board' | 'sheet' | 'shutter' | 'door' | 'loggia';
/** What a tenant added to it. */
export type Act = Extra | 'box' | 'shelf';

export interface Opening extends Hole {
  fill: Fill;
  act: Act | null;
  deep: number;
  /** Runs on into the storey above or below. */
  up?: boolean;
  down?: boolean;
}
/** Slab with a railing, and what became of the space behind it. */
export interface Tray {
  x0: number;
  x1: number;
  reach: number;
  rail: Rail;
  use: 'open' | 'beds' | 'glazed' | 'screen' | 'laundry';
}
/** Room hung on the wall. */
export interface Box extends Hole {
  reach: number;
  front: 'glass' | 'window' | 'louvre';
  clad: boolean;
}
/** Small things on stretches of wall without openings. */
export interface Scrap {
  kind: 'grille' | 'fan' | 'dish' | 'mended' | 'bricks' | 'box';
  x: number;
  y: number;
}
/** Something that runs over several storeys. */
export interface Feature {
  kind: 'escape' | 'scaffold' | 'mural' | 'number' | 'riser' | 'lift' | 'shaft';
  x0: number;
  x1: number;
  from: number;
  to: number;
}
export interface Storey {
  k: Look;
  zone: Zone;
  aspect: Aspect;
  skin: 'infill' | 'other' | 'cladding';
  openings: Opening[];
  trays: Tray[];
  boxes: Box[];
  features: Feature[];
  scraps: Scrap[];
  slab: { tall: number; out: number } | null;
  /** How far the whole storey stands out over the one below. */
  jut: number;
  columns: { x0: number; x1: number; out: number }[];
  /** Upright joints between cast panels. */
  joints: number[];
  /** Concrete sun-breaks: uprights and shelves. */
  fins: { xs: number[]; ys: number[]; out: number; thick: number } | null;
  /** What runs along the wall under its windows. */
  dress: 'trough' | 'hood' | 'pipes' | null;
}

interface Site {
  c: WallCtx;
  k: Look;
  z: Zone;
  w: number;
  h: number;
  level: number;
  /** Things may stand out of the wall between these. */
  near: number;
  far: number;
  free: boolean;
  /** Stable 0..1 values: per building, per zone of one face, per wall, and per storey. */
  q(n: number): number;
  v(n: number): number;
  f(n: number): number;
  r(n: number): number;
  /** For chains of choices: opening i of storey l. */
  chain(salt: number): (i: number, l: number) => number;
}

type Bay = readonly [number, number];
const RHYTHMS = [[1], [1, 0.62], [0.62, 1], [0.6, 1, 0.6], [1.35, 1], [0.55, 1.2, 0.85], [1, 1, 0.5]] as const;

/** The wall divided into bays of about `target` metres in a rhythm of its own. */
function bays(s: Site, target: number, salt: number, from = 0, to = s.w): Bay[] {
  const n = Math.max(1, Math.min(6, Math.round((to - from) / target)));
  const beat = RHYTHMS[Math.floor(s.v(salt) * RHYTHMS.length)]!;
  const wide = Array.from({ length: n }, (_, i) => beat[i % beat.length]!);
  const sum = wide.reduce((a, b) => a + b, 0);
  let x = from;
  return wide.map((v) => {
    const a = x;
    x += ((to - from) * v) / sum;
    return [a, x] as const;
  });
}

const opening = (x0: number, x1: number, y0: number, y1: number, fill: Fill, deep = 0.2): Opening => ({ x0, x1, y0, y1, fill, act: null, deep: fill === 'brick' ? 0.05 : fill === 'dark' ? 0.6 : deep });

const REPAIRS: Choices<Fill> = [['board', 2], ['brick', 2.4], ['louvre', 1.4], ['sheet', 1.6], ['glass', 1.4], ['block', 1.2], ['dark', 0.8]];

/** Windows as built, some of them turned into something else. */
function altered(s: Site, n: number, share: number, salt: number, built: Fill = 'window', repairs = REPAIRS): Fill[] {
  return tenants(repairs, n, s.level, share, s.chain(salt)).map((f) => f ?? built);
}

/** Moves a hole sideways inside its bay: nobody measured twice. */
const nudge = (s: Site, i: number, slack: number): number => climb([[0, 5], [-0.5, 1], [0.5, 1], [0.3, 1], [-0.3, 1]], s.level, (l) => s.chain(300 + i)(i, l)) * slack;

type Draft = Pick<Storey, 'openings'> & Partial<Storey>;

/** Flats along an open gallery: a door and a window each, and whatever people closed it in with. */
function gallery(s: Site): Draft {
  const list = bays(s, 2.5 + 1.3 * s.q(120), 1);
  const open = s.free && s.v(2) < 0.8;
  const reach = 1.15 + 0.35 * s.q(121);
  const uses = weave<Tray['use']>([['open', 3], ['beds', 3], ['glazed', 1.6], ['screen', 1.4], ['laundry', 1.6]], list.length, s.level, s.chain(1));
  const fills = altered(s, list.length, 0.34, 2);
  const top = 2.05 + 0.25 * s.q(122);
  const openings = list.flatMap(([a, b], i) => {
    const flip = (i + (s.v(3) < 0.5 ? 0 : 1)) % 2 === 1;
    const wide = b - a;
    if (!open) return [opening(a + wide * 0.24, b - wide * 0.22, 0.85, top + 0.2, fills[i]!)];
    if (wide < 1.7) return [opening(a + wide / 2 - 0.42, a + wide / 2 + 0.42, 0.02, top, 'door')];
    const x = flip ? b - 1.2 : a + 0.3;
    const [p, q] = flip ? [a + 0.35, x - 0.3] : [x + 1.2, b - 0.35];
    const door = opening(x, x + 0.88, 0.02, top, fills[i] === 'brick' ? 'board' : 'door');
    return q - p > 0.55 ? [door, opening(p, q, 1, top, fills[i]!)] : [door];
  });
  const trays = open
    ? list.map(([a, b], i): Tray => ({ x0: i ? a : s.near, x1: i + 1 < list.length ? b : s.far, reach, rail: s.k.rail, use: uses[i]! }))
    : [];
  // One flat in a while lost its stretch of gallery.
  const lost = list.length > 2 && s.r(5) < 0.16 ? Math.floor(s.r(6) * list.length) : -1;
  return { openings, trays: trays.filter((_, i) => i !== lost), columns: open ? [] : posts(s, list, 0.3) };
}

/** Greenhouse glass two or three storeys tall in one stroke, small windows beside it. */
function glass(s: Site): Draft {
  const span = spanOf(s.c.building, s.level, 5 + s.c.wall.edge, 0.78, 2, 3);
  if (!span) {
    const list = bays(s, 1.7 + s.q(120), 4);
    const fills = altered(s, list.length, 0.5, 3, 'louvre', [['window', 3], ['board', 1], ['brick', 1], ['glass', 1.5], ['dark', 1]]);
    const low = 1 + 0.5 * s.r(1);
    return { openings: list.map(([a, b], i) => opening(a + 0.16, b - 0.16, low, 2.5, fills[i]!)), dress: s.r(2) < 0.6 ? 'trough' : 'pipes' };
  }
  const t = hash(s.c.building.id, s.c.wall.edge, span.index, 62);
  const share = s.w < 4 ? 0.84 : 0.5 + 0.38 * hash(s.c.building.id, span.index, 63);
  const wide = s.w * share;
  const x = 0.22 + (s.w - wide - 0.44) * (t < 0.4 ? 0 : t < 0.8 ? 1 : 0.5);
  const [up, down] = [s.level < span.to, s.level > span.from];
  const openings: Opening[] = [{ ...opening(x, x + wide, down ? 0 : 0.42, up ? s.h : s.h - 0.5, 'glass', 0.14), up, down }];
  const beside = ([[0.2, x - 0.25], [x + wide + 0.25, s.w - 0.2]] as const).filter(([a, b]) => b - a > 0.7);
  const fills = altered(s, 2, 0.5, 4);
  beside.forEach(([a, b], i) => {
    const half = Math.min(0.5 + 0.35 * s.v(8), (b - a) / 2 - 0.05);
    const m = (a + b) / 2 + nudge(s, i, (b - a) / 2 - half);
    const y = 0.7 + 0.7 * s.r(10 + i);
    openings.push(opening(m - half, m + half, y, y + 0.9 + 0.5 * s.r(12 + i), fills[i]!));
  });
  return up ? { openings, slab: null } : { openings };
}

/** Deep grid of concrete sun-breaks, every cell put to another use. */
function grid(s: Site): Draft {
  const n = Math.max(1, Math.round(s.w / (1.35 + 0.95 * s.q(120) + (s.v(1) < 0.4 ? 0.5 : 0))));
  const rows = s.v(2) < 0.42 ? 2 : 1;
  const thick = 0.1 + 0.1 * s.q(121);
  const step = s.w / n;
  const [low, high] = [0.12, s.h - 0.12];
  const openings: Opening[] = [];
  for (let j = 0; j < rows; j++) {
    const fills = altered(s, n, 0.52, 5 + j, j ? 'louvre' : 'window', [['glass', 2], ['louvre', 2], ['dark', 1.8], ['brick', 1.4], ['board', 1], ['block', 1], ['sheet', 0.8]]);
    const [y0, y1] = [low + ((high - low) * j) / rows, low + ((high - low) * (j + 1)) / rows];
    for (let i = 0; i < n; i++) {
      const sill = rows === 1 && fills[i] !== 'dark' ? 0.55 + 0.35 * s.v(3) : 0.1;
      openings.push(opening(i * step + thick, (i + 1) * step - thick, y0 + sill, y1 - 0.12, fills[i]!, 0.24));
    }
  }
  const out = s.level > 1 && s.c.opposite > 3.5 && !s.c.wall.walkOut ? 0.32 + 0.3 * s.q(122) : 0;
  const ys = rows === 2 ? [0, s.h / 2] : [0];
  return { openings, fins: out ? { xs: Array.from({ length: n + 1 }, (_, i) => i * step), ys, out, thick } : null };
}

/** Flat precast panels with small windows that do not quite line up. */
function panels(s: Site): Draft {
  const list = bays(s, 2.1 + 1.2 * s.q(120), 1);
  const stair = list.length > 2 ? Math.floor(s.q(123) * list.length) : -1;
  const fills = altered(s, list.length, 0.42, 7);
  const [wide, tall] = [0.75 + 0.7 * s.v(2), 0.95 + 0.7 * s.v(3)];
  const y = 1.05 - 0.25 * s.v(4);
  const blank = s.r(3) < 0.3 ? Math.floor(s.r(4) * list.length) : -1;
  const openings: Opening[] = [];
  const trays: Tray[] = [];
  list.forEach(([a, b], i) => {
    const m = (a + b) / 2;
    if (i === stair) {
      openings.push(opening(m - 0.36, m + 0.36, 1.7, 2.9, 'block', 0.1));
      return;
    }
    if (i === blank) return;
    const half = Math.min(wide / 2, (b - a) / 2 - 0.2);
    const x = m + nudge(s, i, (b - a) / 2 - half - 0.15);
    const french = s.free && s.v(10 + i) < 0.3 && s.chain(8)(i, s.level) < 0.75;
    openings.push(opening(x - half, x + half, french ? 0.04 : y, french ? 2.2 : y + tall, french ? 'window' : fills[i]!));
    if (french) trays.push({ x0: Math.max(s.near, x - half - 0.18), x1: Math.min(s.far, x + half + 0.18), reach: 0.42 + 0.4 * s.v(9), rail: s.k.rail, use: s.chain(9)(i, s.level) < 0.5 ? 'beds' : 'open' });
  });
  return { openings, trays, joints: list.slice(1).map(([a]) => a) };
}

/** Thick piers and rooms open to the air between them. */
function loggia(s: Site): Draft {
  const list = bays(s, 2.6 + 1.1 * s.q(120), 1);
  const kinds = weave<Fill | null>([['loggia', 5], ['window', 2], ['glass', 1.8], ['louvre', 0.7], [null, 0.8]], list.length, s.level, s.chain(10));
  const pier = 0.22 + 0.28 * s.q(121);
  const head = 0.42 + 0.3 * s.v(2);
  const openings = list.flatMap(([a, b], i) => {
    const kind = kinds[i];
    if (!kind) return [];
    if (kind !== 'loggia') {
      const inset = kind === 'window' ? (b - a) * 0.24 : pier;
      return [opening(a + inset, b - inset, kind === 'glass' ? 0.5 : 0.9, s.h - head - (kind === 'window' ? 0.3 : 0), kind)];
    }
    // Two of them must not meet inside a corner.
    const [x0, x1] = [Math.max(1.2, a + pier), Math.min(s.w - 0.45, b - pier)];
    return x1 - x0 > 1 && s.level > 1 ? [opening(x0, x1, 0.02, s.h - head, 'loggia', 1.15)] : [opening(a + pier, b - pier, 0.7, s.h - head, 'glass')];
  });
  return { openings, columns: s.q(122) < 0.5 ? posts(s, list, pier * 1.3) : [] };
}

/** Long bands of windows, a pane at a time in other hands. */
function ribbon(s: Site): Draft {
  const edge = s.q(120) < 0.5 ? 0.14 : 0.5 + 0.5 * s.q(121);
  const two = s.v(1) < 0.3;
  const openings: Opening[] = [];
  const low = 0.75 + 0.35 * s.v(2);
  const strips: Bay[] = two ? [[0.55, 1.35], [1.85, 2.75]] : [[low, low + 1.15 + 0.5 * s.v(3)]];
  strips.forEach(([y0, y1], j) => {
    const n = Math.max(1, Math.round((s.w - 2 * edge) / (0.85 + 0.8 * s.v(4 + j))));
    const step = (s.w - 2 * edge) / n;
    const fills = altered(s, n, 0.46, 11 + j);
    for (let i = 0; i < n; i++) openings.push(opening(edge + i * step + 0.035, edge + (i + 1) * step - 0.035, y0, y1, fills[i]!, 0.16));
  });
  const dress = climb<Storey['dress']>([['trough', 3], [null, 2], ['hood', 1.6], ['pipes', 1]], s.level, (l) => s.chain(12)(0, l));
  return { openings, dress };
}

/** Columns and floors, and between them whatever was at hand. */
function skeleton(s: Site): Draft {
  const list = bays(s, 2.7 + 1.3 * s.q(120), 1);
  const col = 0.32 + 0.2 * s.q(121);
  const fills = weave<Fill>([['infill', 5], ['glass', 1.8], ['sheet', 1.6], ['dark', 2.4], ['board', 1], ['block', 0.8], ['louvre', 0.7]], list.length, s.level, s.chain(14));
  const tall = 0.22 + 0.12 * s.q(122);
  const deep = 0.3 + 0.25 * s.v(2);
  return {
    openings: list.map(([a, b], i) => opening(a + col / 2 + (i ? 0 : col / 2), b - col / 2 - (i + 1 < list.length ? 0 : col / 2), 0.03, s.h - tall, fills[i]!, deep)),
    columns: posts(s, list, col, 0.04),
  };
}

/** A plain wall, and boxes hung on it wherever somebody needed another room. */
function boxes(s: Site): Draft {
  const wide = Math.min(s.w - 0.8, 1.9 + 1.1 * s.q(120));
  const where = s.free ? climb([['left', 3], ['right', 3], ['none', 2], ['both', s.w > 6.4 ? 3 : 0], ['middle', 1.6]] as const, s.level, (l) => s.chain(15)(0, l)) : 'none';
  const spots = { left: [0], right: [1], both: [0, 1], middle: [0.5], none: [] }[where];
  const fronts = weave([['glass', 3], ['window', 3], ['louvre', 1.2]] as const, 2, s.level, s.chain(16));
  const list = spots.map((t, i): Box => {
    const size = wide * (0.8 + 0.35 * s.r(20 + i));
    const x = s.near + 0.1 + (s.far - s.near - 0.2 - size) * t;
    const y = 0.12 + 0.35 * s.r(22 + i);
    return { x0: x, x1: x + size, y0: y, y1: y + 2.1 + 0.5 * s.r(24 + i), reach: 0.7 + 0.7 * s.r(26 + i), front: fronts[i]!, clad: s.r(28 + i) < 0.45 };
  });
  const rest = bays(s, 1.9 + 0.8 * s.q(121), 2);
  const fills = altered(s, rest.length, 0.4, 17);
  const half = 0.36 + 0.28 * s.q(122);
  const openings = rest.flatMap(([a, b], i) => {
    const x = (a + b) / 2 + nudge(s, i, (b - a) / 2 - half - 0.1);
    if (list.some((o) => x + half > o.x0 - 0.15 && x - half < o.x1 + 0.15)) return [];
    const y = 0.9 + 0.4 * s.v(20 + i);
    return [opening(x - half, x + half, y, y + 0.9 + 0.5 * s.v(3), fills[i]!)];
  });
  return { openings, boxes: list };
}

/** Columns between bays, one at each end. */
function posts(s: Site, list: readonly Bay[], wide: number, out = 0.1): Storey['columns'] {
  return [{ x0: 0, x1: wide, out }, ...list.slice(1).map(([a]) => ({ x0: a - wide / 2, x1: a + wide / 2, out })), { x0: s.w - wide, x1: s.w, out }];
}

/** Flank or back: a column or two of small windows, and long stretches of nothing. */
function plain(s: Site, rear: boolean): Draft {
  const n = s.w < 4 ? 1 : s.w < 7 || s.f(1) < 0.4 ? 2 : 3;
  const fills = weave<Fill | null>([['window', rear ? 5 : 4], [null, rear ? 1.6 : 3], ['louvre', 1.2], ['brick', 1], ['block', rear ? 1.4 : 0.4], ['board', 0.7]], n, s.level, s.chain(18));
  const openings: Opening[] = [];
  const trays: Tray[] = [];
  for (let i = 0; i < n; i++) {
    const fill = fills[i];
    if (!fill) continue;
    const small = s.f(4 + i) < (rear ? 0.6 : 0.35);
    const half = small ? 0.3 : 0.5 + 0.2 * s.f(7 + i);
    const x = 0.5 + half + (s.w - 1 - 2 * half) * ((i + 0.15 + 0.7 * s.f(10 + i)) / n) + nudge(s, i, 0.35);
    const y = small ? 1.45 : 0.9;
    const m = Math.max(half + 0.25, Math.min(s.w - half - 0.25, x));
    if (openings.some((o) => m - half < o.x1 + 0.15)) continue;
    if (!small && s.free && s.f(14 + i) < 0.4 && s.chain(19)(i, s.level) < 0.6 && m - 0.95 > s.near && m + 0.95 < s.far) {
      openings.push(opening(m - 0.45, m + 0.45, 0.04, 2.15, 'door'));
      trays.push({ x0: m - 0.95, x1: m + 0.95, reach: 0.95, rail: s.k.rail, use: s.chain(20)(i, s.level) < 0.4 ? 'beds' : 'open' });
      continue;
    }
    openings.push(opening(m - half, m + half, y, y + (small ? 0.65 : 1.25), fill));
  }
  return { openings, trays, joints: s.k.kind === 'panels' || s.k.kind === 'ribbon' ? [s.w / 2] : [] };
}

/** The edge of the floor above, the same all round the house. */
function slabOf(s: Site): Storey['slab'] {
  if (s.level === 1) return { tall: 0.3, out: 0.17 };
  const last = s.level === s.z.to && s.level < s.c.building.to;
  const t = s.q(124);
  switch (s.k.kind) {
    case 'panels':
    case 'boxes':
      return last && t < 0.6 ? { tall: 0.22, out: 0.12 } : null;
    case 'grid':
      return null;
    case 'glass':
      return { tall: 0.34, out: 0.22 };
    case 'frame':
      return { tall: 0.22 + 0.12 * s.q(122), out: 0.06 };
    case 'ribbon':
      return last || t < 0.4 ? { tall: 0.16, out: last ? 0.24 : 0.12 } : null;
    default:
      return { tall: 0.18 + 0.2 * t, out: 0.04 + 0.16 * s.q(125) + (last ? 0.1 : 0) };
  }
}

/** At street level: workshops, stores, a way in. */
function ground(s: Site, front: boolean): Draft {
  const list = bays(s, front ? 2.4 + 1.2 * s.q(126) : 3.2, 30);
  const fills = weave<Fill | null>(front ? [['shutter', 3], ['glass', 3], ['window', 2], ['louvre', 1], ['dark', 1], ['brick', 0.8]] : [['window', 2], [null, 3], ['louvre', 1.5], ['brick', 1], ['shutter', 0.7]], list.length, 1 + (s.c.cell % 5), s.chain(21));
  const openings = list.flatMap(([a, b], i) => {
    const fill = fills[i];
    if (!fill) return [];
    const inset = 0.24 + 0.12 * s.q(127);
    if (fill === 'shutter') return [opening(a + inset, b - inset, 0, 2.5, fill)];
    if (fill === 'window' || fill === 'louvre' || fill === 'brick') return [opening(a + (b - a) * 0.22, b - (b - a) * 0.22, 0.9, 2.3, fill)];
    return [opening(a + inset, b - inset, fill === 'dark' ? 0.02 : 0.42, 2.7, fill)];
  });
  return { openings, columns: front && s.q(128) < 0.6 ? posts(s, list, 0.34) : [] };
}

const FRONTS = { gallery, glass, grid, panels, loggia, ribbon, frame: skeleton, boxes };

const FEATURES: Record<Aspect, Choices<Feature['kind'] | null>> = {
  front: [[null, 5], ['escape', 1.2], ['scaffold', 2], ['riser', 1.4], ['lift', 0.7]],
  side: [[null, 2.4], ['mural', 1.1], ['number', 1.5], ['escape', 2], ['riser', 2], ['scaffold', 1.2], ['lift', 0.8]],
  rear: [['escape', 3], ['riser', 3], ['shaft', 3], ['lift', 1.2]],
};

/** What runs up this wall over several storeys. */
function features(s: Site, aspect: Aspect): Feature[] {
  const { building: b, wall } = s.c;
  const kind = choose(FEATURES[aspect], s.f(30));
  if (!kind || s.w < 2.4) return [];
  const whole = { from: b.from, to: b.to };
  const span =
    kind === 'escape' ? spanOf(b, s.level, 12 + wall.edge, 0.85, 3, 9) : kind === 'scaffold' ? spanOf(b, s.level, 16 + wall.edge, 0.35, 2, 4) : kind === 'mural' ? spanOf(b, s.level, 20 + wall.edge, 0.4, 3, 4) : kind === 'number' ? spanOf(b, s.level, 24 + wall.edge, 0.3, 2, 3) : whole;
  if (!span || (span.from === 1 && kind !== 'riser' && kind !== 'lift')) return [];
  if (b.to - b.from < 3 && kind !== 'riser') return [];
  const wide = { escape: 4.1, scaffold: s.w, mural: MURAL * (span.to - span.from + 1) * s.h, number: 1.5 + 0.9 * s.f(33), riser: 0.7, lift: 1.7, shaft: 0.9 + 0.6 * s.f(31) }[kind];
  const [near, far] = clearSpan(s.c, kind === 'escape' ? 1.2 : kind === 'lift' ? 1.6 : 0.3, 0.2);
  if (kind === 'scaffold') return s.free && s.w > 3 ? [{ kind, x0: s.near, x1: s.far, ...span }] : [];
  if (far - near < wide + (kind === 'riser' || kind === 'shaft' ? 0.6 : 0)) return [];
  if ((kind === 'escape' || kind === 'lift') && (s.c.opposite < 4 || (s.level > 1 && s.c.wall.walkOut))) return [];
  const t = kind === 'riser' ? (s.f(32) < 0.5 ? 0.04 : 0.96) : s.f(32);
  const x0 = near + (far - near - wide) * t;
  return [{ kind, x0, x1: x0 + wide, from: span.from, to: span.to }];
}

const ACTS: Choices<Act> = [['box', 4], ['cage', 2.4], ['awning', 2], ['ac', 2.6], ['laundry', 1.8], ['shelf', 2], ['paint', 1.8], ['dish', 0.4], ['grille', 1.6], ['blind', 2]];

/** Everything about one storey of one wall. */
export function planStorey(c: WallCtx): Storey {
  const k = lookFor(c);
  const { building: b, wall, level, w, h } = c;
  const e = wall.edge;
  const z = zoneOf(b, level);
  const [near, far] = clearSpan(c, 1.35, 0.16);
  const s: Site = {
    c, k, z, w, h, level, near, far,
    free: c.opposite > 4.4 && !wall.walkOut && level > 1 && c.rise < 0.3 && far - near > 1.4,
    q: b.rnd,
    v: (n) => hash(b.id, z.index, e, 200 + n),
    f: (n) => c.frnd(e, 200 + n),
    r: (n) => roll(c, e, level, 200 + n),
    chain: (salt) => (i, l) => roll(c, e, l, 1000 + salt * 40 + i),
  };
  const aspect = b.aspects[e]!;
  const front = aspect === 'front';
  const added = z.kind === 'top' && level > 2 && b.to - b.from > 2 && b.rnd(130) < 0.42;
  const draft: Draft = w < 1.5 ? { openings: [] } : level === 1 ? ground(s, front) : front && w > 2.6 ? (added ? ribbon : FRONTS[k.kind])(s) : plain(s, aspect === 'rear');
  const jut = added && b.rnd(134) < 0.55 ? 0.28 + 0.2 * b.rnd(135) : 0;
  const out: Storey = {
    k, zone: z, aspect,
    skin: added ? 'cladding' : z.kind === 'middle' && z.index % 2 === 0 && b.rnd(131) < 0.55 ? 'other' : 'infill',
    trays: [], boxes: [], scraps: [], features: features(s, aspect), columns: [], joints: [], fins: null, dress: null,
    slab: slabOf(s), jut,
    ...draft,
  };
  settle(s, out);
  inhabit(s, out);
  mend(s, out);
  return out;
}

/** Make room for doors, for a roof leaning on the wall, and for what runs up it. */
function settle(s: Site, p: Storey): void {
  const { c, w } = s;
  const cut = (x0: number, x1: number) => {
    p.openings = p.openings.flatMap((o) => {
      if (o.x1 <= x0 || o.x0 >= x1) return [o];
      const rest = [{ ...o, x1: Math.min(o.x1, x0) }, { ...o, x0: Math.max(o.x0, x1) }].filter((r) => r.x1 - r.x0 > Math.max(0.55, (o.x1 - o.x0) * 0.55));
      return rest.slice(0, 1);
    });
  };
  if (c.rise > 0.3) {
    p.openings = p.openings.filter((o) => o.y0 > c.rise + 0.2);
    p.columns = [];
  }
  if (c.level > 1 && (c.wall.walkOut || c.rise > 0.3)) p.fins = null;
  for (const f of p.features) if (f.kind !== 'escape' && f.kind !== 'scaffold') cut(f.x0 - 0.12, f.x1 + 0.12), (p.columns = p.columns.filter((o) => o.x1 < f.x0 || o.x0 > f.x1));
  for (const f of p.features) if (f.kind !== 'shaft') p.trays = p.trays.filter((t) => t.x1 < f.x0 || t.x0 > f.x1), (p.boxes = p.boxes.filter((t) => t.x1 < f.x0 || t.x0 > f.x1));
  if (p.features.some((f) => f.kind === 'lift' || f.kind === 'escape')) p.fins = null;
  for (const f of p.features) if (f.kind === 'shaft') p.openings.push({ ...opening(f.x0, f.x1, s.level === f.from ? 0.9 : 0, s.level === f.to ? s.h - 0.7 : s.h, s.f(33) < 0.5 ? 'block' : 'louvre', 0.16), up: s.level < f.to, down: s.level > f.from });
  if (c.door) {
    const m = w / 2;
    cut(m - 0.62, m + 0.62);
    p.columns = p.columns.filter((o) => o.x1 < m - 0.6 || o.x0 > m + 0.6);
    p.openings.push(opening(m - 0.48, m + 0.48, 0, 2.12, 'door'));
  }
  // A door onto nothing was walled up long ago.
  for (const o of p.openings) if (o.fill === 'door' && c.level > 1 && !c.door && !p.trays.some((t) => t.x0 < o.x0 && t.x1 > o.x1)) Object.assign(o, { fill: 'window', y0: 0.85, y1: Math.max(o.y1, 2.1) });
  p.openings.sort((a, b) => a.x0 - b.x0 || a.y0 - b.y0);
  // Every hand that changed one left another size behind.
  p.openings.forEach((o, i) => {
    if (o.up || o.down || o.fill === 'loggia' || o.y0 < 0.1) return;
    const [wide, tall] = [o.x1 - o.x0, o.y1 - o.y0];
    const loose = o.fill === 'window' || o.fill === 'infill' ? 0.03 : 0.14;
    o.x0 += wide * loose * s.r(60 + i);
    o.x1 -= wide * loose * s.r(68 + i);
    o.y0 += tall * loose * s.r(76 + i);
    o.y1 -= tall * loose * 0.7 * s.r(84 + i);
  });
}

const SCRAPS: Choices<Scrap['kind'] | null> = [[null, 3], ['mended', 2.4], ['grille', 1.4], ['bricks', 1.6], ['box', 1], ['fan', 0.9], ['dish', 0.2]];

/** The widest stretch of wall with nothing on it, if there is any to speak of. */
function mend(s: Site, p: Storey): void {
  if (s.w < 1.5) return;
  const taken = [...p.openings.map((o) => [o.x0, o.x1]), ...p.boxes.map((o) => [o.x0, o.x1]), ...p.features.filter((f) => f.kind !== 'scaffold' && f.kind !== 'escape').map((f) => [f.x0, f.x1]), [s.w, s.w]].sort((a, b) => a[0]! - b[0]!);
  let [x, from, wide] = [0, 0, 0];
  for (const [a, b] of taken) {
    if (a! - x > wide) [from, wide] = [x, a! - x];
    x = Math.max(x, b!);
  }
  if (wide < 1.1) return;
  const bare = p.openings.length + p.boxes.length === 0;
  const kind = climb(bare ? SCRAPS.slice(1) : SCRAPS, s.level, (l) => s.chain(23)(0, l));
  if (kind) p.scraps.push({ kind, x: from + 0.5 + (wide - 1) * s.r(40), y: 0.9 + 1.3 * s.r(41) });
}

/** Who lives behind each opening. */
function inhabit(s: Site, p: Storey): void {
  const acts = tenants(ACTS, p.openings.length, s.level, 0.52, s.chain(22));
  p.openings.forEach((o, i) => {
    const act = acts[i]!;
    const [wide, tall] = [o.x1 - o.x0, o.y1 - o.y0];
    const under = p.trays.some((t) => t.x0 < o.x1 && t.x1 > o.x0);
    const clear = !p.fins && s.free && o.x0 > s.near && o.x1 < s.far && !under;
    const fits: Record<Act, boolean> = {
      box: clear && o.y0 > 0.5 && wide > 0.6,
      shelf: clear && o.y0 > 0.5,
      cage: clear && o.y0 > 0.5 && wide > 0.6 && wide < 2.2 && tall < 1.9,
      awning: clear && o.y1 < s.h - 0.35 && wide < 3,
      ac: clear && o.y0 > 0.85,
      dish: clear && o.x1 < s.w - 1,
      laundry: clear && wide > 0.9 && o.y1 > 1.8 && !o.up,
      grille: !o.up && !o.down && tall < 2 && o.deep < 0.5,
      blind: !o.up && !o.down && o.deep < 0.5 && o.y1 > 1.8,
      paint: !p.fins && !o.up && !o.down && o.deep < 0.5 && tall < 1.9,
    };
    if (act && fits[act] && o.fill !== 'door' && o.fill !== 'shutter' && s.level > 1) o.act = act;
  });
}

/** The same, in short. */
export const pieces = (p: Storey, level: number): Piece[] => [
  ...p.openings.map((o) => ({ what: `${o.fill} ${o.act ?? ''}`, x0: o.x0, x1: o.x1, y0: o.y0, y1: o.y1 })),
  ...p.trays.map((t) => ({ what: `tray ${t.use}`, x0: t.x0, x1: t.x1, y0: 0, y1: t.reach })),
  ...p.boxes.map((t) => ({ what: `box ${t.front}`, x0: t.x0, x1: t.x1, y0: t.y0, y1: t.y1 })),
  ...p.scraps.map((o) => ({ what: o.kind, x0: o.x, x1: o.x, y0: o.y, y1: o.y })),
  // Every storey of a mural shows another part of it.
  ...p.features.map((f) => ({ what: f.kind === 'mural' || f.kind === 'number' ? `${f.kind} ${level - f.from}` : f.kind, x0: f.x0, x1: f.x1, y0: 0, y1: 0 })),
  ...(p.dress ? [{ what: p.dress, x0: 0, x1: 1, y0: 0, y1: 0 }] : []),
];
