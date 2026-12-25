import type { MatId, MeshWriter } from '../../../../engine';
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

/** Diagonal member between two points of the wall plane, `half` its half width. */
export function beam(w: MeshWriter, xa: number, ya: number, xb: number, yb: number, z0: number, z1: number, back = false, half = 0.13): void {
  const l = Math.hypot(xb - xa, yb - ya);
  const nx = (-(yb - ya) / l) * half;
  const ny = ((xb - xa) / l) * half;
  const a = [xa - nx, ya - ny] as const;
  const b = [xb - nx, yb - ny] as const;
  const c = [xb + nx, yb + ny] as const;
  const d = [xa + nx, ya + ny] as const;
  w.quad([...a, z1], [...b, z1], [...c, z1], [...d, z1]);
  w.quad([...a, z0], [...b, z0], [...b, z1], [...a, z1]);
  w.quad([...d, z1], [...c, z1], [...c, z0], [...d, z0]);
  if (back) w.quad([...b, z0], [...a, z0], [...d, z0], [...c, z0]);
}
