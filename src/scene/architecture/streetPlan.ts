import { cornerInset, DECK_Y, type Grid, hash, roomStyle, type StyleId, type Town, WALL_INSET } from '../../model';
import { smooth } from '../rig/smooth';
import { Underfoot } from './underfoot';

/** How a district lays its streets, metres. */
interface Profile {
  /** Height of the kerb above the gutter. */
  rise: number;
  /** Width of the pavement in front of a building. */
  walk: number;
}
const PROFILES: Record<StyleId, Profile> = {
  0: { rise: 0.12, walk: 1.2 },
  1: { rise: 0.015, walk: 0.8 },
  2: { rise: 0.14, walk: 1.6 },
  3: { rise: 0.06, walk: 1.1 },
  4: { rise: 0.05, walk: 1.05 },
  5: { rise: 0.04, walk: 1.3 },
};
/** Width of the quay's edge. */
const QUAY_WALK = 0.8;
/** Metres from the kerb to the crown of the lane, and how high that is. */
const CROWN_RUN = 1.5;
const CROWN = 0.035;
/** Depth of the deepest hollows. */
const SAG = 0.026;
/** Width of the gutter. */
const GUTTER = 0.3;
/** From the edge of a quay to the inside of its railing. */
const RAIL = 0.2;
/** What stands on a street leaves this much of it free. */
export const LANE = 2.65;
/** Half the strip along the middle line of a street that nothing at all stands in. */
export const AISLE = 0.8;
/** Room a walker needs around their middle. */
const BODY = 0.3;
/** Lip that a lowered kerb keeps. */
const LIP = 0.022;

/** Deck without a building on it. */
export const isStreet = (town: Town, cell: number): boolean => cell >= 0 && town.has(cell, 0) && !town.has(cell, 1);

/** Storeys of the tallest building around a vertex, up to 4. */
export const floorsAt = (town: Town, v: number): number =>
  Math.max(0, ...town.grid.vertCells[v]!.map((c) => (town.has(c, 1) ? [2, 3, 4].findIndex((l) => !town.has(c, l)) + 1 || 4 : 0)));

/** Whether a room hangs low over a vertex, where no lamp post fits. */
export const overhung = (town: Town, v: number): boolean => town.grid.vertCells[v]!.some((c) => town.has(c, 2) && !town.has(c, 1));

type Side = 'joined' | 'wall' | 'sea';

/** Foot of a building or edge of the quay near a cell. */
interface Hard {
  ax: number;
  az: number;
  dx: number;
  dz: number;
  l: number;
  /** Width of the pavement at either end. */
  wa: number;
  wb: number;
  /** How far behind this line the wall or the railing stands. */
  back: number;
}

/** Point of the kerb line or of the seam with a neighbour, in the order of the cell's corners. */
export interface Rim {
  x: number;
  z: number;
  /** On the kerb line. */
  kerb: boolean;
  /** Side of the cell it belongs to; -1 where the kerb rounds a building's corner. */
  side: number;
  /** Position along a seam, 0..1; both cells find the same points. */
  t: number;
  /** Where the gutter ends and the lane begins; on a seam the point itself. */
  gx: number;
  gz: number;
  /** One metre out into the lane, square to the kerb. */
  ox: number;
  oz: number;
  /** Where the pavement starts: at the foot of the wall or the edge of the quay. */
  sx: number;
  sz: number;
}

/** Foot of a lamp post or utility pole. */
export interface Post {
  x: number;
  z: number;
  /** Unit vector out into the lane. */
  ox: number;
  oz: number;
  /** Of the cells that share this corner, ours draws it. */
  own: boolean;
}

/** Posts keep their distance: a corner may only have one if its hash beats those of the corners next to it. */
export function postMayStand({ quads, vertCells }: Grid, v: number): boolean {
  return vertCells[v]!.every((c) => {
    const k = [0, 1, 2, 3].find((q) => quads[c * 4 + q] === v)!;
    return [1, 3].every((e) => hash(quads[c * 4 + ((k + e) & 3)]!, 1, 818) <= hash(v, 1, 818));
  });
}

/** None, one of the few of a quiet dock, or one of those of a street. */
export type Lamp = 0 | 1 | 2;
/** Metres between two lamps, by how much is lived there. */
const APART = [28, 20, 13];
const ranked = new WeakMap<Grid, readonly number[]>();

