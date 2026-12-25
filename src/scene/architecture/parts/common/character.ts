import { hash, type StyleId } from '../../../../model';
import { AQUA, FLUORESCENT, LED, MERCURY, NEUTRAL, ROSE, SODIUM } from './lamps';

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

/** What street lamps burn, with the share of streets that have it. */
const LAMPLIGHT: Record<StyleId, readonly (readonly [number, number])[]> = {
  0: [[MERCURY, 0.5], [SODIUM, 0.3], [FLUORESCENT, 0.2]],
  1: [[MERCURY, 0.45], [FLUORESCENT, 0.3], [SODIUM, 0.25]],
  2: [[LED, 0.7], [MERCURY, 0.3]],
  3: [[SODIUM, 0.75], [MERCURY, 0.25]],
  4: [[MERCURY, 0.55], [NEUTRAL, 0.3], [SODIUM, 0.15]],
  5: [[ROSE, 0.4], [AQUA, 0.4], [NEUTRAL, 0.2]],
};
/** Districts whose through roads are still lit by sodium. */
const SODIUM_ROADS = new Set<StyleId>([0, 1, 3, 4]);

/** Colour of the lamps on the street at a point: one to a stretch, so that another shows only where it ends. */
export function lamplightAt(style: StyleId, x: number, z: number): number {
  const character = characterAt(style, x, z);
  if (character === 'wide' && SODIUM_ROADS.has(style)) return SODIUM;
  if (character === 'service' && style !== 3) return style === 2 ? LED : FLUORESCENT;
  let r = (stretchAt(x, z) * 97.31) % 1;
  return (LAMPLIGHT[style].find(([, share]) => (r -= share) < 0) ?? LAMPLIGHT[style][0]!)[0];
}
