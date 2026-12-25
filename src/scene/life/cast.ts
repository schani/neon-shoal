import { type Avatar, type Crowd, linear, Paint } from '../../engine';
import { Rng } from '../../model';

/** What somebody looks like; decided once from their seed. */
export interface Look {
  avatar: number;
  size: number;
  girth: number;
  /** Carries an umbrella, opened when it rains. */
  brolly: boolean;
}

type RGB = readonly [number, number, number];

/** Cloth of a wet city: blacks, greys, navy, olive, brown, and a rare faded colour. */
const DARK = [0x17191d, 0x1d2025, 0x24262a, 0x2c2f33, 0x1b2230, 0x222b3a, 0x2a2c25, 0x33342a, 0x35291f, 0x2e2420, 0x3a3d42, 0x202a2c];
const FADED = [0x5b5e61, 0x6a6458, 0x4e3a2c, 0x3d4a57, 0x5a2f2b, 0x455040, 0x7a7467];
const LEGS = [0x15171a, 0x1c1e22, 0x20242c, 0x262a33, 0x2d2a26, 0x33363b, 0x1f2a38];
const HAIR = [0x0d0b0a, 0x120e0c, 0x1a1310, 0x2a1d15, 0x3a2a1e, 0x4a4643];

const byRole = (avatars: readonly Avatar[], roles: readonly string[]): number[] => avatars.flatMap((a, i) => (roles.includes(a.role) ? [i] : []));

export type Part = 'walker' | 'cook' | 'vendor' | 'resident';

export function castFor(avatars: readonly Avatar[], part: Part, seed: number): Look {
  const r = new Rng(Math.floor(seed * 1e9) + 11);
  const pool =
    part === 'cook' ? byRole(avatars, ['chef', 'casual', 'elder']) : part === 'vendor' ? byRole(avatars, ['casual', 'elder', 'docker', 'hooded']) : avatars.map((_, i) => i).filter((i) => !['chef', 'builder', 'guard'].includes(avatars[i]!.role) || r.chance(0.35));
  const avatar = r.pick(pool);
  return { avatar, size: r.range(0.955, 1.045), girth: r.range(-0.002, 0.011), brolly: !['builder', 'guard', 'chef', 'hooded'].includes(avatars[avatar]!.role) && r.chance(0.6) };
}

/** Colour as a multiple of the one photographed, kept within what the photograph can carry. */
const dye = (to: RGB, from: RGB): RGB => to.map((v, k) => Math.min(6, v / Math.max(0.004, from[k]!))) as unknown as RGB;

/** Send somebody's colours to the engine. `mark` is a resident's own colour. */
export function dress(crowd: Crowd, i: number, avatar: Avatar, seed: number, mark: number | null): void {
  const r = new Rng(Math.floor(seed * 1e9) + 77);
  const keep = r.next();
  const uniform = ['chef', 'builder', 'guard'].includes(avatar.role);
  const upper = linear(r.chance(0.2) ? r.pick(FADED) : r.pick(DARK));
  const lower = linear(r.pick(LEGS));
  const grey = r.range(0.75, 1.15);
  crowd.paint(i, Paint.upper, uniform || keep < 0.25 ? [grey, grey, grey] : dye(upper, avatar.tones[0]!), 1);
  crowd.paint(i, Paint.lower, uniform || keep < 0.12 ? [grey, grey, grey] : dye(lower, avatar.tones[1]!), 1);
  const hair = linear(r.pick(HAIR));
  crowd.paint(i, Paint.hair, hair.map((v) => Math.min(3, v * 14)), avatar.role === 'elder' ? 0 : r.chance(0.6) ? 0.75 : 0);
  crowd.paint(i, Paint.coat, linear(r.pick(DARK)), 1);
  crowd.paint(i, Paint.accent, mark === null ? [0, 0, 0] : linear(mark), mark === null ? 0 : 1);
  const tan = r.range(0.72, 1.02);
  crowd.paint(i, Paint.skin, [tan, tan * r.range(0.96, 1.02), tan * r.range(0.93, 1.02)]);
}