/** The corner across the lane from corner `v`, by the seam between two streets; undefined where none ends here. */
function wayFrom(town: Town, v: number): number | undefined {
  const { quads, vertCells } = town.grid;
  const ways = new Map<number, number>();
  for (const c of vertCells[v]!) {
    if (!isStreet(town, c)) continue;
    const i = [0, 1, 2, 3].find((q) => quads[c * 4 + q] === v)!;
    for (const e of [1, 3]) {
      const u = quads[c * 4 + ((i + e) & 3)]!;
      ways.set(u, (ways.get(u) ?? 0) + 1);
    }
  }
  return [...ways].filter(([, n]) => n === 2).sort(([a], [b]) => hash(v, a, 819) - hash(v, b, 819))[0]?.[0];
}

/**
 * Which corners of the grid have a lamp: all that may on streets among houses, further apart the fewer live there, and at the very end of a
 * platform only if there is none on the way. `lived` is that of every cell, 0..3.
 */
export function lampsAt(town: Town, lived: ArrayLike<number>): Uint8Array {
  const { grid } = town;
  const { quads, verts, vertCells, neighbors } = grid;
  let order = ranked.get(grid);
  if (!order) ranked.set(grid, (order = vertCells.map((_, v) => v).sort((a, b) => hash(b, 1, 818) - hash(a, 1, 818))));
  const out = new Uint8Array(grid.vertCount);
  const lit: number[] = [];
  const quiet: [v: number, apart: number][] = [];
  const ends: typeof quiet = [];
  for (const v of order) {
    const ring = vertCells[v]!;
    const streets = ring.filter((c) => isStreet(town, c));
    // Out on a square nothing holds one.
    if (!streets.some((c) => [0, 3].some((e) => !isStreet(town, neighbors[c * 4 + (([0, 1, 2, 3].find((k) => quads[c * 4 + k] === v)! + e) & 3)]!)))) continue;
    const most = Math.max(...streets.map((c) => lived[c]!));
    const way = wayFrom(town, v) !== undefined;
    if (most >= APART.length) {
      if (!way || !postMayStand(grid, v)) continue;
      out[v] = 2;
      lit.push(v);
    } else if (way) quiet.push([v, APART[most]!]);
    else if (streets.length === 1 && !ring.some((c) => town.has(c, 1))) ends.push([v, APART[most]!]);
  }
  for (const [v, apart] of [...quiet, ...ends]) {
    if (lit.some((u) => Math.hypot(verts[u * 2]! - verts[v * 2]!, verts[u * 2 + 1]! - verts[v * 2 + 1]!) < apart)) continue;
    out[v] = 1;
    lit.push(v);
  }
  return out;
}

/** Slow noise over the ground, 0..1. */
export function swell(x: number, z: number): number {
  const [i, j] = [Math.floor(x), Math.floor(z)];
  const [u, v] = [smooth(0, 1, x - i), smooth(0, 1, z - j)];
  const h = (a: number, b: number) => hash(i + a, j + b, 811);
  return (h(0, 0) * (1 - u) + h(1, 0) * u) * (1 - v) + (h(0, 1) * (1 - u) + h(1, 1) * u) * v;
}

/**
 * The ground of one open deck cell: pavement along walls and quays, a kerb line that runs on from cell to cell, a cambered lane
 * with gutters and hollows. Depends only on cells sharing a corner, so neighbours agree along their seam.
 */
export class StreetPlan {
  /** Corners of the cell, world xz × 4. */
  readonly corners = new Float32Array(8);
  readonly sides: Side[] = [];
  /** Corners that touch a wall or the sea. */
  readonly bound: boolean[] = [];
  private readonly hard: Hard[] = [];
  /** Kerb height at each corner. */
  private readonly rise: number[] = [];
  /** Building corners where the kerb is lowered to the lane: x, z, reach. */
  private readonly ramps: (readonly [number, number, number])[] = [];
  private loop: Rim[] | null = null;

  constructor(
    readonly town: Town,
    private readonly reserved: (cell: number) => boolean,
    readonly cell: number,
  ) {
    const { quads, verts, neighbors } = town.grid;
    for (let k = 0; k < 4; k++) {
      const v = quads[cell * 4 + k]!;
      this.corners[k * 2] = verts[v * 2]!;
      this.corners[k * 2 + 1] = verts[v * 2 + 1]!;
      const n = neighbors[cell * 4 + k]!;
      this.sides.push(isStreet(town, n) ? 'joined' : town.has(n, 1) ? 'wall' : 'sea');
    }
    const seen = new Set<number>();
    for (let k = 0; k < 4; k++) this.survey(quads[cell * 4 + k]!, seen);
  }

