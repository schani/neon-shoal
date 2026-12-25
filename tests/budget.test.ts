import { expect, it } from 'vitest';
import type { Drawing, Engine } from '../src/engine';
import { createGrid, demoTown, Town } from '../src/model';
import library from '../src/engine/props/library.json';
import { Architecture } from '../src/scene/architecture/architecture';

/** What a room of a large city may cost on average: see docs/PERFORMANCE.md. `far`: triangles of its props across the bay. */
const ROOM = { vertices: 1500, triangles: 1100, lamps: 2, props: 5, far: 330 };

/** Triangles of a prop's coarsest levels. */
const coarsest = (model: string): number => {
  const { solid, cut } = (library.models as Record<string, { solid?: number[][]; cut?: number[][] }>)[model]!;
  return [solid, cut].reduce((sum, levels) => sum + (levels?.at(-1)?.[1] ?? 0) / 3, 0);
};

it('rooms of a metropolis stay within their budget', () => {
  const grid = createGrid();
  const town = new Town(grid);
  town.load(demoTown(grid, 'metropolis'));
  const spent = { vertices: 0, triangles: 0, lamps: 0, props: 0, far: 0 };
  const engine = {
    geometry: {
      set: (_: number, chunks: Drawing['chunks'] | null) => {
        for (const c of Object.values(chunks ?? {})) {
          spent.vertices += c.vertices;
          spent.triangles += c.index.length / 3;
        }
        return true;
      },
    },
    lights: { set: (_: string, l: readonly unknown[]) => (spent.lamps += l.length) },
    props: {
      set: (_: string, props: readonly { name: string }[]) => {
        spent.props += props.length;
        for (const p of props) spent.far += coarsest(p.name);
      },
    },
    invalidateShadows: () => {},
  } as unknown as Engine;
  const city = new Architecture(engine, town);
  city.invalidateCells(Array(grid.cellCount).keys());
  city.flush();
  for (const [what, most] of Object.entries(ROOM)) expect(spent[what as keyof typeof spent] / town.roomCount(), what).toBeLessThan(most);
}, 240_000);
