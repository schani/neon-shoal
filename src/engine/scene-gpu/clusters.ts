import { type MeshChunk, type Stream, STREAMS } from '../geometry/meshWriter';

/** Triangles per cluster, at most: what the GPU keeps or drops as one. */
export const CLUSTER = 64;
/** Levels of detail, finest first. */
export const LODS = 4;
/** Uints per cluster: unit | levels << 16 | stream << 20 | (triangles - 1) << 23; first index; base vertex; centre and radius as four shorts; cone; slot. */
export const CLUSTER_WORDS = 7;
/** Steps per metre of a cluster's sphere, whose centre counts from the unit's. */
export const FINE = 256;
/** First word of an unused row. */
export const FREE = 0xffffffff;

export interface Sphere {
  x: number;
  y: number;
  z: number;
  r: number;
}

/** Sphere around everything a unit draws. */
export function boundsOf(chunks: Partial<Record<Stream, MeshChunk>>): Sphere {
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (const c of Object.values(chunks))
    for (let i = 0; i < c.position.length; i++) {
      const v = c.position[i]!;
      if (v < lo[i % 3]!) lo[i % 3] = v;
      if (v > hi[i % 3]!) hi[i % 3] = v;
    }
  const [x, y, z] = [0, 1, 2].map((k) => (lo[k]! + hi[k]!) / 2) as [number, number, number];
  return { x, y, z, r: Math.hypot(hi[0]! - x, hi[1]! - y, hi[2]! - z) };
}

/** Rows for one index list. `first` counts shorts, `slot` triangles. */
export function clusterRows(out: Uint32Array, at: number, unit: number, levels: number, stream: Stream, position: Float32Array, index: ArrayLike<number>, first: number, base: number, slot: number, around: Sphere): number {
  const count = index.length / 3;
  const head = (unit | (levels << 16) | (STREAMS.indexOf(stream) << 20)) >>> 0;
  for (let t = 0; t < count; t += CLUSTER) {
    const n = Math.min(CLUSTER, count - t);
    let [x0, y0, z0, x1, y1, z1] = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    let [ax, ay, az] = [0, 0, 0];
    for (let i = t * 3; i < (t + n) * 3; i += 3) {
      const [a, b, c] = [index[i]! * 3, index[i + 1]! * 3, index[i + 2]! * 3];
      const [px, py, pz] = [position[a]!, position[a + 1]!, position[a + 2]!];
      const [qx, qy, qz] = [position[b]!, position[b + 1]!, position[b + 2]!];
      const [rx, ry, rz] = [position[c]!, position[c + 1]!, position[c + 2]!];
      x0 = Math.min(x0, px, qx, rx);
      y0 = Math.min(y0, py, qy, ry);
      z0 = Math.min(z0, pz, qz, rz);
      x1 = Math.max(x1, px, qx, rx);
      y1 = Math.max(y1, py, qy, ry);
      z1 = Math.max(z1, pz, qz, rz);
      const nx = (qy - py) * (rz - pz) - (qz - pz) * (ry - py);
      const ny = (qz - pz) * (rx - px) - (qx - px) * (rz - pz);
      const nz = (qx - px) * (ry - py) - (qy - py) * (rx - px);
      const l = Math.hypot(nx, ny, nz) || 1;
      ax += normals[i - t * 3] = nx / l;
      ay += normals[i - t * 3 + 1] = ny / l;
      az += normals[i - t * 3 + 2] = nz / l;
    }
    const l = Math.hypot(ax, ay, az);
    let narrow = l > 0 ? 1 : -1;
    for (let i = 0; i < n * 3; i += 3) {
      const [x, y, z] = [normals[i]!, normals[i + 1]!, normals[i + 2]!];
      if (x || y || z) narrow = Math.min(narrow, (x * ax + y * ay + z * az) / l);
    }
    const [x, y, z] = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
    const r = Math.hypot(x1 - x, y1 - y, z1 - z);
    out[at] = (head | ((n - 1) << 23)) >>> 0;
    out[at + 1] = first + t * 3;
    out[at + 2] = base;
    out[at + 3] = shorts(Math.round((x - around.x) * FINE), Math.round((y - around.y) * FINE));
    out[at + 4] = shorts(Math.round((z - around.z) * FINE), Math.ceil(r * FINE) + 1);
    // Faces all turn away from an eye within the cone around the opposite of the mean normal; 127 means there is none.
    const cut = narrow > 0.1 ? Math.min(127, Math.ceil(Math.sqrt(1 - narrow * narrow) * 127) + 2) : 127;
    const s = l > 0 ? 127 / l : 0;
    out[at + 5] = ((Math.round(ax * s) & 255) | ((Math.round(ay * s) & 255) << 8) | ((Math.round(az * s) & 255) << 16) | (cut << 24)) >>> 0;
    out[at + 6] = slot + t;
    at += CLUSTER_WORDS;
  }
  return at;
}

const normals = new Float32Array(CLUSTER * 3);
const shorts = (a: number, b: number): number => ((a & 0xffff) | ((b & 0xffff) << 16)) >>> 0;
