/**
 * node art.mjs <raw models> <fonts>   Pictures that no scan covers, for models.mjs: drinks machine, lantern paper, meter dial, lacquer, rope.
 * Colour and emissive pictures go to <raw>/../gen/kit/. Fonts are OFL: Dela Gothic One, Yuji Boku, Barlow Condensed.
 */
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { png } from './images.mjs';
import { PALETTE } from './kit.mjs';

const [, , raw, fonts] = process.argv;
const out = resolve(raw, '../gen/kit');
mkdirSync(out, { recursive: true });

const face = (name, file) => `@font-face{font-family:${name};src:url("file://${resolve(fonts, file)}")}`;
const css = `${face('Dela', 'DelaGothicOne-Regular.ttf')}${face('Yuji', 'YujiBoku-Regular.ttf')}${face('Barlow', 'BarlowCondensed-Bold.ttf')}*{box-sizing:border-box;margin:0}body{position:relative;overflow:hidden;background:#222}body>div,svg{position:absolute}`;
const at = (x, y, w, h, style, html = '') => `<div style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;overflow:hidden;${style}">${html}</div>`;

// ---- drinks machine: the regions are listed in models.mjs as ART -----------------------------------------------------
const drinks = [
  ['潮', 'SHIO', '#0d47a1', '#e8f4ff'], ['珈琲', 'BLACK', '#1b120c', '#d9b98a'], ['緑茶', 'GREEN TEA', '#1f6b36', '#f3f7d8'], ['檸檬', 'LEMON', '#f4c400', '#184a9c'],
  ['桃', 'PEACH', '#f59bab', '#fff'], ['炭酸', 'SODA', '#c4d9e8', '#0b4f8a'], ['麦茶', 'BARLEY', '#8a4b16', '#fbe9c8'], ['蜜柑', 'MIKAN', '#ef6c00', '#fff'],
  ['水', 'WATER', '#e9f6fd', '#1376b8'], ['紅茶', 'TEA', '#7d1420', '#f5dfb0'], ['乳', 'MILK', '#fafafa', '#c62828'], ['葡萄', 'GRAPE', '#4a1a6b', '#e9d3ff'],
  ['コーラ', 'KOLA', '#b3121d', '#fff'], ['力', 'POWER', '#141414', '#f5d90a'], ['抹茶', 'MATCHA', '#5b7f2b', '#fff'], ['雷', 'VOLT', '#00897b', '#f7ff3c'],
];
const label = ([jp, en, back, ink], k) =>
  at((k % 8) * 128, 180 + Math.floor(k / 8) * 160, 128, 160, `background:linear-gradient(${back} 0 58%,${ink} 58% 61%,${back} 61% 88%,${ink} 88%);color:${ink};text-align:center`,
    `<div style="font:${jp.length > 2 ? 26 : 50}px/84px Dela">${jp}</div><div style="font:26px/40px Barlow;letter-spacing:1px">${en}</div>`);
