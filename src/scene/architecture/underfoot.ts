import { type Drawing, type MeshChunk } from '../../engine';
import { covers } from './floor';

/** Samples per metre. */
const FINE = 12;
/** Metres around the ground's own level that are told apart, and the step between two of them. */
const [DEEP, TALL, RISE] = [-0.3, 0.7, 0.004];
/** What hangs lower than this over the ground takes it. */
const HEADROOM = 1.1;
/** Sides of what is higher than this count besides its top. */
const SOLID = 0.2;
/** Nothing there, and something too high to step on. */
const [NONE, TAKEN] = [0, 255];
/** Samples between two things of a row that are stored rather than starting anew. */
const GAP = 8;
/** Difference between two samples side by side that is no slope any more. */
const STEP = 0.02;
/** Triangles looked at in one step. */
const STRIDE = 1500;

/** Heights of whatever one drawing puts on the ground, in rows of samples along x. */
export interface Patch {
  /** First row. */
  j: number;
  /** Per row its first run, then per run its first sample and where its heights begin. */
  rows: Uint16Array;
  from: Int16Array;
  at: Uint32Array;
  heights: Uint8Array;
  /** Samples it lies between: x, z, x, z. */
  box: readonly [number, number, number, number];
}

const code = (h: number): number => (h > TALL ? TAKEN : 1 + Math.round((h - DEEP) / RISE));

/** The highest of everything in a box of samples. */
class Board {
  private readonly heights: Uint8Array;
  private readonly wide: number;
  private readonly high: number;

  constructor(private readonly i0: number, private readonly j0: number, i1: number, j1: number, private readonly out: (x: number, z: number) => boolean) {
    this.wide = i1 - i0 + 1;
    this.high = j1 - j0 + 1;
    this.heights = new Uint8Array(this.wide * this.high);
  }

  /** `h` over the ground at a sample. */
  put(i: number, j: number, h: number): void {
    if (h < DEEP || h > HEADROOM) return;
    const [u, v] = [i - this.i0, j - this.j0];
    if (u < 0 || v < 0 || u >= this.wide || v >= this.high) return;
    const at = v * this.wide + u;
    const c = code(h);
    if (c > this.heights[at]! && this.out(i / FINE, j / FINE)) this.heights[at] = c;
  }

  patch(): Patch | null {
    const { wide, high, heights } = this;
    const [rows, from, at, kept]: [number[], number[], number[], number[]] = [[], [], [], []];
    let [low, top, left, right] = [high, -1, wide, -1];
    for (let v = 0; v < high; v++) for (let u = 0; u < wide; u++) if (heights[v * wide + u]) [low, top, left, right] = [Math.min(low, v), v, Math.min(left, u), Math.max(right, u)];
    if (top < 0) return null;
    for (let v = low; v <= top; v++) {
      rows.push(from.length);
      let end = -1;
      for (let u = left; u <= right; u++) {
        const h = heights[v * wide + u]!;
        if (!h) continue;
        if (end < 0 || u - end > GAP) {
          from.push(u + this.i0);
          at.push(kept.length);
        } else for (let k = end + 1; k < u; k++) kept.push(NONE);
        kept.push(h);
        end = u;
      }
    }
    rows.push(from.length);
    at.push(kept.length);
    return { j: low + this.j0, rows: Uint16Array.from(rows), from: Int16Array.from(from), at: Uint32Array.from(at), heights: Uint8Array.from(kept), box: [left + this.i0, low + this.j0, right + this.i0, top + this.j0] };
  }
}

const read = (p: Patch, i: number, j: number): number => {
  const v = j - p.j;
  if (v < 0 || v >= p.rows.length - 1) return NONE;
  for (let r = p.rows[v + 1]! - 1; r >= p.rows[v]!; r--) {
    const u = i - p.from[r]!;
    if (u >= 0) return p.at[r]! + u < p.at[r + 1]! ? p.heights[p.at[r]! + u]! : NONE;
  }
  return NONE;
};

/** Where the coordinates of the first two corners of a triangle are. */
const [ax, ay, az, bx, by, bz] = [0, 1, 2, 3, 4, 5];
/** The part of a triangle, corners in `t`, that lies between two heights: how many corners it has in `t` afterwards. */
function cut(t: Float64Array, low: number, high: number): number {
  let n = 3;
  const old = new Float64Array(24);
  for (const [h, side] of [[low, 1], [high, -1]] as const) {
    old.set(t);
    let m = 0;
    for (let k = 0; k < n; k++) {
      const [a, b] = [k * 3, ((k + 1) % n) * 3];
      const [da, db] = [(old[a + 1]! - h) * side, (old[b + 1]! - h) * side];
      if (da >= 0) t.set(old.subarray(a, a + 3), m++ * 3);
      if (da >= 0 === db >= 0) continue;
      const s = da / (da - db);
      for (let c = 0; c < 3; c++) t[m * 3 + c] = old[a + c]! + (old[b + c]! - old[a + c]!) * s;
      m++;
    }
    n = m;
  }
  return n;
}

