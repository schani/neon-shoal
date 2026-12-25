#!/usr/bin/env node
/**
 * Render the game headlessly and save a PNG.
 *   node tools/shot.mjs --out a.png --demo metropolis --hour 21 --weather drizzle --orbit yaw,pitch,dist[,x,y,z]
 *   --walk x,y,z,yaw,pitch   --size 1280x720   --wait 2 (seconds of the game, which runs at 60 frames a second however slow the machine)   --eval "js with __ns"   --ui   --perf   --dpr 1
 *   --quality performance|high|ultra   --scale 1 (internal resolution; 0 follows the frame rate)
 *   --live (a frame as it is played; otherwise time stops and photo mode's capture accumulates 40 or more)   --stats (luminance percentiles)   --chart (tools/chart.ts instead of the city)
 * Several shots in one browser: repeat --shot "key=value&key=value" (same keys as above).
 */
import { closeSync, existsSync, mkdirSync, openSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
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
// A slow run keeps its place.
setInterval(() => existsSync(lock) && utimesSync(lock, new Date(), new Date()), 20_000).unref();
const release = () => rmSync(lock, { force: true });
process.on('exit', release);
process.on('SIGINT', () => process.exit(1));
process.on('SIGTERM', () => process.exit(1));

/** Runs in the page. Percentiles of display luminance (code values, 0..100) and mean saturation. */
async function measure(png) {
  const image = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
  const g = new OffscreenCanvas(image.width, image.height).getContext('2d');
  g.drawImage(image, 0, 0);
  const { data } = g.getImageData(0, 0, image.width, image.height);
  const levels = new Uint32Array(256);
  let saturation = 0;
  for (let i = 0; i < data.length; i += 4) {
    const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
    levels[Math.round(0.2126 * r + 0.7152 * g + 0.0722 * b)]++;
    const high = Math.max(r, g, b);
    saturation += high ? (high - Math.min(r, g, b)) / high : 0;
  }
  const n = data.length / 4;
  const at = (share) => {
    let sum = 0;
    return Math.round((levels.findIndex((v) => (sum += v) >= share * n) / 255) * 100);
  };
  return { p5: at(0.05), p25: at(0.25), median: at(0.5), p75: at(0.75), p95: at(0.95), p99: at(0.99), saturation: Math.round((saturation / n) * 100) };
}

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
    const o = { demo: 'metropolis', hour: '21', weather: 'drizzle', size: '1280x720', wait: '1.5', dpr: '1', quality: 'high', scale: '1', ...base, ...s };
    const [width, height] = o.size.split('x').map(Number);
    const key = [o.demo, o.size, o.dpr, !!o.ui].join();
    if (key !== loaded) {
      await page?.context().close();
      page = await (await browser.newContext({ viewport: { width, height }, deviceScaleFactor: Number(o.dpr) })).newPage();
      // Pointer lock would capture the real cursor, even from a headless browser.
      await page.addInitScript(() => (Element.prototype.requestPointerLock = () => Promise.reject(new DOMException('Not for scripts', 'NotAllowedError'))));
      await page.addInitScript(() => {
        const next = window.requestAnimationFrame.bind(window);
        let now = performance.now();
        let real = 0;
        // Everybody who asks within one frame gets the same time.
        window.requestAnimationFrame = (f) => next((t) => {
          if (t !== real) now += 1000 / 60;
          real = t;
          f(now);
        });
      });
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
      await page.waitForFunction('document.body.dataset.ready || document.body.dataset.error', undefined, { timeout: 600_000 });
      console.log(`ready in ${Date.now() - t0} ms`);
      loaded = key;
    }
    await page.evaluate((o) => {
      const { engine, scene, game } = window.__ns;
      const n = (v) => v.split(',').map(Number);
      game.setHour(Number(o.hour));
      game.setWeather(o.weather);
      engine.setQuality(o.quality);
      engine.pipeline.pin(Number(o.scale));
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
    if (o.chart) await page.evaluate(async (path) => (await import(path)).show(window.__ns.engine), '/tools/chart.ts');
    if (o.eval) console.log('eval:', JSON.stringify(await page.evaluate(o.eval)));
    // Exposure, light and history settle per frame, and a busy machine draws few of them per second.
    await page.evaluate(async (frames) => {
      const late = performance.now() + 90_000;
      for (let n = 0; n < frames && performance.now() < late; ) {
        await new Promise(requestAnimationFrame);
        if (!window.__ns.engine.busy && !window.__ns.engine.props.library.loading) n++;
      }
    }, Number(o.wait) * 60);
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
      const shoot = () => page.screenshot({ path: out, timeout: 120_000 });
      if (o.live) await shoot();
      else {
        const t0 = Date.now();
        const data = await page.evaluate(async ([w, h]) => {
          const bytes = new Uint8Array(await (await window.__ns.engine.capture(w, h)).arrayBuffer());
          let s = '';
          for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
          return btoa(s);
        }, [width, height]);
        console.log(`still in ${Date.now() - t0} ms`);
        if (o.ui) {
          // Signs and menus go on top.
          await page.evaluate(async (src) => {
            const still = Object.assign(new Image(), { id: 'still', src });
            still.style.cssText = 'position: fixed; inset: 0; width: 100%; height: 100%';
            await still.decode();
            document.querySelector('canvas').after(still);
          }, `data:image/png;base64,${data}`);
          await shoot();
          await page.evaluate(() => document.querySelector('#still').remove());
        } else writeFileSync(out, Buffer.from(data, 'base64'));
      }
      console.log('wrote', out);
      if (o.stats) console.log('stats:', o.out, JSON.stringify(await page.evaluate(measure, readFileSync(out).toString('base64'))));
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