const price = (k) => {
  const hot = k % 8 > 5;
  return at(k * 128, 500, 128, 60, `background:#e9edf0;border:2px solid #9aa`,
    `<div style="background:${hot ? '#d32f2f' : '#1565c0'};color:#fff;font:15px/22px Dela;text-align:center">${hot ? 'あったか〜い' : 'つめた〜い'}</div><div style="font:26px/32px Barlow;padding-left:8px;color:#111">¥${[130, 130, 160, 110, 150, 120, 130, 140][k]}<span style="float:right;margin:6px 8px;width:36px;height:20px;border-radius:4px;background:#7CFF9B"></span></div>`);
};
const wave = (c, y) => `<path fill="${c}" d="M0 ${y}Q64 ${y - 40} 128 ${y}T256 ${y}T384 ${y}T512 ${y}T640 ${y}T768 ${y}T896 ${y}T1024 ${y}V600H0Z"/>`;
const vending = [
  at(0, 0, 1024, 180, 'background:linear-gradient(#fdfefe,#dff1fb);color:#c4161c;font:88px/170px Dela;padding-left:44px;white-space:nowrap', `<svg width="1024" height="180" style="left:0;top:0">${wave('#1e88c7', 150)}${wave('#0b4f8a', 172)}</svg><span style="position:relative">しおざい<span style="font:74px Barlow;color:#0b4f8a;margin-left:36px;letter-spacing:4px">SHIOZAI DRINKS</span></span>`),
  ...drinks.map(label),
  ...drinks.slice(0, 8).map((_, k) => price(k)),
  at(0, 560, 256, 464, 'background:#c9ced2', [
    at(40, 26, 176, 58, 'position:absolute;background:#06130b;color:#5dff8f;font:38px/56px Barlow;text-align:right;padding-right:12px;border:3px solid #555', '¥ 0'),
    at(40, 110, 84, 84, 'position:absolute;background:#8d9499;border-radius:8px;border:3px solid #666', at(37, 14, 8, 50, 'position:absolute;background:#111')),
    at(140, 110, 76, 84, 'position:absolute;background:#33383c;border-radius:6px', at(8, 34, 60, 8, 'position:absolute;background:#7CFF9B')),
    at(40, 216, 176, 74, 'position:absolute;background:#1565c0;color:#fff;font:21px/36px Dela;text-align:center;border-radius:6px', '電子マネー<br>PAY HERE'),
    at(40, 312, 176, 110, 'position:absolute;color:#333;font:17px/24px Barlow', '硬貨 10 50 100 500<br>紙幣 1000<br>TEL 03-0000-0000<br>No. 4471-B'),
  ].join('')),
  at(256, 560, 256, 256, 'background:radial-gradient(#ffffff 30%,#dcecf5 100%)'),
  at(256, 816, 256, 208, 'background:#15171a;color:#9aa4ab;font:34px/60px Dela;text-align:center;padding-top:60px', '取出口<br>PUSH'),
  at(512, 560, 512, 464, 'background:#0b4f8a;color:#fff', `<svg width="1024" height="464" style="left:0;top:0">${wave('#1e88c7', 250)}${wave('#7cc4ea', 330)}${wave('#ffffff', 390)}</svg><div style="position:relative;font:150px/230px Dela;text-align:center">潮騒</div>`),
];
const glow = [at(0, 0, 1024, 1024, 'background:#000'), at(0, 0, 1024, 180, 'background:#fff'), at(0, 180, 1024, 320, 'background:#666'), ...drinks.slice(0, 8).map((_, k) => at(k * 128 + 80, 526, 40, 24, 'background:#fff')), at(43, 589, 170, 52, 'background:#aaa'), at(148, 704, 60, 8, 'background:#fff'), at(256, 560, 256, 256, 'background:#fff')];

// ---- lantern paper: round lantern above, long one below; the picture goes once round -------------------------------------
const paper = (lit) => {
  const ink = lit ? '#070402' : '#14100d';
  const half = (y, ribs, word, size, long) => {
    const words = [0.25, 0.75].map((x) => at(x * 1024 - 200, 0, 400, 512, `position:absolute;color:${ink};text-align:center;font:${size}px/${long ? size * 0.98 : 500}px Yuji;${long ? 'padding-top:36px' : ''};transform:scaleX(${long ? 0.62 : 0.8})`, word));
    const lines = Array.from({ length: ribs }, (_, k) => at(0, ((k + 0.5) / ribs) * 512 - 3, 1024, 6, `position:absolute;background:linear-gradient(transparent,rgba(${lit ? '0,0,0,.62' : '70,40,20,.5'}),transparent)`));
    const back = lit ? 'linear-gradient(#5a5a5a,#e4e4e4 32%,#fff 58%,#c4c4c4 82%,#5a5a5a)' : 'linear-gradient(#c9b089,#efe0c0 30%,#f4e7cb 60%,#c9b089)';
    const band = lit ? '#0a0a0a' : '#1a1512';
    return at(0, y, 1024, 512, `background:${back}`, words.join('') + lines.join('') + at(0, 0, 1024, 16, `position:absolute;background:${band}`) + at(0, 496, 1024, 16, `position:absolute;background:${band}`));
  };
  return [half(0, 13, '酒', 300, false), half(512, 22, '居<br>酒<br>屋', 150, true)];
};

