import { beforeAll, expect, it } from 'vitest';
import { createGrid, type Edit, Rng, Town } from '../src/model';
import type { Commission, Draft } from '../src/scene/architecture/architecture';
import type { Drafter } from '../src/scene/architecture/drafter';
import { drafts } from '../src/scene/architecture/drafts';
import { City, copyOf, differences, strays } from './cityModel';
import { edit, quarter } from './edits';

const grid = createGrid();

/** Draws at once, but hands over as a thread does: copies, and one part at a time. */
class Thread {
  parts: Draft[] = [];
  busy = false;
  failed = false;
  private todo: Draft[] = [];

  draw(town: Commission): void {
    this.busy = true;
    this.todo = [...drafts(new Town(grid), structuredClone(town), 200)].map(({ part, buffer }) => structuredClone(part, { transfer: [buffer] }));
  }

  deliver(): void {
    this.parts.push(...this.todo.splice(0, 1));
  }

  stop(): void {
    [this.parts, this.todo, this.busy] = [[], [], false];
  }
}

const town = new Town(grid);
const thread = new Thread();
let city: City;
const heard = (what: () => void): void => {
  let edits: readonly Edit[] = [];
  const end = town.onChange((e) => (edits = e));
  what();
  end();
  city.edited(edits);
};
const move = (seed: number): void => {
  const other = new Town(grid);
  quarter(other, new Rng(seed), 30);
  heard(() => town.load(other.rooms));
  expect(thread.busy).toBe(true);
};
const same = (): void => {
  const fresh = City.fresh(copyOf(town));
  expect(differences(city, fresh)).toEqual([]);
  expect(strays(city, fresh)).toEqual([]);
};
beforeAll(() => {
  city = new City(town, thread as unknown as Drafter);
});

it('a town drawn on another thread is no different, nor is what is built in it', () => {
  move(1);
  for (; city.architecture.behind; thread.deliver()) city.architecture.flush(5);
  expect(thread.busy).toBe(false);
  for (let i = 0, rng = new Rng(4); i < 6; i++) city.edited(edit(town, rng, 12));
  city.settle();
  same();
}, 240_000);

it('an edit does not wait for the other thread', () => {
  move(2);
  thread.deliver();
  city.architecture.flush(1);
  city.edited(edit(town, new Rng(7), 12));
  expect(thread.busy).toBe(false);
  city.settle();
  same();
}, 240_000);
