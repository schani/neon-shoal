import { expect, it, vi } from 'vitest';
import type { Emitter } from '../src/engine/geometry/meshWriter';
import { type Light, sound } from '../src/engine/lights/light';
import { LightGrid } from '../src/engine/lights/lightGrid';

const emitter = (r: number): Emitter => ({ x: 0, y: 1, z: 2, r, g: 1, b: 1, mode: 0 });
const light = (o: Partial<Light>): Light => ({ kind: 'spot', x: 0, y: 1, z: 2, dir: [0, -1, 0], along: [1, 0, 0], r: 1, g: 1, b: 1, range: 5, angle: 1, w: 0.2, h: 1, mode: 0, shadow: 0, part: 0, ...o });

it('keeps broken lamps out of the city and names their group once', () => {
  const error = vi.spyOn(console, 'error').mockImplementation(() => {});
  const [a, b] = [light({}), emitter(3)];
  expect(sound([a, light({ range: NaN }), light({ dir: [0, NaN, 0] }), light({ g: Infinity })], 'city:7')).toEqual([a]);
  expect(sound([b, emitter(0 / 0)], 'city:7')).toEqual([b]);
  expect(error).toHaveBeenCalledTimes(1);
  expect(error.mock.calls[0]![0]).toContain('city:7');
  error.mockRestore();
});

it('leaves no removed lamp in the grid, however crowded it was and whoever waited for a veil', () => {
  const lights: (Light | null)[] = [];
  const grid = new LightGrid(lights, () => true, () => [0, 0, 0]);
  const random = (k: number) => Math.abs(Math.sin(k * 127.1) * 43758.5) % 1;
  for (let id = 0; id < 100; id++) lights.push(null);
  for (let id = 100; id < 180; id++) lights.push(light({ kind: 'point', x: random(id) * 6, y: random(id + 0.3) * 6, z: random(id + 0.7) * 6, range: 1 + random(id + 0.9) * 4, r: 1 + random(id + 0.1) }));
  const added = new Set<number>();
  for (let step = 0; step < 500; step++) {
    const id = 100 + Math.floor(random(step + 0.5) * 80);
    const l = lights[id];
    if (l && !added.has(id)) {
      added.add(id);
      grid.add(id);
    } else if (l && random(step + 0.2) < 0.5) {
      lights[id] = null;
      grid.remove(id, l);
    }
    if (step % 10 === 0) expect(() => grid.flush()).not.toThrow();
  }
});
