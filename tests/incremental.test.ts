import { describe, expect, it, vi } from 'vitest';
import type { MeshWriter } from '../src/engine';
import { MeshWriter as Writer } from '../src/engine/geometry/meshWriter';
import { createGrid, demoTown, findFormations, type Formation, LEVELS, packRoom, Rng, roomStyle, type StyleId, Town } from '../src/model';
import type { WallCtx } from '../src/scene/architecture/context';
import { STYLE_BUILDERS } from '../src/scene/architecture/styles';
import { billing } from '../src/scene/formations/billboard';
import { BUILDERS } from '../src/scene/formations/builders';
import { sightOf } from '../src/scene/formations/sight';
import { Stage } from '../src/scene/formations/stage';
import { City, copyOf, type Difference, differences, same, strays } from './cityModel';
import { edit, quarter } from './edits';

/** `npm run test:long` takes ten times as long and looks everywhere. */
const ALL = !!process.env.LONG;
const SLOW = ALL ? 900_000 : 240_000;

const grid = createGrid();
const { centers, cellCount } = grid;
const metres = (a: number, b: number): number => Math.hypot(centers[a * 2]! - centers[b * 2]!, centers[a * 2 + 1]! - centers[b * 2 + 1]!);

/** The code as a page that has just been opened has it: nothing remembered from what was drawn before. */
async function opened(): Promise<typeof import('./cityModel')> {
  vi.resetModules();
  return import('./cityModel');
}

const reopened = async (town: Town, order?: Iterable<number>): Promise<City> => (await opened()).City.fresh(town, order);

const list = (d: readonly Difference[]): string[] => d.map(({ cell, level, what }) => `${cell}/${level}: ${what}`);

/** Random edits in a quarter; every so often it must look like one that was loaded that way. */
async function edits(seed: number, radius: number, steps: number, often: number): Promise<string[]> {
  const rng = new Rng(seed);
  const town = new Town(grid);
  quarter(town, rng, radius);
  const city = (await opened()).City.fresh(town);
  const wrong = new Map<string, string>();
  for (let step = 1; step <= steps; step++) {
    const done = edit(town, rng, radius);
    if (!done.length) continue;
    city.edited(done);
    // Otherwise the next edit comes before all is drawn.
    if (step % 2 && step % often) continue;
    city.settle();
    if (step % often) continue;
    const whole = await reopened(copyOf(town));
    for (const d of [...list(differences(city, whole)), ...strays(city, whole)]) if (!wrong.has(d)) wrong.set(d, `by step ${step}: ${d}`);
  }
  return [...wrong.values()];
}

describe('after any edits the town looks as if it had just been loaded', () => {
  it.each(ALL ? [200, 205, 209, 210, 216, 300, 301, 302] : [205])('seed %i', async (seed) => expect(await edits(seed, ALL ? 14 : 11, 48, ALL ? 8 : 24)).toEqual([]), SLOW);
  it.runIf(ALL)('in a large town', async () => expect(await edits(3, 26, 32, 16)).toEqual([]), SLOW);
});

it.runIf(ALL).each(['styles', 'title'] as const)('%s looks the same in whatever order it is drawn', async (name) => {
  const town = new Town(grid);
  town.load(demoTown(grid, name));
  const up = await reopened(town);
  const down = await reopened(town, [...Array(cellCount).keys()].reverse());
  expect(list(differences(up, down))).toEqual([]);
}, SLOW);

/** Why nothing can be drawn when only these cells are platforms. */
function failure(style: number, cells: readonly number[]): string | null {
  const town = new Town(grid);
  const rooms = new Uint8Array(cellCount * LEVELS);
  for (const c of cells) rooms[c * LEVELS] = packRoom(style, 1);
  town.load(rooms);
  try {
    City.fresh(town, cells);
    return null;
  } catch (e) {
    return (e as Error).message;
  }
}

it.each(ALL ? [0, 1, 2, 3, 4, 5] : [0, 5])('three platforms in a row can be drawn anywhere, style %i', (style) => {
  // Rows out of each other's sight share a town.
  const towns: number[][][] = [];
  for (let c = 0; c < cellCount; c += ALL ? 1 : 9)
    for (const k of [0, 1]) {
      const row = [grid.neighbors[c * 4 + k]!, c, grid.neighbors[c * 4 + k + 2]!];
      if (row.some((n) => n < 0)) continue;
      const town = towns.find((t) => !t.some((o) => metres(o[1]!, c) < 30));
      if (town) town.push(row);
      else towns.push([row]);
    }
  const failed = towns.filter((t) => failure(style, t.flat())).flat();
  expect(failed.flatMap((row) => failure(style, row) ?? [])).toEqual([]);
}, SLOW);

