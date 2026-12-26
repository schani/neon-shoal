import type { StyleId } from '../../model';

/** How the people of a district dress. */
export interface Fashion {
  /** How much more often than elsewhere each kind of person is met. */
  readonly who: Readonly<Record<string, number>>;
  /** Cloth of most. */
  readonly cloth: readonly number[];
  /** Strong colours, one to a person, and how many wear one. */
  readonly strong: readonly number[];
  readonly loud: number;
  /** Colours of dyed hair, and how many dye it. */
  readonly hair: readonly number[];
  readonly dyed: number;
  /** Of whatever is lit on them. */
  readonly lights: readonly number[];
  /** Shares of those who keep their coat on in dry weather, of coats one sees through, and of long ones. */
  readonly coat: number;
  readonly clear: number;
  readonly long: number;
  readonly mask: number;
  readonly phones: number;
  /** Of those who deliver. */
  readonly courier: number;
  /** Of umbrellas one sees through. */
  readonly glass: number;
}

const COAL = [0x232529, 0x2c2e31, 0x36383c, 0x42454a];
const SEA = [0x1f2a3a, 0x283649];
const MOSS = [0x3a3f2a, 0x484c34];
const BLOOD = [0x4c2326, 0x3f2023];
const EARTH = [0x4a4233, 0x3d382d];
const [ACID, MAGENTA, COBALT, ORANGE, TEAL, VIOLET] = [0xa8a832, 0x8e2656, 0x27458f, 0xb8501e, 0x1f7478, 0x553a80];
/** Of hair. */
const [BLEACH, ICE, PINK, SEAWEED, COPPER, INDIGO, LIME] = [0xb8a888, 0x8597a0, 0x7e2c52, 0x20565a, 0x96411c, 0x3c3270, 0x74803a];

/** By the style of the houses. */
export const FASHIONS: Readonly<Record<StyleId, Fashion>> = {
  // Stacks: street clothes, dyed hair, masks.
  0: { who: { teen: 1.8, hooded: 2, suit: 0.12, docker: 0.7 }, cloth: [...COAL, ...COAL, ...SEA, ...MOSS, ...BLOOD], strong: [ACID, ORANGE, MAGENTA, COBALT], loud: 0.24, hair: [PINK, LIME, SEAWEED, BLEACH, COPPER], dyed: 0.35, lights: [0xff4a6a, 0x36e0d0, 0xffb030, 0xa8ff5a], coat: 0.45, clear: 0.08, long: 0.3, mask: 0.3, phones: 0.16, courier: 0.05, glass: 0.4 },
  // Yokocho: cooks and drinkers, many of them old.
  1: { who: { elder: 2.4, suit: 0.8, teen: 0.6, docker: 0.5 }, cloth: [...COAL, ...COAL, ...BLOOD, ...BLOOD, ...SEA, ...EARTH], strong: [ORANGE, MAGENTA, ACID], loud: 0.18, hair: [BLEACH, PINK, COPPER], dyed: 0.18, lights: [0xff7a2a, 0xffc46b, 0xff3b30], coat: 0.45, clear: 0.1, long: 0.4, mask: 0.12, phones: 0.06, courier: 0.04, glass: 0.6 },
  // Spire: dark, long and spotless.
  2: { who: { suit: 3, guard: 5, coat: 2, teen: 0.1, docker: 0, builder: 0, elder: 0.8, summer: 0.5 }, cloth: [...COAL, ...COAL, ...SEA], strong: [COBALT, MAGENTA], loud: 0.06, hair: [BLEACH, ICE], dyed: 0.12, lights: [0x9fd8ff, 0xf4f0ff, 0x7dffcf], coat: 0.6, clear: 0.05, long: 0.85, mask: 0.1, phones: 0.03, courier: 0.1, glass: 0.4 },
  // Foundry: those who work there.
  3: { who: { docker: 6, builder: 14, hooded: 1.5, suit: 0, teen: 0.4, coat: 0.4, padded: 2 }, cloth: [...COAL, ...COAL, ...MOSS, ...EARTH, ...SEA], strong: [ORANGE, ACID], loud: 0.25, hair: [BLEACH, COPPER], dyed: 0.12, lights: [0xffa040, 0xff5a20, 0xfff0c0], coat: 0.45, clear: 0.03, long: 0.3, mask: 0.38, phones: 0.08, courier: 0.04, glass: 0.3 },
  // Canopy: rough cloth and filters.
  4: { who: { suit: 0.15, docker: 1.6, elder: 1.2, veiled: 1.6 }, cloth: [...MOSS, ...MOSS, ...EARTH, ...EARTH, ...COAL], strong: [ACID, TEAL, ORANGE], loud: 0.16, hair: [SEAWEED, LIME, BLEACH], dyed: 0.22, lights: [0x6dffb0, 0x9dff5a, 0x4ae0ff], coat: 0.5, clear: 0.06, long: 0.5, mask: 0.32, phones: 0.06, courier: 0.04, glass: 0.4 },
  // Vapor: clear and shiny things, neon hair.
  5: { who: { teen: 1.8, summer: 1.5, suit: 0.3, docker: 0, elder: 0.5 }, cloth: [...COAL, ...COAL, ...SEA, 0x2c2440, 0x3a2036], strong: [MAGENTA, COBALT, TEAL, VIOLET, ACID], loud: 0.3, hair: [PINK, SEAWEED, INDIGO, ICE, BLEACH, PINK], dyed: 0.55, lights: [0xff5fc0, 0x4ad8ff, 0xb07aff], coat: 0.6, clear: 0.4, long: 0.4, mask: 0.2, phones: 0.16, courier: 0.04, glass: 0.75 },
};
