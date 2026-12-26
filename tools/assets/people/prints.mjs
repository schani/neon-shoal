/** Prints for the backs of jackets: node tools/assets/people/prints.mjs <out.png> draws them in a browser, white on black; `build.mjs shared` packs them. All that is written there is invented. */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

/** Squares in a plane, each way, and planes side by side. */
export const PRINTS = { across: 2, planes: 3, size: 512 };
/** Each on a square of 512 with its middle at 0, by `Paint.finish.w` from 1. */
const DRAWN = [
  (g, t) => { t('潮', 0, -30, 400, DELA); t('TIDE LINE 08', 0, 208, 52, MONO); },
  (g, t) => {
    t('DOCK', 0, -150, 190, STENCIL); t('17', 0, 40, 260, STENCIL);
    for (let i = -4; i < 5; i++) { g.beginPath(); for (const [x, y] of [[-14, 170], [22, 170], [2, 226], [-34, 226]]) g.lineTo(i * 54 + x, y); g.fill(); }
  },
  (g, t, ring) => {
    for (const r of [70, 130, 190, 226]) ring(0, 0, r, r === 226 ? 10 : 4);
    for (let i = 0; i < 72; i++) { g.save(); g.rotate((i * Math.PI) / 36); g.fillRect(204, -1.5, i % 6 ? 10 : 20, 3); g.restore(); }
    g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 190, -1.2, -0.55); g.fill();
    g.fillRect(-226, -2, 452, 4); g.fillRect(-2, -226, 4, 452);
  },
  (g, t) => {
    let [x, s] = [-220, 7];
    while (x < 214) { const w = 3 + ((s = (s * 73 + 11) % 101) % 5) * 4; g.fillRect(x, -190, w, 270); x += w + 4 + (s % 4) * 4; }
    t('4 081 226 730', 0, 122, 58, MONO); t('PROPERTY OF NOBODY', 0, 190, 42, MONO);
  },
  (g, t, ring) => {
    ring(0, 0, 222, 14); ring(0, 0, 176, 3); t('夜', 0, 4, 250, DELA);
    [...'NIGHT CREW · NIGHT CREW · '].forEach((c, i, all) => { g.save(); g.rotate((i * 2 * Math.PI) / all.length); t(c, 0, -199, 34, MONO); g.restore(); });
  },
  (g, t) => { t('04', 0, -20, 430, STENCIL); g.clearRect(-256, -44, 512, 14); g.clearRect(-256, 20, 512, 8); g.clearRect(-256, 58, 512, 22); t('HEAVY LIFT', 0, 208, 62, STENCIL); },
  (g, t, ring) => {
    g.save(); g.beginPath(); g.arc(0, 0, 226, 0, 7); g.clip();
    for (let j = 5; j > -6; j--) for (let i = -4; i < 5; i++) {
      const [x, y] = [i * 104 + (j % 2 ? 52 : 0), -j * 44];
      g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.arc(x, y, 58, 0, 7); g.fill(); g.globalCompositeOperation = 'source-over';
      for (const r of [54, 38, 22]) ring(x, y, r, 7);
    }
    g.restore(); ring(0, 0, 230, 12);
  },
  (g, t, ring) => {
    for (const s of [1, -1]) { g.beginPath(); g.moveTo(-230, 0); g.quadraticCurveTo(0, s * 210, 230, 0); g.quadraticCurveTo(0, s * 160, -230, 0); g.fill(); }
    ring(0, 0, 70, 16); g.beginPath(); g.arc(0, 0, 34, 0, 7); g.fill();
    for (let i = 0; i < 24; i++) { g.save(); g.rotate((i * Math.PI) / 12); g.fillRect(-3, 150 + (i % 2) * 26, 6, 60); g.restore(); }
  },
  (g, t, ring) => {
    for (let i = 0; i < 9; i++) {
      const [y, w] = [-210 + i * 52, 200 - Math.abs(i - 3) * 22];
      g.fillRect(-15, y - 18, 30, 34);
      for (const s of [1, -1]) { g.lineWidth = 6; g.beginPath(); g.moveTo(s * 24, y); g.lineTo(s * (w - 46), y); g.lineTo(s * w, y + 34); g.stroke(); ring(s * (w + 7), y + 42, 9, 6); }
    }
  },
  (g, t) => { [...'修理屋'].forEach((c, i) => t(c, -110, -150 + i * 150, 150, DOT)); ['BONES', 'EYES', 'NERVES', 'CREDIT'].forEach((s, i) => t(s, 100, -180 + i * 74, 56, MONO)); t('24H', 100, 150, 130, STENCIL); },
  (g) => { for (let i = 0; i < 5; i++) { g.beginPath(); for (const [x, y] of [[-200, -210], [0, -90], [200, -210], [200, -150 - i * 6], [0, -30 - i * 6], [-200, -150 - i * 6]]) g.lineTo(x * (1 - i * 0.13), y - 8 + i * 74); g.fill(); } },
  (g, t) => { for (let i = 0; i < 6; i++) { g.save(); g.globalAlpha = 1 - i * 0.15; g.beginPath(); g.rect(-256, -230 + i * 80, 512, 70 - i * 9); g.clip(); t('NO SIGNAL', i % 2 ? 6 * i : -5 * i, -192 + i * 80, 92, DELA); g.restore(); } },
];

