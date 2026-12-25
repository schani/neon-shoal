import { hash, TURNS } from '../../../model';
import { linear } from '../../geometry/meshWriter';
import { LETTER_INK } from './letterInk';
import { EMBLEMS, HOUSES, lettersOf, MARKS, type Page, PAGES, PRINT } from './letters';
import type { SignTag } from './signList';

/** Paints, vinyls, lamps and gases letters come in. */
export const INKS = [0xfff4e0, 0xff2414, 0x1238c8, 0x0b0b0d, 0xffd21c, 0x0c9a48, 0xff7a10, 0xff3c84, 0x28d4ff, 0x9a50ff, 0x10204c, 0x4a2412, 0xe8b45a, 0xffc890, 0x30ffc0, 0xb00c18] as const;
const [WHITE, RED, BLUE, BLACK, YELLOW, GREEN, ORANGE, PINK, CYAN, VIOLET, NAVY, BROWN, GOLD, WARM, MINT, CRIMSON] = INKS.keys() as unknown as number[] as [number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number];

/** The first four in the order of the shader's cases; a banner is paint on cloth. */
const SET_KINDS = ['lightbox', 'channel', 'neon', 'painted', 'banner'] as const;
type SetKind = (typeof SET_KINDS)[number];

/** Board and ink. Lit boards come in the colours of acrylic sheet, dark ones carry raised letters or tubes. */
const SCHEMES: Record<SetKind, readonly (readonly [board: number, ink: number])[]> = {
  lightbox: [
    [0xf6f1e4, RED], [0xf6f1e4, BLUE], [0xf4f0e6, BLACK], [0xeef4ea, GREEN], [0xffd428, RED], [0xffcf20, BLACK], [0xffd838, BLUE], [0xe01c10, WHITE], [0xd81810, YELLOW], [0x1244c0, WHITE], [0x0a5cb0, YELLOW], [0x0a7a44, WHITE],
    [0x0c6a3c, YELLOW], [0xf06a10, WHITE], [0x101012, WHITE], [0x0e0e12, YELLOW], [0xefdcb4, BROWN], [0x101c44, GOLD], [0xf04c88, WHITE], [0x087c84, WHITE], [0xf6f1e4, CRIMSON], [0x6c1420, WARM], [0xf8ead0, NAVY], [0x54208c, WHITE],
  ],
  channel: [[0x1c1d20, WHITE], [0x20130f, RED], [0x17191c, WARM], [0x141a20, BLUE], [0x24201a, YELLOW], [0x101a14, GREEN], [0x201016, PINK], [0x101820, CYAN], [0x6a665c, RED], [0x3c2418, WARM], [0x52100c, WHITE], [0x0c2440, WHITE], [0x222022, ORANGE]],
  neon: [[0x101012, RED], [0x0c1418, CYAN], [0x160c12, PINK], [0x0e140e, GREEN], [0x14100a, ORANGE], [0x110d18, VIOLET], [0x0e1016, WHITE], [0x0b0f1c, BLUE], [0x16110a, YELLOW], [0x0a1412, MINT], [0x2a0c0a, YELLOW], [0x0c2a1c, WHITE]],
  banner: [[0xb01810, WHITE], [0x16264c, WHITE], [0xe6dfcc, RED], [0xdca81c, BLACK], [0x1c5432, WHITE], [0xe6dfcc, NAVY], [0x5a2a18, WARM], [0xc8481c, WHITE], [0x1a1a1e, WARM], [0x7a1c3c, WHITE]],
  painted: [[0xe8e2d0, RED], [0xe4dfd0, BLUE], [0xdcd6c4, BLACK], [0x1c4c98, WHITE], [0xa81c14, WHITE], [0xa01a12, YELLOW], [0x1c5a38, WHITE], [0x24503a, WARM], [0x4c3422, WHITE], [0x6a4a2c, BLACK], [0x35261a, GOLD], [0xd8a81c, BLACK], [0x28343c, WHITE], [0xc8bca0, BROWN]],
};
/** Out of a hundred new signs. */
const SHARE: Record<SetKind, number> = { lightbox: 44, channel: 22, neon: 22, painted: 12, banner: 0 };
/** Seed that tells the shader the ink and how it is made. */
const code = (ink: number, as: SetKind): number => ink + (as === 'banner' ? 176 : SET_KINDS.indexOf(as) * 16);

type Rect = readonly [x0: number, y0: number, x1: number, y1: number];
/** One piece of a sign's face: `at` in shares of the face, y up; `turned` letters read downwards. `seed` tells the shader the ink, how it is made and which of the two colours it stands on. */
export interface Letter {
  at: Rect;
  uv: Rect;
  turned: boolean;
  seed: number;
}
interface Setting {
  id: string;
  kind: SetKind;
  tags: readonly SignTag[];
  aspect: number;
  /** Paint or acrylic behind the letters, sRGB. */
  board: number;
  color: number;
  nits: number;
  letters: readonly Letter[];
}
interface Wanted {
  color?: number;
  tags?: readonly SignTag[];
  kinds?: readonly string[];
}
export type SetShape = 'wide' | 'tall' | 'icon';

