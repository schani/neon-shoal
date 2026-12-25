import { describe, expect, it, vi } from 'vitest';
import { grid, room, Sim } from './sim';

vi.setConfig({ testTimeout: 60_000 });

const { centers } = grid;
const near = (r: number) => [...Array(grid.cellCount).keys()].filter((c) => Math.hypot(centers[c * 2]!, centers[c * 2 + 1]!) < r);

/** An island this wide, with nothing on it. */
const island = (r: number, tier: number): Sim => {
  const sim = new Sim(tier);
  sim.edit(near(r).map((cell) => ({ cell, level: 0, to: room })));
  return sim;
};

describe('craft', () => {
  // One click a second, long before the boats have found their routes.
  it.each([0, 4])('that nobody steers any more leaves, in a town of tier %i', (tier) => {
    const sim = tier ? island(30, tier) : new Sim(tier);
    const cells = near(30);
    for (let i = 0; i < 20; i++) {
      const cell = cells[(i * 7) % cells.length]!;
      sim.edit([{ cell, level: sim.town.top(cell) + 1, to: room }]);
      sim.run(0.9);
    }
    const { boats, traffic, drones, parked, airship } = sim.life as unknown as Record<string, Record<string, { length: number; size: number }>>;
    const known = boats!.boats!.length + traffic!.cars!.length + drones!.drones!.length + parked!.cars!.size + (airship!.craft ? 1 : 0);
    expect(known).toBeGreaterThan(5);
    expect(sim.fleet.used).toBe(known);
  });
});