// ---- meter dial ----------------------------------------------------------------------------------------------------------
const meter = [
  at(0, 0, 512, 512, 'background:#e9e6dc;color:#1a1a1a'),
  at(90, 90, 332, 90, 'background:#111;color:#f4f1e6;font:80px/88px Barlow;letter-spacing:26px;padding-left:18px', '04712'),
  at(364, 96, 52, 78, 'background:#b01818;color:#fff;font:74px/78px Barlow;text-align:center', '6'),
  at(90, 200, 332, 26, 'font:26px/26px Barlow;color:#222', 'kWh &nbsp; 単相3線式 &nbsp; 100V 30A'),
  at(60, 262, 392, 46, 'background:#2b2b2b;border-top:14px solid #c3c7c9;border-bottom:14px solid #8d9295'),
  at(230, 270, 44, 30, 'background:#c41515'),
  at(90, 340, 332, 90, 'font:30px/40px Barlow;color:#222;border:3px solid #333;padding:4px 10px', 'No. 88-20417<br>検定 2061.04'),
];

// ---- flat colours ----------------------------------------------------------------------------------------------------------
const cells = (style) => Object.values(PALETTE).map((c, k) => at((k % 8) * 32, Math.floor(k / 8) * 32, 32, 32, `background:${style(c)}`));

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage();
const shoot = async (name, size, parts) => {
  await page.setViewportSize({ width: size, height: size });
  await page.goto(`file://${resolve(fonts)}/`);
  await page.setContent(`<style>${css}</style>${parts.join('')}`);
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: join(out, `${name}.png`) });
};
await shoot('vending', 1024, vending);
await shoot('vending_glow', 1024, glow);
await shoot('paper', 1024, paper(false));
await shoot('paper_glow', 1024, paper(true));
await shoot('meter', 512, meter);
await shoot('white', 256, [at(0, 0, 256, 256, 'background:#fff')]);
await shoot('palette', 256, cells(([hex]) => hex));
await shoot('palette_arm', 256, cells(([, rough, metal]) => `rgb(255,${rough * 255},${metal * 255})`));

