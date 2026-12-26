#!/usr/bin/env node
/**
 * What the main thread does: per function, per file and per part of the game, garbage included.
 *   node tools/cpu.mjs [--root other/worktree] [--quality high] [--demo metropolis] [--size 2560x1440] [--frames 240] [--rounds 1]
 *   --runs street,orbit46,aerial130,aerial190,walk,orbit,day,edits   --top 40   --under name (what a function calls)   --heap (who allocates)
 *   --longest 3 (frames told apart)   --ab "js A;;js B" both in turns every few frames, and the difference   --save dir (profiles for Chrome's DevTools)   --eval "js run once at the start"
 * Times are of a core at the pace of an M2 Max that nobody else uses, as far as a loop of known length tells.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { allocations, digest, longest, threads, turns } from './bench/profile.mjs';
import { launch, visit } from './bench/visit.mjs';

const o = { demo: 'metropolis', quality: 'high', size: '2560x1440', scale: '0', hour: '21', weather: 'storm', runs: 'street,orbit46,aerial130,aerial190', frames: '240', rounds: '1', top: '40', longest: '3' };
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) o[argv[i].replace(/^--/, '')] = argv[i + 1] === undefined || argv[i + 1].startsWith('--') ? '1' : argv[++i];
const root = resolve(o.root ?? join(import.meta.dirname, '..'));
/** Milliseconds of a million dependent steps on a core nobody else uses. */
const ALONE = 1.1;

const at = (a, q) => a.toSorted((x, y) => x - y)[Math.min(a.length - 1, Math.floor(q * a.length))] ?? 0;
const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
const f = (v, d = 2) => v.toFixed(d).padStart(7);

const browser = await launch();
let failed = false;
try {
  const { page, run } = await visit(browser, root, { ...o, probe: 'plain.js' });
  await page.evaluate(readFileSync(join(import.meta.dirname, 'bench/thread.js'), 'utf8'));
  if (o.eval) console.log('eval:', JSON.stringify(await page.evaluate(o.eval)));
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Profiler.enable');
  await cdp.send('Profiler.setSamplingInterval', { interval: 100 });
  await run('settle', 120);
  const count = Number(o.frames);
  const once = async (name, js, profile, sides) => {
    if (js) await page.evaluate(js);
    await page.evaluate((n) => window.__thread.ready(n), name);
    if (profile) await cdp.send('Profiler.start');
    const r = await page.evaluate(([n, c, s]) => window.__thread.measure(n, c, s), [name, count, sides]);
    const taken = profile ? (await cdp.send('Profiler.stop')).profile : null;
    return { ...r, slow: Math.max(1, r.pace / ALONE), taken };
  };
  for (const name of o.runs.split(',')) {
    if (o.ab) {
      const { ms, engine, side, slow } = await once(name, '', false, o.ab.split(';;'));
      const say = ({ a, b, gap, unsure }) => `${f(a / slow)} → ${f(b / slow)} ms, difference ${f(gap / slow, 3)} ± ${f(unsure / slow, 3).trim()}`;
      console.log(`A/B ${name}: frame ${say(turns(ms, side))} | engine ${say(turns(engine, side))}`);
      continue;
    }
    const plain = [];
    for (let i = 0; i < Number(o.rounds); i++) plain.push(await once(name, '', false));
    const best = plain.toSorted((a, b) => at(a.ms, 0.5) - at(b.ms, 0.5))[0];
    const all = plain.flatMap((r) => r.ms);
    console.log(`\n== ${name}: frame p50 ${f(at(best.ms, 0.5))} mean ${f(mean(best.ms))} p95 ${f(at(all, 0.95))} p99 ${f(at(all, 0.99))} max ${f(Math.max(...all))} ms, core ×${best.slow.toFixed(2)} slow${name === 'edits' ? ` | call p50 ${f(at(best.extra.filter((_, i) => i % 4 === 0), 0.5))} p95 ${f(at(best.extra.filter((_, i) => i % 4 === 0), 0.95))}` : ''}`);
    const r = await once(name, '', true);
    if (o.save) (mkdirSync(o.save, { recursive: true }), writeFileSync(join(o.save, `${name}.cpuprofile`), JSON.stringify(r.taken)));
    const d = digest(root, r.taken, count, o.under);
    const list = (m, n, least = 0.015) => [...m].sort((a, b) => b[1] - a[1]).filter(([, v]) => v >= least).slice(0, n);
    console.log(`   all ${f(d.all)} ms a frame (core ×${r.slow.toFixed(2)}): ${list(d.parts, 30).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(', ')}`);
    console.log('   by function, itself:');
    for (const [k, v] of list(d.functions, Number(o.top))) console.log(`   ${f(v, 3)}  ${k}`);
    console.log('   by function, with what it calls:');
    for (const [k, v] of list(d.whole, Number(o.top))) console.log(`   ${f(v, 3)}  ${k}`);
    if (o.under) for (const [k, v] of [[`under ${o.under}:`, 0], ...list(d.under, Number(o.top))]) console.log(`   ${f(v, 3)}  ${k}`);
    for (const { ms, profile } of longest(r.taken, 'step', Number(o.longest))) console.log(`   a frame of ${f(ms)} ms: ${list(digest(root, profile, 1).whole, 14, 0.5).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(', ')}`);
    if (o.heap) {
      await page.evaluate((n) => window.__thread.ready(n), name);
      await cdp.send('HeapProfiler.startSampling', { samplingInterval: 4096, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
      await page.evaluate(([n, c]) => window.__thread.measure(n, c), [name, count]);
      const { profile } = await cdp.send('HeapProfiler.stopSampling');
      const got = allocations(root, profile, count);
      console.log(`   allocated: ${(mean([[...got.values()].reduce((s, v) => s + v, 0)]) / 1024).toFixed(0)} KB a frame`);
      for (const [k, v] of list(got, Number(o.top), 200)) console.log(`   ${f(v / 1024)} KB  ${k}`);
      await browser.startTracing(page, { categories: ['devtools.timeline', 'toplevel', 'v8', 'disabled-by-default-v8.gc'] });
      await page.evaluate(([n, c]) => window.__thread.measure(n, c), [name, count]);
      const { tasks, gc } = threads((await browser.stopTracing()).toString());
      const kinds = Object.groupBy(gc, (g) => g.name);
      console.log(`   garbage collected: ${Object.entries(kinds).map(([k, l]) => `${l.length} × ${k}, ${(l.reduce((s, g) => s + g.ms, 0) / count).toFixed(3)} ms a frame, longest ${Math.max(...l.map((g) => g.ms)).toFixed(1)}`).join('; ')} | tasks: ${(tasks.reduce((s, v) => s + v, 0) / count).toFixed(2)} ms a frame, longest ${Math.max(0, ...tasks).toFixed(1)}`);
    }
  }
} catch (e) {
  console.log('FAILED', e.message);
  failed = true;
} finally {
  await browser.close();
  process.exit(failed ? 1 : 0);
}
