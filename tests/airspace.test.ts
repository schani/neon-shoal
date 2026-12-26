import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import type { Matrix4 } from 'three/webgpu';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { DECK_Y, demoTown, LEVELS, levelTop } from '../src/model';
import { grid, room, Sim } from './sim';

vi.setConfig({ testTimeout: 240_000, hookTimeout: 240_000 });

/** Metres that flying vehicles keep from any room. */
const CLEAR = 4;
const MINUTES = 5;
const DT = 1 / 15;

type Point = { x: number; y: number; z: number };
interface Craft { model: string; matrix: Matrix4; presence: number }
/** Seconds in which a car gets away from a pad when a room goes up on it or beside it. */
const FLEES = 4;

interface Car extends Point { craft: Craft; phase: string; pad: Point | null }
interface Flying {
  traffic: { cars: Car[]; pads: (Point | null)[] };
  flybys: { list: { craft: Craft }[] };
  drones: { drones: { craft: Craft }[] };
  airship: { craft: Craft | null };
}
const flying = (sim: Sim): Flying => sim.life as unknown as Flying;
/** A city where nobody is on foot, so that five minutes pass quickly. */
function skies(demo: Parameters<typeof demoTown>[1]): Sim {
  const sim = new Sim(4);
  const life = sim.life as unknown as Record<string, object>;
  for (const who of ['people', 'animals', 'carts', 'boats']) Object.assign(life[who]!, { update: () => {}, rebuild: () => [], replan: () => {} });
  sim.load(demoTown(grid, demo));
  return sim;
}

const sizes = new Map<string, readonly [number, number, number]>();
const sizeOf = (model: string): readonly [number, number, number] => {
  if (!sizes.has(model)) {
    const file = gunzipSync(readFileSync(`public/assets/vehicles/${model}.near.craft`));
    sizes.set(model, JSON.parse(file.subarray(4, 4 + file.readUInt32LE(0)).toString()).size);
  }
  return sizes.get(model)!;
};
/** Points on the hull. */
function* hull({ model, matrix: { elements: e } }: Craft): Generator<Point> {
  const [w, h, l] = sizeOf(model);
  for (const x of [-w / 2, 0, w / 2]) for (const y of [0, h]) for (const z of [-l / 2, -l / 4, 0, l / 4, l / 2]) yield { x: e[0]! * x + e[4]! * y + e[8]! * z + e[12]!, y: e[1]! * x + e[5]! * y + e[9]! * z + e[13]!, z: e[2]! * x + e[6]! * y + e[10]! * z + e[14]! };
}

/** Metres on the ground between a point and a cell. */
function beside(cell: number, { x, z }: Point): number {
  let inside = true;
  let best = Infinity;
  for (let k = 0; k < 4; k++) {
    const [a, b] = [grid.quads[cell * 4 + k]! * 2, grid.quads[cell * 4 + ((k + 1) & 3)]! * 2];
    const [ax, az, dx, dz] = [grid.verts[a]!, grid.verts[a + 1]!, grid.verts[b]! - grid.verts[a]!, grid.verts[b + 1]! - grid.verts[a + 1]!];
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
    if (dz * (x - ax) - dx * (z - az) > 0) inside = false;
  }
  return inside ? 0 : best;
}

/** Metres between a vehicle and the nearest room; one that lands does not count the roof its pad is on. */
function gap(sim: Sim, craft: Craft, pad: Point | null = null): number {
  const { elements: e } = craft.matrix;
  let best = Infinity;
  for (let c = 0; c < grid.cellCount; c++) {
    if (Math.hypot(grid.centers[c * 2]! - e[12]!, grid.centers[c * 2 + 1]! - e[14]!) > 18) continue;
    const top = levelTop(sim.town.top(c));
    if (top < 0 || e[13]! - top > 12 || (pad && top <= pad.y)) continue;
    for (const p of hull(craft)) best = Math.min(best, Math.hypot(beside(c, p), Math.max(0, p.y - top)));
  }
  return best;
}

