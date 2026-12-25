import type { MatId, MeshWriter } from '../../../../engine';
import { hash } from '../../../../model';
import type { WallCtx } from '../../context';
import { pierced as holed, type Rect } from '../../plan';
import { cast, dark } from './look';
import { type End, type Panel, rail, skin, sweep, type SweepOptions } from './outline';

type V3 = readonly [number, number, number];

/** Upright member standing out from z0 to z1 with bevelled front edges. `caps`: 't' and 'b' close its ends. */
export function rib(w: MeshWriter, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, b = 0.03, caps = ''): void {
  const z = z1 - b;
  w.quad([x0, y0, z0], [x0, y0, z], [x0, y1, z], [x0, y1, z0]);
  w.quad([x0, y0, z], [x0 + b, y0, z1], [x0 + b, y1, z1], [x0, y1, z]);
  w.quad([x0 + b, y0, z1], [x1 - b, y0, z1], [x1 - b, y1, z1], [x0 + b, y1, z1]);
  w.quad([x1 - b, y0, z1], [x1, y0, z], [x1, y1, z], [x1 - b, y1, z1]);
  w.quad([x1, y0, z], [x1, y0, z0], [x1, y1, z0], [x1, y1, z]);
  if (caps.includes('t')) w.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]);
  if (caps.includes('b')) w.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
}

/** Level member along x with bevelled front edges, open at both ends. */
export function bar(w: MeshWriter, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, b = 0.02): void {
  w.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1 - b], [x0, y0, z1 - b]);
  w.quad([x0, y0, z1 - b], [x1, y0, z1 - b], [x1, y0 + b, z1], [x0, y0 + b, z1]);
  w.rect(x0, y0 + b, x1, y1 - b, z1);
  w.quad([x0, y1 - b, z1], [x1, y1 - b, z1], [x1, y1, z1 - b], [x0, y1, z1 - b]);
  w.quad([x0, y1, z1 - b], [x1, y1, z1 - b], [x1, y1, z0], [x0, y1, z0]);
}

/** Return of an opening: a face at x looking left (−1) or right (1), from z0 to z1. */
export function cheek(w: MeshWriter, x: number, y0: number, y1: number, z0: number, z1: number, look: 1 | -1): void {
  if (look < 0) w.quad([x, y0, z0], [x, y0, z1], [x, y1, z1], [x, y1, z0]);
  else w.quad([x, y0, z1], [x, y0, z0], [x, y1, z0], [x, y1, z1]);
}

/** Level face at y between two depths, looking up or down. */
export function shelf(w: MeshWriter, x0: number, x1: number, y: number, z0: number, z1: number, up: boolean): void {
  if (up) w.quad([x0, y, z1], [x1, y, z1], [x1, y, z0], [x0, y, z0]);
  else w.quad([x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]);
}

/** Narrowest pier at a panel's end behind which a recess does not meet the one round the corner. */
export const pierWidth = (e: End, deep: number, least = 0.28): number =>
  e.kind === 'convex' ? Math.max(least, e.cut + 0.25, deep * Math.tan(e.half) + 0.14) : e.kind === 'concave' ? least + 0.2 : least;

export interface PierOptions {
  y0: number;
  y1: number;
  /** Front face. */
  z: number;
  /** Depth of the recess beside it. */
  deep: number;
  /** Close the outer side: the neighbouring wall has another front. */
  shut: boolean;
}