interface Name {
  page: Page;
  name: string;
  trade: string;
  tag: SignTag;
}
const NAMES: readonly Name[] = HOUSES.flatMap(({ page, names, trades }) =>
  Object.entries(trades).flatMap(([tag, list]) => list.split(' ').flatMap((trade) => names.split(' ').map((name): Name => ({ page, name, trade, tag: tag as SignTag })))),
);
/** Names every one of the `TURNS` places has for itself. */
export const STEPS = Math.floor(NAMES.length / TURNS);
let stride = Math.floor(NAMES.length * 0.6180339887);
const common = (a: number, b: number): number => (b ? common(b, a % b) : a);
while (common(stride, NAMES.length) > 1) stride++;
/** The name for number n = turn + TURNS × step, or the next of that turn that fits; close numbers get names far apart in the list. */
function nameOf(n: number, fits: (a: Name) => boolean): Name {
  const own = Array.from({ length: STEPS }, (_, i) => NAMES[(((n + i * TURNS) % (TURNS * STEPS)) * stride) % NAMES.length]!);
  return own.find(fits) ?? own[0]!;
}

/** Columns and rows of a page. */
const gridOf = (page: Page): readonly [number, number] => (page === 'print' ? [4, 16] : [8, 8]);
const places = new Map(PAGES.map((page) => [page, new Map(lettersOf(page).map((c, i) => [c, i]))]));
/** Where a letter is printed, u counting pages by twos; `from` and `to` cut it to its ink. */
function box(page: Page, letter: string, from = 0, to = 1): Rect {
  const [cols, rows] = gridOf(page);
  const i = places.get(page)!.get(letter)!;
  const [x, y] = [i % cols, Math.floor(i / cols)];
  const u = PAGES.indexOf(page) * 2;
  return [u + (x + from) / cols, 1 - (y + 1) / rows, u + (x + to) / cols, 1 - y / rows];
}
/** Nothing is printed in the last box of this page. */
const EMPTY: Rect = [PAGES.indexOf('right') * 2 + 0.93, 0.05, PAGES.indexOf('right') * 2 + 0.95, 0.07];

/** Between the ink of two capitals, share of the box; their glow has half of it. */
const GAP = 0.1;
/** Share of the box a letter takes in a line, between 0 and 1. */
const span = (page: Page, c: string): readonly [number, number] => {
  const ink = LETTER_INK[page]?.[c];
  return ink ? [Math.max(0, ink[0] - GAP / 2), Math.min(1, ink[1] + GAP / 2)] : [0, 1];
};

const chroma = (c: readonly number[]): number[] => c.map((v) => v / Math.max(1e-3, ...c));
/** Light of a whole face, linear, 1 = a white lit board. */
const shine = (kind: SetKind, board: number, ink: number): number[] => {
  const [b, i] = [linear(board), linear(INKS[ink]!)];
  return b.map((v, k) => (kind === 'lightbox' ? 0.6 * v + 0.2 * i[k]! : kind === 'channel' ? 0.5 * i[k]! : kind === 'neon' ? 0.7 * i[k]! : 0));
};

/** Kind and colours of sign n. */
function dress(n: number, { color, kinds }: Wanted): { kind: SetKind; board: number; ink: number } {
  const open = SET_KINDS.filter((k) => !kinds || kinds.includes(k));
  const all: readonly SetKind[] = open.length ? open : SET_KINDS;
  let roll = hash(n, 1, 71) * all.reduce((s, k) => s + SHARE[k], 0);
  const kind = all.find((k) => (roll -= SHARE[k]) < 0) ?? all[0]!;
  let list = SCHEMES[kind];
  if (color !== undefined && kind !== 'painted') {
    const want = chroma(linear(color));
    const off = ([board, ink]: readonly [number, number]) => chroma(shine(kind, board, ink)).reduce((s, v, k) => s + (v - want[k]!) ** 2, 0);
    list = [...list].sort((a, b) => off(a) - off(b)).slice(0, Math.ceil(list.length * 0.45));
  }
  const [board, ink] = list[Math.floor(hash(n, 2, 72) * list.length)]!;
  return { kind, board, ink };
}

