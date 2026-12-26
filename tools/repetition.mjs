#!/usr/bin/env node
/**
 * Measures how much the city repeats itself. For every district it builds twelve towers and a street, looks at each front
 * squarely in flat light, and compares it with itself moved by storeys and by bays, with its neighbours and with all others.
 * In the browser it then checks itself: copies of the houses must be noticed next door, houses of two districts must not be taken for copies.
 *   node tools/repetition.mjs [--district stacks,canopy] [--out dir] [--root checkout to measure] [--quick] [--sheet]
 * Prints a table and writes <district>.png with the most alike pieces framed, the worst pair in red. --sheet adds
 * <district>-sheet.png: the towers from the front and at an angle, at noon and at night. --quick needs no browser and draws the
 * fronts in plain greys: for trying things out. Exits with 1 if anything fails.
 */
import { closeSync, mkdirSync, openSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { elevations, picture } from './repetition/elevation.mjs';
import { judge, LIMITS } from './repetition/measure.mjs';

const argv = process.argv.slice(2);
const option = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i < 0 ? fallback : argv[i + 1] === undefined || argv[i + 1].startsWith('--') ? true : argv[i + 1];
};
const DISTRICTS = ['stacks', 'yokocho', 'spire', 'foundry', 'canopy', 'vapor'];
const wanted = String(option('district', DISTRICTS.join())).split(',');
const root = resolve(String(option('root', join(import.meta.dirname, '..'))));
const out = resolve(String(option('out', 'repetition')));
const sheets = option('sheet', false);
mkdirSync(out, { recursive: true });

/** For --quick. */
const LEEWAY = 1.2;

let failed = false;
function print(name, rows, since, copies = []) {
  const blank = rows.every((r) => r.others < 0.01);
  const pass = !blank && rows.every((r) => r.pass);
  failed ||= !pass || copies.some((c) => !c.pass);
  const n = (v) => v.toFixed(2).padStart(8);
  console.log(`\n${name}: ${blank ? 'FAIL, blank pictures' : pass ? 'pass' : 'FAIL'}  (${Math.round((Date.now() - since) / 1000)} s)`);
  console.log(`${'front'.padEnd(11)}${['m wide', 'storeys', 'bays', 'beside', 'others', 'twins'].map((h) => h.padStart(8)).join('')}`);
  for (const r of rows) console.log(`${r.name.padEnd(11)}${r.wide.toFixed(1).padStart(8)}${n(r.storeys)}${n(r.bays)}${n(r.beside)}${n(r.others)}${n(r.twins)}  ${r.pass ? 'pass' : `FAIL ${r.why.join(', ')}`}`);
  const middle = (k) => rows.map((r) => r[k]).sort((a, b) => a - b)[rows.length >> 1];
  console.log(`${'median'.padEnd(19)}${Object.keys(LIMITS).map((k) => n(middle(k))).join('')}`);
  if (copies.length) console.log(`copies noticed next door: ${copies.map((c) => `${c.sort} ${c.seen}/${c.all}${c.pass ? '' : ' FAIL'}`).join('; ')}`);
}
/** Every district against the next. */
async function strangers(page) {
  const last = wanted.length > 2 ? wanted.length : wanted.length - 1;
  for (let i = 0; i < last; i++) {
    const j = (i + 1) % wanted.length;
    const { all, taken, pass } = await page.evaluate(([i, j]) => window.meter.strangers(i, j), [i, j]);
    failed ||= !pass;
    console.log(`${i ? '' : '\n'}houses of ${wanted[i]} taken for copies of ${wanted[j]}: ${taken}/${all}${pass ? '' : ' FAIL'}`);
  }
}
const limits = (leeway = 1) => console.log(`\nlimits: ${Object.entries(LIMITS).map(([k, v]) => `${k} ${(v * leeway).toFixed(2)}`).join(', ')}; pictures in ${out}`);

