import { Mat, type MatId, type MeshWriter } from '../../../../engine';
import type { Town } from '../../../../model';
import type { RoofCtx, RoomCtx } from '../../context';
import { cloth, glazing, inDistrict, laundry, openEdge, shade, ventPipe, wire } from '../common';
import { tileEnds } from './eaves';
import { type Lot, lotOf, type Skin } from './house';
import { isFlat } from './terrace';

/** Height of the ridge above the wall top, one cell half-width in. */
export const RIDGE = 1.45;
const EAVE = 0.42;
const THICK = 0.13;

/** Roof height over the wall top at distance d from the eave line, in half cells. */
const rise = (d: number): number => 0.04 + (d <= 1 ? (RIDGE - 0.04) * d : RIDGE - 0.04 + (d - 1) * 1.2);

interface P {
  x: number;
  z: number;
  /** Distance from the eave in half cells. */
  d: number;
}

interface Cover {
  mat: MatId;
  color: number;
  tiles: boolean;
}

const TILES: Cover = { mat: Mat.roofTile, color: 0x777c80, tiles: true };
/** Some have lost their tiles to tin. */
const COVERS: readonly Cover[] = [
  TILES,
  { mat: Mat.clayTile, color: 0x8c6a58, tiles: true },
  { ...TILES, color: 0x6a7280 },
  { mat: Mat.rustCorrugated, color: 0xe4dcd4, tiles: false },
  { ...TILES, color: 0x7a6c66 },
  { mat: Mat.boxProfile, color: 0x5f7064, tiles: false },
];
export const coverOf = (c: RoomCtx): Cover => COVERS[c.building.family(COVERS.length)]!;

const lerp = (a: P, b: P, t: number): P => ({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, d: a.d + (b.d - a.d) * t });
const height = (p: P): number => rise(p.d);

const isYokocho = inDistrict(1);
const pitched = (town: Town, cell: number, level: number): boolean => isYokocho(town, cell, level) && !town.has(cell, level + 1) && !isFlat(town, cell, level);
/** For `StyleBuilder.key`: the roofs and walls around that this one may run into. */
export function roofKey(town: Town, cell: number, level: number): number {
  if (town.has(cell, level + 1)) return 0;
  const { quads, vertCells } = town.grid;
  let h = 1;
  for (let k = 0; k < 4; k++) for (const n of vertCells[quads[cell * 4 + k]!]!) h = Math.imul(h, 31) + (town.has(n, level + 1) ? 2 : pitched(town, n, level) ? 1 : 0);
  return h;
}

/**
 * Pitched roof that merges with its neighbours. Every grid vertex, edge midpoint and cell centre gets a distance
 * from the eaves that all rooms around it agree on: ridges follow joined cells and end in gables,
 * inner corners become valleys, and blocks two deep rise to a common peak.
 */