/** Solid end of a wall, wrapped half round the corner. */
export function pier(w: MeshWriter, p: Panel, right: boolean, width: number, o: PierOptions): void {
  const x = right ? p.w - width : width;
  const e = right ? p.right : p.left;
  // Within a recess corner the front starts where the walls meet.
  const from = e.kind === 'concave' && o.z > 0 ? Math.abs(o.z * Math.tan(e.half)) : 0;
  if (width > from + 0.02) skin(w, p, o.y0, o.y1, o.z, right ? { from: x } : { to: x });
  cheek(w, x, o.y0, o.y1, -o.deep, o.z, right ? -1 : 1);
  if (o.shut && o.z > 0.005) {
    const tip = (z: number) => {
      const pts = rail(p, z);
      return pts[right ? pts.length - 1 : 0]!;
    };
    const [a, b] = [tip(0), tip(o.z)];
    if (right) w.quad([b.x, o.y0, b.z], [a.x, o.y0, a.z], [a.x, o.y1, a.z], [b.x, o.y1, b.z]);
    else w.quad([a.x, o.y0, a.z], [b.x, o.y0, b.z], [b.x, o.y1, b.z], [a.x, o.y1, a.z]);
  }
}

export interface BeltOptions extends SweepOptions {
  under?: boolean;
  over?: boolean;
  bevel?: number;
}

/** Level member along the whole wall and round its corners, standing out from z0 to z1. */
export function belt(w: MeshWriter, p: Panel, y0: number, y1: number, z0: number, z1: number, { under = true, over = true, bevel = 0.03, ...o }: BeltOptions = {}): void {
  const front: [number, number][] = bevel ? [[y0, z1 - bevel], [y0 + bevel, z1], [y1 - bevel, z1], [y1, z1 - bevel]] : [[y0, z1], [y1, z1]];
  sweep(w, p, [...(under ? [[y0, z0] as const] : []), ...front, ...(over ? [[y1, z0] as const] : [])], o);
}

/** Level member with a stepped underside, a drip groove behind its nose and a top that sheds water. */
export function course(w: MeshWriter, p: Panel, y0: number, y1: number, z0: number, z1: number, { under = true, over = true, ...o }: BeltOptions = {}): void {
  sweep(w, p, [
    ...(under ? ([[y0 + 0.06, z0], [y0 + 0.06, z1 - 0.17], [y0 + 0.03, z1 - 0.15], [y0 + 0.03, z1 - 0.07], [y0, z1 - 0.06]] as const) : []),
    [y0, z1 - 0.02], [y0 + 0.02, z1], [y1 - 0.05, z1], [y1 - 0.025, z1 - 0.025],
    ...(over ? ([[y1, z0]] as const) : []),
  ], o);
}

/** Width and height of a wall's pieces, and how far they are out of true. */
type Pieces = readonly [wide: number, high: number, out: number];
const LIFTS: Pieces = [1.8, 1.13, 0.014];

/** Concrete cast in lifts and shutter widths, or panels hung up: each a little prouder, a little darker than the next, deep joints between. */
export function pour(w: MeshWriter, mat: MatId, color: number, [x0, y0, x1, y1]: readonly [number, number, number, number], z: number, seed: number, holes: readonly Rect[] = [], [wide, high, out] = LIFTS): void {
  if (x1 - x0 < 0.05) return;
  const [n, m] = [Math.max(1, Math.round((x1 - x0) / wide)), Math.max(1, Math.round((y1 - y0) / high))];
  const [a, b, g] = [(x1 - x0) / n, (y1 - y0) / m, 0.012];
  dark(w);
  holed(w, { x0, y0, x1, y1 }, holes, z - 0.022);
  for (let i = 0; i < n; i++)
    for (let j = 0; j < m; j++) {
      const r = hash(Math.round(seed * 1e6), i, j, 740);
      cast(w, mat, color, r);
      holed(w, { x0: x0 + a * i + (i ? g : 0), y0: y0 + b * j + (j ? g : 0), x1: x0 + a * (i + 1) - (i < n - 1 ? g : 0), y1: y0 + b * (j + 1) - g }, holes, z + (r - 0.5) * out);
    }
}

