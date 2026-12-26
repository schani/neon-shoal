import { beforeAll, describe, expect, it } from 'vitest';
import { Walkers } from '../src/engine/actors/people/walkers';
import type { View } from '../src/engine';
import { createGrid, DECK_Y, demoTown, nodeCell, Town } from '../src/model';
import { Ground } from '../src/scene/architecture/streetPlan';
import { Pavement } from '../src/scene/life/pavement';
import { Sight } from '../src/scene/life/sight';
import { type Looker, Throng } from '../src/scene/life/throng';
import { prepare, Walkmesh } from '../src/scene/life/walkmesh';
import { World } from '../src/scene/life/world';

await prepare();

const grid = createGrid();
const view = { sees: () => true } as unknown as View;
const nobody = { count: 0, x: new Float32Array(1), z: new Float32Array(1), r: new Float32Array(1) };
const high = { x: 100, y: 120, z: 100 };

function city(name: 'title' | 'first'): { town: Town; world: World; street: Pavement; walkers: Walkers; throng: Throng; sight: Sight; mesh: Walkmesh } {
  const town = new Town(grid);
  town.load(demoTown(grid, name));
  const world = new World(town, new Ground(town, () => false));
  world.rebuild([], undefined);
  const mesh = new Walkmesh();
  const street = new Pavement(world, []);
  for (const _ of mesh.lay(street));
  for (const _ of street.furnish(world, mesh));
  const sight = new Sight(town);
  sight.survey();
  sight.rebuild(street);
  const walkers = new Walkers();
  const throng = new Throng(walkers, sight, { meet: () => 255, stay: () => {}, leave: () => {}, stops: () => true, toes: () => 0.2, enrol: (i) => ((throng.pace[i] = 1.3), (throng.cadence[i] = 0.7), (walkers.gaits[i] = { coat: 1 } as never)), pose: () => {}, change: () => {}, couple: () => false, plays: () => true }, mesh, 1, (x, z) => ({ x: x + 1.5, y: DECK_Y + 2.4, z, lux: 60 }), () => 0);
  return { town, world, street, walkers, throng, sight, mesh };
}

