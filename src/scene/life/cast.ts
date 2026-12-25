import { type Avatar, type Crowd, linear, Paint, type Piece } from '../../engine';
import { Rng } from '../../model';

/** What somebody looks like; decided once from their seed. */
export interface Look {
  avatar: number;
  size: number;
  girth: number;
  /** Worn in any weather. */
  wears: readonly Piece[];
  /** Added when it rains: a raincoat, or an umbrella. */
  rain: readonly Piece[];
}

export const carriesBrolly = (l: Look): boolean => l.rain.includes('umbrella');
/** 1 for a coat that hides what is under it, 0.5 for a clear one. */
export const coatOf = (on: readonly Piece[]): number => (on.includes('coat') || on.includes('hood') ? 1 : on.includes('clearHood') ? 0.5 : 0);

type RGB = readonly [number, number, number];

/** Cloth of a wet city: blacks, greys, navy, olive, brown, and a rare faded colour. */
const DARK = [0x26282c, 0x2c2f34, 0x34363b, 0x3d4045, 0x283142, 0x313c4e, 0x3a3d33, 0x45463a, 0x47392d, 0x3f332d, 0x4b4e54, 0x2f3b3e];
const FADED = [0x6d7073, 0x7a7468, 0x5e493a, 0x4c5b69, 0x66403a, 0x55614f, 0x8a8478, 0x9a958c, 0x5f6b7a];
const LEGS = [0x232529, 0x2a2c31, 0x2e333d, 0x353a45, 0x3c3934, 0x43464c, 0x2d3a4b];
/** Raincoats: rubber and vinyl, mostly dark. */
const RUBBER = [0x20252a, 0x282d32, 0x2c312c, 0x24303c, 0x3c221e, 0x5c4a1e, 0x454b50, 0x1d2c2a, 0x59636b, 0x6e6a5c, 0x34465c, 0x4c5442];
const WOOL = [0x222428, 0x2a2b2f, 0x32302e, 0x3e362e, 0x2b323d, 0x4a453d, 0x363b3f, 0x6b6151, 0x5d6064];
const BROLLY = [0x050506, 0x07080a, 0x0a0c10, 0x0c0a0a, 0x0a1016, 0x1c0a0a, 0x141210];
const HAIR = [0x0d0b0a, 0x120e0c, 0x1a1310, 0x2a1d15, 0x3a2a1e, 0x4a4643];

const byRole = (avatars: readonly Avatar[], roles: readonly string[]): number[] => avatars.flatMap((a, i) => (roles.includes(a.role) ? [i] : []));

export type Part = 'walker' | 'cook' | 'vendor' | 'resident' | 'sailor';

export function castFor(avatars: readonly Avatar[], part: Part, seed: number, body?: string): Look {
  const r = new Rng(Math.floor(seed * 1e9) + 11);
  const pool =
    part === 'cook' ? byRole(avatars, ['chef', 'casual', 'elder']) : part === 'vendor' || part === 'sailor' ? byRole(avatars, ['casual', 'elder', 'docker', 'hooded']) : avatars.map((_, i) => i).filter((i) => !['chef', 'builder', 'guard'].includes(avatars[i]!.role) || (part !== 'resident' && r.chance(0.35)));
  const drawn = r.pick(pool);
  const named = avatars.findIndex((a) => a.name === body);
  const avatar = named < 0 ? drawn : named;
  const { role, hat, sex } = avatars[avatar]!;
  const free = part === 'walker' || part === 'resident';
  const wears: Piece[] = [];
  const rain: Piece[] = [];
  const bare = free && !['builder', 'guard', 'chef'].includes(role);
  const courier = bare && part === 'walker' && r.chance(0.04);
  const shelter = r.next();
  if (courier) wears.push('crate', 'straps');
  else if (bare && role !== 'hooded' && r.chance(0.26)) wears.push('coat');
  else if (bare && role !== 'suit' && r.chance(0.16)) wears.push('pack', 'straps');
  // The face of a resident is on their card.
  if (role !== 'chef' && r.chance(free ? 0.12 : 0.3) && part !== 'resident') wears.push('mask');
  if (bare && part !== 'resident' && !hat && role !== 'hooded' && r.chance(0.09)) wears.push('phones');
  if (part === 'sailor') rain.push('hood');
  else if (part === 'resident' || (bare && !courier && shelter < 0.56)) rain.push('umbrella', r.chance(0.42) ? 'clearCanopy' : 'canopy');
  else if (bare && shelter < 0.86 && !wears.some((w) => w === 'coat' || w === 'crate' || w === 'pack' || w === 'phones')) rain.push(sex === 'm' && !hat && r.chance(0.5) ? 'clearHood' : 'hood');
  return { avatar, size: r.range(0.955, 1.045), girth: r.range(-0.002, 0.011), wears, rain };
}

/** Colour as a multiple of the one photographed, kept within what the photograph can carry. */
const dye = (to: RGB, from: RGB): RGB => to.map((v, k) => Math.min(6, v / Math.max(0.004, from[k]!))) as unknown as RGB;

/** Send somebody's colours to the engine. `mark` is a resident's own colour. */
export function dress(crowd: Crowd, i: number, avatar: Avatar, look: Look, seed: number, mark: number | null): void {
  const r = new Rng(Math.floor(seed * 1e9) + 77);
  const keep = r.next();
  const uniform = ['chef', 'builder', 'guard'].includes(avatar.role);
  const upper = linear(r.chance(0.3) ? r.pick(FADED) : r.pick(DARK));
  const lower = linear(r.pick(LEGS));
  const grey = r.range(0.75, 1.15);
  const loud = Math.max(...avatar.tones[0]!) > 4 * Math.min(...avatar.tones[0]!);
  crowd.paint(i, Paint.upper, uniform || (keep < 0.25 && !loud) ? [grey, grey, grey] : dye(upper, avatar.tones[0]!), 1);
  crowd.paint(i, Paint.lower, uniform || keep < 0.12 ? [grey, grey, grey] : dye(lower, avatar.tones[1]!), 1);
  const hair = linear(r.pick(HAIR));
  crowd.paint(i, Paint.hair, hair.map((v) => Math.min(3, v * 14)), avatar.role === 'elder' ? 0 : r.chance(0.6) ? 0.75 : 0);
  const rubber = !look.wears.includes('coat') || r.chance(0.3);
  crowd.paint(i, Paint.coat, linear(r.pick(rubber ? RUBBER : WOOL)), rubber ? r.range(0.75, 1) : r.range(0, 0.25));
  crowd.paint(i, Paint.gear, linear(look.rain.includes('canopy') ? r.pick(BROLLY) : look.wears.includes('mask') ? r.pick([0x0b0c0e, 0x15171a, 0x1c2024, 0x6f7679, 0x4a555c]) : r.pick(DARK)));
  // A thin line of light on a few of them.
  crowd.paint(i, Paint.accent, linear(mark ?? r.pick([0x9fd8ff, 0xff7a3d, 0xffd9a0, 0x7dffcf])), mark !== null || r.chance(0.3) ? 0.015 : 0);
  // The photographs are too red: real skin reflects about 1.7 times as much red as green, and 2.5 times as much as blue.
  const [red, green, blue] = avatar.skin;
  const even = (ratio: number, real: number): number => Math.min(1.5, Math.max(1, ratio / real));
  const tan = r.range(0.72, 1.02);
  crowd.paint(i, Paint.skin, [tan, tan * even(red / green, 1.7) * r.range(0.96, 1.02), tan * even(red / blue, 2.5) * r.range(0.93, 1.02)]);
}
