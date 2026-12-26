import { Mat, type MeshChunk, type Stream, STREAMS } from '../geometry/meshWriter';

/** Triangles per cluster, at most: what the GPU keeps or drops as one. */
export const CLUSTER = 64;
/** Triangles a cluster should have before it ends where the wall turns. */
const LEAST = 24;
/** What the levels of detail may be off, in metres; before them comes the drawing as it was made. */
export const ERRORS = [0.012, 0.025, 0.045, 0.08] as const;
/** Pixels of the finished picture a level may be off before a finer one takes over. */
export const TOLERANCE = 0.7;
export const ALL_LEVELS = (1 << (ERRORS.length + 1)) - 1;
/**
 * What one call draws. Of `core` and `detail` that is what is textured, by its distance, and what a shader makes up, such as panes: a shader
 * for all of it would hold the registers of all in every pixel.
 */
export const DRAWS = ['near', 'mid', 'far', 'made', 'foliage', 'holo', 'decal'] as const;
export type Draw = (typeof DRAWS)[number];
const MADE = new Set<number>([Mat.glass, Mat.window, Mat.shopWindow, Mat.glassFrosted, Mat.glassDyed, Mat.glassBlock, Mat.glasshouse, Mat.sign, Mat.neon, Mat.screen]);
/** Panes, signs and screens, by `MeshChunk.data`. */
export const isMade = (data: number): boolean => MADE.has(data & 0xff);
/** Uints per cluster: unit | levels << 16 | stream << 21, or for what is made up as many streams further on | (triangles - 1) << 24; first index; base vertex; centre and radius as four shorts; cone; slot. */
export const CLUSTER_WORDS = 7;
/** Steps per metre of a cluster's sphere, whose centre counts from the unit's. */
export const FINE = 256;
/** First word of an unused row. */
export const FREE = 0xffffffff;

export type Point = readonly [x: number, y: number, z: number];

/** Centre and radius of a sphere around everything a unit draws. */
export function boundsOf(chunks: Partial<Record<Stream, MeshChunk>>): { centre: Point; radius: number } {
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (const c of Object.values(chunks))
    for (let i = 0; i < c.position.length; i++) {
      const v = c.position[i]!;
      if (v < lo[i % 3]!) lo[i % 3] = v;
      if (v > hi[i % 3]!) hi[i % 3] = v;
    }
  const centre = [(lo[0]! + hi[0]!) / 2, (lo[1]! + hi[1]!) / 2, (lo[2]! + hi[2]!) / 2] as const;
  return { centre, radius: Math.hypot(hi[0]! - centre[0], hi[1]! - centre[1], hi[2]! - centre[2]) };
}

/** Unit normals of triangles, three numbers each; degenerate ones get zero. */
function facesOf(position: Float32Array, index: ArrayLike<number>): Float32Array {
  const out = new Float32Array(index.length);
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i]! * 3, index[i + 1]! * 3, index[i + 2]! * 3];
    const [px, py, pz] = [position[a]!, position[a + 1]!, position[a + 2]!];
    const [ux, uy, uz] = [position[b]! - px, position[b + 1]! - py, position[b + 2]! - pz];
    const [vx, vy, vz] = [position[c]! - px, position[c + 1]! - py, position[c + 2]! - pz];
    const [x, y, z] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const l = Math.sqrt(x * x + y * y + z * z) || 1;
    out[i] = x / l;
    out[i + 1] = y / l;
    out[i + 2] = z / l;
  }
  return out;
}

const SIDES = 10;
/** Eight sides, top and underside. */
const side = (x: number, y: number, z: number): number => (y > 0.7 ? 8 : y < -0.7 ? 9 : ((Math.atan2(z, x) / Math.PI) * 4 + 8.5) & 7);

export interface Clusters {
  index: Uint16Array;
  /** Rows as the GPU reads them, but for unit, levels, first index, base vertex and slot. */
  rows: Uint32Array;
}

