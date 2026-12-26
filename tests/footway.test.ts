import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { Drawing, PropRef } from '../src/engine';
import type { Walkers } from '../src/engine/actors/people/walkers';
import { Hold } from '../src/engine/actors/people/poser';
import { DECK_Y, LEVELS } from '../src/model';
import { footing } from '../src/scene/architecture/floor';
import { PUSHING } from '../src/scene/life/manners';
import type { Pavement } from '../src/scene/life/pavement';
import { quarter, Sim } from './sim';

vi.setConfig({ testTimeout: 240_000, hookTimeout: 240_000 });

const STEP = 0.1;
/** Of the point of a footing here. */
const key = (x: number, z: number): number => Math.round(x / STEP) * 8192 + Math.round(z / STEP);

describe('people in the streets of a city', () => {
  let folk = 0;
  /** Seconds that somebody has their middle in something: by what it is. */
  const inside: Record<string, number> = {};
  let trolleys = 0;
  let run = 0;

  beforeAll(() => {
    const sim = new Sim(3);
    sim.load(quarter());
    const { people } = sim.life as unknown as { people: { crowd: { walkers: Walkers }; throng: { state: Uint8Array }; wardrobe: { people: ({ stroll: object } | null)[]; pose(i: number, pose: number, turn: number, x: number, z: number): void }; street: Pavement } };
    const { walkers: w } = people.crowd;
    const solid = new Map<number, string>();
    const cover = (drawing: Pick<Drawing, 'chunks' | 'props'>, what: string): void => {
      const f = footing(drawing, DECK_Y);
      for (let i = 0; i < f.length; i += 2) solid.set(key(f[i]!, f[i + 1]!), what);
    };
    // Handcarts and planters are drawn, scooters and crates placed.
    for (const [id, chunks] of sim.drawn) if (id % LEVELS === 0) cover({ chunks, props: [] }, 'furniture');
    for (const set of sim.sets) cover(set, 'set-piece');
    const placed = (r: PropRef): string => (r.name === 'scooter' ? 'scooter' : 'prop');
    for (const refs of sim.placed.values()) for (const r of refs) if (Math.abs(r.y - DECK_Y) < 1) cover({ chunks: {}, props: [r] }, placed(r));
    // From the busiest street, at eye level, so that everybody around is moved in every frame.
    const { street } = people;
    const s = street.wish.indexOf(Math.max(...street.wish));
    const [x, z] = [0, 2].reduce(([a, b], k) => [a + street.sx[s * 4 + k]! / 2, b + street.sz[s * 4 + k]! / 2], [0, 0]) as [number, number];
    const e = [0, 1, 2, 3].map((k) => s * 4 + k).find((k) => street.link[k]! >= 0)!;
    sim.camera.fov = 75;
    sim.camera.updateProjectionMatrix();
    sim.camera.position.set(x, DECK_Y + 1.7, z);
    sim.camera.lookAt(x + street.nx[e]!, DECK_Y + 1.7, z + street.nz[e]!);
    sim.camera.updateMatrixWorld(true);
    sim.run(1);
    // More trolleys than one meets.
    [...Array(w.high).keys()].filter((i) => w.seen[i] === 2 && people.throng.state[i] === 1).forEach((i, k) => {
      if (k % 8) return;
      people.wardrobe.people[i]!.stroll = PUSHING;
      people.wardrobe.pose(i, -1, 0, 0, 0);
    });
    sim.run(5);
    for (let k = 0; k < 28; k++) {
      sim.run(0.5);
      const near = [...Array(w.high).keys()].filter((i) => w.seen[i] === 2 && people.throng.state[i]! > 0 && people.throng.state[i]! < 4);
      folk += near.length;
      for (const i of near) {
        const what = solid.get(key(w.x[i]!, w.z[i]!));
        if (what) inside[what] = (inside[what] ?? 0) + 1;
        if (w.gaits[i]!.moving.right !== Hold.bar) continue;
        trolleys++;
        const [sin, cos] = [Math.sin(w.yaw[i]!), Math.cos(w.yaw[i]!)];
        for (const j of near) {
          const [ox, oz] = [w.x[j]! - w.x[i]!, w.z[j]! - w.z[i]!];
          if (j !== i && Math.abs(ox * cos - oz * sin) < 0.3 && Math.abs(ox * sin + oz * cos - 1) < 0.48) run++;
        }
      }
    }
  });

  it('walk round what stands there: handcarts, scooters, stalls and set-pieces', () => {
    expect(folk).toBeGreaterThan(2500);
    for (const what of ['furniture', 'scooter', 'prop', 'set-piece']) expect((inside[what] ?? 0) / folk, what).toBeLessThan(0.001);
  });

  it('keep out of what others push before them', () => {
    expect(trolleys).toBeGreaterThan(50);
    expect(run / trolleys).toBeLessThan(0.08);
  });
});
