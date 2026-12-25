/** node tools/assets/vehicles/drawArt.mjs <out.png>: draws the lettering atlas. */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
import { FONTS, KIT, PLACED, SCALE, SIZE } from './art.mjs';

export async function drawArt(out) {
  const root = resolve(import.meta.dirname, '../../..');
  const css = ['@fontsource/m-plus-rounded-1c/900.css', '@fontsource/dela-gothic-one/400.css', '@fontsource/saira-stencil-one/400.css', '@fontsource/dotgothic16/400.css', '@fontsource-variable/national-park/index.css'];
  const dir = mkdtempSync(join(tmpdir(), 'art-'));
  const method = (f) => (/^(async )?\w+\s*\(/.test(f) && !/^function|^\(/.test(f) ? `function ${f}` : `(${f})`);
  const kit = `{${Object.values(KIT).map((f) => f.toString()).join(',')}}`;
  const cells = Object.values(PLACED).map((c) => `[${JSON.stringify(c)}, ${method(c.draw.toString())}]`);
  writeFileSync(
    join(dir, 'art.html'),
    `<meta charset="utf-8">${css.map((c) => `<link rel="stylesheet" href="${pathToFileURL(join(root, 'node_modules', c))}">`).join('')}
<body style="margin:0"><canvas id="c" width="${SIZE}" height="${SIZE}"></canvas><script>
const F = ${JSON.stringify(FONTS)}; const k = ${kit}; const cells = [${cells.join(',\n')}];
const paint = () => { const g = document.getElementById('c').getContext('2d'); g.clearRect(0, 0, ${SIZE}, ${SIZE});
  for (const [c, draw] of cells) { g.save(); g.translate(c.x, c.y); g.beginPath(); g.rect(0, 0, c.w, c.h); g.clip(); g.scale(${SCALE}, ${SCALE}); draw(g, c.w / ${SCALE}, c.h / ${SCALE}, k, c); g.restore(); } };
window.ready = (async () => { const all = document.fonts; const text = cells.map(([c]) => JSON.stringify(c)).join('') + draws(); 
  for (const f of [F.PLUS, F.DELA, F.STENCIL, F.DOT, F.PARK]) await all.load('40px ' + f, text); await all.ready; paint(); return document.getElementById('c').toDataURL('image/png'); })();
function draws() { return cells.map(([, d]) => d.toString()).join(''); }
</script>`,
  );
  const browser = await chromium.launch({ channel: 'chrome', args: ['--allow-file-access-from-files'] });
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error(String(e)));
  await page.goto(pathToFileURL(join(dir, 'art.html')).href);
  const url = await page.evaluate(() => window.ready);
  writeFileSync(out, Buffer.from(url.split(',')[1], 'base64'));
  await browser.close();
  rmSync(dir, { recursive: true, force: true });
}

if (process.argv[1] === import.meta.filename) await drawArt(process.argv[2]);