  /** Wide open on all sides: a square rather than a street. */
  get square(): boolean {
    return this.bound.filter(Boolean).length < 2;
  }

  /** The neighbour across a seam belongs to another district. */
  differs(side: number): boolean {
    const n = this.town.neighbor(this.cell, side);
    return this.sides[side] === 'joined' && roomStyle(this.town.get(n, 0)) !== roomStyle(this.town.get(this.cell, 0));
  }

  /** Read the surroundings of one corner. */
  private survey(v: number, seen: Set<number>): void {
    const { town } = this;
    const { quads, verts, neighbors, vertCells } = town.grid;
    const ring = vertCells[v]!;
    const own = [0, 1, 2, 3].map((k) => quads[this.cell * 4 + k]!);
    let rise = 0;
    let open = 0;
    let flat = false;
    let bound = false;
    let lone = false;
    for (const c of ring) {
      if (!isStreet(town, c)) continue;
      open++;
      rise += PROFILES[roomStyle(town.get(c, 0))].rise;
      flat ||= this.reserved(c);
      const k = [0, 1, 2, 3].find((i) => quads[c * 4 + i] === v)!;
      let joined = 0;
      for (const e of [k, (k + 3) & 3]) {
        const n = neighbors[c * 4 + e]!;
        if (isStreet(town, n)) {
          joined++;
          continue;
        }
        bound = true;
        const [a, b] = [quads[c * 4 + e]!, quads[c * 4 + ((e + 1) & 3)]!];
        const id = a * 100000 + b;
        if (seen.has(id)) continue;
        seen.add(id);
        const [dx, dz] = [verts[b * 2]! - verts[a * 2]!, verts[b * 2 + 1]! - verts[a * 2 + 1]!];
        const l = Math.hypot(dx, dz) || 1;
        // Corners beyond this cell may have neighbours it must not depend on.
        const width = (u: number) => (!town.has(n, 1) ? QUAY_WALK : this.walk(own.includes(u) ? u : v));
        this.hard.push({ ax: verts[a * 2]!, az: verts[a * 2 + 1]!, dx: dx / l, dz: dz / l, l, wa: width(a), wb: width(b), back: this.back(n) });
      }
      lone ||= joined === 2 && ring.some((n) => town.has(n, 1));
    }
    this.bound.push(bound);
    this.rise.push(flat ? 0 : (rise / Math.max(1, open)) * (bound ? 1 : 0.35));
    if (bound && lone && hash(v, 5, 812) < 0.7) this.ramps.push([verts[v * 2]!, verts[v * 2 + 1]!, this.walk(v)]);
  }

  private back(cell: number): number {
    return this.town.has(cell, 1) ? WALL_INSET : -RAIL;
  }

  /** Pavement width at a grid corner: the districts' own, but never so wide that no lane is left. */
  private walk(v: number): number {
    const { town } = this;
    const { quads, verts, vertCells } = town.grid;
    let sum = 0;
    let n = 0;
    let room = 9;
    for (const c of vertCells[v]!) {
      if (!isStreet(town, c)) continue;
      sum += PROFILES[roomStyle(town.get(c, 0))].walk;
      n++;
      const k = [0, 1, 2, 3].find((i) => quads[c * 4 + i] === v)!;
      for (const e of [1, 3]) {
        const u = quads[c * 4 + ((k + e) & 3)]!;
        room = Math.min(room, Math.hypot(verts[u * 2]! - verts[v * 2]!, verts[u * 2 + 1]! - verts[v * 2 + 1]!));
      }
    }
    return Math.min((sum / Math.max(1, n)) * (0.92 + 0.16 * hash(v, 9, 813)), room * 0.25);
  }

