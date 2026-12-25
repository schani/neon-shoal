import type { Rng } from '../../model';
import type { Pavement } from './pavement';

/** Places tried along each side that is crossed, as shares of its length. */
const TRIES = [0.26, 0.38, 0.5, 0.62, 0.74];
/** Metres between samples, and streets looked at to either side of the first. */
const STEP = 0.4;
const REACH = 90;
/** Metres kept from a camera at eye level, and what passing nearer than twice that costs. */
const BERTH = 1.1;
const SHY = 14;
/** What passing somebody who stays there costs, against a metre of the way. */
const DETOUR = 4;

/** A smooth way through the streets, evenly sampled. */
export class Trail {
  readonly length: number;
  constructor(readonly x: Float32Array, readonly z: Float32Array) {
    this.length = (x.length - 1) * STEP;
  }

  at(s: number): { x: number; z: number; yaw: number } {
    const { x, z } = this;
    const t = Math.max(0, Math.min(x.length - 1.001, s / STEP));
    const i = Math.floor(t);
    const f = t - i;
    const mix = (a: Float32Array, k: number): number => a[k]! + (a[k + 1]! - a[k]!) * f;
    const slope = (a: Float32Array): number => {
      const by = (k: number): number => a[Math.min(a.length - 1, k + 2)]! - a[Math.max(0, k - 1)]!;
      return by(i) * (1 - f) + by(Math.min(i + 1, a.length - 2)) * f;
    };
    return { x: mix(x, i), z: mix(z, i), yaw: Math.atan2(slope(x), slope(z)) };
  }
}

/** What is on the ground: half the width needed, and how many people stay where they are about a place. */
export interface Footing {
  gap: number;
  still(x: number, z: number): number;
}

/** Out of sight, through street `via`, and out of sight again on another side, or null. Without `footing` it flies over what stands there. */
export function trailBy(street: Pavement, via: number, hidden: (s: number) => boolean, rng: Rng, footing: Footing | null, eye: { x: number; z: number } | null): Trail | null {
  const { link, count } = street;
  const from = new Int32Array(count).fill(-1);
  const arm = new Int8Array(count).fill(-1);
  const ends = [-1, -1, -1, -1];
  const queue = [via];
  from[via] = via;
  for (let q = 0; q < queue.length && q < REACH; q++) {
    const s = queue[q]!;
    if (s !== via && hidden(s)) {
      if (ends[arm[s]!]! < 0) ends[arm[s]!] = s;
      continue;
    }
    for (let k = 0; k < 4; k++) {
      const n = link[s * 4 + k]!;
      if (n < 0 || from[n]! >= 0) continue;
      from[n] = s;
      arm[n] = s === via ? k : arm[s]!;
      queue.push(n);
    }
  }
  const out = ends.filter((s) => s >= 0);
  if (out.length < 2) return null;
  const pick = (): number => out.splice(rng.int(out.length), 1)[0]!;
  const back = (s: number): number[] => (s === via ? [via] : [s, ...back(from[s]!)]);
  const [a, b] = [pick(), pick()];
  return lay(street, [...back(a), ...back(b).reverse().slice(1)], footing, eye);
}

/** The shortest clear way from street to street, its corners rounded; null if something blocks it. */
function lay(street: Pavement, cells: readonly number[], footing: Footing | null, eye: { x: number; z: number } | null): Trail | null {
  const { link, sx, sz, dx, dz } = street;
  const middle = (s: number): readonly [number, number] => [0, 1].map((o) => [0, 1, 2, 3].reduce((m, k) => m + (o ? sz : sx)[s * 4 + k]!, 0) / 4) as [number, number];
  const gates = cells.slice(1).map((n, i) => {
    const e = [0, 1, 2, 3].map((k) => cells[i]! * 4 + k).find((o) => link[o] === n)!;
    return TRIES.map((t) => [sx[e]! + dx[e]! * t, sz[e]! + dz[e]! * t] as const);
  });
  const rows = [[middle(cells[0]!)], ...gates, [middle(cells.at(-1)!)]];
  const cost = (s: number, [ax, az]: readonly [number, number], [bx, bz]: readonly [number, number]): number => {
    const l = Math.hypot(bx - ax, bz - az);
    let sum = l;
    for (let t = 0.4; t < l - 0.3; t += STEP) {
      const [x, z] = [ax + ((bx - ax) * t) / l, az + ((bz - az) * t) / l];
      if (footing && !street.free(s, x, z, footing.gap)) return Infinity;
      if (footing) sum += footing.still(x, z) * DETOUR * STEP;
      const d = eye ? Math.hypot(x - eye.x, z - eye.z) : Infinity;
      if (d < BERTH) return Infinity;
      if (d < BERTH * 2) sum += SHY * (2 - d / BERTH) * STEP;
    }
    return sum;
  };
  let sums = [0];
  const picks: number[][] = [];
  for (let i = 1; i < rows.length; i++) {
    const pick: number[] = [];
    sums = rows[i]!.map((to, j) => {
      const all = rows[i - 1]!.map((at, k) => sums[k]! + cost(cells[i - 1]!, at, to));
      pick[j] = all.indexOf(Math.min(...all));
      return all[pick[j]!]!;
    });
    picks.push(pick);
  }
  if (!Number.isFinite(sums[0]!)) return null;
  const way: (readonly [number, number])[] = [];
  for (let i = rows.length - 1, j = 0; i >= 0; i--) {
    way.unshift(rows[i]![j]!);
    if (i) j = picks[i - 1]![j]!;
  }
  return new Trail(...even(way));
}

/** Evenly sampled, then smoothed. */
function even(way: readonly (readonly [number, number])[]): [Float32Array, Float32Array] {
  let points: [number, number][] = [];
  let left = 0;
  way.slice(1).forEach(([bx, bz], i) => {
    const [ax, az] = way[i]!;
    const l = Math.hypot(bx - ax, bz - az);
    for (; left < l; left += STEP) points.push([ax + ((bx - ax) * left) / l, az + ((bz - az) * left) / l]);
    left -= l;
  });
  for (let pass = 0; pass < 14; pass++) points = points.map((p, i) => (i && i < points.length - 1 ? ([0, 1].map((o) => p[o]! / 2 + (points[i - 1]![o]! + points[i + 1]![o]!) / 4) as [number, number]) : p));
  return [Float32Array.from(points, (p) => p[0]), Float32Array.from(points, (p) => p[1])];
}