export function pitchedRoof(w: MeshWriter, c: RoofCtx): void {
  const { town, cell, level, y } = c;
  const { grid } = town;
  const cover = coverOf(c);
  const { timber, second } = lotOf(c);
  const taller = (n: number) => town.has(n, level + 1);
  const kin = (n: number) => pitched(town, n, level) && !c.isReserved(n, level);

  const V = [0, 1, 2, 3].map((k): P => {
    const ring = grid.vertCells[grid.quads[cell * 4 + k]!]!;
    const inside = ring.length > 2 && c.out[k * 2] === 0 && c.out[k * 2 + 1] === 0 && ring.every((n) => kin(n) || taller(n));
    return { x: c.foot[k * 2]! + c.out[k * 2]! * EAVE, z: c.foot[k * 2 + 1]! + c.out[k * 2 + 1]! * EAVE, d: !inside ? 0 : ring.some(taller) ? 1 : 2 };
  });
  const joined = [0, 1, 2, 3].map((k) => {
    const n = town.neighbor(cell, k);
    return c.edges[k] !== 'open' && (kin(n) || taller(n));
  });
  const long = length(V[0]!, V[1]!) + length(V[2]!, V[3]!) > length(V[1]!, V[2]!) + length(V[3]!, V[0]!) ? 1 : 0;
  const alone = !joined.some(Boolean);
  // One in four of those is hipped.
  const hipped = alone && c.crnd(809) < 0.25;
  // The ridge runs out through a free end that faces a neighbour, or along the longer side of a house on its own.
  const gable = joined.map((j, k) => !j && (alone ? !hipped && k % 2 === long : joined[(k + 2) % 4]! && !joined[(k + 1) % 4] && !joined[(k + 3) % 4]) && V[k]!.d === 0 && V[(k + 1) % 4]!.d === 0);
  const M = [0, 1, 2, 3].map((k): P => {
    const a = V[k]!;
    const b = V[(k + 1) % 4]!;
    const m = lerp(a, b, 0.5);
    if (joined[k]) {
      // Shared midpoint: independent of how far each side's eaves reach.
      m.x = (c.foot[k * 2]! + c.foot[((k + 1) % 4) * 2]!) / 2;
      m.z = (c.foot[k * 2 + 1]! + c.foot[((k + 1) % 4) * 2 + 1]!) / 2;
    }
    return { ...m, d: gable[k] ? 1 : !joined[k] ? 0 : a.d === 2 && b.d === 2 && !taller(town.neighbor(cell, k)) ? 2 : 1 };
  });
  const flat = M.some((m) => m.d === 0);
  const C: P = { x: c.cx, z: c.cz, d: flat ? 1 : V.some((v) => v.d === 0) ? 1.35 : Math.min(...V.map((v) => v.d)) };

  w.push().frame(0, y, 0);
  for (let k = 0; k < 4; k++) {
    const [a, b, m] = [V[k]!, V[(k + 1) % 4]!, M[k]!];
    w.stream('core').surface(cover.mat, cover.color, { wear: 0.85 });
    face(w, a, m, C);
    face(w, m, b, C);
    if (gable[k]) gableEnd(w, c, k, a, m, b, C, second, timber);
    else if (m.d === 0) eaves(w, c, k, a, b, cover, timber);
    else if (taller(town.neighbor(cell, k))) flashing(w, c, k, a, m, b);
  }
  w.stream('core').surface(cover.tiles ? Mat.roofTile : Mat.galvanised, shade(cover.color, -0.12), { wear: 0.8 });
  for (let k = 0; k < 4; k++) {
    const [m, v] = [M[k]!, V[k]!];
    const [prev, next] = [M[(k + 3) % 4]!, V[(k + 1) % 4]!];
    if (m.d > 0 && v.d < m.d && next.d < m.d && C.d <= m.d) crest(w, C, m, cover.tiles, gable[k]!);
    if (v.d === 0 ? m.d === 0 && prev.d === 0 && c.corners[k] === 'convex' : v.d > C.d) crest(w, C, v, cover.tiles, false);
  }
  w.pop();
  if (gable.some(Boolean) && c.crnd(808) < 0.3 && c.headroom > 6) monitor(w, c, M, C, gable.findIndex(Boolean), cover, timber);
  onTop(w, c, M, C);
  attic(w, c, M, C, cover, lotOf(c));
}

