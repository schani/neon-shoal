import { Mat, type MeshWriter } from '../../../../engine';
import type { RoofCtx } from '../../context';
import { dark, lit, type Look, SODIUM, steel, zinc } from './look';
import { flood, ladder } from './steelwork';

type V3 = readonly [number, number, number];

const PAINT = [0x8a6f3a, 0x7a4436, 0x5f6c66, 0x74736a] as const;
const LEGS = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;

/** Edge a crane may reach over: nothing stands or hangs above this level beyond it. */
export const reachOver = (c: RoofCtx): number =>
  [0, 1, 2, 3].findIndex((k) => c.edges[k] === 'open' && c.town.top(c.town.neighbor(c.cell, k)) <= c.level);

/** Square lattice along +x: four chords and one diagonal per bay and face. `half` gives its half width at 0..1, straight between `bends`. */
function lattice(w: MeshWriter, l: number, bays: number, half: (t: number) => number, bends: readonly number[], chord: number): void {
  const on = (t: number, [sy, sz]: readonly [number, number]): V3 => [l * t, sy * half(t), sz * half(t)];
  const at = (i: number, q: readonly [number, number]): V3 => on(i / bays, q);
  for (const q of LEGS) w.tube(bends.map((t) => on(t, q)), chord, 4);
  w.stream('detail');
  LEGS.forEach((q, f) => {
    const r = LEGS[(f + 1) % 4]!;
    for (let i = 0; i < bays; i++) w.tube([at(i, i % 2 ? r : q), at(i + 1, i % 2 ? q : r)], chord * 0.5, 3);
  });
  w.stream('core');
}

