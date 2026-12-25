import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js';
import { Mat, type MeshChunk } from '../geometry/meshWriter';
import { ERRORS, TOLERANCE } from './clusters';

/** What simplification needs to know of a chunk. */
export type Solid = Pick<MeshChunk, 'vertices' | 'position' | 'normal' | 'tint' | 'data' | 'index'>;

/** Pixels below which a part is left out: by its length, and by its width, as a rail against the sky shows long after a bolt. */
const SMALL = 1;
const NARROW = 0.25;
/** Rims of thin parts are left out below this many pixels, where they are at most this share of the part's surface. */
const RIM = 0.5;
const RIM_SHARE = 0.15;
/** A part may be off by this share of its own thickness, or it would fold up and lose its outline. */
const GIVE = 0.5;
/** Taken for the thickness of open surfaces such as roads: they carry inlays and marks a centimetre above them, and must not rise through. */
const OPEN = 0.012;
/** Thin parts are simplified at the level's error halved up to this many times; still thinner ones stay as they are. */
const HALVINGS = 4;
/** Surfaces that shine: they stay, however small. */
const LIT = new Set<number>([Mat.sign, Mat.neon, Mat.screen, Mat.window, Mat.shopWindow, Mat.glassFrosted]);
/** Signs are set from single letters, side by side in one plane: nothing may merge them. */
const isSign = (data: number): boolean => (data & 0xff) === Mat.sign;
/** A level has to save this much to be worth its memory. */
const WORTH = 0.88;
/** Bits of a vertex that simplification may look at but not mix across. */
const PROTECT = 2;

export const ready = MeshoptSimplifier.ready;

/** Triangle lists over the chunk's own vertices, one per level of `ERRORS`; null where the level before will do. */
export function simplify(c: Solid): (Uint32Array | null)[] {
  const { index, places, protect } = weld(c);
  const { of, long, wide, thick, area } = partsOf(c, index, places);
  const heights = heightsOf(c.position, index);
  const looks = new Float32Array(c.vertices * 4);
  const bytes = new Int8Array(c.normal.buffer, c.normal.byteOffset, c.vertices * 4);
  for (let i = 0; i < c.vertices; i++) {
    for (let k = 0; k < 3; k++) looks[i * 4 + k] = bytes[i * 4 + k]! / 127;
    looks[i * 4 + 3] = (c.tint[i]! >>> 24) / 255;
  }
  const rims = new Float32Array(long.length);
  let last = c.index.length;
  return ERRORS.map((error) => {
    const pixel = error / TOLERANCE;
    rims.fill(0);
    of.forEach((p, t) => heights[t * 2]! < RIM * pixel && (rims[p]! += heights[t * 2 + 1]!));
    const groups: number[][] = Array.from({ length: HALVINGS + 2 }, () => []);
    of.forEach((p, t) => {
      if (long[p]! < SMALL * pixel || wide[p]! < NARROW * pixel) return;
      if (isSign(c.data[index[t * 3]!]!)) return void groups[HALVINGS + 1]!.push(index[t * 3]!, index[t * 3 + 1]!, index[t * 3 + 2]!);
      const halvings = Math.min(HALVINGS + 1, Math.max(0, Math.ceil(Math.log2(error / (GIVE * thick[p]! + 1e-9)))));
      if (halvings && heights[t * 2]! < RIM * pixel && rims[p]! < RIM_SHARE * area[p]!) return;
      groups[halvings]!.push(index[t * 3]!, index[t * 3 + 1]!, index[t * 3 + 2]!);
    });
    const lists = groups.map((g, k) => {
      const list = Uint32Array.from(g);
      if (!g.length || k > HALVINGS) return list;
      const e = error / 2 ** k;
      // Turning a face by a right angle costs as much as moving it by the error, and so does light painted onto it that is off by a twentieth.
      const weight = Math.min(1, 0.7 * e);
      return MeshoptSimplifier.simplifyWithAttributes(list, c.position, 3, looks, 4, [weight, weight, weight, 20 * e], protect, 0, e, ['ErrorAbsolute', 'Prune', 'Permissive', 'Sparse'])[0];
    });
    const count = lists.reduce((n, l) => n + l.length, 0);
    if (count > last * WORTH) return null;
    last = count;
    const out = new Uint32Array(count);
    lists.reduce((at, l) => (out.set(l, at), at + l.length), 0);
    return out;
  });
}

