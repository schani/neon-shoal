import type { Pavement } from './pavement';

/** Metres between two points of the grid. */
const MESH = 0.2;
/** Metres that people keep from the middle of their body to a thing, and to a wall. */
const HIPS = 0.3;
const SHOULDER = 0.24;
/** How fast somebody gets out of where there is no room, metres per second, and how far in they may be. */
const OUT = 1.5;
const PLAY = 0.12;
/** Square metres that people get out of. Anything smaller is a gap between things. */
const NOOK = 3;
/** Metres that somebody may be beside a street. */
const LOST = 0.8;
/** Metres past the end of a street that a way through it leads to. */
const BEYOND = 0.5;
/** Points looked at in one go. */
const AT_ONCE = 20000;
/** Steps to where one cannot get. */
const NEVER = 255;

const [NONE, OPEN, SHUT] = [0, 1, 2];

/** Steps to one end of a street, from the points of a rectangle around it. */
interface Way {
  i0: number;
  j0: number;
  wide: number;
  high: number;
  steps: Uint8Array;
}

/** Where in the streets there is room for a person: a fine grid that knows the way out of everything else, and round it. */
export class Footway {
  /** Where somebody who asked `round` should go. */
  readonly to = { x: 0, z: 0 };
  private readonly i0: number;
  private readonly j0: number;
  private readonly wide: number;
  private readonly high: number;
  /** For each point the nearest with room, itself if it has; -1 where nobody goes. */
  private readonly near: Int32Array;
  /** How many more streets may be explored in this frame. */
  spare = 0;
  /** By side of a street. */
  private readonly ways = new Map<number, Way>();

  constructor(private readonly street: Pavement) {
    const { sx, sz } = street;
    const least = (v: Float32Array): number => Math.floor(v.reduce((a, b) => Math.min(a, b), Infinity) / MESH) - 6;
    const most = (v: Float32Array): number => Math.ceil(v.reduce((a, b) => Math.max(a, b), -Infinity) / MESH) + 6;
    [this.i0, this.j0] = street.count ? [least(sx), least(sz)] : [0, 0];
    [this.wide, this.high] = street.count ? [most(sx) - this.i0, most(sz) - this.j0] : [0, 0];
    this.near = new Int32Array(this.wide * this.high).fill(-1);
  }

  /** The points around a street: first column and row, and how many. */
  private around(s: number): [number, number, number, number] {
    const { sx, sz } = this.street;
    const range = (v: Float32Array, from: number): [number, number] => {
      const [a, b, c, d] = [v[s * 4]!, v[s * 4 + 1]!, v[s * 4 + 2]!, v[s * 4 + 3]!];
      const first = Math.ceil(Math.min(a, b, c, d) / MESH) - from;
      return [first, Math.floor(Math.max(a, b, c, d) / MESH) - from - first + 1];
    };
    const [[i, wide], [j, high]] = [range(sx, this.i0), range(sz, this.j0)];
    return [i, j, wide, high];
  }

  /** Measures the streets, a little at a time. */
  *lay(): Generator<void> {
    const { street, near, wide, i0, j0 } = this;
    const { link, keep } = street;
    const is = new Uint8Array(near.length);
    const steps = [1, -1, wide, -wide];
    let looked = 0;
    for (let s = 0; s < street.count; s++) {
      const [i1, j1, w, h] = this.around(s);
      for (let j = j1; j < j1 + h; j++)
        for (let i = i1; i < i1 + w; i++) {
          let what = OPEN;
          for (let e = s * 4; e < s * 4 + 4 && what; e++) {
            const past = street.beyond(e, (i + i0) * MESH, (j + j0) * MESH);
            if (past > 0) what = NONE;
            else if (link[e]! < 0 && past > -keep[e]! - SHOULDER) what = SHUT;
          }
          if (what) is[j * wide + i] = what;
        }
      if ((looked += w * h) > AT_ONCE) yield void (looked = 0);
    }
    for (const list of street.solids)
      for (const o of list) {
        const r = o.r + HIPS;
        const row = Math.ceil((o.z - r) / MESH);
        for (let j = Math.max(row, j0); j * MESH <= o.z + r && j < j0 + this.high; j++) {
          const half = Math.sqrt(Math.max(0, r * r - (j * MESH - o.z) ** 2));
          for (let i = Math.max(i0, Math.ceil((o.x - half) / MESH)); i * MESH <= o.x + half && i < i0 + wide; i++) if (is[(j - j0) * wide + i - i0] === OPEN) is[(j - j0) * wide + i - i0] = SHUT;
        }
        if ((looked += 40) > AT_ONCE) yield void (looked = 0);
      }
    // Every point with room is near itself, but for gaps that lead nowhere.
    const queue = new Int32Array(near.length);
    let end = 0;
    for (let s = 0; s < street.count; s++) {
      const [i1, j1, w, h] = this.around(s);
      for (let j = j1; j < j1 + h; j++)
        for (let i = i1; i < i1 + w; i++) {
          const p = j * wide + i;
          if (is[p] !== OPEN || near[p]! >= 0) continue;
          const first = end;
          near[p] = p;
          queue[end++] = p;
          for (let q = first; q < end; q++) {
            if (++looked > AT_ONCE) yield void (looked = 0);
            for (const step of steps) {
              const n = queue[q]! + step;
              if (is[n] !== OPEN || near[n]! >= 0) continue;
              near[n] = n;
              queue[end++] = n;
            }
          }
          if ((end - first) * MESH * MESH >= NOOK) continue;
          for (let q = first; q < end; q++) [is[queue[q]!], near[queue[q]!]] = [SHUT, -1];
          end = first;
        }
      if ((looked += w * h) > AT_ONCE) yield void (looked = 0);
    }
    // From everywhere else to the nearest place with room.
    let last = 0;
    for (let q = 0; q < end; q++) {
      const p = queue[q]!;
      if (is[p + 1] !== OPEN || is[p - 1] !== OPEN || is[p + wide] !== OPEN || is[p - wide] !== OPEN) queue[last++] = p;
      if (++looked > AT_ONCE) yield void (looked = 0);
    }
    const round = [...steps, wide + 1, wide - 1, 1 - wide, -1 - wide];
    const reach = (LOST / MESH) ** 2;
    for (let q = 0; q < last; q++) {
      const from = near[queue[q]!]!;
      for (const step of round) {
        const n = queue[q]! + step;
        if (n < 0 || n >= near.length || near[n]! >= 0) continue;
        if (is[n] === NONE && ((n % wide) - (from % wide)) ** 2 + (Math.floor(n / wide) - Math.floor(from / wide)) ** 2 > reach) continue;
        near[n] = from;
        queue[last++] = n;
      }
      if (++looked > AT_ONCE) yield void (looked = 0);
    }
  }