const solidOf = ({ chunks }: Pick<Drawing, 'chunks'>): MeshChunk[] => [chunks.core, chunks.detail].filter((m) => !!m);

/** What a drawing puts on the ground at height `ground`, where `out` holds. */
export function* survey(drawing: Pick<Drawing, 'chunks' | 'props'>, ground: number, out: (x: number, z: number) => boolean = () => true): Generator<void, Patch | null> {
  const meshes = solidOf(drawing);
  const [low, high] = [ground + DEEP, ground + HEADROOM];
  const box = [1e4, 1e4, -1e4, -1e4] as [number, number, number, number];
  const reach = (x: number, z: number): void => {
    box[0] = Math.min(box[0], x);
    box[1] = Math.min(box[1], z);
    box[2] = Math.max(box[2], x);
    box[3] = Math.max(box[3], z);
  };
  for (const { position: p } of meshes) for (let i = 0; i < p.length; i += 3) if (p[i + 1]! > low && p[i + 1]! < high && out(p[i]!, p[i + 2]!)) reach(p[i]!, p[i + 2]!);
  const props = drawing.props.flatMap((prop) => covers(prop, ground, DEEP, HEADROOM) ?? []);
  for (const c of props) for (const s of [-1, 1]) for (const t of [-1, 1]) reach(c.x + s * c.ux + t * c.vx, c.z + s * c.uz + t * c.vz);
  if (box[0] > box[2]) return null;
  yield;
  const board = new Board(Math.floor(box[0] * FINE), Math.floor(box[1] * FINE), Math.ceil(box[2] * FINE), Math.ceil(box[3] * FINE), out);
  const t = new Float64Array(24);
  for (const { position: p, index } of meshes)
    for (let k = 0; k < index.length; k += 3) {
      if (k % (STRIDE * 3) === 0) yield;
      const [a, b, c] = [index[k]! * 3, index[k + 1]! * 3, index[k + 2]! * 3];
      const [y0, y1] = [Math.min(p[a + 1]!, p[b + 1]!, p[c + 1]!), Math.max(p[a + 1]!, p[b + 1]!, p[c + 1]!)];
      if (y1 < low || y0 > high) continue;
      for (const [q, o] of [[a, ax], [b, bx], [c, 6]] as const) {
        t[o] = p[q]! * FINE;
        t[o + 1] = p[q + 1]! - ground;
        t[o + 2] = p[q + 2]! * FINE;
      }
      fill(board, t);
      if (y1 - ground > SOLID && steep(t)) edge(board, t);
    }
  yield;
  for (const { x, z, ux, uz, vx, vz, top } of props) {
    const [w, d] = [Math.hypot(ux, uz), Math.hypot(vx, vz)];
    const [ri, rj] = [Math.abs(ux) + Math.abs(vx), Math.abs(uz) + Math.abs(vz)];
    for (let j = Math.floor((z - rj) * FINE); j <= (z + rj) * FINE; j++)
      for (let i = Math.floor((x - ri) * FINE); i <= (x + ri) * FINE; i++) {
        const [dx, dz] = [i / FINE - x, j / FINE - z];
        if (Math.abs(dx * ux + dz * uz) <= w * (w + 0.5 / FINE) && Math.abs(dx * vx + dz * vz) <= d * (d + 0.5 / FINE)) board.put(i, j, Math.min(top, HEADROOM));
      }
  }
  return board.patch();
}

const steep = (t: Float64Array): boolean => {
  const [ux, uy, uz] = [(t[bx]! - t[ax]!) / FINE, t[by]! - t[ay]!, (t[bz]! - t[az]!) / FINE];
  const [vx, vy, vz] = [(t[6]! - t[ax]!) / FINE, t[7]! - t[ay]!, (t[8]! - t[az]!) / FINE];
  return Math.abs(uz * vx - ux * vz) < 0.5 * Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
};

/** Every sample above which the triangle lies. */
function fill(board: Board, t: Float64Array): void {
  const det = (t[bx]! - t[ax]!) * (t[8]! - t[az]!) - (t[6]! - t[ax]!) * (t[bz]! - t[az]!);
  if (Math.abs(det) < 1e-6) return;
  const [gx, gz] = [((t[by]! - t[ay]!) * (t[8]! - t[az]!) - (t[7]! - t[ay]!) * (t[bz]! - t[az]!)) / det, ((t[7]! - t[ay]!) * (t[bx]! - t[ax]!) - (t[by]! - t[ay]!) * (t[6]! - t[ax]!)) / det];
  for (let j = Math.ceil(Math.min(t[az]!, t[bz]!, t[8]!)); j <= Math.max(t[az]!, t[bz]!, t[8]!); j++) {
    let [from, to] = [Infinity, -Infinity];
    for (let k = 0; k < 3; k++) {
      const [a, b] = [k * 3, ((k + 1) % 3) * 3];
      const [za, zb] = [t[a + 2]!, t[b + 2]!];
      if (za > j === zb > j && za !== j && zb !== j) continue;
      if (za === zb) {
        from = Math.min(from, t[a]!, t[b]!);
        to = Math.max(to, t[a]!, t[b]!);
        continue;
      }
      const x = t[a]! + ((t[b]! - t[a]!) * (j - za)) / (zb - za);
      from = Math.min(from, x);
      to = Math.max(to, x);
    }
    for (let i = Math.ceil(from - 1e-6); i <= to + 1e-6; i++) board.put(i, j, t[ay]! + gx * (i - t[ax]!) + gz * (j - t[az]!));
  }
}

