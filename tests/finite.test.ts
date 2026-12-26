import { expect, it } from 'vitest';
import type { Drawing, Emitter, Engine } from '../src/engine';
import { MeshWriter } from '../src/engine/geometry/meshWriter';
import { createGrid, demoTown, findFormations, type Formation, Town } from '../src/model';
import { Architecture } from '../src/scene/architecture/architecture';
import { billing } from '../src/scene/formations/billboard';
import { BUILDERS } from '../src/scene/formations/builders';
import { Stage } from '../src/scene/formations/stage';

type Parts = Pick<Drawing, 'lights' | 'props' | 'emitters'>;

const finite = (o: object): boolean => Object.values(o).flat().every((v) => typeof v !== 'number' || Number.isFinite(v));

/** One lamp that is not a number blackens every glossy surface in town. */
const broken = ({ lights, emitters, props }: Parts): object[] => [
  ...lights.filter((l) => !finite(l) || l.range <= 0 || l.w <= 0 || l.h <= 0 || Math.min(l.r, l.g, l.b) < 0),
  ...emitters.filter((e) => !finite(e) || Math.min(e.r, e.g, e.b) < 0),
  ...props.filter((p) => !finite(p) || p.scale <= 0 || p.stretch <= 0),
];

const grid = createGrid();

it.each(['formations', 'styles', 'metropolis'] as const)('every lamp, emitter and prop of %s has a place and a size', (demo) => {
  const town = new Town(grid);
  town.load(demoTown(grid, demo));
  const lights: Drawing['lights'] = [];
  const props: Drawing['props'] = [];
  const torn: number[] = [];
  const engine = {
    geometry: { set: (id: number, chunks: Drawing['chunks']) => Object.values(chunks ?? {}).forEach((c) => c && !c.position.subarray(0, c.vertices * 3).every(Number.isFinite) && torn.push(id)) },
    lights: { set: (_: string, l: Drawing['lights']) => lights.push(...l) },
    props: { set: (_: string, p: Drawing['props']) => props.push(...p) },
    invalidateShadows: () => {},
  } as unknown as Engine;
  const city = new Architecture(engine, town);
  city.invalidateCells(Array(grid.cellCount).keys());
  city.flush();
  const emitters: Emitter[] = city.emitters();
  expect(lights.length).toBeGreaterThan(100);
  const built = [...Array(grid.cellCount).keys()].filter((c) => town.has(c, 1));
  for (let i = 0; i < 40; i++) {
    const cell = built[(i * 97) % built.length]!;
    if (town.has(cell, 1)) city.invalidate(town.apply([{ cell, level: town.top(cell), to: 0 }]));
    city.flush();
  }
  expect(torn).toEqual([]);
  expect(broken({ lights, emitters, props })).toEqual([]);

  const found = findFormations(town);
  const sharing = new Map<number, Formation[]>();
  for (const f of found) for (const c of f.cells) sharing.set(c, [...(sharing.get(c) ?? []), f]);
  const bills = billing(town, found);
  const w = new MeshWriter();
  for (const f of found) {
    const stage = new Stage(town, w, f, sharing, bills.get(f.id) ?? []);
    stage.beat(0, f.x, f.y, f.z);
    const steps = BUILDERS[f.kind](stage);
    while (steps && !steps.next().done);
    expect(broken(w.finish()), f.kind).toEqual([]);
  }
});
