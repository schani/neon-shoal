import { type Grid, hash, roomStyle, type StyleId, type Town } from '../../../../model';

/**
 * What keeps buildings from looking stamped: who belongs to which building, what kind it is, how it divides from
 * bottom to top, and choices that never repeat the storey below or the opening beside them. Everything here is stable
 * under edits elsewhere, and depends on nothing beyond the cells that share a vertex.
 */

/** Rooms of one colour in one cell, storey upon storey, together with a neighbour or two that went up with them. */
export interface Building {
  id: number;
  /** Lowest and highest of its storeys in this cell. */
  from: number;
  to: number;
  /** Which of `n` ≥ 6 kinds it is. Buildings that touch are of different kinds, but for some that share a lot in two colours. */
  family(n: number): number;
  /** Stable 0..1 values. */
  rnd(salt: number): number;
  /** Street front, flank or back, for each edge of this cell. */
  aspects: readonly [Aspect, Aspect, Aspect, Aspect];
  /** The same for any cell of its lot. */
  aspectsAt(cell: number): Building['aspects'];
}
export type Aspect = 'front' | 'side' | 'rear';

/** Tells whether a storey belongs to a district. */
export const inDistrict = (style: StyleId) => (town: Town, cell: number, level: number): boolean => {
  const r = town.get(cell, level);
  return level > 0 && r !== 0 && roomStyle(r) === style;
};

/** Which of the cells next door have a platform, for keys of rooms higher up. */
export const platformsBy = (town: Town, cell: number): number => [0, 1, 2, 3].reduce((a, k) => a * 2 + (town.has(town.neighbor(cell, k), 0) ? 1 : 0), 0);

/** A digest `h` with `v` stirred in, for keys. */
export const stir = (h: number, v: number): number => Math.imul(h ^ (h >>> 15) ^ v, 0x01000193);

/** Whether anything stands higher than `level` next door, edge by edge, for keys of roofs. */
export const towersOver = (town: Town, cell: number, level: number): number =>
  town.has(cell, level + 1) ? 0 : [0, 1, 2, 3].reduce((a, k) => a * 2 + (town.top(town.neighbor(cell, k)) > level ? 1 : 0), 0);

/** Part of a building's height with a rhythm of its own. */
export interface Zone {
  kind: 'base' | 'middle' | 'top';
  /** Counts zones from the bottom; use it as a salt. */
  index: number;
  from: number;
  to: number;
}

