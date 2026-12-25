#!/usr/bin/env node
/**
 * node print.mjs <fonts> <pictures> [sheet...]   Printed goods of the market stalls: spines, covers, record sleeves, packaging, trays, seafood, cooked food, price cards and the map of the information pillars.
 * Writes public/assets/street/print.<n>.webp, and src/engine/materials/prints.ts with the place and size of every piece.
 * <fonts>: the OFL families of tools/assets/windows; <pictures>: photographs named in art.mjs, and the trays of trays.mjs.
 */
import { mkdirSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
import { covers, dishes, dry, guides, magazines, packs, prices, sleeves, trays, wet } from './art.mjs';
import { spineRow } from './spines.mjs';

const N = 1024;
const [fonts, pictures] = process.argv.slice(2, 4).map((p) => resolve(p));
const only = process.argv.slice(4).map(Number);
const root = resolve(import.meta.dirname, '../../..');
const out = join(root, 'public/assets/street');
mkdirSync(out, { recursive: true });

/** Metres: height and depth of the books, then pixels of their row and what may stand in it. */
const ROWS = [
  [
    ['pocket', 0.152, 0.106, 160],
    ['manga', 0.18, 0.115, 190],
    ['novel', 0.196, 0.135, 210],
    ['hard', 0.225, 0.16, 232],
    ['magazine', 0.29, 0.21, 178],
  ],
  [
    ['record', 0.315, 0.315, 172],
    ['manga', 0.176, 0.112, 186],
    ['novel', 0.188, 0.13, 206],
    ['hard', 0.24, 0.17, 232],
    ['manual', 0.28, 0.21, 176],
  ],
];
/** Pixels of the strip under a row that shows its books from above, and across one metre of a row. */
const TOP = 6;
const ACROSS = 1280;

const at = (x, y, w, h, body, style = '') => `<div class="cell" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;${style}">${body}</div>`;
const uv = (x, y, w, h) => [x / N, 1 - (y + h) / N, (x + w) / N, 1 - y / N].map((v) => +v.toFixed(4));
const table = { rows: [], covers: [], magazines: [], sleeves: [], packs: [] };
const sheets = [];

ROWS.forEach((rows, sheet) => {
  let [y, html] = [2, ''];
  rows.forEach(([kind, high, deep, h], i) => {
    const row = spineRow(kind, h, N, ACROSS, sheet * 10 + i, pictures);
    html += at(0, y, N, h, row.spines) + at(0, y + h, N, TOP + 4, row.tops);
    const [, v0, , v1] = uv(0, y + 0.5, N, h - 1);
    const [, t0, , t1] = uv(0, y + h + 2, N, TOP - 2);
    table.rows.push({ kind, sheet, high, deep, v: [v0, v1], top: [t0, t1], ends: row.ends.map((x) => +(x / N).toFixed(4)), colors: row.colors });
    y += h + TOP + 4;
  });
  if (y > N) throw new Error(`sheet ${sheet} is ${y} high`);
  sheets.push(html);
});
const lay = (name, items, cols, w, h) => {
  sheets.push(items.map(({ body }, i) => at((i % cols) * w, Math.floor(i / cols) * h, w, h, body)).join(''));
  items.forEach(({ size, color }, i) => table[name].push({ sheet: sheets.length - 1, size, color, uv: uv((i % cols) * w + 1, Math.floor(i / cols) * h + 1, w - 2, h - 2) }));
};
lay('covers', covers, 4, 256, 341);
lay('magazines', magazines, 4, 256, 341);
lay('sleeves', sleeves, 4, 256, 256);
for (const items of [[...packs, ...guides], [...trays, ...dry, ...prices], wet, dishes]) {
  sheets.push(items.map(({ box, body }) => at(...box, body)).join(''));
  for (const { box: [x, y, w, h], size, color, kind } of items) table.packs.push({ kind, sheet: sheets.length - 1, size, color, uv: uv(x + 1, y + 1, w - 2, h - 2) });
}

const NAMES = { MPLUSRounded1c: 'M PLUS Rounded 1c', DotGothic16: 'DotGothic16', DoHyeon: 'Do Hyeon', MaShanZheng: 'Ma Shan Zheng' };
const faces = readdirSync(fonts).filter((f) => f.endsWith('.ttf')).map((f) => {
  const name = f.replace('.ttf', '').replace(/\[.*/, '').split('-')[0];
  const family = NAMES[name] ?? name.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/(Sans|Serif) ?([A-Z]{2})$/, '$1 $2');
  return `@font-face{font-family:"${family}";src:url("${pathToFileURL(join(fonts, f)).href}");font-weight:${f.includes('[') ? '100 900' : f.includes('Medium') ? 500 : f.includes('Condensed-Bold') ? 700 : '100 900'}}`;
}).join('\n');
const CSS = `${faces}
body{margin:0;width:${N}px;height:${N}px;font-family:"Noto Sans JP"}
.cell{position:absolute;overflow:hidden}.cell *{box-sizing:border-box}
.t{position:absolute;white-space:nowrap;line-height:1}.v{writing-mode:vertical-rl}
.p{position:absolute;inset:0;background-size:cover;background-position:center}
`;

const browser = await chromium.launch({ channel: 'chrome', args: ['--disable-gpu', '--allow-file-access-from-files'] });
const page = await browser.newPage({ viewport: { width: N, height: N }, deviceScaleFactor: 2 });
const file = join(out, 'print.html');
for (const [i, body] of sheets.entries()) {
  if (only.length && !only.includes(i)) continue;
  writeFileSync(file, `<!doctype html><meta charset="utf-8"><style>${CSS}</style>${body.replaceAll('pic:', `${pathToFileURL(pictures).href}/`)}`);
  await page.goto(pathToFileURL(file).href);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(300);
  const png = await page.screenshot({ clip: { x: 0, y: 0, width: N, height: N }, omitBackground: true, timeout: 90_000 });
  for (const [name, size, q] of [[`print.${i}.webp`, N, 84], [`print.${i}.s.webp`, 256, 80]]) {
    const small = spawnSync('ffmpeg', ['-v', 'error', '-i', '-', '-vf', `scale=${size}:${size}:flags=lanczos`, '-c:v', 'png', '-f', 'image2pipe', '-'], { input: png, maxBuffer: 1 << 28 });
    const r = spawnSync('cwebp', ['-quiet', '-q', `${q}`, '-m', '6', '-o', join(out, `${name}.tmp`), '--', '-'], { input: small.stdout });
    if (small.status || r.status) throw new Error(`${small.stderr}${r.stderr}`);
    renameSync(join(out, `${name}.tmp`), join(out, name));
  }
}
await browser.close();
rmSync(file);

const list = (items) => items.map((i) => `    ${JSON.stringify(i).replace(/"(\w+)":/g, '$1: ').replaceAll('"', "'").replaceAll(',', ', ')},`).join('\n');
writeFileSync(join(root, 'src/engine/materials/prints.ts'), `/** Written by tools/assets/street/print.mjs. Do not edit. */

/** A picture on one of the sheets: its uv there, metres across and up, and the colour of the thing behind it. */
export interface Print {
  sheet: number;
  uv: readonly number[];
  size: readonly number[];
  color: number;
  kind?: string;
}
/** Books side by side, as seen from the front and from above. \`ends\`: where each one stops, in u, after a leading 0. Metres high and deep. */
export interface PrintRow {
  kind: string;
  sheet: number;
  high: number;
  deep: number;
  v: readonly number[];
  top: readonly number[];
  ends: readonly number[];
  colors: readonly number[];
}

export const PRINT_SHEETS = ${sheets.length};
/** Metres of books along a row. */
export const PRINT_ACROSS = ${N / ACROSS};

export const PRINTS: { rows: readonly PrintRow[]; covers: readonly Print[]; magazines: readonly Print[]; sleeves: readonly Print[]; packs: readonly Print[] } = {
${Object.entries(table).map(([k, items]) => `  ${k}: [\n${list(items)}\n  ],`).join('\n')}
};
`);
