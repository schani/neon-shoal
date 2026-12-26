import { existsSync, readFileSync } from 'node:fs';
import { SourceMap } from 'node:module';
import { join } from 'node:path';

/** Where a line of the built game comes from. */
const maps = new Map();
const sourceOf = (root, url, line, column) => {
  if (!url) return null;
  const name = url.split('/').at(-1);
  if (!maps.has(name)) {
    const map = join(root, '.vite/bench/assets', `${name}.map`);
    maps.set(name, existsSync(map) ? new SourceMap(JSON.parse(readFileSync(map, 'utf8'))) : null);
  }
  const from = maps.get(name)?.findEntry(line, column);
  return from?.originalSource ? { file: from.originalSource.replace(/^(\.\.\/)+/, '').replace(/^.*node_modules\//, ''), line: from.originalLine + 1 } : { file: name, line: line + 1 };
};
const partOf = (file, name) =>
  name === '(garbage collector)' ? 'garbage' : !file ? 'browser' : /^three\//.test(file) ? 'three.js' : (/^src\/\w+(\/[\w-]+(?=\/))*/.exec(file)?.[0] ?? file);

/** Milliseconds a frame by function, file and part from a CPU profile. */
export function digest(root, { nodes, samples, timeDeltas }, frames, under) {
  const self = new Map(nodes.map((n) => [n.id, 0]));
  samples.forEach((id, i) => self.set(id, self.get(id) + timeDeltas[i] / 1000 / frames));
  const by = new Map(nodes.map((n) => [n.id, n]));
  const out = { functions: new Map(), files: new Map(), parts: new Map(), whole: new Map(), under: new Map() };
  const add = (m, k, v) => m.set(k, (m.get(k) ?? 0) + v);
  const total = (n, open, below) => {
    const { functionName: name, url, lineNumber, columnNumber } = n.callFrame;
    if (name === '(idle)' || name === '(program)') return 0;
    const own = self.get(n.id);
    const source = sourceOf(root, url, lineNumber, columnNumber);
    const file = source?.file;
    const label = `${name || '(anonymous)'}${file ? ` ${file}:${source.line}` : ''}`;
    add(out.functions, label, own);
    add(out.files, file || 'browser', own);
    add(out.parts, partOf(file, name), own);
    if (below) add(out.under, label, own);
    let sum = own;
    const first = !open.has(label);
    if (first) open.add(label);
    for (const c of n.children ?? []) sum += total(by.get(c), open, below || name === under);
    if (first) (open.delete(label), add(out.whole, label, sum));
    return sum;
  };
  out.all = total(nodes[0], new Set(), false);
  return out;
}

/** Two settings that took turns: milliseconds of either, and the middle and the spread of the differences between neighbouring turns. */
export function turns(ms, side) {
  const middle = (a) => a.toSorted((x, y) => x - y)[a.length >> 1];
  const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
  const ROUND = 16;
  const pairs = [];
  for (let i = 0; i + ROUND <= ms.length; i += ROUND) {
    const [a, b] = [0, 1].map((k) => mean(ms.slice(i, i + ROUND).filter((_, j) => side[i + j] === k)));
    pairs.push(b - a);
  }
  const [a, b] = [0, 1].map((k) => middle(ms.filter((_, i) => side[i] === k)));
  const gap = middle(pairs);
  return { a, b, gap, unsure: (middle(pairs.map((d) => Math.abs(d - gap))) * 1.86) / Math.sqrt(pairs.length) };
}

/** The longest calls of a function in a CPU profile: milliseconds, and the profile of that call alone. */
export function longest({ nodes, samples, timeDeltas }, name, count) {
  const inside = new Set();
  const mark = (n, below) => {
    const on = below || n.callFrame.functionName === name;
    if (on) inside.add(n.id);
    for (const c of n.children ?? []) mark(by.get(c), on);
  };
  const by = new Map(nodes.map((n) => [n.id, n]));
  mark(nodes[0], false);
  const garbage = new Set(nodes.filter((n) => n.callFrame.functionName === '(garbage collector)').map((n) => n.id));
  const calls = [];
  let open = null;
  samples.forEach((id, i) => {
    if (inside.has(id) || (open && garbage.has(id))) {
      if (!open) calls.push((open = { ms: 0, samples: [], timeDeltas: [] }));
      open.ms += timeDeltas[i] / 1000;
      open.samples.push(id);
      open.timeDeltas.push(timeDeltas[i]);
    } else open = null;
  });
  return calls.sort((a, b) => b.ms - a.ms).slice(0, count).map(({ ms, ...part }) => ({ ms, profile: { nodes, ...part } }));
}

/** Bytes a frame by function from a sampling heap profile; what belongs to the browser goes by its caller. */
export function allocations(root, { head }, frames) {
  const out = new Map();
  const visitNode = (n, caller) => {
    const { functionName: name, url, lineNumber, columnNumber } = n.callFrame;
    const source = sourceOf(root, url, lineNumber, columnNumber);
    const key = `${name || '(anonymous)'} ${source ? `${source.file}:${source.line}` : `in ${caller}`}`;
    out.set(key, (out.get(key) ?? 0) + n.selfSize / frames);
    for (const c of n.children) visitNode(c, key);
  };
  visitNode(head, '');
  return out;
}

/** Tasks and garbage collections of the game's main thread from a trace. */
export function threads(trace) {
  const events = JSON.parse(trace).traceEvents;
  const main = new Map();
  for (const e of events) if (e.name === 'FunctionCall' || e.name === 'FireAnimationFrame') main.set(`${e.pid}/${e.tid}`, (main.get(`${e.pid}/${e.tid}`) ?? 0) + 1);
  const [thread] = [...main].sort((a, b) => b[1] - a[1])[0] ?? [''];
  const own = events.filter((e) => `${e.pid}/${e.tid}` === thread && e.ph === 'X');
  const gc = own.filter((e) => e.name === 'MinorGC' || e.name === 'MajorGC' || e.name === 'V8.GCScavenger' || e.name === 'V8.GC_MC_INCREMENTAL' || e.name === 'V8.GCFinalizeMC');
  return { tasks: own.filter((e) => /RunTask$/.test(e.name)).map((e) => e.dur / 1000), gc: gc.filter((e) => e.name.endsWith('orGC')).map((e) => ({ name: e.name, ms: e.dur / 1000 })) };
}
