import type { MeshWriter } from '../../../../engine';
import type { RoomCtx } from '../../context';

/** Segments of a rounded corner. Shared by walls, ledges, roofs and soffits so their edges meet. */
const ARC = 5;

/**
 * Plan of one building edge in the edge frame (x right, z out), from the rounded corner on its left to where the
 * next wall begins on its right. Point i pushed out by d lies at (x + mx·d, z + mz·d); (nx, nz) is the shading normal.
 */
export interface Path {
  x: number[];
  z: number[];
  mx: number[];
  mz: number[];
  nx: number[];
  nz: number[];
  /** Metres along the wall, 0 at its left corner. */
  u: number[];
  /** Index where the straight run starts, and its x range. */
  first: number;
  x0: number;
  x1: number;
  /** Frame of the edge in the world. */
  lx: number;
  lz: number;
  rx: number;
  rz: number;
  width: number;
}

interface Arc {
  t: number;
  /** World xz and outward normals, from edge k-1 to edge k. */
  p: number[];
  n: number[];
}

/** Rounded own corner k (both walls belong to this room), or null when the outline carries on into a neighbour. */
export function arcAt(c: RoomCtx, k: number, t: number): Arc | null {
  const { town, cell, level, foot } = c;
  if (t <= 0 || town.has(town.neighbor(cell, k), level) || town.has(town.neighbor(cell, (k + 3) % 4), level)) return null;
  const a = (k + 1) % 4;
  const b = (k + 3) % 4;
  const px = foot[k * 2]!;
  const pz = foot[k * 2 + 1]!;
  let ax = foot[a * 2]! - px;
  let az = foot[a * 2 + 1]! - pz;
  let bx = foot[b * 2]! - px;
  let bz = foot[b * 2 + 1]! - pz;
  const la = Math.hypot(ax, az) || 1;
  const lb = Math.hypot(bx, bz) || 1;
  ax /= la;
  az /= la;
  bx /= lb;
  bz /= lb;
  const cos = Math.max(-1, Math.min(1, ax * bx + az * bz));
  const turn = Math.PI - Math.acos(cos);
  if (turn < 0.5) return null;
  t = Math.min(t, la * 0.4, lb * 0.4);
  const r = t / Math.tan(turn / 2);
  const n1x = az;
  const n1z = -ax;
  const n0x = -bz;
  const n0z = bx;
  const ox = px + ax * t - n1x * r;
  const oz = pz + az * t - n1z * r;
  const p: number[] = [];
  const n: number[] = [];
  const s = Math.sin(turn);
  for (let i = 0; i <= ARC; i++) {
    const f = i / ARC;
    const w0 = Math.sin((1 - f) * turn) / s;
    const w1 = Math.sin(f * turn) / s;
    const nx = n0x * w0 + n1x * w1;
    const nz = n0z * w0 + n1z * w1;
    p.push(ox + nx * r, oz + nz * r);
    n.push(nx, nz);
  }
  return { t, p, n };
}

/** Plan of exposed edge `k` with corners rounded by tangent length `round` (0 = sharp). */
export function edgePath(c: RoomCtx, k: number, round: number): Path {
  const { foot, out } = c;
  const j = (k + 1) % 4;
  const lx = foot[j * 2]!;
  const lz = foot[j * 2 + 1]!;
  const dx = foot[k * 2]! - lx;
  const dz = foot[k * 2 + 1]! - lz;
  const width = Math.hypot(dx, dz) || 1e-3;
  const rx = dx / width;
  const rz = dz / width;
  const path: Path = { x: [], z: [], mx: [], mz: [], nx: [], nz: [], u: [], first: 0, x0: 0, x1: width, lx, lz, rx, rz, width };
  const add = (x: number, z: number, mx: number, mz: number, nx: number, nz: number, u: number) => {
    path.x.push(x);
    path.z.push(z);
    path.mx.push(mx);
    path.mz.push(mz);
    path.nx.push(nx);
    path.nz.push(nz);
    path.u.push(u);
  };
  const local = (vx: number, vz: number): [number, number] => [vx * rx + vz * rz, vz * rx - vx * rz];
  const left = arcAt(c, j, round);
  if (left) {
    const { p, n, t } = left;
    const step = Math.hypot(p[0]! - p[2]!, p[1]! - p[3]!);
    for (let i = ARC; i >= 0; i--) {
      const [px, pz] = local(p[i * 2]! - lx, p[i * 2 + 1]! - lz);
      const [nx, nz] = local(n[i * 2]!, n[i * 2 + 1]!);
      add(px, pz, nx, nz, nx, nz, t - i * step);
    }
    path.first = ARC;
    path.x0 = t;
  } else {
    const [mx, mz] = local(out[j * 2]!, out[j * 2 + 1]!);
    add(0, 0, mx, mz, 0, 1, 0);
  }
  const right = arcAt(c, k, round);
  if (right) {
    path.x1 = width - right.t;
    add(path.x1, 0, 0, 1, 0, 1, path.x1);
  } else {
    const [mx, mz] = local(out[k * 2]!, out[k * 2 + 1]!);
    add(width, 0, mx, mz, 0, 1, width);
  }
  return path;
}

