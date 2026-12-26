#!/usr/bin/env node
/**
 * What happens from navigation to the first picture, for somebody who has been here before.
 *   node tools/start.mjs [--root other/worktree] [--demo metropolis | none (the title)] [--size 2560x1440] [--quality high (of the title; demos are high)] [--visits 3]
 *   --rest 20 (seconds the first visit stays, to put its pictures away)   --top 40 (functions of the main thread)   --memory 40 (graphics memory by label and format)   --profile out.cpuprofile   --json out.json
 * The first visit fills the browser's caches and is not counted. Wall-clock times depend on who else uses the machine; bytes, requests and,
 * nearly, the milliseconds of the main thread's own work do not.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright-core';
import { ARGS } from './bench/visit.mjs';
import { serve } from './bench/serve.mjs';

const o = { demo: 'metropolis', size: '2560x1440', quality: '', visits: '3', rest: '20', top: '30', memory: '0' };
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i += 2) o[argv[i].replace(/^--/, '')] = argv[i + 1];

const here = import.meta.dirname;
const server = await serve(resolve(o.root ?? join(here, '..')));
const profile = mkdtempSync(join(tmpdir(), 'neon-shoal-start-'));
const [width, height] = o.size.split('x').map(Number);
const context = await chromium.launchPersistentContext(profile, { channel: 'chrome', headless: true, args: ARGS, viewport: { width, height }, deviceScaleFactor: 1 });
await context.addInitScript({ path: join(here, 'bench/start.js') });
if (Number(o.memory)) await context.addInitScript({ path: join(here, 'bench/probe.js') });
if (o.quality) await context.addInitScript((q) => localStorage.setItem('neon-shoal:settings', JSON.stringify({ quality: q })), o.quality);

const middle = (list) => list.toSorted((a, b) => a - b)[list.length >> 1];
const runs = [];
let failed = false;
try {
  for (let i = 0; i <= Number(o.visits); i++) {
    const page = await context.newPage();
    page.on('pageerror', (e) => console.log('[pageerror]', e.stack?.slice(0, 800) ?? e.message));
    page.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log(`[${m.type()}]`, m.text().slice(0, 800)));
    const cdp = await context.newCDPSession(page);
    const last = i === Number(o.visits);
    server.clear();
    if (last) {
      await cdp.send('Profiler.enable');
      await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
      await cdp.send('Profiler.start');
    }
    await cdp.send('Performance.enable', { timeDomain: 'threadTicks' });
    await page.goto(`${server.url}?${o.demo === 'none' ? '' : `demo=${o.demo}&`}${o.ui ? '' : 'noui'}`);
    await page.waitForFunction('document.body.dataset.ready || document.body.dataset.error', undefined, { timeout: 300_000 });
    const { metrics } = await cdp.send('Performance.getMetrics');
    const run = { ...(await page.evaluate('window.__start()')), cpu: metrics.find((m) => m.name === 'TaskDuration').value * 1000, script: metrics.find((m) => m.name === 'ScriptDuration').value * 1000, asked: server.asked() };
    if (last) {
      const { profile } = await cdp.send('Profiler.stop');
      if (o.profile) writeFileSync(resolve(o.profile), JSON.stringify(profile));
      run.profile = profile;
      if (Number(o.memory)) run.memory = await page.evaluate((n) => window.__probe.memory(n), Number(o.memory));
    }
    if (i) runs.push(run);
    const before = run.asked.filter((a) => a.at < run.epoch + run.ready);
    console.log(
      `${i ? `visit ${i}` : 'first visit'}: picture after ${(run.ready / 1000).toFixed(2)} s, main thread busy ${(run.cpu / 1000).toFixed(2)} s, ${before.length} requests, ${(before.reduce((s, a) => s + a.size, 0) / 1e6).toFixed(1)} MB used, ${(before.reduce((s, a) => s + a.sent, 0) / 1e6).toFixed(1)} MB sent, ${run.pipelines.length} pipelines`,
    );
    if (!i) await page.waitForTimeout(Number(o.rest) * 1000);
    await page.close();
  }
  const run = runs.at(-1);
  console.log(`\nsteps of the last visit, ms`);
  for (const [name, at] of run.marks) console.log(`  ${at.toFixed(0).padStart(6)}  ${name}`);
  const made = run.pipelines;
  console.log(`pipelines: ${made.length}, first asked at ${Math.min(...made.map((p) => p.from)).toFixed(0)}, last ready at ${Math.max(...made.map((p) => p.to)).toFixed(0)}; slowest:`);
  for (const p of made.toSorted((a, b) => b.to - b.from - a.to + a.from).slice(0, 8)) console.log(`  ${(p.to - p.from).toFixed(0).padStart(6)}  from ${p.from.toFixed(0)}  ${p.name}`);
  console.log(`tasks over 50 ms: ${run.tasks.length}, ${run.tasks.reduce((s, t) => s + t.ms, 0).toFixed(0)} ms in all; longest ${Math.max(0, ...run.tasks.map((t) => t.ms)).toFixed(0)}`);
  const folders = new Map();
  for (const { path, size, at } of run.asked) {
    if (at > run.epoch + run.ready) continue;
    const key = /assets\/[a-z]+\//.exec(path)?.[0] ?? 'code';
    const f = folders.get(key) ?? { n: 0, size: 0, from: Infinity, to: 0 };
    folders.set(key, { n: f.n + 1, size: f.size + size, from: Math.min(f.from, at - run.epoch), to: Math.max(f.to, at - run.epoch) });
  }
  console.log('files before the picture');
  for (const [k, f] of [...folders].sort((a, b) => b[1].size - a[1].size)) console.log(`  ${(f.size / 1e6).toFixed(2).padStart(6)} MB in ${String(f.n).padStart(4)}, asked for from ${f.from.toFixed(0)} to ${f.to.toFixed(0)}  ${k}`);
  report(run.profile, run);
  if (run.memory) {
    console.log(`\ngraphics memory: textures ${(run.memory.textures / 1e6).toFixed(0)} MB, buffers ${(run.memory.buffers / 1e6).toFixed(0)} MB`);
    for (const [k, v] of run.memory.largest) console.log(`  ${(v / 1e6).toFixed(1).padStart(7)}  ${k}`);
  }
  console.log(`\nmedian of ${runs.length}: picture after ${(middle(runs.map((r) => r.ready)) / 1000).toFixed(2)} s, best ${(Math.min(...runs.map((r) => r.ready)) / 1000).toFixed(2)}, main thread ${(middle(runs.map((r) => r.cpu)) / 1000).toFixed(2)} s`);
  if (o.json) writeFileSync(resolve(o.json), JSON.stringify(runs.map(({ profile: _, ...r }) => r)));
} catch (e) {
  console.log('FAILED', e.message);
  failed = true;
} finally {
  await context.close();
  server.close();
  rmSync(profile, { recursive: true, force: true });
  process.exit(failed ? 1 : 0);
}

/** Where the main thread's time went until the picture: by function with all it calls, and alone. */
function report({ nodes, samples, timeDeltas, startTime }, { ready }) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  for (const n of nodes) for (const c of n.children ?? []) byId.get(c).parent = n;
  const name = ({ callFrame: f }) => `${f.functionName || '(anonymous)'} ${f.url.split('/').pop()}:${f.lineNumber + 1}`;
  const own = new Map();
  const all = new Map();
  let at = startTime;
  let busy = 0;
  samples.forEach((id, i) => {
    at += timeDeltas[i];
    if (at - startTime > ready * 1000 + 3e5) return;
    const ms = timeDeltas[i] / 1000;
    const node = byId.get(id);
    if (/^\((idle|program|root)\)$/.test(node.callFrame.functionName)) return;
    busy += ms;
    own.set(name(node), (own.get(name(node)) ?? 0) + ms);
    const seen = new Set();
    for (let n = node; n; n = n.parent) {
      const k = name(n);
      if (!seen.has(k)) all.set(k, (all.get(k) ?? 0) + ms);
      seen.add(k);
    }
  });
  console.log(`\nmain thread, ${busy.toFixed(0)} ms of script. With what they call, and alone:`);
  const [a, b] = [all, own].map((m) => [...m].sort((x, y) => y[1] - x[1]).slice(0, Number(o.top)));
  a.forEach(([k, ms], i) => console.log(`  ${ms.toFixed(0).padStart(6)} ${k.slice(0, 62).padEnd(62)} ${(b[i]?.[1] ?? 0).toFixed(0).padStart(6)} ${(b[i]?.[0] ?? '').slice(0, 62)}`));
}
