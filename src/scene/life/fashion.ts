import { type Avatar, Finish, Mark, type Piece } from '../../engine';
import type { Rng, StyleId } from '../../model';

/** Changes to somebody that are no pieces: implants in the skin, make-up, dyed hair. */
export type Change = 'implant' | 'makeup' | 'dye';
type Cloth = keyof typeof Finish;
/** How often one meets each. */
type Shares<K extends string> = Readonly<Partial<Record<K, number>>>;

/** How the people of a district dress. */
export interface Fashion {
  /** How much more often than elsewhere each kind of person is met. */
  readonly who: Readonly<Record<string, number>>;
  /** Cloth of most, and what it is made of; `coats`: what coats are made of. */
  readonly cloth: readonly number[];
  readonly made: Shares<Cloth>;
  readonly coats: Shares<Cloth>;
  /** Strong colours, one to a person, and how many wear one. */
  readonly strong: readonly number[];
  readonly loud: number;
  /** Colours of dyed hair, of whatever is lit on them, and of the shells of limbs, which are worn so much. */
  readonly hair: readonly number[];
  readonly lights: readonly number[];
  readonly shells: readonly number[];
  readonly worn: number;
  /** Everybody has one of the first, which are seen from afar or shine, and one of the second. */
  readonly bold: Shares<Piece>;
  readonly small: Shares<Piece | Change>;
  /** Implants, as often as they are named. */
  readonly implants: readonly number[];
  /** Share of those who have more than one limb replaced. */
  readonly rebuilt: number;
  /** Shares of those who keep their coat on in dry weather, of coats one sees through, and of long ones. */
  readonly coat: number;
  readonly clear: number;
  readonly long: number;
  /** Of those who deliver. */
  readonly courier: number;
  /** Of umbrellas one sees through, and of those that are lit. */
  readonly glass: number;
  readonly beam: number;
}

const COAL = [0x232529, 0x2c2e31, 0x36383c, 0x42454a];
const SEA = [0x1f2a3a, 0x283649];
const MOSS = [0x3a3f2a, 0x484c34];
const BLOOD = [0x4c2326, 0x3f2023];
const EARTH = [0x4a4233, 0x3d382d];
const [ACID, MAGENTA, COBALT, ORANGE, TEAL, VIOLET] = [0xa8a832, 0x8e2656, 0x27458f, 0xb8501e, 0x1f7478, 0x553a80];
/** Of hair. */
const [BLEACH, ICE, PINK, SEAWEED, COPPER, INDIGO, LIME] = [0xb8a888, 0x8597a0, 0x7e2c52, 0x20565a, 0x96411c, 0x3c3270, 0x74803a];
/** Of machines. */
const [IRON, STEEL, BONE, INK, HAZARD, BRASS] = [0x3a3c40, 0x7c8084, 0xb8b4a8, 0x17181b, 0xb0641e, 0x7a6236];
const { templeL, templeR, jaw, neck, eye } = Mark;

