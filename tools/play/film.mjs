// film.mjs <url> <outdir> "name=…&demo=…&hour=…&weather=…&walk=…|orbit=…&s=6&quality=high&dpr=2&size=1280x720&move=yaw,pitch,ahead" …   Films a build at a fixed clock (60 game frames a second, every second one kept), however slow the machine.
import { join, resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
import { spawn } from 'node:child_process';
const [, , url, dir, ...shots] = process.argv, out = resolve(dir);
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--enable-unsafe-webgpu', '--enable-gpu', '--use-angle=metal', '--autoplay-policy=no-user-gesture-required'] });
let page, loaded;
for (const s of shots.map((x) => Object.fromEntries(new URLSearchParams(x)))) {
  const o = { demo: 'metropolis', hour: '21', weather: 'drizzle', s: '6', scale: '0.67', settle: '4', size: '1280x720', dpr: '2', quality: 'high', ...s };
  const [width, height] = o.size.split('x').map(Number);
  if (loaded !== o.demo) {
    await page?.context().close();
    page = await (await browser.newContext({ viewport: { width, height }, deviceScaleFactor: +o.dpr })).newPage();
    await page.addInitScript(() => (Element.prototype.requestPointerLock = () => Promise.reject(new DOMException('Not for scripts', 'NotAllowedError'))));
    await page.addInitScript(() => {
      const next = window.requestAnimationFrame.bind(window);
      let now = performance.now(), real = 0, queue = [];
      window.held = false;
      const pump = (t) => { if (t !== real) now += 1000 / 60; real = t; };
      window.requestAnimationFrame = (f) => (window.held ? (queue.push(f), 0) : next((t) => (window.held ? queue.push(f) : (pump(t), f(now)))));
      window.step = async () => { now += 1000 / 60; const q = queue; queue = []; for (const f of q) f(now); await new Promise(next); };
      window.let = () => { window.held = false; const q = queue; queue = []; for (const f of q) window.requestAnimationFrame(f); };
    });
    page.on('console', (m) => m.type() === 'error' && console.log('[error]', m.text().slice(0, 300)));
    page.on('pageerror', (e) => console.log('[pageerror]', e.message.slice(0, 300)));
    await page.goto(`${url}?demo=${o.demo}&noui`);
    await page.waitForFunction('document.body.dataset.ready || document.body.dataset.error', undefined, { timeout: 600_000 });
    loaded = o.demo;
  }
  await page.evaluate((o) => {
    const { engine, scene, game } = window.__ns, n = (v) => v.split(',').map(Number);
    game.setHour(+o.hour); game.setWeather(o.weather); engine.setQuality(o.quality); engine.pipeline.pin(+o.scale);
    if (o.walk) { const [x, y, z, yaw = 0, pitch = 0] = n(o.walk); if (game.view.mode !== 'walk') game.visit(); scene.walk.place(x, y, z, yaw); scene.walk.pitch = pitch; }
    else { if (game.view.mode === 'walk') game.build(); const [yaw, pitch, dist, x = 0, y = 6, z = 0] = n(o.orbit); Object.assign(scene.orbit, { yaw, pitch, distance: dist }); scene.orbit.target.set(x, y, z); scene.orbit.snap(); }
    engine.env.hour = +o.hour; engine.env.weather = o.weather; engine.env.settle();
  }, o);
  await page.evaluate(async (frames) => { const late = performance.now() + 120_000; for (let n = 0; n < frames && performance.now() < late; ) { await new Promise(requestAnimationFrame); const e = window.__ns.engine; if (!e.busy && !e.props.library.loading) n++; } window.held = true; }, +o.settle * 60);
  const enc = spawn('ffmpeg', ['-y', '-v', 'error', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-crf', '20', '-pix_fmt', 'yuv420p', join(out, `${o.name}.mp4`)], { stdio: ['pipe', 'inherit', 'inherit'] });
  const [dy = 0, dp = 0, ahead = 0] = (o.move ?? '').split(',').map(Number);
  for (let i = 0; i < +o.s * 30; i++) {
    await page.evaluate(async ([dy, dp]) => { for (let k = 0; k < 2; k++) { const { scene, game } = window.__ns; const v = game.view.mode === 'walk' ? scene.walk : scene.orbit; v.yaw += dy / 60; v.pitch += dp / 60; await window.step(); } }, [dy, dp]);
    const shot = await page.screenshot({ type: 'jpeg', quality: 92, scale: 'css', timeout: 120_000 });
    if (!enc.stdin.write(shot)) await new Promise((r) => enc.stdin.once('drain', r));
  }
  enc.stdin.end(); await new Promise((r) => enc.on('close', r));
  await page.evaluate(() => window.let()); console.log('filmed', o.name);
}
await browser.close();
