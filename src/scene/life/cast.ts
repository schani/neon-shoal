import { type Avatar, coatOver, type Crowd, Finish, Hold, linear, Paint, type Piece } from '../../engine';
import { Rng, type StyleId } from '../../model';
import { drawn, FASHIONS, type Flair, flairOf } from './fashion';
import type { Keys } from './lookalikes';
import type { Burden } from './manners';

/** What somebody looks like; decided once from their seed. */
export interface Look {
  avatar: number;
  /** The district whose fashion they follow. */
  from: StyleId;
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
  /** Implants, make-up and dyed hair. */
  flair: Omit<Flair, 'pieces'>;
}

export const carriesBrolly = (l: Look): boolean => l.rain.includes('umbrella');
/** Caught in the rain with nothing overhead. */
export const caught = (l: Look): boolean => !l.rain.length && !l.burden.hooded;
const UNDER_HOOD: readonly Piece[] = ['cap', 'beanie', 'phones', 'headset', 'goggles'];
const UNDER_COAT: readonly Piece[] = ['band', 'collar', 'spine', 'frame'];
/** What somebody has on, dry or in the rain. */
export function outfit({ wears, rain, burden }: Look, rainy: boolean): readonly Piece[] {
  const on = rainy ? [...wears, ...rain] : wears;
  return on.includes('raincoat') ? on.filter((p) => !UNDER_COAT.includes(p) && !(burden.hooded && UNDER_HOOD.includes(p))) : on;
}
const COAT: readonly Piece[] = ['raincoat', 'clearCoat'];
/** Somebody who keeps their raincoat on when the rain is over. */
export const kept = (l: Look): Look => ({ ...l, wears: [...l.wears, ...l.rain.filter((p) => COAT.includes(p))], rain: l.rain.filter((p) => !COAT.includes(p)) });

type RGB = readonly [number, number, number];

/** Few wear something pale: concrete, bone, silver. */
const PALE = [0x8b9096, 0xa6aaad, 0xb9b4a6, 0x777d83, 0x9a968c];
const LEGS = [0x1f2124, 0x2a2c30, 0x34373b, 0x2b3037, 0x3a3a34, 0x262b33, 0x33302c];
/** Clear raincoats with a tint: acid, pink, blue, green, smoke, frosted. */
const PLASTIC = [0xb09c3c, 0xa84a74, 0x4a86a4, 0x4f8c7c, 0x2a2e34, 0x2a2e34, 0xa9adab];
/** Of builders. */
const WORK = [0x262b33, 0x9c4a24, 0x44483a, 0x8f7a2c, 0x2f3135];
const SUITS = [0x1d1e21, 0x26282d, 0x20283a, 0x2f3136, 0x2b2426, 0x35383d];
const LEATHER = [0x0f0e0e, 0x1f1712, 0x161a20, 0x33363b, 0x3a1c1c, 0x2f3b2f];
const FRUIT = [0xa8622a, 0x8a8a3a, 0x7a3a30, 0x9a7a3a];
const MASK = [0x0b0c0e, 0x15171a, 0x1c2024, 0x4a555c];
const BROLLY = [0x07080a, 0x0a0c10, 0x0c0a0a, 0x141c2e, 0x18281f, 0x2e1014, 0x3a3d40];
const HAIR = [0x2c2420, 0x2e2520, 0x312620, 0x372a22, 0x3f2f25, 0x49382b, 0x574534, 0x452f27];
/** Of the old. */
const GREY = [0x544a41, 0x6f655a, 0x8a8177, 0xa0978c];
/** So many of the first go with dark skin. */
const BLACKEST = 4;
/** Coats, padded jackets and raincoats, up to which share of people: black and charcoal, wet navy, olive, oxblood. The others' are in a strong colour. */
const COATS = [
  [0.46, [0x1e1f22, 0x26282b, 0x303236, 0x3c3f44]],
  [0.62, [0x1f2a3a, 0x283649]],
  [0.74, [0x3a3f2a, 0x484c34]],
  [0.84, [0x4c2326, 0x3f2023]],
] as const;

