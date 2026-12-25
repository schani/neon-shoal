import { Mat, type MeshWriter } from '../../../../engine';
import { hash, type Town } from '../../../../model';
import type { WallCtx } from '../../context';
import { cable } from '../common';
import { festoon } from './timber';
import { vineCurtain } from './plants';

const grower = (town: Town, cell: number, level: number): boolean => {
  const r = town.get(cell, level);
  return r > 0 && Math.floor((r - 1) / 8) === 4;
};

/**
 * The cell a rope bridge leads to from this wall, or -1. Bridges span one empty cell between two growers' rooms;
 * both ends come to the same answer.
 */
export function bridgeTo(town: Town, cell: number, edge: number, level: number): number {
  if (level < 2) return -1;
  const gap = town.neighbor(cell, edge);
  if (gap < 0 || town.has(gap, level) || town.has(gap, level - 1)) return -1;
  // Every gap has one direction and every other storey, so bridges never cross.
  if ((level + Math.floor(hash(gap, 81) * 2)) % 2) return -1;
  const back = [0, 1, 2, 3].find((k) => town.neighbor(gap, k) === cell)!;
  if (back % 2 !== Math.floor(hash(gap, 82) * 2)) return -1;
  const far = town.neighbor(gap, (back + 2) % 4);
  return far >= 0 && grower(town, far, level) ? far : -1;
}

/** Slack plank bridge with rope rails, hanging green and a string of lamps. Drawn from the end with the lower cell. */
export function ropeBridge(w: MeshWriter, c: WallCtx, far: number): void {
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
  const [dx, dz] = [(bx - ax) / l, (bz - az) / l];
  // Local z runs along the bridge; both ends reach back to the walls.
  w.push().frame(ax, c.wall.y0, az, dz, -dx);
  const [z0, z1] = [-0.36, l + 0.36];
  const sag = Math.min(0.7, l * 0.09);
  const dip = (z: number) => {
    const t = (z - z0) / (z1 - z0);
    return -sag * 4 * t * (1 - t);
  };
  const n = Math.round((z1 - z0) / 0.5);
  w.stream('detail').surface(Mat.wood, 0x9c7d58, { wear: 0.7 });
  for (let i = 0; i < n; i++) {
    const z = z0 + ((z1 - z0) * (i + 0.5)) / n;
    const y = dip(z);
    const o = (hash(c.cell, i, 83) - 0.5) * 0.12;
    w.box(-0.62 + o, y - 0.05, z - 0.21, 0.62 + o, y + 0.03, z + 0.21, 'lr');
  }
  w.surface(Mat.fabric, 0xc8b488, { wear: 0.5 });
  for (const s of [-0.62, 0.62]) {
    cable(w, [s, -0.05, z0], [s, -0.05, z1], sag, 0.04, 6);
    cable(w, [s * 1.1, 0.95, z0], [s * 1.1, 0.95, z1], sag, 0.045, 6);
    // Woven sides: one rope running up and down between foot and rail.
    const m = Math.round((z1 - z0) / 0.7);
    w.tube(
      Array.from({ length: m + 1 }, (_, i) => {
        const z = z0 + ((z1 - z0) * i) / m;
        return i % 2 ? [s * 1.1, dip(z) + 0.95, z] : [s, dip(z) - 0.02, z];
      }),
      0.022,
      3,
    );
  }
  const s = hash(c.cell, far, 84);
  festoon(w, [-0.7, 2.3, z0], [0.7, 2.3, z1], sag * 0.8, 0xffc070, 6);
  w.push().translate(0.66, 0, 0).rotate('y', -Math.PI / 2);
  vineCurtain(w, l * 0.3, -0.05 - sag, 0, l * 0.4, 0.9 + s, s);
  w.pop().pop();
}
