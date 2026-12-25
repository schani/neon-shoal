import { Mat, type MeshWriter } from '../../../../engine';
import { roomStyle } from '../../../../model';
import type { RoofCtx } from '../../context';
import { antenna, clothesline, edgeOut, openEdge, railing, ventPipe } from '../common';

/** Height of the ridge above the wall top, one cell half-width in. */
export const RIDGE = 1.45;
const EAVE = 0.75;
const THICK = 0.15;
const STYLE = 1;

/** Roof height over the wall top at distance d from the eave line, in half cells: flared at the foot, straight above. */
const rise = (d: number): number => (d <= 1 ? 0.05 + (RIDGE - 0.05) * (0.42 * d + 0.58 * d * d) : RIDGE + (d - 1) * 1.2);
const steepness = (d: number): number => (d <= 1 ? (RIDGE - 0.05) * (0.42 + 1.16 * d) : 1.5);
/** Slopes are cut here so that the flare shows. */
const CUTS = [0, 0.45, 1, 3];

interface P {
  x: number;
  z: number;
  /** Distance from the eave in half cells. */
  d: number;
  /** Weight of an upturned corner. */
  up: number;
}

const lerp = (a: P, b: P, t: number): P => ({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, d: a.d + (b.d - a.d) * t, up: a.up + (b.up - a.up) * t });
const height = (p: P): number => rise(p.d) + 0.3 * p.up * p.up;

/**
 * Hipped tile roof that merges with its neighbours. Every grid vertex, edge midpoint and cell centre gets a distance
 * from the eaves that all rooms around it agree on: ridges follow joined cells, free ends become hips,
 * inner corners become valleys, and blocks two deep rise to a common peak.
 */
export function tiledRoof(w: MeshWriter, c: RoofCtx, tile: number, ridge: number): void {
  const { town, cell, level, y } = c;
  const { grid } = town;
  const taller = (n: number) => town.has(n, level + 1);
  const kin = (n: number) => town.has(n, level) && !taller(n) && roomStyle(town.get(n, level)) === STYLE && !c.isReserved(n, level);

  const V = [0, 1, 2, 3].map((k): P => {
    const ring = grid.vertCells[grid.quads[cell * 4 + k]!]!;
    const inside = ring.length > 2 && c.out[k * 2] === 0 && c.out[k * 2 + 1] === 0 && ring.every((n) => kin(n) || taller(n));
    const d = !inside ? 0 : ring.some(taller) ? 1 : 2;
    const up = d === 0 && c.corners[k] === 'convex' ? 1 : 0;
    return { x: c.foot[k * 2]! + c.out[k * 2]! * EAVE, z: c.foot[k * 2 + 1]! + c.out[k * 2 + 1]! * EAVE, d, up };
  });
  const M = [0, 1, 2, 3].map((k): P => {
    const a = V[k]!;
    const b = V[(k + 1) % 4]!;
    const n = town.neighbor(cell, k);
    const joined = c.edges[k] !== 'open' && (kin(n) || taller(n));
    const m = lerp(a, b, 0.5);
    if (joined) {
      // Shared midpoint: independent of how far each side's eaves reach.
      m.x = (c.foot[k * 2]! + c.foot[((k + 1) % 4) * 2]!) / 2;
      m.z = (c.foot[k * 2 + 1]! + c.foot[((k + 1) % 4) * 2 + 1]!) / 2;
    }
    return { ...m, up: 0, d: !joined ? 0 : a.d === 2 && b.d === 2 && !taller(n) ? 2 : 1 };
  });
  const flat = M.some((m) => m.d === 0);
  const C: P = { x: c.cx, z: c.cz, up: 0, d: flat ? 1 : V.some((v) => v.d === 0) ? 1.35 : Math.min(...V.map((v) => v.d)) };

  w.push().frame(0, y, 0);
  w.stream('core').surface(Mat.roofTile, tile, { wear: 0.5 });
  for (let k = 0; k < 4; k++) {
    const a = V[k]!;
    const b = V[(k + 1) % 4]!;
    const m = M[k]!;
    if (m.d === 0) {
      const e = lerp(a, m, 0.5);
      const f = lerp(m, b, 0.5);
      if (a.up) face(w, a, e, C);
      if (a.up) face(w, e, m, C);
      else face(w, a, m, C);
      if (b.up) {
        face(w, m, f, C);
        face(w, f, b, C);
      } else face(w, m, b, C);
      fascia(w, a.up ? [a, e, m] : [a, m]);
      fascia(w, b.up ? [m, f, b] : [m, b]);
    } else {
      face(w, a, m, C);
      face(w, m, b, C);
      if (taller(town.neighbor(cell, k))) flashing(w, c, k, a, m, b);
    }
  }

  w.surface(Mat.roofTile, ridge, { wear: 0.35 });
  for (let k = 0; k < 4; k++) {
    const m = M[k]!;
    const v = V[k]!;
    if (m.d > 0 && v.d < m.d && V[(k + 1) % 4]!.d < m.d && C.d <= m.d) crest(w, C, m, 0.15);
    const hip = v.d === 0 ? m.d === 0 && M[(k + 3) % 4]!.d === 0 && c.corners[k] === 'convex' : v.d > C.d;
    if (hip) crest(w, C, v, 0.12);
  }
  if (M.every((m) => m.d === 0)) {
    const top = rise(C.d);
    w.cylinder(C.x, top, C.z, top + 0.3, 0.24, 0.12, 6, 'top').cylinder(C.x, top + 0.3, C.z, top + 0.85, 0.09, 0.03, 5, 'top');
  }
  w.pop();

  for (let k = 0; k < 4; k++) if (c.edges[k] === 'open') soffit(w, c, k, V[k]!, V[(k + 1) % 4]!, y, ridge);
  onTop(w, c, M, C, tile);
}