/** By the style of the houses. */
export const FASHIONS: Readonly<Record<StyleId, Fashion>> = {
  // Stacks: patched street clothes, dyed hair, cheap implants, respirators.
  0: {
    who: { teen: 1.8, hooded: 2, suit: 0.12, docker: 0.7 },
    cloth: [...COAL, ...COAL, ...SEA, ...MOSS, ...BLOOD], made: { none: 4, ripstop: 3, waxed: 1.5, quilted: 1.5, reflective: 0.7 }, coats: { ripstop: 4, waxed: 3, patent: 1, quilted: 2 },
    strong: [ACID, ORANGE, MAGENTA, COBALT], loud: 0.24, hair: [PINK, LIME, SEAWEED, BLEACH, COPPER], lights: [0xff4a6a, 0x36e0d0, 0xffb030, 0xa8ff5a], shells: [IRON, STEEL, BONE, HAZARD], worn: 0.5,
    bold: { respirator: 5, rebreather: 2, nightvision: 0.7, phones: 2, headset: 2, visor: 2, band: 3, collar: 1.5, armL: 1.5, armR: 1.5, legL: 1, goggles: 1 },
    small: { dye: 5, implant: 3, mask: 2.5, wrist: 2, makeup: 1 }, implants: [templeL, templeR, jaw, jaw + neck, templeL + jaw],
    rebuilt: 0.08, coat: 0.6, clear: 0.08, long: 0.3, courier: 0.05, glass: 0.4, beam: 0.4,
  },
  // Yokocho: cooks and drinkers, lit umbrellas, the old with old implants.
  1: {
    who: { elder: 2.4, suit: 0.8, teen: 0.6, docker: 0.5 },
    cloth: [...COAL, ...COAL, ...BLOOD, ...BLOOD, ...SEA, ...EARTH], made: { none: 4, waxed: 3, patent: 1.5, quilted: 1.5 }, coats: { waxed: 4, patent: 4, ripstop: 1, quilted: 1 },
    strong: [ORANGE, MAGENTA, ACID], loud: 0.18, hair: [BLEACH, PINK, COPPER], lights: [0xff7a2a, 0xffc46b, 0xff3b30], shells: [BRASS, STEEL, IRON, BONE], worn: 0.5,
    bold: { collar: 3, armL: 2, armR: 2.5, headset: 2, band: 1.5, visor: 1.5, legR: 1, phones: 1, goggles: 1, respirator: 1 },
    small: { implant: 5, wrist: 3, dye: 1.5, mask: 1, glasses: 1, makeup: 0.7 }, implants: [templeL, templeR, templeL + templeR, jaw, neck, eye, templeR + eye],
    rebuilt: 0.1, coat: 0.6, clear: 0.1, long: 0.4, courier: 0.04, glass: 0.6, beam: 0.75,
  },
  // Spire: dark, long and spotless, high collars, monocles, chrome one hardly sees.
  2: {
    who: { suit: 3, guard: 8, coat: 2, teen: 0.1, docker: 0, builder: 0, elder: 0.8, summer: 0.5 },
    cloth: [...COAL, ...COAL, ...SEA], made: { none: 6, patent: 2, waxed: 1 }, coats: { patent: 5, waxed: 3, foil: 0.7, ripstop: 1 },
    strong: [COBALT, MAGENTA], loud: 0.06, hair: [BLEACH, ICE], lights: [0x9fd8ff, 0xf4f0ff, 0x7dffcf], shells: [INK, INK, STEEL], worn: 0.1,
    bold: { collar: 5, monocle: 5, visor: 2.5, nightvision: 0.4, headset: 3, armR: 0.8, armL: 0.6 },
    small: { implant: 6, wrist: 4, dye: 1, glasses: 0.5, mask: 0.7 }, implants: [eye, neck, templeR, neck + eye, templeL + neck],
    rebuilt: 0.05, coat: 0.75, clear: 0.05, long: 0.85, courier: 0.1, glass: 0.4, beam: 0.5,
  },
  // Foundry: lifting frames, lamps on helmets, scorched prostheses.
  3: {
    who: { docker: 6, builder: 22, hooded: 1.5, suit: 0, teen: 0.4, coat: 0.4, padded: 2 },
    cloth: [...COAL, ...COAL, ...MOSS, ...EARTH, ...SEA], made: { none: 3, waxed: 4, reflective: 3, ripstop: 2 }, coats: { waxed: 5, reflective: 3, ripstop: 2 },
    strong: [ORANGE, ACID], loud: 0.25, hair: [BLEACH, COPPER], lights: [0xffa040, 0xff5a20, 0xfff0c0], shells: [HAZARD, IRON, IRON, STEEL], worn: 0.7,
    bold: { goggles: 3, nightvision: 1, lightbar: 2, respirator: 2.5, rebreather: 2, band: 3, armR: 3, armL: 1.5, legL: 1, legR: 1, headset: 1, spine: 1.5 },
    small: { mask: 3, implant: 3, wrist: 2.5, dye: 0.7 }, implants: [templeL, jaw, neck, templeR + jaw],
    rebuilt: 0.12, coat: 0.6, clear: 0.03, long: 0.3, courier: 0.04, glass: 0.3, beam: 0.3,
  },
  // Canopy: filters, rough cloth, threads that glow.
  4: {
    who: { suit: 0.15, docker: 1.6, elder: 1.2 },
    cloth: [...MOSS, ...MOSS, ...EARTH, ...EARTH, ...COAL], made: { none: 5, waxed: 3, ripstop: 2 }, coats: { waxed: 5, ripstop: 3, quilted: 1 },
    strong: [ACID, TEAL, ORANGE], loud: 0.16, hair: [SEAWEED, LIME, BLEACH], lights: [0x6dffb0, 0x9dff5a, 0x4ae0ff], shells: [BONE, IRON, BRASS], worn: 0.45,
    bold: { respirator: 3, rebreather: 2.5, collar: 3, band: 3, goggles: 2, armL: 1, armR: 1, headset: 1, visor: 1, legL: 0.7 },
    small: { mask: 2.5, implant: 3, dye: 2.5, makeup: 2, wrist: 2 }, implants: [neck, neck, templeL, templeR, jaw],
    rebuilt: 0.06, coat: 0.6, clear: 0.06, long: 0.5, courier: 0.04, glass: 0.4, beam: 0.5,
  },
  // Vapor: clear vinyl, foil, neon hair, make-up that glows.
  5: {
    who: { teen: 1.8, summer: 1.5, suit: 0.3, docker: 0, elder: 0.5 },
    cloth: [...COAL, ...COAL, ...SEA, 0x2c2440, 0x3a2036], made: { none: 3, patent: 4, foil: 0.8, vinyl: 1, quilted: 1 }, coats: { patent: 4, foil: 1.5, vinyl: 2.5 },
    strong: [MAGENTA, COBALT, TEAL, VIOLET, ACID], loud: 0.3, hair: [PINK, SEAWEED, INDIGO, ICE, BLEACH], lights: [0xff5fc0, 0x4ad8ff, 0xb07aff], shells: [BONE, INK, STEEL], worn: 0.2,
    bold: { visor: 5, collar: 3, phones: 2, headset: 2, band: 2, monocle: 1, armL: 1, armR: 1, legL: 1, legR: 1, respirator: 1 },
    small: { dye: 6, makeup: 5, implant: 2, wrist: 2, mask: 1 }, implants: [eye, templeL + templeR, neck, eye + jaw],
    rebuilt: 0.08, coat: 0.75, clear: 0.4, long: 0.4, courier: 0.04, glass: 0.75, beam: 0.7,
  },
};