if (option('quick', false)) {
  const server = await createServer({ root, cacheDir: join(root, '.vite'), server: { middlewareMode: true, hmr: false, watch: null, ws: false }, optimizeDeps: { noDiscovery: true, include: [] }, logLevel: 'error' });
  for (const name of wanted) {
    const t0 = Date.now();
    const strips = await elevations((file) => server.ssrLoadModule(`/src/${file}`), DISTRICTS.indexOf(name));
    const rows = judge(strips, LEEWAY);
    writeFileSync(join(out, `${name}-quick.png`), picture(strips, rows));
    print(name, rows, t0);
  }
  limits(LEEWAY);
  await server.close();
  process.exit(failed ? 1 : 0);
}

// Takes its turn with tools/shot.mjs: at most three browsers at once.
let lock = null;
while (!lock) {
  for (const l of [0, 1, 2].map((i) => join(tmpdir(), `neon-shoal-shot-${i}.lock`))) {
    try {
      closeSync(openSync(l, 'wx'));
      lock = l;
      break;
    } catch {
      try {
        if (Date.now() - statSync(l).mtimeMs > 120_000) rmSync(l, { force: true });
      } catch {}
    }
  }
  if (!lock) await new Promise((r) => setTimeout(r, 400));
}
setInterval(() => utimesSync(lock, new Date(), new Date()), 20_000).unref();
process.on('exit', () => rmSync(lock, { force: true }));
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => process.exit(1));

const server = await createServer({ root, cacheDir: join(root, '.vite'), server: { port: 0, host: '127.0.0.1', hmr: false, watch: null, fs: { strict: false } }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--enable-gpu', '--use-angle=metal'] });
try {
  const page = await (await browser.newContext({ viewport: { width: 2200, height: 1000 } })).newPage();
  // Pointer lock would capture the real cursor, even from a headless browser.
  await page.addInitScript(() => (Element.prototype.requestPointerLock = () => Promise.reject(new DOMException('Not for scripts', 'NotAllowedError'))));
  page.on('pageerror', (e) => console.log('[pageerror]', e.message));
  await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/?demo=empty&noui`);
  await page.waitForFunction('document.body.dataset.ready || document.body.dataset.error', undefined, { timeout: 240_000 });
  await page.evaluate(async (url) => (window.meter = await import(url)), `/@fs/${join(import.meta.dirname, 'repetition/page.mjs')}`);
  await page.evaluate(() => window.meter.still(window.__ns));
  const shot = async () => (await page.screenshot({ timeout: 120_000 })).toString('base64');
  for (const name of wanted) {
    const t0 = Date.now();
    const views = await page.evaluate((style) => window.meter.raise(window.__ns, style), DISTRICTS.indexOf(name));
    for (let i = 0; i < views.all; i++) {
      await page.evaluate((i) => window.meter.face(window.__ns, i), i);
      const png = await shot();
      await page.evaluate(([i, png]) => window.meter.straighten(window.__ns, i, png), [i, png]);
    }
    const { rows, copies, image } = await page.evaluate((name) => window.meter.report(name), name);
    writeFileSync(join(out, `${name}.png`), Buffer.from(image, 'base64'));
    print(name, rows, t0, copies);
    if (!sheets) continue;
    for (const [hour, light] of [[12, 'noon'], [22, 'night']])
      for (const turn of [0, 0.72]) {
        await page.evaluate((hour) => window.meter.light(window.__ns, hour), hour);
        for (let i = 0; i < views.towers; i++) {
          await page.evaluate(([i, turn]) => window.meter.face(window.__ns, i, turn), [i, turn]);
          const png = await shot();
          await page.evaluate(([png, row]) => window.meter.keep(png, row), [png, `${light} ${turn}`]);
        }
      }
    writeFileSync(join(out, `${name}-sheet.png`), Buffer.from(await page.evaluate(() => window.meter.contacts()), 'base64'));
    await page.evaluate(() => window.meter.light(window.__ns, window.meter.HOUR));
  }
  await strangers(page);
  limits();
} catch (e) {
  console.log('FAILED', e.message);
  failed = true;
} finally {
  await browser.close();
  await server.close();
  process.exit(failed ? 1 : 0);
}
