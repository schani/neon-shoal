/**
 * Prints the letters of letters.ts as distances to their outline, which stay sharp however close one stands.
 *   node tools/assets/windows/letters.mjs <font folder>
 * letters/N.webp: four pages side by side. src/engine/materials/signage/letterInk.ts: where Latin capitals begin and end in their box.
 */
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { shrink, writeWebp } from './image.mjs';
import { openSheet } from './signs/sheet.mjs';

const root = resolve(import.meta.dirname, '../../..');
const fonts = resolve(process.argv[2]);
const { PAGES, LETTER_REACH, LETTER_SIZE: N, lettersOf } = await import(join(root, 'src/engine/materials/signage/letters.ts'));
/** Drawn this many times larger than printed. */
const K = 4;
const VIEW = 2048;

/** Distance of every texel to the nearest one of the set, by the parabolas of Felzenszwalb and Huttenlocher. */
function distance(set, w, h) {
  const FAR = 1e12;
  const d = Float64Array.from(set, (v) => (v ? 0 : FAR));
  const n = Math.max(w, h);
  const [f, v, z] = [new Float64Array(n), new Int32Array(n), new Float64Array(n + 1)];
  const line = (from, step, count) => {
    for (let i = 0; i < count; i++) f[i] = d[from + i * step];
    let k = 0;
    v[0] = 0;
    z[0] = -Infinity;
    z[1] = Infinity;
    for (let q = 1; q < count; q++) {
      let s;
      while ((s = (f[q] + q * q - f[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k])) <= z[k]) k--;
      v[++k] = q;
      z[k] = s;
      z[k + 1] = Infinity;
    }
    for (let q = 0, j = 0; q < count; q++) {
      while (z[j + 1] < q) j++;
      d[from + q * step] = (q - v[j]) ** 2 + f[v[j]];
    }
  };
  for (let x = 0; x < w; x++) line(x, w, h);
  for (let y = 0; y < h; y++) line(y * w, 1, w);
  return d.map(Math.sqrt);
}

const sheet = await openSheet(join(import.meta.dirname, 'signs/letterDesigns.js'), fonts, fonts, VIEW);
const ink = {};
const pages = [];
try {
  for (const page of PAGES) {
    const [w, h] = page === 'print' ? [256, 64] : [128, 128];
    const cols = N / w;
    const out = new Uint8Array(N * N);
    const [bw, bh] = [w * K, h * K];
    const per = (VIEW / bw) * (VIEW / bh);
    const letters = lettersOf(page);
    if (letters.length > (N * N) / (w * h)) throw new Error(`${page}: ${letters.length} letters`);
    for (let first = 0; first < letters.length; first += per) {
      const some = letters.slice(first, first + per).map((c, i) => ({ id: `${page}|${c}`, x: (i % (VIEW / bw)) * bw, y: Math.floor(i / (VIEW / bw)) * bh, w: bw, h: bh }));
      await sheet.paint(some);
      const shot = await sheet.shot();
      for (const [i, { x, y }] of some.entries()) {
        const inside = new Uint8Array(bw * bh);
        let [l, r] = [bw, 0];
        for (let v = 0; v < bh; v++) for (let u = 0; u < bw; u++) if (shot[((y + v) * VIEW + x + u) * 4 + 3] > 127) (inside[v * bw + u] = 1), (l = Math.min(l, u)), (r = Math.max(r, u + 1));
        const [a, b] = [distance(inside, bw, bh), distance(inside.map((v) => 1 - v), bw, bh)];
        const c = letters[first + i];
        if (/^[A-Z]$/.test(c)) (ink[page] ??= {})[c] = [+(l / bw).toFixed(3), +(r / bw).toFixed(3)];
        const [cx, cy] = [((first + i) % cols) * w, Math.floor((first + i) / cols) * h];
        for (let v = 0; v < h; v++)
          for (let u = 0; u < w; u++) {
            let s = 0;
            for (let q = 0; q < K; q++) for (let p = 0; p < K; p++) s += b[(v * K + q) * bw + u * K + p] - a[(v * K + q) * bw + u * K + p];
            out[(cy + v) * N + cx + u] = Math.max(0, Math.min(255, Math.round((0.5 + s / K ** 3 / 2 / LETTER_REACH) * 255)));
          }
      }
    }
    pages.push(out);
  }
} finally {
  await sheet.close();
}
for (let layer = 0; layer * 4 < pages.length; layer++) {
  const wide = N * 4;
  const p = Buffer.alloc(wide * N * 3);
  for (let k = 0; k < 4; k++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) p.fill(pages[layer * 4 + k][y * N + x], (y * wide + k * N + x) * 3, (y * wide + k * N + x) * 3 + 3);
  const file = join(root, `public/assets/windows/letters/${layer}`);
  writeWebp(`${file}.webp`, wide, N, p, { q: 88 });
  const s = shrink(wide, N, p, 1);
  writeWebp(`${file}.s.webp`, s.w, s.h, s.pixels, { q: 62 });
}
writeFileSync(join(root, 'src/engine/materials/signage/letterInk.ts'), `/** Written by tools/assets/windows/letters.mjs: left and right end of each capital, as shares of its box. */\nexport const LETTER_INK: Record<string, Record<string, readonly [number, number]>> = ${JSON.stringify(ink).replaceAll('"', "'").replace(/'([A-Za-z]+)':/g, '$1: ').replaceAll('],', '], ').replaceAll('},', '}, ')};\n`);