/** A smoke hole, a drying deck above the ridge, a dormer or an aerial. */
function onTop(w: MeshWriter, c: RoofCtx, M: readonly P[], C: P, tile: number): void {
  const r = c.crnd(810);
  const k = openEdge(c, Math.floor(c.crnd(811) * 4));
  if (k < 0 || c.headroom < 5) return;
  const m = M[k]!;
  // Frame on the slope below the ridge, z down the slope.
  const p = lerp(C, m, 0.42);
  const l = Math.hypot(m.x - C.x, m.z - C.z) || 1;
  const [dx, dz] = [(m.x - C.x) / l, (m.z - C.z) / l];
  const slopeFrame = () => w.frame(p.x, c.y + height(p), p.z, dz, -dx);
  if (r < 0.2 && C.d <= 1.4) {
    w.frame(C.x, c.y, C.z, dz, -dx);
    dryingDeck(w, c);
  } else if (r < 0.5) {
    slopeFrame();
    w.stream('core').surface(Mat.stucco, 0xb9ab92, { wear: 0.6 }).box(-0.62, -0.6, -0.7, 0.62, 0.62, 0.35, 'kbt');
    w.surface(Mat.window, 0x55595c, { seed: c.crnd(812) }).rect(-0.42, 0.02, 0.42, 0.5, 0.36, [0, 0, 1, 1]);
    w.surface(Mat.wood, 0x3e3028);
    for (const x of [-0.14, 0.14]) w.rect(x - 0.03, 0.02, x + 0.03, 0.5, 0.375);
    w.surface(Mat.roofTile, tile);
    for (const s of [-1, 1]) {
      const q = [[s * 0.85, 0.52, 0.6], [0, 0.98, 0.6], [0, 0.98, -1.1], [s * 0.85, 0.52, -1.1]] as const;
      const u = [[s * 0.85, 0.44, 0.6], [0, 0.9, 0.6], [0, 0.9, -0.7], [s * 0.85, 0.44, -0.7]] as const;
      if (s > 0) w.quad(q[0], q[3], q[2], q[1]).quad(u[0], u[1], u[2], u[3]).quad(u[0], q[0], q[1], u[1]);
      else w.quad(q[0], q[1], q[2], q[3]).quad(u[0], u[3], u[2], u[1]).quad(u[0], u[1], q[1], q[0]);
    }
    w.surface(Mat.stucco, 0xb9ab92);
    const i = w.vertex(-0.62, 0.6, 0.35, 0, 0, 1, 0, 0);
    w.vertex(0.62, 0.6, 0.35, 0, 0, 1, 1, 0);
    w.vertex(0, 0.93, 0.35, 0, 0, 1, 0.5, 0.4);
    w.tri(i, i + 1, i + 2);
    if (c.crnd(812) > 0.5) w.emit(0, 0.3, 0.8, 0xffb070, 0.8);
  } else if (r < 0.74) {
    slopeFrame();
    w.push().translate(0.5, -0.5, 0);
    ventPipe(w, 0, 0, 1.7, 0.16, c.crnd(813) < 0.7, 0x6d625a);
    w.pop();
  } else if (r < 0.88) {
    slopeFrame();
    w.push().translate(0, -0.4, -0.5);
    antenna(w, 0, 0, 2.6 + c.crnd(814), c.crnd(815));
    w.pop();
  }
}

