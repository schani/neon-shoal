import { Mat, type MeshWriter } from '../../../../engine';
import { DECK_Y, hash, type StyleId, WALL_INSET } from '../../../../model';
import type { DeckCtx } from '../../context';
import { area, discs, type Footing, footingOf, type Lie } from '../../floor';
import { AISLE, LANE, type Rim } from '../../streetPlan';
import { type Character, characterAt, stretchAt } from './character';
import { clustersOf } from './clutter';
import { LACQUERS } from './colors';
import { edgeIn } from './frames';
import { blocked, facing, ring } from './gather';
import { kerbItemsOf } from './kerbItems';
import { downlight, HALOGEN, LED } from './lamps';
import type { Paving } from './paving';
import { posts } from './posts';
import { quayUse } from './quay';
import { harbourLight, leftBehind, quayside } from './quayEdge';
import { pitchesOf, type Side, STALL, stall } from './stalls';

/** Districts with scooters at the kerb, and with street sweepers. */
const PARKED = new Set<StyleId>([0, 1, 5]);
const TIDY = new Set<StyleId>([2]);
/** A deck with this many models on it gets nothing more at its kerbs and in its joints. */
const FULL = 16;

/** How much of everything a street has: shares of the corners, quays, kerbs and middles of squares that are taken, stalls, scooters, works, sheets of litter. */
interface Fill {
  corner: number;
  quay: number;
  kerb: number;
  square: number;
  stall: number;
  scooter: number;
  works: number;
  litter: number;
}
const FILL: Record<Character | 'avenue' | 'passage', Fill> = {
  living: { corner: 0.8, quay: 0.65, kerb: 0.45, square: 0.8, stall: 0.2, scooter: 0.38, works: 0.03, litter: 3 },
  market: { corner: 0.95, quay: 0.8, kerb: 0.75, square: 0.92, stall: 0.95, scooter: 0.24, works: 0, litter: 6 },
  service: { corner: 0.92, quay: 0.5, kerb: 0.6, square: 0.6, stall: 0.05, scooter: 0.2, works: 0.08, litter: 5 },
  wide: { corner: 0.5, quay: 0.45, kerb: 0.3, square: 0.8, stall: 0.15, scooter: 0.1, works: 0.05, litter: 1 },
  /** The centre keeps a row of things along its kerbs. */
  avenue: { corner: 0.9, quay: 0.8, kerb: 0.95, square: 0.85, stall: 0.12, scooter: 0, works: 0.03, litter: 0 },
  passage: { corner: 0.95, quay: 0.3, kerb: 0.85, square: 0, stall: 0.3, scooter: 0.45, works: 0, litter: 4 },
};

/** Shares and sheets for a street where fewer people live. */
const thinned = (fill: Fill, by: number): Fill => Object.fromEntries(Object.entries(fill).map(([k, v]) => [k, v * by])) as unknown as Fill;

/** Lamp posts and bollards round the corner of a street. */
const POSTS = 0.3;
/** Width of the way past what stands on a dock where nobody lives. */
const PATH = 1.8;
/** Two things round one corner may reach out this far together. */
const TURN = 2.6;

/** Shares out the street among its sides, so that a lane stays free and nothing stands in anything else. Distances count from the edge of the cell. */
class Width {
  /** Free metres in front of each side. */
  private readonly free: number[];
  private readonly used = [0, 0, 0, 0];
  private readonly lines: { x: number; z: number; dx: number; dz: number }[];
  private readonly aisles;

  constructor(private readonly c: DeckCtx, private readonly p: Paving) {
    this.lines = [0, 1, 2, 3].map((k) => {
      const [x, z, bx, bz] = [k, (k + 1) & 3].flatMap((i) => [c.foot[i * 2]!, c.foot[i * 2 + 1]!]) as [number, number, number, number];
      const l = Math.hypot(bx - x, bz - z) || 1;
      return { x, z, dx: (bx - x) / l, dz: (bz - z) / l };
    });
    this.aisles = p.plan.aisles();
    const lamps = [0, 1, 2, 3].flatMap((k) => (c.lamps[k] && p.plan.post(k)) || []);
    this.free = [0, 1, 2, 3].map((k) => {
      const corners = [2, 3].map((i) => (k + i) & 3).filter((j) => p.plan.bound[j]).map((j) => this.depth(k, c.foot[j * 2]!, c.foot[j * 2 + 1]!) + (p.plan.wall(j) ? WALL_INSET : 0));
      const beyond = lamps.map((q) => this.depth(k, q.x, q.z) - 0.15).filter((d) => d > LANE);
      return Math.min(...corners, ...beyond);
    });
  }

