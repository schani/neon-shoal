import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { createGrid, demoTown, LEVELS, roomStyle, Town } from '../src/model';
import { Architecture } from '../src/scene/architecture/architecture';
it('counts', () => {
  const grid = createGrid();
  const town = new Town(grid);
  const cells = demoTown(grid, 'metropolis');
  const edits = [];
  for (let c = 0; c < grid.cellCount; c++) for (let l = 0; l < LEVELS; l++) { const to = cells[c * LEVELS + l]!; if (to) edits.push({ cell: c, level: l, to }); }
  town.apply(edits as never);
  const none = () => {};
  const engine = { anim: { pop: none }, props: { set: none }, lights: { set: none }, scene: { add: none }, city: {}, invalidateShadows: none };
  const a = new Architecture(engine as never, town) as never as { invalidate(e: unknown): void; flush(): void; build(c: number, l: number): any; rooms: Map<number, any> };
  a.invalidate(edits);
  a.flush();
  const styles = ['neon', 'stacks', 'corp', 'old', 'canopy', 'vapor'];
  const rows: Record<string, any> = {};
  for (let pass = 0; pass < 3; pass++) for (const id of a.rooms.keys()) {
    const [c, l] = [Math.floor(id / LEVELS), id % LEVELS];
    const st = roomStyle(town.get(c, l));
    const key = `${st}${styles[st] ?? ''} ${l === 0 ? 'ground' : l === 1 ? 'street' : 'upper'}`;
    const t0 = performance.now();
    const r = a.build(c, l);
    const ms = performance.now() - t0;
    if (pass < 2) continue;
    const row = (rows[key] ??= { n: 0, ms: 0, max: 0, props: 0, lights: 0, worst: 0 });
    row.n++; row.ms += ms; row.max = Math.max(row.max, ms); row.props += r.props.length; row.lights += r.lights.length;
    let tot = 0;
    for (const [s, m] of Object.entries(r.chunks) as [string, any][]) { const t = (m.index ?? m.indices ?? { length: 0 }).length / 3; row[s] = (row[s] ?? 0) + t; if (s === 'core' || s === 'detail') tot += t; }
    if (tot > row.worst) { row.worst = tot; row.at = `${c}/${l}`; }
  }
  const out = Object.keys(rows).sort().map((k) => { const r = rows[k]; const o = [k.padEnd(18)]; for (const f of ['n', 'ms', 'core', 'detail', 'foliage', 'decal', 'props', 'lights']) o.push(`${f} ${f === 'n' ? r.n : f === 'ms' ? (r.ms / r.n).toFixed(2) : f === 'props' || f === 'lights' ? ((r[f] ?? 0) / r.n).toFixed(1) : Math.round((r[f] ?? 0) / r.n)}`); o.push(`max ${r.max.toFixed(1)}ms worst ${Math.round(r.worst)} @${r.at}`); return o.join('  '); });
  writeFileSync(process.env.OUT!, out.join('\n') + '\n');
}, 880000);
