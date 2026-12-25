import { hash } from '../../../../model';
import type { WallCtx } from '../../context';
import { type Aspect, type Building, type Choices, choose, clearSpan, climb, type Extra, leadOf, MURAL, type Piece, spanOf, tenants, weave, type Zone, zoneOf } from '../common';
import { type Look, lookFor } from './look';

/** What stands in an opening. `slot`: glass running on into other storeys. `screen`: pierced block. `loggia`: a room open to the air. */
export type Fill = 'sash' | 'slot' | 'round' | 'bath' | 'blocks' | 'bricked' | 'boarded' | 'louvre' | 'screen' | 'sheet' | 'doors' | 'door' | 'loggia';
export interface Unit {
  fill: Fill;
  u0: number;
  u1: number;
  y0: number;
  y1: number;
  deep: number;
  /** Reach of its own eyebrow, 0 for none. */
  brow: number;
  act: Extra | 'box' | null;
  up?: boolean;
  down?: boolean;
  /** Part of a shaft closed with something else. */
  mended?: { with: 'boards' | 'bricks' | 'vent' | 'render'; y0: number; y1: number };
}
export type Front = 'solid' | 'pipe' | 'glass' | 'bars';
export interface Balcony {
  u0: number;
  u1: number;
  reach: number;
  /** Radius of its corners. */
  round: number;
  front: Front;
  use: 'open' | 'glazed' | 'laundry' | 'plants' | 'boxed';
  /** Follows the wall, round its corner too. */
  along: boolean;
}
/** Rounded bay standing out of the wall. */
export interface Bow {
  x0: number;
  x1: number;
  reach: number;
  round: number;
  /** Panes across its front. */
  panes: number;
  sill: number;
  head: number;
  /** What the tenants did to it. */
  state: 'glass' | 'boarded' | 'blocks' | 'frosted' | 'shaded' | 'lifted';
  up: boolean;
  down: boolean;
}
export interface Feature {
  kind: 'stairs' | 'blade' | 'led' | 'escape' | 'scaffold' | 'mural' | 'name' | 'riser';
  x0: number;
  x1: number;
  from: number;
  to: number;
}
export interface Scrap {
  kind: 'grille' | 'mended' | 'bricks' | 'box' | 'vent' | 'plaque';
  x: number;
  y: number;
}
export interface Storey {
  k: Look;
  zone: Zone;
  aspect: Aspect;
  skin: 'body' | 'panel';
  units: Unit[];
  balconies: Balcony[];
  bows: Bow[];
  features: Feature[];
  scraps: Scrap[];
  /** Eyebrow along the wall, broken off outside its parts. */
  brow: { y: number; reach: number; parts: [number, number][] } | null;
  /** Upright ribs. */
  ribs: { x: number; half: number; out: number }[];
  /** Raised lines round the building. */
  lines: { y: number; tall: number; out: number }[];
  /** Fluted or tiled fields. */
  fields: { x0: number; x1: number; y0: number; y1: number; kind: 'flutes' | 'tiles' }[];
}

/** Stretch of wall for windows: the curve starts at `arc`, the straight run at `a`. */
export interface Span {
  a: number;
  b: number;
  arc: number;
}

interface Site {
  c: WallCtx;
  k: Look;
  z: Zone;
  level: number;
  w: number;
  h: number;
  a: number;
  b: number;
  /** Where windows may start: on the curve if there is one. */
  arc: number;
  near: number;
  far: number;
  free: boolean;
  q(n: number): number;
  v(n: number): number;
  f(n: number): number;
  r(n: number): number;
  chain(salt: number): (i: number, l: number) => number;
}
type Bay = readonly [number, number];
type Draft = Pick<Storey, 'units'> & Partial<Storey>;

