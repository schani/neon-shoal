import { Mat, type MeshWriter } from '../../../../engine';
import { tubeLight } from '../common';
import { type Panel, rail, skin, sweep, type SweepOptions } from '../spire/outline';
import { cheek } from '../spire/solids';
import { dark, grating, lit, type Look, MERCURY, railing, SODIUM, steel, zinc } from './look';
import type { Shop } from './works';

type V3 = readonly [number, number, number];

/** Rolled beam along a wall and round its corners: two flanges and a web. */
export function girder(w: MeshWriter, p: Panel, y0: number, y1: number, z: number, o: SweepOptions = {}): void {
  const t = 0.025;
  sweep(w, p, [[y0, 0], [y0, z], [y0 + t, z], [y0 + t, z * 0.3], [y1 - t, z * 0.3], [y1 - t, z], [y1, z], [y1, 0]], o);
}

/** Half of an H-column at a panel's end; the next wall draws the other half. */
export function halfColumn(w: MeshWriter, p: Panel, right: boolean, y0: number, y1: number, z: number, half = 0.15): void {
  const e = right ? p.right : p.left;
  if (e.kind === 'concave') return;
  const t = 0.025;
  const x = right ? p.w - half : half;
  const look = right ? -1 : 1;
  const web = right ? p.w - 0.012 : 0.012;
  skin(w, p, y0, y1, z, right ? { from: x } : { to: x });
  cheek(w, x, y0, y1, z - t, z, look);
  cheek(w, web, y0, y1, 0, z - t, look);
}

/** Free-standing H-column, flanges facing z. */
export function column(w: MeshWriter, x: number, z: number, y0: number, y1: number, s = 0.13): void {
  const t = 0.022;
  for (const d of [-1, 1]) w.box(x - s, y0, z + d * s - (d > 0 ? t : 0), x + s, y1, z + d * s + (d > 0 ? 0 : t), 'tb');
  w.quad([x - 0.012, y0, z - s], [x - 0.012, y0, z + s], [x - 0.012, y1, z + s], [x - 0.012, y1, z - s]);
  w.quad([x + 0.012, y0, z + s], [x + 0.012, y0, z - s], [x + 0.012, y1, z - s], [x + 0.012, y1, z + s]);
}

/** Angle-iron brace between two points of the wall plane. */
export function brace(w: MeshWriter, a: readonly [number, number], b: readonly [number, number], z: number, half = 0.045): void {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const [nx, ny] = [(-(b[1] - a[1]) / l) * half, ((b[0] - a[0]) / l) * half];
  const P = (q: readonly [number, number], s: number, d: number): V3 => [q[0] + nx * s, q[1] + ny * s, d];
  w.quad(P(a, -1, z), P(b, -1, z), P(b, 1, z), P(a, 1, z));
  w.quad(P(b, -1, z - 0.012), P(a, -1, z - 0.012), P(a, 1, z - 0.012), P(b, 1, z - 0.012));
  // The leg that stands out.
  w.quad(P(a, 1, z), P(b, 1, z), P(b, 1, z - 0.08), P(a, 1, z - 0.08));
  w.quad(P(b, 1, z), P(a, 1, z), P(a, 1, z - 0.08), P(b, 1, z - 0.08));
}

/** Plate where members meet, with its bolts. */
export function gusset(w: MeshWriter, x: number, y: number, z: number, s = 0.17): void {
  w.box(x - s, y - s, z, x + s, y + s, z + 0.014);
  for (const i of [-1, 1]) for (const j of [-1, 1]) w.box(x + i * s * 0.62 - 0.016, y + j * s * 0.62 - 0.016, z + 0.014, x + i * s * 0.62 + 0.016, y + j * s * 0.62 + 0.016, z + 0.034);
}

/** Tubular handrail along the outline at depth z: two rails, toe board, posts. */
export function guard(w: MeshWriter, p: Panel, y: number, z: number, o: SweepOptions = {}): void {
  railing(w);
  const r = 0.02;
  for (const h of [0.55, 1.08]) sweep(w, p, [[y + h - r, z - r], [y + h, z + r], [y + h + r, z - r], [y + h - r, z - r]], o);
  sweep(w, p, [[y, z + r], [y + 0.12, z + r]], o);
  sweep(w, p, [[y + 0.12, z + r - 0.01], [y, z + r - 0.01]], o);
  const line = rail(p, z);
  const a = o.from ?? line[0]!.x;
  const b = o.to ?? line[line.length - 1]!.x;
  const n = Math.max(1, Math.round((b - a) / 1.5));
  for (let i = 0; i <= n; i++) {
    const x = Math.min(b - 0.03, Math.max(a + 0.03, a + ((b - a) * i) / n));
    w.box(x - 0.02, y, z - 0.02, x + 0.02, y + 1.08, z + 0.02, 'tb');
  }
}

