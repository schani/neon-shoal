import { describe, expect, it, vi } from 'vitest';
import { facing } from '../src/game/framing';
import { CAST, type Character } from '../src/game/residents';
import { type Unfit, WishBook } from '../src/game/wishes';
import { computeFields, DECK_Y, findFormations, LEVELS, levelBase, levelTop, packRoom, type StyleId, Town } from '../src/model';
import { Rng } from '../src/model/rng';
import { grid, Sim } from './sim';

vi.setConfig({ testTimeout: 240_000 });

const seeded = (seed: number) => {
  const r = new Rng(seed);
  return () => r.next();
};
const middle = grid.cellAt(0, 0);
const beside = (cell: number, k = 0): number => grid.neighbors[cell * 4 + k]!;
const floors = (cell: number, top: number, room = packRoom(0, 0)) => Array.from({ length: top + 1 }, (_, level) => ({ cell, level, to: room }));

describe('homes', () => {
  it('have windows where glass is drawn, on their own walls, and a view of them', () => {
    const r = seeded(11);
    let [rooms, blind, hidden] = [0, 0, 0];
    for (let style = 0; style < 6; style++) {
      const sim = new Sim(1);
      const cells = [middle];
      while (cells.length < 14) {
        const c = beside(cells[Math.floor(r() * cells.length)]!, Math.floor(r() * 4));
        if (c >= 0 && !cells.includes(c)) cells.push(c);
      }
      sim.edit(cells.flatMap((c, i) => floors(c, i % 3 ? Math.floor(r() * 4) : 0, packRoom(style as StyleId, i % 8))));
      for (const cell of cells)
        for (let level = 1; level <= sim.town.top(cell); level++) {
          const home = sim.architecture.home(cell, level)!;
          rooms++;
          if (!home.windows.length) blind++;
          else if (!facing(sim.town, cell, home.windows, 20)) hidden++;
          for (const w of home.windows) {
            expect(Math.hypot(w.dx, w.dz)).toBeCloseTo(1, 1);
            expect(w.y).toBeGreaterThan(levelBase(level) - 0.5);
            expect(w.y).toBeLessThan(levelTop(level) + 4);
            expect(Math.hypot(w.x - grid.centers[cell * 2]!, w.z - grid.centers[cell * 2 + 1]!)).toBeLessThan(6);
          }
        }
    }
    expect(rooms).toBeGreaterThan(80);
    expect(blind / rooms).toBeLessThan(0.3);
    expect(hidden / rooms).toBeLessThan(0.2);
  });

  it('light up when the newcomer has walked there, not before', () => {
    const sim = new Sim(1);
    // Houses all round, so that no boat can land.
    const street = [middle];
    while (street.length < 9) street.push([0, 1, 2, 3].map((k) => beside(street.at(-1)!, k)).find((c) => !street.includes(c))!);
    const around = [...new Set(street.flatMap((c) => [0, 1, 2, 3].map((k) => beside(c, k))))].filter((c) => !street.includes(c));
    const house = around.find((c) => [0, 1, 2, 3].some((k) => beside(c, k) === middle))!;
    sim.edit([...street.map((cell) => ({ cell, level: 0, to: 1 })), ...around.flatMap((c) => floors(c, 1))]);
    sim.run(1);
    const actor = (id: string, cell: number) => ({ id, name: id, cell, level: 1, color: 0, body: CAST[0]!.body, happy: true });
    sim.life.setActors([actor('a', house)]);
    const { people } = (sim.life as unknown as { people: { people: { actor: object | null; x: number; z: number }[] } }).people;
    const who = people.find((p) => p.actor)!;
    const far = () => Math.hypot(who.x - grid.centers[house * 2]!, who.z - grid.centers[house * 2 + 1]!);
    expect(sim.life.atHome).toEqual([]);
    expect(far()).toBeGreaterThan(9);
    let seconds = 0;
    while (!sim.life.atHome.length && seconds < 130) {
      sim.run(1);
      seconds++;
    }
    expect(sim.life.atHome.map((a) => a.id)).toEqual(['a']);
    expect(seconds).toBeGreaterThan(3);
    expect(far()).toBeLessThan(9);
    // A town that is opened has them all at home.
    sim.life.setActors([actor('b', house), actor('c', house)]);
    expect(sim.life.atHome).toHaveLength(2);
  });
});

