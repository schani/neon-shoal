import { expect, it, vi } from 'vitest';
import type { Emitter } from '../src/engine/geometry/meshWriter';
import { type Light, sound } from '../src/engine/lights/light';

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