/** Timber platform over the ridge with rails and washing. */
function dryingDeck(w: MeshWriter, c: RoofCtx): void {
  const s = 1.25;
  const y = RIDGE + 0.45;
  w.stream('core').surface(Mat.wood, 0x7a6248, { wear: 0.6 }).box(-s, y - 0.12, -s, s, y, s, '');
  for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) w.box(x * (s - 0.12) - 0.06, 0.4, z * (s - 0.12) - 0.06, x * (s - 0.12) + 0.06, y - 0.1, z * (s - 0.12) + 0.06, 'tb');
  w.push().translate(0, y, 0);
  for (let i = 0; i < 4; i++) {
    railing(w, -s + 0.05, s - 0.05, 0, s - 0.06, 0x6a5440, 0.8, 2, Mat.wood);
    w.rotate('y', Math.PI / 2);
  }
  clothesline(w, -s + 0.1, s - 0.1, 0, 1.9, (i) => c.crnd(820 + i), [0xe6dfd2, 0x7fa2b8, 0xc9705e, 0xd8b45a]);
  w.pop();
}

/** One planar-in-d facet, cut along level lines and shaded by the smooth profile. */
function face(w: MeshWriter, a: P, b: P, c: P): void {
  const ux = b.x - a.x;
  const uz = b.z - a.z;
  const vx = c.x - a.x;
  const vz = c.z - a.z;
  const det = ux * vz - uz * vx;
  if (Math.abs(det) < 1e-4) return;
  const gx = ((b.d - a.d) * vz - (c.d - a.d) * uz) / det;
  const gz = ((c.d - a.d) * ux - (b.d - a.d) * vx) / det;
  const g = Math.hypot(gx, gz);
  const tx = g > 1e-4 ? -gz / g : 1;
  const tz = g > 1e-4 ? gx / g : 0;
  for (let i = 0; i < CUTS.length - 1; i++) {
    const poly = clip(clip([a, b, c], CUTS[i]!, 1), CUTS[i + 1]!, -1);
    if (poly.length < 3) continue;
    const first = w.count;
    for (const p of poly) {
      const s = steepness(p.d);
      const nx = -gx * s;
      const nz = -gz * s;
      const l = Math.hypot(nx, 1, nz);
      w.vertex(p.x, height(p), p.z, nx / l, 1 / l, nz / l, p.x * tx + p.z * tz, p.d * 3.4);
    }
    for (let j = 1; j < poly.length - 1; j++) w.tri(first, first + j + 1, first + j);
  }
}

/** Keep the part of a polygon where (d - at) * side >= 0. */
function clip(poly: readonly P[], at: number, side: 1 | -1): P[] {
  const out: P[] = [];
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length]!;
    const a = (p.d - at) * side;
    const b = (q.d - at) * side;
    if (a >= 0) out.push(p);
    if (a * b < 0) out.push(lerp(p, q, a / (a - b)));
  });
  // Facets lying entirely on the cut belong to the band below it.
  return side > 0 && out.every((p) => Math.abs(p.d - at) < 1e-6) && at > 0 ? [] : out;
}

/** Eave edge from left to right as seen from above the roof, i.e. right to left from outside. */
function fascia(w: MeshWriter, line: readonly P[]): void {
  for (let i = 0; i < line.length - 1; i++) {
    const p = line[i]!;
    const q = line[i + 1]!;
    const [a, b] = [height(p), height(q)];
    w.quad([q.x, b - THICK, q.z], [p.x, a - THICK, p.z], [p.x, a, p.z], [q.x, b, q.z]);
  }
}