/** Metres from the middle of a cell that anything built there may reach: wires over a street reach furthest. */
const REACH = 18;

it.runIf(ALL).each(['styles', 'title'] as const)('everything in %s stands by the room it belongs to', (name) => {
  const town = new Town(grid);
  town.load(demoTown(grid, name));
  const city = City.fresh(town);
  const astray = new Set<string>();
  for (const [id, chunks] of city.geometry) {
    const c = Math.floor(id / LEVELS);
    const [x, z] = [centers[c * 2]!, centers[c * 2 + 1]!];
    for (const [stream, { position }] of Object.entries(chunks))
      for (let i = 0; i < position.length; i += 3)
        if (!(Math.hypot(position[i]! - x, position[i + 2]! - z) < REACH)) {
          astray.add(`${c}/${id % LEVELS} ${stream}`);
          break;
        }
  }
  expect([...astray]).toEqual([]);
}, SLOW);

it('draws the rest of the town when one room cannot be drawn, and that room once it can', () => {
  const town = new Town(grid);
  quarter(town, new Rng(1), 8);
  const bad = town.rooms.findIndex((room, id) => room > 0 && id % LEVELS === 1);
  const cell = Math.floor(bad / LEVELS);
  const style = STYLE_BUILDERS[roomStyle(town.rooms[bad]!) as StyleId]!;
  const { wall } = style;
  const said = vi.spyOn(console, 'error').mockImplementation(() => {});
  const broken = vi.spyOn(style, 'wall').mockImplementation((w: MeshWriter, c: WallCtx) => {
    if (c.cell === cell && c.level === 1) throw new Error('no');
    wall.call(style, w, c);
  });
  const city = new City(town);
  city.architecture.invalidateCells(Array(cellCount).keys());
  city.settle();
  const missing = [...town.rooms.keys()].filter((id) => town.rooms[id] && !city.geometry.has(id));
  expect(missing).toEqual([bad]);
  expect(said).toHaveBeenCalledTimes(1);
  broken.mockRestore();
  said.mockRestore();
  city.edited(town.apply([{ cell, level: 1, to: packRoom(roomStyle(town.rooms[bad]!), 7) }]));
  city.settle();
  expect(city.geometry.has(bad)).toBe(true);
}, SLOW);

it('a set-piece that is told the same about the town again would be built the same again', () => {
  const w = new Writer();
  for (const demo of ALL ? (['formations', 'metropolis', 'title'] as const) : (['formations'] as const)) {
    const town = new Town(grid);
    town.load(demoTown(grid, demo));
    const sharing = (): Map<number, Formation[]> => {
      const at = new Map<number, Formation[]>();
      for (const f of findFormations(town)) for (const c of f.cells) at.set(c, [...(at.get(c) ?? []), f]);
      return at;
    };
    const build = (f: Formation, by: ReturnType<typeof sharing>) => {
      const sight = sightOf(town);
      const stage = new Stage(sight.town, w, f, by, billing(town, findFormations(town)).get(f.id) ?? []);
      stage.beat(0, f.x, f.y, f.z);
      w.stream('core').frame(0, 0, 0);
      const steps = BUILDERS[f.kind](stage);
      while (steps && !steps.next().done);
      return { ...sight, drawing: w.finish() };
    };
    const rng = new Rng(5);
    let kept = 0;
    for (const f of findFormations(town)) {
      const before = sharing();
      const was = build(f, before);
      for (let i = 0; i < 6; i++) {
        // Close by, but not in it, so that what was found there stays.
        const near = [...Array(cellCount).keys()].filter((c) => !before.has(c) && f.cells.some((n) => metres(n, c) < 12));
        if (!near.length) break;
        const cell = rng.pick(near);
        const to = packRoom(rng.int(6), 1);
        town.apply(Array.from({ length: 1 + rng.int(9) }, (_, level) => ({ cell, level, to })));
      }
      if (!was.changed()) {
        kept++;
        expect(same(build(f, before).drawing, was.drawing), f.id).toBe(true);
      }
      while (town.canUndo) town.undo();
      expect(was.changed(), f.id).toBe(false);
    }
    expect(kept).toBeGreaterThan(3);
  }
}, SLOW);
