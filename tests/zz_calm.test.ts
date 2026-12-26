import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { DISTRICTS, peopleOf, watch } from './walking';
import { quarter, Sim } from './sim';
it('calm', () => {
  const names = (process.env.WHERE ?? 'yokocho').split(',');
  const out: string[] = [];
  const cpu = () => { const u = process.cpuUsage(); return (u.user + u.system) / 1000; };
  let t = cpu();
  const small = names[0] === 'quarter';
  const sim = small ? new Sim(3) : new Sim(3, 'metropolis');
  if (small) sim.load(quarter());
  out.push(`load ${((cpu() - t) / 1000).toFixed(0)} s`);
  for (const name of names) for (const rain of [0, 1] as const) {
    if (process.env.RAIN && +process.env.RAIN !== rain) continue;
    let at = (DISTRICTS as any)[name];
    if (!at) { sim.life.update(0.03); const { street } = peopleOf(sim); const s = street.wish.indexOf(Math.max(...street.wish)); at = [(street.sx[s * 4]! + street.sx[s * 4 + 2]!) / 2, (street.sz[s * 4]! + street.sz[s * 4 + 2]!) / 2, 1]; }
    const tracks = new Map<number, number[][]>();
    t = cpu();
    const c = watch(sim, at, rain, undefined, tracks);
    out.push(`${name} ${rain ? 'rain' : 'dry'} cpu ${((cpu() - t) / 1000).toFixed(0)} s walkers ${c.walkers} min ${c.minutes.toFixed(0)} blocked ${(c.blocked * 100).toFixed(2)}% reversals ${c.reversals.toFixed(2)} wobbles ${c.wobbles.toFixed(1)} detour ${c.detour.toFixed(3)} inside ${(c.inside * 100).toFixed(2)}% overlaps ${c.overlaps.toFixed(2)} s`);
    const { street } = peopleOf(sim);
    writeFileSync(`${process.env.OUT}.${name}.${rain}.json`, JSON.stringify({ at, tracks: [...tracks], solids: [...new Set(street.solids.flat())].filter((o) => Math.hypot(o.x - at[0], o.z - at[1]) < 45), edges: [...Array(street.count * 4).keys()].filter((e) => Math.hypot(street.sx[e]! - at[0], street.sz[e]! - at[1]) < 50).map((e) => [street.sx[e], street.sz[e], street.sx[e]! + street.dx[e]!, street.sz[e]! + street.dz[e]!, street.link[e]! < 0 ? (street.keep[e]! < 0.44 ? 1 : 2) : 0]) }));
    writeFileSync(process.env.OUT!, out.join('\n') + '\n');
  }
}, 1500000);
