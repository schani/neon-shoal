import { type Avatar, coatOver, type Crowd, Hold, linear, Paint, type Piece } from '../../engine';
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
  /** Added when it rains. A hood takes the place of a hat. */
  rain: readonly Piece[];
  /** Length of the raincoat, up to 0.98 of the longest. */
  length: number;
  /** Colours their coat may have, for any weather. */
  coat: readonly number[];
  burden: Burden;
}

export const carriesBrolly = (l: Look): boolean => l.rain.includes('umbrella');
/** Caught in the rain with nothing overhead. */
export const caught = (l: Look): boolean => !l.rain.length;
const UNDER_HOOD: readonly Piece[] = ['cap', 'beanie', 'phones'];
/** What somebody has on, dry or in the rain. */
export const outfit = (l: Look, rainy: boolean): readonly Piece[] => (rainy ? [...l.wears.filter((p) => !l.rain.includes('raincoat') || !l.burden.hooded || !UNDER_HOOD.includes(p)), ...l.rain] : l.wears);

type RGB = readonly [number, number, number];

/** Cloth of a wet city: blacks, greys, navy, olive, brown, and a rare faded colour. */
const DARK = [0x3b3835, 0x37393e, 0x3d4045, 0x2c3444, 0x30394a, 0x3b4230, 0x4a4d38, 0x4d3a2a, 0x4a332d, 0x4b4e54, 0x2c3f40, 0x532f2f];
const FADED = [0x6d7073, 0x7a7468, 0x7a5a42, 0x4f6684, 0x84483f, 0x66733f, 0x8a8478, 0x9a958c, 0x5b6f8c, 0x7f8a93, 0xa39a88, 0x6b5a6e, 0xb5afa2, 0xa9b1b5, 0xc4beb0, 0xd0cdc4, 0x8c9cac, 0x9c6d62, 0xbdb9ae];
const LEGS = [0x2b2e33, 0x35393e, 0x3a3d44, 0x42464e, 0x4a4f58, 0x3f3a33, 0x4b463e, 0x34424f, 0x3d4a5c, 0x45566c, 0x565c68, 0x5a554c];
/** Clear raincoats with a tint: yellow, red, blue, green, smoke, frosted. */
const PLASTIC = [0xb8964a, 0x94574c, 0x5c7891, 0x5f7f72, 0x2a2e34, 0xa9adab];
/** Of builders. */
const WORK = [0x34435a, 0x9c5a3c, 0x5d6358, 0xa38c45, 0x3a3d42, 0x8d9296];
/** One in twelve stands out. */
const LOUD = [0x8c423b, 0xa98a4c, 0xa86444, 0x3f557f, 0x66484f, 0x5d7048, 0xa0514a];
const SUITS = [0x3b3835, 0x353942, 0x2b3a58, 0x3d4552, 0x3a3d42, 0x4b4f55, 0x3f3730, 0x55534e, 0x2f3238, 0x43484f, 0x8d8a82];
const LEATHER = [0x0f0e0e, 0x1f1712, 0x2b1d14, 0x161a20, 0x4a3420, 0x33363b, 0x5a2a26, 0x6e5840, 0x2f3b2f];
/** Bags for school and sport, and what the greengrocer has. */
const NYLON = [0x2d4468, 0x6e2f2c, 0x4f5f35, 0x7a6432, 0x2f5a5a, 0x5a4a66, 0x8a4f35, 0x59626b];
const FRUIT = [0xa8622a, 0x8a8a3a, 0x7a3a30, 0x9a7a3a];
const PALE = [0x7d7666, 0x8a8375, 0x5c6f86, 0x6d7d90, 0x4f3f38, 0x9a968c];
const VIVID = [0x8a3c37, 0xad8d4c, 0x4d666c, 0x45588a, 0xc9c6bc, 0x6d3a52, 0x52663f, 0xa86444];
const MASK = [0x0b0c0e, 0x15171a, 0x1c2024, 0x6f7679, 0x4a555c];
const BROLLY = [0x07080a, 0x0a0c10, 0x0c0a0a, 0x1a2540, 0x1c3a2c, 0x45151c, 0x62666a, 0x857659];
const HAIR = [0x2c2420, 0x2e2520, 0x312620, 0x372a22, 0x3f2f25, 0x49382b, 0x574534, 0x452f27];
/** Of the old. */
const GREY = [0x544a41, 0x6f655a, 0x8a8177, 0xa0978c];
/** So many of the first go with dark skin. */
const BLACKEST = 4;
/** Coats, padded jackets and raincoats, up to which share of people: black and charcoal, navy and slate, olive. */
const COATS = [
  [0.4, [0x2c2e33, 0x37393f, 0x3c3a37, 0x4b4e54]],
  [0.65, [0x2b3547, 0x2c3444, 0x46546a, 0x5b6878]],
  [0.78, [0x4c5236, 0x4a4d38, 0x5c6142]],
] as const;
/** The rest have a tan one, or one in rust, oxblood, yellow, teal, bottle green or plum. */
const TAN = [0xa3937a, 0x8a6f4e];
const RARITIES = [0x8a5038, 0x5e2a2a, 0xa3874a, 0x46605f, 0x34493d, 0x553f4c];