/** Clothes of a trade: nobody else wears them, nothing goes over them, and there are few in the street. */
const TRADES = ['chef', 'builder', 'guard'];
/** How common each kind of person is among those who walk; the others count 1. */
const COMMON: Readonly<Record<string, number>> = { chef: 0, builder: 0.01, guard: 0.01, docker: 0.35, veiled: 0.35, suit: 0.8, kit: 1.3, hooded: 0.4, coat: 1.2, summer: 0.8, elder: 0.55, android: 0.9 };
/** Clothes of another century: made of something else now, and seldom met, or not at all. */
const DATED = new Set(['Business_Female_02', 'Construction_Male_01', 'Delivery_Male_01', 'Female_Adult_05', 'Female_Adult_09', 'Female_Adult_14', 'Male_Adult_01', 'Male_Adult_02', 'Male_Adult_03', 'Male_Adult_12', 'Male_Adult_13']);
const GONE = new Set(['Business_Male_07', 'Female_Adult_02', 'Female_Adult_11', 'Male_Adult_14']);
/** Who is in a shirt or in techwear, which are rarely made of anything else. */
const SHIRTS = ['summer', 'teen', 'kit'];
const SELDOM = 0.6;
/** Bare shoulders or arms: in rain only under a coat. */
export const BARE = new Set(['Construction_Male_04', 'Female_Adult_01', 'Female_Adult_03', 'Female_Adult_08', 'Female_Adult_13', 'Female_Adult_17', 'Male_Adult_01', 'Male_Adult_06', 'Male_Adult_08', 'Male_Adult_09', 'Male_Adult_20', 'Sports_Female_02']);
/** What comes in any colour, above and below, of the clothes that are else as they were made. */
const DYED: Readonly<Record<string, readonly [boolean, boolean]>> = { Business_Female_02: [true, false], Business_Female_03: [true, false], Delivery_Male_01: [true, true], Male_Adult_02: [false, true], Male_Adult_03: [true, false] };
const GREYING = new Set(['Business_Female_02', 'Male_Adult_03', 'Male_Adult_14']);
/** Outfits one remembers. */
const STRIKING = ['Business_Male_07', 'Construction_Male_01', 'Female_Adult_02', 'Male_Adult_01'];
const BALD = new Set(['Business_Male_04', 'Business_Male_07', 'Male_Adult_13', 'Male_Adult_14']);
/** Of those whose coat has a hood, up, so many wear it in dry weather. */
const HOODS = 0.5;
/** Share of those out in the rain who have a coat or a hood: a raincoat fits fewer of the women's bodies. */
const COATED = { f: 0.64, m: 0.96 };
/** Coats, hoods and robes that need nothing over them. */
const THEIR_OWN = new Set(['coat', 'padded', 'hooded', 'veiled', 'kit', 'android']);
/** Whether somebody would rather be indoors in this weather: in the rain with bare arms, or in nothing against it. */
export const misplaced = ({ role, name }: Avatar, look: Look, rainy: boolean, roll: number): boolean => rainy && !outfit(look, true).includes('raincoat') && (BARE.has(name) || (!THEIR_OWN.has(role) && roll < 0.5));
/** Those of them that come in any colour. */
const LAYERED = new Set(['coat', 'padded']);
/** Whether straps and slings fit over what somebody wears: not over a veil, nor a hood that lies on the shoulders. */
const strappable = ({ role, name, wear }: Avatar): boolean => wear.straps[0]![1] > 0 && role !== 'veiled' && name !== 'Male_Adult_04';
/** Whether a raincoat fits over what somebody wears. */
const coatable = ({ wear, hat, loose, role }: Avatar): boolean => wear.raincoat[0]![1] > 0 && !hat && !loose && role !== 'veiled';

export type Part = 'walker' | 'cook' | 'vendor' | 'resident' | 'sailor' | 'guard';
const PARTS: Readonly<Record<Exclude<Part, 'walker'>, Readonly<Record<string, number>>>> = {
  cook: { ...COMMON, chef: 4, builder: 0, guard: 0, suit: 0, veiled: 0 },
  vendor: { ...COMMON, builder: 0, guard: 0, suit: 0.1, docker: 1 },
  sailor: { ...COMMON, builder: 0, guard: 0, suit: 0, docker: 2 },
  resident: { ...COMMON, builder: 0, guard: 0, android: 0 },
  guard: { ...COMMON, guard: 1e6 },
};