/** Little roof over a slot in the ridge that once let the smoke out. */
function monitor(w: MeshWriter, c: RoofCtx, M: readonly P[], C: P, end: number, cover: Cover, timber: number): void {
  const to = M[end]!;
  const l = length(C, to) || 1;
  const p = lerp(C, to, 0.3);
  const [a, b, y] = [0.6 + 0.4 * c.crnd(807), 0.42, 0.5];
  w.push().frame(p.x, c.y + height(p), p.z, (to.x - C.x) / l, (to.z - C.z) / l);
  w.stream('core').surface(Mat.wood, timber, { wear: 0.85 }).box(-a, -0.45, -b, a, y, b, 'tb');
  w.stream('detail').surface(Mat.wood, shade(timber, 0.12), { wear: 0.9 });
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) w.box(-a + 0.05, 0.12 + i * 0.09, s * b - 0.02, a - 0.05, 0.16 + i * 0.09, s * b + 0.02, 'lr');
  w.stream('core').surface(cover.mat, cover.color, { wear: 0.85 });
  const [e, r] = [b + 0.24, y + 0.34];
  w.quad([-a - 0.15, y - 0.04, e], [a + 0.15, y - 0.04, e], [a + 0.15, r, 0], [-a - 0.15, r, 0]).quad([a + 0.15, y - 0.04, -e], [-a - 0.15, y - 0.04, -e], [-a - 0.15, r, 0], [a + 0.15, r, 0]);
  w.surface(Mat.wood, timber, { wear: 0.85 });
  w.quad([a + 0.15, y - 0.08, e], [-a - 0.15, y - 0.08, e], [-a - 0.15, r - 0.04, 0], [a + 0.15, r - 0.04, 0]).quad([-a - 0.15, y - 0.08, -e], [a + 0.15, y - 0.08, -e], [a + 0.15, r - 0.04, 0], [-a - 0.15, r - 0.04, 0]);
  for (const [x, s] of [[-a, -1], [a, 1]] as const) {
    const q = [[x, y, -s * b], [x, y, s * b], [x, r - 0.05, 0], [x, r - 0.05, 0]] as const;
    w.quad(q[1], q[0], q[2], q[3]);
  }
  w.pop();
}

const length = (a: P, b: P): number => Math.hypot(a.x - b.x, a.z - b.z);

/** One planar facet with its courses along the level lines. */
function face(w: MeshWriter, a: P, b: P, c: P): void {
  const [ux, uz, vx, vz] = [b.x - a.x, b.z - a.z, c.x - a.x, c.z - a.z];
  const det = ux * vz - uz * vx;
  if (Math.abs(det) < 1e-4) return;
  const gx = ((b.d - a.d) * vz - (c.d - a.d) * uz) / det;
  const gz = ((c.d - a.d) * ux - (b.d - a.d) * vx) / det;
  const g = Math.hypot(gx, gz);
  const [tx, tz] = g > 1e-4 ? [-gz / g, gx / g] : [1, 0];
  const [ha, hb, hc] = [height(a), height(b), height(c)];
  const [ny0, nx0, nz0] = [det, uz * (hc - ha) - (hb - ha) * vz, (hb - ha) * vx - ux * (hc - ha)];
  const l = Math.hypot(nx0, ny0, nz0) * Math.sign(det);
  // Slope length of one half cell, so that courses keep their size.
  const run = g > 1e-4 ? Math.hypot(1 / g, RIDGE) : 1;
  const first = w.count;
  for (const p of [a, b, c]) w.vertex(p.x, height(p), p.z, nx0 / l, ny0 / l, nz0 / l, p.x * tx + p.z * tz, p.d * run);
  if (det > 0) w.tri(first, first + 2, first + 1);
  else w.tri(first, first + 1, first + 2);
}

