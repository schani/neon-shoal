import { appendFileSync, writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { K } from '../src/scene/life/strides';
import { peopleOf, watch } from './walking';
import { quarter, Sim } from './sim';
it('var', () => {
  const vars = process.env.VARS!.split(' ');
  const cpu = () => { const u = process.cpuUsage(); return (u.user + u.system) / 1000; };
  writeFileSync(process.env.OUT! + '.var', '');
  const base = { ...K };
  for (const v of vars) {
    Object.assign(K, base, Object.fromEntries(v.split(',').filter((q) => q.includes('=')).map((q) => { const [a, b] = q.split('='); return [a, +b!]; })));
    const sim = new Sim(3); sim.load(quarter());
    sim.life.update(0.03); const { street } = peopleOf(sim); const s = street.wish.indexOf(Math.max(...street.wish));
    const at = [(street.sx[s * 4]! + street.sx[s * 4 + 2]!) / 2, (street.sz[s * 4]! + street.sz[s * 4 + 2]!) / 2, 1] as const;
    const t = cpu();
    const c = watch(sim, at, 0);
    appendFileSync(process.env.OUT! + '.var', `${v} cpu ${((cpu() - t) / 1000).toFixed(0)} s walkers ${c.walkers} blocked ${(c.blocked * 100).toFixed(1)}% rev ${c.reversals.toFixed(1)} wob ${c.wobbles.toFixed(1)} detour ${c.detour.toFixed(3)} inside ${(c.inside * 100).toFixed(2)}% overlaps ${c.overlaps.toFixed(2)} s\n`);
  }
}, 1500000);
