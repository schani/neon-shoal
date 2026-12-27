#!/usr/bin/env node
/**
 * Fails when a part of the frame takes more than its share, when something grows past its limit, when the game writes
 * a shader or compiles a pipeline after the first picture, or, with `--base`, when a part got slower.
 *   node tools/budget.mjs [--base other/worktree] [--quality high|performance] [--views street,orbit46,aerial130,aerial190] [--rounds 2]
 * With a base both worktrees are measured in turn, so that a busy machine slows down both.
 */
import { join } from 'node:path';
import { footprint } from './bench/footprint.mjs';
import { launch, visit } from './bench/visit.mjs';

const o = { quality: 'high', views: 'street,orbit46,aerial130,aerial190', rounds: '2' };
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i += 2) o[argv[i].replace(/^--/, '')] = argv[i + 1];

/** Milliseconds of a frame on an M2 Max nobody else uses. A pass belongs to the first part whose name fits. */
const PARTS = {
  opaque: [/^OPAQUE/, 4.5],
  'light and air': [/^\[?(Occlusion|Reflection|Lamps|Air)/, 2.8],
  transparent: [/^TRANSPARENT/, 1.7],
  'lamp shadows': [/^LAMP SHADOWS/, 0.3],
  'sea mirror': [/^MIRROR/, 0.8],
  lens: [/^\[?(Autofocus|Depth of field|Glare|Streak|Lens ghosts|Local exposure|Exposure|Motion)/, 0.9],
  'everything else': [/./, 3],
};
const FRAME = Object.values(PARTS).reduce((sum, [, ms]) => sum + ms, 0);
/** Above its milliseconds and its share by this factor a part fails, if it takes more than `SMALL` milliseconds. */
const SLACK = 1.3;
const SMALL = 0.5;
/** Slower than the base by this factor and so many milliseconds is slower. */
const WORSE = 1.12;
const NOISE = 0.2;
/** What does not depend on the machine: per frame in any view, and all graphics memory. */
const LIMITS = { triangles: 5e6, draws: 3600, 'KB sent': 600, 'MB held': { high: 1950, performance: 1100 }[o.quality] };
/** Megabytes of the machine's memory that the two processes take in a city. */
const PROCESSES = { high: { graphics: 2900, page: 1100 }, performance: { graphics: 2000, page: 1000 } }[o.quality];

/** Frames for a day and night of every weather. */
const DAYS = 1200;

const SETUP = { demo: 'metropolis', size: o.quality === 'performance' ? '1920x1080' : '2560x1440', hour: 21, weather: 'storm', quality: o.quality, scale: 0 };
const middle = (list) => list.toSorted((a, b) => a - b)[list.length >> 1];
/** A pass that runs many steps goes by the first. */
const short = (name) => name.replace(/^\[(.*?)\+.*\]$/, '$1 …');
const browser = await launch();

async function measure(root, play = false) {
  const { run, close } = await visit(browser, root, SETUP);
  await run('settle', 60);
  const views = {};
  for (const v of o.views.split(',')) {
    const r = await run('view', v, 40);
    const parts = Object.fromEntries(Object.keys(PARTS).map((k) => [k, 0]));
    const rest = {};
    for (const p of r.passes) {
      const k = Object.keys(PARTS).find((k) => PARTS[k][0].test(p.name));
      parts[k] += p.ms;
      if (k === 'everything else') rest[short(p.name)] = p.ms;
    }
    views[v] = { parts, rest, triangles: r.triangles, draws: r.draws, 'KB sent': r.uploaded / 1024 };
  }
  const { textures, buffers } = await run('memory');
  const { graphics, page } = await footprint(browser);
  const late = play ? await run('play', DAYS) : null;
  await close();
  return { views, 'MB held': (textures + buffers) / 1e6, processes: { graphics: graphics.total, page: page.total }, late };
}

const faults = [];
try {
  const own = join(import.meta.dirname, '..');
  const rounds = { base: [], own: [] };
  for (let i = 0; i < Number(o.rounds); i++) {
    if (o.base) rounds.base.push(await measure(o.base));
    rounds.own.push(await measure(own, !i));
  }
  for (const v of o.views.split(',')) {
    const ms = (which, part) => middle(rounds[which].map((r) => r.views[v].parts[part]));
    const total = Object.keys(PARTS).reduce((sum, k) => sum + ms('own', k), 0);
    console.log(`\n${v}: ${total.toFixed(1)} ms`);
    for (const [k, [, budget]] of Object.entries(PARTS)) {
      const now = ms('own', k);
      const was = o.base ? ms('base', k) : null;
      const over = now > SMALL && now > budget * SLACK && now / total > (budget / FRAME) * SLACK;
      const slower = was !== null && now > was * WORSE + NOISE;
      if (over) faults.push(`${v}: ${k} takes ${((now / total) * 100).toFixed(0)} % of the frame, its share is ${((budget / FRAME) * 100).toFixed(0)} %`);
      if (slower) faults.push(`${v}: ${k} went from ${was.toFixed(2)} to ${now.toFixed(2)} ms`);
      console.log(`  ${k.padEnd(16)} ${now.toFixed(2).padStart(6)} ms ${((now / total) * 100).toFixed(0).padStart(3)} %${was === null ? '' : `  base ${was.toFixed(2)}`}${over ? '  OVER' : ''}${slower ? '  SLOWER' : ''}`);
    }
    for (const [which, list] of Object.entries(rounds)) {
      const rest = [...new Set(list.flatMap((r) => Object.keys(r.views[v].rest)))].map((k) => [k, middle(list.map((r) => r.views[v].rest[k] ?? 0))]);
      const most = rest.toSorted((a, b) => b[1] - a[1]).slice(0, 10);
      if (most.length) console.log(`    ${which}: ${most.map(([k, ms]) => `${k} ${ms.toFixed(2)}`).join(', ')}`);
    }
    for (const k of ['triangles', 'draws', 'KB sent']) {
      const n = middle(rounds.own.map((r) => r.views[v][k]));
      if (n > LIMITS[k]) faults.push(`${v}: ${Math.round(n)} ${k}, the limit is ${LIMITS[k]}`);
      console.log(`  ${k.padEnd(16)} ${Math.round(n).toLocaleString('en')}`);
    }
  }
  const held = middle(rounds.own.map((r) => r['MB held']));
  if (held > LIMITS['MB held']) faults.push(`${Math.round(held)} MB held, the limit is ${LIMITS['MB held']}`);
  console.log(`\n${Math.round(held)} MB held`);
  for (const [k, limit] of Object.entries(PROCESSES)) {
    const n = middle(rounds.own.map((r) => r.processes[k]));
    if (n > limit) faults.push(`${Math.round(n)} MB in the ${k} process, the limit is ${limit}`);
    console.log(`${Math.round(n)} MB in the ${k} process`);
  }
  for (const [k, list] of Object.entries(rounds.own[0].late)) if (list.length) faults.push(`${list.length} ${k} made in play: ${[...new Set(list)].join(', ')}`);
} catch (e) {
  faults.push(e.message);
} finally {
  await browser.close();
}
console.log(faults.length ? `\nFAILED\n${faults.map((f) => `  ${f}`).join('\n')}` : '\nWithin budget');
process.exit(faults.length ? 1 : 0);
