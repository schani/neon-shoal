import type { MeshWriter } from '../../../../engine';
import { type CornerKind, edgeNormal, LEVELS, outlineAt, type Town, WALL_INSET } from '../../../../model';
import { stir } from '../common/variety';
import { tower } from './form';

/** A vertex of the building outline at one level, after setbacks. */
interface Corner {
  x: number;
  z: number;
  /** No outline here: every cell around the vertex is occupied. */
  inner: boolean;
  kind: CornerKind;
  /** Length cut off both walls that meet here. */
  cut: number;
  /** Cells whose outline edges end and start at this vertex, and the outward normals of those edges on the bare grid. */
  prevCell: number;
  nextCell: number;
  n0: Pt;
  n1: Pt;
}

const edgeLength = (town: Town, cell: number, k: number): number => {
  const { quads, verts } = town.grid;
  const a = quads[cell * 4 + k]! * 2;
  const b = quads[cell * 4 + ((k + 1) % 4)]! * 2;
  return Math.hypot(verts[b]! - verts[a]!, verts[b + 1]! - verts[a + 1]!);
};

const FLAT: Pt = { x: 0, z: 1 };

const memo = new Map<number, Corner>();
let owner: unknown = null;

/** Corners are remembered while one room is being built. `token` is any object unique to that build. */
export function beginRoom(token: unknown): void {
  if (owner === token) return;
  owner = token;
  memo.clear();
}

function corner(town: Town, cell: number, level: number, k: number): Corner {
  const id = (cell * 4 + k) * LEVELS + level;
  let c = memo.get(id);
  if (!c) memo.set(id, (c = findCorner(town, cell, level, k)));
  return c;
}

/** Whether edge k has a wall. */
const bare = (town: Town, cell: number, level: number, k: number): boolean => !town.has(town.neighbor(cell, k), level);

/** Cells whose walls carry on round the ends of the walls of this one. */
export const besides = (town: Town, cell: number, level: number): number[] =>
  [0, 1, 2, 3].flatMap((k) => (bare(town, cell, level, k) || bare(town, cell, level, (k + 3) % 4) ? (outlineAt(town, cell, level, k) ?? []).map((e) => e >> 2) : []));

/** Digest of the outline of this storey and of those its walls close against, for the geometry cache. */
export function outlineKey(town: Town, cell: number, level: number): number {
  beginRoom({});
  let h = 7;
  const mix = (v: number) => (h = stir(h, v));
  const flat = !town.has(cell, level + 1) || !town.has(cell, level - 1);
  for (let l = Math.max(1, level - 1); l <= level + 1; l++) {
    if (!town.has(cell, l)) continue;
    for (let k = 0; k < 4; k++) {
      const wall = bare(town, cell, level, k);
      if (wall && l !== level) mix(bare(town, cell, l, k) ? 1 : 0);
      if (!wall && !bare(town, cell, level, (k + 3) % 4) && !(flat && l === level)) continue;
      const c = corner(town, cell, l, k);
      for (const v of [c.x, c.z, c.cut]) mix(Math.round(v * 1000));
    }
  }
  return h;
}

/** All rooms sharing a vertex agree on its setback (the smallest asked for), so shells stay watertight. */
function findCorner(town: Town, cell: number, level: number, k: number): Corner {
  const { quads, verts } = town.grid;
  const v = quads[cell * 4 + k]!;
  let { inset, cut } = tower(town, cell, level);
  const at = outlineAt(town, cell, level, k, (c) => {
    const t = tower(town, c, level);
    inset = Math.min(inset, t.inset);
    cut = Math.min(cut, t.cut);
  });
  if (!at) return { x: verts[v * 2]!, z: verts[v * 2 + 1]!, inner: true, kind: 'straight', cut: 0, prevCell: -1, nextCell: -1, n0: FLAT, n1: FLAT };
  const [prevCell, prevEdge, nextCell, nextEdge] = at.flatMap((e) => [e >> 2, e & 3]) as [number, number, number, number];
  const n0 = edgeNormal(town.grid, prevCell, prevEdge);
  const n1 = edgeNormal(town.grid, nextCell, nextEdge);
  const dot = n0.x * n1.x + n0.z * n1.z;
  const cross = n0.x * n1.z - n0.z * n1.x;
  const kind = Math.abs(cross) < 0.3 && dot > 0 ? 'straight' : cross > 0 ? 'convex' : 'concave';
  const s = (level === 0 ? 0 : WALL_INSET + inset) / Math.max(0.35, 1 + dot);
  return {
    x: verts[v * 2]! - (n0.x + n1.x) * s,
    z: verts[v * 2 + 1]! - (n0.z + n1.z) * s,
    inner: false,
    kind,
    cut: kind === 'convex' ? Math.min(cut, 0.24 * edgeLength(town, prevCell, prevEdge), 0.24 * edgeLength(town, nextCell, nextEdge)) : 0,
    prevCell,
    nextCell,
    n0,
    n1,
  };
}

