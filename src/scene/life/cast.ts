import { type Avatar, coatCut, coatOver, type Crowd, Hold, linear, Paint, type Piece } from '../../engine';
import { Rng } from '../../model';
import type { Keys } from './lookalikes';
import type { Burden } from './manners';

/** What somebody looks like; decided once from their seed. */
export interface Look {
  avatar: number;
  size: number;
  girth: number;
  /** Of shoulders and hips; 1 as photographed. */
  breadth: number;
  /** Bent by age, 0 to 1. */
  stoop: number;
  /** On them in any weather. */
  wears: readonly Piece[];
  /** Added when it rains. A hood takes the place of an open coat and of a hat. */
  rain: readonly Piece[];
  /** Length of the coat, 0 to 2, whether it has a belt, and how it is made (see coatCut). */
  long: number;
  form: number;
  cut: number;
  burden: Burden;
}

export const carriesBrolly = (l: Look): boolean => l.rain.includes('umbrella');
/** Caught in the rain with nothing overhead. */
export const caught = (l: Look): boolean => !l.rain.length;
/** 1 for a coat that hides what is under it, 0.5 for a clear one. */
export const coatOf = (on: readonly Piece[]): number => (on.includes('coat') || on.includes('hood') ? 1 : on.includes('clearHood') ? 0.5 : 0);
const UNDER_HOOD: readonly Piece[] = ['coat', 'cap', 'beanie', 'phones'];
/** What somebody has on, dry or in the rain. */
export const outfit = (l: Look, rainy: boolean): Piece[] => [...(rainy && l.rain.some((p) => p === 'hood' || p === 'clearHood') ? l.wears.filter((p) => !UNDER_HOOD.includes(p)) : l.wears), ...(rainy ? l.rain : [])];

type RGB = readonly [number, number, number];

/** Cloth of a wet city: blacks, greys, navy, olive, brown, and a rare faded colour. */
const DARK = [0x26282c, 0x34363b, 0x3d4045, 0x25304a, 0x2f3d58, 0x3b4230, 0x4a4d38, 0x4d3a2a, 0x45302a, 0x4b4e54, 0x2c3f40, 0x4e2c2c];
const FADED = [0x6d7073, 0x7a7468, 0x7a5a42, 0x4f6684, 0x84483f, 0x66733f, 0x8a8478, 0x9a958c, 0x5b6f8c, 0x7f8a93, 0xa39a88, 0x6b5a6e, 0xb5afa2, 0xa9b1b5, 0xc4beb0, 0xd0cdc4, 0x8c9cac, 0x9c6d62, 0xbdb9ae];
const LEGS = [0x232529, 0x2a2c31, 0x2e333d, 0x353a45, 0x3c3934, 0x43464c, 0x2d3a4b, 0x4a5a70, 0x57503f];
/** Raincoats: rubber and vinyl, half of them pale enough to be seen at night. */
const RUBBER = [0x282d32, 0x33403a, 0x2c3a4a, 0x4a2a25, 0x454b50, 0x6a5a34, 0x59636b, 0x6e6a5c, 0x44597a, 0x606b52, 0x8c8f90, 0xa79a7e, 0xb8b09c, 0x9fb0b8, 0xc6c4bb, 0xd2d0c8];
const WOOL = [0x34322f, 0x4a4036, 0x303a48, 0x565046, 0x43494e, 0x786b57, 0x6b6f74, 0x93836a, 0xa89a80, 0x8c8e8f, 0xb9b2a2];
/** Of those with a strip that throws light back. */
const WORK = [0x34435a, 0x9c5a3c, 0x5d6358, 0xa38c45, 0x3a3d42, 0x8d9296];
/** One in twelve stands out. */
const LOUD = [0x8c423b, 0xa98a4c, 0xa86444, 0x3f557f, 0x66484f, 0x5d7048, 0xa0514a];
const SUITS = [0x1c1e23, 0x23262c, 0x222a3a, 0x2c3444, 0x3a3d42, 0x4b4f55, 0x37302a, 0x62605a];
const LEATHER = [0x0f0e0e, 0x141313, 0x1f1712, 0x2b1d14, 0x161a20, 0x3a2a1c, 0x24262a];
const PALE = [0x8f8876, 0xa39c8c, 0x5c6f86, 0x7d8ea2, 0x4f3f38, 0xb8b4aa];
const SLICKER = [0xb39a52, 0xa68a48, 0x99463f, 0xa86444];
const VIVID = [0x8a3c37, 0xad8d4c, 0x4d666c, 0x45588a, 0xc9c6bc, 0x6d3a52, 0x52663f, 0xa86444];
const MASK = [0x0b0c0e, 0x15171a, 0x1c2024, 0x6f7679, 0x4a555c];
const BROLLY = [0x07080a, 0x0a0c10, 0x0c0a0a, 0x1a2540, 0x1c3a2c, 0x45151c, 0x62666a, 0x857659];
const HAIR = [0x0d0b0a, 0x120e0c, 0x1a1310, 0x2a1d15, 0x3a2a1e, 0x4a4643];

