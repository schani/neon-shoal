import { LEVELS, levelBase, levelTop } from './dims';
import type { Town } from './town';

export interface Ray {
  ox: number;
  oy: number;
  oz: number;
  dx: number;
  dy: number;
  dz: number;
}

export interface Hit {
  cell: number;
  /** Level of the room that was hit, or -1 for open sea. */
  level: number;
  /** Edge index for a wall, 'top' for a roof or deck, 'bottom' for an underside, 'sea' for water. */
  face: 0 | 1 | 2 | 3 | 'top' | 'bottom' | 'sea';
  t: number;
  x: number;
  y: number;
  z: number;
}

/** Ray vs. town, on the un-inset cell prisms. Direction need not be normalised. */
export function pick(town: Town, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number): Hit | null {
  const { grid, rooms } = town;
  const { quads, verts, neighbors, centers } = grid;
  let best: Hit | null = null;
  const len2 = dx * dx + dz * dz;
  const consider = (t: number, cell: number, level: number, face: Hit['face']) => {
    if (t > 0 && (!best || t < best.t)) best = { cell, level, face, t, x: ox + dx * t, y: oy + dy * t, z: oz + dz * t };
  };
  const contains = (c: number, x: number, z: number) => {
    for (let k = 0; k < 4; k++) {
      const a = quads[c * 4 + k]! * 2;
      const b = quads[c * 4 + ((k + 1) & 3)]! * 2;
      if ((verts[b]! - verts[a]!) * (z - verts[a + 1]!) - (verts[b + 1]! - verts[a + 1]!) * (x - verts[a]!) < 0) return false;
    }
    return true;
  };
  for (let c = 0; c < grid.cellCount; c++) {
    const top = town.top(c);
    if (top < 0) continue;
    // Distance from the ray's ground line to the cell centre, as a cheap reject.
    const cx = centers[c * 2]! - ox;
    const cz = centers[c * 2 + 1]! - oz;
    if (len2 > 1e-9) {
      const cross = cx * dz - cz * dx;
      if ((cross * cross) / len2 > 100) continue;
    }
    for (let l = 0; l <= top; l++) {
      if (!rooms[c * LEVELS + l]) continue;
      const y0 = levelBase(l);
      const y1 = levelTop(l);
      if (dy < 0 && !town.has(c, l + 1)) {
        const t = (y1 - oy) / dy;
        if (contains(c, ox + dx * t, oz + dz * t)) consider(t, c, l, 'top');
      }
      if (dy > 0 && !town.has(c, l - 1) && l > 0) {
        const t = (y0 - oy) / dy;
        if (contains(c, ox + dx * t, oz + dz * t)) consider(t, c, l, 'bottom');
      }
      for (let k = 0 as 0 | 1 | 2 | 3; k < 4; k++) {
        if (town.has(neighbors[c * 4 + k]!, l)) continue;
        const a = quads[c * 4 + k]! * 2;
        const b = quads[c * 4 + ((k + 1) & 3)]! * 2;
        const ex = verts[b]! - verts[a]!;
        const ez = verts[b + 1]! - verts[a + 1]!;
        const denom = dx * ez - dz * ex;
        if (denom >= 0) continue; // back face: outward normal is (ez, -ex)
        const ax = verts[a]! - ox;
        const az = verts[a + 1]! - oz;
        const t = (ax * ez - az * ex) / denom;
        const u = (ax * dz - az * dx) / denom;
        const y = oy + dy * t;
        if (u >= 0 && u <= 1 && y >= y0 && y <= y1) consider(t, c, l, k);
      }
    }
  }
  if (dy < 0) {
    const t = -oy / dy;
    if (!best || t < (best as Hit).t) {
      const cell = grid.cellAt(ox + dx * t, oz + dz * t);
      if (cell >= 0) consider(t, cell, -1, 'sea');
    }
  }
  return best;
}

/** Where a new room goes when this hit is clicked, or null if nothing fits. */
export function placement(town: Town, hit: Hit): { cell: number; level: number } | null {
  if (hit.face === 'sea') return { cell: hit.cell, level: 0 };
  if (hit.face === 'top') return hit.level + 1 < LEVELS ? { cell: hit.cell, level: hit.level + 1 } : null;
  if (hit.face === 'bottom') return hit.level > 0 ? { cell: hit.cell, level: hit.level - 1 } : null;
  const cell = town.neighbor(hit.cell, hit.face);
  return cell >= 0 && !town.has(cell, hit.level) ? { cell, level: hit.level } : null;
}