const RHYTHMS = [[1], [1, 0.6], [0.6, 1], [0.55, 1, 0.55], [1.4, 1], [0.5, 1.2, 0.8], [1, 1, 0.45]] as const;
function bays(s: Site, target: number, salt: number, from = s.a, to = s.b): Bay[] {
  const n = Math.max(1, Math.min(7, Math.round((to - from) / target)));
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

const unit = (fill: Fill, u0: number, u1: number, y0: number, y1: number, brow = 0): Unit => ({
  fill, u0, u1, y0, y1, brow, act: null,
  deep: { sash: 0.2, slot: 0.24, round: 0.2, bath: 0.2, blocks: 0.12, bricked: 0.06, boarded: 0.14, louvre: 0.16, screen: 0.26, sheet: 0.2, doors: 0.2, door: 0.2, loggia: 1.1 }[fill],
});

const REPAIRS: Choices<Fill> = [['boarded', 1.4], ['bricked', 2], ['louvre', 1.6], ['blocks', 1.6], ['bath', 1.6], ['sheet', 0.8]];
const altered = (s: Site, n: number, share: number, salt: number, built: Fill = 'sash', repairs = REPAIRS): Fill[] => tenants(repairs, n, s.level, share, s.chain(salt)).map((f) => f ?? built);

/** Long steel windows, each pane at some time replaced by another hand. */
function ribbon(s: Site): Draft {
  const low = 0.7 + 0.4 * s.v(1);
  const high = low + 1.1 + 0.6 * s.v(2);
  const from = s.arc < s.a - 0.4 && s.v(3) < 0.75 ? s.arc : s.a;
  const pier = 0.1 + 0.4 * s.v(4) ** 2;
  const panes = bays(s, 1.1 + 1.3 * s.v(5), 6, from, s.b);
  const fills = altered(s, panes.length, 0.34, 1);
  const units = panes.map(([a, b], i) => unit(fills[i]!, a + pier / 2, b - pier / 2, low, high));
  const y = high + 0.12;
  const reach = 0.3 + 0.4 * s.q(20);
  const m = from + (s.b - from) * (0.3 + 0.4 * s.r(1));
  const parts = climb<[number, number][]>([[[[0, s.w]], 4], [[[0, m]], 1.4], [[[m, s.w]], 1.4], [[], 1.2]], s.level, (l) => s.chain(2)(0, l));
  return { units, brow: parts.length ? { y, reach, parts: parts.map(([p, q]) => [p === 0 ? -9 : m, q === s.w ? 99 : m]) } : null, lines: s.v(7) < 0.5 ? [0.16, 0.3, 0.44].map((q) => ({ y: q, tall: 0.05, out: 0.03 })) : [] };
}

/** Tall slots, each running through storeys of its own, between ribs that go on. */
function slots(s: Site): Draft {
  const list = bays(s, 1.2 + 0.7 * s.q(20), 0);
  const units: Unit[] = [];
  const short = altered(s, list.length, 0.55, 3, 'round', [['sash', 2], ['louvre', 1.4], ['bricked', 1], ['bath', 1.4], ['blocks', 1]]);
  list.forEach(([a, b], i) => {
    const m = (a + b) / 2;
    const half = Math.min(0.55, (b - a) * (0.22 + 0.12 * s.q(21)));
    const span = spanOf(s.c.building, s.level, 40 + s.c.wall.edge * 8 + i, 0.8, 2, 5);
    if (span) {
      const [up, down] = [s.level < span.to, s.level > span.from];
      units.push({ ...unit('slot', m - half, m + half, down ? 0 : 0.5 + 0.3 * s.q(22), up ? s.h : 2.6 + 0.2 * s.q(23)), up, down });
    } else if (short[i] === 'round') units.push(unit('round', m - Math.min(0.36, half), m + Math.min(0.36, half), 1.35, 1.35 + 2 * Math.min(0.36, half)));
    else units.push(unit(short[i]!, m - half, m + half, 1.1 + 0.4 * s.r(10 + i), 2.4));
  });
  const out = 0.16 + 0.3 * s.q(24);
  const every = s.v(8) < 0.5 ? 1 : 2;
  return { units, ribs: list.slice(1).flatMap(([a], i) => (i % every ? [] : [{ x: a, half: 0.05 + 0.08 * s.q(25), out }])) };
}

/** Casements in twos and ones, wide and narrow, some with an eyebrow each. */
function pairs(s: Site): Draft {
  const list = bays(s, 2 + 1 * s.q(20), 0);
  const forms = weave(s.v(9) < 0.5 ? ([['twin', 4], ['one', 3], ['wide', 2], ['tall', 2], ['round', 0.8], ['none', 0.7]] as const) : ([['one', 4], ['tall', 3], ['twin', 2], ['wide', 1], ['none', 1]] as const), list.length, s.level, s.chain(4));
  const fills = altered(s, list.length * 2, 0.28, 5);
  const units: Unit[] = [];
  const balconies: Balcony[] = [];
  const brow = s.q(21) < 0.7 ? 0.28 + 0.25 * s.q(22) : 0;
  const [low, high] = [0.8 + 0.3 * s.v(10), 2.2 + 0.4 * s.v(11)];
  list.forEach(([a, b], i) => {
    const room = b - a - 0.4;
    const m = (a + b) / 2 + (s.r(20 + i) - 0.5) * 0.3 * Math.max(0, room - 1.2);
    const half = Math.min(room / 2, 0.42 + 0.2 * s.q(23));
    const own = s.chain(6)(i, s.level) < 0.75 ? brow : 0;
    switch (forms[i]) {
      case 'twin': {
        const each = Math.min(0.95, room / 2 - 0.08);
        if (each > 0.45) units.push(unit(fills[i * 2]!, m - each - 0.07, m - 0.07, low, high, own), unit(fills[i * 2 + 1]!, m + 0.07, m + each + 0.07, low, high, own));
        else units.push(unit(fills[i * 2]!, m - half, m + half, low, high, own));
        break;
      }
      case 'one':
        units.push(unit(fills[i * 2]!, m - half, m + half, low, high, own));
        break;
      case 'wide':
        units.push(unit(fills[i * 2]!, m - Math.min(1.1, room / 2), m + Math.min(1.1, room / 2), low + 0.25, high - 0.1, own));
        break;
      case 'tall':
        units.push(unit('doors', m - half, m + half, 0.04, high, own));
        if (s.free && m - half - 0.2 > s.near && m + half + 0.2 < s.far) balconies.push({ u0: m - half - 0.2, u1: m + half + 0.2, reach: 0.4 + 0.35 * s.q(24), round: 0.2, front: s.q(25) < 0.6 ? 'bars' : 'pipe', use: s.r(30 + i) < 0.4 ? 'plants' : 'open', along: false });
        else units[units.length - 1] = unit('sash', m - half, m + half, 0.5, high, own);
        break;
      case 'round':
        units.push(unit('round', m - 0.38, m + 0.38, 1.3, 2.06));
    }
  });
  return { units, balconies };
}

const USES: Choices<Balcony['use']> = [['open', 3], ['plants', 2], ['glazed', 1.8], ['laundry', 1.8], ['boxed', 1.1]];

/** Balconies the length of the house, on some storeys round its corner, on others only half of it. */
function decks(s: Site): Draft {
  const list = bays(s, 2.2 + 1.2 * s.q(20), 1);
  const fills = altered(s, list.length, 0.36, 7);
  const top = 2.1 + 0.3 * s.q(21);
  const m = s.a + (s.b - s.a) * (0.38 + 0.24 * s.v(12));
  const run = s.free ? climb([['all', 4], ['left', 2.4], ['right', 2.4], ['none', 1.2]] as const, s.level, (l) => s.chain(8)(0, l)) : 'none';
  const [u0, u1] = { all: [s.arc < s.a - 0.4 ? -9 : s.near, s.far], left: [s.arc < s.a - 0.4 ? -9 : s.near, m], right: [m, s.far], none: [0, 0] }[run] as [number, number];
  const uses = weave(USES, 1, s.level, s.chain(9));
  const units = list.flatMap(([a, b], i) => {
    const wide = b - a;
    const on = (a + b) / 2 > u0 && (a + b) / 2 < u1;
    if (!on) return [unit(fills[i]!, a + wide * 0.2, b - wide * 0.2, 0.85, top + 0.15)];
    const half = Math.min(wide * 0.36, 0.95);
    const x = (a + b) / 2 + (s.r(40 + i) - 0.5) * (wide - 2 * half - 0.2) * 0.8;
    return [unit(s.chain(10)(i, s.level) < 0.7 ? 'doors' : fills[i] === 'sash' ? 'door' : fills[i]!, x - half, x + half, 0.04, top)];
  });
  const balconies: Balcony[] = u1 - u0 > 1 ? [{ u0, u1, reach: 0.95 + 0.4 * s.q(22), round: 0.3 + 0.6 * s.q(23), front: s.q(24) < 0.45 ? 'solid' : s.q(24) < 0.7 ? 'pipe' : s.q(24) < 0.85 ? 'bars' : 'glass', use: run === 'all' && uses[0] === 'glazed' ? 'open' : uses[0]!, along: run === 'all' || (run === 'left' && u0 < 0) }] : [];
  return { units, balconies, lines: [{ y: s.h - 0.2, tall: 0.12, out: 0.05 }] };
}

const STATES: Choices<Bow['state']> = [['glass', 3], ['boarded', 1], ['blocks', 1], ['frosted', 1], ['shaded', 1.6], ['lifted', 1.6]];
/** Rounded bays standing on one another for some storeys, the wall beside them nearly bare. */
function bows(s: Site): Draft {
  const units: Unit[] = [];
  const list: Bow[] = [];
  const n = s.w > 6.2 ? 2 : 1;
  const reach = 0.65 + 0.4 * s.q(20);
  for (let i = 0; i < n; i++) {
    const wide = Math.min((s.far - s.near) / n - 0.5, 1.9 + 1.2 * s.q(21 + i));
    const [lo, hi] = [s.near + ((s.far - s.near) * i) / n, s.near + ((s.far - s.near) * (i + 1)) / n];
    const x = lo + 0.2 + (hi - lo - 0.4 - wide) * s.q(23 + i);
    const span = spanOf(s.c.building, s.level, 60 + i, 0.72, 2, 6);
    if (span && s.free && wide > 1.5) {
      const [up, down] = [s.level < span.to, s.level > span.from];
      list.push({ x0: x, x1: x + wide, reach, round: Math.min(wide / 2 - 0.1, reach * (0.6 + 0.35 * s.q(25))), panes: 1 + Math.round(wide / 1.1), sill: 0.65 + 0.3 * s.v(13) + 0.12 * s.r(50 + i), head: 2.25 + 0.4 * s.v(14) + 0.1 * s.r(52 + i), state: weave(STATES, n, s.level, s.chain(25))[i]!, up, down });
      units.push(unit('doors', x + 0.3, x + wide - 0.3, 0.05, 2.2));
    } else {
      const fill = altered(s, n, 0.5, 11)[i]!;
      units.push(unit(fill, x + wide * 0.2, x + wide * 0.8, 0.9, 2.3, s.q(26) < 0.5 ? 0.35 : 0));
    }
  }
  const taken = [...units].sort((p, q) => p.u0 - q.u0);
  const small = weave<Fill | null>([['bath', 3], ['round', 1.6], [null, 2.6], ['louvre', 1], ['blocks', 1]], 3, s.level, s.chain(12));
  let x = s.a;
  [...taken.map((o) => [o.u0 - 0.5, o.u1 + 0.5] as const), [s.b, s.b] as const].forEach(([a, b], i) => {
    const fill = small[i % 3];
    if (a - x > 1 && fill) {
      const m = x + 0.45 + (a - x - 0.9) * s.v(15 + i);
      units.push(fill === 'round' ? unit('round', m - 0.32, m + 0.32, 1.4, 2.04) : unit(fill, m - 0.3, m + 0.3, 1.3 + 0.2 * s.r(54 + i), 2.2));
    }
    x = Math.max(x, b);
  });
  return { units, bows: list };
}

/** Hardly a window: fluted fields, a few portholes, slits of glass block. The sign does the talking. */
function blind(s: Site): Draft {
  const units: Unit[] = [];
  const slit = s.a + (s.b - s.a) * (s.q(20) < 0.5 ? 0.14 : 0.86);
  const span = spanOf(s.c.building, s.level, 70, 0.7, 3, 6);
  if (span && s.b - s.a > 2.4) {
    const [up, down] = [s.level < span.to, s.level > span.from];
    const half = 0.24 + 0.2 * s.q(21);
    units.push({ ...unit(s.q(22) < 0.6 ? 'blocks' : 'slot', slit - half, slit + half, down ? 0 : 0.7, up ? s.h : 2.5), up, down });
  }
  const form = climb([['holes', 3], ['field', 3], ['strip', 2], ['bare', 1.4], ['pair', 1.6]] as const, s.level, (l) => s.chain(13)(0, l));
  const [a, b] = s.q(20) < 0.5 ? [s.a + 1 + (s.b - s.a) * 0.14, s.b] : [s.a, s.b - 1 - (s.b - s.a) * 0.14];
  const fields: Storey['fields'] = [];
  if (b - a > 1) {
    if (form === 'holes') {
      const n = Math.max(1, Math.min(4, Math.floor((b - a) / 0.95)));
      const r = 0.24 + 0.12 * s.r(60);
      const from = a + (b - a - n * 0.95) * s.r(61);
      for (let i = 0; i < n; i++) units.push(unit('round', from + i * 0.95 + 0.47 - r, from + i * 0.95 + 0.47 + r, 1 + i * 0.28, 1 + i * 0.28 + 2 * r));
    } else if (form === 'strip') units.push(unit('louvre', a + 0.1, a + (b - a) * (0.4 + 0.5 * s.r(62)), 2.1, 2.75));
    else if (form === 'pair') {
      const m = a + (b - a) * (0.25 + 0.5 * s.r(63));
      units.push(unit(altered(s, 1, 0.5, 14)[0]!, m - 0.5, m + 0.5, 1, 2.3, 0.35));
    }
    if (form !== 'pair' && form !== 'strip' && s.v(16) < 0.75) fields.push({ x0: a, x1: b, y0: form === 'holes' ? 0 : 0.2 + 0.5 * s.r(64), y1: form === 'holes' ? 0.7 : s.h - 0.3, kind: s.q(23) < 0.6 ? 'flutes' : 'tiles' });
  }
  return { units, fields };
}

/** Screens of pierced block before stairs and kitchens, open rooms between them. */
function screens(s: Site): Draft {
  const list = bays(s, 2 + 0.9 * s.q(20), 0);
  const tall = Math.floor(s.q(21) * list.length);
  const fills = weave<Fill>([['screen', 3], ['loggia', 3], ['sash', 3], ['louvre', 1], ['blocks', 1], ['bricked', 0.6]], list.length, s.level, s.chain(15));
  const [low, head] = [0.25 + 0.5 * s.v(17), 2.5 + 0.4 * s.v(18)];
  const units = list.flatMap(([a, b], i): Unit[] => {
    const inset = 0.12 + 0.14 * s.q(22);
    const span = i === tall ? spanOf(s.c.building, s.level, 80, 0.75, 2, 6) : null;
    if (span) return [{ ...unit('screen', a + inset, b - inset, s.level > span.from ? 0 : low, s.level < span.to ? s.h : head), up: s.level < span.to, down: s.level > span.from }];
    if (fills[i] === 'loggia') {
      const [x0, x1] = [Math.max(1.3, a + inset), Math.min(s.w - 0.5, b - inset)];
      return s.free && x1 - x0 > 1.1 ? [unit('loggia', x0, x1, 0.03, head)] : [unit('sash', a + inset, b - inset, 0.8, head - 0.2)];
    }
    if (fills[i] === 'screen') return [unit('screen', a + inset, b - inset, low, head)];
    const wide = b - a;
    return [unit(fills[i]!, a + wide * (0.16 + 0.1 * s.r(70 + i)), b - wide * 0.2, 0.9, 2.35)];
  });
  return { units, lines: s.q(23) < 0.5 ? [{ y: s.h - 0.26, tall: 0.2, out: 0.09 }] : [] };
}

/** A room, a door, a balcony: hotel storeys, shifted against one another, since then sold off one by one. */
function cabins(s: Site): Draft {
  const list = bays(s, 2.7 + 0.8 * s.q(20), 1);
  const shift = climb([[0, 3], [0.35, 2], [-0.35, 2]] as const, s.level, (l) => s.chain(16)(0, l));
  const uses = weave<Balcony['use'] | null>([...USES, [null, 2.2]], list.length, s.level, s.chain(17));
  const units: Unit[] = [];
  const balconies: Balcony[] = [];
  const solid: Front = s.q(21) < 0.4 ? 'solid' : s.q(21) < 0.75 ? 'pipe' : 'glass';
  list.forEach(([a, b], i) => {
    const half = Math.min(1.45, (b - a) / 2 - 0.12);
    const m = Math.max(s.near + half, Math.min(s.far - half, (a + b) / 2 + shift * ((b - a) / 2 - half + 0.15)));
    const use = s.free && m - half >= s.near - 0.01 && half > 0.7 ? uses[i] : null;
    if (!use) {
      units.push(unit(altered(s, list.length, 0.4, 18)[i]!, a + (b - a) * 0.22, b - (b - a) * 0.24, 0.85, 2.3, 0.3));
      return;
    }
    units.push(unit('doors', m - half * 0.72, m + half * 0.55, 0.04, 2.15 + 0.15 * s.q(22)));
    balconies.push({ u0: m - half, u1: m + half, reach: 0.85 + 0.4 * s.q(23), round: 0.15 + (half - 0.2) * s.q(24), front: solid, use, along: false });
  });
  return { units, balconies };
}

/** Flank or back: small windows for bathrooms and landings, and long stretches of nothing. */
function plain(s: Site, rear: boolean): Draft {
  const room = s.b - s.a;
  const n = room < 3 ? 1 : room < 6 || s.f(1) < 0.4 ? 2 : 3;
  const fills = weave<Fill | null>([['sash', rear ? 4 : 3.4], ['bath', rear ? 3 : 2], [null, rear ? 1.6 : 3], ['round', 0.8], ['louvre', 1], ['bricked', 1], ['blocks', rear ? 1.4 : 0.5], ['boarded', 0.7]], n, s.level, s.chain(19));
  const units = fills.flatMap((fill, i): Unit[] => {
    if (!fill) return [];
    const half = fill === 'sash' || fill === 'bricked' || fill === 'boarded' ? 0.36 + 0.24 * s.f(4 + i) + 0.16 * s.r(130 + i) : 0.24 + 0.1 * s.f(4 + i) + 0.08 * s.r(130 + i);
    const m = s.a + half + (room - 2 * half) * ((i + 0.12 + 0.6 * s.f(10 + i) + 0.16 * s.r(134 + i)) / n);
    if (fill === 'round') return [unit('round', m - 0.33, m + 0.33, 1.35, 2.01)];
    const y = half < 0.4 ? 1.35 : 0.9;
    return [unit(fill, m - half, m + half, y, half < 0.4 ? 2.15 : 2.3, s.f(13) < 0.3 && !rear ? 0.3 : 0)];
  });
  return { units };
}

/** Set on top later: a room of glass under a deep eyebrow. */
function penthouse(s: Site): Draft {
  const from = s.arc < s.a - 0.4 ? s.arc : s.a;
  const list = bays(s, 1.5 + 0.8 * s.q(26), 20, from, s.b);
  const fills = altered(s, list.length, 0.35, 21, 'sash', [['sheet', 1], ['boarded', 1], ['louvre', 1.4], ['bricked', 1.4], ['blocks', 1]]);
  return { units: list.map(([a, b], i) => unit(fills[i]!, a + 0.04, b - 0.04, 0.4, 2.55)), brow: { y: 2.72, reach: 0.7 + 0.4 * s.q(27), parts: [[-9, 99]] } };
}

/** A wall that is little more than the curve at its corner. */
function turret(s: Site): Draft {
  const list = bays(s, 0.9 + 0.9 * s.v(21), 22, s.arc, s.b);
  const fills = weave<Fill | null>([['sash', 4], ['blocks', 1.6], ['bath', 1.2], [null, 1.6], ['bricked', 1], ['louvre', 0.8]], list.length, s.level, s.chain(24));
  const [low, high] = [0.6 + 0.6 * s.v(23), 2 + 0.6 * s.v(24)];
  return { units: list.flatMap(([a, b], i) => (fills[i] ? [unit(fills[i]!, a + 0.08, b - 0.08, low, high)] : [])) };
}

const FRONTS = { ribbon, slots, pairs, decks, bows, blind, screens, cabins };

const FEATURES: Record<Aspect, Choices<Exclude<Feature['kind'], 'blade' | 'led'> | null>> = {
  front: [[null, 5], ['stairs', 2.4], ['scaffold', 1]],
  side: [[null, 3], ['mural', 1], ['name', 1.6], ['escape', 2], ['stairs', 1.4], ['riser', 1.4], ['scaffold', 0.8]],
  rear: [['riser', 3], ['escape', 3], ['stairs', 1.6], [null, 0.6]],
};

/** Whether the name of the house runs down its front. */
export const named = (b: Building, k: Look): boolean => b.to - b.from > 3 && !lined(b, k) && b.rnd(740) < (k.kind === 'blind' ? 0.95 : 0.3);
/** Whether a casino has hung a wall of LEDs there instead. */
export const lined = (b: Building, k: Look): boolean => k.kind === 'blind' && b.to - b.from > 2 && b.rnd(744) < 0.42;

/** A letter a storey, high up. */
const nameSpan = (b: Building, k: Look): { from: number; to: number } | null => {
  const to = b.to - Math.floor(2 * b.rnd(749));
  const from = to - k.name.length + 1;
  return from > 2 ? { from, to } : null;
};

function features(s: Site, aspect: Aspect): Feature[] {
  const { building: b, wall } = s.c;
  const e = wall.edge;
  const tall = b.to - b.from + 1;
  const main = aspect === 'front' && b.aspects.indexOf('front') === e && s.c.cell === leadOf(s.c.town.grid, s.c.cell);
  if (main && lined(b, s.k) && s.c.opposite > 6) {
    const [near, far] = [Math.max(s.near, s.a), Math.min(s.far, s.b)];
    const wide = Math.min(far - near, 2.4 + 2.2 * b.rnd(745));
    const from = 2 + Math.floor(b.rnd(746) * Math.max(1, Math.min(4, b.to - b.from - 2)));
    const to = Math.min(b.to, from + 1 + Math.floor(3 * b.rnd(747)));
    if (wide > 2 && s.level >= from && s.level <= to) {
      const x0 = near + (far - near - wide) * b.rnd(748);
      return [{ kind: 'led', x0, x1: x0 + wide, from, to }];
    }
  }
  if (main && named(b, s.k)) {
    // The name of the house, read from top to bottom.
    const wide = 0.95;
    const [near, far] = [Math.max(s.near, s.a), Math.min(s.far, s.b)];
    if (far - near > 2.4) {
      const x0 = near + (far - near - wide) * (b.rnd(741) < 0.5 ? 0.06 + 0.2 * b.rnd(742) : 0.94 - 0.2 * b.rnd(742));
      const from = Math.max(b.from + 1, b.to - 2 - Math.floor(3 * b.rnd(743)));
      return s.level >= from ? [{ kind: 'blade', x0, x1: x0 + wide, from, to: b.to }] : [];
    }
  }
  const kind = choose(FEATURES[aspect], s.f(30));
  if (!kind || s.b - s.a < 2.4 || tall < 3 || s.level < 2) return [];
  const span = kind === 'escape' ? spanOf(b, s.level, 12 + e, 0.85, 3, 9) : kind === 'scaffold' ? spanOf(b, s.level, 16 + e, 0.35, 2, 4) : kind === 'mural' ? spanOf(b, s.level, 20 + e, 0.4, 3, 4) : kind === 'name' ? nameSpan(b, s.k) : { from: Math.max(2, b.from), to: b.to };
  if (!span || span.from < 2) return [];
  const wide = { escape: 4.1, scaffold: 0, mural: MURAL * (span.to - span.from + 1) * s.h, name: 1.4 + 0.7 * s.f(33), riser: 0.7, stairs: 0.9 + 0.8 * s.f(31) }[kind];
  const [n0, f0] = clearSpan(s.c, kind === 'escape' ? 1.2 : 0.4, 0.2);
  const [near, far] = [Math.max(n0, s.a - 0.15), Math.min(f0, s.b + 0.15)];
  if (kind === 'scaffold') return s.free && far - near > 3 ? [{ kind, x0: near, x1: far, ...span }] : [];
  if (far - near < wide + (kind === 'escape' || kind === 'mural' ? 0 : 0.7) || (kind === 'escape' && !s.free)) return [];
  const x0 = near + (far - near - wide) * (kind === 'riser' ? (s.f(32) < 0.5 ? 0.03 : 0.97) : s.f(32));
  return [{ kind, x0, x1: x0 + wide, from: span.from, to: span.to }];
}

const ACTS: Choices<Extra | 'box'> = [['ac', 3], ['awning', 3], ['blind', 2], ['cage', 1.8], ['grille', 1.6], ['laundry', 1.8], ['box', 1.6], ['paint', 1.8], ['dish', 0.4]];

/** Everything about one storey of one wall above the street. */
export function planStorey(c: WallCtx, { a, b, arc }: Span): Storey {
  const k = lookFor(c);
  const { building, wall, level, w, h } = c;
  const e = wall.edge;
  const z = zoneOf(building, level);
  const [near, far] = clearSpan(c, 1.3, 0.2);
  const s: Site = {
    c, k, z, level, w, h, a, b, arc,
    near: Math.max(near, arc < a - 0.4 ? a : 0), far: Math.min(far, b + 0.1),
    free: c.opposite > 4.4 && !wall.walkOut && level > 1 && c.rise < 0.1 && far - near > 1.4,
    q: (n) => k.rnd(n),
    v: (n) => hash(building.id, z.index, e, 400 + n),
    f: (n) => c.frnd(e, 400 + n),
    r: (n) => hash(c.cell * 4 + e, level, 400 + n, 61),
    chain: (salt) => (i, l) => hash(c.cell * 4 + e, l, 3000 + salt * 40 + i, 61),
  };
  const aspect = building.aspects[e]!;
  const tall = building.to - building.from + 1;
  const added = z.kind === 'top' && level > 2 && tall > 2 && k.rnd(50) < 0.45;
  const draft: Draft = b - a < 1.3 ? (arc < a - 0.4 ? turret(s) : { units: [] }) : aspect === 'front' && w > 2.6 && c.opposite > 3 ? (added ? penthouse : FRONTS[k.kind])(s) : plain(s, aspect === 'rear');
  const out: Storey = {
    k, zone: z, aspect,
    skin: added || (z.kind === 'middle' && z.index % 2 === 0 && k.rnd(51) < 0.5) ? 'panel' : 'body',
    balconies: [], bows: [], features: features(s, aspect), scraps: [], brow: null, ribs: [], lines: [], fields: [],
    ...draft,
  };
  if (level === z.to && level < building.to && k.rnd(52) < 0.6) out.lines = [...out.lines, { y: h - 0.24, tall: 0.24, out: 0.12 + 0.14 * k.rnd(53) }];
  settle(s, out);
  inhabit(s, out);
  mend(s, out);
  return out;
}

/** Make room for doors, leaning roofs and whatever runs up the wall. */
function settle(s: Site, p: Storey): void {
  const { c } = s;
  const cut = (x0: number, x1: number) => {
    p.units = p.units.flatMap((o) => {
      if (o.u1 <= x0 || o.u0 >= x1) return [o];
      if (o.fill === 'round') return [];
      return [{ ...o, u1: Math.min(o.u1, x0) }, { ...o, u0: Math.max(o.u0, x1) }].filter((r) => r.u1 - r.u0 > Math.max(0.5, (o.u1 - o.u0) * 0.5)).slice(0, 1);
    });
    p.fields = p.fields.flatMap((o) => (o.x1 <= x0 || o.x0 >= x1 ? [o] : [{ ...o, x1: x0 }, { ...o, x0: x1 }].filter((r) => r.x1 - r.x0 > 0.8)));
    p.ribs = p.ribs.filter((o) => o.x < x0 - 0.1 || o.x > x1 + 0.1);
  };
  const block = (x0: number, x1: number) => {
    p.balconies = p.balconies.flatMap((o) => {
      if (o.u1 <= x0 || o.u0 >= x1) return [o];
      const rest = [{ ...o, u1: Math.min(o.u1, x0) }, { ...o, u0: Math.max(o.u0, x1), along: false }].filter((r) => r.u1 - Math.max(r.u0, 0) > 1.2);
      return o.along || o.u1 - o.u0 > 3 ? rest : [];
    });
    p.bows = p.bows.filter((o) => o.x1 <= x0 || o.x0 >= x1);
  };
  if (c.rise > 0.1) p.units = p.units.flatMap((o) => (o.y0 > c.rise + 0.2 ? [o] : o.y1 - c.rise - 0.25 > 0.7 && o.fill !== 'round' && o.fill !== 'loggia' ? [{ ...o, y0: c.rise + 0.25, down: false }] : []));
  for (const f of p.features) {
    if (f.kind !== 'escape' && f.kind !== 'scaffold') cut(f.x0 - 0.15, f.x1 + 0.15);
    if (f.kind !== 'name') block(f.x0 - 0.1, f.x1 + 0.1);
    if (f.kind === 'stairs') p.units.push({ ...unit(s.f(33) < 0.6 ? 'blocks' : s.f(33) < 0.8 ? 'screen' : 'slot', f.x0, f.x1, s.level === f.from ? 0.4 : 0, s.level === f.to ? s.h - 0.6 : s.h), up: s.level < f.to, down: s.level > f.from });
    if (f.kind !== 'name' && f.kind !== 'riser') p.brow = p.brow && { ...p.brow, parts: p.brow.parts.flatMap(([a, b]): [number, number][] => (b <= f.x0 || a >= f.x1 ? [[a, b]] : [[a, f.x0 - 0.1], [f.x1 + 0.1, b]])) };
  }
  if (c.door) {
    const m = s.w / 2;
    cut(m - 0.7, m + 0.7);
    p.bows = [];
    p.units.push(unit('door', m - 0.48, m + 0.48, 0, 2.12));
  }
  // Doors without a balcony became windows.
  const on = (o: Unit) => p.balconies.some((t) => t.u0 < o.u0 && t.u1 > o.u1) || p.bows.some((t) => t.x0 < o.u0 && t.x1 > o.u1);
  for (const o of p.units) if ((o.fill === 'doors' || o.fill === 'door') && !(c.door && o.y0 === 0) && !on(o)) Object.assign(o, unit('sash', o.u0, o.u1, 0.85, Math.max(2.1, o.y1)));
  p.units.sort((x, y) => x.u0 - y.u0);
  // Later hands left other sizes behind.
  p.units.forEach((o, i) => {
    if (o.up || o.down || o.fill === 'round' || o.fill === 'loggia' || o.y0 < 0.1) return;
    const [wide, tall] = [o.u1 - o.u0, o.y1 - o.y0];
    const loose = o.fill === 'sash' ? 0.03 : 0.13;
    o.u0 += wide * loose * s.r(80 + i);
    o.u1 -= wide * loose * s.r(90 + i);
    o.y0 += tall * loose * s.r(100 + i);
    o.y1 -= tall * loose * 0.6 * s.r(110 + i);
  });
}

const MENDS: Choices<NonNullable<Unit['mended']>['with'] | null> = [[null, 3], ['boards', 1.4], ['bricks', 1.2], ['vent', 0.8], ['render', 0.8]];
function inhabit(s: Site, p: Storey): void {
  for (const o of p.units) {
    if (!o.up && !o.down) continue;
    const by = climb(MENDS, s.level, (l) => s.chain(26)(0, l));
    const y0 = o.y0 + (o.y1 - o.y0) * 0.6 * s.r(140);
    if (by) o.mended = { with: by, y0, y1: Math.min(o.y1, y0 + 0.4 + 1.6 * s.r(141)) };
  }
  const acts = tenants(ACTS, p.units.length, s.level, p.units.length < 2 ? 0.75 : 0.46, s.chain(22));
  p.units.forEach((o, i) => {
    const act = acts[i]!;
    const [wide, tall] = [o.u1 - o.u0, o.y1 - o.y0];
    const covered = p.balconies.some((t) => t.u0 < o.u1 && t.u1 > o.u0) || p.bows.some((t) => t.x0 < o.u1 && t.x1 > o.u0);
    const flat = o.u0 >= s.a - 0.01 && !o.up && !o.down && o.deep < 0.5 && o.fill !== 'round' && o.fill !== 'door' && o.fill !== 'doors' && tall < 2.1;
    const clear = flat && s.free && !covered && o.u0 > s.near && o.u1 < s.far && !p.ribs.some((r) => r.x > o.u0 - 0.4 && r.x < o.u1 + 0.4);
    const under = p.brow?.parts.some(([a, b]) => a < o.u1 && b > o.u0) || o.brow > 0;
    const fits: Record<Extra | 'box', boolean> = {
      ac: clear && o.y0 > 0.85,
      box: clear && o.y0 > 0.5,
      cage: clear && !under && wide > 0.6 && wide < 2.2,
      awning: clear && !under && wide < 3,
      laundry: clear && !under && wide > 0.9,
      dish: clear && o.u1 < s.b - 0.9,
      paint: flat && !p.brow,
      grille: flat,
      blind: flat && o.fill === 'sash',
    };
    if (act && fits[act]) o.act = act;
  });
}

const SCRAPS: Choices<Scrap['kind'] | null> = [[null, 3], ['mended', 2.6], ['grille', 1.4], ['bricks', 1.6], ['box', 1], ['vent', 1.2], ['plaque', 0.7]];
/** Something on the widest stretch of bare wall. */
function mend(s: Site, p: Storey): void {
  if (s.b - s.a < 1.1) return;
  const taken = [...p.units.map((o) => [o.u0, o.u1]), ...p.bows.map((o) => [o.x0, o.x1]), ...p.fields.map((o) => [o.x0, o.x1]), ...p.features.filter((f) => f.kind !== 'scaffold' && f.kind !== 'escape').map((f) => [f.x0, f.x1]), [s.b, s.b]].sort((a, b) => a[0]! - b[0]!);
  let [x, from, wide] = [s.a, 0, 0];
  for (const [a, b] of taken) {
    if (a! - x > wide) [from, wide] = [x, a! - x];
    x = Math.max(x, b!);
  }
  if (wide < 1) return;
  const kind = climb(p.units.filter((o) => !o.up && !o.down).length > 1 ? SCRAPS : SCRAPS.slice(1), s.level, (l) => s.chain(23)(0, l));
  if (kind) p.scraps.push({ kind, x: from + 0.45 + (wide - 0.9) * s.r(120), y: 0.8 + 1.2 * s.r(121) });
}

export const pieces = (p: Storey, level: number): Piece[] => [
  ...p.units.map((o) => ({ what: `${o.fill} ${o.act ?? o.mended?.with ?? ''}`, x0: o.u0, x1: o.u1, y0: o.y0, y1: o.y1 })),
  ...p.balconies.map((o) => ({ what: `balcony ${o.use}`, x0: Math.max(0, o.u0), x1: Math.min(99, o.u1), y0: 0, y1: o.reach })),
  ...p.bows.map((o) => ({ what: `bow ${o.state}`, x0: o.x0, x1: o.x1, y0: o.sill, y1: o.head })),
  ...p.fields.map((o) => ({ what: o.kind, x0: o.x0, x1: o.x1, y0: o.y0, y1: o.y1 })),
  ...p.scraps.map((o) => ({ what: o.kind, x0: o.x, x1: o.x, y0: o.y, y1: o.y })),
  // Every storey of a mural or a sign shows another part of it.
  ...p.features.map((f) => ({ what: f.kind === 'mural' || f.kind === 'name' || f.kind === 'blade' || f.kind === 'led' ? `${f.kind} ${level - f.from}` : f.kind, x0: f.x0, x1: f.x1, y0: 0, y1: 0 })),
  ...(p.brow?.parts ?? []).map(([a, b]) => ({ what: 'brow', x0: Math.max(0, a), x1: Math.min(99, b), y0: p.brow!.y, y1: p.brow!.reach })),
];