/** Grated walkway on brackets with its handrail. */
export function walkway(w: MeshWriter, p: Panel, k: Look, y: number, z0: number, reach: number, ends: { left: boolean; right: boolean }): void {
  const z1 = z0 + reach;
  w.stream('core');
  grating(w);
  sweep(w, p, [[y - 0.05, z0], [y - 0.05, z1 - 0.05]], ends);
  sweep(w, p, [[y, z1 - 0.05], [y, z0]], ends);
  steel(w, k);
  sweep(w, p, [[y - 0.13, z1 - 0.05], [y - 0.13, z1], [y + 0.01, z1], [y + 0.01, z1 - 0.05], [y - 0.13, z1 - 0.05]], ends);
  w.stream('detail');
  guard(w, p, y, z1 - 0.03, ends);
  steel(w, k);
  const n = Math.max(2, Math.round(p.w / 2.2));
  for (let i = 0; i < n; i++) {
    const x = (p.w * (i + 0.5)) / n;
    strut(w, [x, y - 0.75, 0], [x, y - 0.06, z1 - 0.1], 0.03);
    w.box(x - 0.03, y - 0.12, 0, x + 0.03, y - 0.05, z1 - 0.06, 'tk');
  }
  w.stream('core');
}

/** Square bar between two points at the same x. */
export function strut(w: MeshWriter, a: V3, b: V3, half: number): void {
  const t = half * 2;
  w.quad([a[0] - half, a[1], a[2]], [a[0] + half, a[1], a[2]], [b[0] + half, b[1], b[2]], [b[0] - half, b[1], b[2]]);
  w.quad([a[0] - half, a[1], a[2]], [b[0] - half, b[1], b[2]], [b[0] - half, b[1] + t, b[2]], [a[0] - half, a[1] + t, a[2]]);
  w.quad([b[0] + half, b[1], b[2]], [a[0] + half, a[1], a[2]], [a[0] + half, a[1] + t, a[2]], [b[0] + half, b[1] + t, b[2]]);
}

/** Rung ladder at depth z from y0 to y1, caged above head height. */
export function ladder(w: MeshWriter, x: number, y0: number, y1: number, z: number, caged: boolean): void {
  w.stream('detail');
  railing(w);
  for (const s of [-0.21, 0.21]) w.box(x + s - 0.022, y0, z - 0.012, x + s + 0.022, y1, z + 0.012, 'b');
  for (let y = y0 + 0.2; y < y1; y += 0.3) w.quad([x - 0.2, y, z + 0.008], [x + 0.2, y, z + 0.008], [x + 0.2, y + 0.022, z + 0.008], [x - 0.2, y + 0.022, z + 0.008]);
  for (let y = y0 + 0.5; y < y1; y += 1.7) for (const s of [-0.21, 0.21]) w.box(x + s - 0.015, y, 0, x + s + 0.015, y + 0.03, z, 'kf');
  if (caged) {
    const hoop = [[-0.3, 0], [-0.34, 0.3], [-0.18, 0.62], [0.18, 0.62], [0.34, 0.3], [0.3, 0]] as const;
    for (let y = y0 + 0.3; y < y1; y += 1.1) w.tube(hoop.map(([hx, hz]) => [x + hx, y, z + hz] as const), 0.012, 3);
    for (const [hx, hz] of hoop.slice(1, 5)) w.box(x + hx - 0.012, y0, z + hz - 0.006, x + hx + 0.012, y1, z + hz + 0.006, 'tb');
  }
  w.stream('core');
}

/** Lamp in a wire guard on a wall: a point of light one can see from across the water. */
export function bulkhead(w: MeshWriter, x: number, y: number, z: number, candela: number, color = SODIUM): void {
  dark(w).box(x - 0.07, y - 0.1, z, x + 0.07, y + 0.12, z + 0.04);
  lit(w, color, 0.62).cylinder(x, y - 0.08, z + 0.1, y + 0.09, 0.05, 0.045, 7, 'both');
  if (candela > 0) {
    w.light('point', x, y, z + 0.2, { color, power: candela, w: 0.12 });
    w.anchor('lamp', x, y, z + 0.1, 1, color);
  }
}

