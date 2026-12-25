// One avatar's pictures: colour with the dyeable cloth in alpha, normal and gloss as three grey planes, cut-out hair.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Region } from './bodies.mjs';
import { pixels, toLinear } from './pix.mjs';

const SIZE = 1024;
const SMALL = 256;

export function webp(rgba, w, h, out, { quality, scale = 1, exact = false, gray = false }) {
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

/** Prints and loud pieces under a jacket: greyer and darker. */
function hush(px, k) {
  const c = [toLinear[px[k]], toLinear[px[k + 1]], toLinear[px[k + 2]]];
  const l = c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
  const loud = Math.max(...c) - Math.min(...c);
  const down = Math.min(1, (0.4 - loud) / Math.max(l, 1e-4));
  for (let a = 0; a < 3; a++) px[k + a] = encode(Math.max(0, (l + (c[a] - l) * 0.4) * Math.max(0.3, down)));
}
const encode = (v) => Math.round(255 * Math.min(1, v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));

/** `plain` paints out what is printed on the chest. */
export function bakeTextures(body, out, plain) {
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
        if (plain && r === Region.upper) {
          cloth = smooth(0.09, 0.04, hue) * smooth(0.6, 0.35, Math.abs(Math.log(sc / sm)));
          for (let a = 0; a < 3; a++) px[i * 4 + a] = Math.round(px[i * 4 + a] * cloth + encode(m[a]) * (1 - cloth));
          cloth = 1;
        } else if (r === Region.upper && cloth < 0.5) hush(px, i * 4);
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

/** Squares that repeat and that everybody shares: folds of heavy cloth, pores of skin, weave of cloth. */
export function bakeShared(out) {
  const hash = (x, y, s) => {
    const h = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453;
    return h - Math.floor(h);
  };
  const wrap = (v, n) => ((v % n) + n) % n;
  const noise = (x, y, px, py, s) => {
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const [u, v] = [smooth(0, 1, x - i), smooth(0, 1, y - j)];
    const at = (a, b) => hash(wrap(i + a, px), wrap(j + b, py), s);
    return (at(0, 0) * (1 - u) + at(1, 0) * u) * (1 - v) + (at(0, 1) * (1 - u) + at(1, 1) * u) * v;
  };
  /** Slopes of a height map, and the height itself as gloss or cavity. */
  const save = (name, gain, tone, fn) => {
    const height = new Float32Array(SIZE * SIZE);
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) height[y * SIZE + x] = fn(x / SIZE, y / SIZE);
    const at = (x, y) => height[wrap(y, SIZE) * SIZE + wrap(x, SIZE)];
    const flat = new Uint8Array(SIZE * 3 * SIZE);
    const byte = (v) => Math.max(0, Math.min(255, Math.round(v * 255)));
    for (let y = 0; y < SIZE; y++)
      for (let x = 0; x < SIZE; x++) {
        const row = y * SIZE * 3 + x;
        flat[row] = byte(0.5 - (at(x + 2, y) - at(x - 2, y)) * gain);
        flat[row + SIZE] = byte(0.5 + (at(x, y + 2) - at(x, y - 2)) * gain);
        flat[row + SIZE * 2] = byte(tone(at(x, y)));
      }
    for (const [file, quality, scale] of [[`${name}.n`, 72, 1], [`${name}.n.s`, 66, SMALL / SIZE]]) webp(flat, SIZE * 3, SIZE, join(out, `${file}.webp`), { quality, scale, gray: true });
  };

  // Creases run along slanted lines that bend and fade out.
  const CREASES = [[3, 0, 1, 1.1], [4, 1, 0.75, 1.2], [5, -1, 0.6, 1.2], [3, 3, 0.4, 1.5], [-4, 3, 0.38, 1.5], [7, 2, 0.3, 1.6], [6, -5, 0.2, 1.8], [9, 7, 0.13, 2], [-11, 6, 0.12, 2]];
  save('cloth', 4, (h) => 0.4 + h * 0.3, (u, v) => {
    let h = noise(u * 256, v * 256, 256, 256, 8) * 0.01;
    CREASES.forEach(([a, b, w, bend], i) => {
      const n = Math.max(2, Math.round(Math.hypot(a, b) * 0.6));
      const phase = a * u + b * v + (noise(u * n, v * n, n, n, 10 + i) + noise(u * n * 2, v * n * 2, n * 2, n * 2, 30 + i) * 0.4 - 0.7) * bend;
      const here = smooth(0.3, 0.75, noise(u * n + 0.5, v * n, n, n, 50 + i));
      h += w * here * (Math.exp(-((Math.abs(Math.sin(phase * Math.PI)) / 0.42) ** 2)) - 0.3 * Math.exp(-((Math.abs(Math.cos(phase * Math.PI)) / 0.3) ** 2)));
    });
    return h;
  });

  // Pits at the corners of tiny plates.
  const CELLS = 56;
  save('pores', 1.5, (h) => h, (u, v) => {
    const [x, y] = [u * CELLS + noise(u * 9, v * 9, 9, 9, 3), v * CELLS + noise(u * 9, v * 9, 9, 9, 4)];
    const near = [9, 9];
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++) {
        const [a, b] = [Math.floor(x) + i, Math.floor(y) + j];
        const d = Math.hypot(a + 0.15 + 0.7 * hash(wrap(a, CELLS), wrap(b, CELLS), 1) - x, b + 0.15 + 0.7 * hash(wrap(a, CELLS), wrap(b, CELLS), 2) - y);
        if (d < near[0]) (near[1] = near[0]), (near[0] = d);
        else if (d < near[1]) near[1] = d;
      }
    const depth = 0.4 + 0.6 * noise(u * CELLS, v * CELLS, CELLS, CELLS, 5);
    return 0.9 - depth * (0.6 * Math.exp(-((near[0] / 0.24) ** 2)) + 0.3 * Math.exp(-(((near[1] - near[0]) / 0.12) ** 2)));
  });

  const THREADS = 64;
  save('weave', 1.1, (h) => 0.35 + h * 0.5, (u, v) => {
    const [x, y] = [u * THREADS, v * THREADS];
    const over = wrap(Math.floor(x) + Math.floor(y), 4) < 2;
    const [a, b] = [x - Math.floor(x) - 0.5, y - Math.floor(y) - 0.5];
    const thread = over ? 1 - a * a * 3.4 : 0.85 - b * b * 3.4;
    return thread * (0.8 + 0.2 * noise(u * THREADS, v * THREADS * 0.25, THREADS, THREADS / 4, 7)) + 0.12 * noise(u * 256, v * 256, 256, 256, 9);
  });
}