/** The strip between the cell boundary and the wall of a taller neighbour, with closed eave ends. */
function flashing(w: MeshWriter, c: RoofCtx, k: number, a: P, m: P, b: P): void {
  const j = (k + 1) % 4;
  const dx = c.foot[j * 2]! - c.foot[k * 2]!;
  const dz = c.foot[j * 2 + 1]! - c.foot[k * 2 + 1]!;
  const s = 0.37 / (Math.hypot(dx, dz) || 1);
  const ox = dz * s;
  const oz = -dx * s;
  const q = (p: P, o: number): [number, number, number] => [p.x + ox * o, height(p), p.z + oz * o];
  for (const [p, r] of [[a, m], [m, b]] as const) {
    const mid = lerp(p, r, 0.45 / Math.max(0.45, Math.abs(r.d - p.d)));
    for (const [s0, s1] of p.d < r.d ? ([[p, mid], [mid, r]] as const) : ([[p, r]] as const)) w.quad(q(s1, 0), q(s0, 0), q(s0, 1), q(s1, 1));
  }
  for (const [p, corner, flip] of [[a, k, false], [b, j, true]] as const) {
    if (p.d > 0) continue;
    const wx = c.foot[corner * 2]! + ox;
    const wz = c.foot[corner * 2 + 1]! + oz;
    const h = height(p);
    const tip: [number, number, number] = [p.x + ox, h - THICK, p.z + oz];
    const tipTop: [number, number, number] = [p.x + ox, h, p.z + oz];
    const back: [number, number, number] = [wx, h - THICK, wz];
    const backTop: [number, number, number] = [wx, rise(0.2), wz];
    if (flip) w.quad(back, tip, tipTop, backTop);
    else w.quad(tip, back, backTop, tipTop);
    // Front edge of the strip.
    const lo = (o: number): [number, number, number] => [p.x + ox * o, h - THICK, p.z + oz * o];
    if (flip) w.quad(lo(1), lo(0), q(p, 0), q(p, 1));
    else w.quad(lo(0), lo(1), q(p, 1), q(p, 0));
  }
}

/** Row of cap tiles along a crest from the high end down. */
function crest(w: MeshWriter, from: P, to: P, r: number): void {
  const pts: [number, number, number][] = [];
  const n = Math.abs(from.d - to.d) > 0.5 ? 3 : 1;
  for (let i = 0; i <= n; i++) {
    const p = lerp(from, to, i / n);
    pts.push([p.x, height(p) + r * 0.45, p.z]);
  }
  w.tube(pts, r, 5);
  if (to.d === 0) {
    const [x, y, z] = pts.at(-1)!;
    const l = Math.hypot(to.x - from.x, to.z - from.z) || 1;
    w.push().frame(x, w.point(x, y, z)[1], z, (to.z - from.z) / l, -(to.x - from.x) / l);
    w.box(-0.14, -0.12, -0.06, 0.14, 0.22, 0.1, 'b');
    w.pop();
  }
}

/** Timber underside of an eave with rafter ends. */
function soffit(w: MeshWriter, c: RoofCtx, k: number, a: P, b: P, y: number, ridge: number): void {
  const j = (k + 1) % 4;
  const h = rise(0) - THICK;
  const f = c.foot;
  w.push().frame(0, y, 0);
  w.stream('core').surface(Mat.wood, 0x4a382c);
  w.quad([f[k * 2]!, h, f[k * 2 + 1]!], [f[j * 2]!, h, f[j * 2 + 1]!], [b.x, height(b) - THICK, b.z], [a.x, height(a) - THICK, a.z]);
  w.pop();
  const l = edgeOut(w, f, k, y);
  const n = Math.round(l / 0.8);
  w.stream('detail').surface(Mat.wood, 0x5e4636);
  for (let i = 0; i < n; i++) {
    const x = (l * (i + 0.5)) / n;
    w.box(x - 0.05, h - 0.11, 0, x + 0.05, h, EAVE - 0.12, 'kt');
  }
  // Round tile ends along the eave.
  const e = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  w.frame(b.x, y, b.z, (a.x - b.x) / e, (a.z - b.z) / e).surface(Mat.roofTile, ridge);
  const caps = Math.round(e / 0.42);
  for (let i = 0; i < caps; i++) {
    const t = (i + 0.5) / caps;
    const x = e * t;
    const near = Math.max(0, 1 - 2 * Math.min(t, 1 - t)) ** 2;
    const lift = 0.3 * near * (t < 0.5 ? b.up : a.up);
    w.box(x - 0.08, rise(0) + lift - 0.13, -0.1, x + 0.08, rise(0) + lift + 0.05, 0.05, 'kb');
  }
}