  /** Nothing big stands here. */
  get calm(): boolean {
    return Math.max(...this.used) < 1.3;
  }

  /** Metres from the line of side k. */
  depth(k: number, x: number, z: number): number {
    const s = this.lines[k]!;
    return s.dx * (z - s.z) - s.dz * (x - s.x);
  }

  /** Metres along that line. */
  along(k: number, x: number, z: number): number {
    const s = this.lines[k]!;
    return s.dx * (x - s.x) + s.dz * (z - s.z);
  }

  /** At x along side k and z out from its line. */
  at(k: number, x: number, z: number): Lie {
    const s = this.lines[k]!;
    return { x: s.x + s.dx * x - s.dz * z, z: s.z + s.dz * x + s.dx * z, dx: s.dx, dz: s.dz };
  }

  /**
   * Whether there is room on side k, `reach` out from its line, between `x0` and `x1` along it, for something that covers `f`: not if
   * that would close the lane or if it cannot stand there. See `Floor.free` for `beforeDoors`; in a `lonely` place a narrow way round is enough.
   */
  fits(k: number, reach: number, x0: number, x1: number, f: () => Footing, at: Lie, beforeDoors = false, lonely = false): boolean {
    const { x, z, dx, dz } = this.lines[k]!;
    const o = (k + 2) & 3;
    const joined = this.c.edges[o] === 'joined';
    const lane = lonely ? PATH : LANE;
    if (this.free[k]! < reach + lane + (joined ? POSTS : this.used[o]!)) return false;
    if (!lonely && [1, 3].some((e) => this.used[(k + e) & 3]! + reach > TURN)) return false;
    const ahead = [x0, (x0 + x1) / 2, x1].map((u) => this.p.plan.across(x + dx * u - dz * reach, z + dz * u + dx * reach, -dz, dx));
    if (Math.min(...ahead) < lane + (joined ? 0 : this.used[o]!)) return false;
    return (lonely || !this.closes(k, reach, x0, x1)) && this.p.floor.free(f(), at, beforeDoors);
  }

  /** Take that room, if there is any. */
  take(k: number, reach: number, x0: number, x1: number, f: () => Footing, at: Lie): boolean {
    if (!this.fits(k, reach, x0, x1, f, at)) return false;
    this.stand(k, reach, f(), at);
    return true;
  }

  stand(k: number, reach: number, f: Footing, at: Lie): void {
    this.p.floor.add(f, at);
    this.used[k] = Math.max(this.used[k]!, reach);
  }

  /** Hang something on the wall of side k that stands out of it as far as `f` goes. */
  put(k: number, f: Footing, x: number): boolean {
    return this.p.floor.put(f, this.at(k, x, 0));
  }

  /** Whether that would stand in the middle of the way. Of the two ways over a square the one along side k is enough. */
  private closes(k: number, reach: number, x0: number, x1: number): boolean {
    const square = this.c.edges.every((e) => e === 'joined');
    return this.aisles.some((a) => {
      if (square && (a.side & 1) === (k & 1)) return false;
      const [u0, d0, u1, d1] = [this.along(k, a.x0, a.z0), this.depth(k, a.x0, a.z0), this.along(k, a.x1, a.z1), this.depth(k, a.x1, a.z1)];
      for (let t = 0; t <= 1; t += 1 / 16) {
        const [u, d] = [u0 + (u1 - u0) * t, d0 + (d1 - d0) * t];
        if (Math.hypot(Math.max(x0 - u, 0, u - x1), Math.max(0, d - reach)) < AISLE) return true;
      }
      return false;
    });
  }
}

/** What stands on a street, and where that is. */
export function furnish(w: MeshWriter, c: DeckCtx, p: Paving): void {
  equip(w, c, p);
  const blocks = w.anchors.filter((a) => a.kind === 'block');
  const f = p.floor.standing;
  const rest = f.filter((_, i) => !blocks.some((b) => Math.hypot(b.x - f[i & ~1]!, b.z - f[i | 1]!) < b.size + 0.1));
  w.frame(0, DECK_Y, 0);
  for (const { x, z, size } of discs(rest)) w.anchor('solid', x, 0, z, size);
}