/** Where the chamfer leaves the wall ending (prev) or starting (next) at this corner. Grid directions, so both rooms agree without looking further. */
const step = (c: Corner, next: boolean): Pt => (next ? { x: c.x - c.n1.z * c.cut, z: c.z + c.n1.x * c.cut } : { x: c.x + c.n0.z * c.cut, z: c.z - c.n0.x * c.cut });

/** How a wall panel ends at one side. */
export interface End {
  kind: CornerKind;
  /** Half of the angle the outline turns here; positive when convex. */
  half: number;
  /** Chamfer run along the wall, 0 for a sharp corner. */
  cut: number;
  /** Cell whose wall continues round the corner. */
  cell: number;
  /** Panel-local point shared with that wall, and how it moves per metre of depth. */
  tip: Pt;
  lean: Pt;
}

/** One wall panel after setbacks. Local x runs left → right seen from outside, z points out. */
export interface Panel {
  lx: number;
  lz: number;
  rx: number;
  rz: number;
  w: number;
  left: End;
  right: End;
}

export interface Pt {
  x: number;
  z: number;
}

export function panelAt(town: Town, cell: number, level: number, edge: number): Panel {
  const cr = corner(town, cell, level, edge);
  const cl = corner(town, cell, level, (edge + 1) % 4);
  const l = step(cl, false);
  const r = step(cr, true);
  const run = Math.hypot(r.x - l.x, r.z - l.z) || 1e-3;
  const rx = (r.x - l.x) / run;
  const rz = (r.z - l.z) / run;
  const lx = l.x - rx * cl.cut;
  const lz = l.z - rz * cl.cut;
  const end = (c: Corner, other: Pt, own: Pt, next: number): End => {
    const dot = c.n0.x * c.n1.x + c.n0.z * c.n1.z;
    const cross = c.n0.x * c.n1.z - c.n0.z * c.n1.x;
    const [bx, bz] = [c.n0.x + c.n1.x, c.n0.z + c.n1.z];
    const q = c.cut ? Math.hypot(bx, bz) : Math.max(0.35, 1 + dot);
    const [mx, mz] = [(own.x + other.x) / 2 - lx, (own.z + other.z) / 2 - lz];
    return {
      kind: c.kind,
      half: Math.atan2(cross, dot) / 2,
      cut: c.cut,
      cell: next,
      tip: { x: mx * rx + mz * rz, z: mz * rx - mx * rz },
      lean: { x: (bx * rx + bz * rz) / q, z: (bz * rx - bx * rz) / q },
    };
  };
  return { lx, lz, rx, rz, w: run + cl.cut + cr.cut, left: end(cl, step(cl, true), l, cl.nextCell), right: end(cr, step(cr, false), r, cr.prevCell) };
}

/** Outline of the panel pushed out by z: straight run plus this wall's half of each chamfer, left to right. */
export function rail(p: Panel, z: number): Pt[] {
  const tip = (e: End): Pt => ({ x: e.tip.x + e.lean.x * z, z: e.tip.z + e.lean.z * z });
  const bend = (e: End, right: boolean): Pt[] => {
    const d = z * Math.tan(e.half / 2) - e.cut;
    return e.cut ? [{ x: right ? p.w + d : -d, z }] : [];
  };
  return [tip(p.left), ...bend(p.left, false), ...bend(p.right, true), tip(p.right)];
}

export interface SweepOptions {
  /** Restrict to part of the straight run, dropping the corners on that side. */
  from?: number;
  to?: number;
  /** Close the profile at an end that nothing joins. */
  left?: boolean;
  right?: boolean;
  /** Fold the sheet round its inner corners, so many metres from each, instead of breaking it. */
  fold?: number;
}

type Profile = readonly (readonly [number, number])[];

/** Both ends of the fold at every inner corner of a profile. */
const folded = (profile: Profile, by: number): Profile =>
  profile.flatMap(([y, z], i) => {
    if (!i || i === profile.length - 1) return [[y, z] as const];
    return [profile[i - 1]!, profile[i + 1]!].map(([v, u]) => {
      const t = by / Math.hypot(v - y, u - z);
      return [y + (v - y) * t, z + (u - z) * t] as const;
    });
  });

type Slope = readonly [up: number, out: number];