/** Clothes of a trade: nobody else wears them, nothing goes over them, and there are few in the street. */
const TRADES = ['chef', 'builder', 'guard'];
/** How common each kind of person is among those who walk; the others count 1. */
const COMMON: Readonly<Record<string, number>> = { chef: 0, builder: 0.1, guard: 0.06, docker: 0.3, veiled: 0.35, suit: 0.75, hooded: 0.6 };

export type Part = 'walker' | 'cook' | 'vendor' | 'resident' | 'sailor' | 'guard';
const PARTS: Readonly<Record<Exclude<Part, 'walker'>, Readonly<Record<string, number>>>> = {
  cook: { ...COMMON, chef: 4, builder: 0, guard: 0, suit: 0, veiled: 0 },
  vendor: { ...COMMON, builder: 0, guard: 0, suit: 0.1, docker: 1 },
  sailor: { ...COMMON, builder: 0, guard: 0, suit: 0, docker: 2 },
  resident: { ...COMMON, builder: 0, guard: 0 },
  guard: { ...COMMON, guard: 1e6 },
};

/** `habit`: picks hat and coat, so that whoever is taken for not looking like others is not taken for a hat. `body`: the name of the one body somebody has. In dry weather nobody has their hood up. */
export function castFor(avatars: readonly Avatar[], part: Part, seed: number, rainy: boolean, habit: number, body?: string): Look {
  const r = new Rng(Math.floor(seed * 1e9) + 11);
  const share = part === 'walker' ? COMMON : PARTS[part];
  const weights = avatars.map((a) => (rainy || a.role !== 'hooded' ? (share[a.role] ?? 1) : 0));
  let left = r.next() * weights.reduce((a, b) => a + b, 0);
  const drawn = Math.max(0, weights.findIndex((w) => (left -= w) < 0));
  const named = avatars.findIndex((a) => a.name === body);
  const avatar = named < 0 ? drawn : named;
  const { role, hat, sex } = avatars[avatar]!;
  const old = role === 'elder';
  const free = part === 'walker' || part === 'resident';
  const trade = TRADES.includes(role);
  const wears: Piece[] = [];
  const rain: Piece[] = [];
  // Jackets, car coats, long ones.
  const length = Math.max([r.range(0.3, 0.42), r.range(0.5, 0.72), r.range(0.86, 0.98)][r.pick([0, 0, 1, 1, 2])]!, coatOver(avatars[avatar]!.hem));
  const long = length > 0.8 ? 2 : length > 0.45 ? 1 : 0;
  const belt = long > 0 && r.chance(0.35);
  const form = belt ? 1 : 0;
  const cut = coatCut(length, { belt, tape: !belt && r.chance(0.2), piping: r.chance(0.16) });
  let hanging = false;
  if (free && !trade) {
    const courier = part === 'walker' && r.chance(0.025);
    if (!courier && role !== 'hooded' && role !== 'veiled' && (habit * 7) % 1 < (rainy ? 0.28 : 0.14)) wears.push('coat');
    if (courier) wears.push('crate', 'straps');
    else if (role === 'suit') {
      if (r.chance(0.5)) wears.push(r.chance(0.6) ? 'box' : 'sling');
    } else {
      const back = r.next();
      if (back < 0.15) wears.push('pack', 'straps');
      else if (back < 0.29) wears.push('sling');
      else if (back < 0.305) wears.push('guitar', 'straps');
      if (!wears.includes('guitar') && r.chance(0.27)) wears.push(r.pick(['bag', 'bag', 'tote', 'sack', 'box'] as const));
    }
    hanging = wears.some((w) => HANGING.has(w));
  }
  const head = habit;
  const covered = hat || role === 'hooded' || role === 'veiled' || role === 'suit';
  if (!covered && part !== 'resident' && head < (role === 'teen' ? 0.25 : 0.1)) wears.push('cap');
  else if (!covered && part !== 'resident' && head > 0.25 && head < (rainy ? 0.31 : 0.28)) wears.push('beanie');
  else if (!covered && part !== 'resident' && free && head > 0.95) wears.push('phones');
  // The face of a resident is on their card.
  if (part !== 'resident' && !trade && r.chance(old ? 0.45 : role === 'suit' ? 0.3 : 0.17)) wears.push('glasses');
  if (part !== 'resident' && role !== 'chef' && r.chance(free ? 0.1 : 0.3)) wears.push('mask');
  const shelter = r.next();
  if (part === 'sailor') rain.push('hood');
  else if (part === 'resident' || (free && !trade && !wears.includes('crate') && !wears.includes('guitar') && shelter < 0.5)) rain.push('umbrella', r.chance(0.34) ? 'clearCanopy' : 'canopy');
  else if (free && !trade && role !== 'veiled' && shelter < 0.8 && !wears.some((w) => w === 'crate' || w === 'pack' || w === 'sling' || w === 'guitar')) rain.push(sex === 'm' && !hat && !wears.includes('coat') && r.chance(0.65) ? 'clearHood' : 'hood');
  else if (free && !trade && !hanging && !wears.includes('cap') && shelter > 0.965) rain.push('cover');
  const wide = (r.next() + r.next() - 1) * 0.085;
  return {
    avatar,
    size: role === 'teen' ? r.range(0.89, 0.96) : old ? r.range(0.91, 0.99) : sex === 'm' ? r.range(0.945, 1.05) : r.range(0.945, 1.035),
    girth: r.chance(old ? 0.45 : 0.16) ? r.range(0.008, 0.018) : r.range(-0.002, 0.006),
    breadth: 1 + wide - (role === 'teen' ? 0.05 : 0),
    stoop: old ? r.range(0.25, 1) : r.chance(0.08) ? r.range(0.1, 0.35) : 0,
    wears, rain, long, form, cut,
    burden: { hanging, straps: wears.includes('straps') ? Hold.strap : wears.includes('sling') ? Hold.sling : 0, coat: coatOf([...wears, ...rain]) > 0 },
  };
}
const HANGING = new Set<Piece>(['bag', 'box', 'tote', 'sack']);

