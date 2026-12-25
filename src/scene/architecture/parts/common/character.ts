import { hash, type StyleId } from '../../../../model';

/**
 * What a stretch of street is for. living: benches, plants, bicycles. market: stalls, tables, bulbs overhead. service: deliveries,
 * bins, cabinets. wide: a through road with little on it.
 */
export const CHARACTERS = ['living', 'market', 'service', 'wide'] as const;
export type Character = (typeof CHARACTERS)[number];

/** How common each is, in the order of CHARACTERS. */
const SHARES: Record<StyleId, readonly number[]> = {
  0: [0.3, 0.3, 0.25, 0.15],
  1: [0.3, 0.45, 0.25, 0],
  2: [0.35, 0.1, 0.15, 0.4],
  3: [0.05, 0.1, 0.5, 0.35],
  4: [0.6, 0.2, 0.2, 0],
  5: [0.4, 0.3, 0.1, 0.2],
};
/** Length of a stretch, metres. */
const STRETCH = 26;

/** Number of the stretch a point lies in; `metres` apart at a guess, with borders that follow no grid. */
export function stretchAt(x: number, z: number, metres = STRETCH, salt = 0): number {
  const [i, j] = [Math.floor(x / metres), Math.floor(z / metres)];
  let best = Infinity;
  let id = 0;
  for (let a = i - 1; a <= i + 1; a++)
    for (let b = j - 1; b <= j + 1; b++) {
      const d = ((a + 0.15 + 0.7 * hash(a, b, salt, 842)) * metres - x) ** 2 + ((b + 0.15 + 0.7 * hash(b, a, salt, 843)) * metres - z) ** 2;
      if (d < best) [best, id] = [d, hash(a, b, salt, 844)];
    }
  return id;
}

export function characterAt(style: StyleId, x: number, z: number): Character {
  let r = stretchAt(x, z);
  const k = SHARES[style].findIndex((s) => (r -= s) < 0);
  return CHARACTERS[Math.max(0, k)]!;
}