/** Clothes of a trade: nobody else wears them, nothing goes over them, and there are few in the street. */
const TRADES = ['chef', 'builder', 'guard'];
/** How common each kind of person is among those who walk; the others count 1. */
const COMMON: Readonly<Record<string, number>> = { chef: 0, builder: 0.02, guard: 0.02, docker: 0.35, veiled: 0.35, suit: 0.8, hooded: 0.4, coat: 1.2, summer: 0.8, elder: 0.32 };
/** Loud patterns are seen once in a while. */
const PATTERNED = new Set(['Male_Adult_13', 'Delivery_Male_01', 'Construction_Male_01']);
const SELDOM = 0.25;
/** Bare shoulders or arms: in rain only under a coat. */
export const BARE = new Set(['Construction_Male_04', 'Female_Adult_01', 'Female_Adult_03', 'Female_Adult_08', 'Female_Adult_13', 'Female_Adult_17', 'Male_Adult_01', 'Male_Adult_06', 'Male_Adult_08', 'Male_Adult_09', 'Male_Adult_20', 'Sports_Female_02']);
const BALD = new Set(['Business_Male_04', 'Business_Male_07', 'Male_Adult_13', 'Male_Adult_14']);
/** Share of those out in the rain who have a coat or a hood: a raincoat fits fewer of the women's bodies. */
const COATED = { f: 0.64, m: 0.96 };
/** Coats, hoods and robes that need nothing over them. */
const THEIR_OWN = new Set(['coat', 'padded', 'hooded', 'veiled']);
/** Whether somebody would rather be indoors in this weather: in the rain with bare arms, or in nothing against it; in dry weather with their hood up. */
export const misplaced = ({ role, name }: Avatar, { rain }: Look, rainy: boolean, roll: number): boolean => (rainy ? !rain.includes('raincoat') && (BARE.has(name) || (!THEIR_OWN.has(role) && roll < 0.5)) : role === 'hooded');
/** Those of them that come in any colour. */
const LAYERED = new Set(['coat', 'padded']);
/** Whether straps and slings fit over what somebody wears: not over a veil, nor a hood that lies on the shoulders. */
const strappable = ({ role, name }: Avatar): boolean => role !== 'veiled' && name !== 'Male_Adult_04';
/** Whether a raincoat fits over what somebody wears. */
const coatable = ({ wear, hat, loose, role }: Avatar): boolean => wear.raincoat[0]![1] > 0 && !hat && !loose && role !== 'veiled';

export type Part = 'walker' | 'cook' | 'vendor' | 'resident' | 'sailor' | 'guard';
const PARTS: Readonly<Record<Exclude<Part, 'walker'>, Readonly<Record<string, number>>>> = {
  cook: { ...COMMON, chef: 4, builder: 0, guard: 0, suit: 0, veiled: 0 },
  vendor: { ...COMMON, builder: 0, guard: 0, suit: 0.1, docker: 1 },
  sailor: { ...COMMON, builder: 0, guard: 0, suit: 0, docker: 2 },
  resident: { ...COMMON, builder: 0, guard: 0 },
  guard: { ...COMMON, guard: 1e6 },
};