/** Rails and moorings at the water, lamps, and the things people leave there. */
function equip(w: MeshWriter, c: DeckCtx, p: Paving): void {
  for (let k = 0; k < 4; k++) if (c.edges[k] === 'open') quayside(w, c, k);
  for (const { kind, x, z, size } of w.anchors) if (kind === 'block') p.floor.add(area(x - size, z - size, x + size, z + size));
  posts(w, c, p);
  if (c.reserved) return;
  const character = characterAt(c.style, c.cx, c.cz);
  const usual = FILL[c.covered && c.headroom < 9 ? 'passage' : c.style === 2 && (character === 'wide' || character === 'living') ? 'avenue' : character];
  const fill = c.lived < 1 ? thinned(usual, c.lived) : usual;
  const width = new Width(c, p);
  const sold = (c.lived < 0.5 ? dock(w, c, width) : null) ?? trade(w, c, width, fill);
  for (let k = 0; k < 4; k++) if (c.edges[k] === 'open' && k !== sold) leftBehind(w, c, k);
  const taken = sold ?? works(w, c, p, width, fill);
  for (let k = 0; k < 4; k++) {
    if (c.edges[k] === 'open') place(w, c, k, width, fill, k === sold);
    else if (c.edges[k] === 'abuts') atWall(w, c, k, width, fill, k === sold);
  }
  if (c.edges.every((e) => e === 'joined')) island(w, c, p.plan.bound, width, fill);
  harbourLight(w, c);
  kerbside(w, c, p, width, fill, taken);
  litter(p, c, fill);
}

/** Metres from the edge of a dock to what stands on it: behind the railing, or behind what boats tie up to. */
const [EDGE, BERTH] = [0.4, 0.95];

/** One thing that the dock is for, by the water where there is room. Returns the side it took. */
function dock(w: MeshWriter, c: DeckCtx, width: Width): number | null {
  if (c.covered) return null;
  const first = Math.floor(c.crnd(1499) * 4);
  const square = c.edges.every((e) => e === 'joined');
  // Never where somebody comes ashore; on a square in the middle of the platform.
  const sides = [0, 1, 2, 3].map((i) => (first + i) & 3).filter((k) => (c.edges[k] === 'open' ? !['steps', 'ladder'].includes(quayUse(c, k)) : square));
  for (const kind of clustersOf(c.town.grid, c.style).dock(c.cell)) {
    const draw = (v: MeshWriter) => kind.draw(v, (i) => c.crnd(1500 + i));
    let f: Footing | undefined;
    const covers = () => (f ??= footingOf(w, draw));
    for (const k of sides) {
      const z = ['mooring', 'tyres', 'piles'].includes(quayUse(c, k)) ? BERTH : EDGE;
      const l = edgeIn(w, c.foot, k, DECK_Y);
      const x = [0.5, 0.25, 0.75, 0, 1].map((t) => 0.15 + (l - 0.3 - kind.wide) * t).find((x) => l > kind.wide + 0.3 && width.fits(k, z + kind.deep, x, x + kind.wide, covers, width.at(k, x, z), false, !c.lived));
      if (x === undefined) continue;
      width.stand(k, z + kind.deep, covers(), width.at(k, x, z));
      w.translate(x, 0, z);
      blocked(w, 0, 0, kind.wide, kind.deep);
      draw(w);
      return k;
    }
  }
  return null;
}

/** How far something moves off a wall whose pipes, signs or tubs are in its way. */
const OFF = [0.1, 0.3];
const spots = (xs: readonly number[], zs: readonly number[]): [number, number][] => zs.flatMap((z) => xs.map((x): [number, number] => [x, z]));