/** Soffit, rafters, tile ends and a gutter along a level edge. The writer is in world axes at the wall top. */
function eaves(w: MeshWriter, c: RoofCtx, k: number, a: P, b: P, cover: Cover, timber: number): void {
  const j = (k + 1) % 4;
  const f = c.foot;
  const lo = rise(0) - THICK;
  w.stream('core').surface(Mat.wood, timber, { wear: 0.8 });
  w.quad([f[j * 2]!, lo, f[j * 2 + 1]!], [f[k * 2]!, lo, f[k * 2 + 1]!], [a.x, lo, a.z], [b.x, lo, b.z]);
  const l = length(a, b) || 1;
  w.push().frame(b.x, c.y + rise(0), b.z, (a.x - b.x) / l, (a.z - b.z) / l);
  w.rect(0, -THICK, l, -0.02, 0);
  w.surface(cover.mat, cover.color, { wear: 0.9 });
  if (cover.tiles) tileEnds(w, 0, l, 0, 0.03);
  else w.rect(0, -0.03, l, 0.006, 0.012);
  // Zinc gutter: an open half pipe on its brackets.
  w.surface(Mat.galvanised, 0x9a958a, { wear: 0.95 });
  const arc = [0, 1, 2, 3, 4].map((i) => [0.075 + 0.06 * Math.sin((i / 4 - 0.5) * Math.PI), -0.045 - 0.055 * Math.cos((i / 4 - 0.5) * Math.PI)] as const);
  for (let i = 0; i < 4; i++) {
    const [[z0, y0], [z1, y1]] = [arc[i]!, arc[i + 1]!];
    w.quad([0, y0, z0], [l, y0, z0], [l, y1, z1], [0, y1, z1]);
    w.quad([l, y0, z0], [0, y0, z0], [0, y1, z1], [l, y1, z1]);
  }
  w.stream('detail').surface(Mat.wood, timber, { wear: 0.8 });
  for (let i = 0, n = Math.round(l / 0.55); i < n; i++) {
    const x = (l * (i + 0.5)) / n;
    w.box(x - 0.03, -THICK - 0.07, -EAVE + 0.02, x + 0.03, -THICK, -0.03, 'kt');
  }
  if (cover.tiles && c.frnd(k, 830) < 0.6) {
    const x = c.frnd(k, 831) * Math.max(0, l - 2);
    w.translate(0, 0.012, 0).rotate('x', -Math.PI / 2 + Math.atan2(RIDGE, Math.max(1.5, l / 2)));
    w.decal('moss', x, 0.02, x + 1.6, 0.75, 0, { seed: c.frnd(k, 832) });
  }
  w.pop();
}

/** Triangle of wall under a free end, with its boards. */
function gableEnd(w: MeshWriter, c: RoofCtx, k: number, a: P, m: P, b: P, C: P, wall: Skin, timber: number): void {
  const j = (k + 1) % 4;
  const ridge = [C.x - m.x, C.z - m.z] as const;
  const off = (x: number, z: number) => Math.abs((x - m.x) * ridge[1] - (z - m.z) * ridge[0]);
  const at = (corner: number, far: P): P => {
    const [x, z] = [c.foot[corner * 2]!, c.foot[corner * 2 + 1]!];
    return { x, z, d: Math.max(0, 1 - off(x, z) / (off(far.x, far.z) || 1)) };
  };
  const [p, q] = [at(k, a), at(j, b)];
  const t = off(p.x, p.z) / (off(p.x, p.z) + off(q.x, q.z) || 1);
  const mid = { ...lerp(p, q, t), d: 1 };
  const under = THICK - 0.01;
  // Seen from outside the edge runs from b to a.
  w.stream('core').surface(wall.mat, wall.color, { wear: 0.85 });
  for (const [l, r] of [[q, mid], [mid, p]] as const) w.quad([l.x, 0, l.z], [r.x, 0, r.z], [r.x, height(r) - under, r.z], [l.x, height(l) - under, l.z]);
  w.surface(Mat.wood, timber, { wear: 0.85 });
  for (const [l, r, wl, wr] of [[b, m, q, mid], [m, a, mid, p]] as const) {
    const [hl, hr] = [height(l), height(r)];
    w.quad([l.x, hl - THICK - 0.05, l.z], [r.x, hr - THICK - 0.05, r.z], [r.x, hr + 0.015, r.z], [l.x, hl + 0.015, l.z]);
    w.quad([wl.x, height(wl) - THICK, wl.z], [wr.x, height(wr) - THICK, wr.z], [r.x, hr - THICK, r.z], [l.x, hl - THICK, l.z]);
  }
  const l = length(p, q) || 1;
  w.push().frame(q.x, c.y, q.z, (p.x - q.x) / l, (p.z - q.z) / l);
  const x = l * (1 - t);
  if (l > 2.4) {
    w.surface(Mat.wood, timber, { wear: 0.85 });
    w.box(0, -0.06, 0, l, 0.08, 0.03, 'klr');
    w.box(x - 0.28, 0.42, 0, x + 0.28, 0.8, 0.03, 'k').surface(Mat.darkMetal, 0x0e0e0e).rect(x - 0.23, 0.46, x + 0.23, 0.76, 0.032);
    w.stream('detail').surface(Mat.wood, shade(timber, 0.1), { wear: 0.8 });
    for (let i = 0; i < 4; i++) w.quad([x - 0.23, 0.47 + i * 0.075, 0.06], [x + 0.23, 0.47 + i * 0.075, 0.06], [x + 0.23, 0.53 + i * 0.075, 0.034], [x - 0.23, 0.53 + i * 0.075, 0.034]);
    w.decal('leak', x - 0.5, -0.9, x + 0.5, 0.42, 0, { seed: c.frnd(k, 833) });
  }
  w.pop();
}