interface Flight { seconds: number; closest: Record<string, number>; close: string[] }
function fly(sim: Sim, each: (t: number) => void = () => {}): Flight {
  const life = flying(sim);
  const streets = [...Array(grid.cellCount).keys()].filter((c) => sim.town.top(c) === 0);
  const out: Flight = { seconds: 0, closest: {}, close: [] };
  let [t, n] = [0, 0];
  /** When a car was last on its way to or from a pad. */
  const served = new Map<Car, number>();
  sim.run(MINUTES * 60, () => {
    t += DT;
    // Whoever flies has had this frame to answer what was built in the last.
    if (n++ % 3) return each(t);
    const near = (kind: string, craft: Craft, pad: Point | null = null) => {
      if (craft.presence < 0.05) return;
      const g = gap(sim, craft, pad);
      out.closest[kind] = Math.min(out.closest[kind] ?? Infinity, g);
      if (g < (kind === 'drone' || kind === 'fleeing' ? 0.3 : CLEAR)) out.close.push(`${t.toFixed(1)} s: ${kind} ${craft.model}, ${g.toFixed(2)} m`);
    };
    // Every so often the viewer stands in another street, where cars come down low.
    if (n % 300 === 1) {
      const cell = streets.sort((a, b) => ((a * 7919 + n) % 997) - ((b * 7919 + n) % 997))[0]!;
      const [x, z] = [grid.centers[cell * 2]!, grid.centers[cell * 2 + 1]!];
      sim.camera.position.set(x, DECK_Y + 1.7, z);
      sim.camera.lookAt(x + Math.sin(n), DECK_Y + 1.7, z + Math.cos(n));
      sim.camera.updateMatrixWorld(true);
    }
    for (const c of life.traffic.cars) {
      const open = life.traffic.pads.includes(c.pad);
      if (open && c.phase !== 'cruise') served.set(c, t);
      near(!open && t - (served.get(c) ?? -FLEES) < FLEES ? 'fleeing' : c.phase === 'cruise' ? 'car' : 'landing', c.craft, c.pad && Math.hypot(c.x - c.pad.x, c.z - c.pad.z) < 9 ? c.pad : null);
    }
    for (const f of life.flybys.list) near(f.craft.model === 'courier' ? 'drone' : 'fly-by', f.craft);
    for (const d of life.drones.drones) near('drone', d.craft);
    if (life.airship.craft) near('airship', life.airship.craft);
    out.seconds += DT * 3 * life.traffic.cars.length;
  }, DT);
  return out;
}

describe('what flies', () => {
  let sim: Sim;
  beforeAll(() => {
    sim = skies('formations');
  });

  it('keeps its distance in a city', () => {
    const flight = fly(sim);
    expect(flight.close).toEqual([]);
    expect(flight.closest.landing).toBeLessThan(20);
    expect(flight.seconds).toBeGreaterThan(MINUTES * 60 * 5);
  });

  it('keeps it while rooms go up under it and beside it', () => {
    let next = 0;
    let k = 0;
    const flight = fly(sim, (t) => {
      if (t < next) return;
      next = t + 7;
      const cars = flying(sim).traffic.cars.filter((c) => c.phase === 'cruise' && grid.cellAt(c.x, c.z) >= 0);
      const car = cars[k++ % Math.max(1, cars.length)];
      const under = car ? grid.cellAt(car.x, car.z) : (k * 37) % grid.cellCount;
      const cell = k % 3 ? under : Math.max(under, grid.neighbors[under * 4 + (k & 3)]!);
      const level = sim.town.top(cell) + 1;
      if (level < LEVELS) sim.edit([{ cell, level, to: room }]);
    });
    expect(flight.close).toEqual([]);
    expect(flight.seconds).toBeGreaterThan(MINUTES * 60 * 5);
  });
});