/** The lamps a firm fixed to its walls: bulbs in wire guards, enamel domes on swan necks, or tubes in a steel tray. */
export function wallLamp(w: MeshWriter, { b }: Shop, x: number, y: number, z: number, candela: number): void {
  const kind = Math.floor(b.rnd(360) * 3);
  const color = b.rnd(361) < 0.55 ? SODIUM : b.rnd(361) < 0.8 ? MERCURY : 0xc4ffd8;
  if (kind === 0) {
    bulkhead(w, x, y, z, candela, color);
    return;
  }
  if (kind === 1) {
    w.stream('detail');
    zinc(w).tube([[x, y + 0.12, z], [x, y + 0.36, z + 0.12], [x, y + 0.38, z + 0.32], [x, y + 0.22, z + 0.42]], 0.016, 4);
    w.stream('core').surface(Mat.chippedPaint, 0x3c4a44, { wear: 0.7 }).cylinder(x, y + 0.06, z + 0.42, y + 0.22, 0.2, 0.05, 10, 'none');
    lit(w, color, 0.6).cylinder(x, y + 0.05, z + 0.42, y + 0.09, 0.07, 0.07, 6, 'both');
    if (candela > 0) w.light('spot', x, y + 0.04, z + 0.42, { color, power: candela * 3, angle: 1.15, core: 0.3, w: 0.2, shadow: 0.4, range: 9 });
  } else {
    dark(w).box(x - 0.62, y + 0.03, z, x + 0.62, y + 0.12, z + 0.13, 'k');
    lit(w, color, 0.55).box(x - 0.58, y - 0.005, z + 0.045, x + 0.58, y + 0.03, z + 0.08, 't');
    if (candela > 0) tubeLight(w, [x - 0.55, y - 0.02, z + 0.1], [x + 0.55, y - 0.02, z + 0.1], color, 0.3, 0.04, { range: 7 });
  }
  if (candela > 0) w.anchor('lamp', x, y, z + 0.15, 1, color);
}

/** Flood lamp on a bracket, tilted down and out; `aim` leans it further out. */
export function flood(w: MeshWriter, x: number, y: number, z: number, candela: number, color = SODIUM, aim = 0.45, shadow = 1): void {
  dark(w).box(x - 0.03, y + 0.05, z, x + 0.03, y + 0.11, z + 0.42, 'k');
  w.push().translate(x, y, z + 0.52).rotate('x', -aim);
  w.box(-0.2, 0, -0.14, 0.2, 0.17, 0.14, 'b');
  lit(w, color, 0.72).quad([-0.18, 0.005, -0.12], [0.18, 0.005, -0.12], [0.18, 0.005, 0.12], [-0.18, 0.005, 0.12]);
  w.pop();
  if (candela <= 0) return;
  w.light('spot', x, y - 0.05, z + 0.55, { color, power: candela, angle: 1.0, w: 0.3, shadow, dir: [0, -1, aim] });
  w.anchor('lamp', x, y, z + 0.5, 1, color);
}

/** Sheet-metal flashing: covers joints and edges. */
export function flashing(w: MeshWriter, p: Panel, y0: number, y1: number, z: number, o: SweepOptions = {}): void {
  zinc(w);
  sweep(w, p, [[y0, z], [y0, z + 0.02], [y1, z + 0.02], [y1, z]], o);
}

/** Runway beam standing out of the wall at height y, an electric hoist on it, its chain and hook at rest `drop` below. */
export function cathead(w: MeshWriter, k: Look, x: number, y: number, reach: number, drop: number): void {
  steel(w, k);
  w.box(x - 0.09, y + 0.2, 0, x + 0.09, y + 0.225, reach, 'k').box(x - 0.09, y, 0, x + 0.09, y + 0.025, reach, 'k').box(x - 0.012, y + 0.025, 0, x + 0.012, y + 0.2, reach, 'ktb');
  strut(w, [x, y + 1, 0.02], [x, y + 0.2, reach * 0.7], 0.03);
  const z = reach - 0.4;
  w.surface(Mat.chippedPaint, 0x8a6c28, { wear: 0.95 }).box(x - 0.17, y - 0.42, z - 0.2, x + 0.17, y - 0.1, z + 0.2, '');
  dark(w).box(x - 0.13, y - 0.1, z - 0.07, x + 0.13, y + 0.02, z + 0.07, '');
  w.stream('detail');
  for (const s of [-0.05, 0.05]) w.box(x + s - 0.01, y - drop, z - 0.01, x + s + 0.01, y - 0.42, z + 0.01, 'tb');
  w.box(x - 0.09, y - drop - 0.16, z - 0.05, x + 0.09, y - drop, z + 0.05, '');
  w.tube([[x, y - drop - 0.16, z], [x, y - drop - 0.27, z], [x + 0.09, y - drop - 0.37, z], [x + 0.16, y - drop - 0.27, z]], 0.022, 6);
  w.stream('core');
}

/** Rainwater pipe with its clips, over a whole storey; `foot` ends it in a shoe above the pavement. */
export function rainPipe(w: MeshWriter, x: number, z: number, h: number, foot: boolean): void {
  w.stream('detail');
  zinc(w, 0.95);
  const y0 = foot ? 0.3 : 0;
  w.cylinder(x, y0, z, h, 0.055, 0.055, 8, 'none');
  if (foot) w.tube([[x, y0 + 0.02, z], [x, 0.2, z + 0.03], [x, 0.12, z + 0.16]], 0.055, 8);
  for (const y of [0.9, 2.6]) w.box(x - 0.075, y, z - 0.07, x + 0.075, y + 0.04, z + 0.03);
  w.stream('core');
}
