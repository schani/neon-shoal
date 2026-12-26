import { writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { Vector3 } from 'three/webgpu';
import { grid, Harbour } from './afloat';
const D = 57.2958;
it('sails', () => {
  const demo = (process.env.TOWN ?? 'metropolis') as 'metropolis';
  const t9 = performance.now(); const sim = new Harbour(demo, Number(process.env.TIER ?? 4)); console.log('made', performance.now() - t9);
  const seconds = Number(process.env.FOR ?? 300);
  const boats = sim.boats as unknown as { boats: any[]; rounds: any[]; packet: any };
  const log = new Map<any, { name: string; pts: number[][]; rate: number; lat: number; fwd: number; drift: number; shore: number; near: number; jerk: number; heel: number; prev?: any }>();
  let t = 0;
  let cpu = 0, worst = 0;
  const up = (boats as any).update.bind(boats);
  (boats as any).update = (dt: number) => { const a = process.cpuUsage().user; up(dt); const ms = (process.cpuUsage().user - a) / 1000; cpu += ms; worst = Math.max(worst, ms); };
  const dt = 1 / 30;
  sim.run(seconds, () => {
    t += dt;
    for (const b of boats.boats) {
      if (b.berth !== null) continue;
      const m = b.craft.matrix; const p = new Vector3().setFromMatrixPosition(m); const f = new Vector3(0, 0, 1).transformDirection(m); const l = new Vector3(1, 0, 0).transformDirection(m);
      let r = log.get(b); if (!r) log.set(b, (r = { name: `${b.hull}${b.round ?? '-caller'}`, pts: [], rate: 0, lat: 0, fwd: 0, drift: 0, shore: 1e9, near: 1e9, jerk: 0, heel: 0 }));
      const yaw = Math.atan2(f.x, f.z); const q = r.prev; const now: any = { x: p.x, z: p.z, yaw, t };
      if (q) { now.vx = (p.x - q.x) / dt; now.vz = (p.z - q.z) / dt; now.r = Math.atan2(Math.sin(yaw - q.yaw), Math.cos(yaw - q.yaw)) / dt; r.rate = Math.max(r.rate, Math.abs(now.r));
        if (q.vx !== undefined) { const ax = (now.vx - q.vx) / dt, az = (now.vz - q.vz) / dt; const fw = ax * f.x + az * f.z, sd = ax * l.x + az * l.z; now.fw = (q.fw ?? fw) * 0.9 + fw * 0.1; now.sd = (q.sd ?? sd) * 0.9 + sd * 0.1; r.lat = Math.max(r.lat, Math.abs(now.sd)); r.fwd = Math.max(r.fwd, Math.abs(now.fw)); }
        const sp = Math.hypot(now.vx, now.vz); if (sp > 1) r.drift = Math.max(r.drift, Math.abs(Math.asin(Math.max(-1, Math.min(1, (now.vx * l.x + now.vz * l.z) / sp))))); }
      r.heel = Math.max(r.heel, Math.abs(l.y)); r.prev = now;
      const [H, B] = [b.build.how.length / 2, b.build.how.beam / 2];
      if (Math.round(t * 30) % 6 === 0) for (const o of boats.boats) if (o !== b && Math.hypot(o.pose.x - b.pose.x, o.pose.z - b.pose.z) < 40 && o.craft.presence > 0.5 && b.craft.presence > 0.5) { const h2 = o.build.how.length / 2; for (const i of [-0.85, -0.4, 0, 0.4, 0.85]) for (const j of [-0.85, -0.4, 0, 0.4, 0.85]) { const d = Math.hypot(b.pose.x + Math.sin(b.pose.yaw) * H * i - o.pose.x - Math.sin(o.pose.yaw) * h2 * j, b.pose.z + Math.cos(b.pose.yaw) * H * i - o.pose.z - Math.cos(o.pose.yaw) * h2 * j) - B - o.build.how.beam / 2; if (d < 0.6 && !((r as any).hits ??= new Map()).has(o)) { (r as any).hits.set(o, t); } if (d < r.near) { r.near = d; (r as any).who = `${o.hull}${o.round ?? '-'}@${t.toFixed(0)}`; } } }
      if (Math.round(t * 30) % 15 === 0) { r.pts.push([p.x, p.z, yaw, t, b.hand.way.join('/'), `${b.legs[0]?.do}${b.ship.ahead.toFixed(1)}`] as any); for (const i of [-1, -0.5, 0, 0.5, 1]) for (const j of [-1, 1]) { const c = grid.cellAt(p.x + f.x * H * i + l.x * B * j * (Math.abs(i) === 1 ? 0.5 : 1), p.z + f.z * H * i + l.z * B * j * (Math.abs(i) === 1 ? 0.5 : 1)); if (c >= 0 && sim.town.has(c, 0)) { if (r.shore > 0) console.log('ASHORE', r.name, t.toFixed(0), p.x.toFixed(1), p.z.toFixed(1), b.legs[0]?.do, 'off', b.hand.track ? b.hand.track.port(b.ship.x, b.ship.z, b.hand.s).toFixed(1) : '', 'shift', b.hand.shift.toFixed(1), 'room', (boats as any).sea.room(p.x, p.z).toFixed(1)); r.shore = Math.min(r.shore, -1); } } }
    }
  });
  for (const [b, r] of log) for (const [o, at] of (r as any).hits ?? []) { const q = log.get(o); if (!q || o.build.weight > b.build.weight) continue; const line = (z: any) => [30, 24, 18, 12, 8, 4, 0].map((e) => { const p = z.pts.reduce((m: any, c: any) => (Math.abs(c[3] - at + e) < Math.abs(m[3] - at + e) ? c : m)); return `${p[0].toFixed(0)},${p[1].toFixed(0)},${(p[2] * D).toFixed(0)}°,w${p[4]},${p[5]}`; }).join('  '); console.log(`HIT ${r.name}/${q.name} at ${at.toFixed(0)}\n   ${line(r)}\n   ${line(q)}`); }
  const colour: Record<string, string> = { sampan: '#d33', waterTaxi: '#e80', tug: '#28c', ferry: '#070', barge: '#80c' };
  let svg = '';
  for (let c = 0; c < grid.cellCount; c++) if (sim.town.top(c) >= 0) svg += `<polygon fill="${sim.town.has(c, 0) ? '#777' : '#bbb'}" points="${[0, 1, 2, 3].map((k) => `${grid.verts[grid.quads[c * 4 + k]! * 2]},${grid.verts[grid.quads[c * 4 + k]! * 2 + 1]}`).join(' ')}"/>`;
  const outline = (b: any, x: number, z: number, yaw: number, a: number, c: string) => { const [H, B] = [b.build.how.length / 2, b.build.how.beam / 2]; const [s, k] = [Math.sin(yaw), Math.cos(yaw)]; return `<polygon fill="${c}" fill-opacity="${a}" points="${[[H, 0], [H * 0.6, B], [-H, B], [-H, -B], [H * 0.6, -B]].map(([i, j]) => `${(x + s * i! + k * j!).toFixed(2)},${(z + k * i! - s * j!).toFixed(2)}`).join(' ')}"/>`; };
  for (const b of boats.boats) if (b.berth !== null) svg += outline(b, b.pose.x, b.pose.z, b.pose.yaw, 0.8, '#222');
  const every = Number(process.env.EVERY ?? 40);
  for (const [b, r] of log) { svg += `<polyline fill="none" stroke="${colour[b.hull]}" stroke-width=".3" points="${r.pts.map(([x, z]) => `${x!.toFixed(1)},${z!.toFixed(1)}`).join(' ')}"/>`; r.pts.forEach(([x, z, y], i) => { if (i % every === 0) svg += outline(b, x!, z!, y!, 0.45, colour[b.hull]!); }); }
  const [cx, cz, w] = (process.env.VIEW ?? '0,0,330').split(',').map(Number);
  writeFileSync(process.env.OUT ?? '/tmp/sail.svg', `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${cx! - w! / 2} ${cz! - w! / 2} ${w} ${w}" width="1600" height="1600"><rect x="-300" y="-300" width="600" height="600" fill="#def"/>${svg}</svg>`);
  console.log(`cpu ${(cpu / (seconds * 30)).toFixed(3)} ms a frame, worst ${worst.toFixed(1)}; rounds ${boats.rounds.map((r) => (r ? (r.call ? 'call' : 'way') : 'none')).join()}; moored ${boats.boats.filter((b) => b.berth !== null).length}`);
  for (const r of log.values()) console.log(r.name.padEnd(12), `${(r.pts.length / 2).toFixed(0)} s`, 'rate', (r.rate * D).toFixed(1), 'lat', r.lat.toFixed(2), 'fwd', r.fwd.toFixed(2), 'drift', (r.drift * D).toFixed(1), 'heel', (r.heel * D).toFixed(1), r.shore < 0 ? 'ASHORE' : 'afloat', 'nearest', r.near.toFixed(1), (r as any).who);
  expect(1).toBe(1);
}, 200_000);
