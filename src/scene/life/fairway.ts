import { DECK_Y, levelBase, type Town } from '../../model';
import type { Point } from './motion';
import { search } from './routes';
import type { Pose } from './ship';

/** Cells of the sea chart: along a side, metres each, and of those on which ways are sought. */
const SIZE = 200;
const STEP = 2;
const HALF = (SIZE * STEP) / 2;
const COARSE = 2;
const WIDE = SIZE / COARSE;
const FAR = 1e6;
/** Metres between the points of a way while it is laid out. */
const GAP = 2.5;

/** Water a hull wants, metres: to either side at sea and at its berth, and the radius of the tightest curve it is given. */
export interface Needs {
  room: number;
  berth: number;
  radius: number;
}

/** How deep in open water every place is, after an edit. */
export class SeaChart {
  /** Metres to whatever a hull would strike, per cell. */
  private readonly free = new Float32Array(SIZE * SIZE);
  private readonly cells = new Int32Array(SIZE * SIZE);
  /** 1 where a cell of the town bars the way: a quay, or a bridge too low to pass under. */
  private readonly land: Uint8Array;
  private others: readonly { x: number; z: number }[] = [];

  constructor(private readonly town: Town) {
    this.land = new Uint8Array(town.grid.cellCount);
    for (let k = 0; k < this.cells.length; k++) this.cells[k] = town.grid.cellAt(px(k), pz(k));
  }

  /** `others`: middles of discs of a metre that lie in the water. */
  update(others: readonly { x: number; z: number }[]): void {
    const { town, free, cells, land } = this;
    this.others = others;
    for (let c = 0; c < land.length; c++) {
      const top = town.top(c);
      land[c] = 0;
      if (top < 0) continue;
      let low = 1;
      while (low <= top && !town.has(c, low)) low++;
      land[c] = town.has(c, 0) || levelBase(low) < DECK_Y + 4 ? 1 : 0;
    }
    for (let k = 0; k < free.length; k++) free[k] = cells[k]! >= 0 && land[cells[k]!] ? 0 : FAR;
    for (const { x, z } of others) {
      const [i, j] = [Math.floor((x + HALF) / STEP), Math.floor((z + HALF) / STEP)];
      if (i >= 0 && j >= 0 && i < SIZE && j < SIZE) free[j * SIZE + i] = 0;
    }
    spread(free);
  }

  /** Metres of open water around a place. */
  room(x: number, z: number): number {
    const u = Math.max(0, Math.min(SIZE - 1.001, (x + HALF) / STEP - 0.5));
    const v = Math.max(0, Math.min(SIZE - 1.001, (z + HALF) / STEP - 0.5));
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const [f, g] = [u - i, v - j];
    const { free } = this;
    const k = j * SIZE + i;
    // Half a cell belongs to what is measured to.
    return (free[k]! * (1 - f) + free[k + 1]! * f) * (1 - g) + (free[k + SIZE]! * (1 - f) + free[k + SIZE + 1]! * f) * g - STEP / 2;
  }

  /** Open water under all of a hull, with `spare` metres round it. */
  fits({ x, z, yaw }: Pose, half: number, beam: number, spare: number): boolean {
    const { town, land } = this;
    const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
    for (let k = -4; k <= 4; k++)
      for (const side of [-1, 0, 1]) {
        const [ahead, port] = [(k / 4) * (half + spare), side * (beam + spare) * (Math.abs(k) === 4 ? 0.5 : 1)];
        const cell = town.grid.cellAt(x + s * ahead + c * port, z + c * ahead - s * port);
        if (cell >= 0 && land[cell]) return false;
      }
    return !this.others.some((o) => {
      const [dx, dz] = [o.x - x, o.z - z];
      return Math.abs(dx * s + dz * c) < half + spare + 1 && Math.abs(dx * c - dz * s) < beam + spare + 1;
    });
  }

