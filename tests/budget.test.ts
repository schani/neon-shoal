import { expect, it } from 'vitest';
import type { Drawing, Engine } from '../src/engine';
import { createGrid, demoTown, Town } from '../src/model';
import { Architecture } from '../src/scene/architecture/architecture';

/** What a room of a large city may cost on average: see docs/PERFORMANCE.md. */
const ROOM = { vertices: 1500, triangles: 1100, lamps: 2, props: 5 };

it('rooms of a metropolis stay within their budget', () => {
  const grid = createGrid();
  const town = new Town(grid);
  town.load(demoTown(grid, 'metropolis'));
  const spent = { vertices: 0, triangles: 0, lamps: 0, props: 0 };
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
    props: { set: (_: string, p: readonly unknown[]) => (spent.props += p.length) },
    invalidateShadows: () => {},
  } as unknown as Engine;
  const city = new Architecture(engine, town);
  city.invalidateCells(Array(grid.cellCount).keys());
  city.flush();
  for (const [what, most] of Object.entries(ROOM)) expect(spent[what as keyof typeof spent] / town.roomCount(), what).toBeLessThan(most);
}, 240_000);
