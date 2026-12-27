import { type Anchor, type Drawing, Mat, type MeshChunk } from '../../engine';
import { footing } from './floor';

/** Metres between the points tried, and from a point to whatever stands beside it. */
const STEP = 0.2;
const ROOM = 0.27;
/** Heights over the floor of shins, elbows and eyes. */
const HEIGHTS = [0.35, 0.8, 1.55] as const;
/** Something to lean on is no further than this, and whoever leans on it stands so far from it. */
const [NEAR, ARMS] = [2.2, 0.42];
/** Nobody stands closer than this to an edge with nothing to hold on to. */
const EDGE = 0.9;
/** What lies lower than this is stepped on, and what hangs higher is overhead. */
const [TREAD, OVERHEAD] = [0.16, 1.95];
/** Directions somebody looks in, and how far they have to be free. */
const ROSE = 12;
const FREE = 4;
/** A window worth looking out of: metres wide, its sill, not so low that legs would show, its head, how far before the glass there must be nothing, and how far the wall below stands out, to hide feet. */
const WINDOW = { wide: 0.85, sill: [0.55, 0.95], head: 1.8, clear: 0.7, wall: 0.12 } as const;
/** Smaller than this in square metres a floor is a ledge or a sill. */
const LEDGE = 0.5;

/** A wall for somebody's back: metres to either side that are flat, how flat, how far before it everything is free and how far behind its line it may stand; and heights of hips and shoulders, and of what else must not touch it. */
const BACK = { wide: 0.22, flat: 0.03, clear: 0.7, deep: 0.5 } as const;
const [HIPS, SHOULDERS, ELSE] = [0.95, 1.35, [0.3, 0.6, 1.65]] as const;

/** Triangles looked at in one step of a search. */
const STRIDE = 1200;

/** x, z, x, z of walls cut at one height, one after the other. */
type Cut = number[];

const meshes = ({ chunks }: Pick<Drawing, 'chunks'>): MeshChunk[] => [chunks.core, chunks.detail].filter((m) => !!m);

/** Everything drawn, cut at a few heights. */
function* cuts(drawn: readonly MeshChunk[], heights: readonly number[]): Generator<void, Cut[]> {
  const out: Cut[] = heights.map(() => []);
  const [low, high] = [Math.min(...heights), Math.max(...heights)];
  const cross = (cut: Cut, p: Float32Array, i: number, j: number, h: number): void => {
    const y0 = p[i + 1]!;
    const y1 = p[j + 1]!;
    if (y0 < h === y1 < h) return;
    const s = (h - y0) / (y1 - y0);
    cut.push(p[i]! + (p[j]! - p[i]!) * s, p[i + 2]! + (p[j + 2]! - p[i + 2]!) * s);
  };
  for (const { position: p, index } of drawn)
    for (let t = 0; t < index.length; t += 3) {
      if (t % (STRIDE * 3) === 0) yield;
      const a = index[t]! * 3;
      const b = index[t + 1]! * 3;
      const c = index[t + 2]! * 3;
      if (Math.max(p[a + 1]!, p[b + 1]!, p[c + 1]!) < low || Math.min(p[a + 1]!, p[b + 1]!, p[c + 1]!) > high) continue;
      for (let k = 0; k < heights.length; k++) {
        cross(out[k]!, p, a, b, heights[k]!);
        cross(out[k]!, p, b, c, heights[k]!);
        cross(out[k]!, p, c, a, heights[k]!);
      }
    }
  return out;
}

/** Metres from a point to whatever comes first in a direction, at most `far`. */
function reach(cut: Cut, x: number, z: number, dx: number, dz: number, far: number): number {
  let least = far;
  for (let i = 0; i < cut.length; i += 4) {
    const ax = cut[i]! - x;
    const az = cut[i + 1]! - z;
    const ex = cut[i + 2]! - cut[i]!;
    const ez = cut[i + 3]! - cut[i + 1]!;
    const det = dx * ez - dz * ex;
    if (Math.abs(det) < 1e-9) continue;
    const t = (ax * ez - az * ex) / det;
    const u = (ax * dz - az * dx) / det;
    if (t > 0 && t < least && u >= 0 && u <= 1) least = t;
  }
  return least;
}

/** Metres from a point to the nearest wall. */
function gap(cut: Cut, x: number, z: number): number {
  let least = Infinity;
  for (let i = 0; i < cut.length; i += 4) {
    const ax = cut[i]!;
    const az = cut[i + 1]!;
    const dx = cut[i + 2]! - ax;
    const dz = cut[i + 3]! - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
    least = Math.min(least, (ax + dx * t - x) ** 2 + (az + dz * t - z) ** 2);
  }
  return Math.sqrt(least);
}

const upward = (normal: number): boolean => (normal << 16) >> 24 > 120;

