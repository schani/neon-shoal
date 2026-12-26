import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import type { Matrix4 } from 'three/webgpu';
import { beforeAll, describe, expect, it } from 'vitest';
import { computeFields, DECK_Y, demoTown, findFormations, LEVELS, levelTop } from '../src/model';
import { grid, room, Sim } from './sim';

/** Metres that flying vehicles keep from any room. */
const CLEAR = 4;
/** Twenty seconds over bare rooms; five minutes over a city with all its fittings with `npm run test:long`. */
const { LONG } = process.env;
const SECONDS = LONG ? 300 : 20;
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
/** Rooms as plain boxes, which take no time to draw. */
class Blocks extends Sim {
  protected override settle(cells: Iterable<number>): void {
    const { town, boxes } = this;
    for (const c of cells) {
      const corners = [0, 1, 2, 3].map((k) => grid.quads[c * 4 + k]! * 2);
      const [xs, zs] = [corners.map((v) => grid.verts[v]!), corners.map((v) => grid.verts[v + 1]!)];
      boxes.set(c, new Float32Array([Math.min(...xs), 0, Math.min(...zs), Math.max(...xs), levelTop(town.top(c)), Math.max(...zs)]));
    }
    const found = findFormations(town);
    const places = found.filter((f) => f.kind === 'skyport').map(({ id, x, y, z }) => ({ kind: 'pad' as const, id, x, y, z, yaw: 0, radius: 4 }));
    this.life.rebuild(found, { fields: computeFields(town, found), street: [], outlooks: [], places, solids: [], flat: () => true });
  }
}

/** A city where nobody is on foot, so that minutes pass quickly. */
function skies(): Sim {
  const sim = new (LONG ? Sim : Blocks)(4);
  const life = sim.life as unknown as Record<string, object>;
  for (const who of ['people', 'animals', 'carts', 'boats']) Object.assign(life[who]!, { update: () => {}, rebuild: () => [], replan: () => {} });
  sim.load(demoTown(grid, 'formations'));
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
  const { centers, cellCount } = grid;
  const [x, y, z] = [e[12]!, e[13]!, e[14]!];
  const points = [...hull(craft)];
  let best = Infinity;
  for (let c = 0; c < cellCount; c++) {
    if (Math.abs(centers[c * 2]! - x) > 18 || Math.abs(centers[c * 2 + 1]! - z) > 18) continue;
    const top = levelTop(sim.town.top(c));
    if (top < 0 || y - top > 12 || (pad && top <= pad.y)) continue;
    for (const p of points) if (p.y - top < best) best = Math.min(best, Math.hypot(beside(c, p), Math.max(0, p.y - top)));
  }
  return best;
}

/** What a car did at most on its lane: degrees a second round, metres a second squared to the side, and degrees between its nose and where it flew. */
interface Moves { turn: number; pull: number; slip: number }
interface Flight { seconds: number; closest: Record<string, number>; close: string[]; moves: Moves }
function fly(sim: Sim, each: (t: number) => void = () => {}): Flight {
  const life = flying(sim);
  const streets = [...Array(grid.cellCount).keys()].filter((c) => sim.town.top(c) === 0);
  const out: Flight = { seconds: 0, closest: {}, close: [], moves: { turn: 0, pull: 0, slip: 0 } };
  const last = new Map<Car, { x: number; z: number; yaw: number; vx: number; vz: number; for: number }>();
  const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
  let [t, n] = [0, 0];
  /** When a car was last on its way to or from a pad. */
  const served = new Map<Car, number>();
  sim.run(SECONDS, () => {
    t += DT;
    for (const c of life.traffic.cars) {
      const { elements: e } = c.craft.matrix;
      const [x, z, yaw] = [e[12]!, e[14]!, Math.atan2(e[8]!, e[10]!)];
      const was = last.get(c);
      const [vx, vz] = was ? [(x - was.x) / DT, (z - was.z) / DT] : [0, 0];
      const now = { x, z, yaw, vx, vz, for: was && c.phase === 'cruise' ? was.for + 1 : 0 };
      last.set(c, now);
      if (now.for < 30 || Math.hypot(vx, vz) < 4) continue;
      const { moves } = out;
      moves.turn = Math.max(moves.turn, (Math.abs(wrap(yaw - was!.yaw)) / DT) * 57.3);
      moves.pull = Math.max(moves.pull, Math.abs((vx - was!.vx) * Math.cos(yaw) - (vz - was!.vz) * Math.sin(yaw)) / DT);
      moves.slip = Math.max(moves.slip, Math.abs(wrap(Math.atan2(vx, vz) - yaw)) * 57.3);
    }
    // Whoever flies has had this frame to answer what was built in the last.
    if (n++ % 3) return each(t);
    const near = (kind: string, craft: Craft, pad: Point | null = null) => {
      if (craft.presence < 0.05) return;
      const g = gap(sim, craft, pad);
      out.closest[kind] = Math.min(out.closest[kind] ?? Infinity, g);
      if (g < (kind === 'drone' || kind === 'fleeing' ? 0.3 : CLEAR) && out.close.length < 9) out.close.push(`${t.toFixed(1)} s: ${kind} ${craft.model}, ${g.toFixed(2)} m`);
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
    sim = skies();
  });

  it.runIf(LONG)('keeps its distance in a city', () => {
    const flight = fly(sim);
    expect(flight.close).toEqual([]);
    expect(flight.closest.landing).toBeLessThan(20);
    expect(flight.seconds).toBeGreaterThan(SECONDS * 5);
  });

  it('flies through bends like something with weight', () => {
    // From far off, where nobody makes way for the viewer.
    const { moves } = fly(sim, () => sim.camera.position.set(500, 300, 500));
    expect(moves.turn).toBeLessThan(75);
    expect(moves.pull).toBeLessThan(11);
    expect(moves.slip).toBeLessThan(8);
  });

  it('keeps it while rooms go up under it and beside it', () => {
    let next = 0;
    let k = 0;
    const flight = fly(sim, (t) => {
      const { traffic: { cars }, flybys } = flying(sim);
      if (t < next || !cars.length) return;
      next = t + (LONG ? 7 : 1);
      const under = [...cars.filter((c) => c.phase === 'cruise'), ...flybys.list].map(({ craft: { matrix: { elements: e } } }) => grid.cellAt(e[12]!, e[14]!)).filter((c) => c >= 0);
      if (!under.length) return;
      const below = under[k++ % under.length]!;
      const cell = k % 3 ? below : Math.max(below, grid.neighbors[below * 4 + (k & 3)]!);
      const level = sim.town.top(cell) + 1;
      if (level < LEVELS) sim.edit([{ cell, level, to: room }]);
    });
    expect(flight.close).toEqual([]);
    expect(flight.seconds).toBeGreaterThan(SECONDS * 5);
  });
});
