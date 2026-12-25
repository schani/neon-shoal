import { type Grid, hash } from '../../../../model';
import { leadOf } from './variety';

/** Metres within which nothing people remember may be seen twice: as far as one screen reaches from 150 m away. */
export const SCREEN = 150;

/** A part people remember, such as an emblem, a logo or a greenhouse, and how often a town may show it. */
export interface Landmark {
  /** Tells it from all others. */
  name: string;
  /** How many designs of it there are. */
  kinds: number;
  /** Metres between two of one design. */
  apart?: number;
  /** Metres between any two, whatever their design. */
  clear?: number;
  /** One for a building instead of one for a cell. */
  lots?: true;
  /** Places to a cell or building, such as its edges. */
  slots?: number;
  /** Every place gets one, those of one design as far apart as they can be: for what nobody can do without, such as lamps. */
  always?: true;
}

const known = new WeakMap<Grid, Map<string, Int16Array>>();

/** The design a place shows, or -1: none here. Never changes, whatever is built. */
export function landmarkAt(grid: Grid, cell: number, part: Landmark, slot = 0): number {
  let all = known.get(grid);
  if (!all) known.set(grid, (all = new Map()));
  let kinds = all.get(part.name);
  if (!kinds) all.set(part.name, (kinds = deal(grid, part)));
  return kinds[(part.lots ? leadOf(grid, cell) : cell) * (part.slots ?? 1) + slot]!;
}

function deal(grid: Grid, { name, kinds, apart = SCREEN, clear = 0, lots, slots = 1, always }: Landmark): Int16Array {
  const { cellCount, centers } = grid;
  const salt = [...name].reduce((s, c) => (Math.imul(s, 31) + c.charCodeAt(0)) | 0, 7);
  const dealt = new Int16Array(cellCount * slots).fill(-1);
  // From west to east, so that only a strip around a place needs looking at.
  const places = Array.from({ length: cellCount }, (_, c) => c).filter((c) => !lots || leadOf(grid, c) === c).sort((a, b) => centers[a * 2]! - centers[b * 2]!);
  const [xs, zs] = [0, 1].map((o) => Float32Array.from(places, (c) => centers[c * 2 + o]!)) as [Float32Array, Float32Array];
  const used = new Uint8Array(places.length);
  const reach = 1.5 * Math.max(apart, clear);
  /** Squared metres from each place to the nearest one of a design, and of any; beyond `reach` they do not matter. */
  const near = Array.from({ length: kinds }, () => new Float32Array(places.length).fill(1e9));
  const any = new Float32Array(places.length).fill(1e9);
  const take = (n: number, k: number): void => {
    const cell = places[n]!;
    dealt[cell * slots + ((used[n]!++ + Math.floor(hash(cell, salt, 1) * slots)) % slots)] = k;
    const own = near[k]!;
    for (const step of [1, -1])
      for (let m = n; m >= 0 && m < places.length && Math.abs(xs[m]! - xs[n]!) < reach; m += step) {
        const d = (xs[m]! - xs[n]!) ** 2 + (zs[m]! - zs[n]!) ** 2;
        if (d < own[m]!) own[m] = d;
        if (d < any[m]!) any[m] = d;
      }
  };
  // By turns, each design goes to the closest place that is far enough from its last ones: that leaves room for most.
  const [free, alone] = [apart ** 2, clear ** 2];
  const left = new Set(near.keys());
  for (let round = 0; left.size; round++)
    for (const k of left) {
      const own = near[k]!;
      let best = -1;
      let least = Infinity;
      for (let n = 0; n < places.length; n++) {
        if (own[n]! < free || own[n]! > least || used[n]! >= slots || any[n]! < alone) continue;
        const cost = round ? own[n]! : hash(places[n]!, salt, 2 + k);
        if (cost < least) [best, least] = [n, cost];
      }
      if (best < 0) left.delete(k);
      else take(best, k);
    }
  if (always)
    for (let n = 0; n < places.length; n++)
      while (used[n]! < slots) {
        let best = 0;
        for (let k = 1; k < kinds; k++) if (near[k]![n]! > near[best]![n]!) best = k;
        take(n, best);
      }
  return dealt;
}
