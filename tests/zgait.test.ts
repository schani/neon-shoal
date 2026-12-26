import { writeFileSync, mkdirSync } from 'node:fs';
import { it } from 'vitest';
import { COURSES, DT, Runner } from './courses';
import { Judge } from './strides';
import { clips, info, poseOf } from './posed';
import { paceOf } from '../src/engine/actors/people/walkers';
const OLD = !!process.env.OLD;
const joints = (r: Runner) => { const m = poseOf(r.row, r.time); const b = info.avatars[r.row[7]!]!.bind; return Array.from({ length: 22 }, (_, i) => [0, 1, 2].map((k) => { const q = m[i * 3 + k]!; const p = b[i]!; return Math.round((q[0]! * p[0]! + q[1]! * p[1]! + q[2]! * p[2]! + q[3]!) * 1e4) / 1e4; })); };
const out = '/private/tmp/claude-501/-Users-schani-Explore-town-builder/c04e77be-c176-4fa2-b42b-028c943f957c/scratchpad/motion/tracks' + (process.env.TAG ?? '');
mkdirSync(out, { recursive: true });
const m = info.avatars.findIndex((a) => a.sex === 'm'), f = info.avatars.findIndex((a) => a.sex === 'f');
for (const name of (process.env.COURSE ?? Object.keys(COURSES).join()).split(',')) it.concurrent(name, async () => {
  const who = (process.env.WHO ?? 'm') === 'm' ? [m, 'walkM2'] as [number, string] : [f, 'walkF'] as [number, string];
  const r = new Runner(...who); const j = new Judge(); const rows: unknown[] = [];
  let ms = 0, n = 0;
  const up = r.legs.update.bind(r.legs); r.legs.update = (...a) => { const t = performance.now(); up(...a); ms += performance.now() - t; n++; };
  const L = r.legs as any;
  const B = info.avatars[who[0]]!.bind; let [step, still, short] = [0, 1, 0];
  r.each = () => {
    if (OLD) {
      const w = r.w, v = w.speed[0]!, own = paceOf(clips[w.gaits[0]!.walk]!, info.avatars[who[0]]!, 1), c = clips[w.gaits[0]!.walk]!;
      const slow = Math.max(0, Math.min(1, (1 - v / own) * 1.6)); const k = 1 - Math.exp(-DT * 6);
      step = (step + (v / own * DT * c.fps / c.count) / (1 - slow * 0.38)) % 1; short += (slow * 0.42 - short) * k; still += ((v < 0.22 ? 1 : 0) - still) * k;
      w.step[0] = step; w.still[0] = still; w.short[0] = short; w.write(0, r.row, 0, clips, r.time); const l = Math.max(still, short); r.row[12] = l * l * (3 - 2 * l);
    } const s = j.note(r.row, r.time, DT, (x, z) => r.w.ground(0, x, z)); rows.push({ t: r.time, x: r.w.x[0], z: r.w.z[0], yaw: r.w.yaw[0], v: r.w.speed[0], mode: L.mode[0], from: L.from[0], to: L.to[0], at: L.toAt[0], mix: L.mixed[0], down: [L.down[0], L.down[1]], soles: s.soles, knees: s.knees, chest: s.chest, head: s.head, y: r.w.ground(0, r.w.x[0]!, r.w.z[0]!), joints: joints(r) }); };
  COURSES[name]!(r);
  writeFileSync(`${out}/${name}.json`, JSON.stringify(rows)); writeFileSync(`${out}/${name}.report`, JSON.stringify({ name, ...j.report, us: (ms / n) * 1000 }));
}, 600000);
