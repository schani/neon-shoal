import { execFileSync } from 'node:child_process';

export const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** A picture as 8-bit RGBA, resized to `size` squared. */
export function pixels(file, size) {
  const data = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', file, '-vf', `scale=${size}:${size}:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { maxBuffer: 1 << 28 });
  return { size, data };
}

const lin = Float32Array.from({ length: 256 }, (_, i) => (i <= 10 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4));
/** Linear colour at a UV whose v points down. */
export function sample({ size, data }, u, v) {
  const x = Math.min(size - 1, Math.max(0, Math.floor((u - Math.floor(u)) * size)));
  const y = Math.min(size - 1, Math.max(0, Math.floor((v - Math.floor(v)) * size)));
  const k = (y * size + x) * 4;
  return [lin[data[k]], lin[data[k + 1]], lin[data[k + 2]], data[k + 3] / 255];
}
export const toLinear = lin;