/** One of them, by how often one meets it. */
export function drawn<K extends string>(shares: Shares<K>, r: Rng): K {
  const all = Object.entries(shares) as [K, number][];
  let left = r.next() * all.reduce((sum, [, n]) => sum + n, 0);
  return (all.find(([, n]) => (left -= n) < 0) ?? all[0]!)[0];
}

/** What sits in the same place. */
const PLACES: readonly (readonly Piece[])[] = [
  ['visor', 'monocle', 'goggles', 'nightvision', 'glasses'],
  ['goggles', 'nightvision', 'headset', 'lightbar', 'cap', 'beanie'],
  ['respirator', 'rebreather', 'mask'],
  ['headset', 'phones'],
  ['band', 'spine', 'frame', 'straps', 'sling', 'raincoat'],
  ['collar', 'raincoat'],
  ['wrist', 'armL'],
];
/** What a hat or a hood leaves no room for. */
const BROW: readonly Piece[] = ['goggles', 'nightvision', 'lightbar'];
const EARS: readonly Piece[] = ['headset', 'phones'];
/** What hides a face. */
const HIDING: readonly Piece[] = ['visor', 'nightvision', 'respirator', 'rebreather', 'mask', 'glasses', 'goggles'];
const LIMBS: readonly Piece[] = ['armL', 'armR', 'legL', 'legR'];
/** Tries to find something that fits. */
const TRIES = 5;
/** Share of people who have more on them than two things. */
const MORE = 0.35;
/** Of those rebuilt, so many are no humans. */
const ANDROIDS = 0.15;

/** What is replaced, added or dyed on somebody besides their clothes. */
export interface Flair {
  pieces: Piece[];
  /** Implants, see Mark; make-up, 0 for none. */
  marks: number;
  makeup: number;
  dyed: boolean;
}

/** Deals out what makes somebody one of these streets, besides what they wear already. `face`: it is to be seen. `hooded`: they have a hood up or a helmet on. */
export function flairOf({ from, avatar, wears, face, hooded }: { from: StyleId; avatar: Avatar; wears: readonly Piece[]; face: boolean; hooded: boolean }, r: Rng): Flair {
  const { bold, small, implants, rebuilt } = FASHIONS[from];
  const { role, wear, tress } = avatar;
  const flair: Flair = { pieces: [], marks: 0, makeup: 0, dyed: false };
  const { pieces } = flair;
  const on = (p: Piece): boolean => wears.includes(p) || pieces.includes(p);
  const fits = (p: Piece): boolean => !(role === 'veiled' && HIDING.includes(p)) && !!wear[p as keyof typeof wear]?.[0]?.[1] && !on(p) && !(face && HIDING.includes(p)) && !(hooded && (BROW.includes(p) || EARS.includes(p))) && !PLACES.some((place) => place.includes(p) && place.some(on));
  const add = (one: Piece | Change): boolean => {
    if (one === 'implant') flair.marks ||= r.pick(implants);
    else if (one === 'makeup') flair.makeup ||= 1 + r.int(3);
    else if (one === 'dye') {
      if (!tress || (role === 'elder' && r.chance(0.7))) return false;
      flair.dyed = true;
    } else if (fits(one)) pieces.push(one);
    else return false;
    return true;
  };
  const deal = (of: Shares<Piece | Change>): void => {
    for (let k = 0; k < TRIES; k++) if (add(drawn(of, r))) return;
  };
  if (r.chance(role === 'elder' ? rebuilt * 1.5 : rebuilt)) {
    if (role !== 'elder' && r.chance(ANDROIDS) && LIMBS.every(fits)) return { ...flair, pieces: [...LIMBS], marks: Mark.shell };
    if (from === 3 && r.chance(0.5)) add('frame');
    pieces.push(...r.pick([['armL', 'armR'], ['legL', 'legR'], ['armR', 'legL'], ['armL', 'armR', 'legR']] as const).filter(fits));
  } else if (role === 'builder' && r.chance(0.7)) add('lightbar');
  if (!pieces.length) deal(bold);
  deal(small);
  if (r.chance(MORE)) deal(r.chance(0.5) ? bold : small);
  return flair;
}
