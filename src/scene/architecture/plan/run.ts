import { edgeNormal, type Grid } from '../../../model';
import { leadOf } from '../parts/common/variety';

/** One cell's share of a run, u0..u1 between the grid's corners. */
export interface Stretch {
  cell: number;
  edge: number;
  u0: number;
  u1: number;
}

/**
 * The walls of a lot that continue each other, unrolled: u runs left to right as seen from the street, in metres. Known before
 * anything is built, so that a façade is the same whoever comes first.
 */
export interface Run {
  id: number;
  walls: readonly Stretch[];
  width: number;
}

const known = new WeakMap<Grid, (Run | undefined)[]>();
/** As much as an outline may turn and still count as one wall; the model draws the line at the same angle. */
const TURN = 0.3;

const cornerOf = (grid: Grid, cell: number, vert: number): number => [0, 1, 2, 3].find((k) => grid.quads[cell * 4 + k] === vert)!;

/** The wall that goes on beyond the left or right end of a wall, in the same lot. */
function next(grid: Grid, cell: number, edge: number, side: 'left' | 'right'): [number, number] | null {
  const k = side === 'left' ? (edge + 1) % 4 : edge;
  const n = grid.neighbors[cell * 4 + (side === 'left' ? k : (k + 3) % 4)]!;
  if (n < 0 || leadOf(grid, n) !== leadOf(grid, cell)) return null;
  const at = cornerOf(grid, n, grid.quads[cell * 4 + k]!);
  const e = side === 'left' ? at : (at + 3) % 4;
  const [a, b] = [edgeNormal(grid, cell, edge), edgeNormal(grid, n, e)];
  return a.x * b.x + a.z * b.z > 0 && Math.abs(a.x * b.z - a.z * b.x) < TURN ? [n, e] : null;
}

export function runOf(grid: Grid, cell: number, edge: number): Run {
  let runs = known.get(grid);
  if (!runs) known.set(grid, (runs = Array.from({ length: grid.cellCount * 4 })));
  const done = runs[cell * 4 + edge];
  if (done) return done;
  let first: [number, number] = [cell, edge];
  for (let i = 0; i < 4; i++) first = next(grid, ...first, 'left') ?? first;
  const walls: Stretch[] = [];
  let u = 0;
  for (let at: [number, number] | null = first; at && walls.length < 5; at = next(grid, ...at, 'right')) {
    const [c, e] = at;
    const [a, b] = [grid.quads[c * 4 + e]! * 2, grid.quads[c * 4 + ((e + 1) % 4)]! * 2];
    const l = Math.hypot(grid.verts[b]! - grid.verts[a]!, grid.verts[b + 1]! - grid.verts[a + 1]!);
    walls.push({ cell: c, edge: e, u0: u, u1: (u += l) });
  }
  const run: Run = { id: first[0] * 4 + first[1], walls, width: u };
  for (const s of walls) runs[s.cell * 4 + s.edge] = run;
  return run;
}
