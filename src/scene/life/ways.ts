import type { Pavement } from './pavement';
import { BEHIND, KEPT, STATION, type Strides } from './strides';
import type { Walkmesh } from './walkmesh';

const MASK = KEPT - 1;
/** Stations before somebody that stay where they are when more are added, those before the end that are rounded with them, and how often. */
const FIRM = 4;
const ROUNDED = 7;
const PASSES = 7;
/** Of the stations that are kept, those for what lies behind somebody. */
const SPARE = BEHIND + 2;
/** Share by which a lane gives way to the straight line. */
const CUTS = 0.35;
/** Metres kept at the end of a side: from what closes the street beside it, and from an open corner. */
const EDGE = 0.45;
const CORNER = 0.35;
/** Metres to the nearest room from a place that has none. */
const REACH = 1.6;

/** Lays out the ways of people: smooth, round everything that stands there, on their own side of the street. */
export class Ways {
  street!: Pavement;
  /** The end of what was laid out, past the last station. */
  private readonly endX: Float32Array;
  private readonly endZ: Float32Array;
  private readonly points: number[] = [];

  constructor(
    private readonly strides: Strides,
    private readonly mesh: Walkmesh,
  ) {
    this.endX = new Float32Array(strides.rows);
    this.endZ = new Float32Array(strides.rows);
  }

  /** Starts anew where somebody is. */
  begin(i: number): void {
    const { strides } = this;
    strides.clear(i);
    const p = i * KEPT + strides.last[i]!;
    this.endX[i] = strides.bx[p]!;
    this.endZ[i] = strides.bz[p]!;
  }

  /** On through side `e` of a street, and from there through `then`, or -1; `lane`: from the right of it, -1, to the left, 1. `fine`: round what stands there. False if there is no way. */
  through(i: number, e: number, then: number, lane: number, fine: boolean): boolean {
    const { street, mesh } = this;
    const { sx, sz, dx, dz } = street;
    const across = (o: number): [number, number] => {
      const [a, b] = this.margins(o);
      const t = a + (b - a) * (lane * 0.5 + 0.5);
      return [sx[o]! + dx[o]! * t, sz[o]! + dz[o]! * t];
    };
    let [x, z] = across(e);
    if (then >= 0) {
      // Where the straight line to the next one crosses it.
      const [ax, az] = [this.endX[i]!, this.endZ[i]!];
      const [bx, bz] = across(then);
      const [ux, uz] = [bx - ax, bz - az];
      const cross = dx[e]! * uz - dz[e]! * ux;
      if (Math.abs(cross) > 1e-3) {
        const [a, b] = this.margins(e);
        const t = Math.max(a, Math.min(b, ((ax - sx[e]!) * uz - (az - sz[e]!) * ux) / cross));
        x += (sx[e]! + dx[e]! * t - x) * CUTS;
        z += (sz[e]! + dz[e]! * t - z) * CUTS;
      }
    }
    if (fine && mesh.near(x, z, REACH)) [x, z] = [mesh.at.x, mesh.at.z];
    return this.to(i, x, z, fine);
  }

  private margins(e: number): [number, number] {
    const { link, keep, length } = this.street;
    const s = e & ~3;
    const at = (k: number): number => Math.min(0.47, (link[s + (k & 3)]! < 0 ? keep[s + (k & 3)]! + EDGE : CORNER) / length[e]!);
    return [at((e & 3) + 3), 1 - at((e & 3) + 1)];
  }

  /** On to a place. */
  to(i: number, x: number, z: number, fine: boolean): boolean {
    const { points } = this;
    points.length = 0;
    const [ax, az] = [this.endX[i]!, this.endZ[i]!];
    if (fine && this.mesh.clear(ax, az, x, z) < 0.999) {
      const way = this.mesh.way(ax, az, x, z);
      if (!way) return false;
      points.push(...way);
    } else points.push(x, z);
    this.thread(i, fine);
    return true;
  }

  /** On to a place where the way ends, even where nobody walks: beside a wall, in a door. */
  finish(i: number, x: number, z: number, yaw: number, fine: boolean): boolean {
    if (!this.to(i, x, z, fine)) return false;
    const { strides } = this;
    const { last, bx, bz } = strides;
    const p = i * KEPT + (last[i]! & MASK);
    // The last station is the place itself.
    if (last[i]! < 1 || Math.hypot(bx[p]! - x, bz[p]! - z) > 0.3) strides.station(i, ++last[i]!, x, z);
    else strides.station(i, last[i]!, x, z);
    strides.ends[i] = 1;
    strides.face[i] = yaw;
    return true;
  }

