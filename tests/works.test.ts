import { describe, expect, it } from 'vitest';
import { createGrid, demoTown, LEVELS, packRoom, Rng, roomStyle, Town } from '../src/model';
import { habitable } from '../src/scene/architecture/habitable';
import { buildingOf } from '../src/scene/architecture/parts/common/variety';
import { edit, quarter } from './edits';

const grid = createGrid();
const cells = [...Array(grid.cellCount).keys()];
const FOUNDRY = 3;

/** Rooms nobody can live in, as cell * LEVELS + level. */
const machines = (town: Town): number[] => works(town).filter((id) => !habitable(town, Math.floor(id / LEVELS), id % LEVELS));
const works = (town: Town): number[] => {
  const out: number[] = [];
  town.rooms.forEach((room, id) => room && id % LEVELS && roomStyle(room) === FOUNDRY && out.push(id));
  return out;
};

/** Deals cells into groups in which no two are neighbours. */
function apart(all: readonly number[]): number[][] {
  const groups: number[][] = [];
  for (const cell of all) {
    const near = grid.neighbors.slice(cell * 4, cell * 4 + 4);
    const group = groups.find((g) => !g.some((c) => near.includes(c)));
    if (group) group.push(cell);
    else groups.push([cell]);
  }
  return groups;
}

describe('whoever builds a room can live in it', () => {
  it('on a column that stands alone, storey by storey, in every style', () => {
    const town = new Town(grid);
    const wrong: string[] = [];
    for (let style = 0; style < 6; style++)
      for (const lone of apart(cells.filter((c) => c % (style === FOUNDRY ? 3 : 90) === 0))) {
        for (let level = 0; level <= 9; level++) {
          town.apply(lone.map((cell) => ({ cell, level, to: packRoom(style, cell % 8) })));
          for (const cell of lone) for (let l = 1; l <= level; l++) if (!habitable(town, cell, l)) wrong.push(`${style}: ${cell}/${l} of ${level}`);
        }
        town.apply(lone.flatMap((cell) => Array.from({ length: 10 }, (_, level) => ({ cell, level, to: 0 }))));
      }
    expect(wrong).toEqual([]);
  });

  it('in a street of seven rooms', () => {
    const town = new Town(grid);
    for (const cell of cells.filter((c) => c % 5 === 0 && [0, 1, 2, 3].every((k) => grid.neighbors[c * 4 + k]! >= 0))) {
      const row = [cell, grid.neighbors[cell * 4]!, grid.neighbors[cell * 4 + 2]!];
      town.apply(row.flatMap((c, i) => Array.from({ length: i ? 3 : 4 }, (_, level) => ({ cell: c, level, to: packRoom(FOUNDRY, i) }))));
      expect(row.flatMap((c) => [1, 2, 3].filter((l) => town.has(c, l) && !habitable(town, c, l))), `${cell}`).toEqual([]);
      town.apply(row.flatMap((c) => [0, 1, 2, 3].map((level) => ({ cell: c, level, to: 0 }))));
    }
  });
});

it.each(['metropolis', 'styles', 'title'] as const)('%s gives machinery one room in five at most, never the lowest of a house nor all of the highest', (demo) => {
  const town = new Town(grid);
  town.load(demoTown(grid, demo));
  const taken = machines(town);
  expect(taken.length).toBeGreaterThan(works(town).length / 20);
  expect(taken.length).toBeLessThanOrEqual(works(town).length / 5);
  for (const id of taken) expect(buildingOf(town, Math.floor(id / LEVELS), id % LEVELS).from).toBeLessThan(id % LEVELS);
  const high = Math.max(...works(town).map((id) => id % LEVELS));
  expect(works(town).some((id) => id % LEVELS === high && !taken.includes(id))).toBe(true);
});

it.each([1, 2, 3, 4])('nobody is driven out by what is built around them, seed %i', (seed) => {
  const rng = new Rng(seed);
  const town = new Town(grid);
  quarter(town, rng, 18);
  for (const id of town.rooms.keys()) if (town.rooms[id] && id % LEVELS) town.rooms[id] = packRoom(FOUNDRY, id % 3);
  town.version++;
  let seen = 0;
  for (let step = 0; step < 120; step++) {
    seen += machines(town).length;
    if (step % 5 === 0) {
      const before = machines(town);
      const free = works(town).filter((id) => !town.homes.has(id) && !before.includes(id));
      town.homes = new Set([...town.homes, free[rng.int(free.length)]!].filter((id) => town.rooms[id]));
      town.version++;
      // Moving in changes nothing.
      expect(machines(town)).toEqual(before);
    }
    edit(town, rng, 18);
    for (const id of town.homes) if (town.rooms[id]) expect(habitable(town, Math.floor(id / LEVELS), id % LEVELS), `step ${step}, ${id}`).toBe(true);
  }
  expect(seen).toBeGreaterThan(100);
});

it('a tank somebody lives in, as old saves have it, is a workshop', () => {
  const town = new Town(grid);
  town.load(demoTown(grid, 'metropolis'));
  const taken = machines(town);
  town.homes = new Set(taken);
  expect(machines(town).filter((id) => taken.includes(id))).toEqual([]);
});
