#!/usr/bin/env node
/**
 * Render the game headlessly and save a PNG.
 *   node tools/shot.mjs --out a.png --demo metropolis --hour 21 --weather drizzle --orbit yaw,pitch,dist[,x,y,z]
 *   --walk x,y,z,yaw,pitch   --size 1280x720   --wait 2   --eval "js with __ns"   --ui   --quality high   --perf   --dpr 1
 * Several shots in one browser: repeat --shot "key=value&key=value" (same keys as above).
 */
import { mkdirSync, openSync, closeSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const argv = process.argv.slice(2);
const base = {};
const shots = [];
for (let i = 0; i < argv.length; i++) {
  const key = argv[i].replace(/^--/, '');
  const val = argv[i + 1] === undefined || argv[i + 1].startsWith('--') ? '1' : argv[++i];
  if (key === 'shot') shots.push(Object.fromEntries(new URLSearchParams(val)));
  else base[key] = val;
}
if (!shots.length) shots.push({});

// At most three browsers at once on this machine: the GPU is shared.
const locks = [0, 1, 2].map((i) => join(tmpdir(), `neon-shoal-shot-${i}.lock`));
let lock = null;
while (!lock) {
  for (const l of locks) {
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
const release = () => rmSync(lock, { force: true });
process.on('exit', release);
process.on('SIGINT', () => process.exit(1));
process.on('SIGTERM', () => process.exit(1));

const root = resolve(import.meta.dirname, '..');
const server = await createServer({ root, cacheDir: join(root, '.vite'), server: { port: 0, host: '127.0.0.1', hmr: false, watch: null }, logLevel: 'error' });
await server.listen();
const url = `http://127.0.0.1:${server.httpServer.address().port}/`;
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--enable-gpu', '--use-angle=metal', '--autoplay-policy=no-user-gesture-required'] });
let failed = false;
try {
  let page = null;
  let loaded = '';
  for (const s of shots) {
    const o = { demo: 'metropolis', hour: '21', weather: 'drizzle', size: '1280x720', wait: '1.5', dpr: '1', ...base, ...s };
    const [width, height] = o.size.split('x').map(Number);
    const key = [o.demo, o.size, o.dpr, !!o.ui].join();
    if (key !== loaded) {
      await page?.context().close();
      page = await (await browser.newContext({ viewport: { width, height }, deviceScaleFactor: Number(o.dpr) })).newPage();
      const seen = new Set();
      page.on('console', (m) => {
        const t = m.text();
        if (['error', 'warning'].includes(m.type()) && !seen.has(t) && !t.includes('favicon')) {
          seen.add(t);
          console.log(`[${m.type()}] ${t.slice(0, 1500)}`);
          if (m.type() === 'error' && !t.includes('404')) failed = true;
        }
      });
      page.on('pageerror', (e) => {
        console.log('[pageerror]', e.stack?.slice(0, 1500) ?? e.message);
        failed = true;
      });
      const t0 = Date.now();
      await page.goto(`${url}?demo=${o.demo}${o.ui ? '' : '&noui'}`);
      await page.waitForFunction('document.body.dataset.ready || document.body.dataset.error', undefined, { timeout: 90_000 });
      console.log(`ready in ${Date.now() - t0} ms`);
      loaded = key;
    }
    await page.evaluate((o) => {
      const { engine, scene, game } = window.__ns;
      const n = (v) => v.split(',').map(Number);
      game.setHour(Number(o.hour));
      game.setWeather(o.weather);
      if (o.quality) engine.setQuality(o.quality);
      if (o.walk) {
        const [x, y, z, yaw = 0, pitch = 0] = n(o.walk);
        if (game.view.mode !== 'walk') game.visit();
        scene.walk.place(x, y, z, yaw);
        scene.walk.pitch = pitch;
      } else if (o.orbit) {
        if (game.view.mode === 'walk') game.build();
        const [yaw, pitch, dist, x = 0, y = 6, z = 0] = n(o.orbit);
        Object.assign(scene.orbit, { yaw, pitch, distance: dist });
        scene.orbit.target.set(x, y, z);
        scene.orbit.snap();
      }
      engine.env.hour = Number(o.hour);
      engine.env.weather = o.weather;
      engine.env.settle();
    }, o);
    if (o.eval) console.log('eval:', JSON.stringify(await page.evaluate(o.eval)));
    await page.waitForTimeout(Number(o.wait) * 1000);
    if (o.perf) {
      const p = await page.evaluate(async () => {
        const n = 60;
        const t0 = performance.now();
        for (let i = 0; i < n; i++) await new Promise(requestAnimationFrame);
        const { stats } = window.__ns.engine;
        return { ms: ((performance.now() - t0) / n).toFixed(2), ...stats };
      });
      console.log('perf:', JSON.stringify(p));
    }
    if (o.out) {
      const out = resolve(o.out);
      mkdirSync(dirname(out), { recursive: true });
      await page.screenshot({ path: out });
      console.log('wrote', out);
    }
  }
} catch (e) {
  console.log('FAILED', e.message);
  failed = true;
} finally {
  await browser.close();
  await server.close();
  release();
  process.exit(failed ? 1 : 0);
}
