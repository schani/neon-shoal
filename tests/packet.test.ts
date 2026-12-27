import { describe, expect, it } from 'vitest';
import { FIRST_WEATHER, Evening } from '../src/game/evening';
import { LEVELS } from '../src/model';
import { grid, room, Sim } from './sim';

const { centers, neighbors } = grid;
const mark = grid.cellAt(0, 0);
/** The marked cell, two beside it and the one at the corner between. */
const stage = ((): number[] => {
  const [a, b] = [neighbors[mark * 4]!, neighbors[mark * 4 + 1]!];
  const corner = [0, 1, 2, 3].map((k) => neighbors[a * 4 + k]!).find((c) => c !== mark && [0, 1, 2, 3].some((k) => neighbors[b * 4 + k] === c))!;
  return [mark, a, b, corner];
})();
const inside = (sim: Sim) => sim.life as unknown as {
  people: { people: { helm: object | null; actor: object | null; y: number; x: number; z: number }[] };
  boats: { packet: { stage: string; hull: { ship: { x: number; z: number; yaw: number } } } | null; boats: { hull: string }[] };
};
const harbour = (): Sim => {
  const sim = new Sim(0);
  sim.life.expect(0.7);
  sim.run(1);
  return sim;
};
const raise = (sim: Sim, cells: readonly number[], level = 0) => sim.edit(cells.map((cell) => ({ cell, level, to: room })));

describe('the first boat', () => {
  it('waits with its settlers until there is a quay, and puts them ashore there', () => {
    const sim = harbour();
    const { people, boats } = inside(sim);
    expect(people.people.filter((p) => p.helm && p.y > 1).length).toBeGreaterThanOrEqual(8);
    raise(sim, stage);
    sim.run(3);
    raise(sim, [mark], 1);
    sim.run(40, () => {
      const { x, z, yaw } = boats.packet!.hull.ship;
      for (const d of [-12, -6, 0, 6, 12]) expect(sim.town.top(grid.cellAt(x + Math.sin(yaw) * d, z + Math.cos(yaw) * d))).toBeLessThan(0);
    });
    expect(boats.packet!.stage).toBe('lies');
    const ashore = people.people.filter((p) => !p.helm && p.y > 1);
    expect(ashore.length).toBeGreaterThanOrEqual(8);
    expect(ashore.every((p) => sim.town.has(grid.cellAt(p.x, p.z), 0))).toBe(true);
  });

  it('brings every newcomer while it lies there, one after the other, on foot to their door', () => {
    const sim = harbour();
    raise(sim, stage);
    sim.run(3);
    raise(sim, stage, 1);
    raise(sim, [stage[1]!], 2);
    const newcomer = (id: string, cell: number) => ({ id, name: id, cell, level: 1, color: 0, happy: true });
    sim.run(50);
    const { people } = inside(sim).people;
    const cast = [newcomer('a', stage[0]!)];
    for (const next of [stage[1]!, stage[2]!]) {
      sim.life.setActors([...cast]);
      const who = people.find((p) => p.actor && !sim.life.atHome.some((a) => a === p.actor))!;
      expect(who.helm).not.toBe(null);
      let seconds = 0;
      for (; !sim.life.atHome.some((a) => a === who.actor) && seconds < 60; seconds++) sim.run(1);
      expect(seconds).toBeGreaterThan(3);
      expect(seconds).toBeLessThan(30);
      cast.push(newcomer(`b${next}`, next));
    }
  });

  it('gives way to whoever builds where it lies', () => {
    const sim = harbour();
    raise(sim, stage);
    sim.run(36);
    const { boats, people } = inside(sim);
    const { x, z } = boats.packet!.hull.ship;
    raise(sim, [grid.cellAt(x, z)]);
    sim.run(45);
    expect(boats.packet).toBe(null);
    expect(boats.boats.some((b) => b.hull === 'ferry')).toBe(false);
    expect(people.people.length).toBeGreaterThanOrEqual(8);
  });

  it('is gone with everybody aboard when another town comes', () => {
    const sim = harbour();
    sim.life.expect(null);
    sim.run(2);
    expect(inside(sim).people.people.filter((p) => p.y > 1).length).toBe(0);
  });

});

describe('the first evening', () => {
  it('has a shower that ends, and becomes night', () => {
    const evening = new Evening();
    const seen: string[] = [FIRST_WEATHER];
    let hours = 0;
    const signs: number[] = [];
    for (let i = 1; i <= 60; i++) {
      const w = evening.stroke();
      if (w) seen.push(w);
      for (let t = 0; t < 2; t += 0.1) {
        hours += evening.advance(0.1);
        if (evening.strikes(0.1)) signs.push(i);
      }
    }
    expect(signs).toEqual([12]);
    expect(seen).toEqual(['clear', 'drizzle', 'clear']);
    expect(hours).toBeGreaterThan(1.5);
    expect(hours).toBeLessThan(3);
  });
});

it('leaves nobody of an old town on the water', () => {
  const sim = new Sim(2);
  const { rooms } = sim.town;
  sim.load(rooms.map((_, k) => (k % LEVELS === 0 && Math.hypot(centers[(k / LEVELS) * 2]!, centers[(k / LEVELS) * 2 + 1]!) < 24 ? room : 0)));
  sim.run(4);
  expect(inside(sim).people.people.length).toBeGreaterThan(15);
  sim.load(new Uint8Array(rooms.length));
  sim.life.expect(0.7);
  sim.run(6);
  expect(inside(sim).people.people.filter((p) => !p.helm)).toEqual([]);
});