/** Strip round a fold, turning from the sheet before it to the one after. */
function fold(w: MeshWriter, [a, b, c, d]: readonly [Pt, Pt, Pt, Pt], [y0, y1]: readonly [number, number], from: Slope, to: Slope, [u0, v0, u1, v1]: readonly [number, number, number, number]): void {
  const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  // Out of the wall along this stretch of it.
  const [ox, oz] = [(a.z - b.z) / l, (b.x - a.x) / l];
  const facing = ([up, out]: Slope) => [ox * up, -out, oz * up] as const;
  const i = w.vertex(a.x, y0, a.z, ...facing(from), u0, v0);
  w.vertex(b.x, y0, b.z, ...facing(from), u1, v0);
  w.vertex(c.x, y1, c.z, ...facing(to), u1, v1);
  w.vertex(d.x, y1, d.z, ...facing(to), u0, v1);
  w.tri(i, i + 1, i + 2);
  w.tri(i, i + 2, i + 3);
}

/** Extrude a profile of [y, z] points along the panel, mitred at both ends. List points bottom → out → top. */
export function sweep(w: MeshWriter, p: Panel, from: Profile, o: SweepOptions = {}): void {
  const profile = o.fold ? folded(from, o.fold) : from;
  const line = (z: number): Pt[] => {
    let pts = rail(p, z);
    if (o.from !== undefined) pts = [{ x: o.from, z }, ...pts.slice(p.left.cut ? 2 : 1)];
    if (o.to !== undefined) pts = [...pts.slice(0, pts.length - (p.right.cut ? 2 : 1)), { x: o.to, z }];
    return pts;
  };
  const rails = profile.map(([, z]) => line(z));
  const slope = (k: number): Slope => [profile[k]![0] - profile[k - 1]![0], profile[k]![1] - profile[k - 1]![1]];
  let v = profile[0]![0];
  for (let i = 1; i < profile.length; i++) {
    const [y0, z0] = profile[i - 1]!;
    const [y1, z1] = profile[i]!;
    const lo = rails[i - 1]!;
    const hi = rails[i]!;
    const v1 = v + Math.hypot(y1 - y0, z1 - z0);
    for (let j = 0; j < lo.length - 1; j++) {
      const [a, b, c, d] = [lo[j]!, lo[j + 1]!, hi[j + 1]!, hi[j]!];
      const uv = [a.x, v, a.x + Math.hypot(b.x - a.x, b.z - a.z), v1] as const;
      if (o.fold && i % 2 === 0) {
        fold(w, [a, b, c, d], [y0, y1], slope(i - 1), slope(i + 1), uv);
        continue;
      }
      w.quad([a.x, y0, a.z], [b.x, y0, b.z], [c.x, y1, c.z], [d.x, y1, d.z], uv);
    }
    v = v1;
  }
  for (const right of [false, true]) {
    if (!(right ? o.right : o.left)) continue;
    const i0 = profile.map(([y], i) => {
      const r = rails[i]!;
      const q = r[right ? r.length - 1 : 0]!;
      return w.vertex(q.x, y, q.z, right ? 1 : -1, 0, 0, q.z, y);
    });
    for (let i = 1; i < i0.length - 1; i++) {
      if (right) w.tri(i0[0]!, i0[i + 1]!, i0[i]!);
      else w.tri(i0[0]!, i0[i]!, i0[i + 1]!);
    }
  }
}

/** Bare wall skin between two heights, chamfers included. */
export const skin = (w: MeshWriter, p: Panel, y0: number, y1: number, z = 0, o: SweepOptions = {}): void => sweep(w, p, [[y0, z], [y1, z]], o);

/** World-space rail of the panel, for matching two levels. */
const worldRail = (p: Panel): Pt[] => {
  const pts = rail(p, 0);
  if (!p.left.cut) pts.unshift(pts[0]!);
  if (!p.right.cut) pts.push(pts[pts.length - 1]!);
  return pts.map((q) => ({ x: p.lx + p.rx * q.x - p.rz * q.z, z: p.lz + p.rz * q.x + p.rx * q.z }));
};

/** Close the horizontal gap between this wall's foot and the floor below, whichever sticks out. World axes frame is restored after. */
export function seam(w: MeshWriter, town: Town, cell: number, level: number, edge: number, y: number, p: Panel, up: () => void, down: () => void): void {
  if (!town.has(cell, level - 1)) return;
  const upper = worldRail(p);
  let lower: Pt[];
  if (town.has(town.neighbor(cell, edge), level - 1)) {
    const l = corner(town, cell, level - 1, (edge + 1) % 4);
    const r = corner(town, cell, level - 1, edge);
    lower = [l, l, r, r];
    // Under the pavement of the street outside.
    if (level === 1) y -= 0.09;
  } else lower = worldRail(panelAt(town, cell, level - 1, edge));
  strip(w, lower, upper, y, up, down);
}

/** Underside between this wall's head and a neighbour that hangs over it. */
export function lintel(w: MeshWriter, town: Town, cell: number, level: number, edge: number, y: number, p: Panel, down: () => void): void {
  if (!town.has(cell, level + 1) || !town.has(town.neighbor(cell, edge), level + 1)) return;
  const l = corner(town, cell, level + 1, (edge + 1) % 4);
  const r = corner(town, cell, level + 1, edge);
  strip(w, worldRail(p), [l, l, r, r], y, down, down);
}