  /** How far out a point is: 0 at a wall, 1 at the kerb, more on the lane; with the metres past the kerb and the way out. */
  private out(x: number, z: number): { f: number; past: number; ox: number; oz: number } {
    let f = 1e3;
    let past = 1e3;
    let ox = 0;
    let oz = 1;
    for (const h of this.hard) {
      const px = x - h.ax;
      const pz = z - h.az;
      const along = Math.max(0, Math.min(h.l, px * h.dx + pz * h.dz));
      const rx = px - h.dx * along;
      const rz = pz - h.dz * along;
      const w = h.wa + ((h.wb - h.wa) * along) / h.l;
      const near = f * w;
      const square = rx * rx + rz * rz;
      if (square >= near * near) continue;
      const d = Math.sqrt(square);
      f = d / w;
      past = d - w;
      ox = d > 1e-3 ? rx / d : -h.dz;
      oz = d > 1e-3 ? rz / d : h.dx;
    }
    return { f, past, ox, oz };
  }

  /** Kerb height at a point, blended between the corners of the cell. */
  private kerbRise(x: number, z: number): number {
    const c = this.corners;
    // Inverse bilinear by two Newton steps from the middle; cells are close to square.
    let u = 0.5;
    let v = 0.5;
    for (let i = 0; i < 3; i++) {
      const px = (c[0]! * (1 - u) + c[2]! * u) * (1 - v) + (c[6]! * (1 - u) + c[4]! * u) * v - x;
      const pz = (c[1]! * (1 - u) + c[3]! * u) * (1 - v) + (c[7]! * (1 - u) + c[5]! * u) * v - z;
      const ux = (c[2]! - c[0]!) * (1 - v) + (c[4]! - c[6]!) * v;
      const uz = (c[3]! - c[1]!) * (1 - v) + (c[5]! - c[7]!) * v;
      const vx = (c[6]! - c[0]!) * (1 - u) + (c[4]! - c[2]!) * u;
      const vz = (c[7]! - c[1]!) * (1 - u) + (c[5]! - c[3]!) * u;
      const det = ux * vz - uz * vx || 1;
      u -= (px * vz - pz * vx) / det;
      v -= (ux * pz - uz * px) / det;
    }
    u = Math.max(0, Math.min(1, u));
    v = Math.max(0, Math.min(1, v));
    const r = this.rise;
    return (r[0]! * (1 - u) + r[1]! * u) * (1 - v) + (r[3]! * (1 - u) + r[2]! * u) * v;
  }

  /** Height of the pavement or kerb top above the deck: 0, or less on a ramp. `f` as in `out`. */
  walkway(x: number, z: number, f = this.out(x, z).f): number {
    if (!this.ramps.length) return 0;
    let low = 0;
    for (const [rx, rz, walk] of this.ramps) low = Math.max(low, 1 - smooth(walk + 0.15, walk + 1, Math.hypot(x - rx, z - rz)));
    return low ? -Math.max(0, this.kerbRise(x, z) - LIP) * low * smooth(0.25, 1, f) : 0;
  }

  /** Height of the lane above the deck, always negative, and how readily water stands there, 0..1. */
  lane(x: number, z: number): { y: number; pool: number } {
    const rise = this.kerbRise(x, z);
    const past = Math.max(0, this.out(x, z).past);
    const flank = 1 - Math.min(1, past / CROWN_RUN);
    const sag = smooth(0.52, 0.86, swell(x / 2.6, z / 2.6)) * smooth(0.2, 0.9, past);
    const y = -rise - 0.004 - CROWN * flank * flank * 0.6 - SAG * sag;
    return { y, pool: Math.min(1, 0.9 * sag + 0.8 * smooth(0.55, 0.05, past)) };
  }

  /** Height of whatever is walked on, eased over the kerb. */
  height(x: number, z: number): number {
    const { f, past } = this.out(x, z);
    const t = smooth(-0.1, 0.1, past);
    return (t < 1 ? this.walkway(x, z, f) * (1 - t) : 0) + (t > 0 ? this.lane(x, z).y * t : 0);
  }

  /** From a point at the foot of a wall or the edge of the quay to whatever is across the street, looking along (ox, oz). */
  across(x: number, z: number, ox: number, oz: number): number {
    let near = 30;
    for (const h of this.hard) {
      const along = Math.max(0, Math.min(h.l, (x - h.ax) * h.dx + (z - h.az) * h.dz));
      const [rx, rz] = [h.ax + h.dx * along - x, h.az + h.dz * along - z];
      const d = Math.hypot(rx, rz);
      if (d > 0.5 && rx * ox + rz * oz > 0.5 * d) near = Math.min(near, d + h.back);
    }
    return near;
  }

