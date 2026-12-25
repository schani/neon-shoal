#!/usr/bin/env node
/**
 * Where a frame's time goes. Fixed cameras and paths through a city in the rain at night.
 *   node tools/bench.mjs [--demo metropolis] [--quality high] [--size 2560x1440] [--scale 0 (the level's first)] [--root other/worktree]
 *   --views aerial300,street,… | none   --paths orbit,zoom,walk   --live orbit,walk   --edits 60   --frames 40   --memory   --json out.json
 *   --ab "js A;;js B"   measure every view with both, alternating, and print the difference
 *   --hour 21 --weather storm --passes 14 --eval "js run once at the start"
 * GPU times are passes by timestamp, each charged from the end of the one before, as if nobody else used the GPU: less the time
 * a pass waits for its turn, over how many times longer work of known size takes. Triangles, draws and bytes do not depend on the machine.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { serve } from './bench/serve.mjs';

const o = { demo: 'metropolis', quality: 'high', size: '2560x1440', scale: '0', views: 'all', frames: '40', hour: '21', weather: 'storm', passes: '14' };
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) o[argv[i].replace(/^--/, '')] = argv[i + 1] === undefined || argv[i + 1].startsWith('--') ? '1' : argv[++i];
const list = (v) => (v && v !== 'none' ? v.split(',') : []);

const here = import.meta.dirname;
const root = resolve(o.root ?? join(here, '..'));
const server = await serve(root);
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--enable-unsafe-webgpu', '--enable-gpu', '--use-angle=metal', '--autoplay-policy=no-user-gesture-required', '--disable-dawn-features=timestamp_quantization', '--enable-precise-memory-info'],
});

const f = (v, d = 2) => Number(v ?? 0).toFixed(d).padStart(7);
const big = (v) => (v >= 1e6 ? `${(v / 1e6).toFixed(2)}M` : v >= 1e3 ? `${(v / 1e3).toFixed(0)}k` : `${Math.round(v)}`).padStart(7);
const mb = (v) => `${(v / 2 ** 20).toFixed(0)} MB`;
const report = { options: o };
const show = (title, r) => {
  console.log(`\n== ${title}: GPU ${f(r.gpu)} ms (crowd: compute ×${r.crowd.compute.toFixed(1)}, render ×${r.crowd.render.toFixed(1)}, ${r.crowd.wait.toFixed(1)} ms wait a pass) | CPU (crowd ×${r.crowd.cpu.toFixed(1)}) p50 ${f(r.cpu.p50)} p95 ${f(r.cpu.p95)} max ${f(r.cpu.max)} ms${r.triangles ? ` | ${big(r.triangles)} triangles, ${Math.round(r.draws)} draws` : ''} | ${(r.uploaded / 1024).toFixed(0)} KB up${r.pipelines.length ? ` | COMPILED: ${r.pipelines.join(', ')}` : ''}`);
  const counted = new Map((r.triangles ? r.counted ?? [] : []).map((p) => [p.name, p]));
  for (const p of r.passes.slice(0, Number(o.passes))) console.log(`   ${f(p.ms)} ms  ×${p.times.toFixed(1).padEnd(5)} ${p.name.slice(0, 70).padEnd(70)} ${counted.has(p.name) ? `${big(counted.get(p.name).triangles)} tri ${Math.round(counted.get(p.name).draws)} draws` : ''}`);
  console.log('   cpu:', Object.entries(r.systems).filter(([, v]) => v > 0.05).slice(0, 14).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(', '));
};

let failed = false;
try {
  const [width, height] = o.size.split('x').map(Number);
  const page = await (await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 })).newPage();
  await page.addInitScript({ path: join(here, 'bench/probe.js') });
  const seen = new Set();
  const say = (text) => seen.has(text) || (seen.add(text), console.log(text));
  page.on('console', (m) => m.type() === 'error' && !m.text().includes('Failed to load resource') && say(`[error] ${m.text().slice(0, 600)}`));
  page.on('requestfailed', (r) => say(`[failed] ${r.url().slice(0, 200)} ${r.failure()?.errorText}`));
  page.on('pageerror', (e) => console.log('[pageerror]', e.stack?.slice(0, 800) ?? e.message));
  const t0 = Date.now();
  await page.goto(`${server.url}?demo=${o.demo}&noui`);
  await page.waitForFunction('document.body.dataset.ready || document.body.dataset.error', undefined, { timeout: 240_000 });
  report.ready = Date.now() - t0;
  await page.evaluate(readFileSync(join(here, 'bench/scenarios.js'), 'utf8'));
  const run = (name, ...a) => page.evaluate(([name, a]) => window.__bench[name](...a), [name, a]);
  await run('setup', { hour: Number(o.hour), weather: o.weather, quality: o.quality, scale: Number(o.scale) });
  if (o.eval) console.log('eval:', JSON.stringify(await page.evaluate(o.eval)));
  await run('settle', 60);
  const m = await run('memory');
  console.log(`${o.demo}: ${m.rooms} rooms, ${m.people} people, ${m.props} props | ready in ${report.ready} ms | scale ${await page.evaluate('__ns.engine.pipeline.scale')} of ${o.size}, ${o.quality}`);

  report.views = {};
  for (const v of o.views === 'all' ? await page.evaluate('__bench.views') : list(o.views)) {
    if (o.ab) {
      const [a, b] = o.ab.split(';;');
      const rounds = { a: [], b: [] };
      for (let i = 0; i < 3; i++)
        for (const [k, js] of [['a', a], ['b', b]]) {
          await page.evaluate(js);
          rounds[k].push(await run('view', v, Number(o.frames)));
        }
      const middle = (k) => rounds[k].map((r) => r.gpu).sort((x, y) => x - y)[1];
      const pick = (k) => rounds[k].find((r) => r.gpu === middle(k));
      for (const k of ['a', 'b']) show(`${v} [${k}]`, { ...pick(k), counted: pick(k).counted });
      console.log(`   A/B ${v}: ${f(middle('a'))} → ${f(middle('b'))} ms (rounds ${rounds.a.map((r) => r.gpu.toFixed(1)).join('/')} vs ${rounds.b.map((r) => r.gpu.toFixed(1)).join('/')}), triangles ${big(pick('a').triangles)} → ${big(pick('b').triangles)}, CPU ${f(Math.min(...rounds.a.map((r) => r.cpu.p50)))} → ${f(Math.min(...rounds.b.map((r) => r.cpu.p50)))}`);
      report.views[v] = { a: pick('a'), b: pick('b') };
      continue;
    }
    show(v, (report.views[v] = await run('view', v, Number(o.frames))));
  }
  report.paths = {};
  for (const p of list(o.paths)) {
    show(`path ${p}`, (report.paths[p] = await run('path', p, Number(o.frames) * 3)));
    for (const w of report.paths[p].worst) console.log(`   worst: frame ${w.i} CPU ${w.cpu.toFixed(1)} GPU ${w.gpu.toFixed(1)} up ${(w.uploaded / 1024).toFixed(0)} KB, ${w.pipelines} pipelines; ${Object.entries(w.systems).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(', ')}`);
  }
  report.live = {};
  for (const p of list(o.live)) {
    const r = (report.live[p] = await run('live', p, 8));
    console.log(`\n== live ${p}: ${r.frames} frames, interval p50 ${f(r.gaps.p50)} p95 ${f(r.gaps.p95)} max ${f(r.gaps.max)} ms, ${r.slow} over 25 ms, ended at scale ${r.scale}`);
  }
  if (o.edits) {
    const r = (report.edits = await run('edits', Number(o.edits)));
    console.log(`\n== edits: call p50 ${f(r.apply.p50)} p95 ${f(r.apply.p95)} max ${f(r.apply.max)} ms | frame with it p50 ${f(r.frame.p50)} max ${f(r.frame.max)} ms | uploads p50 ${(r.bytes.p50 / 1024).toFixed(0)} KB max ${(r.bytes.max / 1024).toFixed(0)} KB${r.pipelines.length ? ` | COMPILED: ${r.pipelines.join(', ')}` : ''}`);
    console.log('   ', Object.entries(r.parts).sort((a, b) => b[1] - a[1]).filter(([, v]) => v > 0.05).map(([k, v]) => `${k} ${v.toFixed(2)}`).join(', '));
    console.log('    uploads, KB an edit:', r.into.map(([k, v]) => `${k} ${(v / 1024).toFixed(0)}`).join(', '));
  }
  if (o.memory) {
    report.heapPerFrame = await run('heap', 60);
    report.memory = await run('memory');
    console.log(`\n== memory: textures ${mb(report.memory.textures)}, buffers ${mb(report.memory.buffers)}, JS heap ${mb(report.memory.heap)}, garbage ${(report.heapPerFrame / 1024).toFixed(0)} KB a frame`);
    for (const [k, v] of report.memory.largest.slice(0, 18)) console.log(`   ${mb(v).padStart(8)}  ${k}`);
  }
  if (o.json) writeFileSync(resolve(o.json), JSON.stringify(report));
} catch (e) {
  console.log('FAILED', e.message);
  failed = true;
} finally {
  await browser.close();
  server.close();
  process.exit(failed ? 1 : 0);
}