/** A stall with its back to a wall or to the water. Returns the side it took. */
function trade(w: MeshWriter, c: DeckCtx, width: Width, fill: Fill): number | null {
  if (c.crnd(240) > fill.stall || (c.covered && c.headroom < 3)) return null;
  const sides = (c.crnd(244) < 0.5 ? [1, -1, 0] : [-1, 1, 0]).map((side) => {
    const draw = (v: MeshWriter) => stall(v, pitchesOf(c.town.grid, c.style)[c.cell]!, c.crnd(243), side as Side);
    let f: Footing | undefined;
    return { draw, covers: () => (f ??= footingOf(w, draw)) };
  });
  const bare = sides[2]!;
  // Streets are not straight: where there is no room at one end there may be at the other.
  const ends = Array.from({ length: 33 }, (_, i) => i / 32).sort((a, b) => Math.abs(a - c.crnd(242)) - Math.abs(b - c.crnd(242)));
  // A house without a free stretch of wall may get a stall before its door.
  for (let i = 0; i < 8; i++) {
    const k = (Math.floor(c.crnd(241) * 4) + i) & 3;
    if (c.edges[k] === 'joined' || (c.edges[k] === 'open' && quayUse(c, k) === 'steps')) continue;
    const l = edgeIn(w, c.foot, k, DECK_Y);
    if (l < STALL.wide + 0.4) continue;
    const places = spots(ends.map((t) => t * l), c.edges[k] === 'open' ? [0.3] : [-0.1, 0, 0.1, 0.2, 0.3]);
    const fits = (covers: () => Footing) => ([x, z]: readonly [number, number]) => width.fits(k, z + STALL.deep, x - STALL.wide / 2, x + STALL.wide / 2, covers, width.at(k, x, z), i > 3);
    // Where there is no room without crates there is none with them.
    if (!places.some(fits(bare.covers))) continue;
    for (const { draw, covers } of sides) {
      const at = places.find(fits(covers));
      if (!at) continue;
      width.stand(k, at[1] + STALL.deep, covers(), width.at(k, ...at));
      draw(w.translate(at[0], 0, at[1]));
      return k;
    }
  }
  return null;
}

/** Out on a square: a stall, or something to sit on. */
function island(w: MeshWriter, c: DeckCtx, bound: readonly boolean[], width: Width, fill: Fill): void {
  if (c.crnd(250) > fill.square || c.covered) return;
  // Rows run the same way over the whole square, with an aisle in front of each.
  const row = stretchAt(c.cx, c.cz, 40, 12) * Math.PI;
  const turned = (k: number) => Math.abs(Math.cos(row) * (c.foot[((k + 1) & 3) * 2]! - c.foot[k * 2]!) + Math.sin(row) * (c.foot[((k + 1) & 3) * 2 + 1]! - c.foot[k * 2 + 1]!));
  // Of the corners of the cell it hugs the one that comes first, as its neighbours do with theirs: no way between two is closed at both ends.
  const rank = [0, 1, 2, 3].map((i) => (bound[i] ? 0 : 1) + hash(c.town.grid.quads[c.cell * 4 + i]!, 7, 815));
  const corner = rank.indexOf(Math.min(...rank));
  const sides = [corner, (corner + 3) & 3];
  if ((corner & 1) !== (turned(0) > turned(1) ? 0 : 1)) sides.reverse();
  /** Draw something with its middle at x = 0, along the row or, if there is no room, across it. */
  const stand = (wide: number, deep: number, back: number, draw: (v: MeshWriter) => void): boolean =>
    sides.some((k) => {
      const l = edgeIn(w, c.foot, k, DECK_Y);
      const x = k === corner ? 0.05 : l - wide - 0.05;
      if (l < wide + LANE + (rank[k]! < 1 && rank[(k + 1) & 3]! < 1 ? 0.5 : 0) || !width.take(k, 0.12 + deep, x, x + wide, () => footingOf(w, draw), width.at(k, x + wide / 2, back))) return false;
      draw(w.translate(x + wide / 2, 0, back));
      return true;
    });
  const rnd = (i: number) => c.crnd(1300 + i);
  if (c.crnd(253) < fill.stall + 0.5 && stand(STALL.wide, STALL.deep, 0.12, (v) => stall(v, pitchesOf(c.town.grid, c.style)[c.cell]!, c.crnd(243), 0))) return;
  const kind = clustersOf(c.town.grid, c.style).place(c.town.grid.quads[c.cell * 4]!);
  if (
    kind &&
    stand(kind.wide, kind.deep, 0.12, (v) => {
      v.translate(-kind.wide / 2, 0, 0);
      blocked(v, 0, 0, kind.wide, kind.deep);
      kind.draw(v, rnd);
    })
  )
    return;
  if (fill !== FILL.avenue) return;
  const { half, draw } = kerbItemsOf(c.town.grid, c.style)(c.cell, 0);
  stand(half * 2, 0.5, 0.37, (v) => {
    blocked(v, -half, -0.22, half, 0.22);
    draw(v, rnd);
  });
}

