import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { DECK_Y } from '../src/model';
import { DISTRICTS, peopleOf } from './walking';
import { quarter, Sim } from './sim';
it('dense', () => {
  const out: string[] = [];
  for (const small of [true, false]) {
    const sim = small ? new Sim(3) : new Sim(3, 'metropolis');
    if (small) sim.load(quarter());
    sim.life.update(1 / 30);
    const places: Record<string, readonly number[]> = small ? { quarter: [0, 0] } : DISTRICTS;
    for (const [name, at] of Object.entries(places)) {
      const { street } = peopleOf(sim); const s = street.wish.indexOf(Math.max(...street.wish));
      const me = small ? { x: (street.sx[s * 4]! + street.sx[s * 4 + 2]!) / 2, y: DECK_Y, z: (street.sz[s * 4]! + street.sz[s * 4 + 2]!) / 2 } : { x: at[0]!, y: DECK_Y, z: at[1]! };
      sim.camera.position.set(me.x, DECK_Y + 1.7, me.z); sim.camera.rotation.set(0, at[2] ?? 1, 0, 'YXZ'); sim.camera.updateMatrixWorld(true);
      for (let q = 0; q < 30; q++) sim.life.update(1 / 30, me);
      const th = (peopleOf(sim) as any).throng;
      const rows: string[] = [];
      let [n, a, st] = [0, 0, 0];
      for (let c = 0; c < street.count; c++) {
        const e = c * 4;
        const [cx, cz] = [(street.sx[e]! + street.sx[e + 2]!) / 2, (street.sz[e]! + street.sz[e + 2]!) / 2];
        const d = Math.hypot(cx - me.x, cz - me.z);
        if (d > 40) continue;
        let area = 0; for (let k = 0; k < 4; k++) area += (street.sx[e + k]! * street.sz[e + ((k + 1) & 3)]! - street.sx[e + ((k + 1) & 3)]! * street.sz[e + k]!) / 2;
        area = Math.abs(area);
        // walkable
        let ok = 0, all = 0;
        const mesh = th.ways.mesh;
        for (let u = 0.05; u < 1; u += 0.1) for (let v = 0.05; v < 1; v += 0.1) { const x = (street.sx[e]! * (1 - u) + street.sx[e + 1]! * u) * (1 - v) + (street.sx[e + 3]! * (1 - u) + street.sx[e + 2]! * u) * v; const z = (street.sz[e]! * (1 - u) + street.sz[e + 1]! * u) * (1 - v) + (street.sz[e + 3]! * (1 - u) + street.sz[e + 2]! * u) * v; all++; if (mesh.near(x, z, 0.1)) ok++; }
        const seen = (sim.life as any).people.throng.sight.seen[c];
        rows.push(`  d ${d.toFixed(0)} seen ${seen} area ${area.toFixed(0)} free ${((area * ok) / all).toFixed(0)} here ${th.here[c]} rests ${th.rests[c]} wish ${street.wish[c]!.toFixed(1)} wanted ${th.wanted[c].toFixed(1)} room ${street.room[c]!.toFixed(1)} walkers/m2 ${((th.here[c] - th.rests[c]) / (area * ok / all)).toFixed(2)}`);
        if (seen) { n += th.here[c]; a += (area * ok) / all; st += th.rests[c]; }
      }
      out.push(`${name} alive ${th.alive} seen streets: people ${n} standing ${st} free m2 ${a.toFixed(0)} density ${(n / a).toFixed(2)} walking ${((n - st) / a).toFixed(2)}`, ...rows.sort((p, q) => +p.split(' ')[3]! - +q.split(' ')[3]!).slice(0, 12));
      writeFileSync(process.env.OUT!, out.join('\n'));
    }
  }
}, 900000);
