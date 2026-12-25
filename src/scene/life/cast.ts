import { type Avatar, coatCut, type Crowd, linear, Paint, type Piece } from '../../engine';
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
/** One in seven stands out. */
const LOUD = [0x9c241d, 0xc08a1e, 0xd9d6cd, 0xe2e0da, 0x1d6b6b, 0xb9501c, 0x27488f, 0x7d8f3a, 0x8d3a5a];
const PALE = [0x8f8876, 0xa39c8c, 0x5c6f86, 0x6f3a30, 0xb8b4aa];
const SLICKER = [0xc79a17, 0xd8b32a, 0xa3281f, 0xb9c2c4, 0x1f6f78, 0xc25a1f];
const VIVID = [0x8f1d18, 0xb98a1c, 0x1d5a68, 0x3a4f8a, 0xc9c6bc, 0x6d2347, 0x47622d, 0xb35a24];
const MASK = [0x0b0c0e, 0x15171a, 0x1c2024, 0x6f7679, 0x4a555c];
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
  if (free && role !== 'chef' && !courier && r.chance(role === 'suit' ? 0.3 : 0.15)) wears.push(role === 'suit' && r.chance(0.6) ? 'box' : 'bag');
  // The face of a resident is on their card.
  if (role !== 'chef' && r.chance(free ? 0.12 : 0.3) && part !== 'resident') wears.push('mask');
  if (bare && part !== 'resident' && !hat && role !== 'hooded' && r.chance(0.09)) wears.push('phones');
  if (part === 'sailor') rain.push('hood');
  else if (part === 'resident' || (bare && !courier && shelter < 0.56)) rain.push('umbrella', r.chance(0.42) ? 'clearCanopy' : 'canopy');
  else if (bare && shelter < 0.86 && !wears.some((w) => w === 'coat' || w === 'crate' || w === 'pack' || w === 'phones')) rain.push(sex === 'm' && !hat && r.chance(0.5) ? 'clearHood' : 'hood');
  return { avatar, size: r.range(0.955, 1.045), girth: r.range(-0.002, 0.011), wears, rain };
}

/** Colour as a multiple of the one photographed, kept within what the photograph can carry. */
const dye = (to: RGB, from: RGB): RGB => to.map((v, k) => Math.min(10, v / Math.max(0.004, from[k]!))) as unknown as RGB;

type Colours = Record<keyof typeof Paint, { rgb: RGB; w: number }>;

/** Somebody's colours, as the engine wants them. `mark` is a resident's own colour. */
export function coloursOf(avatar: Avatar, look: Look, seed: number, mark: number | null): Colours {
  const r = new Rng(Math.floor(seed * 1e9) + 77);
  const keep = r.next();
  const uniform = ['chef', 'builder', 'guard'].includes(avatar.role);
  const upper = linear(r.pick(r.chance(0.15) ? LOUD : r.chance(0.3) ? FADED : DARK));
  const lower = linear(r.pick(r.chance(0.12) ? PALE : LEGS));
  const grey = r.range(0.75, 1.15);
  const same: RGB = [grey, grey, grey];
  const garish = Math.max(...avatar.tones[0]!) > 4 * Math.min(...avatar.tones[0]!);
  const rubber = !look.wears.includes('coat') || r.chance(0.3);
  const tan = r.range(0.72, 1.02);
  // Jackets, car coats, long ones.
  const length = r.pick([r.range(0.3, 0.42), r.range(0.5, 0.72), r.range(0.86, 0.98)]);
  const style = { quilt: length < 0.8 && r.chance(0.3), belt: length > 0.5 && r.chance(0.35), tape: rubber && r.chance(0.16), piping: r.chance(0.12) };
  const bare = look.rain.includes('canopy') ? (r.chance(0.35) ? VIVID : BROLLY) : look.wears.includes('mask') ? MASK : r.chance(0.15) ? LOUD : DARK;
  return {
    upper: { rgb: uniform || (keep < 0.25 && !garish) ? same : dye(upper, avatar.tones[0]!), w: 1 },
    lower: { rgb: uniform || keep < 0.12 ? same : dye(lower, avatar.tones[1]!), w: 1 },
    hair: { rgb: linear(r.pick(HAIR)).map((v) => Math.min(3, v * 14)) as unknown as RGB, w: avatar.role === 'elder' ? 0 : r.chance(0.6) ? 0.75 : 0 },
    coat: { rgb: linear(r.pick(rubber ? (r.chance(0.18) ? SLICKER : RUBBER) : r.chance(0.12) ? LOUD : WOOL)), w: rubber ? r.range(0.75, 1) : r.range(0, 0.25) },
    // Umbrellas come plain or printed.
    gear: { rgb: linear(r.pick(bare)), w: r.pick([0, 0, 0, 1, 1, 2, 3]) },
    // A thin line of light on a few of them.
    accent: { rgb: linear(mark ?? r.pick([0x9fd8ff, 0xff7a3d, 0xffd9a0, 0x7dffcf])), w: mark !== null || r.chance(0.3) ? 0.015 : 0 },
    skin: { rgb: [tan, tan * r.range(0.96, 1.02), tan * r.range(0.93, 1.02)], w: coatCut(length, style) },
  };
}

export function dress(crowd: Crowd, i: number, colours: Colours): void {
  for (const [k, { rgb, w }] of Object.entries(colours)) crowd.paint(i, Paint[k as keyof Colours], rgb, w);
}

/** What one remembers of somebody: chest, legs, what is overhead or on the back; when dry, then in the rain. */
export function impression(avatar: Avatar, look: Look, c: Colours): Float32Array {
  const seen = ({ rgb }: { rgb: RGB }, from: RGB = [1, 1, 1]): number[] => rgb.map((v, k) => Math.sqrt(Math.min(1, v * from[k]!)));
  const own = seen(c.upper, avatar.tones[0]!);
  const coat = seen(c.coat);
  const legs = seen(c.lower, avatar.tones[1]!).map((v) => v * 0.6);
  const things = (['pack', 'crate', 'bag', 'box', 'mask', 'phones', 'coat'] as const).map((p) => (look.wears.includes(p) ? 0.25 : 0));
  const over = look.rain.includes('canopy') ? seen(c.gear).map((v) => v + 0.2) : look.rain.includes('clearCanopy') ? [0.9, 0.9, 0.9] : [0, 0, 0];
  const wet = look.rain.includes('hood') ? coat : look.wears.includes('coat') ? coat : own;
  return Float32Array.from([...(look.wears.includes('coat') ? coat : own), 0, 0, 0, ...legs, ...things, ...wet, ...over, ...legs, ...things]);
}
/** How far two impressions are apart, in whichever weather they are closer. */
export function apart(a: Float32Array, b: Float32Array): number {
  const half = a.length / 2;
  let [dry, wet] = [0, 0];
  for (let k = 0; k < half; k++) {
    dry += (a[k]! - b[k]!) ** 2;
    wet += (a[k + half]! - b[k + half]!) ** 2;
  }
  return Math.min(dry, wet);
}
