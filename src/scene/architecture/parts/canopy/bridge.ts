import { Mat, type MeshWriter } from '../../../../engine';
import { hash, type Town } from '../../../../model';
import type { WallCtx } from '../../context';
import { barsUp } from '../common';
import { rust } from './look';
import { cascade, hedgeRow } from './plants';

const grower = (town: Town, cell: number, level: number): boolean => {
  const r = town.get(cell, level);
  return r > 0 && Math.floor((r - 1) / 8) === 4;
};

/**
 * The cell a gangway leads to from this wall, or -1. Gangways span one empty cell between two growers' rooms;
 * both ends come to the same answer.
 */
export function bridgeTo(town: Town, cell: number, edge: number, level: number): number {
  if (level < 2) return -1;
  const gap = town.neighbor(cell, edge);
  if (gap < 0 || town.has(gap, level) || town.has(gap, level - 1)) return -1;
  // Every gap has one direction and every other storey, so gangways never cross.
  if ((level + Math.floor(hash(gap, 81) * 2)) % 2) return -1;
  const back = [0, 1, 2, 3].find((k) => town.neighbor(gap, k) === cell)!;
  if (back % 2 !== Math.floor(hash(gap, 82) * 2)) return -1;
  const far = town.neighbor(gap, (back + 2) % 4);
  return far >= 0 && grower(town, far, level) ? far : -1;
}

/** Steel gangway of channel beams and grating, planted along one rail. Drawn from the end with the lower cell. */
export function gangway(w: MeshWriter, c: WallCtx, far: number): void {
  if (far < c.cell) return;
  const { grid } = c.town;
  const gap = c.town.neighbor(c.cell, c.wall.edge);
  const mid = (of: number): [number, number] => {
    const k = [0, 1, 2, 3].find((i) => c.town.neighbor(gap, i) === of)!;
    const a = grid.quads[gap * 4 + k]! * 2;
    const b = grid.quads[gap * 4 + ((k + 1) % 4)]! * 2;
    return [(grid.verts[a]! + grid.verts[b]!) / 2, (grid.verts[a + 1]! + grid.verts[b + 1]!) / 2];
  };
  const [ax, az] = mid(c.cell);
  const [bx, bz] = mid(far);
  const l = Math.hypot(bx - ax, bz - az);
  // Local x runs along the gangway; both ends reach back to the walls.
  w.push().frame(ax, c.wall.y0, az, (bx - ax) / l, (bz - az) / l);
  const [x0, x1] = [-0.36, l + 0.36];
  rust(w.stream('core'));
  for (const z of [-0.6, 0.52]) w.box(x0, -0.24, z, x1, 0.02, z + 0.08, 'lr');
  w.surface(Mat.grate, 0x5d5148, { wear: 0.9 }).box(x0, -0.03, -0.52, x1, 0, 0.52, 'lrkf');
  rust(w.stream('detail'));
  const n = Math.round((x1 - x0) / 1.3);
  for (let i = 0; i <= n; i++) {
    const x = x0 + 0.05 + ((x1 - x0 - 0.1) * i) / n;
    for (const z of [-0.57, 0.57]) w.box(x - 0.02, 0, z - 0.02, x + 0.02, 1.05, z + 0.02, 'tb');
    w.box(x - 0.03, -0.2, -0.52, x + 0.03, -0.1, 0.52, 'kf');
  }
  for (const z of [-0.57, 0.57]) w.tube([[x0, 1.06, z], [x1, 1.06, z]], 0.022, 6).tube([[x0, 0.55, z], [x1, 0.55, z]], 0.016, 5);
  barsUp(w, x0 + l * 0.3, x0 + l * 0.7, 0.03, 0.55, -0.57, 0.14, 0.012);
  // Troughs outside both rails, planted by whoever lives at that end, and what has grown down from them.
  for (const side of [0, 1]) {
    const q = hash(c.cell, far, 85 + side);
    const [a, b] = side ? [l * 0.3 * q, l * 0.96] : [l * 0.04, l * (0.7 + 0.28 * q)];
    w.push().translate(side ? l : 0, 0, 0).rotate('y', side * Math.PI);
    w.surface(Mat.planks, 0x7a6f60, { wear: 0.95 }).box(a, 0.1, 0.6, b, 0.42, 0.9, 't');
    w.surface(Mat.soil, 0x43372b).quad([a, 0.38, 0.9], [b, 0.38, 0.9], [b, 0.38, 0.6], [a, 0.38, 0.6]);
    hedgeRow(w, a + 0.05, b - 0.05, 0.36, 0.74, q, 1.25);
    cascade(w, a, b, 0.4, 0.9, 1.2 + 2 * q, q);
    w.pop();
  }
  w.pop();
}