  /** Moves what lies before somebody out of the way of things, by as much as `from` says. */
  skirt(i: number, from: (x: number, z: number) => readonly [number, number]): void {
    const { bx, bz, last, done, ends } = this.strides;
    for (let k = Math.floor(done[i]!) + 2; k <= last[i]! - ends[i]!; k++) {
      const p = i * KEPT + (k & MASK);
      const [x, z] = from(bx[p]!, bz[p]!);
      [bx[p], bz[p]] = [bx[p]! + x, bz[p]! + z];
    }
    for (let k = Math.floor(done[i]!) + 2; k <= last[i]!; k++) this.strides.settle(i, k);
  }

  /** Lays out what is left of a way once more, for somebody who comes into view or whose street has changed. False if there is no way. */
  mend(i: number): boolean {
    const { strides, mesh, points } = this;
    const { bx, bz, last, done, ends, face } = strides;
    const [first, end] = [Math.floor(done[i]!) + 1, last[i]!];
    const rest: number[] = [];
    for (let k = first; k <= end; k++) rest.push(bx[i * KEPT + (k & MASK)]!, bz[i * KEPT + (k & MASK)]!);
    const [ended, yaw] = [ends[i], face[i]!];
    const [endX, endZ] = [this.endX[i]!, this.endZ[i]!];
    if (!ended) rest.push(endX, endZ);
    if (!mesh.near(strides.x[i]!, strides.z[i]!, REACH)) return false;
    let [ax, az] = [mesh.at.x, mesh.at.z];
    this.begin(i);
    points.length = 0;
    for (let k = 0; k < rest.length; k += 2) {
      if (!mesh.near(rest[k]!, rest[k + 1]!, REACH)) return false;
      const [x, z] = [mesh.at.x, mesh.at.z];
      if (mesh.clear(ax, az, x, z) < 0.999) {
        const way = mesh.way(ax, az, x, z);
        if (!way) return false;
        points.push(...way);
      } else points.push(x, z);
      [ax, az] = [x, z];
    }
    this.thread(i, true);
    if (ended) {
      strides.station(i, ++last[i]!, rest.at(-2)!, rest.at(-1)!);
      ends[i] = 1;
      face[i] = yaw;
    }
    return true;
  }

  /** Puts stations along `points`, evenly, and rounds the corners. */
  private thread(i: number, fine: boolean): void {
    const { strides, points } = this;
    const { bx, bz, last, done } = strides;
    const before = last[i]!;
    let p = i * KEPT + (before & MASK);
    let [ax, az] = [bx[p]!, bz[p]!];
    let gone = 0;
    const line = [this.endX[i]!, this.endZ[i]!, ...points];
    for (let k = 0; k < line.length; k += 2) {
      const [x, z] = [line[k]!, line[k + 1]!];
      let l = Math.hypot(x - ax, z - az);
      while (gone + l >= STATION) {
        // So much is kept at most: whatever is further is laid out later.
        const f = (STATION - gone) / l;
        [ax, az] = [ax + (x - ax) * f, az + (z - az) * f];
        if (last[i]! - Math.floor(done[i]!) < KEPT - SPARE) strides.station(i, ++last[i]!, ax, az);
        l = Math.hypot(x - ax, z - az);
        gone = 0;
      }
      gone += l;
      [ax, az] = [x, z];
    }
    [this.endX[i], this.endZ[i]] = [line.at(-2)!, line.at(-1)!];
    if (last[i] === before) return;
    // The way begins at their feet, and is firm just before them.
    const from = Math.max(before > 1 ? Math.floor(done[i]!) + FIRM : before + 1, before - ROUNDED);
    for (let pass = 0; pass < PASSES; pass++)
      for (let k = from; k < last[i]!; k++) {
        p = i * KEPT + (k & MASK);
        const [a, b] = [i * KEPT + ((k - 1) & MASK), i * KEPT + ((k + 1) & MASK)];
        bx[p] = bx[p]! / 2 + (bx[a]! + bx[b]!) / 4;
        bz[p] = bz[p]! / 2 + (bz[a]! + bz[b]!) / 4;
      }
    for (let k = from; k <= last[i]!; k++) {
      p = i * KEPT + (k & MASK);
      strides.low[p] = strides.high[p] = NaN;
      if (fine && this.mesh.near(bx[p]!, bz[p]!, REACH)) [bx[p], bz[p]] = [this.mesh.at.x, this.mesh.at.z];
    }
    for (let k = from; k <= last[i]!; k++) strides.settle(i, k);
  }
}