/** Among the towers: those from the offices, couriers and guards. Round the furnaces: those who work there. Elsewhere anybody but these two trades, and few in suits outside the bars. */
const [BARS, TOWERS, FURNACES] = [1 << 1, 1 << 2, 1 << 3];
const OFFICE: readonly Piece[] = ['crate', 'box', 'slab'];
const YARD: readonly Piece[] = ['cap', 'beanie', 'plans'];
/** Where somebody belongs, a bit for each style of houses. `carries`: a load; `roll`: some go everywhere. */
export function homesOf({ role, name }: Avatar, { wears }: Look, carries: boolean, roll: number): number {
  const towers = carries || roll < 0.15 || role === 'suit' || (role !== 'teen' && role !== 'elder' && (name.startsWith('Business') || wears.some((p) => OFFICE.includes(p))));
  const furnaces = carries || role === 'docker' || role === 'hooded' || (role !== 'suit' && (roll > 0.6 || wears.some((p) => YARD.includes(p))));
  if (role === 'guard') return TOWERS;
  if (role === 'suit' && roll < 0.8) return TOWERS | BARS;
  if (wears.includes('crate') && roll < 0.6) return TOWERS;
  if (role === 'builder' || (role === 'docker' && roll > 0.5)) return FURNACES;
  return ~(TOWERS | FURNACES) | (towers ? TOWERS : 0) | (furnaces ? FURNACES : 0);
}

/** How often each body of a sex is met. In dry weather nobody has their hood up. `coated`: among those who have something against the rain, or among the others; null for anybody. */
const weightsOf = (avatars: readonly Avatar[], share: Readonly<Record<string, number>>, sex: Avatar['sex'], rainy: boolean, coated: boolean | null): number[] =>
  avatars.map((a) => {
    const has = coatable(a) || THEIR_OWN.has(a.role);
    const out = !rainy ? a.role !== 'hooded' : coated === null ? !BARE.has(a.name) : has === coated && (coated || !BARE.has(a.name));
    return out && a.sex === sex ? (share[a.role] ?? 1) * (PATTERNED.has(a.name) ? SELDOM : 1) : 0;
  });