/** What an ashtray covers. */
const TIN = area(-0.1, 0, 0.1, 0.1);

/** Dead corners between two houses fill up; along the rest of a wall people stand about. */
function atWall(w: MeshWriter, c: DeckCtx, k: number, width: Width, fill: Fill, sold: boolean): void {
  if (sold) return;
  const { quads } = c.town.grid;
  const l = edgeIn(w, c.foot, k, DECK_Y);
  const kind = c.edges[(k + 3) & 3] === 'abuts' && c.frnd(k, 160) < fill.corner ? clustersOf(c.town.grid, c.style).corner(quads[c.cell * 4 + k]!) : null;
  const draw = (v: MeshWriter) => kind?.draw(v, (i) => c.frnd(k, 1000 + i));
  let f: Footing | undefined;
  const at = kind && spots([0.05, 0.4, 0.8].filter((x) => l > x + kind.wide + 1.15), [-0.18, ...OFF]).find(([x, z]) => width.take(k, z + kind.deep, x, x + kind.wide, () => (f ??= footingOf(w, draw)), width.at(k, x, z)));
  if (at) {
    w.push().translate(at[0], 0, at[1]);
    blocked(w, 0, 0, kind.wide, kind.deep);
    draw(w);
    w.pop();
  }
  const from = at ? at[0] + kind.wide + 0.45 : l * 0.3;
  if (c.covered) for (const t of [0.1, 0.75]) w.anchor('shelter', from + (l - 0.9 - from) * t, 0, 0.1);
  else if (c.frnd(k, 162) < 0.4) w.anchor('lean', from + (l - 0.9 - from) * c.frnd(k, 163), 0, 0.02);
  else if (c.frnd(k, 162) < 0.52) facing(w, 'drop', from + (l - 0.9 - from) * c.frnd(k, 163), 0.45);
  else if (c.style === 2 && c.frnd(k, 162) < 0.68) w.anchor('guard', from + (l - 0.9 - from) * c.frnd(k, 163), 0, 0.15);
  else if (c.frnd(k, 162) < 0.7 && l - from > 1.4) {
    const x = from + 0.5 + (l - from - 1.4) * c.frnd(k, 163);
    // Butts go into a tin on the wall.
    if (width.put(k, TIN, x)) w.stream('detail').surface(Mat.metal, 0x7d8284, { wear: 1 }).box(x - 0.07, 1.02, -WALL_INSET, x + 0.07, 1.24, 0.07 - WALL_INSET, 'k').decal('grime', x - 0.12, 0.6, x + 0.12, 1.05, 0.003 - WALL_INSET, { seed: c.frnd(k, 164), opacity: 0.7 });
    ring(w, 'smokers', x, -0.25, 0.7, 2 + Math.floor(c.frnd(k, 164) * 1.5), c.frnd(k, 165));
  }
}

/** Benches, carts and tables along the water, clear of the railing, and people looking out over it. */
function place(w: MeshWriter, c: DeckCtx, k: number, width: Width, fill: Fill, sold: boolean): void {
  if (sold || (c.covered && c.headroom < 3)) return;
  const l = edgeIn(w, c.foot, k, DECK_Y);
  const kind = c.frnd(k, 170) < fill.quay && quayUse(c, k) !== 'steps' ? clustersOf(c.town.grid, c.style).place(c.town.grid.quads[c.cell * 4 + k]!) : null;
  const x = kind ? l * 0.5 - kind.wide / 2 + (c.frnd(k, 172) - 0.5) * (l - kind.wide - 1.2) : 0;
  const draw = (v: MeshWriter) => kind?.draw(v, (i) => c.frnd(k, 1300 + i));
  if (!kind || l < kind.wide + 1.4 || !width.take(k, 0.85 + kind.deep, x, x + kind.wide, () => footingOf(w, draw), width.at(k, x, 0.85))) {
    for (let i = 0; i < 3; i++) if (c.frnd(k, 173 + i) < 0.7 * c.lived) facing(w, 'lean', l * (0.2 + i * 0.3 + c.frnd(k, 176 + i) * 0.1), 0.5);
    return;
  }
  // Someone sitting here looks across the lane or out to sea.
  w.translate(x, 0, 0.85);
  blocked(w, 0, 0, kind.wide, kind.deep);
  draw(w);
}