  /** Middle lines of the lane, each starting at a seam: to the seam opposite, or to the middle of the cell where there is none. */
  aisles(): { side: number; x0: number; z0: number; x1: number; z1: number }[] {
    const c = this.corners;
    const mid = (k: number, i: number) => (c[k * 2 + i]! + c[((k + 1) & 3) * 2 + i]!) / 2;
    const joined = (k: number) => this.sides[k & 3] === 'joined';
    return [0, 1, 2, 3].filter((k) => joined(k) && !(k > 1 && joined(k + 2))).map((k) => {
      const [x1, z1] = [0, 1].map((i) => (joined(k + 2) ? mid(k ^ 2, i) : (mid(k, i) + mid(k ^ 2, i)) / 2)) as [number, number];
      return { side: k, x0: mid(k, 0), z0: mid(k, 1), x1, z1 };
    });
  }

  /** On the pavement or the quay's edge. */
  paved(x: number, z: number): boolean {
    return this.out(x, z).f < 1;
  }

  /** Where a post would stand at corner k: in the pavement near the kerb, on the way to the next corner across the lane. */
  post(k: number): Post | null {
    if (!this.bound[k]) return null;
    const { town } = this;
    const { quads, verts, vertCells } = town.grid;
    const v = quads[this.cell * 4 + k]!;
    const streets = vertCells[v]!.filter((c) => isStreet(town, c));
    const to = wayFrom(town, v);
    if (to === undefined) {
      // At the end of a platform it looks back along it.
      const [dx, dz] = [town.grid.centers[this.cell * 2]! - verts[v * 2]!, town.grid.centers[this.cell * 2 + 1]! - verts[v * 2 + 1]!];
      const l = Math.hypot(dx, dz) || 1;
      return { x: verts[v * 2]! + (dx / l) * QUAY_WALK, z: verts[v * 2 + 1]! + (dz / l) * QUAY_WALK, ox: dx / l, oz: dz / l, own: streets.length === 1 };
    }
    const [dx, dz] = [verts[to * 2]! - verts[v * 2]!, verts[to * 2 + 1]! - verts[v * 2 + 1]!];
    const l = Math.hypot(dx, dz) || 1;
    const d = (vertCells[v]!.some((c) => town.has(c, 1)) ? this.walk(v) : QUAY_WALK) - 0.3;
    return { x: verts[v * 2]! + (dx / l) * d, z: verts[v * 2 + 1]! + (dz / l) * d, ox: dx / l, oz: dz / l, own: Math.min(...streets) === this.cell };
  }

  /** Foot of the building at corner k, with its height in storeys up to 4; null where none stands. */
  wall(k: number): { x: number; z: number; floors: number } | null {
    const floors = floorsAt(this.town, this.town.grid.quads[this.cell * 4 + k]!);
    if (!floors) return null;
    const [x, z] = this.foot(k);
    return { x, z, floors };
  }

  /** Follow a ray from the wall to the kerb line. */
  private meet(x: number, z: number, dx: number, dz: number, limit: number): number {
    let a = 0;
    let b = 0.15;
    while (b < limit && this.out(x + dx * b, z + dz * b).f < 1) [a, b] = [b, b + 0.3];
    b = Math.min(b, limit);
    for (let i = 0; i < 9; i++) {
      const m = (a + b) / 2;
      if (this.out(x + dx * m, z + dz * m).f < 1) a = m;
      else b = m;
    }
    return b;
  }