const weights = new Map<string, number[]>();
/** Up to which number each body of a sex is drawn in a district. `coated`: among those who have something against the rain, or among the others; null for anybody. */
function weightsOf(avatars: readonly Avatar[], part: Part, from: StyleId, sex: Avatar['sex'], rainy: boolean, coated: boolean | null): number[] {
  const key = [avatars.length, part, from, sex, rainy, coated].join();
  let up = weights.get(key);
  if (up) return up;
  const share = part === 'walker' ? COMMON : PARTS[part];
  let sum = 0;
  up = avatars.map((a) => {
    const has = coatable(a) || THEIR_OWN.has(a.role);
    const out = !rainy || (coated === null ? !BARE.has(a.name) : has === coated && (coated || !BARE.has(a.name)));
    return (sum += out && a.sex === sex && (a.role === 'kit' || !GONE.has(a.name)) ? (share[a.role] ?? 1) * (FASHIONS[from].who[a.role] ?? 1) * (a.role !== 'kit' && DATED.has(a.name) ? SELDOM : 1) : 0);
  });
  weights.set(key, up);
  return up;
}

/** `habit`: picks the hat, the sex, and who has a coat, so that whoever is taken for not looking like others is not taken for these; and the colour of the coat. `from`: the district whose fashion they follow. `body`: the name of the one body somebody has. */
export function castFor(avatars: readonly Avatar[], part: Part, seed: number, rainy: boolean, habit: number, from: StyleId, body?: string): Look {
  const r = new Rng(Math.floor(seed * 1e9) + 11);
  const free = part === 'walker' || part === 'resident';
  const fashion = FASHIONS[from];
  const theirs = (habit * 7) % 1 < 0.5 ? 'f' : 'm';
  const upTo = weightsOf(avatars, part, from, theirs, rainy, part === 'walker' ? (habit * 31) % 1 < COATED[theirs] : null);
  const at = r.next() * upTo.at(-1)!;
  const avatar = Math.max(0, body ? avatars.findIndex((a) => a.name === body) : upTo.findIndex((w) => at < w));
  const { name, role, hat, sex, skirt, hem, bald, cards, hood, wear } = avatars[avatar]!;
  const [coats, bare] = [coatable(avatars[avatar]!), BARE.has(name)];
  const old = role === 'elder';
  const [trade, android] = [TRADES.includes(role), role === 'android'];
  // A coat for any weather, its hood up if it has one.
  const day = coats && free && part !== 'resident' && !trade && r.chance(hood ? fashion.coat * HOODS : fashion.coat);
  const up = day && hood;
  const wears: Piece[] = [];
  const rain: Piece[] = [];
  let hanging = false;
  if (free && !trade) {
    const straps = strappable(avatars[avatar]!);
    const courier = part === 'walker' && straps && !day && !(rainy && bare) && r.chance(fashion.courier);
    if (courier) wears.push('crate', 'straps');
    else if (role === 'suit') {
      const bag = r.next();
      if (bag < 0.18) wears.push(sex === 'f' ? 'purse' : 'box');
      else if (bag < 0.28) wears.push('box');
      else if (bag < 0.34 && !day) wears.push('sling');
      else if (bag < 0.44 && !day) wears.push('slab', 'straps');
    } else {
      // Few put a coat on over straps.
      const back = !straps || day || (rainy && coats && (bare || r.chance(0.85))) ? 1 : r.next();
      if (back < 0.13) wears.push(r.pick(role === 'teen' ? SCHOOL : PACKS), 'straps');
      else if (back < 0.18) wears.push('sling');
      else if (back < 0.192) wears.push('guitar', 'straps');
      if (!wears.includes('guitar') && !wears.includes('rucksack') && r.chance(0.13)) wears.push(r.pick(sex === 'f' ? HERS : HIS));
    }
    hanging = wears.some((w) => HANGING.has(w));
  }
  const hatted = bald || (BALD.has(name) && wear.beanie[0]![1] > 0 && wear.cap[0]![1] > 0 && part !== 'resident' && habit < 0.4);
  if (hatted) wears.push(r.chance(0.65) ? 'beanie' : 'cap');
  const covered = hat || hatted || !wear.cap[0]![1] || role === 'hooded' || role === 'veiled' || role === 'suit';
  if (!covered && part !== 'resident' && habit < (role === 'teen' ? 0.25 : 0.085)) wears.push('cap');
  else if (!covered && part !== 'resident' && habit > 0.25 && habit < (rainy ? 0.31 : 0.28)) wears.push('beanie');
  const shelter = r.next();
  const fits = coats && !wears.includes('straps') && !wears.includes('sling');
  const clear = !cards && !bare && r.chance(fashion.clear) ? (['clearCoat'] as const) : [];
  // Whoever is in a shirt rather takes a coat.
  const under = !fits ? 0.88 : !hood ? 0.8 : bare ? 0 : role === 'summer' || role === 'teen' ? 0.25 : 0.55;
  const brolly = part === 'resident' || (free && !trade && !android && !up && !wears.includes('crate') && !wears.includes('guitar') && !wears.includes('plans') && shelter < under);
  // Nobody has an umbrella over their hood.
  if (day) wears.push('raincoat', ...clear);
  // The face of a resident is on their card.
  const { pieces, ...flair } = flairOf({ from, avatar: avatars[avatar]!, wears, face: part === 'resident', hooded: up || role === 'hooded' || role === 'veiled' }, r);
  wears.push(...pieces);
  if (!day && fits && !(hood && brolly) && (part === 'sailor' || (part === 'walker' && !trade && (!hood || bare || shelter > under + 0.04)))) rain.push('raincoat', ...clear);
  if (brolly) rain.push('umbrella', r.chance(fashion.glass) ? 'clearCanopy' : 'canopy', ...(r.chance(fashion.beam) ? (['beam'] as const) : []));
  if (!rain.length && free && !trade && !android && !up && !hanging && !wears.includes('cap') && shelter > 0.965) rain.push('cover');
  const wide = (r.next() + r.next() - 1) * 0.085;
  const coat = day || rain.includes('raincoat');
  const cloth = (habit * 23) % 1;
  return {
    avatar, from,
    size: role === 'teen' ? r.range(0.89, 0.96) : old ? r.range(0.91, 0.99) : sex === 'm' ? r.range(0.945, 1.05) : r.range(0.945, 1.035),
    girth: r.chance(old ? 0.45 : 0.16) ? r.range(0.008, 0.018) : r.range(-0.002, 0.006),
    breadth: 1 + wide - (role === 'teen' ? 0.05 : 0),
    stoop: old && r.chance(0.4) ? r.range(0.25, 1) : 0,
    wears, rain, length: Math.max(r.chance(fashion.long) ? r.range(0.8, 0.98) : r.chance(0.5) ? r.range(0.6, 0.72) : r.range(0.42, 0.55), coatOver(hem)),
    coat: COATS.find(([share]) => cloth < share)?.[1] ?? fashion.strong,
    burden: { hanging, straps: wears.includes('straps') ? Hold.strap : wears.includes('sling') ? Hold.sling : 0, coat: coat || skirt, hooded: (coat && hood) || role === 'hooded' || android },
    flair,
  };
}
/** What hangs from a hand, and what people have on their backs. */
const HANGING = new Set<Piece>(['bag', 'box', 'tote', 'sack', 'purse', 'holdall', 'net']);
const HIS: readonly Piece[] = ['bag', 'tote', 'sack', 'box', 'holdall', 'net'];
const HERS: readonly Piece[] = ['bag', 'tote', 'sack', 'purse', 'purse', 'holdall', 'net'];
const ANYBODYS: readonly Piece[] = ['bag', 'tote', 'sack', 'holdall', 'net'];
const LIGHT: readonly Piece[] = ['pack', 'daypack', 'slab', 'slab'];
const PACKS: readonly Piece[] = ['pack', 'daypack', 'gymsack', 'slab', 'slab', 'rucksack', 'plans'];
const SCHOOL: readonly Piece[] = ['daypack', 'pack', 'slab', 'slab'];

