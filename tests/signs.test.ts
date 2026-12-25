import { expect, it } from 'vitest';
import { MeshWriter } from '../src/engine/geometry/meshWriter';
import { createGrid, demoTown, LEVELS, Town } from '../src/model';
import { Architecture } from '../src/scene/architecture/architecture';

const grid = createGrid();
const { centers } = grid;

it.each(['metropolis', 'title'] as const)('no sign of %s says what another house within 80 m says', (demo) => {
  const town = new Town(grid);
  town.load(demoTown(grid, demo));
  const none = () => {};
  const engine = { geometry: { set: () => true }, props: { set: none }, lights: { set: none }, invalidateShadows: none };
  const city = new Architecture(engine as never, town);
  const { writer } = city as unknown as { writer: MeshWriter };
  const cells = new Map<string, Set<number>>();
  writer.signs.names.add = function (name) {
    if (!cells.has(name)) cells.set(name, new Set());
    cells.get(name)!.add(Math.floor(writer.part / LEVELS));
    return Set.prototype.add.call(this, name);
  };
  city.invalidateCells(Array(grid.cellCount).keys());
  city.flush();
  expect(cells.size).toBeGreaterThan(400);
  for (const [name, at] of cells) for (const a of at) for (const b of at) if (a < b) expect(Math.hypot(centers[a * 2]! - centers[b * 2]!, centers[a * 2 + 1]! - centers[b * 2 + 1]!), name).toBeGreaterThanOrEqual(80);
}, 240_000);
