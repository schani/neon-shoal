import { expect, it } from 'vitest';
import type { MeshChunk } from '../src/engine';
import { DECK_Y, type DemoName, demoTown, LEVELS, nodeCell, Rng } from '../src/model';
import type { Dog } from '../src/scene/life/dog';
import type { Roamer } from '../src/scene/life/roamer';
import type { Strays } from '../src/scene/life/strays';
import type { World } from '../src/scene/life/world';
import { grid, room, Sim } from './sim';

/** Metres a paw may be off the ground, and half of what it covers. */
const [CLOSE, PAW] = [0.02, 0.025];
type Corner = readonly [number, number, number];

/** A town that can be asked how its animals stand in it as it is drawn. */
class Zoo extends Sim {
  private readonly parts = (this.life as unknown as { animals: { strays: Strays; dog: Dog } }).animals;
  private readonly low = new WeakMap<MeshChunk, Corner[][]>();

  get beasts(): Roamer[] {
    const { strays, dog } = this.parts;
    return [...strays.all.flatMap((s) => (s ? [s.roam] : [])), ...(dog.out ? [dog.roam] : [])];
  }

  /** Triangles of a drawing that an animal could touch. */
  private touchable(mesh: MeshChunk): Corner[][] {
    let found = this.low.get(mesh);
    if (!found) {
      found = [];
      const { position: p, index } = mesh;
      const corner = (i: number): Corner => [p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!];
      for (let t = 0; t < index.length; t += 3) {
        const three = [corner(index[t]!), corner(index[t + 1]!), corner(index[t + 2]!)];
        const y = three.map((v) => v[1] - DECK_Y);
        if (Math.min(...y) < 1 && Math.max(...y) > -0.3) found.push(three);
      }
      this.low.set(mesh, found);
    }
    return found;
  }

  /** Those within `r` of a place. */
  private around(x: number, z: number, r: number): Corner[][] {
    const out: Corner[][] = [];
    const cell = grid.cellAt(x, z);
    const cells = new Set([cell, ...grid.vertCells.filter((c) => c.includes(cell)).flat()]);
    const near = [...cells].flatMap((c) => [this.drawn.get(c * LEVELS), this.drawn.get(c * LEVELS + 1)]);
    for (const chunks of [...near, ...this.sets.map((s) => s.chunks)])
      for (const mesh of [chunks?.core, chunks?.detail])
        for (const t of mesh ? this.touchable(mesh) : []) {
          const [xs, zs] = [t.map((v) => v[0]), t.map((v) => v[2])];
          if (Math.min(...xs) < x + r && Math.max(...xs) > x - r && Math.min(...zs) < z + r && Math.max(...zs) > z - r) out.push(t);
        }
    return out;
  }

  /** How far each paw on the ground is from it, and how far the middle of the body is from whatever stands there. */
  check(r: Roamer): { off: number[]; gap: number } {
    const { pose: p } = r.stride;
    const near = this.around(p.x, p.z, 1);
    const off: number[] = [];
    for (let k = 0; k < 4; k++) {
      // Lifted for a step, or to be licked.
      if (!r.stride.down(k) || (p.fold[k]! > 0.01 && r.stride.hold !== 'loaf')) continue;
      const [x, y, z] = [...p.paws.subarray(k * 3, k * 3 + 3)] as [number, number, number];
      const floors = [[0, 0], [PAW, 0], [-PAW, 0], [0, PAW], [0, -PAW]].map(([u, v]) => Math.max(-9, ...near.map((t) => over(t, x + u!, z + v!)).filter((h) => h < DECK_Y + 0.35)));
      off.push(Math.min(...floors.map((h) => Math.abs(h - y))));
    }
    const [s, c] = [Math.sin(p.yaw), Math.cos(p.yaw)];
    const back = r.rig.ahead[1] * p.size;
    const reach = (r.rig.ahead[0] * p.size - back) / 4;
    const gaps = [0, 1, 2, 3, 4].flatMap((k) => near.map((t) => beside(t, p.x + s * (back + k * reach), p.z + c * (back + k * reach), Math.max(p.fore, p.rear) + r.rig.tall[0] * 0.45 * p.size)));
    return { off, gap: Math.min(9, ...gaps) };
  }
}

