// Pictures of coats: colour, with how wet it shines in alpha, and nothing of the background that mipmaps would mix in.
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pixels, smooth } from '../people/pix.mjs';
import { add } from './shape.mjs';

export const SIZE = 1024;
/** Alpha of a wet nose, and of eyes in the picture. */
const [NOSE, EYE] = [0.55, 1];

const decode = (bytes) => {
  const dir = mkdtempSync(join(tmpdir(), 'coat-'));
  writeFileSync(join(dir, 'a'), bytes);
  const { data } = pixels(join(dir, 'a'), SIZE);
  rmSync(dir, { recursive: true });
  return new Uint8Array(data);
};

/** Calls `each(texel, point)` for every texel that a triangle covers. */
function texels({ tris, uv, pos }, each) {
  for (let i = 0; i < tris.length; i += 3) {
    const t = [tris[i], tris[i + 1], tris[i + 2]];
    const shift = [0, 1].map((k) => Math.floor(Math.min(...t.map((v) => uv[v * 2 + k])) + 1e-6));
    const [a, b, c] = t.map((v) => [(uv[v * 2] - shift[0]) * SIZE, (uv[v * 2 + 1] - shift[1]) * SIZE]);
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (Math.abs(area) < 1e-9) continue;
    for (let y = Math.floor(Math.min(a[1], b[1], c[1])); y <= Math.max(a[1], b[1], c[1]); y++)
      for (let x = Math.floor(Math.min(a[0], b[0], c[0])); x <= Math.max(a[0], b[0], c[0]); x++) {
        const [px, py] = [x + 0.5, y + 0.5];
        const v = ((px - a[0]) * (c[1] - a[1]) - (py - a[1]) * (c[0] - a[0])) / area;
        const w = ((b[0] - a[0]) * (py - a[1]) - (b[1] - a[1]) * (px - a[0])) / area;
        if (v < -1e-3 || w < -1e-3 || v + w > 1.001) continue;
        const u = 1 - v - w;
        each(((y % SIZE) * SIZE + (x % SIZE)) * 4, [0, 1, 2].map((k) => u * pos[t[0] * 3 + k] + v * pos[t[1] * 3 + k] + w * pos[t[2] * 3 + k]));
      }
  }
}

/** Fills what nothing covers with the colours around it, coarser the further away. */
function fill(px, seen) {
  const levels = [{ size: SIZE, rgba: Float32Array.from(px), w: Float32Array.from(seen) }];
  for (let size = SIZE / 2; size >= 1; size /= 2) {
    const from = levels.at(-1);
    const to = { size, rgba: new Float32Array(size * size * 4), w: new Float32Array(size * size) };
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const o = y * size + x;
        let sum = 0;
        for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
          const f = (y * 2 + j) * from.size + x * 2 + i;
          sum += from.w[f];
          for (let c = 0; c < 4; c++) to.rgba[o * 4 + c] += from.rgba[f * 4 + c] * from.w[f];
        }
        if (sum) for (let c = 0; c < 4; c++) to.rgba[o * 4 + c] /= sum;
        to.w[o] = Math.min(1, sum);
      }
    levels.push(to);
  }
  for (let l = levels.length - 2; l >= 0; l--) {
    const [to, from] = [levels[l], levels[l + 1]];
    for (let i = 0; i < to.w.length; i++) {
      if (to.w[i]) continue;
      const f = ((i % to.size) >> 1) + (Math.floor(i / to.size) >> 1) * from.size;
      for (let c = 0; c < 4; c++) to.rgba[i * 4 + c] = from.rgba[f * 4 + c];
    }
  }
  return Uint8Array.from(levels[0].rgba, Math.round);
}

/** The picture of a body as `Fur` wants it. */
export function coat(model, mesh) {
  const px = decode(mesh.picture);
  const seen = new Uint8Array(SIZE * SIZE);
  const shine = new Float32Array(SIZE * SIZE);
  const nose = model.spine.at(-1);
  texels(mesh, (at, p) => {
    seen[at / 4] = 1;
    const near = (q, r) => smooth(r, r * 0.8, Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]));
    let gloss = NOSE * near(add(nose, model.nose.at), model.nose.r);
    if (p[2] > model.skull[2]) for (const [x, y, r] of model.eyes.painted ?? []) gloss = Math.max(gloss, EYE * near([x, y, p[2]], r));
    shine[at / 4] = Math.max(shine[at / 4], gloss);
  });
  for (let i = 0; i < seen.length; i++) {
    const [r, g, b] = px.subarray(i * 4, i * 4 + 3);
    // Blue eyes turn brown.
    if (model.eyes.brown && b > 60 && b > r * 1.4 && b > g * 1.2) px.set([b * 0.42, b * 0.24, b * 0.1].map(Math.round), i * 4);
    px[i * 4 + 3] = Math.round(shine[i] * 255);
  }
  return fill(px, seen);
}