function strip(w: MeshWriter, lower: readonly Pt[], upper: readonly Pt[], y: number, up: () => void, down: () => void): void {
  w.push().frame(0, 0, 0);
  for (let i = 0; i < 3; i++) {
    const [a, b, c, d] = [lower[i]!, lower[i + 1]!, upper[i + 1]!, upper[i]!];
    const area = (c.x - a.x) * (d.z - b.z) - (c.z - a.z) * (d.x - b.x);
    if (Math.abs(area) < 4e-3) continue;
    (area < 0 ? up : down)();
    flat(w, [a, b, c, d].map((q) => [q.x, y, q.z] as const), area < 0 ? 1 : -1);
  }
  w.pop();
}

const flat = (w: MeshWriter, q: readonly (readonly [number, number, number])[], ny: number): void => {
  const i = q.map((p) => w.vertex(p[0], p[1], p[2], 0, ny, 0, p[0], p[2]));
  w.tri(i[0]!, i[1]!, i[2]!);
  w.tri(i[0]!, i[2]!, i[3]!);
};

/** Floor plan of a room as a convex polygon, world xz, chamfers cut off. `grow` pushes edge k outwards. */
export function plan(town: Town, cell: number, level: number, grow: readonly number[] = [0, 0, 0, 0]): number[] {
  const cs = [0, 1, 2, 3].map((k) => corner(town, cell, level, k));
  let poly: Pt[] = cs.map((c) => ({ x: c.x, z: c.z }));
  if (grow.some((g) => g)) {
    const n = [0, 1, 2, 3].map((k) => {
      const a = cs[k]!;
      const b = cs[(k + 1) % 4]!;
      const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
      return { x: (b.z - a.z) / l, z: -(b.x - a.x) / l };
    });
    poly = cs.map((c, k) => {
      const a = n[(k + 3) % 4]!;
      const b = n[k]!;
      const ga = grow[(k + 3) % 4]!;
      const gb = grow[k]!;
      const det = a.x * b.z - a.z * b.x;
      if (Math.abs(det) < 0.2) return { x: c.x + b.x * gb, z: c.z + b.z * gb };
      return { x: c.x + (ga * b.z - gb * a.z) / det, z: c.z + (gb * a.x - ga * b.x) / det };
    });
  }
  for (const c of cs) {
    if (!c.cut) continue;
    const a = step(c, false);
    const b = step(c, true);
    poly = clip(poly, a, { x: b.z - a.z, z: a.x - b.x }, c);
  }
  return poly.flatMap((q) => [q.x, q.z]);
}

/** Keep the side of the line through `a` (normal n) that does not contain `out`. */
function clip(poly: readonly Pt[], a: Pt, n: Pt, out: Pt): Pt[] {
  const s = Math.sign((out.x - a.x) * n.x + (out.z - a.z) * n.z) || 1;
  const d = poly.map((q) => ((q.x - a.x) * n.x + (q.z - a.z) * n.z) * s);
  const res: Pt[] = [];
  poly.forEach((q, i) => {
    const j = (i + 1) % poly.length;
    const r = poly[j]!;
    if (d[i]! <= 0) res.push(q);
    if (d[i]! < 0 !== d[j]! < 0 && d[i] !== 0 && d[j] !== 0) {
      const t = d[i]! / (d[i]! - d[j]!);
      res.push({ x: q.x + (r.x - q.x) * t, z: q.z + (r.z - q.z) * t });
    }
  });
  return res;
}

/** Part of a surface of revolution about the frame's y axis. Angles run left to right seen from outside. */
export function arc(w: MeshWriter, a0: number, a1: number, profile: readonly (readonly [number, number])[], seg: number): void {
  let v = 0;
  for (let i = 1; i < profile.length; i++) {
    const [y0, r0] = profile[i - 1]!;
    const [y1, r1] = profile[i]!;
    const l = Math.hypot(y1 - y0, r1 - r0) || 1;
    const nr = (y1 - y0) / l;
    const ny = (r0 - r1) / l;
    const first = w.count;
    for (let j = 0; j <= seg; j++) {
      const a = a0 + ((a1 - a0) * j) / seg;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const u = (a0 - a) * Math.max(r0, r1);
      w.vertex(c * r0, y0, s * r0, c * nr, ny, s * nr, u, v);
      w.vertex(c * r1, y1, s * r1, c * nr, ny, s * nr, u, v + l);
    }
    for (let j = 0; j < seg; j++) {
      const k = first + j * 2;
      w.tri(k, k + 2, k + 3);
      w.tri(k, k + 3, k + 1);
    }
    v += l;
  }
}
