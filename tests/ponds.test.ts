import { expect, it } from 'vitest';
import { type Beasts, MeshWriter, type View } from '../src/engine';
import { JOINTS } from '../src/engine/actors/animals/assets';
import { Rig } from '../src/engine/actors/animals/rig';
import { createGrid, DECK_Y, demoTown, findFormations, Town } from '../src/model';
import { Ground } from '../src/scene/architecture/streetPlan';
import { survey } from '../src/scene/architecture/underfoot';
import { Dog } from '../src/scene/life/dog';
import { Footing } from '../src/scene/life/footing';
import { Pavement } from '../src/scene/life/pavement';
import { World } from '../src/scene/life/world';

const grid = createGrid();
const town = new Town(grid);
town.load(demoTown(grid, 'formations'));
const park = findFormations(town).find((f) => f.kind === 'commons')!;
const world = new World(town, new Ground(town, () => false));
const pond = { kind: 'pool' as const, id: 'pond', x: park.x, y: DECK_Y, z: park.z, yaw: 0, radius: 2 };
world.rebuild([], undefined);
world.ponds = [pond];
const off = (x: number, z: number): number => Math.hypot(x - pond.x, z - pond.z);

it('the dog goes round a pond to the player on the other side', () => {
  const w = new MeshWriter();
  w.stream('core').frame(park.x, DECK_Y, park.z).quad([-9, 0, 9], [9, 0, 9], [9, 0, -9], [-9, 0, -9]);
  const steps = survey({ chunks: w.finish().chunks, props: [] }, DECK_Y);
  let step = steps.next();
  while (!step.done) step = steps.next();
  world.ground.lay('green', step.value);
  const beasts = { rigs: { shepherd: new Rig(JOINTS.shepherd) }, cast: () => {}, spray: () => {} } as unknown as Beasts;
  const dog = new Dog(beasts, new Footing(world), 0);
  const blind = { sees: () => false } as unknown as View;
  const at = (a: number) => ({ x: pond.x + Math.cos(a) * 3.4, y: DECK_Y, z: pond.z + Math.sin(a) * 3.4 });
  let nearest = 99;
  for (let i = 0; i < 900; i++) {
    dog.update(1 / 60, at(Math.min(Math.PI, i / 180)), blind);
    const p = dog.position();
    if (p) nearest = Math.min(nearest, off(p.x, p.z));
  }
  expect(nearest).toBeGreaterThan(pond.radius * 1.22);
  const [p, goal] = [dog.position()!, at(Math.PI)];
  expect(Math.hypot(p.x - goal.x, p.z - goal.z)).toBeLessThan(3.2);
});

it('a pond keeps the crowd out of every cell it reaches into', () => {
  const r = pond.radius * 1.22;
  const street = new Pavement(world, [{ x: pond.x, z: pond.z, r }]);
  for (let a = 0; a < 6.28; a += 0.1)
    for (const d of [0.3, 0.7, 0.95]) {
      const [x, z] = [pond.x + Math.cos(a) * r * d, pond.z + Math.sin(a) * r * d];
      const s = street.at(town, x, z);
      if (s >= 0) expect(street.free(s, x, z, 0)).toBe(false);
    }
});
