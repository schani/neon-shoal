#!/usr/bin/env node
/**
 * What a player gets: the game in a window of their size, on a screen of their rate, with the resolution left to the governor.
 *   node tools/pace.mjs [--size 1728x1000 --dpr 2 --hz 120] [--quality high] [--root other/worktree]
 *   [--towns title,sea,12,40,200,metropolis] [--ways orbit,walk] [--hours day,night] [--settle 6 --seconds 10] [--queue 2] [--json out.json]
 *   [--eval "js run once at the start"]
 * The headless browser has no such screen. Frames start on the beat of one that is made up, unless `queue` are still with the GPU, and count
 * as shown on the first beat after the GPU is through. Everything else is real, so other programs on the machine show: `company` tells how
 * many times longer than alone work of known size took right after each case, as compute, pixels and script.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { serve } from './bench/serve.mjs';
import { launch } from './bench/visit.mjs';

const o = { size: '1728x1000', dpr: '2', hz: '120', quality: 'high', root: join(import.meta.dirname, '..'), towns: 'title,sea,12,40,200,metropolis', ways: 'orbit,walk', hours: 'day,night', settle: '6', seconds: '10', queue: '2' };
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i += 2) o[argv[i].replace(/^--/, '')] = argv[i + 1];
const HOURS = { day: [14, 'clear'], night: [21, 'storm'] };

/** Runs in the page: a town of so many rooms, cut out of 'metropolis' around its middle. */
const settleIn = async (name) => {
  const { game, scene, town, grid } = window.__ns;
  const wait = (ms) => new Promise((next) => setTimeout(next, ms));
  if (game.view.mode === 'title') {
    game.begin(true);
    while (game.view.mode === 'title' || scene.fade > 0 || !scene.settled) await wait(50);
    await wait(500);
  }
  if (name !== 'sea') {
    game.openDemo('metropolis', true);
    game.demo = false;
    const LEVELS = town.rooms.length / grid.cellCount;
    if (Number(name)) {
      const from = town.rooms.slice();
      const rooms = new Uint8Array(from.length);
      const height = (c) => from.subarray(c * LEVELS, c * LEVELS + LEVELS).filter(Boolean).length;
      const start = Array.from({ length: grid.cellCount }, (_, c) => c).filter((c) => height(c) === 1).sort((a, b) => Math.hypot(grid.centers[a * 2], grid.centers[a * 2 + 1]) - Math.hypot(grid.centers[b * 2], grid.centers[b * 2 + 1]))[0];
      const line = [start];
      let left = Number(name);
      for (const c of line) {
        if (left <= 0) break;
        for (let l = 0; l < LEVELS && left > 0; l++) if (from[c * LEVELS + l]) (rooms[c * LEVELS + l] = from[c * LEVELS + l]), left--;
        for (const n of grid.neighbors.subarray(c * 4, c * 4 + 4)) if (n >= 0 && height(n) && height(n) < 9 && !line.includes(n)) line.push(n);
      }
      game.replaceTown(rooms);
    }
    game.placeActors();
    game.arrive();
  }
  for (let i = 0; i < 400 && !scene.settled; i++) await wait(50);
  await wait(1500);
  return town.roomCount();
};

/** Runs in the page: turns around the town, nearer and further, or runs up and down its longest street. */
const move = ({ way, hour, weather }) => {
  const { game, scene, engine, town, grid } = window.__ns;
  game.setHour(hour);
  game.setWeather(weather);
  Object.assign(engine.env, { hour, weather });
  engine.env.settle();
  const own = (game.__update ??= game.update.bind(game));
  if (way === 'still') return void (game.update = own);
  let t = 0;
  if (way === 'orbit') {
    if (game.view.mode === 'walk') game.build();
    game.arrive?.();
    const { orbit } = scene;
    const far = Math.max(30, town.roomCount() ? orbit.distance / 1.5 : orbit.distance);
    game.update = (dt) => {
      t += dt;
      Object.assign(orbit, { yaw: orbit.yaw + 0.3 * dt, distance: far * (1 - 0.45 * Math.sin(t * 0.6)) });
      own(dt);
    };
    return;
  }
  const open = Array.from({ length: grid.cellCount }, (_, c) => c).filter((c) => town.top(c) === 0);
  const reach = (from) => {
    const back = new Map([[from, -1]]);
    let last = from;
    for (const [c] of back) for (const n of grid.neighbors.subarray((last = c) * 4, c * 4 + 4)) if (n >= 0 && town.top(n) === 0 && !back.has(n)) back.set(n, c);
    const path = [];
    for (let c = last; c >= 0; c = back.get(c)) path.push([grid.centers[c * 2], grid.centers[c * 2 + 1]]);
    return path;
  };
  const middle = open.sort((a, b) => Math.hypot(grid.centers[a * 2], grid.centers[a * 2 + 1]) - Math.hypot(grid.centers[b * 2], grid.centers[b * 2 + 1]))[0];
  const path = reach(middle);
  const spot = (d) => {
    // There and back again, without leaving.
    const long = Math.max(1e-3, path.slice(1).reduce((s, p, i) => s + Math.hypot(p[0] - path[i][0], p[1] - path[i][1]), 0));
    let left = long - Math.abs((d % (2 * long)) - long);
    for (let i = 1; i < path.length; i++) {
      const step = Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]);
      if (left <= step) return [0, 1].map((a) => path[i - 1][a] + ((path[i][a] - path[i - 1][a]) * left) / step);
      left -= step;
    }
    return path.at(-1);
  };
  if (game.view.mode !== 'walk') game.visit();
  scene.walk.place(...((p) => [p[0], 1.62, p[1]])(spot(0)), 0);
  let yaw = 0;
  game.update = (dt) => {
    t += dt;
    const [x, z] = spot(t * 5.6);
    const [ax, az] = spot(t * 5.6 + 1.5);
    const to = Math.hypot(ax - x, az - z) > 0.2 ? Math.atan2(x - ax, z - az) : yaw + 0.5;
    const turn = Math.atan2(Math.sin(to - yaw), Math.cos(to - yaw));
    yaw += Math.sign(turn) * Math.min(Math.abs(turn), 2.5 * dt);
    const { body } = scene.walk;
    body.place(x, Math.min(2.4, Math.max(1.6, body.y)), z);
    Object.assign(scene.walk, { yaw, pitch: 0.04 });
    own(dt);
  };
};