/** Whether there is a floor at this height at all. */
function wide(drawn: readonly MeshChunk[], ground: number): boolean {
  let area = 0;
  for (const { position: p, normal, index } of drawn)
    for (let t = 0; t < index.length; t += 3) {
      const a = index[t]!;
      if (!upward(normal[a]!) || Math.abs(p[a * 3 + 1]! - ground) > TREAD) continue;
      const [b, c] = [index[t + 1]!, index[t + 2]!];
      const [ax, az] = [p[a * 3]!, p[a * 3 + 2]!];
      area += Math.abs((p[b * 3]! - ax) * (p[c * 3 + 2]! - az) - (p[b * 3 + 2]! - az) * (p[c * 3]! - ax)) / 2;
      if (area > LEDGE) return true;
    }
  return false;
}

/** Points of a floor where somebody can stand and be seen, looking the way that is open, found in small steps. `apart`: metres between two of them. */
export function* floors(drawing: Pick<Drawing, 'chunks' | 'props'>, part: number, ground: number, box: readonly [number, number, number, number], apart: number, most: number): Generator<void, Anchor[]> {
  const drawn = meshes(drawing);
  if (!wide(drawn, ground)) return [];
  yield;
  const [x0, z0] = box;
  const [nx, nz] = [Math.ceil((box[2] - x0) / STEP) + 1, Math.ceil((box[3] - z0) / STEP) + 1];
  /** The highest thing under each point that one could stand on or knock against. */
  const top = new Float32Array(nx * nz).fill(-Infinity);
  for (const { position: p, normal, index } of drawn)
    for (let t = 0; t < index.length; t += 3) {
      if (t % (STRIDE * 3) === 0) yield;
      const a = index[t]! * 3;
      const ya = p[a + 1]!;
      // On another storey, or upright.
      if (ya > ground + 4 || ya < ground - 2 || Math.abs((normal[index[t]!]! << 16) >> 24) < 38) continue;
      const b = index[t + 1]! * 3;
      const c = index[t + 2]! * 3;
      const ax = p[a]!, az = p[a + 2]!, bx = p[b]! - ax, bz = p[b + 2]! - az, cx = p[c]! - ax, cz = p[c + 2]! - az;
      // Most lie between the points.
      const i0 = Math.max(0, Math.ceil((ax + Math.min(0, bx, cx) - x0) / STEP));
      const i1 = Math.min(nx - 1, Math.floor((ax + Math.max(0, bx, cx) - x0) / STEP));
      if (i0 > i1) continue;
      const j0 = Math.max(0, Math.ceil((az + Math.min(0, bz, cz) - z0) / STEP));
      const j1 = Math.min(nz - 1, Math.floor((az + Math.max(0, bz, cz) - z0) / STEP));
      const area = bx * cz - bz * cx;
      if (j0 > j1 || Math.abs(area) < 1e-6) continue;
      const yb = p[b + 1]! - ya;
      const yc = p[c + 1]! - ya;
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const x = x0 + i * STEP - ax;
          const z = z0 + j * STEP - az;
          const u = (x * cz - z * cx) / area;
          const v = (bx * z - bz * x) / area;
          if (u < -0.01 || v < -0.01 || u + v > 1.01) continue;
          const y = ya + yb * u + yc * v;
          if (y < ground + OVERHEAD) top[j * nx + i] = Math.max(top[j * nx + i]!, y);
        }
    }
  const even = (i: number): boolean => Math.abs(top[i]! - ground) < TREAD;
  const row = (i: number): boolean => even(i - 1) && even(i) && even(i + 1);
  const free: number[] = [];
  for (let j = 1; j < nz - 1; j++) for (let i = j * nx + 1; i < j * nx + nx - 1; i++) if (row(i) && row(i - nx) && row(i + nx)) free.push(i);
  if (!free.length) return [];

  const props = footing({ chunks: {}, props: drawing.props }, ground);
  const [shins, elbows, eyes] = (yield* cuts(drawn, HEIGHTS.map((h) => ground + h))) as [Cut, Cut, Cut];
  const out: Anchor[] = [];
  // From one end to the other in strides that visit every point once, so that they do not line up.
  const stride = [7, 11, 13, 17].find((n) => free.length % n)!;
  for (let n = 0; n < free.length && out.length < most; n++) {
    const at = free[(n * stride) % free.length]!;
    const [x, z] = [x0 + (at % nx) * STEP, z0 + Math.floor(at / nx) * STEP];
    if (out.some((o) => Math.hypot(o.x - x, o.z - z) < apart)) continue;
    yield;
    const near = (px: number, pz: number): boolean => Math.abs(px - x) < ROOM && Math.abs(pz - z) < ROOM;
    if (props.some((px, i) => !(i & 1) && near(px, props[i + 1]!)) || [eyes, elbows, shins].some((cut) => gap(cut, x, z) < ROOM)) continue;
    const views = Array.from({ length: ROSE }, (_, k) => [Math.sin((k / ROSE) * 2 * Math.PI), Math.cos((k / ROSE) * 2 * Math.PI)] as const).filter(([dx, dz]) => reach(eyes, x, z, dx, dz, FREE) === FREE);
    if (views.length < ROSE / 6) continue;
    // Towards the edge of the floor that is nearest, and where there is a view.
    let [size, dx, dz] = [Infinity, 0, 1];
    for (const [vx, vz] of views) {
      let r = 0;
      const floored = (): boolean => {
        const [i, j] = [Math.round((x + vx * r - x0) / STEP), Math.round((z + vz * r - z0) / STEP)];
        return i >= 0 && i < nx && j >= 0 && even(j * nx + i);
      };
      while (r < size && floored()) r += STEP;
      if (r < size) [size, dx, dz] = [r, vx, vz];
    }
    // Right up to what one can lean on.
    const rail = reach(elbows, x, z, dx, dz, size);
    const on = rail < Math.min(size, NEAR) && reach(shins, x, z, dx, dz, rail) > rail - 0.1 ? rail - ARMS : 0;
    if (!on && size < EDGE && reach(shins, x, z, dx, dz, size + ROOM) === size + ROOM) continue;
    out.push({ kind: on ? 'rail' : 'terrace', part, x: x + dx * on, y: Math.max(ground, top[at]!), z: z + dz * on, dx, dz, size, color: 0 });
  }
  return out;
}