/** Put the writer in the edge's frame at height y. */
export const enter = (w: MeshWriter, p: Path, y: number): MeshWriter => w.frame(p.lx, y, p.lz, p.rx, p.rz);

/**
 * Extrude a profile along the path. The profile lists (height, depth) pairs so that the outside lies to its right:
 * under, front, top. Faces are flat across the profile and smooth along the path.
 */
export function sweep(w: MeshWriter, p: Path, profile: readonly number[]): void {
  const n = p.x.length;
  for (let f = 0; f + 3 < profile.length; f += 2) {
    const y0 = profile[f]!;
    const d0 = profile[f + 1]!;
    const y1 = profile[f + 2]!;
    const d1 = profile[f + 3]!;
    const l = Math.hypot(y1 - y0, d1 - d0) || 1;
    const a = (y1 - y0) / l;
    const b = (d0 - d1) / l;
    const v0 = Math.abs(a) > 0.5 ? y0 : 0;
    let i = 0;
    for (let k = 0; k < n; k++) {
      const x = p.x[k]!;
      const z = p.z[k]!;
      const nx = p.nx[k]! * a;
      const nz = p.nz[k]! * a;
      const u = p.u[k]!;
      const m = w.vertex(x + p.mx[k]! * d0, y0, z + p.mz[k]! * d0, nx, b, nz, u, v0);
      w.vertex(x + p.mx[k]! * d1, y1, z + p.mz[k]! * d1, nx, b, nz, u, v0 + l);
      if (k) {
        w.tri(i, m, m + 1);
        w.tri(i, m + 1, i + 1);
      }
      i = m;
    }
  }
}

/** Close the left (0) or right (1) end of a swept convex profile. */
export function capEnd(w: MeshWriter, p: Path, profile: readonly number[], end: 0 | 1): void {
  const k = end ? p.x.length - 1 : 0;
  const s = end ? 1 : -1;
  let base = -1;
  for (let f = 0; f < profile.length; f += 2) {
    const d = profile[f + 1]!;
    const i = w.vertex(p.x[k]! + p.mx[k]! * d, profile[f]!, p.z[k]! + p.mz[k]! * d, s * p.nz[k]!, 0, -s * p.nx[k]!, d, profile[f]!);
    if (base < 0) base = i;
    else if (i > base + 1) {
      if (end) w.tri(base, i, i - 1);
      else w.tri(base, i - 1, i);
    }
  }
}

/** Convex plan of the whole room with rounded own corners, world xz. */
export function roundedFoot(c: RoomCtx, round: number): number[] {
  const out: number[] = [];
  for (let k = 0; k < 4; k++) {
    const arc = arcAt(c, k, round);
    if (arc) out.push(...arc.p);
    else out.push(c.foot[k * 2]!, c.foot[k * 2 + 1]!);
  }
  return out;
}

/** The outline of `level` carries on past corner k of edge `edge` onto this cell (the room's own cell at an own corner). */
export function nextAlong(c: RoomCtx, edge: number, right: boolean): number {
  const { town, level } = c;
  const { quads } = town.grid;
  const v = quads[c.cell * 4 + (right ? edge : (edge + 1) % 4)]!;
  let cell = c.cell;
  let e = right ? (edge + 3) % 4 : (edge + 1) % 4;
  for (let guard = 0; guard < 12; guard++) {
    const n = town.neighbor(cell, e);
    if (!town.has(n, level)) break;
    cell = n;
    let k = 0;
    while (k < 3 && quads[n * 4 + k] !== v) k++;
    e = right ? (k + 3) % 4 : k;
  }
  return cell;
}

export interface Patch {
  /** World xz of corner k, set back from the outline of the whole group and shared exactly with its neighbours. */
  q: number[];
  /** Edge k carries on into another member. */
  joined: boolean[];
  /** Corner k is surrounded by members. */
  inner: boolean[];
}

