import { expect, it } from 'vitest';
import { forgetNeon, NEON_FIGURES, NEON_WORDS, neonAt } from '../src/engine';

it('hangs no neon drawing twice within 100 m, and leaves what hangs', () => {
  const choice = [...NEON_FIGURES, ...NEON_WORDS];
  const spots = Array.from({ length: 60 }, (_, i) => [(i % 10) * 25, Math.floor(i / 10) * 25] as const);
  const hang = () => spots.map(([x, z]) => neonAt(x, z, choice, () => 1));
  forgetNeon();
  const names = hang();
  expect(names.filter(Boolean).length).toBeGreaterThan(50);
  names.forEach((a, i) =>
    names.slice(i + 1).forEach((b, j) => {
      const [p, q] = [spots[i]!, spots[i + 1 + j]!];
      if (a && a === b) expect(Math.hypot(p[0] - q[0], p[1] - q[1])).toBeGreaterThanOrEqual(100);
    }),
  );
  expect(hang()).toEqual(names);
});
