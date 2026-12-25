import { expect, it } from 'vitest';
import { Grass } from '../src/engine';
import { Treads } from '../src/scene/life/treads';

it('keeps the feet nearest to the camera, as many as grass bends under', () => {
  const treads = new Treads();
  const eye = { x: 0, y: 1.7, z: 0 };
  const near = [...Array(40)].map((_, i) => ((i * 17) % 40) + 1);
  for (let frame = 0; frame < 2; frame++) {
    treads.clear();
    for (const x of near) treads.add(eye, x, 0, x * 0.1);
  }
  const nearest = [...near].sort((a, b) => a - b).slice(0, Grass.feet - 1);
  expect(treads.points).toEqual(nearest.flatMap((x) => [x, 0, x * 0.1]));
  treads.clear();
  treads.add(eye, 60, 0, 0);
  expect(treads.points).toEqual([]);
});