/** Something on a wall, in metres of the wall's frame: an opening, or what somebody did to it. */
export interface Piece {
  what: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Cells that go up together: every cell's lead, itself or one of its neighbours. */
interface Lots {
  lead: Int32Array;
  kinds: Map<number, Uint8Array>;
}
const known = new WeakMap<Grid, Lots>();

function lotsOf(grid: Grid): Lots {
  let lots = known.get(grid);
  if (lots) return lots;
  const { cellCount, neighbors } = grid;
  const lead = new Int32Array(cellCount).fill(-1);
  const order = Array.from({ length: cellCount }, (_, c) => c).sort((a, b) => hash(a, 811) - hash(b, 811));
  for (const c of order) {
    if (lead[c]! >= 0) continue;
    lead[c] = c;
    const t = hash(c, 812);
    let more = t < 0.2 ? 0 : t < 0.6 ? 1 : 2;
    const free = [0, 1, 2, 3].filter((k) => neighbors[c * 4 + k]! >= 0 && lead[neighbors[c * 4 + k]!]! < 0);
    // A house grows sideways, along the straightest street it finds.
    const best = (k: number) => straightness(grid, c, k) + 0.35 * hash(c, k, 813);
    let k: number | undefined = free.sort((a, b) => best(b) - best(a))[0];
    while (k !== undefined && more--) {
      lead[neighbors[c * 4 + k]!] = c;
      const across: number = (k + 2) % 4;
      k = free.includes(across) ? across : undefined;
    }
  }
  known.set(grid, (lots = { lead, kinds: new Map() }));
  return lots;
}

/** 0..1: how well the walls of the cell beyond edge k run on from those of this one. */
function straightness(grid: Grid, cell: number, k: number): number {
  const { neighbors, neighborEdges } = grid;
  const [n, e] = [neighbors[cell * 4 + k]!, neighborEdges[cell * 4 + k]!];
  const along = (a: number, b: number): number => {
    const [p, q] = [outward(grid, cell, a), outward(grid, n, b)];
    return p[0] * q[0] + p[1] * q[1] > 0.955 ? 0.5 : 0;
  };
  return along((k + 3) % 4, (e + 1) % 4) + along((k + 1) % 4, (e + 3) % 4);
}

/** Two kinds for every lot, held by its lead, such that no two lots that touch share one. */
function kindsOf(grid: Grid, n: number): Uint8Array {
  const lots = lotsOf(grid);
  const done = lots.kinds.get(n);
  if (done) return done;
  const { cellCount, neighbors, quads, vertCells } = grid;
  // Lots with a wall in common must differ, those that meet at a corner should.
  const [must, near] = [0, 1].map(() => Array.from({ length: cellCount }, () => new Set<number>())) as [Set<number>[], Set<number>[]];
  const link = (sets: Set<number>[], a: number, b: number) => {
    if (a !== b) sets[a]!.add(b), sets[b]!.add(a);
  };
  for (let c = 0; c < cellCount; c++)
    for (let k = 0; k < 4; k++) {
      const o = neighbors[c * 4 + k]!;
      if (o >= 0) link(must, lots.lead[c]!, lots.lead[o]!);
      for (const v of vertCells[quads[c * 4 + k]!]!) link(near, lots.lead[c]!, lots.lead[v]!);
    }
  const kinds = new Uint8Array(cellCount).fill(255);
  const cost = new Float32Array(n);
  const settle = (c: number, round: number): boolean => {
    for (let i = 0; i < n; i++) cost[i] = hash(c, i, n, 814 + round) * 0.9;
    for (const o of must[c]!) if (kinds[o]! < 255) cost[kinds[o]!]! += 40;
    for (const o of near[c]!) if (kinds[o]! < 255) cost[kinds[o]!]! += 1;
    let best = 0;
    for (let i = 1; i < n; i++) if (cost[i]! < cost[best]!) best = i;
    kinds[c] = best;
    return cost[best]! < 40;
  };
  const leads = lots.lead.filter((l, c) => l === c);
  for (const c of leads) settle(c, 0);
  for (let round = 1, wrong = true; wrong && round < 40; round++) {
    wrong = false;
    for (const c of leads) {
      if (![...must[c]!].some((o) => kinds[o] === kinds[c])) continue;
      // Unsettle the quarrel's surroundings now and then, or it may never end.
      if (!settle(c, round)) for (const o of must[c]!) if (kinds[o] === kinds[c] && hash(o, round, 815) < 0.7) settle(o, round);
      wrong = true;
    }
  }
  // Where a kind is left over, every other colour of a lot takes that one: a lot in two colours is two buildings.
  const both = new Uint8Array(cellCount * 2);
  for (const c of leads) both[c * 2] = both[c * 2 + 1] = kinds[c]!;
  for (const c of leads) {
    const free = Array.from({ length: n }, (_, i) => i).filter((i) => i !== kinds[c] && ![...must[c]!].some((o) => both[o * 2] === i || both[o * 2 + 1] === i));
    if (free.length) both[c * 2 + 1] = free[Math.floor(hash(c, n, 816) * free.length)]!;
  }
  lots.kinds.set(n, both);
  return both;
}

/** Cell whose building a cell joins when it has the same colour: itself, or a neighbour. Never changes. */
export const leadOf = (grid: Grid, cell: number): number => lotsOf(grid).lead[cell]!;

/** 0..1 for the building of a cell, far from what those within 20 m get; `k` tells draws apart. */
export function apart(grid: Grid, cell: number, k: number): number {
  const home = leadOf(grid, cell);
  const [i, j] = [Math.round(grid.centers[home * 2]! / 7), Math.round(grid.centers[home * 2 + 1]! / 7)];
  const v = i * 0.7548776662466927 + j * 0.5698402909980532 + k * 0.6180339887498949;
  return v - Math.floor(v);
}

/** The first room of this colour under a room, without a gap or another colour between. */
function footOf(town: Town, cell: number, level: number): number {
  const room = town.get(cell, level);
  while (level > 1 && town.get(cell, level - 1) === room) level--;
  return level;
}

/** The building a room belongs to. */
export function buildingOf(town: Town, cell: number, level: number): Building {
  const { grid } = town;
  const room = town.get(cell, level);
  const from = footOf(town, cell, level);
  let to = level;
  while (level > 0 && town.get(cell, to + 1) === room) to++;
  // Whether or not the lead stands yet, so that a house next door changes nothing here.
  const home = leadOf(grid, cell);
  const rnd = (salt: number): number => hash(home, room, salt, 88);
  const aspectsAt = (c: number) => aspectsOf(grid, c, home, rnd);
  return { id: home * 64 + room, from, to, family: (n) => kindsOf(grid, n)[home * 2 + (room & 1)]!, rnd, aspects: aspectsAt(cell), aspectsAt };
}

/** Outward direction of a cell's edge, xz. */
export function outward({ quads, verts }: Grid, cell: number, edge: number): [number, number] {
  const [a, b] = [quads[cell * 4 + edge]! * 2, quads[cell * 4 + ((edge + 1) % 4)]! * 2];
  const [dx, dz] = [verts[b]! - verts[a]!, verts[b + 1]! - verts[a + 1]!];
  const l = Math.hypot(dx, dz);
  return [dz / l, -dx / l];
}

/** Length of a cell's edge. */
export function edgeLength({ quads, verts }: Grid, cell: number, edge: number): number {
  const [a, b] = [quads[cell * 4 + edge]! * 2, quads[cell * 4 + ((edge + 1) % 4)]! * 2];
  return Math.hypot(verts[b]! - verts[a]!, verts[b + 1]! - verts[a + 1]!);
}

function aspectsOf(grid: Grid, cell: number, home: number, rnd: (salt: number) => number): Building['aspects'] {
  const [fx, fz] = outward(grid, home, Math.floor(rnd(1) * 4));
  // Corner houses have two fronts, some houses in a row have a second one at the back.
  const second = rnd(2) < 0.5 ? 1 : -1;
  return [0, 1, 2, 3].map((k): Aspect => {
    const [x, z] = outward(grid, cell, k);
    const d = x * fx + z * fz;
    if (d > 0.7) return 'front';
    if (d < -0.7) return rnd(3) < 0.35 ? 'side' : 'rear';
    return Math.sign(x * fz - z * fx) === second && rnd(4) < 0.6 ? 'front' : 'side';
  }) as [Aspect, Aspect, Aspect, Aspect];
}

/** The zone a storey lies in: a base, runs of 1 to 6 storeys, a top. Building higher moves the top and nothing else. */
export function zoneOf(b: Pick<Building, 'from' | 'to' | 'rnd'>, level: number): Zone {
  const tall = b.to - b.from + 1;
  const foot = b.from + (b.rnd(20) < 0.35 ? 1 : 0);
  const crown = tall < 3 ? b.to + 1 : b.to - (tall > 4 && b.rnd(21) < 0.4 ? 1 : 0);
  if (level >= crown) return { kind: 'top', index: 9, from: crown, to: b.to };
  if (level <= foot) return { kind: 'base', index: 0, from: b.from, to: Math.min(foot, crown - 1) };
  for (let index = 1, from = foot + 1; ; index++) {
    const to = from + Math.floor(b.rnd(60 + index) ** 1.4 * 6);
    if (level <= to) return { kind: 'middle', index, from, to: Math.min(to, crown - 1) };
    from = to + 1;
  }
}

/**
 * Things that run over several storeys, such as a shaft of windows, a sign or a scaffold: the one that covers this
 * storey, or null. `share` of the height is taken, each `least` to `most` storeys tall.
 */
export function spanOf(b: Building, level: number, salt: number, share: number, least: number, most: number): { from: number; to: number; index: number } | null {
  let from = b.from;
  for (let index = 0; from <= level; index++) {
    const run = least + Math.floor(b.rnd(salt * 40 + index * 2) * (most - least + 1));
    const idle = Math.round((run * (1 - share) * 2 * b.rnd(salt * 40 + index * 2 + 1)) / Math.max(0.05, share));
    const at = index ? from + idle : from + Math.round(idle * b.rnd(salt * 40 + 39));
    if (level < at) return null;
    // A stump at the top is no feature.
    if (level < at + run) return Math.min(at + run - 1, b.to) - at + 1 < least ? null : { from: at, to: Math.min(at + run - 1, b.to), index };
    from = at + run;
  }
  return null;
}

/** The entry of a list for `t` in 0..1. */
export const pick = <T>(list: readonly T[], t: number): T => list[Math.min(list.length - 1, Math.floor(t * list.length))]!;

export type Choices<T> = readonly (readonly [T, number])[];

/** Weighted choice by `t` in 0..1, passing over whatever is in `not` as long as something else is on offer. */
export function choose<T>(choices: Choices<T>, t: number, ...not: readonly unknown[]): T {
  let sum = 0;
  for (const [v, p] of choices) if (!not.includes(v)) sum += p;
  if (sum <= 0) return choices[Math.min(choices.length - 1, Math.floor(t * choices.length))]![0];
  let left = t * sum;
  let last = choices[0]![0];
  for (const [v, p] of choices) {
    if (not.includes(v) || p <= 0) continue;
    last = v;
    if ((left -= p) < 0) break;
  }
  return last;
}

/** One choice for a storey, never that of the storey below. `roll` gives 0..1 for any storey from 1 up. */
export function climb<T>(choices: Choices<T>, level: number, roll: (level: number) => number): T {
  let v = choose(choices, roll(1));
  for (let l = 2; l <= level; l++) v = choose(choices, roll(l), v);
  return v;
}

/** One choice for each of `count` openings of a storey, never that of the opening below nor of the one before it. */
export function weave<T>(choices: Choices<T>, count: number, level: number, roll: (i: number, level: number) => number): T[] {
  let row: T[] = [];
  for (let l = 1; l <= level; l++) {
    const below = row;
    row = [];
    for (let i = 0; i < count; i++) row.push(choose(choices, roll(i, l), below[i], row[i - 1]));
  }
  return row;
}