describe('crowd', () => {
  const c = city('title');
  const { walkers: w, throng, street, world, mesh } = c;
  const out = (): number[] => [...w.seen.keys()].filter((i) => w.seen[i]);
  const run = (seconds: number, goal: number, eye = high, player: Looker | null = null, rain = 0) => {
    for (let t = 0; t < seconds; t += 1 / 30) {
      c.sight.update(eye as never);
      throng.update(1 / 30, t, eye, player, view, goal, rain, nobody);
    }
  };
  beforeAll(() => {
    throng.rebuild(world, street, 400, true);
    run(6, 400);
  });

  it('fills the streets and keeps to them', () => {
    expect(throng.alive).toBeGreaterThan(360);
    for (const i of out()) {
      const s = street.at(c.town, w.x[i]!, w.z[i]!);
      expect(s).toBeGreaterThanOrEqual(0);
      for (let e = s * 4; e < s * 4 + 4; e++) if (street.link[e]! < 0) expect(street.beyond(e, w.x[i]!, w.z[i]!)).toBeLessThan(0.02);
    }
  });

  it('streams, both ways', () => {
    const moving = out().filter((i) => w.speed[i]! > 0.6);
    expect(moving.length).toBeGreaterThan(throng.alive * 0.3);
    const east = moving.filter((i) => Math.sin(w.yaw[i]!) > 0).length;
    expect(east / moving.length).toBeGreaterThan(0.25);
    expect(east / moving.length).toBeLessThan(0.75);
  });

  it('leaves the walking player some room', () => {
    const s = [...street.wish.keys()].sort((a, b) => street.wish[b]! - street.wish[a]!)[0]!;
    const { centers } = grid;
    const cell = nodeCell(street.nodes[s]!);
    const me = { x: centers[cell * 2]!, y: DECK_Y, z: centers[cell * 2 + 1]!, dx: 0, dz: 1 };
    run(5, 400, { ...me, y: DECK_Y + 1.7 }, me);
    let sum = 0;
    let least = 9;
    for (let k = 0; k < 60; k++) {
      run(0.1, 400, { ...me, y: DECK_Y + 1.7 }, me);
      const d = Math.min(...out().map((i) => Math.hypot(w.x[i]! - me.x, w.z[i]! - me.z)));
      sum += d / 60;
      least = Math.min(least, d);
    }
    expect(sum).toBeGreaterThan(1.05);
    expect(least).toBeGreaterThan(0.7);
  });

  it('makes way for whoever walks in, and has a small scene play before them', () => {
    const { centers } = grid;
    const busy = [...street.wish.keys()].sort((a, b) => street.wish[b]! - street.wish[a]!).slice(0, 12);
    let scenes = 0;
    for (const s of busy) {
      const cell = nodeCell(street.nodes[s]!);
      // Along the street, to the neighbour with most of it behind.
      const next = [...street.link.slice(s * 4, s * 4 + 4)].filter((t) => t >= 0)[0]!;
      const to = nodeCell(street.nodes[next]!);
      const [ox, oz] = [centers[to * 2]! - centers[cell * 2]!, centers[to * 2 + 1]! - centers[cell * 2 + 1]!];
      const long = Math.hypot(ox, oz);
      const me = { x: centers[cell * 2]!, y: DECK_Y, z: centers[cell * 2 + 1]!, dx: ox / long, dz: oz / long };
      const eye = { ...me, y: DECK_Y + 1.7 };
      const before = (i: number): number => Math.hypot(w.x[i]! - me.x, w.z[i]! - me.z) * ((w.x[i]! - me.x) * me.dx + (w.z[i]! - me.z) * me.dz > 0 ? 1 : -1);
      run(1 / 30, 400);
      run(1 / 30, 400, eye, me);
      const { star } = throng;
      if (star >= 0) {
        scenes++;
        expect(before(star)).toBeGreaterThan(6);
        expect(before(star)).toBeLessThan(9.6);
        const facing = (Math.sin(w.yaw[star]!) * (me.x - w.x[star]!) + Math.cos(w.yaw[star]!) * (me.z - w.z[star]!)) / before(star);
        // Seen from the side: neither their back nor their eyes.
        expect(facing).toBeGreaterThan(0.1);
        expect(facing).toBeLessThan(0.9);
      }
      for (const i of out()) if (before(i) > 0 && before(i) < 3) expect(w.speed[i]!).toBeGreaterThan(0.2);
      // They step aside; nobody is thrown.
      const was = out().map((i) => [i, w.x[i]!, w.z[i]!] as const);
      Object.assign(me, { x: me.x + me.dx * 0.05, z: me.z + me.dz * 0.05 });
      run(1 / 30, 400, { ...me, y: DECK_Y + 1.7 }, me);
      for (const [i, x, z] of was) if (w.seen[i] && before(i) > 0 && before(i) < 8) expect(Math.hypot(w.x[i]! - x, w.z[i]! - z) * 30).toBeLessThan(4);
    }
    expect(scenes).toBeGreaterThan(busy.length / 2);
  });

  it('after dark has people stand close by with their backs to whoever walks in, beside the faces of the scene', () => {
    const { centers } = grid;
    throng.day = false;
    let [scenes, close, stay] = [0, 0, 0];
    for (const s of [...street.wish.keys()].sort((a, b) => street.wish[b]! - street.wish[a]!).slice(0, 12)) {
      const cell = nodeCell(street.nodes[s]!);
      const to = nodeCell(street.nodes[[...street.link.slice(s * 4, s * 4 + 4)].find((t) => t >= 0)!]!);
      const [ox, oz] = [centers[to * 2]! - centers[cell * 2]!, centers[to * 2 + 1]! - centers[cell * 2 + 1]!];
      const long = Math.hypot(ox, oz);
      const me = { x: centers[cell * 2]!, y: DECK_Y, z: centers[cell * 2 + 1]!, dx: ox / long, dz: oz / long };
      run(1 / 30, 400);
      run(1 / 30, 400, { ...me, y: DECK_Y + 1.7 }, me, 0.2);
      const { star } = throng;
      if (star < 0) continue;
      scenes++;
      const seen = (i: number): [number, number, number] => {
        const [x, z] = [w.x[i]! - me.x, w.z[i]! - me.z];
        return [x * me.dx + z * me.dz, z * me.dx - x * me.dz, Math.hypot(x, z)];
      };
      const [on, side] = seen(star);
      for (const i of out()) {
        const [ahead, beside, far] = seen(i);
        if (i === star || ahead < 1 || far > 4.6 || w.still[i]! < 0.9) continue;
        close++;
        expect(Math.sin(w.yaw[i]!) * (w.x[i]! - me.x) + Math.cos(w.yaw[i]!) * (w.z[i]! - me.z)).toBeGreaterThan(0);
        expect(Math.abs(beside / ahead - side / on)).toBeGreaterThan(0.2 / ahead);
        // Nor in the middle quarter of the picture.
        expect(Math.abs(beside / ahead)).toBeGreaterThan(0.17 + 0.2 / ahead);
      }
      const near = (): number => out().filter((i) => w.still[i]! > 0.9 && seen(i)[0] > 1 && seen(i)[2] < 4.6).length;
      const before = near();
      run(8, 400, { ...me, y: DECK_Y + 1.7 }, me, 0.2);
      stay += near() / Math.max(1, before);
      // They stay where they are when the town changes elsewhere.
      const [who, stood] = [throng.star, near()];
      const next = new Pavement(world, []);
      for (const _ of mesh.lay(next));
      for (const _ of next.furnish(world, mesh));
      throng.rebuild(world, next, 400, false);
      run(0.5, 400, { ...me, y: DECK_Y + 1.7 }, me, 0.2);
      expect(throng.star).toBe(who);
      expect(near()).toBeGreaterThanOrEqual(stood - 1);
    }
    throng.day = true;
    expect(scenes).toBeGreaterThan(6);
    expect(close / scenes).toBeGreaterThan(1);
    expect(stay / scenes).toBeGreaterThan(0.9);
  });

  it('follows the hour', () => {
    run(20, 120);
    expect(throng.alive).toBeLessThan(330);
  });

  it('leaves decks that are taken away', () => {
    const node = street.nodes[street.wish.indexOf(Math.max(...street.wish))]!;
    c.town.apply([{ cell: nodeCell(node), level: 0, to: 0 }]);
    world.rebuild([], undefined);
    const next = new Pavement(world, []);
    for (const _ of mesh.lay(next));
    for (const _ of next.furnish(world, mesh));
    c.sight.survey();
    c.sight.rebuild(next);
    throng.rebuild(world, next, 120, false);
    run(1, 120);
    for (const i of out()) expect(next.at(c.town, w.x[i]!, w.z[i]!)).toBeGreaterThanOrEqual(0);
  });
});
