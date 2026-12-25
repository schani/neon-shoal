import { expect, it } from 'vitest';
import type { Engine } from '../src/engine';
import { createGrid, LEVELS, packRoom, type StyleId, Town } from '../src/model';
import { Architecture } from '../src/scene/architecture/architecture';

const engine = { geometry: { set: () => true }, props: { set: () => {} }, lights: { set: () => {} }, invalidateShadows: () => {} };

/** Cell, style, hue and floors of a street and the houses along it. Something lies less than a millimetre from the middle of cell 1376. */
const STREET: readonly (readonly [cell: number, style: StyleId, hue: number, floors: number])[] = [
  [1376, 0, 0, 1],
  [1377, 0, 0, 1],
  [1417, 0, 0, 1],
  [1379, 4, 3, 3],
  [1418, 4, 2, 3],
  [1681, 4, 1, 3],
  [1682, 2, 2, 3],
];

it('covers a street up to the very middle of a cell', () => {
  const grid = createGrid();
  const rooms = new Uint8Array(grid.cellCount * LEVELS);
  for (const [cell, style, hue, floors] of STREET) for (let l = 0; l < floors; l++) rooms[cell * LEVELS + l] = packRoom(style, hue);
  const town = new Town(grid);
  town.load(rooms);
  const city = new Architecture(engine as unknown as Engine, town);
  city.invalidateCells([1376]);
  expect(() => city.flush()).not.toThrow();
});
