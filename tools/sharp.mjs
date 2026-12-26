#!/usr/bin/env node
/**
 * Seconds from navigation until the first street is sharp, for somebody who opens a city and goes straight down into it.
 *   node tools/sharp.mjs [--root other/worktree] [--demo metropolis] [--size 2560x1440] [--quality high] [--at x,y,z,yaw,pitch] [--metres 15] [--most 60]
 * Sharp is what is in the picture and within so many metres, once its pictures hold the pixels that the screen shows of them
 * and its models the level that is meant to be seen there.
 */
import { join } from 'node:path';
import { launch, visit } from './bench/visit.mjs';

const o = { demo: 'metropolis', size: '2560x1440', quality: 'high', hour: 21, weather: 'storm', scale: 0, at: '-54.2,1.7,-9.4,-2.214,0.05', metres: 15, most: 60 };
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i += 2) o[argv[i].replace(/^--/, '')] = argv[i + 1];

const inPage = async ({ at, metres, most }) => {
  const { engine, game } = window.__ns;
  const { pictures } = engine;
  const { library } = engine.props;
  const ROW = library.table.length / library.near.length;
  const LEVELS = 4;

  /** Pictures of nearby things that lack pixels, by folder, and models that lack a level. */
  const lacking = () => {
    const { sight } = pictures;
    const needs = [...pictures.pictures].map((p) => [p, p.need]);
    const near = library.near.slice();
    for (const [p] of needs) if (p.counted) p.need = 0;
    // Look again as if nothing were further away.
    sight.size = (away, seen) => (seen && away <= metres ? Object.getPrototypeOf(sight).size.call(sight, away, true) : 0);
    library.refine = () => {};
    for (const see of pictures.users) see(sight);
    delete sight.size;
    delete library.refine;
    let models = 0;
    library.near.forEach((n, id) => {
      const first = library.table[id * ROW + 7];
      if (n > 0 && library.wanted.has(id) && (first >= LEVELS || (first > 0 && n > library.table[id * ROW + 12 + first]))) models++;
    });
    library.near.set(near);
    const by = {};
    // Props that wait for one of the large places.
    for (const [stream, places] of Object.entries(library.places ?? {})) library.needs[stream].forEach((n, i) => n > places.coarse * 1.05 && !places.held.includes(i) && (by.props = (by.props ?? 0) + 1));
    for (const [p, was] of needs) {
      // The crowd says by itself, every frame, how large it is.
      const need = p.tiers.full.includes('/people/') ? ((was ?? 0) > (sight.zoom / metres) * 0.6 ? was : 0) : p.need;
      p.need = was;
      if (!need || need <= p.held * 1.05) continue;
      const area = p.tiers.full.replace(/^.*assets\//, '').split('/')[0];
      by[area] = (by[area] ?? 0) + 1;
    }
    return { by, models };
  };

  let pixels = 0;
  const { spend } = pictures;
  pictures.spend = (n) => ((pixels += n), spend(n));
  window.__bench.place({ walk: at });
  engine.pipeline.pin(0);
  const rows = [];
  let [sharp, all, slow, next] = [0, 0, 0, 0];
  const began = performance.now();
  for (let last = began; !(sharp && all) && last - began < most * 1000; ) {
    const now = await new Promise(requestAnimationFrame);
    if (now - last > 25) slow++;
    last = now;
    game.update(1 / 60);
    if (now < next) continue;
    next = now + 250;
    const { by, models } = lacking();
    if (!models && !Object.keys(by).length) sharp ||= now;
    if (!library.loading) all ||= now;
    rows.push({ s: now / 1000, by, models, pixels: pixels / 1e6, slow, gpu: pictures.frames });
  }
  return { rows, sharp: sharp / 1000, all: all / 1000 };
};

const browser = await launch();
try {
  const { page, ready } = await visit(browser, o.root ?? join(import.meta.dirname, '..'), o);
  console.log(`${o.demo}, ${o.quality}, ${o.size}: first picture after ${(ready.ms / 1000).toFixed(1)} s and ${(ready.bytes / 1e6).toFixed(1)} MB`);
  const { rows, sharp, all } = await page.evaluate(inPage, { at: o.at, metres: Number(o.metres), most: Number(o.most) });
  console.log(`second: blurred pictures and coarse models within ${o.metres} m; megapixels written, frames over 25 ms, GPU ms of a frame`);
  for (const { s, by, models, pixels, slow, gpu } of rows)
    console.log(`${s.toFixed(1).padStart(5)}: ${Object.entries({ ...by, models }).map(([k, n]) => `${k} ${n}`).join(', ')}; ${pixels.toFixed(0)}, ${slow}, ${gpu.toFixed(1)}`);
  const after = (s) => (s ? `after ${s.toFixed(1)} s` : 'NOT YET');
  console.log(`within ${o.metres} m sharp ${after(sharp)}, everything ${after(all)}`);
} finally {
  await browser.close();
}
process.exit(0);