/** Sets sign n: a name, a trade, an emblem, small print and rules. */
export function typeset(shape: SetShape, n: number, wish: Wanted = {}): Setting {
  const r = (i: number): number => hash(n, i, 73);
  const { page, name, trade, tag } = nameOf(n, (a) => !wish.tags || wish.tags.includes(a.tag));
  const { kind, board, ink } = dress(n, wish);
  const nervous = r(1) > 0.955 && kind !== 'painted' && kind !== 'banner' ? 128 : 0;
  const letters: Letter[] = [];
  const bits = (swap: boolean, as: SetKind = kind): number => (code(ink, as) + (swap ? 64 : 0) + nervous) / 255;
  const put = (at: Rect, uv: Rect, swap = false, turned = false, as?: SetKind): void => void letters.push({ at, uv, turned, seed: bits(swap, as) });
  /** Bare board, or a field of ink. */
  const plain = (at: Rect, swap = false): void => void (at[2] - at[0] > 1e-4 && at[3] - at[1] > 1e-4 && put(at, EMPTY, swap));
  // Raised letters and tubes have no printed fields; their small print is lit from behind.
  const flat = kind !== 'channel' && kind !== 'neon';
  const small: SetKind = flat ? kind : 'channel';
  const latin = LETTER_INK[page] !== undefined;
  const whose = latin ? 'e' : page === 'krb' ? 'k' : page === 'tcs' || page === 'tc' ? 'c' : 'j';
  const prints = PRINT.filter((p) => p[0] === whose || p[0] === 'e');
  const print = (i: number): Rect => box('print', prints[Math.floor(r(i) * prints.length)]!);
  const drawn = (EMBLEMS[tag] ?? '').split(' ').filter(Boolean);
  const emblem = box('icons', r(2) < 0.6 && drawn.length ? drawn[Math.floor(r(3) * drawn.length)]! : MARKS[Math.floor(r(3) * MARKS.length)]!);
  const word = latin ? [...name, ' ', ...trade] : [...name, ...trade];

  let [wide, tall] = [1, 1];
  if (shape === 'icon') {
    const m = 0.08;
    plain([0, 0, 1, m]), plain([0, 1 - m, 1, 1]), plain([0, m, m, 1 - m]), plain([1 - m, m, 1, 1 - m]);
    put([m, m, 1 - m, 1 - m], latin || r(4) < 0.6 ? emblem : box(page, trade[Math.floor(r(5) * trade.length)]!), flat && r(6) < 0.3);
  } else if (shape === 'tall') {
    // Down the middle of a board one metre wide, from the top.
    const m = 0.05 + 0.05 * r(7);
    const rule = flat && r(8) < 0.4 ? 0.018 : 0;
    const [l, k] = [m + rule * 2, 1 - 2 * (m + rule * 2)];
    const rows: { h: number; draw?: (y0: number, y1: number) => void; swap?: boolean }[] = [{ h: 0.07 }];
    const strip = (i: number, swap: boolean) => rows.push({ h: k / 4, draw: (y0, y1) => put([l, y0, l + k, y1], print(i), swap, false, small) });
    if (r(9) < 0.35) rows.push({ h: k * 0.9, draw: (y0, y1) => (plain([l, y0, l + k * 0.05, y1]), put([l + k * 0.05, y0, l + k * 0.95, y1], emblem), plain([l + k * 0.95, y0, l + k, y1])) }, { h: 0.06 });
    else if (r(9) < 0.6) strip(10, flat && r(11) < 0.5), rows.push({ h: 0.05 });
    if (latin) {
      for (const c of word) {
        if (c === ' ') rows.push({ h: k * 0.26 });
        else {
          const [a, b] = span(page, c);
          rows.push({ h: (b - a) * k, draw: (y0, y1) => put([l, y0, l + k, y1], box(page, c, a, b), false, true) });
        }
      }
    } else {
      const squat = Math.min(1, Math.max(0.68, 6.4 / word.length)) * (0.94 + 0.12 * r(12));
      for (const c of word) rows.push({ h: k * squat, draw: (y0, y1) => put([l, y0, l + k, y1], box(page, c), false, c === 'ー') });
    }
    if (r(13) < 0.6) {
      const swap = flat && r(14) < 0.5;
      rows.push({ h: 0.06 }), strip(15, swap);
      if (r(16) < 0.45) strip(17, swap);
    }
    rows.push({ h: 0.07 });
    tall = rows.reduce((s, row) => s + row.h, 0);
    let y = tall;
    for (const { h, draw } of rows) draw ? draw(y - h, y) : plain([l, y - h, l + k, y]), (y -= h);
    if (rule) for (const s of [0, 1]) plain(s ? [1 - m, 0, 1, tall] : [0, 0, m, tall]), plain(s ? [1 - m - rule, 0, 1 - m, tall] : [m, 0, m + rule, tall], true), plain(s ? [1 - m - 2 * rule, 0, 1 - m - rule, tall] : [m + rule, 0, m + 2 * rule, tall]);
    else plain([0, 0, l, tall]), plain([l + k, 0, 1, tall]);
  } else {
    // From the left on a board one metre tall.
    const under = r(7) < 0.4;
    const [lo, hi] = under ? [0.34, 0.96] : [0.1, 0.92];
    const size = hi - lo;
    let x = 0.1;
    const field = flat && r(8) < 0.35;
    if (r(9) < 0.5) {
      const w = 0.8;
      if (field) plain([0, 0, 0.1, 1], true), plain([0.1, 0, 0.1 + w, 0.1], true), put([0.1, 0.1, 0.1 + w, 0.9], emblem, true), plain([0.1, 0.9, 0.1 + w, 1], true), plain([0.1 + w, 0, 0.2 + w, 1], true), (x = 0.3 + w), plain([0.2 + w, 0, x, 1]);
      else plain([0, 0, 0.1, 1]), plain([0.1, 0, 0.1 + w, 0.1]), put([0.1, 0.1, 0.1 + w, 0.9], emblem), plain([0.1, 0.9, 0.1 + w, 1]), (x = 0.2 + w), plain([0.1 + w, 0, x, 1]);
    } else plain([0, 0, x, 1]);
    const from = x;
    const squeeze = word.length > 8 && !latin ? 0.78 : 1;
    for (const c of word) {
      const [a, b] = c === ' ' ? [0, 0.28] : span(page, c);
      const w = (b - a) * size * squeeze;
      if (c === ' ') plain([x, lo, x + w, hi]);
      else put([x, lo, x + w, hi], box(page, c, a, b));
      x += w;
    }
    plain([from, hi, x, 1]);
    if (under) {
      const w = Math.min(x - from, 0.96);
      const at = from + (x - from - w) * (r(10) < 0.5 ? 0 : 0.5);
      const swap = flat && r(11) < 0.4;
      plain([from, 0, x, 0.06]), plain([from, 0.06, at, lo], swap), put([at, 0.06, at + w, 0.06 + w / 4], print(12), swap, false, small), plain([at, 0.06 + w / 4, at + w, lo], swap), plain([at + w, 0.06, x, lo], swap);
    } else plain([from, 0, x, lo]);
    if (r(13) < 0.35) {
      const [a, b] = [x + 0.08, x + 1.36];
      plain([x, 0, a, 1]), plain([a, 0, b, 0.14]), put([a, 0.14, b, 0.46], print(14), false, false, small), plain([a, 0.46, b, 0.54]), put([a, 0.54, b, 0.86], print(15), flat && r(16) < 0.5, false, small), plain([a, 0.86, b, 1]);
      x = b;
    }
    plain([x, 0, x + 0.1, 1]);
    wide = x + 0.1;
  }
  const light = shine(kind, board, ink);
  const most = Math.max(...light);
  const hue = chroma(light).map((v) => Math.round(255 * Math.min(1, v) ** (1 / 2.2)));
  return {
    id: `${name}${latin ? ' ' : ''}${trade}`,
    kind,
    tags: [tag],
    aspect: wide / tall,
    board,
    color: most > 0 ? (hue[0]! << 16) | (hue[1]! << 8) | hue[2]! : 0xffffff,
    nits: 560 * most,
    letters: letters.map((s) => ({ ...s, at: [s.at[0] / wide, s.at[1] / tall, s.at[2] / wide, s.at[3] / tall] })),
  };
}