  /** Outline of the lane: kerb lines and seams, in the order of the corners. */
  rim(): readonly Rim[] {
    if (this.loop) return this.loop;
    const { quads } = this.town.grid;
    const loop: Rim[] = [];
    const p = (k: number): [number, number] => [this.corners[(k & 3) * 2]!, this.corners[(k & 3) * 2 + 1]!];
    const way = (a: number, b: number): [number, number, number] => {
      const [[ax, az], [bx, bz]] = [p(a), p(b)];
      const l = Math.hypot(bx - ax, bz - az) || 1;
      return [(bx - ax) / l, (bz - az) / l, l];
    };
    const feet = [0, 1, 2, 3].map((k) => this.foot(k));
    const kerb = (x: number, z: number, side: number, t: number, ox: number, oz: number, sx: number, sz: number): Rim => ({ x, z, kerb: true, side, t, gx: x + ox * GUTTER, gz: z + oz * GUTTER, ox, oz, sx, sz });
    /** Kerb point on a ray from corner k. */
    const from = (k: number, dx: number, dz: number, limit: number, side: number, t = 0): Rim => {
      const [x, z] = p(k);
      const d = this.meet(x, z, dx, dz, limit);
      const o = this.out(x + dx * d, z + dz * d);
      return kerb(x + dx * d, z + dz * d, side, t, o.ox, o.oz, feet[k & 3]![0], feet[k & 3]![1]);
    };
    for (let k = 0; k < 4; k++) {
      const j = (k + 1) & 3;
      const [dx, dz, l] = way(k, j);
      if (this.sides[k] === 'joined') {
        const [px, pz] = p(k);
        const [qx, qz] = p(j);
        const free = (x: number, z: number, t: number): Rim => ({ x, z, kerb: false, side: k, t, gx: x, gz: z, ox: 0, oz: 0, sx: x, sz: z });
        const a = this.bound[k] ? from(k, dx, dz, l / 2, k, 0) : free(px, pz, 0);
        const b = this.bound[j] ? from(j, -dx, -dz, l / 2, k, 1) : free(qx, qz, 1);
        loop.push(a);
        if (this.crowded(k)) loop.push({ ...a, side: -1, sx: px, sz: pz });
        // Where two kinds of paving meet, one has crumbled over the other.
        const ragged = this.differs(k);
        const n = ragged ? 12 : 5;
        const [from_, to] = [quads[this.cell * 4 + k]!, quads[this.cell * 4 + j]!];
        const flip = from_ > to;
        for (let i = 1; i < n; i++) {
          const bite = ragged ? (hash(Math.min(from_, to), Math.max(from_, to), flip ? n - i : i, 814) - 0.5) * 0.7 * Math.min(1, i / 3, (n - i) / 3) * (flip ? -1 : 1) : 0;
          loop.push(free(a.gx + ((b.gx - a.gx) * i) / n - dz * bite, a.gz + ((b.gz - a.gz) * i) / n + dx * bite, i / n));
        }
        if (this.crowded(j)) loop.push({ ...b, side: -1, sx: qx, sz: qz });
        loop.push(b);
        // Round a building's corner that only touches this cell.
        if (this.bound[j] && this.sides[j] === 'joined') {
          const [ex, ez] = way(j, j + 1);
          const turn = Math.acos(Math.max(-1, Math.min(1, -dx * ex - dz * ez)));
          for (let i = 1; i < 5; i++) {
            const s = Math.sin(turn) || 1;
            const [m, n] = [Math.sin(turn * (1 - i / 5)) / s, Math.sin((turn * i) / 5) / s];
            loop.push(from(j, -dx * m + ex * n, -dz * m + ez * n, l / 2, -1));
          }
        }
        continue;
      }
      // Along a wall: from kerb point to kerb point, corners included.
      const before = this.sides[(k + 3) & 3] === 'joined';
      const after = this.sides[j] === 'joined';
      const inner = (c: number): Rim => {
        const [ax, az] = way(c, c - 1 + 4);
        const [bx, bz] = way(c, c + 1);
        const [mx, mz] = [ax + bx, az + bz];
        const n = Math.hypot(mx, mz) || 1;
        const r = from(c, mx / n, mz / n, 4, k);
        // Mitred: one metre out from both walls.
        const s = 1 / Math.max(0.35, Math.abs((mx / n) * bz - (mz / n) * bx));
        return kerb(r.x, r.z, k, 0, (mx / n) * s, (mz / n) * s, ...this.foot(c, k));
      };
      const [cx, cz] = p(k);
      const start = before ? from(k, ...(way(k, k + 3).slice(0, 2) as [number, number]), 3, k) : inner(k);
      const end = after ? from(j, ...(way(j, j + 1).slice(0, 2) as [number, number]), 3, k) : inner(j);
      if (!before) {
        // The pavement turns between the feet of two buildings.
        const last = (k + 3) & 3;
        const [sx, sz] = this.foot(k, last);
        loop.push({ ...start, side: last, sx, sz }, start);
      }
      const u0 = (start.x - cx) * dx + (start.z - cz) * dz;
      const u1 = (end.x - cx) * dx + (end.z - cz) * dz;
      const n = Math.max(1, Math.round((u1 - u0) / 1.6));
      const [fa, fb] = [this.foot(k, k), this.foot(j, k)];
      for (let i = 1; i <= n; i++) {
        const u = u0 + ((u1 - u0) * (i - 0.5)) / n;
        const [x, z] = [cx + dx * u, cz + dz * u];
        const d = this.meet(x, z, -dz, dx, 4);
        const o = this.out(x - dz * d, z + dx * d);
        const s = Math.max(0, Math.min(1, u / l));
        loop.push(kerb(x - dz * d, z + dx * d, k, 0, o.ox, o.oz, fa[0] + (fb[0] - fa[0]) * s, fa[1] + (fb[1] - fa[1]) * s));
      }
    }
    return (this.loop = loop);
  }

