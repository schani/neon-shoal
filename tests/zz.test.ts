import { writeFileSync } from 'node:fs';
import { test } from 'vitest';
import { createGrid, demoTown, LEVELS, Town } from '../src/model';
import { Architecture } from '../src/scene/architecture/architecture';
test('scan', () => {
  const out: string[] = [];
  const say = (...x: unknown[]) => out.push(x.join(' '));
  const grid = createGrid();
  const town = new Town(grid);
  const rooms = demoTown(grid, 'metropolis');
  const edits = [] as any[];
  rooms.forEach((to, i) => to && edits.push({ cell: Math.floor(i / LEVELS), level: i % LEVELS, to }));
  town.apply(edits);
  const geo = new Map<number, any>();
  const engine: any = { anim: { pop() {} }, geometry: { set: (id: number, g: any) => { geo.set(id, g); return true; } }, props: { set() {} }, lights: { set() {} }, city: {}, invalidateShadows() {} };
  const a: any = new Architecture(engine, town);
  a.mergeChunk = () => {};
  a.invalidate(edits);
  a.flush();
  const nice = (id: number) => { const l = id % LEVELS, c = Math.floor(id / LEVELS); return `cell ${c} (${grid.centers[c * 2]!.toFixed(0)},${grid.centers[c * 2 + 1]!.toFixed(0)}) level ${l} style ${Math.floor((town.get(c, l) - 1) / 8)}`; };
  const bad = (o: any): boolean => Object.values(o).some((v) => (typeof v === 'number' ? !Number.isFinite(v) : Array.isArray(v) ? bad(v) : false));
  const top: [number, string][] = [];
  let n = 0;
  for (const [id, r] of a.rooms) {
    for (const k of ['lights', 'emitters', 'props', 'anchors']) for (const o of r[k]) if (bad(o) && n++ < 40) say('BAD', k, nice(id), JSON.stringify(o));
    for (const s in (geo.get(id) ?? {})) { const g = (geo.get(id) ?? {})[s]; if (!g) continue; for (const k in g) { const arr = g[k]; if (arr?.length && typeof arr[0] === 'number') for (let i = 0; i < arr.length; i++) if (!Number.isFinite(arr[i])) { if (n++ < 40) say('BAD chunk', s, k, i, nice(id)); break; } } }
    for (const l of r.lights) top.push([Math.max(l.r, l.g, l.b), `light ${l.kind} w${l.w} h${l.h} range ${l.range} ${nice(id)}`]);
    for (const e of r.emitters) top.push([Math.max(e.r, e.g, e.b) / 50, `emit ${nice(id)}`]);
  }
  const tri = (id: number) => { const g = geo.get(id) ?? {}; return ((g.core?.index.length ?? 0) + (g.detail?.index.length ?? 0)) / 3; };
  const st: Record<string, any> = {};
  for (const [id, r] of a.rooms) { const l = id % LEVELS; if (!l) continue; const k = Math.floor((town.get(Math.floor(id / LEVELS), l) - 1) / 8) + (l === 1 ? 's' : 'u'); const e = (st[k] ??= { n: 0, core: 0, detail: 0, props: 0, lights: 0 }); e.n++; e.core += ((geo.get(id) ?? {}).core?.index.length ?? 0) / 3; e.detail += ((geo.get(id) ?? {}).detail?.index.length ?? 0) / 3; e.props += r.props.length; e.lights += r.lights.length; (e.all ??= []).push(tri(id)); }
  for (const k in st) say(k, st[k].n, ...['core', 'detail', 'props', 'lights'].map((x) => x + ' ' + (st[k][x] / st[k].n).toFixed(1)), 'p50/p90/max', ...[0.5, 0.9, 1].map((q) => st[k].all.sort((x: number, y: number) => x - y)[Math.min(st[k].n - 1, Math.floor(q * st[k].n))]));
  top.sort((x, y) => y[0] - x[0]);
  say('bad', n, 'rooms', a.rooms.size, '\n' + top.slice(0, 12).map(String).join('\n'));
  writeFileSync(process.env.OUT!, out.join('\n'));
});
