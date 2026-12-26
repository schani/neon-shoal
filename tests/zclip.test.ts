import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { Runner, DT } from './courses';
import { standOf } from './strides';
import { assets, clips, info } from './posed';
import { Footwork } from '../src/engine/actors/people/footwork';
import { paceOf } from '../src/engine/actors/people/walkers';
it('clip', () => {
  const av = info.avatars.findIndex((a) => a.sex === (process.env.WHO ?? 'm')); const name = process.env.WHO === 'f' ? 'walkF' : 'walkM2';
  const r = new Runner(av, name); r.walk(0.1, 1.2); const w = r.w; const fw = new Footwork(assets); const k = clips.findIndex((c) => c.name === name); const c = clips[k]!;
  const own = paceOf(c, info.avatars[av]!, 1); let o = `own ${own} count ${c.count} fps ${c.fps} off ${fw.off(av, k)} ball ${JSON.stringify(fw.ball(av))}\n`;
  w.speed[0] = own; w.still[0] = 0; w.short[0] = 0; w.yaw[0] = 0; w.x[0] = w.y[0] = w.z[0] = 0;
  for (let f = 0; f < c.count; f++) { w.step[0] = f / c.count; r.row.fill(0); w.write(0, r.row, 0, clips, 1); r.row.fill(0, 32); r.row[0]=r.row[1]=r.row[2]=r.row[3]=0; r.row[12] = 0; const s = standOf(r.row, 1);
    o += [f, ...[0, 1].map((q) => `${q ? 'R' : 'L'} kn ${s.knees[q]!.toFixed(0).padStart(3)} z ${s.soles[q]![1]![2].toFixed(2).padStart(5)} h ${s.soles[q]!.map((p) => (p[1] * 1000).toFixed(0).padStart(4)).join('')} b ${fw.stands(k, f, q)}`), 'ch', s.chest[1].toFixed(3)].join(' | ') + '\n'; }
  writeFileSync('/private/tmp/claude-501/-Users-schani-Explore-town-builder/c04e77be-c176-4fa2-b42b-028c943f957c/scratchpad/motion/clip.txt', o);
});