  /** The kerb lines: runs of kerb points from seam to seam, or one closed ring. */
  kerbs(): { points: Rim[]; closed: boolean }[] {
    const loop = this.rim();
    if (loop.every((r) => r.kerb)) return [{ points: [...loop, loop[0]!], closed: true }];
    const first = loop.findIndex((r, i) => r.kerb && !loop[(i + loop.length - 1) % loop.length]!.kerb);
    if (first < 0) return [];
    const out: { points: Rim[]; closed: boolean }[] = [];
    let run: Rim[] = [];
    for (let i = 0; i <= loop.length; i++) {
      const r = loop[(first + i) % loop.length]!;
      if (r.kerb && i < loop.length) run.push(r);
      else if (run.length) {
        if (run.length > 1) out.push({ points: run, closed: false });
        run = [];
      }
    }
    return out;
  }

  /** Several buildings meet at corner k, so the pavement has to reach the corner itself. */
  private crowded(k: number): boolean {
    const { quads, vertCells } = this.town.grid;
    return vertCells[quads[this.cell * 4 + k]!]!.filter((c) => this.town.has(c, 1)).length > 1;
  }

  /** World xz of the wall's foot behind corner k, or the corner itself at the sea. `side` tells which one where two meet. */
  private foot(k: number, side = -1): [number, number] {
    const { town, cell } = this;
    const { quads, vertCells, verts, neighbors } = town.grid;
    const v = quads[cell * 4 + k]!;
    const at: [number, number] = [verts[v * 2]!, verts[v * 2 + 1]!];
    if (!this.bound[k] || this.sides[side] === 'sea') return at;
    const beside = side < 0 ? [neighbors[cell * 4 + k]!, neighbors[cell * 4 + ((k + 3) & 3)]!] : [neighbors[cell * 4 + side]!];
    const b = beside.find((n) => n >= 0 && town.has(n, 1)) ?? (beside.some((n) => !town.has(n, 0)) ? undefined : vertCells[v]!.find((n) => town.has(n, 1)));
    if (b === undefined) return at;
    const i = [0, 1, 2, 3].find((q) => quads[b * 4 + q] === v)!;
    const o = cornerInset(town, b, 1, i, WALL_INSET);
    return [at[0] + o.x, at[1] + o.z];
  }
}

/** Something round that stands in the street; (dx, dz) leads past it, towards the lane. */
interface Block {
  x: number;
  y: number;
  z: number;
  dx: number;
  dz: number;
  size: number;
}
/** Size of the squares that blocks are filed under. */
const FILE = 2;
/** Heights over the deck of what is stepped on. */
const TREAD = [-0.2, 0.22] as const;
/** Metres that a walker may brush into something. */
const PLAY = 0.03;
const fileOf = (x: number, z: number): number => Math.floor(x / FILE) * 4096 + Math.floor(z / FILE);

/** What everyone out of doors walks on and has to walk around, for the whole town. */
export class Ground {
  private readonly plans = new Map<number, StreetPlan>();
  private files: Map<number, Block[]> | null = null;
  private readonly underfoot = new Underfoot();
  /** What a drawing, known by its id, puts on the ground from now on. */
  readonly lay = this.underfoot.lay.bind(this.underfoot);
  readonly patch = this.underfoot.patch.bind(this.underfoot);

  constructor(
    private readonly town: Town,
    private readonly reserved: (cell: number) => boolean,
    private readonly blocks: () => readonly Block[] = () => [],
  ) {}

  /** The town changed. */
  reset(): void {
    this.plans.clear();
    this.files = null;
  }