/** Let vertices that look the same share an index, number the places in space, and find where different surfaces meet. */
function weld(c: Solid): { index: Uint32Array; places: Uint32Array; protect: Uint8Array } {
  const size = 1 << Math.ceil(Math.log2(c.vertices * 2 + 1));
  const [at, same] = [new Int32Array(size).fill(-1), new Int32Array(size).fill(-1)];
  const places = new Uint32Array(c.vertices);
  const twin = new Uint32Array(c.vertices);
  const protect = new Uint8Array(c.vertices);
  const words = new Uint32Array(c.position.buffer, c.position.byteOffset, c.vertices * 3);
  for (let i = 0; i < c.vertices; i++) {
    const [x, y, z] = [words[i * 3]!, words[i * 3 + 1]!, words[i * 3 + 2]!];
    let h = Math.imul(Math.imul(Math.imul(x, 73856093) ^ y, 19349663) ^ z, 83492791);
    h ^= h >>> 15;
    let k = h & (size - 1);
    for (let j; (j = at[k]!) >= 0 && (words[j * 3] !== x || words[j * 3 + 1] !== y || words[j * 3 + 2] !== z); ) k = (k + 1) & (size - 1);
    if (at[k]! < 0) at[k] = i;
    const place = (places[i] = at[k]!);
    // Material and paint; seed, wear and occlusion may blend.
    if (((c.data[i]! ^ c.data[place]!) & 0xff) !== 0 || c.tint[i] !== c.tint[place]) protect[place] = PROTECT;
    h = Math.imul(Math.imul(Math.imul(h ^ c.normal[i]!, 73856093) ^ c.tint[i]!, 19349663) ^ c.data[i]!, 83492791);
    k = (h ^ (h >>> 15)) & (size - 1);
    for (let j; (j = same[k]!) >= 0 && (places[j] !== place || c.normal[j] !== c.normal[i] || c.tint[j] !== c.tint[i] || c.data[j] !== c.data[i]); ) k = (k + 1) & (size - 1);
    if (same[k]! < 0) same[k] = i;
    twin[i] = isSign(c.data[i]!) ? i : same[k]!;
  }
  for (let i = 0; i < c.vertices; i++) protect[i] = protect[places[i]!]!;
  return { index: c.index.map((i) => twin[i]!), places, protect };
}

interface Parts {
  /** Part of each triangle. */
  of: Uint32Array;
  /** Diagonal, width and thickness of each part in metres. What shines is never small. */
  long: Float32Array;
  wide: Float32Array;
  thick: Float32Array;
  area: Float32Array;
}

