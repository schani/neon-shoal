import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { Actor } from '../src/scene/life/life';
import { blocked, demoTown, LEVELS, nodeLevel } from '../src/model';
import { grid, quarter, room, Sim } from './sim';

vi.setConfig({ testTimeout: 240_000, hookTimeout: 240_000 });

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

interface Soul {
  x: number; y: number; z: number; tx: number; tz: number; node: number; doing: string; settled: boolean; inside: number; timer: number;
  spot: { x: number; y: number; z: number } | null; lead: Soul | null; helm: object | null; actor: Actor | null; way: { x: number; z: number }[];
}
/** What is behind the front of `Life`. */
const behind = (sim: Sim) => sim.life as unknown as {
  world: { shore(x: number, y: number, z: number): object | null; perches: { x: number; y: number; z: number }[] };
  people: { people: Soul[]; wanted: number; bustle(): number; retire(p: Soul): void; throng: { state: Uint8Array; alive: number; walkers: { high: number } } };
  traffic: { cars: { phase: string }[] };
  animals: { cats: { cats: { x: number; y: number; z: number; perched: boolean }[] }; flocks: { flocks: { flying: boolean; afloat: boolean }[] } };
};
const resident = (id: string, cell: number, level: number): Actor => ({ id, name: id, cell, level, color: 0x884422, body: '', happy: true });
/** In a wall, or over the water without a jetty. */
const astray = (sim: Sim, p: Soul): boolean => !sim.town.has(grid.cellAt(p.x, p.z), nodeLevel(p.node)) || blocked(sim.town, p.x, p.z, p.y + 0.1);

describe('people in a city', () => {
  const LEAVE = 4;
  let sim: Sim;
  let life: ReturnType<typeof behind>;
  let longest = 0;
  const lost = new Set<Soul>();
  const wrong = new Set<string>();
  /** Seconds on foot, and longest without getting on. */
  let walked = 0;
  let held = 0;
  let longestTry = 0;
  const tried = new Map<Soul, number>();
  beforeAll(() => {
    sim = new Sim(3);
    sim.load(quarter());
    life = behind(sim);
    const { people } = life;
    const { throng } = people;
    const since = new Float32Array(throng.state.length);
    const dt = 1 / 15;
    let t = 0;
    const was = new Map<Soul, readonly [number, number]>();
    const each = () => {
      t += dt;
      if (t % 1 < dt)
        for (const p of people.people) {
          const [x, z] = was.get(p) ?? [Infinity, 0];
          const stays = p.doing === 'walk' && !p.lead && !p.helm && p.inside <= 0 && Math.hypot(p.x - x, p.z - z) < 0.1;
          tried.set(p, stays ? (tried.get(p) ?? 0) + 1 : 0);
          if (p.doing === 'walk') walked++;
          if (stays) held++;
          longestTry = Math.max(longestTry, tried.get(p)!);
          was.set(p, [p.x, p.z]);
        }
      for (const p of people.people) {
        if (p.helm || p.inside > 0) continue;
        if (p.node < 0) lost.add(p);
        else if (p.settled && !p.spot && !p.way.length && ['talk', 'idle', 'phone'].includes(p.doing) && astray(sim, p)) wrong.add(p.doing);
      }
      // Half of the crowd goes home, as it does at night.
      if (t > 10 && people.bustle() !== 300) {
        people.bustle = () => 300;
        for (const { lead } of [...people.people]) if (lead) people.retire(lead);
      }
      for (let i = 0; i < throng.walkers.high; i++) longest = Math.max(longest, (since[i] = throng.state[i] === LEAVE ? since[i]! + dt : 0));
    };
    sim.run(32, each, dt);
  });

  it('go on when whoever they walked with is gone', () => expect(lost.size).toBe(0));
  it('get past whoever is in the way', () => {
    console.warn('HELD', walked, held, longestTry);
    expect(held / walked).toBeLessThan(0.05);
    expect(longestTry).toBeLessThan(6);
  });
  it('stop to talk where there is ground', () => expect([...wrong]).toEqual([]));
  it('get out of the doorway', () => {
    expect(longest).toBeGreaterThan(1);
    expect(longest).toBeLessThan(20);
  });
  it('get into the bath', () => {
    const bathers = life.people.people.filter((p) => p.spot && life.world.shore(p.spot.x, p.spot.y, p.spot.z));
    expect(bathers.length).toBeGreaterThan(2);
    expect(bathers.filter((p) => p.settled).length).toBeGreaterThan(bathers.length * 0.8);
  });
  it('make room for residents, and leave the crowd its own', () => {
    const homes = [...Array(grid.cellCount * LEVELS).keys()].filter((r) => r % LEVELS && sim.town.rooms[r]).slice(0, 400);
    sim.life.setActors(homes.map((r) => resident(`r${r}`, Math.floor(r / LEVELS), r % LEVELS)));
    const { people } = life.people;
    expect(homes.length).toBe(400);
    expect(people.length).toBeLessThanOrEqual(480);
    expect(people.filter((p) => p.actor).length).toBeGreaterThan(380);
  });
  it('and cats do not float', () => {
    const { cats } = life.animals.cats;
    const held = () => cats.filter((c) => c.perched).every((c) => life.world.perches.some((p) => Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z) < 0.1));
    const { x, y, z } = life.world.perches[0]!;
    const cat = Object.assign(cats[0]!, { x, y, z, perched: true });
    const cell = grid.cellAt(cat.x, cat.z);
    const round = [cell, ...[0, 1, 2, 3].map((k) => grid.neighbors[cell * 4 + k]!)].filter((c) => sim.town.has(c, 1));
    sim.edit(round.flatMap((c) => Array.from({ length: LEVELS }, (_, level) => ({ cell: c, level, to: sim.town.has(c, level) ? 1 + ((sim.town.rooms[c * LEVELS + level]! + 40) % 200) : 0 }))));
    sim.run(1);
    expect(held()).toBe(true);
  });
});