/** Level-luffing dock crane: lattice tower, machine house on a slewing ring, boom held by ropes over an A-frame. */
export function crane(w: MeshWriter, c: RoofCtx, k: Look, edge: number): void {
  const r = (i: number) => c.crnd(130 + i);
  const j = (edge + 1) % 4;
  const [mx, mz] = [(c.foot[edge * 2]! + c.foot[j * 2]!) / 2 - c.cx, (c.foot[edge * 2 + 1]! + c.foot[j * 2 + 1]!) / 2 - c.cz];
  const l = Math.hypot(mx, mz) || 1;
  const slew = (r(0) - 0.5) * 0.7;
  const [cos, sin] = [Math.cos(slew), Math.sin(slew)];
  const paint = PAINT[Math.floor(r(1) * PAINT.length)]!;
  const h = 3.2 + 2.6 * r(2);
  const reach = l + 2.2 + 2.6 * r(3);
  const rise = Math.min(reach * (0.55 + 0.85 * r(4)), c.headroom - h - 3);

  w.frame(c.cx, c.y, c.cz, mx / l, mz / l);
  w.surface(Mat.concrete, 0x6c6a64, { wear: 0.9 });
  for (const [sx, sz] of LEGS) w.box(sx * 0.85 - 0.3, 0, sz * 0.85 - 0.3, sx * 0.85 + 0.3, 0.3, sz * 0.85 + 0.3, 'b');
  w.surface(Mat.chippedPaint, paint, { wear: 0.95 });
  w.push().translate(0, 0.3, 0).rotate('z', Math.PI / 2);
  lattice(w, h - 0.3, Math.max(3, Math.round(h / 1.1)), (t) => 0.85 - 0.3 * t, [0, 1], 0.06);
  w.pop();
  ladder(w, 0, 0, h, 0.2, false);

  w.push().frame(c.cx, c.y + h, c.cz, (mx * cos - mz * sin) / l, (mz * cos + mx * sin) / l);
  dark(w).cylinder(0, 0, 0, 0.3, 0.8, 0.8, 18, 'both');
  steel(w, k).box(-2.6, 0.3, -0.95, 1.5, 0.44, 0.95, '');
  w.surface(Mat.concrete, 0x5c5f5d, { wear: 0.85 }).box(-3, 0.12, -0.8, -2.35, 1.15, 0.8, '');
  // Machine house with a shallow pitched roof, louvred on one flank.
  const [x0, x1, y1, z1] = [-2.2, 0.5, 1.95, 0.74];
  w.surface(Mat.corrugated, paint, { wear: 0.9 });
  for (const s of [0, 1]) {
    w.push().rotate('y', Math.PI * s);
    const [a, b] = s ? [-x1, -x0] : [x0, x1];
    w.rect(a, 0.44, b, y1, z1);
    w.pop();
  }
  w.quad([x1, 0.44, z1], [x1, 0.44, -z1], [x1, y1, -z1], [x1, y1, z1]).quad([x1, y1, z1], [x1, y1, -z1], [x1, y1 + 0.2, 0], [x1, y1 + 0.2, 0]);
  w.quad([x0, 0.44, -z1], [x0, 0.44, z1], [x0, y1, z1], [x0, y1, -z1]).quad([x0, y1, -z1], [x0, y1, z1], [x0, y1 + 0.2, 0], [x0, y1 + 0.2, 0]);
  zinc(w, 0.95);
  w.quad([x0 - 0.1, y1 - 0.03, z1 + 0.1], [x1 + 0.1, y1 - 0.03, z1 + 0.1], [x1 + 0.1, y1 + 0.22, 0], [x0 - 0.1, y1 + 0.22, 0]);
  w.quad([x1 + 0.1, y1 - 0.03, -z1 - 0.1], [x0 - 0.1, y1 - 0.03, -z1 - 0.1], [x0 - 0.1, y1 + 0.22, 0], [x1 + 0.1, y1 + 0.22, 0]);
  dark(w);
  for (let y = 0.8; y < 1.6; y += 0.13) w.quad([x0 + 0.3, y, z1 + 0.05], [x0 + 1.3, y, z1 + 0.05], [x0 + 1.3, y + 0.12, z1], [x0 + 0.3, y + 0.12, z1]);
  w.decal('rust', x0, 0.44, x1, y1, z1 + 0.012, { seed: r(5), opacity: 0.8 });
  // Cab beside the foot of the boom; its lower glass leans in, so that the driver sees the hook.
  const [cz0, cz1, cx] = [z1 + 0.02, z1 + 0.98, 1.55];
  const on = r(6) < 0.35;
  steel(w, k).box(0.3, 0.44, cz0, cx, 0.62, cz1, '').box(0.25, 1.98, cz0 - 0.03, cx + 0.12, 2.06, cz1 + 0.05, '').box(0.3, 0.62, cz0, 0.36, 1.98, cz1, 'tb');
  for (const z of [cz0, cz1 - 0.05]) w.box(cx - 0.05, 0.62, z, cx, 1.98, z + 0.05, 'tb');
  w.surface(Mat.window, on ? 0xffc890 : 0x2a3032, { seed: r(7), wear: 0.7, glow: on ? 0.12 : 0 });
  w.quad([cx - 0.02, 0.62, cz1], [cx - 0.02, 0.62, cz0], [cx - 0.02, 1.98, cz0], [cx - 0.02, 1.98, cz1], [0, 0, 1, 1]);
  w.rect(0.36, 0.62, cx - 0.05, 1.98, cz1 - 0.02, [0, 0, 1, 1]);
  // A-frame.
  const apex: V3 = [-0.75, y1 + 1.9, 0];
  w.surface(Mat.chippedPaint, paint, { wear: 0.95 });
  for (const s of [-1, 1]) for (const x of [0.7, -2]) w.tube([[x, 0.44, s * (z1 + 0.05)], [apex[0], apex[1], s * 0.2]], 0.06, 5);
  dark(w).box(apex[0] - 0.22, apex[1] - 0.12, -0.3, apex[0] + 0.22, apex[1] + 0.14, 0.3, '');
  // Boom, its ropes and what hangs from it.
  const foot: V3 = [1.2, 0.75, 0];
  const [dx, dy] = [reach - foot[0], rise];
  const long = Math.hypot(dx, dy);
  w.push().translate(...foot).rotate('z', Math.atan2(dy, dx));
  w.surface(Mat.chippedPaint, paint, { wear: 0.95 });
  lattice(w, long, Math.round(long / 0.85), (t) => 0.1 + 0.26 * Math.min(1, t * 5, (1 - t) * 3), [0, 0.2, 2 / 3, 1], 0.036);
  w.push().translate(long * 0.55, 0, 0).rotate('z', -Math.atan2(dy, dx));
  flood(w, 0, -0.45, -0.52, 1500, SODIUM, 0.05);
  w.pop().pop();
  const tip: V3 = [reach, foot[1] + rise, 0];
  dark(w);
  for (const s of [-1, 1]) w.tube([[apex[0], apex[1] + 0.05, s * 0.18], [tip[0] - 0.2, tip[1] + 0.12, s * 0.08]], 0.014, 3);
  w.push().translate(...tip).rotate('x', Math.PI / 2).cylinder(0, -0.07, 0, 0.07, 0.24, 0.24, 14, 'both').pop();
  const hook = tip[1] - (1.5 + (tip[1] + 1) * r(8));
  for (const s of [-0.09, 0.09]) w.box(tip[0] + 0.2, hook, s - 0.011, tip[0] + 0.222, tip[1], s + 0.011, 'tb');
  w.surface(Mat.chippedPaint, 0x8a6c28, { wear: 0.95 }).box(tip[0] + 0.08, hook - 0.5, -0.15, tip[0] + 0.34, hook, 0.15, '');
  dark(w).tube([[0, 0], [0, -0.18], [0.13, -0.34], [0.25, -0.2], [0.23, -0.1]].map(([x, y]) => [tip[0] + 0.21 + x!, hook - 0.5 + y!, 0] as const), 0.036, 6);
  lit(w, 0xff2418, 0.75).cylinder(tip[0], tip[1] + 0.24, 0, tip[1] + 0.4, 0.06, 0.05, 8, 'both');
  w.pop();
}