  /**
   * A way through `marks`, in curves a hull can take, or null. Fixed marks have a heading and are passed on it. One step per `next()`.
   * `closed`: it ends where it begins.
   */
  *way(marks: readonly (Pose & { fixed?: boolean })[], needs: Needs, closed: boolean): Generator<void, Track | null> {
    const pts: Dot[] = [];
    const cost = this.cost(needs);
    const legs = closed ? marks.length : marks.length - 1;
    const runs = (m: Pose, sign: number): Pose => ({ x: m.x + Math.sin(m.yaw) * sign * needs.radius * 0.8, z: m.z + Math.cos(m.yaw) * sign * needs.radius * 0.8, yaw: m.yaw });
    for (let i = 0; i < legs; i++) {
      const [a, b] = [marks[i]!, marks[(i + 1) % marks.length]!];
      // Off a berth and on to it straight ahead.
      const [from, to] = [a.fixed ? runs(a, 1) : a, b.fixed ? runs(b, -1) : b];
      if (a.fixed) for (let s = 0; s < needs.radius * 0.8; s += GAP) pts.push({ x: a.x + Math.sin(a.yaw) * s, z: a.z + Math.cos(a.yaw) * s, fixed: s < GAP * 2 });
      const leg = this.seek(from, to, cost);
      if (!leg) return null;
      for (const p of leg.slice(1, -1)) pts.push({ ...p, fixed: false });
      if (b.fixed) for (let s = Math.floor((needs.radius * 0.8) / GAP) * GAP; s > 0; s -= GAP) pts.push({ x: b.x - Math.sin(b.yaw) * s, z: b.z - Math.cos(b.yaw) * s, fixed: s < GAP * 2 });
      yield;
    }
    if (!closed) pts.push({ x: marks.at(-1)!.x, z: marks.at(-1)!.z, fixed: true });
    return yield* this.bend(pts, needs, closed);
  }

  /** Draw a chain of points into an even curve, clear of everything. */
  private *bend(from: Dot[], needs: Needs, closed: boolean): Generator<void, Track | null> {
    let pts = from;
    if (pts.length < 4) return null;
    const tight = 1 / needs.radius;
    for (let round = 0; round < 24; round++) {
      pts = even(pts, closed);
      const n = pts.length;
      if (n < 6) return null;
      const at = (i: number) => pts[closed ? (i + n) % n : Math.max(0, Math.min(n - 1, i))]!;
      const berths = pts.filter((p) => p.fixed);
      for (let turn = 0; turn < 24; turn++) {
        for (let i = 0; i < n; i++) {
          const p = pts[i]!;
          if (p.fixed || (!closed && (i === 0 || i === n - 1))) continue;
          const [a, b, c, d] = [at(i - 2), at(i - 1), at(i + 1), at(i + 2)];
          // Even out how much it curves; where that is still too much, cut the corner.
          const sharp = Math.hypot(b.x - 2 * p.x + c.x, b.z - 2 * p.z + c.z) / (GAP * GAP) > tight * 0.85;
          const stiff = sharp ? 0.55 : 0.94;
          const x = (stiff * (4 * (b.x + c.x) - a.x - d.x)) / 6 + ((1 - stiff) * (b.x + c.x)) / 2;
          const z = (stiff * (4 * (b.z + c.z) - a.z - d.z)) / 6 + ((1 - stiff) * (b.z + c.z)) / 2;
          p.x += (x - p.x) * 0.6;
          p.z += (z - p.z) * 0.6;
          const lack = need(p, berths, needs) - this.room(p.x, p.z);
          if (lack <= 0) continue;
          const [gx, gz] = [this.room(p.x + 1, p.z) - this.room(p.x - 1, p.z), this.room(p.x, p.z + 1) - this.room(p.x, p.z - 1)];
          const g = Math.hypot(gx, gz);
          if (g < 1e-3) continue;
          p.x += (gx / g) * Math.min(lack, 1.2) * 0.5;
          p.z += (gz / g) * Math.min(lack, 1.2) * 0.5;
        }
      }
      yield;
      if (round < 5) continue;
      const track = new Track(even(pts, closed), closed);
      if (this.takes(track, needs, tight)) return track;
    }
    return null;
  }

  private takes(track: Track, needs: Needs, tight: number): boolean {
    for (let i = 0; i < track.count; i++) if (Math.abs(track.bends[i]!) > tight || this.room(track.xs[i]!, track.zs[i]!) < needs.berth) return false;
    return true;
  }

  /** What it costs to pass each place; nothing where it cannot be passed. */
  private cost({ room, berth }: Needs): Float32Array {
    const cost = new Float32Array(WIDE * WIDE);
    for (let k = 0; k < cost.length; k++) {
      const [x, z] = wide(k);
      const free = this.room(x, z);
      cost[k] = free < berth ? 0 : free < room ? 6 : free < room * 1.6 ? 1.8 : 1;
    }
    // Ponds that no way leads to from the sea.
    const sea = new Uint8Array(cost.length);
    const queue = [0];
    sea[0] = 1;
    for (let k = queue.pop(); k !== undefined; k = queue.pop())
      for (const m of [k - 1, k + 1, k - WIDE, k + WIDE]) {
        if (m < 0 || m >= cost.length || sea[m] || !cost[m] || Math.abs((m % WIDE) - (k % WIDE)) > 1) continue;
        sea[m] = 1;
        queue.push(m);
      }
    for (let k = 0; k < cost.length; k++) if (!sea[k]) cost[k] = 0;
    return cost;
  }