/** `habit`: picks the hat, the sex, and who has a coat, so that whoever is taken for not looking like others is not taken for these; and the colour of the coat. `body`: the name of the one body somebody has. */
export function castFor(avatars: readonly Avatar[], part: Part, seed: number, rainy: boolean, habit: number, body?: string): Look {
  const r = new Rng(Math.floor(seed * 1e9) + 11);
  const share = part === 'walker' ? COMMON : PARTS[part];
  const free = part === 'walker' || part === 'resident';
  const theirs = (habit * 7) % 1 < 0.5 ? 'f' : 'm';
  const weights = weightsOf(avatars, share, theirs, rainy, part === 'walker' ? (habit * 31) % 1 < COATED[theirs] : null);
  let left = r.next() * weights.reduce((a, b) => a + b, 0);
  const drawn = Math.max(0, weights.findIndex((w) => (left -= w) < 0));
  const named = avatars.findIndex((a) => a.name === body);
  const avatar = named < 0 ? drawn : named;
  const { name, role, hat, sex, skirt, hem, bald, cards, hood } = avatars[avatar]!;
  const [coats, bare] = [coatable(avatars[avatar]!), BARE.has(name)];
  const old = role === 'elder';
  const trade = TRADES.includes(role);
  const wears: Piece[] = [];
  const rain: Piece[] = [];
  let hanging = false;
  if (free && !trade) {
    const straps = strappable(avatars[avatar]!);
    const courier = part === 'walker' && straps && !(rainy && bare) && r.chance(0.05);
    if (courier) wears.push('crate', 'straps');
    else if (role === 'suit') {
      const bag = r.next();
      if (bag < 0.3) wears.push(sex === 'f' ? 'purse' : 'box');
      else if (bag < 0.4) wears.push('box');
      else if (bag < 0.46) wears.push('sling');
      else if (bag < 0.54) wears.push('slab', 'straps');
    } else {
      // Few put a coat on over straps.
      const back = !straps || (rainy && coats && (bare || r.chance(0.85))) ? 1 : r.next();
      if (back < 0.18) wears.push(r.pick(role === 'teen' ? SCHOOL : PACKS), 'straps');
      else if (back < 0.23) wears.push('sling');
      else if (back < 0.245) wears.push('guitar', 'straps');
      if (!wears.includes('guitar') && !wears.includes('rucksack') && r.chance(0.24)) wears.push(r.pick(sex === 'f' ? HERS : HIS));
    }
    hanging = wears.some((w) => HANGING.has(w));
  }
  const head = habit;
  const hatted = bald || (BALD.has(name) && part !== 'resident' && habit < 0.4);
  if (hatted) wears.push(r.chance(0.65) ? 'beanie' : 'cap');
  const covered = hat || hatted || role === 'hooded' || role === 'veiled' || role === 'suit';
  if (!covered && part !== 'resident' && head < (role === 'teen' ? 0.25 : 0.085)) wears.push('cap');
  else if (!covered && part !== 'resident' && head > 0.25 && head < (rainy ? 0.31 : 0.28)) wears.push('beanie');
  else if (!covered && part !== 'resident' && free && head > 0.95) wears.push('phones');
  // The face of a resident is on their card.
  if (part !== 'resident' && !trade && r.chance(old ? 0.45 : role === 'suit' ? 0.3 : 0.17)) wears.push('glasses');
  if (part !== 'resident' && role !== 'chef' && r.chance(free ? 0.1 : 0.3)) wears.push('mask');
  const shelter = r.next();
  const fits = coats && !wears.includes('straps') && !wears.includes('sling');
  // Whoever is in a shirt rather takes a coat.
  const under = !fits ? 0.88 : !hood ? 0.8 : bare ? 0 : role === 'summer' || role === 'teen' ? 0.25 : 0.55;
  const brolly = part === 'resident' || (free && !trade && !wears.includes('crate') && !wears.includes('guitar') && !wears.includes('plans') && shelter < under);
  // Nobody has an umbrella over their hood.
  if (fits && !(hood && brolly) && (part === 'sailor' || (part === 'walker' && !trade && (!hood || bare || shelter > under + 0.04)))) rain.push('raincoat', ...(shelter > 0.84 && !cards && !bare ? (['clearCoat'] as const) : []));
  if (brolly) rain.push('umbrella', r.chance(0.34) ? 'clearCanopy' : 'canopy');
  if (!rain.length && free && !trade && !hanging && !wears.includes('cap') && shelter > 0.965) rain.push('cover');
  const wide = (r.next() + r.next() - 1) * 0.085;
  const coat = rain.includes('raincoat');
  const cloth = (habit * 23) % 1;
  return {
    avatar,
    size: role === 'teen' ? r.range(0.89, 0.96) : old ? r.range(0.91, 0.99) : sex === 'm' ? r.range(0.945, 1.05) : r.range(0.945, 1.035),
    girth: r.chance(old ? 0.45 : 0.16) ? r.range(0.008, 0.018) : r.range(-0.002, 0.006),
    breadth: 1 + wide - (role === 'teen' ? 0.05 : 0),
    stoop: old && r.chance(0.4) ? r.range(0.25, 1) : 0,
    wears, rain, length: Math.max(r.pick([r.range(0.42, 0.55), r.range(0.6, 0.72), r.range(0.8, 0.98)]), coatOver(hem)),
    coat: COATS.find(([share]) => cloth < share)?.[1] ?? (r.chance(0.75) ? TAN : RARITIES),
    burden: { hanging, straps: wears.includes('straps') ? Hold.strap : wears.includes('sling') ? Hold.sling : 0, coat: coat || skirt, hooded: (coat && hood) || role === 'hooded' },
  };
}
/** What hangs from a hand, and what people have on their backs. */
const HANGING = new Set<Piece>(['bag', 'box', 'tote', 'sack', 'purse', 'holdall', 'net']);
const HIS: readonly Piece[] = ['bag', 'tote', 'sack', 'box', 'holdall', 'net'];
const HERS: readonly Piece[] = ['bag', 'tote', 'sack', 'purse', 'purse', 'holdall', 'net'];
const ANYBODYS: readonly Piece[] = ['bag', 'tote', 'sack', 'holdall', 'net'];
const LIGHT: readonly Piece[] = ['pack', 'daypack', 'gymsack', 'slab'];
const PACKS: readonly Piece[] = ['pack', 'daypack', 'gymsack', 'slab', 'rucksack', 'plans'];
const SCHOOL: readonly Piece[] = ['daypack', 'pack', 'gymsack'];

