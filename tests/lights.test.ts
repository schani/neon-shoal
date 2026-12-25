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

it('forgets a lamp that was waiting for its veil when a crowded cell took it in', () => {
  const lights: (Light | null)[] = Array.from({ length: 200 }, (_, id) => (id < 100 ? null : light({ kind: 'point', x: 1, z: 1, range: 1, r: 1 + id / 100 })));
  const grid = new LightGrid(lights, () => true, () => [1, 1, 1]);
  const waiting = 199;
  for (let id = 100; id < waiting; id++) grid.add(id);
  const drop = (id: number) => {
    const l = lights[id]!;
    lights[id] = null;
    grid.remove(id, l);
  };
  for (let id = 110; id < waiting; id++) drop(id);
  grid.flush();
  grid.add(waiting);
  drop(waiting);
  expect(() => grid.flush()).not.toThrow();
});