  private seek(from: Pose, to: Pose, cost: Float32Array): { x: number; z: number }[] | null {
    const [a, b] = [open(cost, from), open(cost, to)];
    if (a < 0 || b < 0) return null;
    const path = search(cost, WIDE, a, b);
    return path && [from, ...path.slice(1, -1).map((k) => ({ x: wide(k)[0], z: wide(k)[1] })), to];
  }
}

/** All of a way at once. */
export function laid(way: Generator<void, Track | null>): Track | null {
  for (;;) {
    const { done, value } = way.next();
    if (done) return value;
  }
}

/** A way across the water, evenly sampled, with what a helmsman reads off it. */
export class Track {
  readonly count: number;
  readonly length: number;
  readonly gap: number;
  readonly xs: Float32Array;
  readonly zs: Float32Array;
  /** Direction, and curve to port, 1/m, at each point. */
  readonly yaws: Float32Array;
  readonly bends: Float32Array;

  constructor(pts: readonly { x: number; z: number }[], readonly closed: boolean) {
    const n = (this.count = pts.length);
    this.xs = Float32Array.from(pts, (p) => p.x);
    this.zs = Float32Array.from(pts, (p) => p.z);
    this.yaws = new Float32Array(n);
    this.bends = new Float32Array(n);
    const at = (i: number) => pts[closed ? (i + n) % n : Math.max(0, Math.min(n - 1, i))]!;
    let length = 0;
    for (let i = 0; i < (closed ? n : n - 1); i++) length += Math.hypot(at(i + 1).x - at(i).x, at(i + 1).z - at(i).z);
    this.length = length;
    this.gap = length / (closed ? n : n - 1);
    for (let i = 0; i < n; i++) this.yaws[i] = Math.atan2(at(i + 1).x - at(i - 1).x, at(i + 1).z - at(i - 1).z);
    const turn = (i: number, j: number) => Math.atan2(Math.sin(this.yaws[j]! - this.yaws[i]!), Math.cos(this.yaws[j]! - this.yaws[i]!));
    const raw = Float32Array.from({ length: n }, (_, i) => {
      const [a, b] = closed ? [(i + n - 1) % n, (i + 1) % n] : [Math.max(0, i - 1), Math.min(n - 1, i + 1)];
      return turn(a, b) / ((closed || (i > 0 && i < n - 1) ? 2 : 1) * this.gap);
    });
    for (let i = 0; i < n; i++) {
      const [a, b] = closed ? [(i + n - 1) % n, (i + 1) % n] : [Math.max(0, i - 1), Math.min(n - 1, i + 1)];
      this.bends[i] = (raw[a]! + 2 * raw[i]! + raw[b]!) / 4;
    }
  }

  /** Which two points `s` lies between, and how far on. */
  private span(s: number): [number, number, number] {
    const { count, gap, length, closed } = this;
    const t = (closed ? ((s % length) + length) % length : Math.max(0, Math.min(length, s))) / gap;
    const i = Math.min(closed ? count - 1 : count - 2, Math.floor(t));
    return [i, (i + 1) % count, t - i];
  }

  at(s: number, out: Point): Point {
    const [i, j, f] = this.span(s);
    out.x = this.xs[i]! + (this.xs[j]! - this.xs[i]!) * f;
    out.z = this.zs[i]! + (this.zs[j]! - this.zs[i]!) * f;
    return out;
  }

  yaw(s: number): number {
    const [i, j, f] = this.span(s);
    const [a, b] = [this.yaws[i]!, this.yaws[j]!];
    return a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * f;
  }

  bend(s: number): number {
    const [i, j, f] = this.span(s);
    return this.bends[i]! + (this.bends[j]! - this.bends[i]!) * f;
  }

  /** Metres along it nearest to a place, within `reach` metres of `s`; everywhere without `s`. */
  nearest(x: number, z: number, s = 0, reach = Infinity): number {
    const { count, gap, length, closed, xs, zs } = this;
    let [best, bd] = [0, Infinity];
    const d = (i: number) => (xs[i]! - x) ** 2 + (zs[i]! - z) ** 2;
    const from = Math.round(s / gap);
    const wide = Math.min(Math.ceil(reach / gap), Math.ceil(count / 2));
    for (let e = -wide; e <= wide; e++) {
      const i = closed ? (((from + e) % count) + count) % count : from + e;
      if (i < 0 || i >= count) continue;
      if (d(i) < bd) [bd, best] = [d(i), i];
    }
    if (reach === Infinity) for (let i = 0; i < count; i++) if (d(i) < bd) [bd, best] = [d(i), i];
    const ahead = (x - xs[best]!) * Math.sin(this.yaws[best]!) + (z - zs[best]!) * Math.cos(this.yaws[best]!);
    const at = best * gap + Math.max(-gap, Math.min(gap, ahead));
    return closed ? ((at % length) + length) % length : Math.max(0, Math.min(length, at));
  }