const light = (c: RGB): number => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
/** Colour as a multiple of the one photographed. Of dark cloth, and of cloth much darker or in a very different colour, only light and shade are used (w = 2). */
const dye = (to: RGB, from: RGB): { rgb: RGB; w: number } => {
  const grey = light(from);
  const turn = to.map((v, k) => v / Math.max(0.004, from[k]!));
  const plain = grey < 0.03 || light(to) > 3 * grey || Math.max(...turn) > 1.6 * Math.min(...turn);
  return { rgb: to.map((v, k) => Math.min(10, v / Math.max(0.004, plain ? grey : from[k]!))) as unknown as RGB, w: plain ? 2 : 1 };
};

export type Colours = Record<keyof typeof Paint, { rgb: RGB; w: number }>;

/** Somebody's colours, as the engine wants them. `mark` is a resident's own colour. */
export function coloursOf(avatar: Avatar, look: Look, seed: number, mark: number | null): Colours {
  const r = new Rng(Math.floor(seed * 1e9) + 77);
  const keep = r.next();
  const trade = TRADES.includes(avatar.role);
  const suit = avatar.role === 'suit' ? linear(r.pick(SUITS)) : avatar.role === 'builder' ? linear(r.pick(WORK)) : null;
  const upper = suit ?? linear(r.pick(r.chance(0.08) ? LOUD : r.chance(0.65) ? FADED : DARK));
  const lower = suit ?? linear(r.pick(r.chance(0.24) ? PALE : LEGS));
  const grey = r.range(0.75, 1.15);
  const same: RGB = [grey, grey, grey];
  const garish = Math.max(...avatar.tones[0]!) > 4 * Math.min(...avatar.tones[0]!);
  const rubber = !look.wears.includes('coat');
  const taped = (look.cut & 4) > 0;
  const tan = r.range(0.72, 1.02);
  const bare = look.wears.includes('box') || (look.wears.includes('sling') && r.chance(0.7)) ? LEATHER : look.rain.includes('canopy') ? (r.chance(0.35) ? VIVID : BROLLY) : look.wears.includes('mask') ? MASK : r.chance(0.1) ? LOUD : r.chance(0.3) ? FADED : DARK;
  return {
    upper: (trade && !suit) || (keep < 0.25 && !garish) ? { rgb: same, w: 1 } : dye(upper, avatar.tones[0]!),
    lower: (trade && !suit) || (keep < 0.12 && !suit) || (keep < 0.25 && suit && !garish) ? { rgb: same, w: 1 } : dye(lower, avatar.tones[1]!),
    hair: { rgb: linear(r.pick(HAIR)).map((v) => Math.min(3, v * 14)) as unknown as RGB, w: avatar.role === 'elder' ? 0 : r.chance(0.6) ? 0.75 : 0 },
    coat: { rgb: linear(r.pick(taped ? WORK : rubber ? (r.chance(0.1) ? SLICKER : RUBBER) : r.chance(0.06) ? LOUD : WOOL)), w: rubber ? r.range(0.75, 1) : r.range(0, 0.25) },
    // Umbrellas come plain or printed.
    gear: { rgb: linear(r.pick(bare)), w: r.chance(0.72) ? 0 : r.pick([1, 1, 1, 2, 3]) },
    // A thin line of light on a few of them.
    accent: { rgb: linear(mark ?? r.pick([0x9fd8ff, 0xff7a3d, 0xffd9a0, 0x7dffcf])), w: mark !== null || r.chance(0.3) ? 0.015 : 0 },
    skin: { rgb: [tan, tan * r.range(0.96, 1.02), tan * r.range(0.93, 1.02)], w: look.cut },
  };
}

