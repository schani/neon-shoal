// One avatar's pictures: colour with the dyeable cloth in alpha, normal and gloss as three grey planes, cut-out hair.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Region } from './bodies.mjs';
import { pixels, toLinear } from './pix.mjs';

const SIZE = 1024;
const SMALL = 256;

function webp(rgba, w, h, out, { quality, scale = 1, exact = false, gray = false }) {
  const dir = mkdtempSync(join(tmpdir(), 'people-'));
  const raw = join(dir, 'a.raw');
  const png = join(dir, 'a.png');
  writeFileSync(raw, rgba);
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', gray ? 'gray' : 'rgba', '-s', `${w}x${h}`, '-i', raw, '-vf', `scale=${Math.round(w * scale)}:${Math.round(h * scale)}:flags=area`, png]);
  execFileSync('cwebp', ['-quiet', '-q', String(quality), '-alpha_q', '70', '-m', '4', '-sharp_yuv', ...(exact ? ['-exact'] : []), png, '-o', out]);
  rmSync(dir, { recursive: true });
  return statSync(out).size;
}

/** Region of every texel: triangles drawn into the map, then grown over the gaps between them. */
function chart(body, part, size) {
  const map = new Uint8Array(size * size).fill(255);
  const { tris, uv, region } = body;
  for (let i = 0; i < tris.length; i += 3) {
    if (body.part[tris[i]] !== part) continue;
    const p = [0, 1, 2].map((k) => [uv[tris[i + k] * 2] * size, uv[tris[i + k] * 2 + 1] * size]);
    const r = region[tris[i]];
    const x0 = Math.max(0, Math.floor(Math.min(p[0][0], p[1][0], p[2][0])));
    const x1 = Math.min(size - 1, Math.ceil(Math.max(p[0][0], p[1][0], p[2][0])));
    const y0 = Math.max(0, Math.floor(Math.min(p[0][1], p[1][1], p[2][1])));
    const y1 = Math.min(size - 1, Math.ceil(Math.max(p[0][1], p[1][1], p[2][1])));
    const e = (a, b, x, y) => (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
    const area = e(p[0], p[1], p[2][0], p[2][1]);
    if (Math.abs(area) < 1e-9) continue;
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        const s = Math.sign(area);
        if (e(p[0], p[1], x + 0.5, y + 0.5) * s >= -0.5 && e(p[1], p[2], x + 0.5, y + 0.5) * s >= -0.5 && e(p[2], p[0], x + 0.5, y + 0.5) * s >= -0.5) map[y * size + x] = r;
      }
  }
  for (let pass = 0; pass < 24; pass++) {
    const from = map.slice();
    let open = false;
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const k = y * size + x;
        if (from[k] !== 255) continue;
        const n = [x > 0 ? from[k - 1] : 255, x < size - 1 ? from[k + 1] : 255, y > 0 ? from[k - size] : 255, y < size - 1 ? from[k + size] : 255].find((v) => v !== 255);
        if (n !== undefined) map[k] = n;
        else open = true;
      }
    if (!open) break;
  }
  return map;
}

export const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export function bakeTextures(body, out) {
  const { tex, tones } = body;
  let bytes = 0;
  const sized = (rgba, w, h, name, quality, opts = {}) => {
    bytes += webp(rgba, w, h, join(out, `${name}.webp`), { quality, ...opts });
    bytes += webp(rgba, w, h, join(out, `${name}.s.webp`), { quality: quality - 6, scale: SMALL / h, ...opts });
  };
  const relief = (t, name) => {
    const n = pixels(t.normal, SIZE).data;
    const g = t.gloss ? pixels(t.gloss, SIZE).data : null;
    const flat = new Uint8Array(SIZE * 3 * SIZE);
    for (let y = 0; y < SIZE; y++)
      for (let x = 0; x < SIZE; x++) {
        const k = (y * SIZE + x) * 4;
        const row = y * SIZE * 3;
        flat[row + x] = n[k];
        flat[row + SIZE + x] = n[k + 1];
        flat[row + SIZE * 2 + x] = g ? Math.round(Math.sqrt((g[k] * 0.3 + g[k + 1] * 0.59 + g[k + 2] * 0.11) / 255) * 255) : 90;
      }
    sized(flat, SIZE * 3, SIZE, name, 74, { gray: true });
  };
  const colour = (t, part, name) => {
    const { data } = pixels(t.color, SIZE);
    const map = part < 2 ? chart(body, part, SIZE) : null;
    const px = Buffer.from(data);
    for (let i = 0; i < SIZE * SIZE; i++) {
      const r = map?.[i];
      let cloth = 0;
      if (part === 0 && (r === Region.upper || r === Region.lower || r === Region.shoe)) {
        const m = tones[r - 1];
        const c = [toLinear[px[i * 4]], toLinear[px[i * 4 + 1]], toLinear[px[i * 4 + 2]]];
        const sc = c[0] + c[1] + c[2] + 0.004;
        const sm = m[0] + m[1] + m[2] + 0.004;
        const hue = Math.hypot(c[0] / sc - m[0] / sm, c[1] / sc - m[1] / sm, c[2] / sc - m[2] / sm) * Math.min(1, sc / 0.05);
        cloth = smooth(0.2, 0.08, hue) * smooth(2.1, 1.3, Math.abs(Math.log(sc / sm)));
      }
      // Never quite zero: some decoders drop the colour of clear pixels.
      px[i * 4 + 3] = part === 1 && r === Region.scalp ? 255 : Math.round(8 + cloth * 247);
    }
    sized(px, SIZE, SIZE, name, 80, { exact: true });
  };
  const n = body.name;
  colour(tex.body, 0, `${n}.body`);
  relief(tex.body, `${n}.body.n`);
  colour(tex.head, 1, `${n}.head`);
  relief(tex.head, `${n}.head.n`);
  if (tex.extra.color) {
    const { data } = pixels(tex.extra.color, SIZE);
    const px = Buffer.from(data);
    if (tex.hat) for (let i = 3; i < px.length; i += 4) px[i] = 255;
    sized(px, SIZE, SIZE, `${n}.extra`, 74, { exact: true });
  }
  return bytes;
}