const light = (c: RGB): number => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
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
/** Of what shines: metal, and clear or lacquered things may be black. */
const FOIL = [0x9da2a6, 0x7f8790, 0x8f8a80];
const SHINY: readonly number[] = [Finish.patent, Finish.foil, Finish.vinyl];
/** Trousers are made of fewer things. */
const LEGGED: Readonly<Record<number, number>> = { [Finish.quilted]: Finish.ripstop, [Finish.foil]: Finish.patent };
/** Cloth of some kind in a colour: the one photographed, dyed, or something else. */
const sewn = (kind: number, to: RGB, from: RGB): Tone => (kind ? { rgb: SHINY.includes(kind) ? to : lifted(to), w: 1 } : dye(lifted(to), from));
export type Colours = Record<Exclude<keyof typeof Paint, 'worn'>, Tone>;

/** Colour of a bag, or else of an umbrella, which is plain, has a band or two colours. `loud`: it is what stands out on them. */
export function gearOf({ wears, rain, from }: Look, r: Rng, loud = r.chance(0.35)): Colours['gear'] {
  const has = (p: Piece): boolean => wears.includes(p);
  const { cloth, strong } = FASHIONS[from];
  const of = has('net') ? FRUIT : loud ? strong : r.chance(0.2) ? PALE : has('box') || has('purse') || (has('sling') && r.chance(0.35)) ? LEATHER : has('straps') || has('holdall') || has('guitar') ? cloth : rain.includes('canopy') ? BROLLY : has('mask') ? MASK : cloth;
  return { rgb: linear(r.pick(of)), w: r.chance(0.8) ? 0 : r.pick([1, 1, 2]) };
}

