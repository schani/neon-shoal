import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { CHANNELS } from '../src/engine/actors/people/poser';
import { city, clips, VIEWS } from './crowd';
import { Judge } from './strides';
import { DECK_Y } from '../src/model';

it('baseline', () => {
  const all = new Judge(); const by = { walk: new Judge(), stand: new Judge(), change: new Judge() };
  const row = new Float32Array(CHANNELS * 4);
  const c = city(0); const w = c.walkers; let t = 0;
  const DT = 1 / 60;
  let ms = 0, n = 0;
  for (const name of ['stacks'] as const) {
    const at = VIEWS[name];
    c.run(5, at); 
    const who = [...w.seen.keys()].filter((i) => w.seen[i] === 2 && Math.hypot(w.x[i]! - at[0], w.z[i]! - at[1]) < 14).slice(0, 12);
    const tracks = who.map(() => [] as Float32Array[]);
    const stills = who.map(() => [] as number[]);
    for (let f = 0; f < 300; f++) { (c as any).run(DT * 0.99, at, 0, DT); who.forEach((i, k) => { w.write(i, row, 0, clips, f * DT); tracks[k]!.push(row.slice()); stills[k]!.push(w.still[i]!); }); }
    who.forEach((_, k) => {
      const s0 = Math.min(...stills[k]!), s1 = Math.max(...stills[k]!);
      const kind = s0 > 0.9 ? by.stand : s1 < 0.3 ? by.walk : by.change;
      for (const j of [all, kind]) { j.cut(); tracks[k]!.forEach((m, f) => { const a = performance.now(); j.note(m, f * DT, DT, () => m[1]!); ms += performance.now() - a; n++; }); }
    });
  }
  writeFileSync('/private/tmp/claude-501/-Users-schani-Explore-town-builder/c04e77be-c176-4fa2-b42b-028c943f957c/scratchpad/motion/base.json', JSON.stringify({ all: all.report, walk: by.walk.report, stand: by.stand.report, change: by.change.report, ms: ms / n }, null, 1));
}, 600000);
