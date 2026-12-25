import { expect, it } from 'vitest';
import { Loft } from '../src/engine/holo/loft';

/** Share of the vertices for which `out` points the same way as the normal. */
function outward(l: Loft, out: (x: number, y: number) => [number, number]): number {
  const g = l.build(1);
  const [p, n] = [g.getAttribute('position'), g.getAttribute('normal')];
  let good = 0;
  for (let i = 0; i < p.count; i++) {
    const [ox, oy] = out(p.getX(i), p.getY(i));
    if (n.getX(i) * ox + n.getY(i) * oy > 0) good++;
  }
  return good / p.count;
}

it('a lofted body faces outward', () => {
  const l = new Loft().body([[0, 0.1, 0.1, 0.1], [0.5, 0.12, 0.1, 0.1], [1, 0.1, 0.1, 0.1]], 8, 12);
  expect(outward(l, (x, y) => [x, y])).toBe(1);
});

it.each([1, -1])('both faces of a fin on side %i face outward', (s) => {
  const fin = [0, 1, 2].map((i) => ({ x: s * i * 0.1, y: 0, t0: 0.2, t1: 0.4, thick: 0.02 }));
  const l = new Loft().blade(fin, 1);
  expect(outward(l, (_, y) => [0, Math.abs(y) < 1e-6 ? 0 : y])).toBeGreaterThan(0.6);
});