// ---- lacquer of a two-wheeler, 1.5 m from the ground up, with a number plate and a sticker along the top ---------------------
/** Runs in the page. `arm`: occlusion, roughness and metal instead of colour. */
const drawLacquer = (arm) => {
  const n = 1024;
  const g = Object.assign(document.body.appendChild(document.createElement('canvas')), { width: n, height: n }).getContext('2d');
  const hash = (x, y) => ((Math.sin((((x % 64) + 64) % 64) * 127.1 + y * 311.7) * 43758.5453) % 1 + 1) % 1;
  const noise = (x, y) => {
    const [i, j] = [Math.floor(x), Math.floor(y)];
    const [u, v] = [x - i, y - j].map((t) => t * t * (3 - 2 * t));
    return (hash(i, j) * (1 - u) + hash(i + 1, j) * u) * (1 - v) + (hash(i, j + 1) * (1 - u) + hash(i + 1, j + 1) * u) * v;
  };
  const step = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const all = g.createImageData(n, n);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const [x, y] = [i / 2, j / 2];
      const high = (1 - j / n) * 1.5;
      const cloud = noise(x / 16, y / 16) * 0.6 + noise(x / 4, y / 4) * 0.4;
      const run = noise(x / 2, y / 32);
      const splash = step(0.8, 0.9, noise(x / 2, y / 2 + 90)) * step(0.75, 0.3, high);
      const dirt = Math.min(1, step(0.55, 0.2, high + (cloud - 0.5) * 0.35) * (0.45 + 0.55 * cloud) + splash * 0.6 + step(0.72, 1, run) * step(1, 0.5, high) * 0.25);
      const scratch = step(0.972, 0.99, noise(x / 32 + y / 9, y / 1.4 + x / 40));
      const c = arm ? [255, 255 * (0.13 + 0.08 * cloud + 0.62 * dirt + 0.2 * scratch), 0] : [0, 1, 2].map((k) => [238, 238, 236][k] * (1 - dirt) + [92, 78, 62][k] * dirt - scratch * 45);
      all.data.set([...c, 255], (j * n + i) * 4);
    }
  g.putImageData(all, 0, 0);
  g.scale(2, 2);
  const text = (font, color, words, x, y) => { g.font = font; g.fillStyle = arm ? 'transparent' : color; g.fillText(words, x, y); };
  const board = (color, x, y, w, h) => { g.fillStyle = arm ? 'rgb(255,110,0)' : color; g.fillRect(x, y, w, h); };
  g.textAlign = 'center';
  board('#e3b51c', 0, 0, 196, 112);
  text('26px Dela', '#1c2c5a', '潮見市 88', 98, 34);
  text('64px Barlow', '#1c2c5a', '44 · 71', 98, 96);
  board('#17508f', 208, 4, 296, 108);
  text('50px Dela', '#f3ead2', '速達', 356, 56);
  text('38px Barlow', '#f3ead2', 'NIGHT EXPRESS', 356, 98);
};
for (const arm of [false, true]) {
  await page.setViewportSize({ width: 1024, height: 1024 });
  await page.setContent(`<style>${css}</style><span style="font-family:Dela">潮</span><span style="font-family:Barlow">4</span>`);
  await page.evaluate(() => Promise.all(['26px Dela', '64px Barlow'].map((f) => document.fonts.load(f, '潮4'))));
  await page.evaluate(() => document.body.replaceChildren());
  await page.evaluate(drawLacquer, arm);
  await page.screenshot({ path: join(out, `lacquer${arm ? '_arm' : ''}.png`) });
}
await browser.close();

// ---- rope: three strands laid round each other; one turn of the lay per picture ----------------------------------------------
const N = 256;
const hash = (x, y) => ((Math.sin(x * 127.1 + y * 311.7) * 43758.5453) % 1 + 1) % 1;
const height = (x, y) => {
  const s = (((x / N) * 3 + (y / N) * 3) % 1 + 1) % 1;
  const round = Math.sqrt(Math.max(0, 1 - (s * 2 - 1) ** 2));
  const fibre = Math.sin((s * 7 - (y / N) * 6) * Math.PI * 2) * 0.5 + 0.5;
  return round * 0.85 + fibre * 0.15;
};
const color = Buffer.alloc(N * N * 3);
const normal = Buffer.alloc(N * N * 3);
for (let y = 0; y < N; y++)
  for (let x = 0; x < N; x++) {
    const h = height(x, y);
    const k = (0.3 + 0.7 * h) * (0.86 + 0.14 * hash(x >> 1, y >> 1));
    color.set([186 * k, 158 * k, 112 * k].map(Math.round), (y * N + x) * 3);
    const [dx, dy] = [(height(x + 1, y) - height(x - 1, y)) * 9, (height(x, y + 1) - height(x, y - 1)) * 9];
    const l = Math.hypot(dx, dy, 1);
    normal.set([-dx / l, dy / l, 1 / l].map((c) => Math.round((c * 0.5 + 0.5) * 255)), (y * N + x) * 3);
  }
png(join(out, 'rope.png'), color, N, N);
png(join(out, 'rope_normal.png'), normal, N, N);
console.log('kit pictures in', out);
