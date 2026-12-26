import { describe, expect, it } from 'vitest';
import type { Anchor, Drawing, Engine, MeshChunk } from '../src/engine';
import { createGrid, demoTown, LEVELS, Town } from '../src/model';
import { backs, floors } from '../src/scene/architecture/outlook';
import { City, copyOf } from './cityModel';

/** Quads, each by four corners and the way it faces. */
const mesh = (quads: readonly (readonly [number[], [number, number, number]])[]): MeshChunk => ({
  position: Float32Array.from(quads.flatMap(([corners]) => corners)),
  normal: Uint32Array.from(quads.flatMap(([, n]) => Array(4).fill(n.reduce((s, v, i) => s | ((Math.round(v * 127) & 255) << (i * 8)), 0)))),
  index: Uint32Array.from(quads.flatMap((_, q) => [0, 1, 2, 0, 2, 3].map((i) => q * 4 + i))),
}) as unknown as MeshChunk;
const floor = (wide: number, deep: number): [number[], [number, number, number]] => [[0, 0, 0, 0, 0, deep, wide, 0, deep, wide, 0, 0], [0, 1, 0]];
const wall = (x0: number, z0: number, x1: number, z1: number, high: number): [number[], [number, number, number]] => [[x0, 0, z0, x1, 0, z1, x1, high, z1, x0, high, z0], [0, 0, 1]];
const rails = (wide: number, deep: number, high: number) => [wall(0, 0, 0, deep, high), wall(0, deep, wide, deep, high), wall(wide, deep, wide, 0, high)];
const all = (search: Generator<void, Anchor[]>): readonly Anchor[] => {
  for (;;) {
    const { done, value } = search.next();
    if (done) return value;
  }
};
const on = (wide: number, deep: number, ...walls: ReturnType<typeof wall>[]): readonly Anchor[] =>
  all(floors({ chunks: { core: mesh([floor(wide, deep), wall(0, 0, wide, 0, 3), ...walls]) } as never, props: [] as never }, 0, 0, [0, 0, wide, deep], 0.8, 12));

it('one leans on a wall that is there, where nothing juts out of it', () => {
  // The street is on the side of -z. The wall stands back at first, then behind a counter, then there is none.
  const walls = [wall(0, 0.1, 3, 0.1, 3), wall(3, 0.1, 6, 0.1, 3), wall(3, -0.3, 6, -0.3, 1)];
  const found = all(backs({ chunks: { core: mesh(walls) } as never, props: [] as never }, 0, 0, [{ x: 0, z: 0, dx: 1, dz: 0, length: 9 }], 0.8));
  expect(found.length).toBeGreaterThan(1);
  for (const { x, z, dx, dz } of found) {
    expect(x).toBeLessThan(3 - 0.14);
    expect(z).toBeCloseTo(0.1);
    expect([dx, dz]).toEqual([0, -1]);
  }
});

describe('places above the streets', () => {
  it('on a balcony at its rail, on a bare ledge nowhere', () => {
    expect(on(3, 1.2, ...rails(3, 1.2, 1)).map((a) => a.kind)).toContain('rail');
    expect(on(3, 1)).toEqual([]);
  });

  it('on a roof without a rail away from the edge', () => {
    const places = on(6, 6);
    expect(places.length).toBeGreaterThan(3);
    for (const { x, z } of places) expect(Math.min(x, 6 - x, 6 - z)).toBeGreaterThan(0.6);
  });

  it('are looked for after an edit, not in it, in what was redrawn', () => {
    const town = new Town(createGrid());
    town.load(demoTown(town.grid, 'metropolis').map((v, id) => (Math.hypot(town.grid.centers[Math.floor(id / LEVELS) * 2]!, town.grid.centers[Math.floor(id / LEVELS) * 2 + 1]!) < 30 ? v : 0)));
    const city = City.fresh(town);
    city.architecture.search();
    // A worker takes the drawing away.
    (city.architecture as unknown as { engine: Engine }).engine.geometry.set = (_, chunks: Drawing['chunks'] | null) => {
      const lists = [chunks?.core, chunks?.detail].flatMap((m) => (m ? [m.position, m.normal, m.data, m.index] : []));
      structuredClone(null, { transfer: lists.map((l) => l.buffer as ArrayBuffer) });
      return true;
    };
    const places = () => city.architecture.outlooks;
    const [cell, top] = Array.from({ length: town.grid.cellCount }, (_, c) => [c, Array.from({ length: LEVELS }, (_, l) => town.has(c, l)).lastIndexOf(true)] as const).find(([c, l]) => l > 1 && l < LEVELS - 1 && places().some((a) => a.part === c * LEVELS + l && a.kind !== 'window'))!;
    const before = places();
    city.edited(town.apply([{ cell, level: top + 1, to: town.rooms[cell * LEVELS + top]! }]));
    expect(city.architecture.searching).toBe(true);
    expect(places().filter((a) => a.part === cell * LEVELS + top + 1)).toEqual([]);
    expect(before.length - places().length).toBeLessThan(13);
    city.settle();
    while (!city.architecture.search(0));
    expect(places().some((a) => a.part === cell * LEVELS + top + 1)).toBe(true);
    const fresh = City.fresh(copyOf(town));
    fresh.architecture.search();
    const sorted = (all: readonly Anchor[]) => all.map((a) => JSON.stringify(a)).sort();
    expect(sorted(places())).toEqual(sorted(fresh.architecture.outlooks));
  });
});