/** Somebody's colours, as the engine wants them. `mark` is a resident's own colour. */
export function coloursOf(avatar: Avatar, look: Look, seed: number, mark: number | null): Colours {
  const r = new Rng(Math.floor(seed * 1e9) + 77);
  const { cloth, made: cloths, coats, strong, loud, hair, lights, shells, worn } = FASHIONS[look.from];
  const { marks, makeup, dyed } = look.flair;
  const trade = TRADES.includes(avatar.role);
  const layered = LAYERED.has(avatar.role);
  // One thing of a strong colour: what they wear above or what they carry.
  const stands = r.chance(loud) ? r.next() : 1;
  const bright = linear(r.pick(strong));
  const suit = avatar.role === 'suit' ? linear(r.pick(SUITS)) : layered ? linear(r.pick(look.coat)) : avatar.role === 'builder' || avatar.role === 'chef' ? linear(r.pick(avatar.role === 'chef' ? cloth : WORK)) : null;
  const upper = suit ?? (stands < 0.5 ? bright : linear(r.pick(r.chance(0.12) ? PALE : cloth)));
  const lower = (!layered && suit) || linear(r.pick(r.chance(0.05) ? PALE : LEGS));
  const grey = r.range(0.75, 1.15);
  /** The colour it was photographed in, or nearly. */
  const made = (k: number): Tone => (kit ? { rgb: [1, 1, 1], w: 0 } : { rgb: lifted(avatar.tones[k]!.map((v) => v * grey) as unknown as RGB).map((v, a) => v / Math.max(1e-4, avatar.tones[k]![a]!)) as unknown as RGB, w: 1 });
  const sheer = look.wears.includes('clearCoat') || look.rain.includes('clearCoat');
  const tan = r.range(0.72, 1.02);
  const tress = light(avatar.tress ?? [1, 1, 1]);
  const old = avatar.role === 'elder' || (avatar.role === 'kit' && GREYING.has(avatar.name));
  const kit = avatar.role === 'kit' || avatar.role === 'android';
  const dated = !kit && DATED.has(avatar.name);
  const [top, bottom] = kit ? (DYED[avatar.name] ?? [false, false]) : [!trade || suit, !trade || suit];
  const above = trade || kit || (!dated && SHIRTS.includes(avatar.role) && r.chance(0.7)) ? 0 : Finish[drawn(cloths, r)] || (dated ? Finish.waxed : 0);
  const legs = avatar.role === 'suit' ? above : trade || kit || r.chance(0.5) ? 0 : Finish[drawn(cloths, r)];
  const below = LEGGED[legs] ?? legs;
  const locks = linear(r.pick(old ? GREY : light(avatar.skin) < 0.2 ? HAIR.slice(0, BLACKEST) : HAIR));
  return {
    upper: !top ? made(0) : sewn(above, above === Finish.foil && stands >= 0.5 ? linear(r.pick(FOIL)) : upper, avatar.tones[0]!),
    lower: !bottom ? made(1) : sewn(below, lower, avatar.tones[1]!),
    hair: { rgb: locks.map((v) => v / tress) as unknown as RGB, w: avatar.tress && (old || r.chance(0.7)) ? tress : 0 },
    coat: !sheer ? { rgb: linear(r.pick(look.coat)), w: 1 } : r.chance(0.6) ? { rgb: linear(0xaeb1b4), w: r.range(0.1, 0.16) } : { rgb: linear(r.pick(PLASTIC)), w: r.range(0.26, 0.42) },
    gear: gearOf(look, r, stands < 0.5 ? false : stands < 1 || r.chance(0.2)),
    accent: { rgb: linear(mark ?? r.pick(lights)), w: r.range(0.6, 1.3) },
    skin: { rgb: [tan, tan * r.range(0.96, 1.02), tan * r.range(0.93, 1.02)], w: look.length },
    finish: { rgb: [above, below, Finish[drawn(coats, r)]], w: 0 },
    marks: { rgb: [marks, makeup, 0], w: 0 },
    tips: { rgb: linear(r.pick(hair)), w: !dyed ? 0 : r.chance(0.12) ? -1 : r.range(0.03, 0.2) },
    chrome: { rgb: linear(r.pick(shells)), w: avatar.role === 'android' ? 0.2 : worn * r.range(0.5, 1) },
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

/** Which sixth of the circle of colours one lies in. */
function hue([r, g, b]: RGB): number {
  const [low, high] = [Math.min(r, g, b), Math.max(r, g, b)];
  const at = high === r ? (g - b) / (high - low) : high === g ? 2 + (b - r) / (high - low) : 4 + (r - g) / (high - low);
  return Math.floor(at + 6) % 6;
}

const BACKS: readonly Piece[] = ['pack', 'sling', 'crate', 'guitar', 'rucksack', 'daypack', 'gymsack', 'slab', 'plans'];
const HEADS: readonly Piece[] = ['cap', 'beanie', 'clearCanopy', 'umbrella', 'cover'];
const RARE: readonly Piece[] = ['crate', 'guitar', 'cover', 'frame', 'spine', 'lightbar'];
/** What changes a face. */
const FACED: readonly Piece[] = ['mask', 'respirator', 'rebreather', 'visor', 'nightvision'];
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
  const top = coated && c.coat.w > 0.2 ? shade({ rgb: c.coat.rgb }) : shade(c.upper, c.finish.rgb[0] ? undefined : avatar.tones[0]!);
  const back = 1 + BACKS.findIndex((p) => on.includes(p));
  const head = 1 + HEADS.findIndex((p) => on.includes(p));
  const hatted = head === 1 || head === 2;
  const garment = coated ? 2000 + (Math.floor(look.length * 4) * 2 + (avatar.hood ? 1 : 0)) * 16 + top : avatar.role === 'suit' ? (avatar.sex === 'm' ? 50 : 54) + (top % 4) : 100 + look.avatar * 16 + (top % 4 < 2 ? top % 4 : top);
  // Something seldom seen, a uniform, a sweatshirt with its hood up, or a raincoat in a loud colour.
  const rare = 1 + RARE.findIndex((p) => on.includes(p));
  const garish = (rgb: RGB): boolean => Math.max(...rgb) > Math.max(0.1, 2.5 * Math.min(...rgb));
  const own = coated ? c.coat.w > 0.2 : LAYERED.has(avatar.role);
  const loud = coated && garish(c.coat.rgb) ? 70 + hue(c.coat.rgb) : 0;
  const bag = BAGS.findIndex((p) => on.includes(p));
  return {
    mark: rare || (avatar.role === 'android' ? 11 : TRADES.includes(avatar.role) ? 10 : avatar.role === 'hooded' && !coated ? 9 : avatar.role === 'kit' && !coated && STRIKING.includes(avatar.name) ? 12 + STRIKING.indexOf(avatar.name) : loud),
    body: 1 + look.avatar,
    // A mat rolled up under a pack is remembered whatever its colour.
    bag: bag < 0 ? 0 : 1 + bag * 16 + (BAGS[bag] === 'rucksack' ? 0 : shade({ rgb: c.gear.rgb })),
    tone: top,
    coat: own && garish(coated ? c.coat.rgb : c.upper.rgb) ? 1 : 0,
    face: 1 + ((((look.avatar * 4 + (coated ? 1 + Math.floor(look.length * 3) : 0)) * 16 + top) * 4 + (hatted ? head : 0)) * 16 + shade(c.lower, c.finish.rgb[1] ? undefined : avatar.tones[1]!)) * 32 + (FACED.some((p) => on.includes(p)) ? 16 : 0) + (c.tips.w ? shade({ rgb: c.tips.rgb }) : 0),
    // Everyday clothes are told apart by light and dark too, and light ones by their hue.
    shape: 1 + garment * 128 + back * 8 + head,
    few: [avatar.role === 'elder' ? 1 : 0, BALD.has(avatar.name) && !(coated && avatar.hood) && !hatted ? 1 : 0, hatted ? 1 : 0, (coated && avatar.hood) || avatar.role === 'hooded' ? 1 : 0],
  };
}
