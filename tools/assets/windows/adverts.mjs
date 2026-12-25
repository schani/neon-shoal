/**
 * Pictures and lettering for LED walls.
 *   node tools/assets/windows/adverts.mjs <font folder> <photo folder> [layer ...]
 * films/<layer>.webp and a small one, layers as in src/engine/materials/signage/adverts.ts.
 * The photo folder also holds the backlit heads made by studio.mjs.
 */
import { join, resolve } from 'node:path';
import { shrink, writeWebp } from './image.mjs';
import { openSheet } from './signs/sheet.mjs';

const root = resolve(import.meta.dirname, '../../..');
const [fonts, photos] = process.argv.slice(2, 4).map((p) => resolve(p));
const only = process.argv.slice(4).map(Number);
const { SHOTS, ADVERTS, ADVERT_SIZE: N, LETTERING_LAYER, TICKER_LAYER } = await import(join(root, 'src/engine/materials/signage/adverts.ts'));
const sheet = await openSheet(join(import.meta.dirname, 'signs/advertDesigns.js'), fonts, photos, N);
const save = async (layer, drawings, q, alpha) => {
  if (only.length && !only.includes(layer)) return;
  await sheet.paint(drawings);
  let p = await sheet.shot();
  if (!alpha) {
    const rgb = Buffer.alloc(N * N * 3);
    for (let i = 0; i < N * N; i++) p.copy(rgb, i * 3, i * 4, i * 4 + 3);
    p = rgb;
  }
  const file = join(root, `public/assets/windows/films/${layer}`);
  writeWebp(`${file}.webp`, N, N, p, { q });
  const s = shrink(N, N, p, 2);
  writeWebp(`${file}.s.webp`, s.w, s.h, s.pixels, { q: 68 });
};
try {
  for (const [i, s] of SHOTS.entries()) await save(i, [{ id: `s-${s}`, x: 0, y: 0, w: N, h: N }], 76, false);
  for (let i = 0; i < ADVERTS.length; i += 2) await save(LETTERING_LAYER + i / 2, ADVERTS.slice(i, i + 2).map((a, j) => ({ id: `t-${a.id}`, x: 0, y: j * (N / 2), w: N, h: N / 2 })), 80, true);
  await save(TICKER_LAYER, Array.from({ length: 8 }, (_, i) => ({ id: `r-${i}`, x: 0, y: (i * N) / 8, w: N, h: N / 8 })), 80, true);
} finally {
  await sheet.close();
}