  /** The nearest place with room for somebody at (x, z), or -1 if that is here, or nowhere. */
  from(x: number, z: number): number {
    const [i, j] = [Math.round(x / MESH) - this.i0, Math.round(z / MESH) - this.j0];
    if (i < 0 || j < 0 || i >= this.wide || j >= this.high) return -1;
    const p = j * this.wide + i;
    const n = this.near[p]!;
    return n === p ? -1 : n;
  }

  /** Metres that somebody who has to get to a place `far` away goes in this time. */
  out(far: number, dt: number): number {
    return Math.min(Math.max(0, far - PLAY), dt * OUT);
  }

  x(place: number): number {
    return ((place % this.wide) + this.i0) * MESH;
  }

  z(place: number): number {
    return (Math.floor(place / this.wide) + this.j0) * MESH;
  }

  /** Whether one gets from (x, z) out of a street by side `e`, or null if nobody knows yet; `to` is the way there that goes round everything. */
  round(e: number, x: number, z: number): boolean | null {
    const { to } = this;
    const way = this.ways.get(e) ?? (this.spare-- > 0 ? this.explore(e) : null);
    if (!way) return null;
    // Whoever has no room goes on from where they get some.
    const place = this.from(x, z);
    const [i, j] = place < 0 ? [Math.round(x / MESH) - this.i0 - way.i0, Math.round(z / MESH) - this.j0 - way.j0] : [(place % this.wide) - way.i0, Math.floor(place / this.wide) - way.j0];
    const at = (a: number, b: number): number => (a < 0 || b < 0 || a >= way.wide || b >= way.high ? NEVER : way.steps[b * way.wide + a]!);
    let least = at(i, j);
    to.x = to.z = 0;
    // Further off the direction is finer.
    for (let b = -2; b <= 2; b++)
      for (let a = -2; a <= 2; a++) {
        const n = at(i + a, j + b);
        if (n < least) [least, to.x, to.z] = [n, a, b];
      }
    const l = Math.hypot(to.x, to.z) || 1;
    to.x /= l;
    to.z /= l;
    return least < NEVER;
  }

  private explore(e: number): Way {
    const { street, near } = this;
    const s = e >> 2;
    const rim = Math.ceil(BEYOND / MESH);
    const [i1, j1, w, h] = this.around(s);
    const way: Way = { i0: i1 - rim, j0: j1 - rim, wide: w + rim * 2, high: h + rim * 2, steps: new Uint8Array((w + rim * 2) * (h + rim * 2)).fill(NEVER) };
    this.ways.set(e, way);
    const inside = new Uint8Array(way.steps.length);
    const queue: number[] = [];
    for (let b = 0; b < way.high; b++)
      for (let a = 0; a < way.wide; a++) {
        const [i, j] = [a + way.i0, b + way.j0];
        const p = j * this.wide + i;
        if (i < 0 || j < 0 || i >= this.wide || j >= this.high || near[p] !== p) continue;
        const [x, z] = [(i + this.i0) * MESH, (j + this.j0) * MESH];
        let sides = 0;
        for (let k = s * 4; k < s * 4 + 4; k++) if (street.beyond(k, x, z) > 0) sides |= 1 << (k & 3);
        const k = b * way.wide + a;
        if (!sides) inside[k] = 1;
        else if (sides === 1 << (e & 3) && street.beyond(e, x, z) < BEYOND) {
          way.steps[k] = 0;
          queue.push(k);
        }
      }
    const steps = [1, -1, way.wide, -way.wide, way.wide + 1, way.wide - 1, 1 - way.wide, -1 - way.wide];
    for (let q = 0; q < queue.length; q++)
      for (const step of steps) {
        const n = queue[q]! + step;
        if (!inside[n] || way.steps[n] !== NEVER) continue;
        way.steps[n] = Math.min(NEVER - 1, way.steps[queue[q]!]! + 1);
        queue.push(n);
      }
    return way;
  }
}
