import { hash } from '../../../../model';
import type { WallCtx } from '../../context';
import { leadOf } from '../common';
import type { Look } from './look';

/** How far growth has got at a point of the outside wall, in world coordinates: 0 at its outline and below, 1 where it is thickest. */
export type Cover = (x: number, y: number, z: number) => number;

/** Where a creeper stands or hangs: it covers `reach` metres round (x, z) at y, thinning out over `long` metres upwards or down. */
export interface Root {
  x: number;
  y: number;
  z: number;
  reach: number;
  long: number;
  up: boolean;
  seed: number;
}

const LEVEL = 3.4;

/**
 * Creepers of a whole building: some climb from the soil at its corners, some fall from its roof, and where a drain or a
 * slab has leaked for years they start half way. Continuous over storeys and round corners.
 */
export function rootsOf(c: WallCtx, k: Look): Root[] {
  const { building: b, town, level, wall } = c;
  const { quads, verts } = town.grid;
  const home = leadOf(town.grid, c.cell);
  const ground = wall.y0 - (level - b.from) * LEVEL;
  const top = wall.y0 + (b.to - level + 1) * LEVEL;
  const roofed = c.above > b.to - level;
  const out: Root[] = [];
  for (let i = 0; i < 4; i++) {
    const v = quads[home * 4 + i]!;
    const next = quads[home * 4 + ((i + 1) % 4)]!;
    const t = 0.35 * hash(b.id, i, 71) * (hash(b.id, i, 72) < 0.5 ? 0 : 1);
    const [x, z] = [verts[v * 2]! + (verts[next * 2]! - verts[v * 2]!) * t, verts[v * 2 + 1]! + (verts[next * 2 + 1]! - verts[v * 2 + 1]!) * t];
    const r = (n: number) => hash(b.id, i, n, 73);
    const seed = r(9) * 40;
    if (c.grounded && b.from === 1 && r(0) < 0.2 + 0.55 * k.grown) out.push({ x, y: ground, z, up: true, reach: 1.4 + 4.5 * r(1) * k.grown, long: 4 + 24 * r(2) ** 1.4 * (0.4 + 0.6 * k.grown), seed });
    if (!roofed && r(3) < 0.25 + 0.5 * k.grown) out.push({ x, y: top + 0.6, z, up: false, reach: 1.6 + 4 * r(4), long: 1.5 + 11 * r(5) ** 1.6 * (0.4 + 0.6 * k.grown), seed: seed + 3 });
    if (top - ground > 16 && r(6) < 0.4 * k.grown) out.push({ x, y: ground + (top - ground) * (0.3 + 0.4 * r(7)), z, up: false, reach: 1 + 2.4 * r(8), long: 3 + 6 * r(10), seed: seed + 7 });
  }
  return out;
}

export const coverOf = (roots: readonly Root[]): Cover => (x, y, z) => {
  let best = 0;
  for (const o of roots) {
    const run = (o.up ? y - o.y : o.y - y) / o.long;
    if (run < -0.12 || run > 1) continue;
    const d = Math.hypot(x - o.x, z - o.z);
    // Fingers along the way it grows, lobes across it.
    const fringe = 0.3 * Math.sin((x + z) * 1.7 + o.seed) + 0.22 * Math.sin((x - z) * 3.1 + o.seed * 2 + y * 0.4) + 0.2 * Math.sin(y * 0.9 + o.seed * 3);
    const wide = o.reach * (1 - run ** (o.up ? 1.6 : 1.1)) * (1 + 0.6 * fringe);
    if (wide > 0.05) best = Math.max(best, Math.min(1, (1 - d / wide) * (1.7 - run)));
  }
  return best;
};