/** Glass that somebody may live behind. */
const GLASS: readonly number[] = [Mat.window, Mat.glass, Mat.shopWindow, Mat.glassFrosted, Mat.glassBlock, Mat.glassDyed, Mat.glasshouse];
/** Square metres of a pane that count as a window. */
const PANE = 0.3;
/** Glass that faces the sky more than this (cosine of its slope) is no window one is seen at. */
const SKYLIGHT = 0.6;
/** Panes of the holo stream lower than this in metres are railings. */
const RAILING = 1.35;

/** The widest window on every side of a room, the best side first. `size` is the glass of that side in square metres. */
export function panes({ core, holo }: Drawing['chunks'], part: number): Anchor[] {
  const sides: (Anchor & { most: number })[] = [];
  if (core) glaze(core, part, 0, sides);
  if (holo) glaze(holo, part, RAILING, sides);
  return sides.filter((s) => s.most > PANE / 2).sort((a, b) => b.size - a.size);
}

/** Add the panes of a mesh that are no lower than `lowest` to the sides they are on. */
function glaze({ position: p, normal, data, index }: MeshChunk, part: number, lowest: number, sides: (Anchor & { most: number })[]): void {
  for (let t = 0; t < index.length; t += 3) {
    const i = index[t]!;
    if (!GLASS.includes(data[i]! & 255)) continue;
    const [a, b, c] = [i * 3, index[t + 1]! * 3, index[t + 2]! * 3];
    if (Math.max(p[a + 1]!, p[b + 1]!, p[c + 1]!) - Math.min(p[a + 1]!, p[b + 1]!, p[c + 1]!) < lowest) continue;
    const [ux, uy, uz, vx, vy, vz] = [p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!, p[c]! - p[a]!, p[c + 1]! - p[a + 1]!, p[c + 2]! - p[a + 2]!];
    const area = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
    const [nx, nz] = [((normal[i]! << 24) >> 24) / 127, ((normal[i]! << 8) >> 24) / 127];
    const level = Math.hypot(nx, nz);
    if (level < SKYLIGHT) continue;
    const [dx, dz] = [nx / level, nz / level];
    let side = sides.find((s) => s.dx * dx + s.dz * dz > 0.8);
    if (!side) sides.push((side = { kind: 'window', part, x: 0, y: 0, z: 0, dx, dz, size: 0, color: 0, most: 0 }));
    side.size += area;
    if (area <= side.most) continue;
    // The longest edge of half a pane runs through its middle.
    const ends = [[a, b], [b, c], [c, a]] as const;
    const length = ([m, n]: readonly [number, number]) => Math.hypot(p[m]! - p[n]!, p[m + 1]! - p[n + 1]!, p[m + 2]! - p[n + 2]!);
    const [m, n] = ends.reduce((best, e) => (length(e) > length(best) ? e : best));
    Object.assign(side, { most: area, x: (p[m]! + p[n]!) / 2, y: (p[m + 1]! + p[n + 1]!) / 2, z: (p[m + 2]! + p[n + 2]!) / 2 });
  }
}