describe('residents', () => {
  it.each(['build', 'remove'])('find another way when the player %ss on theirs', (what) => {
    // Straight across every cell, from one side to the other.
    const row = [grid.cellAt(0, 0)];
    for (let out = 0; row.length < 6; ) {
      const next = grid.neighbors[row.at(-1)! * 4 + out]!;
      out = ([0, 1, 2, 3].find((k) => grid.neighbors[next * 4 + k] === row.at(-1))! + 2) & 3;
      row.push(next);
    }
    const sim = new Sim(0);
    sim.edit([...row.map((cell) => ({ cell, level: 0, to: room })), { cell: row[0]!, level: 1, to: room }, { cell: row[0]!, level: 2, to: room }]);
    sim.life.setActors([resident('a', row[0]!, 1), resident('b', row[0]!, 2)]);
    const { people } = behind(sim).people;
    let edits = 0;
    let bad = 0;
    for (let t = 0; t < 1200 && edits < 3; t += 0.5) {
      sim.run(0.5);
      const p = people.find((q) => q.actor && !q.helm && q.way.length > 1 && !q.inside);
      const on = p && grid.cellAt(p.x, p.z);
      const ahead = p?.way.map((s) => grid.cellAt(s.x, s.z)).find((c) => c !== on && row.indexOf(c) > 0 && !people.some((q) => q.actor && grid.cellAt(q.x, q.z) === c));
      if (!p || ahead === undefined) continue;
      edits++;
      sim.edit([what === 'build' ? { cell: ahead, level: 1, to: room } : { cell: ahead, level: 0, to: 0 }]);
      sim.run(1);
      sim.run(18, () => (bad += people.filter((q) => q.actor && !q.helm && q.inside <= 0 && q.y > 0 && astray(sim, q)).length));
      sim.edit([what === 'build' ? { cell: ahead, level: 1, to: 0 } : { cell: ahead, level: 0, to: room }]);
    }
    expect(edits).toBeGreaterThan(1);
    expect(bad).toBe(0);
    expect(people.filter((p) => p.actor).length).toBe(2);
  });
});

it('nothing stays behind when a town is cleared', () => {
  const sim = new Sim(4, 'formations');
  const life = behind(sim);
  for (let t = 0; t < 120 && !life.traffic.cars.some((c) => c.phase !== 'cruise'); t++) sim.run(1);
  expect(life.traffic.cars.some((c) => c.phase !== 'cruise')).toBe(true);
  for (let t = 0; t < 60 && life.animals.flocks.flocks.every((f) => f.flying || f.afloat); t++) sim.run(1);
  sim.life.setTier(0);
  sim.load(demoTown(grid, 'formations').fill(0));
  expect(life.animals.flocks.flocks.every((f) => f.flying || f.afloat)).toBe(true);
  sim.run(12);
  expect(life.traffic.cars).toEqual([]);
  expect(life.people.people.filter((p) => !p.helm)).toEqual([]);
});