  private near(x: number, z: number): readonly Block[] {
    if (!this.files) {
      this.files = new Map();
      for (const b of this.blocks()) {
        const r = (b.size + BODY) * 1.8;
        for (let i = Math.floor((b.x - r) / FILE); i <= (b.x + r) / FILE; i++)
          for (let j = Math.floor((b.z - r) / FILE); j <= (b.z + r) / FILE; j++) {
            const key = i * 4096 + j;
            const list = this.files.get(key);
            if (list) list.push(b);
            else this.files.set(key, [b]);
          }
      }
    }
    return this.files.get(fileOf(x, z)) ?? [];
  }

  /** Which way, and how many metres, a passer-by should give way to what stands here or just ahead. */
  aside(x: number, y: number, z: number): readonly [number, number] {
    let most = 0;
    let way: readonly [number, number] = [0, 0];
    for (const b of this.near(x, z)) {
      if (Math.abs(b.y - y) > 1) continue;
      const [px, pz] = [x - b.x, z - b.z];
      const out = px * b.dx + pz * b.dz;
      const r = b.size + BODY;
      // Whoever is well behind it stays behind it.
      const side = out < -0.3 * r ? -1 : 1;
      const u = Math.abs(px * b.dz - pz * b.dx) / (1.8 * r);
      const go = u < 1 ? r * Math.cos((u * Math.PI) / 2) ** 2 - side * out : 0;
      if (go > most) [most, way] = [go, [b.dx * side * go, b.dz * side * go]];
    }
    return way;
  }

  /** The nearest place where somebody `radius` wide does not stand inside anything. */
  clear(x: number, y: number, z: number, radius: number): readonly [number, number] {
    for (let pass = 0; pass < 3; pass++)
      for (const b of this.near(x, z)) {
        const d = Math.hypot(x - b.x, z - b.z);
        const r = b.size + radius;
        if (Math.abs(b.y - y) >= 1 || d >= r) continue;
        // Out of one thing and into the next: the front of either is open.
        const [ox, oz] = pass || d < 1e-3 ? [b.dx, b.dz] : [(x - b.x) / d, (z - b.z) / d];
        [x, z] = [b.x + ox * r, b.z + oz * r];
      }
    return [x, z];
  }

  /** Where a step leads that goes round whatever stands there. Whoever already stands in something may only leave it. */
  around(from: { x: number; z: number }, to: { x: number; y: number; z: number }, radius: number): readonly [number, number] {
    let { x, z } = to;
    const near = this.near(x, z).filter((b) => Math.abs(b.y - to.y) < 1);
    for (let pass = 0; pass < 4; pass++) {
      let free = true;
      for (const b of near) {
        const [d, was, whole] = [Math.hypot(x - b.x, z - b.z), Math.hypot(from.x - b.x, from.z - b.z), b.size + radius];
        const r = Math.min(whole, was);
        if (d >= Math.min(whole - PLAY, was - 1e-4) || d < 1e-3) continue;
        free = false;
        [x, z] = [b.x + ((x - b.x) / d) * r, b.z + ((z - b.z) / d) * r];
      }
      if (free) return [x, z];
    }
    return [from.x, from.z];
  }

  /** How much higher or lower than the deck the street is here; 0 for a point at any other height. */
  relief(x: number, y: number, z: number): number {
    if (Math.abs(y - DECK_Y) > 0.3) return 0;
    const cell = this.town.grid.cellAt(x, z);
    return isStreet(this.town, cell) ? this.rise(cell, x, z) : 0;
  }

  /** Height in the world of what a foot rests on: stones and kerbs as they are drawn, or the lie of the street where nothing or no step is known. */
  surface(x: number, y: number, z: number): number {
    if (Math.abs(y - DECK_Y) > 0.3) return y;
    const h = this.underfoot.height(x, z);
    return DECK_Y + (h > TREAD[0] && h < TREAD[1] ? h : this.relief(x, y, z));
  }

  /** Lowest and highest point of the street within `r`, over the deck. NaN where something stands or there is no street. */
  span(x: number, z: number, r: number): readonly [low: number, high: number] {
    return this.underfoot.span(x, z, r);
  }

  /** Metres of difference within `r`; Infinity where something stands or there is no street. */
  level(x: number, z: number, r: number): number {
    const [low, high] = this.span(x, z, r);
    return high >= low ? high - low : Infinity;
  }

  /** The same for a point of a street cell. */
  rise(cell: number, x: number, z: number): number {
    let plan = this.plans.get(cell);
    if (!plan) this.plans.set(cell, (plan = new StreetPlan(this.town, this.reserved, cell)));
    return plan.height(x, z);
  }
}
