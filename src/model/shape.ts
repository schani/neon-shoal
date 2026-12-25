import { levelBase, levelTop, WALL_INSET } from './dims';
import type { Grid } from './grid';
import type { Town } from './town';

export type CornerKind = 'convex' | 'concave' | 'straight';

/**
 * One exposed wall panel. Local frame: x runs left→right as seen from outside, y up, z = outward normal.
 * World = left + (rx, 0, rz) * x + up * y + (nx, 0, nz) * z, with y measured from y0.
 */
export interface Wall {
  cell: number;
  level: number;
  edge: number;
  room: number;
  lx: number;
  lz: number;
  rx: number;
  rz: number;
  nx: number;
  nz: number;
  width: number;
  y0: number;
  y1: number;
  /** How the building outline turns at the left / right end. */
  left: CornerKind;
  right: CornerKind;
  /** Cell on the other side, -1 beyond the rim. */
  outCell: number;
  /** Highest surface below this floor on the other side: -1 open sea, 0 platform deck, n roof of level n. */
  outBelow: number;
  /** True when that surface is directly at this floor's base, i.e. you could step out of a door. */
  walkOut: boolean;
  /** Something occupied in the outside cell at a higher level (we are under an overhang). */
  covered: boolean;
}

/** Edges, as cell * 4 + edge, where the outline arrives at and leaves corner k, past the rooms it goes round. Null where they close the ring. */
export function outlineAt(town: Town, cell: number, level: number, k: number, past?: (cell: number) => void): readonly [number, number] | null {
  const { quads, neighbors } = town.grid;
  const v = quads[cell * 4 + k]!;
  // Walk the fan of occupied cells around v, in both directions, to its two boundary edges.
  let c = cell;
  let e = (k + 3) % 4; // edge arriving at corner k
  let guard = 0;
  while (guard++ < 12) {
    const n = neighbors[c * 4 + e]!;
    if (!town.has(n, level)) break;
    const kk = cornerOf(quads, n, v);
    c = n;
    e = (kk + 3) % 4;
    if (c === cell) return null;
    past?.(c);
  }
  const from = c * 4 + e;
  c = cell;
  e = k; // edge leaving corner k
  guard = 0;
  while (guard++ < 12) {
    const n = neighbors[c * 4 + e]!;
    if (!town.has(n, level)) break;
    c = n;
    e = cornerOf(quads, n, v);
    past?.(c);
  }
  return [from, c * 4 + e];
}

/** Offset of a building corner towards its interior. Zero where the outline does not pass through the vertex. */
export function cornerInset(town: Town, cell: number, level: number, k: number, inset: number): { x: number; z: number; kind: CornerKind } {
  const at = outlineAt(town, cell, level, k);
  if (!at) return { x: 0, z: 0, kind: 'straight' };
  const [n0, n1] = at.map((e) => edgeNormal(town.grid, e >> 2, e & 3)) as [{ x: number; z: number }, { x: number; z: number }];
  const dot = n0.x * n1.x + n0.z * n1.z;
  const cross = n0.x * n1.z - n0.z * n1.x;
  const s = inset / Math.max(0.35, 1 + dot);
  return {
    x: -(n0.x + n1.x) * s,
    z: -(n0.z + n1.z) * s,
    kind: Math.abs(cross) < 0.3 && dot > 0 ? 'straight' : cross > 0 ? 'convex' : 'concave',
  };
}

function cornerOf(quads: Int32Array, cell: number, vert: number): number {
  for (let k = 0; k < 4; k++) if (quads[cell * 4 + k] === vert) return k;
  return -1;
}

export function edgeNormal(grid: Grid, cell: number, edge: number): { x: number; z: number } {
  const a = grid.quads[cell * 4 + edge]! * 2;
  const b = grid.quads[cell * 4 + ((edge + 1) % 4)]! * 2;
  const dx = grid.verts[b]! - grid.verts[a]!;
  const dz = grid.verts[b + 1]! - grid.verts[a + 1]!;
  const l = Math.hypot(dx, dz) || 1;
  return { x: dz / l, z: -dx / l };
}

/** Four xz corners of a room after wall inset. Rooms that share an edge share its corners exactly. */
export function footprint(town: Town, cell: number, level: number, inset = level === 0 ? 0 : WALL_INSET): Float32Array {
  const out = new Float32Array(8);
  const { quads, verts } = town.grid;
  for (let k = 0; k < 4; k++) {
    const v = quads[cell * 4 + k]! * 2;
    const o = cornerInset(town, cell, level, k, inset);
    out[k * 2] = verts[v]! + o.x;
    out[k * 2 + 1] = verts[v + 1]! + o.z;
  }
  return out;
}

/** Exposed walls of a room, at most four. */
export function walls(town: Town, cell: number, level: number): Wall[] {
  const room = town.get(cell, level);
  if (!room) return [];
  const f = footprint(town, cell, level);
  const inset = level === 0 ? 0 : WALL_INSET;
  const out: Wall[] = [];
  for (let k = 0; k < 4; k++) {
    const outCell = town.neighbor(cell, k);
    if (town.has(outCell, level)) continue;
    const j = (k + 1) % 4;
    // Seen from outside, corner k+1 is on the left.
    const lx = f[j * 2]!;
    const lz = f[j * 2 + 1]!;
    const dx = f[k * 2]! - lx;
    const dz = f[k * 2 + 1]! - lz;
    const width = Math.hypot(dx, dz) || 1e-3;
    const rx = dx / width;
    const rz = dz / width;
    const outBelow = town.below(outCell, level);
    out.push({
      cell,
      level,
      edge: k,
      room,
      lx,
      lz,
      rx,
      rz,
      nx: -rz,
      nz: rx,
      width,
      y0: levelBase(level),
      y1: levelTop(level),
      left: cornerInset(town, cell, level, j, inset).kind,
      right: cornerInset(town, cell, level, k, inset).kind,
      outCell,
      outBelow,
      walkOut: level > 0 && outBelow === level - 1,
      covered: outCell >= 0 && town.top(outCell) > level,
    });
  }
  return out;
}