/** This cell's share of a shape that merges across all neighbouring cells accepted by `member`. */
export function patch(c: RoomCtx, inset: number, member: (cell: number) => boolean): Patch {
  const { quads, neighbors, verts } = c.town.grid;
  const joined: boolean[] = [];
  for (let k = 0; k < 4; k++) {
    const n = neighbors[c.cell * 4 + k]!;
    joined.push(n >= 0 && member(n));
  }
  const normal = (cell: number, e: number): [number, number] => {
    const a = quads[cell * 4 + e]! * 2;
    const b = quads[cell * 4 + ((e + 1) % 4)]! * 2;
    const dx = verts[b]! - verts[a]!;
    const dz = verts[b + 1]! - verts[a + 1]!;
    const l = Math.hypot(dx, dz) || 1;
    return [dz / l, -dx / l];
  };
  const q: number[] = [];
  const enclosed: boolean[] = [];
  for (let k = 0; k < 4; k++) {
    const v = quads[c.cell * 4 + k]!;
    let inner = false;
    // Walk the members around the vertex to the group's two boundary edges.
    const walk = (e: number, back: boolean): [number, number] => {
      let cell = c.cell;
      for (let guard = 0; guard < 12; guard++) {
        const n = neighbors[cell * 4 + e]!;
        if (n < 0 || !(n === c.cell || member(n))) break;
        let kk = 0;
        while (kk < 3 && quads[n * 4 + kk] !== v) kk++;
        cell = n;
        e = back ? (kk + 3) % 4 : kk;
        if (cell === c.cell) {
          inner = true;
          break;
        }
      }
      return normal(cell, e);
    };
    const n0 = walk((k + 3) % 4, true);
    const x = verts[v * 2]!;
    const z = verts[v * 2 + 1]!;
    enclosed.push(inner);
    if (inner) {
      q.push(x, z);
      continue;
    }
    const n1 = walk(k, false);
    const s = inset / Math.max(0.35, 1 + n0[0] * n1[0] + n0[1] * n1[1]);
    q.push(x - (n0[0] + n1[0]) * s, z - (n0[1] + n1[1]) * s);
  }
  return { q, joined, inner: enclosed };
}

/** Horizontal band between two four-cornered plans, up-facing. */
export function band(w: MeshWriter, outer: ArrayLike<number>, inner: ArrayLike<number>, y: number, up = true): void {
  w.push().frame(0, 0, 0);
  for (let k = 0; k < 4; k++) {
    const j = (k + 1) % 4;
    const ox = outer[k * 2]!;
    const oz = outer[k * 2 + 1]!;
    const px = outer[j * 2]!;
    const pz = outer[j * 2 + 1]!;
    const qx = inner[j * 2]!;
    const qz = inner[j * 2 + 1]!;
    const rx = inner[k * 2]!;
    const rz = inner[k * 2 + 1]!;
    if ((px - ox) * (rz - oz) - (pz - oz) * (rx - ox) < 1e-3 && (qx - px) * (rz - pz) - (qz - pz) * (rx - px) < 1e-3) continue;
    const ny = up ? 1 : -1;
    const i = w.vertex(ox, y, oz, 0, ny, 0, ox, oz);
    w.vertex(px, y, pz, 0, ny, 0, px, pz);
    w.vertex(qx, y, qz, 0, ny, 0, qx, qz);
    w.vertex(rx, y, rz, 0, ny, 0, rx, rz);
    if (up) {
      w.tri(i, i + 2, i + 1);
      w.tri(i, i + 3, i + 2);
    } else {
      w.tri(i, i + 1, i + 2);
      w.tri(i, i + 2, i + 3);
    }
  }
  w.pop();
}

/** Blend two sRGB hex colours. */
export function mix(a: number, b: number, t: number): number {
  const f = (s: number) => Math.round(((a >> s) & 255) + (((b >> s) & 255) - ((a >> s) & 255)) * t) << s;
  return f(16) | f(8) | f(0);
}

/**
 * Fill between rounded corner k and its sharp corner point: the piece of the storey below (up) or above (down)
 * that shows where only one of them is rounded.
 */
export function cornerLid(w: MeshWriter, c: RoomCtx, k: number, round: number, y: number, up: boolean): void {
  const arc = arcAt(c, k, round);
  if (!arc) return;
  const x = c.foot[k * 2]!;
  const z = c.foot[k * 2 + 1]!;
  const ny = up ? 1 : -1;
  w.push().frame(0, 0, 0);
  const m = w.vertex(x, y, z, 0, ny, 0, x, z);
  for (let i = 0; i <= ARC; i++) {
    w.vertex(arc.p[i * 2]!, y, arc.p[i * 2 + 1]!, 0, ny, 0, arc.p[i * 2]!, arc.p[i * 2 + 1]!);
    if (!i) continue;
    if (up) w.tri(m, m + i, m + i + 1);
    else w.tri(m, m + i + 1, m + i);
  }
  w.pop();
}