const light = (c: RGB): number => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
/** Trousers as photographed are lighter only on somebody at work. */
const MUTED = 0.1;
/** Nothing woven is darker, however black. */
const BLACK = 0.042;
const lifted = (c: RGB): RGB => c.map((v) => v * Math.max(1, BLACK / light(c))) as unknown as RGB;
/** Colour as a multiple of the one photographed. Of dark cloth, and of cloth much darker or in a very different colour, only light and shade are used (w = 2). */
const dye = (to: RGB, from: RGB): { rgb: RGB; w: number } => {
  const grey = light(from);
  const turn = to.map((v, k) => v / Math.max(0.004, from[k]!));
  const plain = grey < 0.03 || light(to) > 3 * grey || Math.max(...turn) > 1.6 * Math.min(...turn);
  return { rgb: to.map((v, k) => Math.min(10, v / Math.max(0.004, plain ? grey : from[k]!))) as unknown as RGB, w: plain ? 2 : 1 };
};

type Tone = { rgb: RGB; w: number };
type Extra = 'finish' | 'marks' | 'tips' | 'chrome';
export type Colours = Record<Exclude<keyof typeof Paint, Extra | 'worn'>, Tone> & Partial<Record<Extra, Tone>>;

/** Colour of a bag, or else of an umbrella, which is plain or printed. */
export function gearOf({ wears, rain }: Look, r: Rng): Colours['gear'] {
  const has = (p: Piece): boolean => wears.includes(p);
  const of = has('guitar') ? DARK : has('box') || has('purse') || (has('sling') && r.chance(0.35)) ? LEATHER : has('net') ? FRUIT : has('straps') || has('holdall') ? (r.chance(0.6) ? NYLON : DARK) : rain.includes('canopy') ? (r.chance(0.14) ? VIVID : BROLLY) : has('mask') ? MASK : r.chance(0.1) ? LOUD : r.chance(0.3) ? FADED : DARK;
  return { rgb: linear(r.pick(of)), w: r.chance(0.72) ? 0 : r.pick([1, 1, 1, 2, 3]) };
}