/** Height of a triangle above a point, if it is there at all. */
function over([a, b, c]: Corner[], x: number, z: number): number {
  const [bx, bz, cx, cz] = [b![0] - a![0], b![2] - a![2], c![0] - a![0], c![2] - a![2]];
  const area = bx * cz - bz * cx;
  const [u, v] = [((x - a![0]) * cz - (z - a![2]) * cx) / area, (bx * (z - a![2]) - bz * (x - a![0])) / area];
  return Math.abs(area) > 1e-7 && u >= 0 && v >= 0 && u + v <= 1 ? a![1] + (b![1] - a![1]) * u + (c![1] - a![1]) * v : -9;
}

/** How far a point is from where a triangle passes its height. */
function beside(t: Corner[], x: number, z: number, y: number): number {
  const cut = t.flatMap((a, i) => {
    const b = t[(i + 1) % 3]!;
    const s = (y - a[1]) / (b[1] - a[1]);
    return a[1] > y !== b[1] > y ? [[a[0] + (b[0] - a[0]) * s, a[2] + (b[2] - a[2]) * s] as const] : [];
  });
  if (cut.length < 2) return 9;
  const [[ex, ez], [fx, fz]] = cut as [readonly [number, number], readonly [number, number]];
  const [dx, dz] = [fx - ex, fz - ez];
  const k = Math.max(0, Math.min(1, ((x - ex) * dx + (z - ez) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(ex + dx * k - x, ez + dz * k - z);
}

it.each<[DemoName, number, number, number]>([['title', 44, -45, 24], ['title', -20, 30, 24], ['metropolis', 10, 10, 24]])('cats and dogs stand on the ground as it is drawn, and in nothing: %s at %i, %i', (name, x, z, r) => {
  const zoo = new Zoo(3);
  const rng = new Rng(x + 7);
  const { centers } = grid;
  // Three storeys will do.
  zoo.load(demoTown(grid, name).map((v, k) => (k % LEVELS < 4 && Math.hypot(centers[Math.floor(k / LEVELS) * 2]! - x, centers[Math.floor(k / LEVELS) * 2 + 1]! - z) < r ? v : 0)));
  zoo.camera.position.set(x, DECK_Y + 6, z);
  zoo.camera.updateMatrixWorld(true);
  const { world, people, carts } = zoo.life as unknown as { world: World; people: { about(x: number, z: number, r: number, each: (x: number, z: number, r: number) => void): void }; carts: { list: { x: number; z: number }[] } };
  const [off, gaps, met, passed]: number[][] = [[], [], [], []];
  for (let round = 0; round < 4; round++) {
    for (let s = 0; s < 6; s++) {
      zoo.run(1.3);
      const all = zoo.beasts;
      for (const [i, b] of all.entries()) {
        const found = zoo.check(b);
        off!.push(...found.off);
        gaps!.push(found.gap - b.girth);
        for (const o of all.slice(i + 1)) met!.push(Math.hypot(o.x - b.x, o.z - b.z) - o.girth - b.girth);
        people.about(b.x, b.z, 2, (px, pz) => void passed!.push(Math.hypot(px - b.x, pz - b.z) - b.girth - 0.1));
        for (const o of carts.list) met!.push(Math.hypot(o.x - b.x, o.z - b.z) - b.girth - 0.3);
      }
    }
    zoo.edit(Array.from({ length: 3 }, () => ({ cell: nodeCell(rng.pick(world.streets)), level: 1, to: room })));
  }
  if (process.env.SAY) console.error(name, { paws: off!.length, bodies: gaps!.length, off: [0.5, 0.9, 0.99, 1].map((q) => at(off!, q)), gaps: [0, 0.01, 0.1, 0.5].map((q) => at(gaps!, q)), met: at(met!, 0), passed: [0, 0.01, 0.1].map((q) => at(passed!, q)) });
  expect(gaps!.length).toBeGreaterThan(20);
  expect(Math.max(...off!)).toBeLessThan(CLOSE);
  expect(Math.min(...gaps!)).toBeGreaterThan(0);
  expect(Math.min(...met!)).toBeGreaterThan(0);
  // Nobody steps on one, but for a paw in passing.
  expect(at(passed!, 0.02)).toBeGreaterThan(0);
}, 300_000);

const at = (a: readonly number[], q: number): number => [...a].sort((x, y) => x - y)[Math.floor(q * (a.length - 1))]!;
