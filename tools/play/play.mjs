// play.mjs <url> <outdir> a|b|c   Plays a production build as a person would; reports errors, failed requests and frame times per step.
import { join, resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { mkdirSync, readFileSync } from 'node:fs';
const [, , url, dir, part] = process.argv, out = resolve(dir);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--enable-gpu', '--use-angle=metal', '--autoplay-policy=no-user-gesture-required'] });
const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 2 })).newPage();
await page.addInitScript(() => (Element.prototype.requestPointerLock = () => Promise.reject(new DOMException('Not for scripts', 'NotAllowedError'))));
let step = 'load', bad = 0;
const say = (k, m) => (bad++, console.log(`!! [${step}] ${k}: ${String(m).slice(0, 300)}`));
page.on('pageerror', (e) => say('pageerror', e.message));
page.on('console', (m) => ['error', 'warning'].includes(m.type()) && say(m.type(), m.text()));
page.on('requestfailed', (r) => say('requestfailed', r.url()));
page.on('response', (r) => r.status() >= 400 && say(r.status(), r.url()));
const ready = () => page.waitForFunction('document.body.dataset.ready || document.body.dataset.error', undefined, { timeout: 300_000 });
const frames = () => page.evaluate(() => {
  window.fr = []; let last = performance.now();
  if (!window.ticking) { window.ticking = true; const t = (n) => (window.fr.push(n - (window.lastT ?? n)), (window.lastT = n), requestAnimationFrame(t)); requestAnimationFrame(t); }
});
const told = () => page.evaluate(() => { const f = window.fr.splice(0).slice(1).sort((a, b) => a - b); return { n: f.length, med: +f[f.length >> 1]?.toFixed(1), p99: +f[Math.floor(f.length * 0.99)]?.toFixed(1), max: +f.at(-1)?.toFixed(0), over25: f.filter((x) => x > 25).length }; });
const run = async (name, f, wait = 1500, pic = true) => {
  step = name;
  try { await f(); await page.waitForTimeout(wait); console.log(name.padEnd(22), JSON.stringify(await told())); } catch (e) { say('step failed', e.message.split('\n')[0]); }
  if (pic) { await page.screenshot({ path: join(out, `${name}.png`), timeout: 120_000 }).catch(() => console.log(name, 'no picture (machine too busy)')); await page.evaluate(() => (window.fr = [])); }
};
const key = (k) => page.keyboard.press(k);
const click = async (x, y) => { await page.mouse.move(x, y, { steps: 5 }); await page.waitForTimeout(120); await page.mouse.down(); await page.mouse.up(); await page.waitForTimeout(450); };
const t0 = Date.now();
await page.goto(url); await ready(); console.log('ready', Date.now() - t0, 'ms', await page.evaluate('document.body.dataset.error ?? "ok"'));
await frames();
await run('01-title', async () => {}, 3000);
await run('02-start', () => page.click('button.start'), 6000);
await page.evaluate(readFileSync(new URL('./player.js', import.meta.url), 'utf8').replace('export function next', 'window.nextStroke = function next'));
await run('03-build', async () => {
  for (let i = 1; i <= (part === 'a' ? 30 : part === 'c' ? 6 : 12); i++) {
    if (i === 3) await page.waitForFunction('__ns.game.lane?.length', undefined, { timeout: 60_000 });
    await page.waitForFunction('!__ns.scene.orbit.flying', undefined, { timeout: 60_000 });
    const { points, key: k } = await page.evaluate((i) => nextStroke(__ns, i), i);
    if (k) await key(String(k));
    if (!points) continue;
    await page.mouse.move(...points[0], { steps: 4 }); await page.waitForTimeout(100); await page.mouse.down();
    for (const p of points.slice(1)) await page.mouse.move(...p, { steps: 8 });
    await page.mouse.up(); await page.waitForTimeout(500);
  }
}, 5000);
if (part === 'a') {
await run('04-undo-redo', async () => { for (let i = 0; i < 6; i++) await key('Meta+z'); await page.waitForTimeout(400); for (let i = 0; i < 6; i++) await key('Meta+Shift+z'); });
await run('05-tools', async () => { await key('x'); await click(800, 480); await key('Meta+z'); await key('c'); await key(']'); await click(800, 480); await key('b'); });
await run('06-orbit', async () => { await page.mouse.move(900, 500); await page.mouse.down({ button: 'right' }); await page.mouse.move(500, 420, { steps: 30 }); await page.mouse.up({ button: 'right' }); for (let i = 0; i < 12; i++) { await page.mouse.wheel(0, -120); await page.waitForTimeout(60); } });
} else if (part === 'c') {
await run('16-photo', () => key('p'), 3000);
await run('17-shoot', () => key('Enter'), 6000);
await run('18-back', async () => { await key('Escape'); await page.waitForTimeout(800); await key('Escape'); }, 2000);
} else {
for (const [n, k] of [['07-guide', 'g'], ['08-lens', 'l'], ['09-clock', 't']]) await run(n, () => key(k), 1500);
await run('10-noon', async () => { const s = page.locator('[aria-valuemax="24"]').first(); const b = await s.boundingBox(); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); }, 4000);
await run('11-menu', async () => { await key('Escape'); await page.waitForTimeout(500); if (!(await page.locator('.menu, [aria-label="City code"]').count())) await key('Escape'); }, 1500);
await run('12-close', () => key('Escape'), 800, false);
await run('13-walk', () => key('v'), 7000);
await run('14-walking', async () => { await page.keyboard.down('w'); await page.waitForTimeout(6000); await page.keyboard.up('w'); }, 300);
await run('15-leave', () => key('Escape'), 4000);
await run('16-photo', () => key('p'), 3000);
await run('17-shoot', () => key('Enter'), 6000);
await run('18-back', async () => { await key('Escape'); await page.waitForTimeout(800); await key('Escape'); }, 2000);
await run('19-hide', async () => { await key('h'); await page.waitForTimeout(800); }, 500);
await run('20-show', () => key('h'), 500, false);
}
const rooms = await page.evaluate('__ns.game.view.rooms');
step = 'reload'; const t1 = Date.now(); await page.reload(); await ready(); console.log('reload', Date.now() - t1, 'ms'); await frames();
await run('21-title-again', async () => {}, 2500);
await run('22-continue', () => page.click('button.start'), 6000);
console.log('rooms before', rooms, 'after', await page.evaluate('__ns.game.view.rooms'), '| mode', await page.evaluate('__ns.game.view.mode'), '| problems', bad);
await browser.close();