/** Somebody's colours, as the engine wants them. `mark` is a resident's own colour. */
export function coloursOf(avatar: Avatar, look: Look, seed: number, mark: number | null): Colours {
  const r = new Rng(Math.floor(seed * 1e9) + 77);
  const keep = r.next();
  const trade = TRADES.includes(avatar.role);
  const layered = LAYERED.has(avatar.role);
  const suit = avatar.role === 'suit' ? linear(r.pick(SUITS)) : layered ? linear(r.pick(look.coat)) : avatar.role === 'builder' ? linear(r.pick(WORK)) : null;
  const upper = suit ?? linear(r.pick(r.chance(0.07) ? LOUD : r.chance(0.6) ? FADED : DARK));
  const lower = (!layered && suit) || linear(r.pick(r.chance(0.05) ? PALE : LEGS));
  const grey = r.range(0.75, 1.15);
  const same = (k: number): RGB => lifted(avatar.tones[k]!.map((v) => v * grey) as unknown as RGB).map((v, a) => v / Math.max(1e-4, avatar.tones[k]![a]!)) as unknown as RGB;
  const garish = Math.max(...avatar.tones[0]!) > 4 * Math.min(...avatar.tones[0]!);
  const tan = r.range(0.72, 1.02);
  const tress = light(avatar.tress ?? [1, 1, 1]);
  return {
    upper: (trade && !suit) || (keep < 0.25 && !garish && !layered) ? { rgb: same(0), w: 1 } : dye(lifted(upper), avatar.tones[0]!),
    lower: (trade && !suit) || ((keep < 0.12 && !suit) || (keep < 0.25 && suit && !garish)) && light(avatar.tones[1]!) < MUTED ? { rgb: same(1), w: 1 } : dye(lifted(lower), avatar.tones[1]!),
    hair: { rgb: linear(r.pick(avatar.role === 'elder' ? GREY : light(avatar.skin) < 0.2 ? HAIR.slice(0, BLACKEST) : HAIR)).map((v) => v / tress) as unknown as RGB, w: avatar.tress && (avatar.role === 'elder' || r.chance(0.7)) ? tress : 0 },
    coat: !look.rain.includes('clearCoat') ? { rgb: linear(r.pick(look.coat)), w: 1 } : r.chance(0.6) ? { rgb: linear(0xaeb1b4), w: r.range(0.1, 0.16) } : { rgb: linear(r.pick(PLASTIC)), w: r.range(0.26, 0.42) },
    gear: gearOf(look, r),
    // A thin line of light on a few of them.
    accent: { rgb: linear(mark ?? r.pick([0x9fd8ff, 0xff7a3d, 0xffd9a0, 0x7dffcf])), w: mark !== null || r.chance(0.3) ? 0.015 : 0 },
    skin: { rgb: [tan, tan * r.range(0.96, 1.02), tan * r.range(0.93, 1.02)], w: look.length },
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

const BACKS: readonly Piece[] = ['pack', 'sling', 'crate', 'guitar', 'rucksack', 'daypack', 'gymsack', 'slab', 'plans'];
const HEADS: readonly Piece[] = ['cap', 'beanie', 'clearCanopy', 'umbrella', 'cover'];
const RARE: readonly Piece[] = ['crate', 'guitar', 'cover'];
/** Kinds of bags, by which two are taken for the same. */
const BAGS = [...BACKS, ...HANGING];
/** Whether it hangs from a hand. */
export const hangs = (p: Piece): boolean => HANGING.has(p);
/** Somebody with another bag, carried in the same way. */
export const exchanged = (l: Look, r: Rng): Look => ({ ...l, wears: l.wears.map((p) => (HANGING.has(p) ? r.pick(ANYBODYS) : PACKS.includes(p) ? r.pick(LIGHT) : p)) });
/** Somebody without their bag. */
export const lightened = (l: Look): Look => ({ ...l, wears: l.wears.filter((p) => p !== 'straps' && !BAGS.includes(p)), burden: { ...l.burden, hanging: false, straps: 0 } });
export function keysOf(avatar: Avatar, look: Look, c: Colours, rainy: boolean): Keys {
  const on = outfit(look, rainy);
  const coated = on.includes('raincoat');
  // Clear ones show the clothes under them.
  const top = coated && c.coat.w > 0.2 ? shade({ rgb: c.coat.rgb }) : shade(c.upper, avatar.tones[0]!);
  const back = 1 + BACKS.findIndex((p) => on.includes(p));
  const head = 1 + HEADS.findIndex((p) => on.includes(p));
  const hatted = head === 1 || head === 2;
  const garment = coated ? 2000 + Math.floor(look.length * 4) * 16 + top : avatar.role === 'suit' ? (avatar.sex === 'm' ? 50 : 54) + (top % 4) : 100 + look.avatar * 16 + (top % 4 < 2 ? top % 4 : top);
  // Something seldom seen, a uniform, a sweatshirt with its hood up, or a raincoat in a loud colour.
  const rare = 1 + RARE.findIndex((p) => on.includes(p));
  const garish = (rgb: RGB): boolean => Math.max(...rgb) > Math.max(0.1, 2.5 * Math.min(...rgb));
  const own = coated ? c.coat.w > 0.2 : LAYERED.has(avatar.role);
  const loud = coated && garish(c.coat.rgb) ? 70 + top : 0;
  const bag = BAGS.findIndex((p) => on.includes(p));
  return {
    mark: rare || (TRADES.includes(avatar.role) ? 10 : avatar.role === 'hooded' && !coated ? 9 : loud),
    body: 1 + look.avatar,
    // A mat rolled up under a pack is remembered whatever its colour.
    bag: bag < 0 ? 0 : 1 + bag * 16 + (BAGS[bag] === 'rucksack' ? 0 : shade({ rgb: c.gear.rgb })),
    tone: top,
    coat: !own ? 0 : look.coat === TAN ? 1 : top === 0 || top === 1 || top === 13 ? 2 : 0,
    face: 1 + (((look.avatar * 4 + (coated ? 1 + Math.floor(look.length * 3) : 0)) * 16 + top) * 4 + (hatted ? head : 0)) * 16 + shade(c.lower, avatar.tones[1]!),
    // Everyday clothes are told apart by light and dark too, and light ones by their hue.
    shape: 1 + garment * 128 + back * 8 + head,
    few: [avatar.role === 'elder' ? 1 : 0, BALD.has(avatar.name) && !(coated && avatar.hood) && !hatted ? 1 : 0, hatted ? 1 : 0, (coated && avatar.hood) || avatar.role === 'hooded' ? 1 : 0],
  };
}