/** The outline of what of a triangle is in the way. */
function edge(board: Board, t: Float64Array): void {
  const n = cut(t, SOLID, HEADROOM);
  for (let k = 0; k < n; k++) {
    const [a, b] = [k * 3, ((k + 1) % n) * 3];
    const [x, y, z] = [t[a]!, t[a + 1]!, t[a + 2]!];
    const [dx, dy, dz] = [t[b]! - x, t[b + 1]! - y, t[b + 2]! - z];
    const steps = Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)) * 1.4);
    for (let s = 0; s <= steps; s++) {
      const u = steps ? s / steps : +(dy > 0);
      board.put(Math.round(x + dx * u), Math.round(z + dz * u), y + dy * u);
    }
  }
}

/** Samples to a side of the squares that patches are filed under. */
const FILE = 48;
const fileOf = (i: number, j: number): number => Math.floor(i / FILE) * 4096 + Math.floor(j / FILE);

/** The ground of the town as it is drawn: stones, kerbs and whatever stands on it. Heights go by the deck. */
export class Underfoot {
  private readonly laid = new Map<number | string, Patch>();
  private readonly files = new Map<number, Patch[]>();

  /** `patch` takes the place of what this drawing had there before. */
  lay(id: number | string, patch: Patch | null): void {
    const old = this.laid.get(id);
    if (old) this.each(old, (key) => this.files.set(key, this.files.get(key)!.filter((p) => p !== old)));
    this.laid.delete(id);
    if (!patch) return;
    this.laid.set(id, patch);
    this.each(patch, (key) => this.files.set(key, [...(this.files.get(key) ?? []), patch]));
  }

  patch(id: number | string): Patch | null {
    return this.laid.get(id) ?? null;
  }

  private each({ box: [i0, j0, i1, j1] }: Patch, what: (file: number) => void): void {
    for (let i = Math.floor(i0 / FILE); i <= i1 / FILE; i++) for (let j = Math.floor(j0 / FILE); j <= j1 / FILE; j++) what(i * 4096 + j);
  }

  private sample(i: number, j: number): number {
    let most = NONE;
    for (const p of this.files.get(fileOf(i, j)) ?? []) most = Math.max(most, read(p, i, j));
    return most;
  }

  /** Height at a point, NaN where nothing is known or something stands. */
  height(x: number, z: number): number {
    const [u, v] = [x * FINE, z * FINE];
    const [i, j] = [Math.floor(u), Math.floor(v)];
    const [s, t] = [u - i, v - j];
    const four = [this.sample(i, j), this.sample(i + 1, j), this.sample(i, j + 1), this.sample(i + 1, j + 1)];
    const nearest = four[+(s > 0.5) + 2 * +(t > 0.5)]!;
    const metres = (c: number): number => DEEP + (c - 1) * RISE;
    if (nearest === NONE || nearest === TAKEN) return NaN;
    // A step goes down where it does, a slope all the way.
    if (four.some((c) => c === NONE || Math.abs(c - nearest) * RISE > STEP)) return metres(nearest);
    const [a, b, c, d] = four as [number, number, number, number];
    return metres((a * (1 - s) + b * s) * (1 - t) + (c * (1 - s) + d * s) * t);
  }

  /** The lowest and the highest within `r`, both NaN where nothing is known or something stands. */
  span(x: number, z: number, r: number): readonly [low: number, high: number] {
    let [low, high] = [TAKEN, NONE];
    const [u, v, w] = [x * FINE, z * FINE, Math.max(r * FINE, 0.71)];
    for (let j = Math.ceil(v - w); j <= v + w; j++)
      for (let i = Math.ceil(u - w); i <= u + w; i++) {
        if ((i - u) ** 2 + (j - v) ** 2 > w * w) continue;
        const c = this.sample(i, j);
        if (c === NONE || c === TAKEN) return [NaN, NaN];
        [low, high] = [Math.min(low, c), Math.max(high, c)];
      }
    return [DEEP + (low - 1) * RISE, DEEP + (high - 1) * RISE];
  }
}
