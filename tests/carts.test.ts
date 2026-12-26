import { Matrix4, Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import type { ContactShadows, Engine, View } from '../src/engine';
import { Walkers } from '../src/engine/actors/people/walkers';
import { createGrid, DECK_Y, demoTown, nodeCell, Rng, Town } from '../src/model';
import { Ground } from '../src/scene/architecture/streetPlan';
import { Carts, inWay, type Streets } from '../src/scene/life/carts';
import { Pavement } from '../src/scene/life/pavement';
import { Sight } from '../src/scene/life/sight';
import { Throng } from '../src/scene/life/throng';
import { trailBy } from '../src/scene/life/trails';
import { prepare, Walkmesh } from '../src/scene/life/walkmesh';
import { World } from '../src/scene/life/world';

await prepare();

const grid = createGrid();
const view = { sees: () => true } as unknown as View;
const town = new Town(grid);
town.load(demoTown(grid, 'title'));
const ground = new Ground(town, () => false);
const world = new World(town, ground);
world.rebuild([], undefined);
const mesh = new Walkmesh();
const street = new Pavement(world, []);
for (const _ of mesh.lay(street));
for (const _ of street.furnish(world, mesh));
const middle = (s: number): { x: number; z: number } => {
  const cell = nodeCell(street.nodes[s]!);
  return { x: grid.centers[cell * 2]!, z: grid.centers[cell * 2 + 1]! };
};
/** The streets by how many people like them. */
const busy = [...street.wish.keys()].sort((a, b) => street.wish[b]! - street.wish[a]!);

describe('street traffic', () => {
  it('goes from out of sight to out of sight, clear of stalls, and past a camera with room to spare', () => {
    let found = 0;
    for (const via of busy.slice(0, 40)) {
      const m = middle(via);
      const eye = { x: m.x + 1.5, z: m.z };
      const trail = trailBy(street, via, (s) => Math.hypot(middle(s).x - m.x, middle(s).z - m.z) > 14, new Rng(via), { gap: 0.45, still: () => 0 }, eye);
      if (!trail) continue;
      found++;
      expect(trail.length).toBeGreaterThan(16);
      for (let s = 0; s < trail.length; s += 0.5) {
        const { x, z } = trail.at(s);
        const c = street.at(town, x, z);
        expect(c).toBeGreaterThanOrEqual(0);
        for (const o of street.solids[c]!) expect(Math.hypot(o.x - x, o.z - z)).toBeGreaterThan(o.r + 0.3);
        for (let e = c * 4; e < c * 4 + 4; e++) if (street.link[e]! < 0) expect(street.beyond(e, x, z)).toBeLessThan(-0.3);
        expect(Math.hypot(x - eye.x, z - eye.z)).toBeGreaterThan(0.85);
      }
    }
    expect(found).toBeGreaterThan(20);
  });

  it('takes no way past somebody who poses', () => {
    let found = 0;
    for (const via of busy.slice(0, 40)) {
      const m = middle(via);
      const trail = trailBy(street, via, (s) => Math.hypot(middle(s).x - m.x, middle(s).z - m.z) > 14, new Rng(via), { gap: 0.45, still: (x, z) => (Math.hypot(x - m.x, z - m.z) < 1.15 ? Infinity : 0) }, null);
      if (!trail) continue;
      found++;
      for (let s = 0; s < trail.length; s += 0.5) expect(Math.hypot(trail.at(s).x - m.x, trail.at(s).z - m.z)).toBeGreaterThan(0.85);
    }
    expect(found).toBeGreaterThan(5);
  });

  it('gets through a crowd that makes way, one after another', () => {
    const sight = new Sight(town);
    sight.survey();
    sight.rebuild(street);
    const walkers = new Walkers();
    const throng = new Throng(walkers, sight, { meet: () => 255, stay: () => {}, enrol: (i) => ((throng.pace[i] = 1.3), (throng.cadence[i] = 0.7)), pose: () => {}, change: () => {}, couple: () => false, plays: () => true, leave: () => {}, stops: () => true, toes: () => 0.2 }, mesh, 1);
    throng.rebuild(world, street, 400, true);
    const m = middle(busy[0]!);
    const looker = { x: m.x, y: DECK_Y, z: m.z, dx: 0, dz: 1 };
    const eye = new Vector3(m.x, DECK_Y + 1.7, m.z);
    let sent = 0;
    const fleet = { add: () => (sent++, { matrix: new Matrix4(), brake: 0 }), remove: () => {} };
    const carts = new Carts({ camera: { position: eye }, fleet } as unknown as Engine, town, ground);
    const streets: Streets = { street, seen: (s) => sight.seen[s] === 1, room: (c, reach) => throng.room(c, reach), still: (x, z) => throng.still(x, z) };
    let [close, stood, ridden] = [0, 0, 0];
    for (let t = 0; t < 120; t += 1 / 30) {
      sight.update(eye);
      carts.update(1 / 30, 4, looker, view, { add: () => {} } as unknown as ContactShadows, streets);
      throng.update(1 / 30, t, eye, looker, view, 400, 0, { count: 0, x: new Float32Array(1), z: new Float32Array(1), r: new Float32Array(1) }, carts.list);
      if (t < 5) continue;
      for (const c of carts.list) {
        ridden++;
        if (c.speed < 0.2) stood++;
        for (let i = 0; i < walkers.high; i++) if (walkers.seen[i] && inWay({ ...c, half: -0.3 }, walkers.x[i]!, walkers.z[i]!) && Math.hypot(walkers.x[i]! - c.x, walkers.z[i]! - c.z) < 0.6) close++;
      }
    }
    expect(sent).toBeGreaterThan(5);
    expect(stood / ridden).toBeLessThan(0.3);
    expect(close / ridden).toBeLessThan(0.03);
  });
});