export function dress(crowd: Crowd, i: number, colours: Colours): void {
  for (const [k, { rgb, w }] of Object.entries(colours)) crowd.paint(i, Paint[k as keyof Colours], rgb, w);
}

/** A colour as one remembers it: 0 dark to 3 light, and 4 for each of grey, warm, green and blue. */
function shade({ rgb, w = 1 }: { rgb: RGB; w?: number }, from: RGB = [1, 1, 1]): number {
  const [r, g, b] = rgb.map((v, k) => v * (w > 1 ? light(from) : from[k]!)) as [number, number, number];
  const [low, high] = [Math.min(r, g, b), Math.max(r, g, b)];
  return (high < 0.03 ? 0 : high < 0.09 ? 1 : high < 0.27 ? 2 : 3) + 4 * (high < low * 1.5 ? 0 : high === r ? 1 : high === g ? 2 : 3);
}

const BACKS: readonly Piece[] = ['pack', 'sling', 'crate', 'guitar'];
const HEADS: readonly Piece[] = ['cap', 'beanie', 'clearCanopy', 'umbrella', 'cover'];
const RARE: readonly Piece[] = ['crate', 'guitar', 'cover'];
export function keysOf(avatar: Avatar, look: Look, c: Colours, rainy: boolean): Keys {
  const on = outfit(look, rainy);
  const hood = on.includes('hood') || on.includes('clearHood');
  const coated = hood || on.includes('coat');
  const top = coated ? shade(c.coat) : shade(c.upper, avatar.tones[0]!);
  const back = 1 + BACKS.findIndex((p) => on.includes(p));
  const head = 1 + HEADS.findIndex((p) => on.includes(p));
  const garment = coated ? (on.includes('clearHood') ? 90 : 60) + (look.long * 2 + (hood ? 1 : 0)) * 4 + (hood && look.long === 2 ? 0 : look.form) : avatar.role === 'suit' ? (avatar.sex === 'm' ? 58 : 59) : 100 + look.avatar * 4 + (top % 4);
  // Something seldom seen, a uniform, a sweatshirt with its hood up, or a loud colour overhead, all over or in hand.
  const rare = 1 + RARE.findIndex((p) => on.includes(p));
  const garish = (rgb: RGB): boolean => Math.max(...rgb) > Math.max(0.1, 2.5 * Math.min(...rgb));
  const loud = coated && garish(c.coat.rgb) ? 21 + shade(c.coat) : (on.includes('canopy') || on.some((p) => HANGING.has(p))) && garish(c.gear.rgb) ? 5 + shade({ rgb: c.gear.rgb }) : 0;
  return {
    mark: rare || (TRADES.includes(avatar.role) ? 40 + look.avatar : avatar.role === 'hooded' && !coated ? 4 : loud),
    body: 1 + look.avatar,
    tone: top,
    face: 1 + (((look.avatar * 4 + (coated ? 1 + look.long : 0)) * 16 + top) * 4 + (head === 1 || head === 2 ? head : 0)) * 4 + (shade(c.lower, avatar.tones[1]!) % 4),
    // Somebody in a long hooded coat is just that, whatever they carry; everyday clothes are told apart by light and dark too.
    shape: 1 + garment * 64 + (hood && look.long === 2 ? 0 : back * 8 + head),
  };
}