/** Kinds of bollard, one to a stretch of street: height, radius, material, tint, and whether a band runs round it, or a lamp. */
const BOLLARD_KINDS = [
  [0.9, 0.055, Mat.steel, 0xa9adb0, true],
  [0.7, 0.13, Mat.concrete, 0x8a8880, false],
  [0.95, 0.07, Mat.chippedPaint, 0x2f3437, true],
  [0.8, 0.05, Mat.plastic, 0xb0602c, true],
  [1, 0.045, Mat.chippedPaint, 0x9a8436, false],
  [0.88, 0.06, Mat.metal, 0x24272a, 'lamp'],
  [0.6, 0.085, Mat.steel, 0xa9adb0, 'lamp'],
] as const;
/** What one covers, with room for a leg beside it. */
const BOLLARD = area(-0.3, -0.3, 0.3, 0.3);
/** Those of districts with cars worth keeping off the pavement. */
const BOLLARDS: Partial<Record<StyleId, readonly number[]>> = { 0: [0, 1, 2, 3, 4], 2: [5, 0, 6], 5: [0, 1, 2, 3, 4] };

/** Bollards where cars might mount a corner; one thing or another beside the kerb; scooters left in the gutter. */
function kerbside(w: MeshWriter, c: DeckCtx, p: Paving, width: Width, fill: Fill, taken: number | null): void {
  const { plan } = p;
  if (plan.square) return;
  plan.kerbs().forEach(({ points, closed }, n) => {
    if (closed) return;
    const s = c.crnd(180 + points[0]!.side);
    const round = points.every((r) => r.side < 0 || plan.sides[r.side] === 'joined');
    if (round && width.calm && s < 0.6) bollards(w, c, p, points);
    const run = points.filter((r) => r.side >= 0 && plan.sides[r.side] === 'wall' && r.side !== taken);
    if (run.length < 3) return;
    const row = fill.kerb > 0.9 ? 2 : 1;
    for (let j = 0; j < row; j++) {
      const t = c.crnd(j ? 260 + n : 182 + n);
      if (t >= fill.kerb || w.props.length >= FULL) continue;
      const { half, draw } = kerbItemsOf(c.town.grid, c.style)(c.cell, (n & 1) + j * 2);
      const rnd = (i: number) => c.crnd(700 + (n + j * 4) * 50 + i);
      let f: Footing | undefined;
      const first = Math.floor(((j + t / fill.kerb) / row) * (run.length - 2));
      // Where something is in its place it stands a little further on.
      for (let i = 0; i < run.length - 2; i++) {
        const r = run[1 + ((first + i) % (run.length - 2))]!;
        const l = Math.hypot(r.ox, r.oz) || 1;
        const [x, z] = [r.x - (r.ox / l) * 0.4, r.z - (r.oz / l) * 0.4];
        const u = width.along(r.side, x, z);
        if (!width.take(r.side, width.depth(r.side, x, z) + 0.22, u - half, u + half, () => (f ??= footingOf(w, (v) => draw(v, rnd))), { x, z, dx: r.oz / l, dz: -r.ox / l })) continue;
        w.frame(x, DECK_Y + plan.walkway(x, z), z, r.oz / l, -r.ox / l);
        blocked(w, -half, -0.22, half, 0.22);
        draw(w, rnd);
        break;
      }
    }
    if (row > 1 && !round) bollards(w, c, p, run, 2);
    if (s > fill.scooter || w.props.length > FULL || !PARKED.has(c.style)) return;
    for (let i = 0; i < (s < fill.scooter * 0.3 ? 2 : 1); i++) {
      const r = run[Math.min(run.length - 1, Math.floor(run.length / 2) + i)]!;
      const [x, z] = [r.x + r.ox * 0.48, r.z + r.oz * 0.48];
      const u = width.along(r.side, x, z);
      const l = Math.hypot(r.ox, r.oz);
      const scooter = (v: MeshWriter) => v.prop('scooter', 0, 0, 0, { yaw: Math.PI / 2 + (c.crnd(190 + i) - 0.5) * 0.3, seed: c.crnd(192 + i), tint: LACQUERS[Math.floor(c.crnd(194) * 4 + i) % 4]!, wear: 0.7 });
      if (!width.take(r.side, width.depth(r.side, x, z) + 0.45, u - 0.9, u + 0.9, () => footingOf(w, scooter), { x, z, dx: r.oz / l, dz: -r.ox / l })) continue;
      w.frame(x, DECK_Y + plan.lane(x, z).y, z, r.oz / l, -r.ox / l).stream('detail');
      blocked(w, -0.9, -0.3, 0.9, 0.3);
      scooter(w);
    }
  });
}

