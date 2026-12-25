import { expect, it, vi } from 'vitest';
import type { Emitter } from '../src/engine/geometry/meshWriter';
import { heirs, type Light, sound } from '../src/engine/lights/light';
import { CELL_COUNT, CELL_SLOTS } from '../src/engine/lights/lamps.wgsl';
import { type Box, LightGrid, type Point } from '../src/engine/lights/lightGrid';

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

it('knows lamps that were drawn anew just as they were, each once', () => {
  const [a, twin, b] = [light({ part: 1 }), light({ part: 2 }), light({ x: 3 })];
  const next = [light({ part: 7 }), light({ x: 3, r: 2 }), light({}), light({})];
  const found = heirs([a, twin, b], next);
  expect([...found.keys()]).toEqual([next[0], next[2]]);
  expect(new Set(found.values())).toEqual(new Set([a, twin]));
});

it('leaves no removed lamp in the grid, however crowded it was and whoever waited for a veil', () => {
  const grid = new LightGrid(() => true);
  const random = (k: number) => Math.abs(Math.sin(k * 127.1) * 43758.5) % 1;
  const lamp = (id: number) => light({ kind: 'point', x: random(id) * 6, y: random(id + 0.3) * 6, z: random(id + 0.7) * 6, range: 1 + random(id + 0.9) * 4, r: 1 + random(id + 0.1) });
  const placed = new Set<number>();
  for (let step = 0; step < 500; step++) {
    const id = 100 + Math.floor(random(step + 0.5) * 80);
    if (!placed.has(id)) {
      placed.add(id);
      grid.place(id, lamp(id), [0, 0, 0], []);
    } else if (random(step + 0.2) < 0.5) {
      placed.delete(id);
      grid.remove(id);
    }
    if (step % 10) continue;
    grid.flush();
    expect(held(grid).filter(([, other]) => !placed.has(other))).toEqual([]);
  }
});

it('after a wall has gone up or down holds the same lamps as a grid made afresh', () => {
  // Voxels of 1.5 m from (-144, -3, -144); a wall stands across x = 0.
  const walls = new Set<number>();
  const sees = (from: Point, x: number, _y: number, z: number) => !(walls.has(z >> 2) && from[0] < 0 !== x * 1.5 - 144 < 0);
  const grid = new LightGrid(sees);
  const lamps = Array.from({ length: 40 }, (_, i) => light({ kind: 'point', x: (i % 8) * 3 - 11, y: 4, z: Math.floor(i / 8) * 4 - 8, range: 12, r: 1 + i }));
  const at = (l: Light): Point => [l.x, l.y, l.z];
  const place = (g: LightGrid, changed: readonly Box[]) => lamps.forEach((l, id) => g.place(id, l, at(l), changed));
  place(grid, []);
  for (const piece of [23, 24, 25, 24, 22, 23]) {
    if (!walls.delete(piece)) walls.add(piece);
    place(grid, [[-20, -3, piece * 6 - 144, 20, 40, piece * 6 - 138]]);
    grid.flush();
    const fresh = new LightGrid(sees);
    place(fresh, []);
    fresh.flush();
    expect(held(grid).join(' ')).toBe(held(fresh).join(' '));
  }
});

/** What a grid holds, as cells with lamps. */
function held(grid: LightGrid): [cell: number, id: number][] {
  const slots = new Uint16Array(grid.buffer.array.buffer, 0, CELL_COUNT * CELL_SLOTS);
  const out: [number, number][] = [];
  for (let c = 0; c < CELL_COUNT; c++) for (let i = 1; i <= slots[c * CELL_SLOTS]!; i++) out.push([c, slots[c * CELL_SLOTS + i]!]);
  return out;
}