describe('the wish book', () => {
  const cast: Character[] = [{ ...CAST[0]!, id: 'a', wave: 0, needs: [{ kind: 'floor', min: 3, text: '' }] }];
  const open = (judge?: Unfit) => {
    const town = new Town(grid);
    const book = new WishBook(town, cast, judge);
    book.load(null);
    const look = (edits: Parameters<WishBook['observe']>[2] = []) => {
      const formations = findFormations(town);
      book.observe(formations, () => computeFields(town, formations), edits);
    };
    const run = (seconds: number) => {
      for (let t = 0; t < seconds; t += 1 / 60) book.update(1 / 60, 1e3);
    };
    town.onChange(look);
    look();
    run(2);
    return { town, book, run };
  };

  it('sends nobody into a room that is no home, says why, and leaves those alone who live there', () => {
    let why: string | null = 'no window and no door';
    const { town, book, run } = open((_, cell, level) => (cell === middle && level === 3 ? why : null));
    town.apply(floors(middle, 2));
    run(1);
    town.apply([{ cell: middle, level: 3, to: 1 }]);
    run(8);
    expect(book.settled()).toEqual([]);
    expect(book.wishes[0]!.note).toEqual({ text: why, close: true });
    why = null;
    town.apply([{ cell: middle, level: 4, to: 1 }]);
    run(8);
    expect(book.settled()).toHaveLength(1);
    why = 'no window and no door';
    town.apply([{ cell: beside(middle), level: 0, to: 1 }]);
    run(8);
    expect(book.settled()).toHaveLength(1);
  });

  it('says on which floor the last room is, and where the next one belongs', () => {
    const { town, book, run } = open();
    town.apply(floors(middle, 1));
    town.apply([{ cell: middle, level: 2, to: 1 }]);
    run(1);
    expect(book.wishes[0]!.note).toEqual({ text: 'on the 2nd floor', close: true });
    const [site] = book.sites('a');
    expect(site).toMatchObject({ cell: middle, level: 3, short: 0 });
    town.apply([{ cell: middle, level: 3, to: 1 }]);
    run(8);
    expect(book.settled()).toHaveLength(1);
    expect(book.wishes).toEqual([]);
  });

  it('names a place for every wish of the first two waves that some town can meet', () => {
    const town = new Town(grid);
    const near = Array.from({ length: grid.cellCount }, (_, c) => c).filter((c) => Math.hypot(grid.centers[c * 2]!, grid.centers[c * 2 + 1]!) < 30);
    const r = seeded(5);
    town.apply(near.flatMap((c) => floors(c, r() < 0.5 ? 0 : 1 + Math.floor(r() * 4), packRoom(Math.floor(r() * 6) as StyleId, 0))));
    const formations = findFormations(town);
    for (const who of CAST.filter((c) => c.wave < 2)) {
      const book = new WishBook(town, [{ ...who, wave: 0 }]);
      book.load(null);
      book.observe(formations, () => computeFields(town, formations), []);
      for (let t = 0; t < 1.3; t += 1 / 60) book.update(1 / 60, 1e3);
      const wish = book.wishes[0];
      if (!wish || wish.conditions.every((c) => c.met)) continue;
      for (const { cell, level } of book.sites(who.id)) {
        expect(town.top(cell)).toBe(level - 1);
        expect(level).toBeLessThan(LEVELS);
        expect(levelTop(level)).toBeGreaterThan(DECK_Y);
      }
    }
  });
});