/** A row along the kerb; here and there one leans or has gone. */
function bollards(w: MeshWriter, c: DeckCtx, p: Paving, points: readonly Rim[], step = 1.35): void {
  const kinds = BOLLARDS[c.style];
  if (!kinds) return;
  const [h, r, mat, tint, band] = BOLLARD_KINDS[kinds[Math.floor(stretchAt(c.cx, c.cz, 22, 4) * kinds.length)]!]!;
  p.along(points, step, (a, _, i) => {
    const s = c.crnd(220 + i);
    if (!i || s < 0.1) return;
    const [x, z] = [a.x - a.ox * 0.3, a.z - a.oz * 0.3];
    if (!p.floor.put(BOLLARD, { x, z, dx: 1, dz: 0 }, true)) return;
    w.frame(x, DECK_Y + p.plan.walkway(x, z), z).rotate('z', s > 0.88 ? (s - 0.94) * 4 : 0).stream('detail').surface(mat, tint, { wear: 0.8 });
    w.anchor('block', 0, 0, 0, r).cylinder(0, 0, 0, h, r, r * 0.92, 9, 'none').cylinder(0, h, 0, h + r * 0.6, r * 0.92, r * 0.5, 9, 'top');
    if (band === 'lamp') {
      w.stream('core').surface(Mat.neon, LED, { glow: 0.5 }).cylinder(0, h - 0.13, 0, h - 0.04, r + 0.003, r + 0.003, 10, 'none');
      if (i % 2) w.light('point', 0, h - 0.08, 0, { color: LED, power: 80, w: 0.12, shadow: 0.2, range: 6 });
    } else if (band) w.surface(Mat.metal, 0xb8b6aa, { wear: 0.7 }).cylinder(0, h * 0.8, 0, h * 0.88, r + 0.003, r + 0.003, 9, 'none');
  });
}

/** Somewhere along the kerb the street is up, if it is wide enough. Returns the side it took. */
function works(w: MeshWriter, c: DeckCtx, p: Paving, width: Width, fill: Fill): number | null {
  if (p.plan.square || c.style === 1 || c.crnd(210) > fill.works) return null;
  const run = p.plan.kerbs().find((k) => !k.closed)?.points.filter((r) => r.side >= 0 && p.plan.sides[r.side] === 'wall') ?? [];
  const r = run[run.length >> 1];
  if (!r) return null;
  const [x, z] = [r.x + r.ox * 0.6, r.z + r.oz * 0.6];
  const u = width.along(r.side, x, z);
  const l = Math.hypot(r.ox, r.oz);
  if (!width.take(r.side, width.depth(r.side, x, z) + 0.75, u - 1.25, u + 1.25, () => area(-1.25, -0.5, 1.25, 0.75), { x, z, dx: r.oz / l, dz: -r.ox / l })) return null;
  roadworks(w, c, p, r, x, z);
  return r.side;
}

