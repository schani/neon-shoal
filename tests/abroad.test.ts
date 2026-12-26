import { Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { DECK_Y, LEVELS, nodeCell, packRoom } from '../src/model';
import { abroad } from '../src/scene/life/abroad';
import type { Pavement } from '../src/scene/life/pavement';
import type { World } from '../src/scene/life/world';
import { grid, quarter, Sim } from './sim';

const { cellCount, centers } = grid;

/** Decks where `floors` says 0, houses where it says more. */
const town = (floors: (x: number, z: number, c: number) => number): Uint8Array => {
  const rooms = new Uint8Array(cellCount * LEVELS);
  for (let c = 0; c < cellCount; c++) for (let l = floors(centers[c * 2]!, centers[c * 2 + 1]!, c); l >= 0; l--) rooms[c * LEVELS + l] = packRoom(1 + (c % 5), 1);
  return rooms;
};
const [platform, dock] = [(x: number, z: number) => Math.hypot(x, z) < 11, (x: number, z: number) => Math.abs(x) < 8 && Math.abs(z) < 100];
/** Every other cell a house, up to `r` metres from the end of a long dock. */
const village = (r: number, high: number) => town((x, z, c) => (Math.hypot(x, z - 60) < r ? (c % 5 < 2 ? high : 0) : dock(x, z) ? 0 : -1));

const TOWNS: Record<string, Uint8Array> = {
  'a platform': town((x, z) => (platform(x, z) ? 0 : -1)),
  'a long dock': town((x, z) => (dock(x, z) ? 0 : -1)),
  'docks in a ring': town((x, z) => (Math.abs(Math.hypot(x, z) - 60) < 8 ? 0 : -1)),
  'one house on a dock': town((x, z, c) => (dock(x, z) ? (c === grid.cellAt(0, 0) ? 2 : 0) : -1)),
  'a few houses on a dock': village(14, 1),
  'a hamlet': village(22, 2),
  'a village': village(30, 3),
  'a small town': village(40, 4),
  'two villages and a dock between them': town((x, z, c) => (Math.hypot(x, Math.abs(z) - 70) < 24 ? (c % 5 < 2 ? 3 : 0) : dock(x, z) ? 0 : -1)),
  'a quarter': quarter(),
};

interface Soul { x: number; y: number; z: number; node: number; helm: object | null; actor: object | null; doing: string; presence: number }
const sim = new Sim(1);
const { world, people } = sim.life as unknown as { world: World; people: { people: Soul[]; street: Pavement; throng: { alive: number; state: Uint8Array; cell: Int32Array; inView: Uint8Array; walkers: { high: number; x: Float32Array; z: Float32Array } } } };

/** Metres along the decks to the nearest house, by street. */
function away({ count, link, nodes, sx, sz }: Pavement): number[] {
  const out = Array<number>(count).fill(Infinity);
  const queue = [...out.keys()].filter((s) => [0, 1, 2, 3].some((k) => sim.town.has(sim.town.neighbor(nodeCell(nodes[s]!), k), 1)));
  for (const s of queue) out[s] = 0;
  const mid = (s: number): [number, number] => [(sx[s * 4]! + sx[s * 4 + 2]!) / 2, (sz[s * 4]! + sz[s * 4 + 2]!) / 2];
  for (const s of queue)
    for (const n of link.slice(s * 4, s * 4 + 4)) {
      const d = n < 0 ? Infinity : out[s]! + Math.hypot(mid(s)[0] - mid(n)[0], mid(s)[1] - mid(n)[1]);
      if (d < out[n]!) queue.push(((out[n] = d), n));
    }
  return out;
}

describe('people in the streets', () => {
  it.each(Object.keys(TOWNS))('of %s are as many as live there make, and stay near the houses', (name) => {
    sim.load(TOWNS[name]!);
    sim.camera.rotation.y = Math.PI;
    sim.camera.updateMatrixWorld(true);
    sim.run(9, () => {}, 0.1);
    const { street, throng } = people;
    const { houses } = world;
    const far = away(street);
    const cast = people.people.filter((p) => !p.helm && !p.actor && Math.abs(p.y - DECK_Y) < 1 && p.doing !== 'serve' && p.doing !== 'guard' && p.presence > 0);
    const here = Array<number>(street.count).fill(0);
    for (const p of cast) here[street.of[nodeCell(p.node)]!]!++;
    for (let i = 0; i < throng.walkers.high; i++) if (throng.state[i]) here[throng.cell[i]!]!++;
    const all = here.reduce((a, b) => a + b, 0);
    const lonely = far.filter((d) => d >= 25).length;
    const per = (from: number, to: number): number => {
      const streets = [...far.keys()].filter((s) => far[s]! >= from && far[s]! < to);
      return streets.reduce((n, s) => n + here[s]!, 0) / Math.max(1, streets.length);
    };
    expect(all).toBeLessThan(abroad(houses) * 1.25 + lonely / 9 + 3);
    // Where there are more houses than streets these are full.
    expect(all).toBeGreaterThan(houses ? Math.min(abroad(houses) * 0.5, street.count * 5) : 2);
    expect(per(25, Infinity)).toBeLessThan(0.25);
    if (houses >= 40) expect(per(0, 8)).toBeGreaterThan(4 * per(25, Infinity));
  }, 300000);

  it.each([3, 4, 5])('do not follow the player from a city to a house on a dock after %d s', (seconds) => {
    const count = (): number => people.people.filter((p) => !p.helm && Math.abs(p.y - DECK_Y) < 1 && p.presence > 0).length + people.throng.alive;
    sim.load(TOWNS['a quarter']!);
    sim.run(seconds, () => {}, 0.1);
    expect(count()).toBeGreaterThan(200);
    sim.load(TOWNS['one house on a dock']!);
    sim.run(3, () => {}, 0.1);
    expect(count()).toBeLessThan(30);
  }, 300000);

  it('come out of doors and from where nobody looks', () => {
    sim.load(TOWNS['a village']!);
    sim.camera.position.set(40, 30, 100);
    sim.camera.lookAt(0, 0, 60);
    sim.camera.updateMatrixWorld(true);
    const { throng } = people;
    const view = sim.camera.projectionMatrix.clone().multiply(sim.camera.matrixWorldInverse);
    const sees = (x: number, z: number): boolean => {
      const p = new Vector3(x, DECK_Y + 1, z).applyMatrix4(view);
      return Math.abs(p.x) < 0.95 && Math.abs(p.y) < 0.95 && p.z < 1;
    };
    const known = new Set<object | number>();
    let [t, came, popped] = [0, 0, 0];
    sim.run(12, () => {
      t += 0.1;
      const now: [object | number, number, number, boolean][] = people.people.filter((p) => !p.helm && Math.abs(p.y - DECK_Y) < 1).map((p) => [p, p.x, p.z, sees(p.x, p.z)]);
      for (let i = 0; i < throng.walkers.high; i++) if (throng.state[i]) now.push([i, throng.walkers.x[i]!, throng.walkers.z[i]!, throng.inView[throng.cell[i]!] === 1]);
      for (const k of known) if (typeof k === 'number' && !throng.state[k]) known.delete(k);
      for (const [who, x, z, shown] of now) {
        if (known.has(who)) continue;
        known.add(who);
        if (t < 1) continue;
        came++;
        if (shown && world.doors.every((d) => Math.hypot(d.x - x, d.z - z) > 1.5)) popped++;
      }
    }, 0.1);
    expect(came).toBeGreaterThan(0);
    expect(popped, `of ${came}`).toBe(0);
  }, 300000);
});
