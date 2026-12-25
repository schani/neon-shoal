/**
 * Indoor HDRIs (Poly Haven, CC0) → rooms for interior mapping.
 *   node tools/assets/windows/rooms.mjs <folder for downloads> [--preview out.ppm]
 * Each room is one square picture: the box behind the pane in one-point perspective, back wall in the middle. See roomList.ts.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { ROOM_BACK as BACK, ROOM_CURVE as CURVE, ROOMS } from '../../../src/engine/materials/windows/roomList.ts';
import { readHdr, shrink, writeWebp } from './image.mjs';

const [cache, flag, previewPath] = process.argv.slice(2);
const root = resolve(import.meta.dirname, '../../..');
const out = join(root, 'public/assets/windows/rooms');
const SIZE = 1024;
const EYE = 1.55;
/** Where the photographer stood, as a share of the depth. */
const STAND = 0.4;
const RES = flag ? '1k' : '2k';

mkdirSync(cache, { recursive: true });
const fetched = new Map();
const panorama = (id) => {
  const file = join(cache, `${id}_${RES}.hdr`);
  if (!existsSync(file)) {
    const r = spawnSync('curl', ['-sf', '-A', 'game-asset-fetch/1.0', '-o', file, `https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/${RES}/${id}_${RES}.hdr`]);
    if (r.status) throw new Error(`cannot fetch ${id}`);
  }
  if (!fetched.has(id)) {
    fetched.clear();
    fetched.set(id, readHdr(file));
  }
  return fetched.get(id);
};

/** Bilinear lookup along a direction. */
const look = ({ w, h, data }, x, y, z, back, into) => {
  const u = ((back + Math.atan2(x, z) / (2 * Math.PI) + 2) % 1) * w - 0.5;
  const v = Math.min(h - 1.001, Math.max(0, (Math.acos(y / Math.hypot(x, y, z)) / Math.PI) * h - 0.5));
  const x0 = Math.floor(u);
  const y0 = Math.floor(v);
  const [fx, fy] = [u - x0, v - y0];
  const at = (i, j) => (j * w + ((i + w) % w)) * 3;
  const [a, b, c, d] = [at(x0, y0), at(x0 + 1, y0), at(x0, y0 + 1), at(x0 + 1, y0 + 1)];
  for (let k = 0; k < 3; k++) into[k] = (data[a + k] * (1 - fx) + data[b + k] * fx) * (1 - fy) + (data[c + k] * (1 - fx) + data[d + k] * fx) * fy;
};

function unwrap({ id, back, size: [W, H, D], gain = 1, cap = 60 }, size) {
  const pano = panorama(id);
  const linear = new Float32Array(size * size * 3);
  const c = [0, 0, 0];
  const s = [0, 0, 0];
  const tap = [0.25, 0.75];
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      s.fill(0);
      for (const sy of tap)
        for (const sx of tap) {
          // Picture → box: inside BACK is the far wall, outside it the wall that is hit first.
          const px = ((i + sx) / size) * 2 - 1;
          const py = 1 - ((j + sy) / size) * 2;
          const k = Math.max(BACK, Math.abs(px), Math.abs(py));
          const z = Math.min(1, (1 / k - 1) / (1 / BACK - 1));
          look(pano, (px / k) * W * 0.5, (py / k + 1) * 0.5 * H - (EYE * H) / 2.75, (z - STAND) * D, back, c);
          for (let q = 0; q < 3; q++) s[q] += c[q] / 4;
        }
      linear.set(s, (j * size + i) * 3);
    }
  // Same brightness for every room, and most of the photograph's own colour cast removed: the shader chooses the lamps.
  const lum = [];
  const mean = [0, 0, 0];
  let n = 0;
  for (let i = 0; i < size * size; i += 5) {
    const l = linear[i * 3] * 0.2126 + linear[i * 3 + 1] * 0.7152 + linear[i * 3 + 2] * 0.0722;
    lum.push(l);
  }
  const sorted = [...lum].sort((a, b) => a - b);
  const mid = sorted[Math.floor(sorted.length * 0.55)];
  for (let i = 0; i < size * size; i += 5) {
    if (lum[i / 5] > sorted[Math.floor(sorted.length * 0.9)]) continue;
    for (let q = 0; q < 3; q++) mean[q] += linear[i * 3 + q];
    n++;
  }
  const grey = (mean[0] * 0.2126 + mean[1] * 0.7152 + mean[2] * 0.0722) / n;
  const white = mean.map((m) => (grey / (m / n)) ** 0.8);
  const scale = (0.22 * gain) / mid;
  const pixels = Buffer.alloc(size * size * 3);
  for (let i = 0; i < size * size; i++)
    for (let q = 0; q < 3; q++) {
      const x = Math.min(cap, linear[i * 3 + q] * white[q] * scale);
      const t = x / (1 + CURVE * x);
      pixels[i * 3 + q] = Math.round(255 * (t <= 0.0031308 ? t * 12.92 : 1.055 * t ** (1 / 2.4) - 0.055));
    }
  return pixels;
}

if (flag) {
  // What a passer-by sees: straight on and from the side, through a pane 2 m wide.
  const [tw, th] = [240, 180];
  const cols = 8;
  const sheet = Buffer.alloc(tw * cols * th * Math.ceil((ROOMS.length * 2) / cols) * 3);
  const layer = 512;
  ROOMS.forEach((r, n) => {
    const p = unwrap(r, layer);
    const [W, H, D] = r.size;
    for (const [v, yaw] of [0.12, 0.75].entries()) {
      const tile = n * 2 + v;
      for (let j = 0; j < th; j++)
        for (let i = 0; i < tw; i++) {
          const [x, y] = [((i + 0.5) / tw) * 2.4 - 1.2, 0.8 + (1 - (j + 0.5) / th) * 1.8];
          const d = [Math.sin(yaw) + (x / 1.2) * 0.25, (y - 1.7) * 0.2, Math.cos(yaw)];
          const o = [x + W / 2, (y * H) / 2.75, 0];
          const t = Math.min(...[W, H, D].map((s, k) => (d[k] > 0 ? (s - o[k]) / d[k] : d[k] < 0 ? -o[k] / d[k] : 1e9)));
          const q = o.map((s, k) => s + d[k] * t);
          const k = 1 / (1 + (q[2] / D) * (1 / BACK - 1));
          const u = Math.min(layer - 1, Math.max(0, Math.floor((0.5 + (q[0] / W - 0.5) * k) * layer)));
          const w = Math.min(layer - 1, Math.max(0, Math.floor((0.5 - (q[1] / H - 0.5) * k) * layer)));
          const at = ((Math.floor(tile / cols) * th + j) * tw * cols + (tile % cols) * tw + i) * 3;
          for (let q3 = 0; q3 < 3; q3++) sheet[at + q3] = p[(w * layer + u) * 3 + q3];
        }
    }
  });
  writeFileSync(previewPath, Buffer.concat([Buffer.from(`P6\n${tw * cols} ${sheet.length / (tw * cols * 3)}\n255\n`), sheet]));
} else
  ROOMS.forEach((r, i) => {
    const p = unwrap(r, SIZE);
    writeWebp(join(out, `${i}.webp`), SIZE, SIZE, p, { q: 80 });
    const s = shrink(SIZE, SIZE, p, 2);
    writeWebp(join(out, `${i}.s.webp`), s.w, s.h, s.pixels, { q: 72 });
  });