/** Door curtain of `count` lengths of cloth, each with a letter of the name of house n, an emblem or nothing. `dye` is the cloth's colour if that is settled. */
export function curtain(n: number, count: number, dye?: number): { board: number; seed: number; uvs: readonly Rect[] } {
  const words = ({ name, trade }: Name): readonly string[] => [name + trade, name, trade].filter((s) => s.length <= count);
  const house = nameOf(n, (a) => !LETTER_INK[a.page] && (a.tag === 'food' || a.tag === 'drink') && words(a).length > 0);
  const word = [...(words(house)[0] ?? '')];
  const free = count - word.length;
  const mark = box('icons', (EMBLEMS[house.tag] ?? MARKS.join(' ')).split(' ')[0]!);
  const scheme = SCHEMES.banner[Math.floor(hash(n, 3, 74) * SCHEMES.banner.length)]!;
  const pale = dye !== undefined && linear(dye).reduce((s, v) => s + v / 3, 0) > 0.3;
  return {
    board: dye ?? scheme[0],
    seed: code(dye === undefined ? scheme[1] : pale ? NAVY : WHITE, 'banner') / 255,
    // The name in the middle; an odd length left over carries the emblem.
    uvs: Array.from({ length: count }, (_, i) => (i === 0 && free % 2 ? mark : word[i - Math.ceil(free / 2)] ? box(house.page, word[i - Math.ceil(free / 2)]!) : EMPTY)),
  };
}