/** Box standing on a wall at z0, its front arrises cut. Open at the back. */
export function boss(w: MeshWriter, x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, b = 0.03): void {
  const z = z1 - b;
  w.quad([x0, y0, z0], [x0, y0, z], [x0, y1, z], [x0, y1, z0]).quad([x1, y0, z], [x1, y0, z0], [x1, y1, z0], [x1, y1, z]);
  w.quad([x0, y1, z], [x1, y1, z], [x1, y1, z0], [x0, y1, z0]).quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z], [x0, y0, z]);
  w.quad([x0, y0, z], [x0 + b, y0 + b, z1], [x0 + b, y1 - b, z1], [x0, y1, z]).quad([x1 - b, y0 + b, z1], [x1, y0, z], [x1, y1, z], [x1 - b, y1 - b, z1]);
  w.quad([x0 + b, y1 - b, z1], [x1 - b, y1 - b, z1], [x1, y1, z], [x0, y1, z]).quad([x0, y0, z], [x1, y0, z], [x1 - b, y0 + b, z1], [x0 + b, y0 + b, z1]);
  w.rect(x0 + b, y0 + b, x1 - b, y1 - b, z1);
}

/** Wall at depth z with one opening whose reveals reach `deep` further in. */
export function pierced(w: MeshWriter, x0: number, y0: number, x1: number, y1: number, h: readonly [x0: number, y0: number, x1: number, y1: number], z: number, deep: number): void {
  const [a, b, c, d] = h;
  if (a > x0 + 1e-3) w.rect(x0, y0, a, y1, z);
  if (c < x1 - 1e-3) w.rect(c, y0, x1, y1, z);
  if (b > y0 + 1e-3) {
    w.rect(a, y0, c, b, z);
    shelf(w, a, c, b, z - deep, z, true);
  }
  if (d < y1 - 1e-3) {
    w.rect(a, d, c, y1, z);
    shelf(w, a, c, d, z - deep, z, false);
  }
  cheek(w, a, b, d, z - deep, z, 1);
  cheek(w, c, b, d, z - deep, z, -1);
}

/** Blades of a louvre between two uprights, over a black void. */
export function louvres(w: MeshWriter, x0: number, x1: number, y0: number, y1: number, z: number, pitch = 0.24): void {
  const n = Math.max(2, Math.round((y1 - y0) / pitch));
  const s = (y1 - y0) / n;
  for (let i = 0; i < n; i++) {
    const y = y0 + s * i;
    w.quad([x0, y, z], [x1, y, z], [x1, y + s * 0.62, z - 0.1], [x0, y + s * 0.62, z - 0.1]);
  }
}

/** Face on a grid whose brightness is painted in: `glow(u, v)` at each corner. `at(u, v)` runs counter-clockwise seen from its front. */
export function washed(w: MeshWriter, mat: MatId, color: number, nu: number, nv: number, at: (u: number, v: number) => V3, normal: V3, glow: (u: number, v: number) => number, size: readonly [number, number]): void {
  const first = w.count;
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const [u, v] = [i / nu, j / nv];
      w.surface(mat, color, { glow: glow(u, v), wear: 0.2 }).vertex(...at(u, v), ...normal, u * size[0], v * size[1]);
    }
  for (let j = 0; j < nv; j++)
    for (let i = 0; i < nu; i++) {
      const a = first + j * (nu + 1) + i;
      const b = a + nu + 1;
      w.tri(a, a + 1, b + 1);
      w.tri(a, b + 1, b);
    }
}

/** How deep a room behind the wall may be when its glass or gate stands `front` behind the outline: it stops short of the recess on the far side. */
export function roomDepth(c: WallCtx, front: number): number {
  let least = 9;
  for (let i = 0; i < 4; i++) {
    if (i === c.leftCorner || i === c.rightCorner) continue;
    least = Math.min(least, (c.wall.lx - c.foot[i * 2]!) * c.wall.nx + (c.wall.lz - c.foot[i * 2 + 1]!) * c.wall.nz);
  }
  return Math.max(0.8, Math.min(3, least - front - 1.35));
}
