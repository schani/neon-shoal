import { hash, type Town } from '../../../../model';
import type { RoomCtx } from '../../context';
import { leadOf } from '../common';
import type { Look } from './look';
import type { Coat } from './plants';

/** Where a creeper stands or hangs: it covers `reach` metres round (x, z) at y, thinning out over `long` metres upwards or down. */
export interface Root {
  x: number;
  y: number;
  z: number;
  reach: number;
  long: number;
  up: boolean;
  seed: number;
  /** Share of its length that is alive, from the root. */
  alive: number;
}

const LEVEL = 3.4;
const cornersOf = ({ grid }: Town, cell: number): [number, number][] => [0, 1, 2, 3].map((i) => [grid.verts[grid.quads[cell * 4 + i]! * 2]!, grid.verts[grid.quads[cell * 4 + i]! * 2 + 1]!]);

/** Houses that nobody has cut back for thirty years. */
export const isLost = ({ building: b }: RoomCtx): boolean => b.to > 1 && b.rnd(144) < 0.13;

/**
 * Creepers of a whole building. Some have none, most one great mass, a few two: up from the soil at a corner, down from the roof, or
 * out of a gutter half way. One in eight has gone under altogether. Continuous over storeys and round corners. `base`: height of this storey's floor.
 */
export function rootsOf(c: RoomCtx, k: Look, base: number): Root[] {
  const { building: b, town, level } = c;
  const ground = base - (level - b.from) * LEVEL;
  const top = base + (b.to - level + 1) * LEVEL;
  const corners = cornersOf(town, leadOf(town.grid, c.cell));
  const first = Math.floor(b.rnd(141) * 4);
  const out: Root[] = [];
  if (isLost(c)) {
    for (const [n, up] of [[first, true], [(first + 2) % 4, false], [(first + 1) % 4, true]] as const) {
      const [x, z] = corners[n]!;
      out.push({ x, y: up ? ground : top + 0.7, z, up, reach: 8 + 3 * b.rnd(145 + n), long: 26 + 30 * b.rnd(149), seed: b.rnd(143) * 40, alive: 2 });
    }
    return out;
  }
  for (let n = 0; n < (k.grown < 0.4 ? 0 : k.grown < 0.8 ? 1 : 2); n++) {
    const r = (i: number) => hash(b.id, n, i, 73);
    const at = (first + n * 2) % 4;
    const [[ax, az], [bx, bz]] = [corners[at]!, corners[(at + 1) % 4]!];
    const t = r(0) < 0.5 ? 0 : 0.5 * r(1);
    const [x, z] = [ax + (bx - ax) * t, az + (bz - az) * t];
    const seed = r(2) * 40;
    const alive = r(3) < 0.4 ? 0.35 + 0.5 * r(4) : 2;
    const how = r(5);
    if (how < 0.55 && c.grounded && b.from === 1) out.push({ x, y: ground, z, up: true, reach: 2.4 + 3.4 * r(6), long: 6 + 24 * r(7) ** 1.3, seed, alive });
    else if (how < 0.85 && c.above <= b.to - level) out.push({ x, y: top + 0.7, z, up: false, reach: 2.4 + 3.4 * r(6), long: 3 + 13 * r(7) ** 1.3, seed, alive });
    else if (top - ground > 14) out.push({ x, y: ground + (top - ground) * (0.4 + 0.35 * r(8)), z, up: false, reach: 1.8 + 2 * r(6), long: 4 + 8 * r(7), seed, alive });
  }
  return out;
}

/** Smooth 0..1 noise with bumps about a metre across. */
function noise(x: number, y: number, z: number, salt: number): number {
  const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const s = (t: number) => t * t * (3 - 2 * t);
  const [u, v, f] = [s(x - i), s(y - j), s(z - k)];
  let sum = 0;
  for (let n = 0; n < 8; n++) {
    const [a, b, c] = [n & 1, (n >> 1) & 1, n >> 2];
    sum += (a ? u : 1 - u) * (b ? v : 1 - v) * (c ? f : 1 - f) * hash(i + a + (k + c) * 131, j + b, salt);
  }
  return sum;
}

/** What they make of a wall or a parapet: `at` gives world x and z for a place along it, y is counted from `base`. */
export function coatOf(roots: readonly Root[], at: (x: number) => readonly [number, number], base: number): Pick<Coat, 'cover' | 'dead' | 'swell'> {
  const s = Math.floor((roots[0]?.seed ?? 0) * 97);
  /** How far growth has got, and how far along its root the place lies. */
  type Reach = readonly [number, number, Root | null];
  const grown = (x: number, y: number): Reach => {
    const [px, pz] = at(x);
    const py = base + y;
    let out: Reach = [0, 0, null];
    let ragged = -9;
    for (const o of roots) {
      const run = (o.up ? py - o.y : o.y - py) / o.long;
      if (run < -0.2 || run > 1.4) continue;
      const d = Math.hypot(px - o.x, pz - o.z) / o.reach;
      if (d > 1.6) continue;
      // Broad lobes, and fingers along the way it grows.
      if (ragged < -1) ragged = 1.3 * (noise(px * 0.42, py * 0.36, pz * 0.42, s) - 0.5) + 0.9 * (noise(px * 1.1, py * 0.28, pz * 1.1, s + 1) - 0.5);
      const v = Math.min(1, 1.3 * (0.94 - d ** 1.6 - Math.max(0, run) ** 1.8 + ragged));
      if (v > out[0]) out = [v, run, o];
    }
    return out;
  };
  // A plant asks for several things at the place where it stands.
  let last: { x: number; y: number; is: Reach } | null = null;
  const best = (x: number, y: number): Reach => (last && last.x === x && last.y === y ? last : (last = { x, y, is: grown(x, y) })).is;
  return {
    cover: (x, y) => best(x, y)[0],
    dead: (x, y) => {
      const [, run, o] = best(x, y);
      return o ? Math.max(0, Math.min(1, (run - o.alive) * 5)) : 0;
    },
    swell: (x, y) => {
      const [px, pz] = at(x);
      return 0.84 * noise(px * 0.62, (base + y) * 0.85, pz * 0.62, s + 2) + 0.16 * noise(px * 1.7, (base + y) * 1.9, pz * 1.7, s + 3);
    },
  };
}