/** Windows that somebody could lean out of, on the floor behind the glass. `size` is how far the wall below stands out before it. */
export function* windows(drawing: Pick<Drawing, 'chunks' | 'props'>, part: number, base: number, most: number): Generator<void, Anchor[]> {
  const mesh = drawing.chunks.core;
  if (!mesh) return [];
  const { position: p, normal, data, index } = mesh;
  const found: Anchor[] = [];
  for (let t = 0; t + 5 < index.length; t += 3) {
    const i = index[t]!;
    if ((data[i]! & 255) !== Mat.window || index[t + 4] !== i + 2 || index[t + 5] !== i + 3) continue;
    const [a, b, c] = [i * 3, (i + 1) * 3, (i + 2) * 3];
    const [low, high] = [p[a + 1]! - base, p[c + 1]! - base];
    const wide = Math.hypot(p[b]! - p[a]!, p[b + 2]! - p[a + 2]!);
    if (wide < WINDOW.wide || low < WINDOW.sill[0] || low > WINDOW.sill[1] || high < WINDOW.head || Math.abs(p[b + 1]! - p[a + 1]!) > 0.01) continue;
    const [nx, nz] = [((normal[i]! << 24) >> 24) / 127, ((normal[i]! << 8) >> 24) / 127];
    found.push({ kind: 'window', part, x: (p[a]! + p[b]!) / 2, y: base, z: (p[a + 2]! + p[b + 2]!) / 2, dx: nx, dz: nz, size: 0, color: 0 });
  }
  yield;
  if (!found.length) return [];
  const [chest, eyes, ...below] = (yield* cuts(meshes(drawing), [base + 1.32, base + HEIGHTS[2], base + 0.08, base + HEIGHTS[0]])) as [Cut, Cut, Cut, Cut];
  const props = footing({ chunks: {}, props: drawing.props }, base + 0.9);
  const out: Anchor[] = [];
  for (const a of found) {
    if (out.length === most) break;
    yield;
    const { x, z, dx, dz } = a;
    a.size = Math.min(...[-0.12, 0.12].flatMap((s) => below.map((cut) => WINDOW.clear - reach(cut, x + dx * WINDOW.clear + dz * s, z + dz * WINDOW.clear - dx * s, -dx, -dz, WINDOW.clear))));
    if (a.size < WINDOW.wall || props.some((px, i) => !(i & 1) && Math.hypot(px - x - dx * 0.3, props[i + 1]! - z - dz * 0.3) < 0.45)) continue;
    // Not through bars, boxes, blinds or washing.
    if ([-0.2, 0, 0.2].every((s) => [chest, eyes].every((cut) => reach(cut, x + dx * 0.09 + dz * s, z + dz * 0.09 - dx * s, dx, dz, WINDOW.clear) === WINDOW.clear))) out.push(a);
  }
  return out;
}

/** A wall along a street: where it begins, the direction it runs in with the street on its right, and its length. */
export interface Front {
  x: number;
  z: number;
  dx: number;
  dz: number;
  length: number;
}

/** Where walls are flat enough to lean one's back on, `apart` metres from each other: points on the wall, looking away from it. */
export function* backs(drawing: Pick<Drawing, 'chunks' | 'props'>, part: number, base: number, fronts: readonly Front[], apart: number): Generator<void, Anchor[]> {
  const [hips, shoulders, ...others] = (yield* cuts(meshes(drawing), [HIPS, SHOULDERS, ...ELSE].map((h) => base + h))) as [Cut, Cut, ...Cut[]];
  const props = footing({ chunks: {}, props: drawing.props }, base);
  const out: Anchor[] = [];
  for (const { x: x0, z: z0, dx, dz, length } of fronts) {
    const [nx, nz] = [dz, -dx];
    const far = BACK.clear + BACK.deep;
    const depth = (cut: Cut, t: number): number => reach(cut, x0 + dx * t + nx * BACK.clear, z0 + dz * t + nz * BACK.clear, -nx, -nz, far);
    for (let t = 0.5; t < length - 0.5; t += STEP / 2) {
      yield;
      const at = depth(shoulders, t);
      if (at === far || at < BACK.clear - 0.1) continue;
      const even = (cut: Cut, s: number, most: number): boolean => {
        const d = depth(cut, t + s) - at;
        return d > -BACK.flat && d < most;
      };
      if (![-BACK.wide, BACK.wide].every((s) => even(shoulders, s, BACK.flat)) || ![-0.15, 0.15].every((s) => even(hips, s, 0.08)) || !others.every((cut) => [-0.15, 0.15].every((s) => even(cut, s, far)))) continue;
      const [x, z] = [x0 + dx * t + nx * (BACK.clear - at), z0 + dz * t + nz * (BACK.clear - at)];
      if (props.some((px, i) => !(i & 1) && Math.hypot(px - x - nx * 0.25, props[i + 1]! - z - nz * 0.25) < ROOM + 0.05)) continue;
      out.push({ kind: 'back', part, x, y: base, z, dx: nx, dz: nz, size: 0, color: 0 });
      t += apart - STEP / 2;
    }
  }
  return out;
}
