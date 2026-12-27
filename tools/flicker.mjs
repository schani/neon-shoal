#!/usr/bin/env node
/**
 * Looks for flicker: 60 frames as they are played, while the camera walks on or turns. Follows every point of the picture, on what stands and on what
 * moves, and counts those whose brightness goes back and forth.
 *   node tools/flicker.mjs [--view stacks,boat] [--time night,rain,day,wet] [--out dir] [--root checkout] [--size 1600x900] [--quality high] [--scale 0.67] [--wait 3]
 *     [--rate 20] pictures a second, as on a slow machine   [--relief 2] features given up, see `Governor`   [--pace 1.2] metres a second
 *   Any other place: --view "name:walk=x,y,z,yaw,pitch;name:orbit=yaw,pitch,distance,x,y,z", also with hour, weather and pace. boat=sampan aims at the first
 *   boat of that model at a quay, town=first opens another town, eval=js runs in the page first.
 * Writes <view>-<time>.png, where red to yellow points flicker and those are grey that were not in sight for long enough, and …-strip.png, the worst places
 * followed from picture to picture. Exits with 1 if a view is over the limit.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { launch } from './bench/visit.mjs';
import { serve } from './bench/serve.mjs';

/** The most points of a view that may flicker, in percent. */
const LIMIT = 0.5;
/** Of 255; turns of brightness smaller than that count as film grain. */
const SWING = 10;
/** Turns within 60 frames from which a point flickers. */
const TURNS = 5;

const VIEWS = {
  stacks: 'walk=-52.0,1.7,-9.9,-2.214,0.05',
  yokocho: 'walk=7.4,1.7,-48.2,-2.214,0.05',
  spire: 'walk=49,1.7,-17,2.498,0.08',
  foundry: 'walk=29,1.7,53,0.928,0.05',
  canopy: 'walk=-12.2,1.7,64.6,5.64,0.05',
  vapor: 'walk=-50.4,1.7,70.3,5.585,0.06',
  pier: 'walk=-77.55,1.7,-42.3,2.55,-0.55',
  boat: 'boat=sampan&orbit=0.6,0.45,6',
  canyon: 'orbit=2.2,0.2,46,10,14,-10',
  harbour: 'orbit=-0.6,0.1,125,-12,4,18',
  aerial: 'orbit=5.6,0.2,120,-14,7,17',
  first: 'town=first&orbit=0.7,0.21,45,0,6,0',
};
const TIMES = { night: 'hour=21&weather=clear', rain: 'hour=21&weather=drizzle', day: 'hour=11&weather=clear', wet: 'hour=11&weather=drizzle' };

const o = { out: 'flicker', root: join(import.meta.dirname, '..'), size: '1600x900', scale: '0.67', quality: 'high', relief: '0', rate: '60', frames: '60', wait: '3', pace: '1.2', view: Object.keys(VIEWS).join(), time: Object.keys(TIMES).join() };
for (let i = 2; i < process.argv.length; i += 2) o[process.argv[i].replace(/^--/, '')] = process.argv[i + 1];
const places = o.view.includes(':') ? o.view.split(';').map((v) => [v.slice(0, v.indexOf(':')), v.slice(v.indexOf(':') + 1)]) : o.view.split(',').map((v) => [v, VIEWS[v]]);
const wanted = places.flatMap(([name, spec]) => (/(^|&)hour=/.test(spec) ? [[name, spec]] : o.time.split(',').map((t) => [`${name}-${t}`, `${spec}&${TIMES[t]}`])));
mkdirSync(o.out, { recursive: true });

const server = await serve(resolve(o.root));
const browser = await launch();
let failed = false;
try {
  const [width, height] = o.size.split('x').map(Number);
  const page = await (await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 })).newPage();
  await page.addInitScript({ path: join(import.meta.dirname, 'flicker/page.js') });
  const seen = new Set();
  page.on('console', (m) => m.type() === 'error' && !seen.has(m.text()) && (seen.add(m.text()), console.log(`[error] ${m.text().slice(0, 600)}`)));
  page.on('pageerror', (e) => console.log('[pageerror]', e.message));
  let town = 'metropolis';
  await page.goto(`${server.url}?demo=${town}&noui`);
  await page.waitForFunction('document.body.dataset.ready || document.body.dataset.error', undefined, { timeout: 240_000 });
  for (const [name, spec] of wanted) {
    const v = { town: 'metropolis', pace: o.pace, ...Object.fromEntries(new URLSearchParams(spec)) };
    if (v.town !== town) await page.evaluate((name) => (window.__ns.game.build(), window.__ns.game.openDemo(name, true)), (town = v.town));
    await page.evaluate(({ quality, scale, relief, ...v }) => {
      const { engine, scene, game } = window.__ns;
      const n = (list) => list.split(',').map(Number);
      game.setHour(Number(v.hour));
      game.setWeather(v.weather);
      engine.setQuality(quality);
      engine.pipeline.governor.relief = Number(relief);
      engine.pipeline.pin(Number(scale));
      engine.pipeline.pace.every = 1;
      engine.pipeline.lens.grain = 0;
      // Falling drops (LAYER_FLEETING) flash by; what they wet is looked at.
      engine.scene.traverse((o) => o.isMesh && o.layers.mask === 1 << 3 && o.layers.disableAll());
      if (v.walk) {
        const [x, y, z, yaw, pitch] = n(v.walk);
        if (game.view.mode !== 'walk') game.visit();
        scene.walk.place(x, y, z, yaw);
        scene.walk.pitch = pitch;
      } else {
        if (game.view.mode === 'walk') game.build();
        let [yaw, pitch, distance, x = 0, y = 6, z = 0] = n(v.orbit);
        const boat = v.boat && scene.life.boats.boats.find((b) => b.berth !== null && b.craft.model === v.boat);
        if (boat) ({ x, z } = boat), (y = 1);
        Object.assign(scene.orbit, { yaw, pitch, distance });
        scene.orbit.target.set(x, y, z);
        scene.orbit.snap();
      }
      engine.env.hour = Number(v.hour);
      engine.env.weather = v.weather;
      engine.env.settle();
      // A flash of lightning is no flicker.
      engine.env.nextStrike = Infinity;
    }, { quality: o.quality, scale: o.scale, relief: o.relief, ...v });
    if (v.eval) console.log('eval:', JSON.stringify(await page.evaluate(v.eval)));
    await page.evaluate(([n, rate]) => (window.flicker.pace(rate), window.flicker.play(n)), [Number(o.wait) * 60, Number(o.rate)]);
    const found = await page.evaluate((a) => window.flicker.measure(a), { frames: Number(o.frames), swing: SWING, turns: TURNS, worst: 5, film: 12, pace: Number(v.pace) });
    writeFileSync(join(o.out, `${name}.png`), Buffer.from(found.map, 'base64'));
    if (found.strip) writeFileSync(join(o.out, `${name}-strip.png`), Buffer.from(found.strip, 'base64'));
    const bad = found.share * 100 > LIMIT;
    failed ||= bad;
    console.log(`${name.padEnd(14)} ${(found.share * 100).toFixed(2).padStart(5)} % of ${(found.judged * 100).toFixed(0)} % flicker ${bad ? 'FAIL' : '    '}  worst: ${found.spots.map((s, i) => `${i + 1} at ${s.x},${s.y} (${s.sum})`).join('  ')}`);
  }
} catch (e) {
  console.log('FAILED', e.message);
  failed = true;
} finally {
  await browser.close();
  server.close();
  process.exit(failed ? 1 : 0);
}