  /** Metres that a place lies to port of the way at `s`. */
  port(x: number, z: number, s: number): number {
    const p = this.at(s, spare);
    const yaw = this.yaw(s);
    return (x - p.x) * Math.cos(yaw) - (z - p.z) * Math.sin(yaw);
  }
}

/** A point of a way that is being laid out; a fixed one belongs to a berth. */
interface Dot {
  x: number;
  z: number;
  fixed: boolean;
}

/** Metres a point has to keep: less close to a berth. */
function need(p: Dot, berths: readonly Dot[], { room, berth, radius }: Needs): number {
  let near = Infinity;
  for (const o of berths) near = Math.min(near, (o.x - p.x) ** 2 + (o.z - p.z) ** 2);
  return berth + (room - berth) * Math.min(1, Math.max(0, Math.sqrt(near) - radius * 0.5) / (radius * 0.8));
}

const spare: Point = { x: 0, y: 0, z: 0 };
const px = (k: number): number => ((k % SIZE) + 0.5) * STEP - HALF;
const pz = (k: number): number => (Math.floor(k / SIZE) + 0.5) * STEP - HALF;
const wide = (k: number): [number, number] => [((k % WIDE) + 0.5) * STEP * COARSE - HALF, (Math.floor(k / WIDE) + 0.5) * STEP * COARSE - HALF];

/** The nearest place on the chart that can be sailed. */
function open(cost: Float32Array, { x, z }: { x: number; z: number }): number {
  let [best, bd] = [-1, Infinity];
  for (let k = 0; k < cost.length; k++) {
    if (!cost[k]) continue;
    const [a, b] = wide(k);
    const d = (a - x) ** 2 + (b - z) ** 2;
    if (d < bd) [bd, best] = [d, k];
  }
  return best;
}

/** Points `GAP` apart along a chain; those that are fixed stay so. */
function even(pts: readonly Dot[], closed: boolean): Dot[] {
  const n = pts.length;
  const along = [0];
  const last = closed ? n : n - 1;
  for (let i = 0; i < last; i++) along.push(along[i]! + Math.hypot(pts[(i + 1) % n]!.x - pts[i]!.x, pts[(i + 1) % n]!.z - pts[i]!.z));
  const total = along[last]!;
  const count = Math.max(4, Math.round(total / GAP));
  const out: Dot[] = [];
  let j = 0;
  for (let i = 0; i < count + (closed ? 0 : 1); i++) {
    const s = (i / count) * total;
    while (j < last - 1 && along[j + 1]! < s) j++;
    const [a, b] = [pts[j]!, pts[(j + 1) % n]!];
    const f = Math.min(1, (s - along[j]!) / Math.max(1e-6, along[j + 1]! - along[j]!));
    out.push({ x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, fixed: a.fixed && b.fixed });
  }
  return out;
}

/** Distances to the nearest zero, exactly, a row and then a column at a time, after Felzenszwalb and Huttenlocher. */
function spread(free: Float32Array): void {
  const [f, d, v, z] = [new Float64Array(SIZE), new Float64Array(SIZE), new Int32Array(SIZE), new Float64Array(SIZE + 1)];
  const pass = (from: number, stride: number) => {
    for (let q = 0; q < SIZE; q++) f[q] = free[from + q * stride]!;
    let k = 0;
    v[0] = 0;
    z[0] = -Infinity;
    z[1] = Infinity;
    for (let q = 1; q < SIZE; q++) {
      let s = 0;
      for (;;) {
        const p = v[k]!;
        s = (f[q]! + q * q - (f[p]! + p * p)) / (2 * q - 2 * p);
        if (s > z[k]!) break;
        k--;
      }
      v[++k] = q;
      z[k] = s;
      z[k + 1] = Infinity;
    }
    k = 0;
    for (let q = 0; q < SIZE; q++) {
      while (z[k + 1]! < q) k++;
      d[q] = (q - v[k]!) ** 2 + f[v[k]!]!;
    }
    for (let q = 0; q < SIZE; q++) free[from + q * stride] = d[q]!;
  };
  for (let i = 0; i < SIZE; i++) pass(i, SIZE);
  for (let j = 0; j < SIZE; j++) pass(j * SIZE, 1);
  for (let k = 0; k < free.length; k++) free[k] = Math.min(200, Math.sqrt(free[k]!) * STEP);
}
