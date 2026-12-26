import { DECK_Y, FLOOR_H, LEVELS, levelBase, levelTop } from './dims';
import type { Town } from './town';

export interface Ray {
  ox: number;
  oy: number;
  oz: number;
  dx: number;
  dy: number;
  dz: number;
  /** Metres to what one sees along it, where that is known. */
  seen?: number;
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

/** Ray vs. town, on the un-inset cell prisms. Direction need not be normalised. With `until`, the last surface before there instead of the first. */
export function pick(town: Town, ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, until?: number): Hit | null {
  const { grid, rooms } = town;
  const { quads, verts, neighbors, centers } = grid;
  let best: Hit | null = null;
  const len2 = dx * dx + dz * dz;
  const consider = (t: number, cell: number, level: number, face: Hit['face']) => {
    if (t > 0 && (until === undefined ? !best || t < best.t : t < until && (!best || t > best.t))) best = { cell, level, face, t, x: ox + dx * t, y: oy + dy * t, z: oz + dz * t };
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
    // Distance from the ray's ground line to the cell centre, as a cheap reject.
    const cx = centers[c * 2]! - ox;
    const cz = centers[c * 2 + 1]! - oz;
    if (len2 > 1e-9) {
      const cross = cx * dz - cz * dx;
      if ((cross * cross) / len2 > 100) continue;
    }
    const top = town.top(c);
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
  if (dy < 0 && until === undefined) {
    const t = -oy / dy;
    if (!best || t < (best as Hit).t) {
      const cell = grid.cellAt(ox + dx * t, oz + dz * t);
      if (cell >= 0) consider(t, cell, -1, 'sea');
    }
  }
  return best;
}

/** Metres that the furniture of a roof rises above it, and that the roof itself reaches past the walls. */
const TALL = 9;
const EAVES = 1.2;
/** Metres between what is drawn and the space it belongs to that do not count. */
const FLAT = 0.5;

/** As `pick`, but by what one sees: past the empty corners of a room, and with a tank on a roof, a balcony or a sign as part of theirs. */
export function touch(town: Town, ray: Ray): Hit | null {
  const { ox, oy, oz, dx, dy, dz, seen } = ray;
  const first = (): Hit | null => pick(town, ox, oy, oz, dx, dy, dz);
  if (seen === undefined) return first();
  const { grid } = town;
  const at = { t: seen, x: ox + dx * seen, y: oy + dy * seen, z: oz + dz * seen };
  const { x, y, z } = at;
  const cell = grid.cellAt(x, z);
  if (cell < 0) return first();
  const level = y < DECK_Y ? 0 : Math.floor((y - DECK_Y) / FLOOR_H) + 1;
  if (town.has(cell, level)) return pick(town, ox, oy, oz, dx, dy, dz, seen + FLAT) ?? first();
  // Waves come and go; the cell stays.
  if (y < FLAT) {
    const hit = first();
    return hit?.face === 'sea' ? hit : { ...at, cell, level: -1, face: 'sea' };
  }
  let below = Math.min(level, LEVELS) - 1;
  while (below >= 0 && !town.has(cell, below)) below--;
  const roof: Hit | null = below >= 0 && y - levelTop(below) < TALL ? { ...at, cell, level: below, face: 'top' } : null;
  if (roof && below && below === level - 1) return roof;
  let wall: Hit | null = null;
  let eaves: Hit | null = null;
  let [near, close] = [Infinity, Infinity];
  for (let k = 0; k < 4; k++) {
    const n = grid.neighbors[cell * 4 + k]!;
    const beside = town.has(n, level);
    if (!beside && !town.has(n, level - 1)) continue;
    const a = grid.quads[cell * 4 + k]! * 2;
    const b = grid.quads[cell * 4 + ((k + 1) & 3)]! * 2;
    const [ex, ez] = [grid.verts[b]! - grid.verts[a]!, grid.verts[b + 1]! - grid.verts[a + 1]!];
    const d = ((z - grid.verts[a + 1]!) * ex - (x - grid.verts[a]!) * ez) / Math.hypot(ex, ez);
    if (beside && d < near) [near, wall] = [d, { ...at, cell: n, level, face: grid.neighborEdges[cell * 4 + k]! as 0 | 1 | 2 | 3 }];
    else if (!beside && d < close) [close, eaves] = [d, { ...at, cell: n, level: level - 1, face: 'top' }];
  }
  const pile: Hit | null = town.has(cell, level + 1) ? { ...at, cell, level: level + 1, face: 'bottom' } : null;
  return wall ?? (close < EAVES ? eaves : null) ?? roof ?? pile ?? eaves ?? first();
}

/** Where a new room goes when this hit is clicked, or null if nothing fits. */
export function placement(town: Town, hit: Hit): { cell: number; level: number } | null {
  if (hit.face === 'sea') return { cell: hit.cell, level: 0 };
  if (hit.face === 'top') return hit.level + 1 < LEVELS ? { cell: hit.cell, level: hit.level + 1 } : null;
  if (hit.face === 'bottom') return hit.level > 0 ? { cell: hit.cell, level: hit.level - 1 } : null;
  const cell = town.neighbor(hit.cell, hit.face);
  return cell >= 0 && !town.has(cell, hit.level) ? { cell, level: hit.level } : null;
}