async function draw(out) {
  const { chromium } = await import('playwright-core');
  const root = resolve(import.meta.dirname, '../../..');
  const css = ['@fontsource/dela-gothic-one/400.css', '@fontsource/saira-stencil-one/400.css', '@fontsource/dotgothic16/400.css', '@fontsource-variable/national-park/index.css'];
  const { across, planes, size } = PRINTS;
  const dir = mkdtempSync(join(tmpdir(), 'prints-'));
  writeFileSync(
    join(dir, 'prints.html'),
    `<meta charset="utf-8">${css.map((c) => `<link rel="stylesheet" href="${pathToFileURL(join(root, 'node_modules', c))}">`).join('')}<canvas id="c" width="${size * across * planes}" height="${size * across}"></canvas><script>
const [DELA, STENCIL, DOT, MONO] = ['"Dela Gothic One"', '"Saira Stencil One"', 'DotGothic16', '"National Park Variable"'];
const drawn = [${DRAWN.map(String).join(',\n')}];
window.ready = (async () => {
  for (const f of [DELA, STENCIL, DOT, MONO]) await document.fonts.load('40px ' + f, drawn.join(''));
  const canvas = document.getElementById('c'); const sheet = canvas.getContext('2d'); sheet.fillRect(0, 0, canvas.width, canvas.height);
  drawn.forEach((draw, i) => {
    const cell = new OffscreenCanvas(${size}, ${size}); const g = cell.getContext('2d'); g.translate(${size / 2}, ${size / 2}); g.scale(0.94, 0.94); g.fillStyle = g.strokeStyle = '#fff';
    draw(g, (s, x, y, high, font) => { g.font = (font === MONO ? '800 ' : '') + high + 'px ' + font; g.textAlign = 'center'; g.textBaseline = 'middle'; const w = g.measureText(s).width; g.save(); g.translate(x, y); g.scale(Math.min(1, 480 / w), 1); g.fillText(s, 0, 0); g.restore(); },
      (x, y, r, wide) => { g.lineWidth = wide; g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke(); });
    const k = i % ${across * across};
    sheet.drawImage(cell, (Math.floor(i / ${across * across}) * ${across} + (k % ${across})) * ${size}, Math.floor(k / ${across}) * ${size});
  });
  return canvas.toDataURL('image/png');
})();</script>`,
  );
  const browser = await chromium.launch({ channel: 'chrome', args: ['--allow-file-access-from-files'] });
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error(String(e)));
  await page.goto(pathToFileURL(join(dir, 'prints.html')).href);
  const url = await page.evaluate(() => window.ready);
  await browser.close();
  writeFileSync(out, Buffer.from(url.split(',')[1], 'base64'));
  rmSync(dir, { recursive: true, force: true });
}

if (process.argv[1] === import.meta.filename) await draw(process.argv[2]);