/** The strip between the cell boundary and the wall of a taller neighbour, with closed eave ends. */
function flashing(w: MeshWriter, c: RoofCtx, k: number, a: P, m: P, b: P): void {
  const j = (k + 1) % 4;
  const dx = c.foot[j * 2]! - c.foot[k * 2]!;
  const dz = c.foot[j * 2 + 1]! - c.foot[k * 2 + 1]!;
  const s = 0.37 / (Math.hypot(dx, dz) || 1);
  const [ox, oz] = [dz * s, -dx * s];
  const q = (p: P, o: number): [number, number, number] => [p.x + ox * o, height(p), p.z + oz * o];
  for (const [p, r] of [[a, m], [m, b]] as const) w.quad(q(r, 0), q(p, 0), q(p, 1), q(r, 1));
  for (const [p, corner, flip] of [[a, k, false], [b, j, true]] as const) {
    if (p.d > 0) continue;
    const [wx, wz, h] = [c.foot[corner * 2]! + ox, c.foot[corner * 2 + 1]! + oz, height(p)];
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

/** Courses of flat tiles under a row of round ones, or a bent sheet, from `from` to `to`. */
function crest(w: MeshWriter, from: P, to: P, tiles: boolean, end: boolean): void {
  const l = length(from, to) || 1;
  const [h0, h1] = [height(from), height(to)];
  const over = end ? 0.04 : 0;
  const pitch = Math.atan2(h1 - h0, l);
  w.push().translate(from.x, h0, from.z);
  const [px, py, pz] = w.point(0, 0, 0);
  // Frame along the crest.
  w.frame(px, py, pz, (to.x - from.x) / l, (to.z - from.z) / l).rotate('z', pitch);
  const n = Math.hypot(l, h1 - h0) + over;
  if (tiles) {
    w.box(0, -0.08, -0.115, n, 0.06, 0.115, 'blr').box(0, 0.06, -0.09, n, 0.115, 0.09, 'blr');
    w.push().translate(0, 0.115, 0).rotate('z', -Math.PI / 2).cylinder(0, 0, 0, n, 0.075, 0.075, 8, 'none').pop();
    if (end || to.d === 0) w.box(n - 0.05, -0.12, -0.15, n + 0.05, 0.24, 0.15, 'b');
  } else {
    w.quad([0, -0.075, 0.2], [n, -0.075, 0.2], [n, 0.03, 0], [0, 0.03, 0]).quad([n, -0.075, -0.2], [0, -0.075, -0.2], [0, 0.03, 0], [n, 0.03, 0]);
  }
  w.pop();
}

/** Aerials, a smoke pipe, a tarpaulin over the leak, a platform for the washing. */
function onTop(w: MeshWriter, c: RoofCtx, M: readonly P[], C: P): void {
  const k = openEdge(c, Math.floor(c.crnd(811) * 4));
  if (k < 0 || c.headroom < 5 || M[k]!.d > 0) return;
  const m = M[k]!;
  const l = length(m, C) || 1;
  const [dx, dz] = [(m.x - C.x) / l, (m.z - C.z) / l];
  const r = c.crnd(810);
  const p = lerp(C, m, 0.4);
  // Frame on the slope below the ridge, z towards the eave.
  w.push().frame(p.x, c.y + height(p), p.z, dz, -dx);
  if (r < 0.62) w.prop('antenna_tv', (c.crnd(812) - 0.5) * 1.6, 0.1, -l * 0.3, { yaw: c.crnd(813) * 6, scale: 0.9 + 0.5 * c.crnd(814), wear: 0.8 });
  if (r < 0.3) ventPipe(w, 1.1, 0.1, 0.9 + c.crnd(815) * 0.6, 0.09, c.crnd(816) < 0.5, 0x8a8478);
  else if (r < 0.46) platform(w, c, l);
  else if (r < 0.58) {
    // Blue sheet held down with sandbags.
    const slope = Math.atan2(height(C) - height(m), l);
    w.push().rotate('x', slope - Math.PI / 2).translate(-0.4, 0, 0.03);
    w.stream('core').surface(Mat.tarp, 0x3f5a78, { wear: 0.8 });
    cloth(w, -1, 1, 0.8, 1.8, 0, { folds: 1.5, depth: 0.025, seed: r });
    w.stream('detail').surface(Mat.fabric, 0x8f8a78, { wear: 0.9 });
    for (const [x, y] of [[-0.85, 0.7], [0.8, 0.65], [-0.8, -0.85], [0.1, -0.9], [0.85, -0.8]] as const) w.bevelBox(x - 0.17, y - 0.11, 0.02, x + 0.17, y + 0.11, 0.14, 0.05);
    w.pop();
  } else if (r > 0.86) w.prop('satellite_dish', 0.4, 0.5, -l * 0.35, { yaw: c.crnd(817) * 6, wear: 0.7 });
  w.pop();
}

/** Somebody lives under the roof as well: a dormer or a pane between the tiles, on a slope that nothing else stands on. */
function attic(w: MeshWriter, c: RoofCtx, M: readonly P[], C: P, cover: Cover, { timber, second }: Pick<Lot, 'timber' | 'second'>): void {
  const taken = openEdge(c, Math.floor(c.crnd(811) * 4));
  const r = (k: number) => c.crnd(880 + k);
  const k = [0, 1, 2, 3].map((i) => (i + Math.floor(r(0) * 4)) % 4).find((i) => i !== taken && c.edges[i] === 'open' && M[i]!.d === 0);
  if (k === undefined || c.headroom < 5 || r(1) > 0.62) return;
  const m = M[k]!;
  const l = length(m, C) || 1;
  const p = lerp(C, m, 0.5 + 0.12 * r(2));
  const steep = Math.atan2(height(C) - height(m), l);
  const look = { frame: shade(timber, 0.1), seed: 0.5 + 0.5 * r(3), wear: 0.5 };
  const half = 0.36 + 0.3 * r(4);
  w.push().frame(p.x, c.y + height(p), p.z, (m.z - C.z) / l, -(m.x - C.x) / l).translate((r(5) - 0.5) * 0.9, 0, 0);
  if (r(1) < 0.26) {
    // Panes in a frame a hand above the tiles.
    w.rotate('x', steep - Math.PI / 2);
    const tall = 0.35 + 0.25 * r(6);
    w.stream('core').surface(Mat.wood, timber, { wear: 0.8 }).box(-half - 0.06, -tall - 0.06, -0.05, half + 0.06, tall + 0.06, 0.07, 'k');
    glazing(w, { x0: -half, x1: half, y0: -tall, y1: tall }, 0.075, look);
  } else {
    const [front, y, back] = [0.42, 0.62 + 0.24 * r(6), 0.95];
    const foot = -front * Math.tan(steep) - 0.05;
    const rise = 0.14 + 0.2 * r(7);
    w.stream('core').surface(second.mat, second.color, { wear: second.wear });
    w.rect(-half - 0.09, foot, half + 0.09, 0.02, front).rect(-half - 0.09, 0.02, -half, y, front).rect(half, 0.02, half + 0.09, y, front);
    for (const s of [-1, 1]) {
      const x = s * (half + 0.09);
      const q = [[x, foot, front], [x, 0, -back], [x, y + rise, -back], [x, y, front]] as const;
      if (s > 0) w.quad(q[0], q[1], q[2], q[3]);
      else w.quad(q[1], q[0], q[3], q[2]);
    }
    glazing(w, { x0: -half, x1: half, y0: 0.02, y1: y }, front - 0.03, look);
    const [a, b, t] = [half + 0.24, front + 0.2, 0.045];
    const at = (z: number) => y + 0.02 + (rise * (front - z)) / (front + back);
    w.stream('core').surface(cover.tiles ? Mat.galvanised : cover.mat, cover.tiles ? 0x8d8a80 : cover.color, { wear: 0.6 });
    w.quad([-a, at(b) + t, b], [a, at(b) + t, b], [a, at(-back) + t, -back], [-a, at(-back) + t, -back]).quad([a, at(b), b], [-a, at(b), b], [-a, at(-back), -back], [a, at(-back), -back]);
    w.quad([-a, at(b), b], [a, at(b), b], [a, at(b) + t, b], [-a, at(b) + t, b]);
    w.quad([a, at(b), b], [a, at(-back), -back], [a, at(-back) + t, -back], [a, at(b) + t, b]).quad([-a, at(-back), -back], [-a, at(b), b], [-a, at(b) + t, b], [-a, at(-back) + t, -back]);
    w.stream('core').surface(Mat.wood, timber, { wear: 0.8 }).box(-half - 0.1, -0.06, front - 0.02, half + 0.1, 0.02, front + 0.06, 'k');
  }
  if (look.seed > 0.65) w.emit(0, 0.4, 0.8, 0xffb878, 0.8);
  w.pop();
}

/** Slatted drying platform on legs, level over the slope. */
function platform(w: MeshWriter, c: RoofCtx, l: number): void {
  const y = l * 0.05 + 0.7;
  const [sx, z0, z1] = [1.15, -0.75, 0.75];
  w.stream('detail').surface(Mat.wood, 0x8a7a64, { wear: 0.9 });
  for (let i = 0; i < 9; i++) w.box(-sx, y - 0.03, z0 + (i * (z1 - z0)) / 9, sx, y, z0 + ((i + 0.72) * (z1 - z0)) / 9, 'k');
  for (const x of [-sx, 0, sx - 0.07]) w.box(x, y - 0.12, z0, x + 0.07, y - 0.03, z1, 't');
  for (const x of [-sx, sx - 0.07]) {
    for (const z of [z0, z1 - 0.07]) w.box(x, -0.9, z, x + 0.07, y + 0.85, z + 0.07, 'b');
    w.box(x, y + 0.8, z0, x + 0.07, y + 0.85, z1, '');
  }
  w.box(-sx, y + 0.8, z1 - 0.07, sx, y + 0.85, z1, '').box(-sx, y + 0.4, z1 - 0.05, sx, y + 0.44, z1 - 0.02, '');
  for (const x of [-sx + 0.02, sx - 0.05]) w.box(x, y, -0.02, x + 0.03, y + 1.75, 0.02, '');
  w.surface(Mat.galvanised, 0xffffff);
  wire(w, [-sx, y + 1.72, 0], [sx, y + 1.72, 0], 0.05, 0.008);
  laundry(w, -sx + 0.1, sx - 0.1, y + 1.7, 0, (i) => c.crnd(820 + i), 0.85);
}