/** Triangles that hang together. What is drawn from both sides, like the flap of an awning, is a part of its own. */
function partsOf(c: Solid, index: Uint32Array, places: Uint32Array): Parts {
  const flat = sheets(c.position, index, places);
  const node = (i: number): number => places[index[i]!]! * 2 + flat[Math.floor(i / 3)]!;
  const up = Uint32Array.from({ length: c.vertices * 2 }, (_, i) => i);
  const find = (i: number): number => {
    while (up[i] !== i) i = up[i] = up[up[i]!]!;
    return i;
  };
  for (let i = 0; i < index.length; i += 3) {
    const a = find(node(i));
    up[find(node(i + 1))] = a;
    up[find(node(i + 2))] = a;
  }
  const of = new Uint32Array(index.length / 3);
  const ids = new Map<number, number>();
  for (let t = 0; t < of.length; t++) {
    const root = find(node(t * 3));
    if (!ids.has(root)) ids.set(root, ids.size);
    of[t] = ids.get(root)!;
  }
  const n = ids.size;
  const first = new Uint32Array(n);
  for (let t = of.length - 1; t >= 0; t--) first[of[t]!] = index[t * 3]! * 3;
  const [area, volume] = [new Float32Array(n), new Float32Array(n)];
  const facing = new Float32Array(n * 3);
  const box = new Float32Array(n * 6).fill(-Infinity);
  const lit = new Uint8Array(n);
  const { position: p } = c;
  for (let t = 0; t < of.length; t++) {
    const part = of[t]!;
    const [a, b, d] = [index[t * 3]! * 3, index[t * 3 + 1]! * 3, index[t * 3 + 2]! * 3];
    // Any corner of the part serves as origin; it keeps the numbers small.
    const o = first[part]!;
    const [ux, uy, uz] = [p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!];
    const [vx, vy, vz] = [p[d]! - p[a]!, p[d + 1]! - p[a + 1]!, p[d + 2]! - p[a + 2]!];
    const [nx, ny, nz] = [(uy * vz - uz * vy) / 2, (uz * vx - ux * vz) / 2, (ux * vy - uy * vx) / 2];
    area[part]! += Math.hypot(nx, ny, nz);
    volume[part]! += ((p[a]! - p[o]!) * nx + (p[a + 1]! - p[o + 1]!) * ny + (p[a + 2]! - p[o + 2]!) * nz) / 3;
    facing[part * 3]! += nx;
    facing[part * 3 + 1]! += ny;
    facing[part * 3 + 2]! += nz;
    if (LIT.has(c.data[index[t * 3]!]! & 0xff)) lit[part] = 1;
    for (const v of [a, b, d])
      for (let k = 0; k < 3; k++) {
        box[part * 6 + k] = Math.max(box[part * 6 + k]!, p[v + k]!);
        box[part * 6 + k + 3] = Math.max(box[part * 6 + k + 3]!, -p[v + k]!);
      }
  }
  const each = (f: (i: number) => number): Float32Array => Float32Array.from({ length: n }, (_, i) => f(i));
  const long = each((i) => (lit[i] ? Infinity : Math.hypot(box[i * 6]! + box[i * 6 + 3]!, box[i * 6 + 1]! + box[i * 6 + 4]!, box[i * 6 + 2]! + box[i * 6 + 5]!)));
  return {
    of,
    long,
    // The surface of a bar is its length times about four times its width.
    wide: each((i) => (lit[i] ? Infinity : area[i]! / (3.5 * long[i]! + 1e-6))),
    // The faces of a closed part cancel out.
    thick: each((i) => (Math.hypot(facing[i * 3]!, facing[i * 3 + 1]!, facing[i * 3 + 2]!) > 0.02 * area[i]! ? OPEN : (2 * Math.abs(volume[i]!)) / (area[i]! + 1e-9))),
    area,
  };
}

/** 1 for triangles that meet another one back to back along an edge. */
function sheets(p: Float32Array, index: Uint32Array, places: Uint32Array): Uint8Array {
  const out = new Uint8Array(index.length / 3);
  const normals = new Float32Array(index.length);
  const edges = new Map<number, number[]>();
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, d] = [index[i]! * 3, index[i + 1]! * 3, index[i + 2]! * 3];
    const [ux, uy, uz] = [p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!];
    const [vx, vy, vz] = [p[d]! - p[a]!, p[d + 1]! - p[a + 1]!, p[d + 2]! - p[a + 2]!];
    const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const long = Math.hypot(...n) + 1e-12;
    for (let k = 0; k < 3; k++) normals[i + k] = n[k]! / long;
    for (let k = 0; k < 3; k++) {
      const [from, to] = [places[index[i + k]!]!, places[index[i + ((k + 1) % 3)]!]!];
      const key = Math.min(from, to) * places.length + Math.max(from, to);
      const others = edges.get(key);
      if (!others) edges.set(key, [i]);
      else {
        for (const o of others) if (normals[i]! * normals[o]! + normals[i + 1]! * normals[o + 1]! + normals[i + 2]! * normals[o + 2]! < -0.98) out[i / 3] = out[o / 3] = 1;
        others.push(i);
      }
    }
  }
  return out;
}

/** Per triangle: its smallest height, and its area. */
function heightsOf(p: Float32Array, index: Uint32Array): Float32Array {
  const out = new Float32Array((index.length / 3) * 2);
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, d] = [index[i]! * 3, index[i + 1]! * 3, index[i + 2]! * 3];
    const [ux, uy, uz] = [p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!];
    const [vx, vy, vz] = [p[d]! - p[a]!, p[d + 1]! - p[a + 1]!, p[d + 2]! - p[a + 2]!];
    const area = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
    const longest = Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz), Math.hypot(ux - vx, uy - vy, uz - vz));
    out[(i / 3) * 2] = (2 * area) / (longest + 1e-9);
    out[(i / 3) * 2 + 1] = area;
  }
  return out;
}