/** A hole somebody is still working on, fenced with whatever was on the van. */
function roadworks(w: MeshWriter, c: DeckCtx, p: Paving, r: Rim, x: number, z: number): void {
  const turn = Math.atan2(-r.ox, r.oz);
  const s = (i: number) => c.crnd(211 + i);
  const kind = s(20);
  p.patch(x, z, 1.5 + s(21) * 0.6, 0.75, turn, [Mat.soil, 0x2f2a24, 1], 0.009);
  w.frame(x, DECK_Y + p.plan.lane(x, z).y, z, Math.cos(turn), Math.sin(turn)).stream('detail');
  blocked(w, -1.25, -0.5, 1.25, 0.7);
  const cone = (i: number, cx: number, cz: number) => w.prop('traffic_cone', cx + (s(4 + i) - 0.5) * 0.2, 0, cz + (s(8 + i) - 0.5) * 0.15, { yaw: s(4 + i) * 6, seed: s(4 + i), wear: 0.8 });
  if (kind < 0.4) {
    for (const [i, e] of [-1.15, 1.15].entries()) w.prop('barrier_striped', e, 0, 0, { yaw: Math.PI / 2 + (s(i) - 0.5) * 0.3, scale: 0.8, seed: s(i), wear: 0.8 });
    for (let i = 0; i < 4; i++) cone(i, -0.9 + i * 0.6, 0.62);
    w.prop('rubble', -0.2, 0, -0.35, { yaw: s(12) * 6, scale: 0.55, seed: s(12) }).prop('cement_bag', 0.6, 0, -0.42, { yaw: 1.4, seed: s(13), wear: 0.7 });
  } else if (kind < 0.7) {
    // Pins and orange tape.
    const pins = [[-1.2, -0.5], [-1.25, 0.6], [0, 0.68], [1.2, 0.6], [1.15, -0.5]] as const;
    w.surface(Mat.rust, 0x6a5040, { wear: 1 });
    for (const [i, [a, b]] of pins.entries()) w.tube([[a, 0, b], [a + (s(i) - 0.5) * 0.12, 1, b]], 0.011, 5);
    w.stream('foliage').surface(Mat.plastic, 0xb5622c, { wear: 0.6 });
    pins.slice(1).forEach(([a, b], i) => {
      const [e, f] = pins[i]!;
      const [m, n] = [0.62 + s(5 + i) * 0.2, 0.62 + s(6 + i) * 0.2];
      w.quad([e, m, f], [a, n, b], [a, n + 0.09, b], [e, m + 0.09, f]);
    });
    w.stream('detail').prop('rubble', 0.35, 0, -0.3, { yaw: s(12) * 6, scale: 0.65, seed: s(12) }).prop('bucket', -0.7, 0, -0.35, { yaw: s(13) * 6, scale: 0.8, seed: s(13) });
    w.surface(Mat.timber, 0x7a664e, { wear: 1 }).box(-0.55, 0.01, -0.5, -0.3, 0.05, 0.55, 'b').box(-0.27, 0.01, -0.45, -0.03, 0.05, 0.6, 'b');
  } else {
    // Closed for the night with plates.
    w.surface(Mat.diamondPlate, 0x4a4843, { wear: 1 }).box(-0.95, 0.008, -0.5, 0.1, 0.032, 0.5, 'b').box(0.14, 0.008, -0.46, 1.05, 0.03, 0.52, 'b');
    cone(0, -1.2, 0.45);
    cone(1, 1.25, 0.3);
    w.prop('barrier_striped', 0.1, 0, 0.72, { yaw: (s(0) - 0.5) * 0.2, scale: 0.8, seed: s(0), wear: 0.9 });
    return;
  }
  w.prop('flood_light_floor', 0.95, 0.02, -0.35, { yaw: -1.2, glow: 1, seed: s(14) });
  downlight(w, 0.85, 0.35, -0.3, HALOGEN, 220, 0.9, { dir: [-1, -0.15, 0.3], w: 0.2, shadow: 0.6 });
}

/** Paper trodden into the ground, weeds in the joints. */
function litter(p: Paving, c: DeckCtx, fill: Fill): void {
  const { w, plan } = p;
  const rim = plan.rim().filter((r) => r.kerb);
  if (!rim.length || TIDY.has(c.style)) return;
  for (let i = 0; i < fill.litter; i++) {
    const r = rim[Math.floor(c.crnd(200 + i * 2) * rim.length)]!;
    const s = c.crnd(201 + i * 2);
    if (s < 0.45) p.mark('flyers', r.x + r.ox * (0.2 + s), r.z + r.oz * (0.2 + s), 0.3 + s * 0.5, 0.3 + s * 0.5, s * 40, { seed: s * 2, opacity: 0.8 });
    else if (s < 0.75 && w.props.length < FULL) {
      const [x, z] = [r.x + (r.sx - r.x) * 0.72, r.z + (r.sz - r.z) * 0.72];
      w.frame(x, DECK_Y, z).stream('detail').prop('weeds', 0, 0, 0, { yaw: s * 40, scale: 0.7 + s * 0.6, seed: s });
    }
  }
}
