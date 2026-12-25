import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js';
import { Mat, type MeshChunk } from '../geometry/meshWriter';
import { ERRORS } from './clusters';

/** What simplification needs to know of a chunk. */
export type Solid = Pick<MeshChunk, 'vertices' | 'position' | 'normal' | 'tint' | 'data' | 'index'>;

/** Pieces thinner than this share of a level's error are left out. */
const THIN = 0.35;
/** Surfaces that shine: they stay, however small. */
const LIT = new Set<number>([Mat.sign, Mat.neon, Mat.screen, Mat.window, Mat.shopWindow]);
/** A level has to save this much to be worth its memory. */
const WORTH = 0.88;
/** Bits of a vertex that simplification may look at but not mix across. */
const PROTECT = 2;

export const ready = MeshoptSimplifier.ready;

/** Triangle lists over the chunk's own vertices, one per level of `ERRORS`; null where the level before will do. */
export function simplify(c: Solid): (Uint32Array | null)[] {
  const { index, places, protect } = weld(c);
  const pieces = piecesOf(c, index, places);
  const normals = new Float32Array(c.vertices * 3);
  const bytes = new Int8Array(c.normal.buffer, c.normal.byteOffset, c.vertices * 4);
  for (let i = 0; i < c.vertices; i++) for (let k = 0; k < 3; k++) normals[i * 3 + k] = bytes[i * 4 + k]! / 127;
  let last = c.index.length;
  return ERRORS.map((error) => {
    const kept = index.filter((_, i) => pieces[Math.floor(i / 3)]! >= error * THIN);
    if (!kept.length) {
      last = 0;
      return kept;
    }
    // Turning a face by a right angle costs as much as moving it by the error.
    const weight = Math.min(1, 0.7 * error);
    const [out] = MeshoptSimplifier.simplifyWithAttributes(kept, c.position, 3, normals, 3, [weight, weight, weight], protect, 0, error, ['ErrorAbsolute', 'Prune', 'Permissive']);
    if (out.length > last * WORTH) return null;
    last = out.length;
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
    twin[i] = same[k]!;
  }
  for (let i = 0; i < c.vertices; i++) protect[i] = protect[places[i]!]!;
  return { index: c.index.map((i) => twin[i]!), places, protect };
}

/** Per triangle, how thin the piece it belongs to is, in metres. */
function piecesOf(c: Solid, index: Uint32Array, places: Uint32Array): Float32Array {
  const up = Uint32Array.from(places);
  const find = (i: number): number => {
    while (up[i] !== i) i = up[i] = up[up[i]!]!;
    return i;
  };
  for (let i = 0; i < index.length; i += 3) {
    const a = find(places[index[i]!]!);
    up[find(places[index[i + 1]!]!)] = a;
    up[find(places[index[i + 2]!]!)] = a;
  }
  // Area and box of each piece, at its root.
  const area = new Float32Array(c.vertices);
  const box = new Float32Array(c.vertices * 6).fill(-Infinity);
  const lit = new Uint8Array(c.vertices);
  const { position: p } = c;
  for (let i = 0; i < index.length; i += 3) {
    const root = find(places[index[i]!]!);
    const [a, b, d] = [index[i]! * 3, index[i + 1]! * 3, index[i + 2]! * 3];
    const [ux, uy, uz] = [p[b]! - p[a]!, p[b + 1]! - p[a + 1]!, p[b + 2]! - p[a + 2]!];
    const [vx, vy, vz] = [p[d]! - p[a]!, p[d + 1]! - p[a + 1]!, p[d + 2]! - p[a + 2]!];
    area[root]! += Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) / 2;
    if (LIT.has(c.data[index[i]!]! & 0xff)) lit[root] = 1;
    for (const v of [a, b, d])
      for (let k = 0; k < 3; k++) {
        box[root * 6 + k] = Math.max(box[root * 6 + k]!, p[v + k]!);
        box[root * 6 + k + 3] = Math.max(box[root * 6 + k + 3]!, -p[v + k]!);
      }
  }
  return Float32Array.from({ length: index.length / 3 }, (_, t) => {
    const r = find(places[index[t * 3]!]!);
    if (lit[r]) return Infinity;
    const long = Math.hypot(box[r * 6]! + box[r * 6 + 3]!, box[r * 6 + 1]! + box[r * 6 + 4]!, box[r * 6 + 2]! + box[r * 6 + 5]!);
    // The surface of a bar is its length times about four times its width.
    return area[r]! / (3.5 * long + 1e-6);
  });
}
