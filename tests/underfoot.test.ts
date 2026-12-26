import { expect, it } from 'vitest';
import { type Drawing, MeshWriter } from '../src/engine';
import { survey, Underfoot } from '../src/scene/architecture/underfoot';

const DECK = 0.9;

const patch = (draw: (w: MeshWriter) => void, props: Drawing['props'] = []) => {
  const w = new MeshWriter();
  draw(w.stream('core').frame(0, DECK, 0));
  const steps = survey({ chunks: w.finish().chunks, props }, DECK);
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
};
const slab = (x: number, z: number, side: number, y: number) => (w: MeshWriter) => void w.quad([x, y, z + side], [x + side, y, z + side], [x + side, y, z], [x, y, z]);

it('knows the ground as it is drawn', () => {
  const ground = new Underfoot();
  ground.lay('street', patch(slab(-3, -3, 6, 0)));
  ground.lay('stone', patch(slab(1, 1, 1, 0.1)));
  expect(ground.height(-2.13, 0.37)).toBeCloseTo(0, 2);
  expect(ground.height(1.5, 1.52)).toBeCloseTo(0.1, 2);
  const [low, high] = ground.span(1, 1.5, 0.2);
  expect(high - low).toBeCloseTo(0.1, 2);
  expect(ground.span(3.2, 0, 0.3)[0]).toBeNaN();
  ground.lay('stone', null);
  expect(ground.height(1.5, 1.52)).toBeCloseTo(0, 2);
});

it('has no room where something stands', () => {
  const ground = new Underfoot();
  ground.lay('street', patch(slab(-3, -3, 6, 0)));
  ground.lay('post', patch((w) => void w.quad([1, 0, 0], [1.05, 0, 0], [1.05, 3, 0], [1, 3, 0])));
  ground.lay('table', patch(slab(-2, -2, 1, 0.8)));
  ground.lay('canopy', patch(slab(-3, -3, 6, 2.4)));
  expect(ground.span(1, 0.1, 0.15)[0]).toBeNaN();
  expect(ground.height(-1.5, -1.5)).toBeNaN();
  expect(ground.height(0, 2)).toBeCloseTo(0, 2);
});
