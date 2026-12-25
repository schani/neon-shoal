/** Fills what no triangle of a scan shows with the colours next to it. The ground between the pieces is often black, and small pictures and coarse levels would show it along every seam. */
import { existsSync, readdirSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { readGltf } from './gltf.mjs';
import { decode } from './images.mjs';

/** Reader of the pictures of the scan that `color` belongs to, size × size. Pictures that repeat or cover everything are read as they are. */
export function reader(color, size) {
  const plain = (file, channels = 3) => Buffer.from(decode(file, size, size, channels));
  const home = color && dirname(dirname(color));
  const scan = home && existsSync(home) && readdirSync(home).find((f) => f.endsWith('.gltf'));
  if (!scan) return plain;
  const fine = Math.max(1, Math.min(4, 2048 / size));
  const edge = size * fine;
  const shown = coverage(readGltf(join(home, scan)), basename(color), edge);
  if (!shown) return plain;
  return (file, channels = 3) => {
    const from = decode(file, edge, edge, channels);
    const levels = [{ n: size, sum: new Float32Array(size * size * channels), weight: new Float32Array(size * size) }];
    for (let y = 0; y < edge; y++)
      for (let x = 0; x < edge; x++) {
        const i = y * edge + x;
        if (!shown[i]) continue;
        const o = Math.floor(y / fine) * size + Math.floor(x / fine);
        levels[0].weight[o]++;
        for (let k = 0; k < channels; k++) levels[0].sum[o * channels + k] += from[i * channels + k];
      }
    while (levels.at(-1).n > 1) {
      const { n, sum, weight } = levels.at(-1);
      const half = { n: n / 2, sum: new Float32Array((n * n * channels) / 4), weight: new Float32Array((n * n) / 4) };
      for (let i = 0; i < n * n; i++) {
        const o = (Math.floor(i / n) >> 1) * half.n + ((i % n) >> 1);
        half.weight[o] += weight[i];
        for (let k = 0; k < channels; k++) half.sum[o * channels + k] += sum[i * channels + k];
      }
      levels.push(half);
    }
    const out = Buffer.alloc(size * size * channels);
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const l = levels.find((q, k) => q.weight[(y >> k) * q.n + (x >> k)] > 0);
        const o = (y >> levels.indexOf(l)) * l.n + (x >> levels.indexOf(l));
        for (let k = 0; k < channels; k++) out[(y * size + x) * channels + k] = Math.round(l.sum[o * channels + k] / l.weight[o]);
      }
    return out;
  };
}

/** Pixels that a triangle with this picture shows, or null if that is nearly all of them. */
function coverage({ materials, parts }, color, n) {
  const shown = new Uint8Array(n * n);
  let count = 0;
  let area = 0;
  for (const s of parts) {
    if (!materials[s.material].color || basename(materials[s.material].color) !== color) continue;
    for (let t = 0; t < s.index.length; t += 3) {
      const q = [0, 1, 2].map((k) => [s.uv[s.index[t + k] * 2] * n, s.uv[s.index[t + k] * 2 + 1] * n]);
      const [lo, hi] = [Math.min, Math.max].map((f) => [0, 1].map((k) => Math.floor(f(q[0][k], q[1][k], q[2][k]))));
      if (hi[0] - lo[0] > n || hi[1] - lo[1] > n) return null;
      const twice = (q[1][0] - q[0][0]) * (q[2][1] - q[0][1]) - (q[2][0] - q[0][0]) * (q[1][1] - q[0][1]);
      const turn = Math.sign(twice);
      area += Math.abs(twice) / 2;
      if (area > n * n * 6) return null;
      if (!turn) continue;
      const sides = [0, 1, 2].map((k) => {
        const [a, b] = [q[k], q[(k + 1) % 3]];
        const [nx, ny] = [-(b[1] - a[1]) * turn, (b[0] - a[0]) * turn];
        return [nx, ny, (0.5 - a[0]) * nx + (0.5 - a[1]) * ny];
      });
      for (let y = lo[1]; y <= hi[1]; y++)
        for (let x = lo[0]; x <= hi[0]; x++) {
          if (sides.some(([a, b, c]) => a * x + b * y + c < 0)) continue;
          const o = (((y % n) + n) % n) * n + (((x % n) + n) % n);
          count += 1 - shown[o];
          shown[o] = 1;
        }
    }
  }
  return count && count < n * n * 0.98 ? shown : null;
}
