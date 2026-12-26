import { expect, it } from 'vitest';
import { FILMS, NEONS, neonSuits, Uniques } from '../src/scene/architecture/uniques';

const FIELD = { wide: 2.5, high: 5.6, house: 'LIDO' };
const SPOTS = Array.from({ length: 60 }, (_, i) => {
  const at = { x: (i % 10) * 25, z: Math.floor(i / 10) * 25 };
  return { site: i * 104 + 8, ...at, field: { ...FIELD, ...at } };
});

/** What is seen where in the end when the houses are drawn in this order. */
function shown(make: () => Uniques<string>, spots: typeof SPOTS): (string | undefined)[] {
  const uniques = make();
  const ask = (s: (typeof SPOTS)[number]) => uniques.ask(s.site / 4, 0, s);
  spots.forEach(ask);
  expect(uniques.settle().length).toBeGreaterThan(50);
  spots.forEach(ask);
  expect(uniques.settle()).toEqual([]);
  return SPOTS.map(ask);
}

it.each([
  ['neon', () => new Uniques(NEONS, neonSuits) as Uniques<string>],
  ['film', () => new Uniques<string>(FILMS, () => 0)],
] as const)('no %s is seen twice within 100 m, and all are the same in whatever order the houses are drawn', (_, make) => {
  const names = shown(make, SPOTS);
  expect(names.filter(Boolean).length).toBeGreaterThan(50);
  names.forEach((a, i) => names.forEach((b, j) => a && i < j && a === b && expect(Math.hypot(SPOTS[i]!.x - SPOTS[j]!.x, SPOTS[i]!.z - SPOTS[j]!.z)).toBeGreaterThanOrEqual(100)));
  expect(shown(make, [...SPOTS].reverse())).toEqual(names);
});

it('leaves no wall of LEDs dark', () => {
  const crowd = Array.from({ length: 90 }, (_, i) => ({ site: i * 104, x: i, z: 0 }));
  const films = new Uniques(FILMS, () => 0, 100, true);
  for (const s of crowd) films.ask(s.site / 4, 0, s);
  films.settle();
  const seen = crowd.map((s) => films.ask(s.site / 4, 0, s));
  expect(seen).not.toContain(undefined);
  expect(new Set(seen).size).toBe(FILMS.length);
});