/** Cut a triangle list into clusters. Where the order is free, triangles that face the same way share clusters, so that the far side of a room is dropped, and what is made up gets clusters of its own. */
export function cluster({ position, data }: Pick<MeshChunk, 'position' | 'data'>, source: ArrayLike<number>, stream: Stream, centre: Point, free: boolean): Clusters {
  const count = source.length / 3;
  const index = new Uint16Array(source.length + (source.length & 1));
  let faces = facesOf(position, source);
  const cuts: number[] = [];
  if (free) {
    const sides = new Uint8Array(count);
    const starts = new Uint32Array(2 * SIDES + 1);
    for (let t = 0; t < count; t++) starts[(sides[t] = side(faces[t * 3]!, faces[t * 3 + 1]!, faces[t * 3 + 2]!) + (isMade(data[source[t * 3]!]!) ? SIDES : 0)) + 1]!++;
    let run = 0;
    for (let s = 0; s < 2 * SIDES; s++) {
      for (let left = starts[s + 1]!; left > 0; ) {
        const n = Math.min(left, CLUSTER - run);
        run += n;
        left -= n;
        if (run === CLUSTER || (left === 0 && run >= LEAST)) {
          cuts.push(run);
          run = 0;
        }
      }
      if (run && s % SIDES === SIDES - 1) {
        cuts.push(run);
        run = 0;
      }
      starts[s + 1]! += starts[s]!;
    }
    const sorted = new Float32Array(faces.length);
    for (let t = 0; t < count; t++) {
      const to = starts[sides[t]!]!++ * 3;
      for (let k = 0; k < 3; k++) {
        index[to + k] = source[t * 3 + k]!;
        sorted[to + k] = faces[t * 3 + k]!;
      }
    }
    faces = sorted;
  } else {
    index.set(source);
    for (let t = 0; t < count; t += CLUSTER) cuts.push(Math.min(CLUSTER, count - t));
  }

  const rows = new Uint32Array(cuts.length * CLUSTER_WORDS);
  const code = STREAMS.indexOf(stream);
  let from = 0;
  cuts.forEach((n, row) => {
    const at = row * CLUSTER_WORDS;
    const to = from + n * 3;
    let [x0, y0, z0, x1, y1, z1] = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    let [ax, ay, az] = [0, 0, 0];
    for (let i = from; i < to; i++) {
      const v = index[i]! * 3;
      const [x, y, z] = [position[v]!, position[v + 1]!, position[v + 2]!];
      if (x < x0) x0 = x;
      if (y < y0) y0 = y;
      if (z < z0) z0 = z;
      if (x > x1) x1 = x;
      if (y > y1) y1 = y;
      if (z > z1) z1 = z;
    }
    for (let i = from; i < to; i += 3) {
      ax += faces[i]!;
      ay += faces[i + 1]!;
      az += faces[i + 2]!;
    }
    const l = Math.sqrt(ax * ax + ay * ay + az * az);
    let narrow = l > 0 ? 1 : -1;
    for (let i = from; i < to; i += 3) {
      const [x, y, z] = [faces[i]!, faces[i + 1]!, faces[i + 2]!];
      if (x || y || z) narrow = Math.min(narrow, (x * ax + y * ay + z * az) / l);
    }
    const [x, y, z] = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
    const r = Math.hypot(x1 - x, y1 - y, z1 - z);
    rows[at] = (((free && isMade(data[index[from]!]!) ? code + STREAMS.length : code) << 21) | ((n - 1) << 24)) >>> 0;
    rows[at + 1] = from;
    rows[at + 3] = shorts((x - centre[0]) * FINE, (y - centre[1]) * FINE);
    rows[at + 4] = shorts((z - centre[2]) * FINE, Math.ceil(r * FINE) + 1);
    // Seen from within a cone, all faces turn away; 127 means there is none.
    const cut = narrow > 0.1 ? Math.min(127, Math.ceil(Math.sqrt(1 - narrow * narrow) * 127) + 2) : 127;
    const s = l > 0 ? 127 / l : 0;
    rows[at + 5] = ((Math.round(ax * s) & 255) | ((Math.round(ay * s) & 255) << 8) | ((Math.round(az * s) & 255) << 16) | (cut << 24)) >>> 0;
    rows[at + 6] = from / 3;
    from = to;
  });
  return { index, rows };
}

const shorts = (a: number, b: number): number => ((Math.round(a) & 0xffff) | ((Math.round(b) & 0xffff) << 16)) >>> 0;

/** Tell rows where their unit lies in the shared buffers. `first` counts shorts, `slot` triangles. */
export function place(rows: Uint32Array, unit: number, levels: number, first: number, base: number, slot: number): Uint32Array {
  for (let at = 0; at < rows.length; at += CLUSTER_WORDS) {
    rows[at]! |= unit | (levels << 16);
    rows[at + 1]! += first;
    rows[at + 2] = base;
    rows[at + 6]! += slot;
  }
  return rows;
}