const browser = await launch();
const report = { options: o, cases: [] };
const pct = (v) => `${Math.round(v * 100)}`.padStart(3);
const num = (v, d = 1) => v.toFixed(d).padStart(5);
let failed = false;
const server = await serve(resolve(o.root));
try {
  const [width, height] = o.size.split('x').map(Number);
  const page = await (await browser.newContext({ viewport: { width, height }, deviceScaleFactor: Number(o.dpr) })).newPage();
  await page.addInitScript(`window.__screen = ${JSON.stringify({ hz: Number(o.hz), queue: Number(o.queue) })};`);
  await page.addInitScript({ path: join(import.meta.dirname, 'bench/screen.js') });
  page.on('pageerror', (e) => console.log('[pageerror]', e.stack?.slice(0, 600)));
  await page.goto(server.url);
  await page.waitForFunction('document.body.dataset.ready || document.body.dataset.error', undefined, { timeout: 240_000 });
  // In a page of its own, so that there is no probe in the game's, and only for the moment: a page in the background gets the slow cores.
  const company = async () => {
    const context = await browser.newContext();
    const yard = await context.newPage();
    await yard.addInitScript({ path: join(import.meta.dirname, 'bench/probe.js') });
    await yard.goto(`${server.url}icon.svg`);
    const found = await yard.evaluate(async () => {
      await (await navigator.gpu.requestAdapter()).requestDevice({ requiredFeatures: ['timestamp-query'] });
      const all = [];
      for (let i = 0; i < 9; i++) all.push(await window.__probe.crowd());
      return ['compute', 'render', 'cpu'].map((k) => all.map((c) => c[k]).sort((a, b) => a - b)[4]);
    });
    await context.close();
    return found;
  };
  await page.evaluate((q) => window.__ns.engine.setQuality(q), o.quality);
  if (o.eval) await page.evaluate(o.eval);
  console.log(`${o.size} at dpr ${o.dpr}, ${o.hz} Hz, ${o.quality}, canvas ${await page.evaluate(() => { const { width, height } = window.__ns.engine.renderer.domElement; return `${width}×${height}`; })}`);
  console.log('town   rooms  way   hour  |   fps | % of pictures shown for 1, 2, 3, more beats | uneven % | longest ms | lag ms | scale (relief)      | GPU ms p10 p50 p95 | script ms p50 p95 max | company');
  const measure = async (town, rooms, way, name, hour, weather) => {
    await page.evaluate(move, { way, hour, weather });
    await page.waitForTimeout(Number(o.settle) * 1000);
    await page.evaluate(() => window.__screen.clear());
    await page.waitForTimeout(Number(o.seconds) * 1000);
    const r = await page.evaluate(() => window.__screen.shown());
    r.company = await company();
    await page.evaluate(() => (window.__screen.paused = false));
    report.cases.push({ town, rooms, way, hour: name, ...r });
    console.log(`${town.slice(0, 6).padEnd(6)} ${String(rooms).padStart(5)}  ${way.padEnd(5)} ${name.padEnd(5)} | ${num(r.fps)} | ${r.gaps.map(pct).join(' ')} | ${pct(r.uneven)} | ${num(r.longest, 0)} | ${num(r.lag, 0)} | ${`${r.scales.length > 5 ? [...r.scales.slice(0, 4), '…', r.scales.at(-1)].join(' ') : r.scales.join(' ')}${r.relief ? ` (${r.relief})` : ''}`.padEnd(20)} | ${r.gpu.map((v) => num(v)).join(' ')} | ${r.script.map((v) => num(v)).join(' ')} | ${r.company.map((v) => `×${v.toFixed(1)}`).join(' ')}`);
  };
  for (const town of o.towns.split(',')) {
    if (town === 'title') {
      await measure('title', await page.evaluate(() => window.__ns.town.roomCount()), 'still', 'dusk', 20.2, 'drizzle');
      continue;
    }
    const rooms = await page.evaluate(settleIn, town);
    for (const way of town === 'sea' ? ['orbit'] : o.ways.split(',')) for (const name of o.hours.split(',')) await measure(town, rooms, way, name, ...HOURS[name]);
  }
  if (o.json) writeFileSync(o.json, JSON.stringify(report, null, 1));
} catch (e) {
  failed = true;
  console.error(e);
} finally {
  await browser.close();
  server.close();
}
process.exit(failed ? 1 : 0);
