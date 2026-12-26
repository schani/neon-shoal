import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { DECK_Y } from '../src/model';
import { peopleOf } from './walking';
import { quarter, Sim } from './sim';
it('probe', () => {
  const f = process.env.OUT!;
  writeFileSync(f, '');
  const sim = new Sim(3);
  sim.load(quarter());
  sim.life.update(1 / 30);
  const { street } = peopleOf(sim); const s = street.wish.indexOf(Math.max(...street.wish));
  const me = { x: (street.sx[s * 4]! + street.sx[s * 4 + 2]!) / 2, y: DECK_Y, z: (street.sz[s * 4]! + street.sz[s * 4 + 2]!) / 2 };
  sim.camera.position.set(me.x, DECK_Y + 1.7, me.z); sim.camera.rotation.set(0, 1, 0, 'YXZ'); sim.camera.updateMatrixWorld(true);
  const p = peopleOf(sim) as any; const th = p.throng; const st = th.strides;
  const why: Record<string, number> = {}; const add = (k: string) => (why[k] = (why[k] ?? 0) + 1);
  const samples: string[] = [];
  for (let q = 0; q < 900; q++) {
    sim.life.update(1 / 30, me);
    if (q < 60 || q % 6) continue;
    for (let i = 0; i < p.crowd.walkers.high; i++) {
      if (!th.state[i] || th.state[i] === 3 || p.crowd.walkers.seen[i] !== 2) continue;
      const v = st.speed[i];
      if (v > 0.3) { add('moves'); continue; }
      let near = 9, who = -1; st.about(st.x[i], st.z[i], 3, (j: number, d: number) => { if (j !== i && d < near && st.lead[j] !== i && st.lead[i] !== j && (st.lead[i] < 0 || st.lead[i] !== st.lead[j])) { near = d; who = j; } });
      const M = ['none', 'walk', 'wait', 'turn', 'reach', 'stand', 'follow', 'other'], T = ['gone', 'walk', 'seek', 'STAND', 'leave', 'pause'];
      const say = (k: number) => `${M[st.mode[k]]}/${T[th.state[k]]}${st.mode[k] === 1 || st.mode[k] === 2 ? (st.slow[k] < 0.3 ? ' slow' : '') + (Math.hypot(st.cx[k], st.cz[k]) > 0.3 ? ' wants' : '') : ''}`;
      const k = `${say(i)}${st.lead[i] >= 0 ? ' <- ' + say(st.lead[i]) + (st.gone[i] < 1.1 ? '' : ' far') : ''}`;
      add(k);
      if (samples.length < 40 && (k.startsWith('walk') || k.startsWith('wait')) && Math.random() < 0.05) samples.push(`${k} near ${near.toFixed(2)} ${who < 3600 ? say(who) : 'cast ' + M[st.mode[who]]} mesh ${th.ways.mesh.near(st.x[i], st.z[i], 1.5) ? Math.hypot(th.ways.mesh.at.x - st.x[i], th.ways.mesh.at.z - st.z[i]).toFixed(2) : 'no'} v ${v.toFixed(2)} done ${st.done[i].toFixed(1)}/${st.last[i]} ends ${st.ends[i]} jam ${st.jam[i].toFixed(2)} slow ${st.slow[i].toFixed(2)} off ${st.out[i].toFixed(2)}`);
    }
  }
  // The cast.
  const cast: Record<string, number> = {}; let far = 0;
  const was = p.people.map((q: any) => [q.x, q.z]);
  for (let q = 0; q < 600; q++) {
    sim.life.update(1 / 30, me);
    p.people.forEach((o: any, j: number) => { const w = was[j]; if (w && Math.hypot(o.x - w[0], o.z - w[1]) > 0.4) far++; was[j] = [o.x, o.z]; if (q % 15 === 0) { const M = ['none', 'walk', 'wait', 'turn', 'reach', 'stand', 'follow', 'other']; const k = `cast ${o.actor ? 'actor ' : ''}${o.doing} ${o.settled ? 'settled' : ''} ${M[st.mode[o.row]]} ${o.lead ? 'led' : ''} ${o.speed > 0.3 ? 'moves' : 'still'}`; cast[k] = (cast[k] ?? 0) + 1; } });
  }
  samples.push(`jumps ${far}`, ...Object.entries(cast).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${n} ${k}`));
  writeFileSync(f, Object.entries(why).sort((a, b) => b[1] - a[1]).slice(0, 40).map(([k, n]) => `${n} ${k}`).join('\n') + '\n' + samples.join('\n'));
}, 200000);
