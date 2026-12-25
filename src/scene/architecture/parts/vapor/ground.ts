import { Mat, type MeshWriter } from '../../../../engine';
import { hash } from '../../../../model';
import type { DeckCtx, QuayCtx, RoomCtx, UnderCtx } from '../../context';
import { bulb, edgeOut, tubeLight } from '../common';
import { bush, flower } from '../canopy/plants';
import { isVapor, ROUND } from './facade';
import { band, capEnd, edgePath, enter, mix, nextAlong, patch, roundedFoot, sweep } from './outline';
import { flamingo, globeLamp, pylon } from './props';
import { palmTub } from './rooftop';

const QUAY_ROUND = 1.3;

/** Which neighbourhoods get the chequered floor. */
const chequered = (c: RoomCtx): boolean => hash(Math.round(c.cx / 15), Math.round(c.cz / 15), 91) < 0.6;

export function deck(w: MeshWriter, c: DeckCtx): void {
  const { swatch, foot, edges } = c;
  const y = 1.6;
  const plan = roundedFoot(c, QUAY_ROUND);
  const pale = mix(swatch.trim, 0xe8dcd0, 0.5);
  w.surface(Mat.tile, pale, { wear: 0.35 }).slab(plan, y);
  const checks = chequered(c);
  if (checks) {
    const dark = mix(swatch.neon, 0x584858, 0.5);
    w.surface(Mat.tile, dark, { wear: 0.35 });
    const at = (u: number, v: number, i: number) => {
      const a = foot[i]! * (1 - u) + foot[2 + i]! * u;
      const b = foot[6 + i]! * (1 - u) + foot[4 + i]! * u;
      return a * (1 - v) + b * v;
    };
    const n = 6;
    w.push().frame(0, 0, 0);
    for (let i = 0; i < n; i++)
      for (let j = i % 2; j < n; j += 2) {
        if ((i === 0 || i === n - 1) && (j === 0 || j === n - 1)) continue;
        const p = [i / n, j / n, (i + 1) / n, (j + 1) / n] as const;
        const k = w.vertex(at(p[0], p[1], 0), y + 0.015, at(p[0], p[1], 1), 0, 1, 0, 0, 0);
        w.vertex(at(p[0], p[3], 0), y + 0.015, at(p[0], p[3], 1), 0, 1, 0, 0, 1);
        w.vertex(at(p[2], p[3], 0), y + 0.015, at(p[2], p[3], 1), 0, 1, 0, 1, 1);
        w.vertex(at(p[2], p[1], 0), y + 0.015, at(p[2], p[1], 1), 0, 1, 0, 1, 0);
        w.tri(k, k + 1, k + 2);
        w.tri(k, k + 2, k + 3);
      }
    w.pop();
  }
  if (c.reserved) return;
  // Corners between two closed or two sea-side edges are out of everyone's way.
  for (let k = 0; k < 4; k++) {
    const a = edges[k]!;
    const b = edges[(k + 3) % 4]!;
    if (a === 'joined' || b === 'joined') continue;
    const t = c.rnd(30 + k);
    const gx = c.cx - foot[k * 2]!;
    const gz = c.cz - foot[k * 2 + 1]!;
    const l = Math.hypot(gx, gz) || 1;
    w.frame(foot[k * 2]! + (gx / l) * 1.5, y, foot[k * 2 + 1]! + (gz / l) * 1.5);
    if (c.covered || c.headroom < 6) {
      if (t < 0.5) flamingo(w, 0, 0, 0, c.rnd(40 + k) * 6);
    } else if (t < 0.4) palmTub(w, 0, 0, c.rnd(41 + k), 0xffffff, 0.95);
    else if (t < 0.66) globeLamp(w, 0, 0, 0, t < 0.55 ? 0xffd9b0 : swatch.neon2);
    else if (t < 0.76) pylon(w, 0, 0, 0, c.rnd(43 + k), swatch.wall, swatch.neon, swatch.neon2);
    else if (t < 0.88) {
      flamingo(w, 0.2, 0, 0, t * 40);
      flamingo(w, -0.35, 0, 0.3, t * 70);
      flower(w, 0, 0, 0.5, t, 0.9);
    }
  }
  for (let k = 0; k < 4; k++) {
    if (edges[k] !== 'open' || c.rnd(50 + k) < 0.35) continue;
    const p = edgePath(c, k, QUAY_ROUND);
    if (p.x1 - p.x0 < 2.2) continue;
    enter(w, p, y);
    if (c.rnd(54 + k) < 0.6) rail(w, p.x0 + 0.25, p.x1 - 0.25);
    else {
      const a = p.x0 + 0.3;
      const b = p.x1 - 0.3;
      w.stream('detail').surface(Mat.stucco, 0xffffff, { wear: 0.3 }).box(a, 0, -0.75, b, 0.45, -0.2, 'b');
      for (let x = a + 0.4; x < b - 0.2; x += 0.75) bush(w, x, 0.36, -0.47, c.rnd(x * 10), 0.7);
    }
  }
}

/** White ship's railing, 0.95 m, set just inside the edge. */
function rail(w: MeshWriter, x0: number, x1: number): void {
  w.stream('detail').surface(Mat.metal, 0xf6f6f2, { wear: 0.3 });
  const n = Math.max(1, Math.round((x1 - x0) / 1.6));
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    w.box(x - 0.035, 0, -0.27, x + 0.035, 0.92, -0.2, 'tb');
  }
  w.box(x0 - 0.06, 0.9, -0.29, x1 + 0.06, 0.98, -0.18, '');
  for (const y of [0.32, 0.6]) w.box(x0, y, -0.26, x1, y + 0.05, -0.21, 'lrb');
}

/** Rounded white bulkhead with a neon waterline and lit portholes. */
export function quay(w: MeshWriter, c: QuayCtx): void {
  const { swatch, h } = c;
  const p = edgePath(c, c.wall.edge, QUAY_ROUND);
  w.stream('core').surface(Mat.stucco, 0x6f7f88, { wear: 0.9 });
  sweep(w, p, [0, 0, h - 1.25, 0]);
  w.surface(Mat.stucco, mix(swatch.wall, 0xffffff, 0.15), { wear: 0.6 });
  sweep(w, p, [h - 1.25, 0, h - 1.25, 0.06, h - 0.34, 0.06]);
  w.surface(Mat.stucco, swatch.trim, { wear: 0.4 });
  const cap = [h - 0.34, 0.06, h - 0.3, 0.22, h, 0.22, h, -0.02];
  sweep(w, p, cap);
  for (const end of [0, 1] as const) if (!isVapor(c, nextAlong(c, c.wall.edge, end === 1), 0)) capEnd(w, p, cap, end);
  w.surface(Mat.neon, swatch.neon, { glow: 0.36 });
  sweep(w, p, [h - 0.5, 0.05, h - 0.475, 0.14, h - 0.385, 0.14, h - 0.36, 0.05]);
  tubeLight(w, [p.x0, h - 0.43, 0.15], [p.x1, h - 0.43, 0.15], swatch.neon, 0.36, 0.1);
  if (c.rnd(60 + c.wall.edge) < 0.3) {
    const m = (p.x0 + p.x1) / 2;
    w.stream('detail').surface(Mat.metal, 0xe8ecec, { wear: 0.5 });
    for (const s of [-0.26, 0.26]) w.box(m + s - 0.035, h - 2.4, 0.26, m + s + 0.035, h + 0.55, 0.33, 'b');
    for (let i = 0; i < 6; i++) w.box(m - 0.26, h - 2.1 + i * 0.36, 0.27, m + 0.26, h - 2.04 + i * 0.36, 0.32, 'lrk');
  }
}

/** Tube-lit soffit whose lines join up under neighbouring rooms, and fan brackets back to the building. */
export function soffit(w: MeshWriter, c: UnderCtx): void {
  const { town, level, swatch } = c;
  w.surface(Mat.stucco, mix(swatch.trim, swatch.wall, 0.3), { wear: 0.3 }).slab(roundedFoot(c, ROUND), c.y, false);
  const mate = (n: number) => isVapor(c, n) && !town.has(n, level - 1);
  const a = patch(c, 0.95, mate);
  const b = patch(c, 1.25, mate);
  const e = patch(c, 1.9, mate);
  const g = patch(c, 2.05, mate);
  w.surface(Mat.stucco, swatch.trim, { wear: 0.2 });
  band(w, b.q, e.q, c.y - 0.14, false);
  for (let k = 0; k < 4; k++) {
    if (a.joined[k]) continue;
    const l = edgeOut(w, b.q, k, c.y);
    w.surface(Mat.stucco, swatch.trim, { wear: 0.2 }).rect(0, -0.14, l, 0, 0);
    const n = edgeOut(w, e.q, k, c.y);
    w.quad([n, -0.14, 0], [0, -0.14, 0], [0, 0, 0], [n, 0, 0]);
  }
  w.surface(Mat.neon, swatch.neon, { glow: 0.38 });
  band(w, a.q, b.q, c.y - 0.03, false);
  w.surface(Mat.neon, swatch.neon2, { glow: 0.34 });
  band(w, e.q, g.q, c.y - 0.03, false);
  w.frame(c.cx, c.y, c.cz);
  bulb(w, 0, -0.4, 0, swatch.neon, 220, { w: 1 });
  for (let k = 0; k < 4; k++) {
    const n = town.neighbor(c.cell, k);
    if (!town.has(n, level) || !town.has(n, level - 1)) continue;
    const l = edgeOut(w, c.foot, k, c.y);
    w.stream('core').surface(Mat.stucco, swatch.trim, { wear: 0.25 });
    for (const x of [l * 0.22, l * 0.78]) fanBracket(w, x, 1.9, 1.5);
  }
}

/** Quarter-round bracket, 0.2 m thick, springing from the wall in the plane x. The wall lies towards +z. */
function fanBracket(w: MeshWriter, x: number, deep: number, tall: number): void {
  const n = 5;
  for (const s of [-1, 1]) {
    const m = w.vertex(x + s * 0.1, 0, 0.35, s, 0, 0, 0, 0);
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * (Math.PI / 2);
      w.vertex(x + s * 0.1, -Math.sin(a) * tall, 0.35 - Math.cos(a) * deep, s, 0, 0, Math.cos(a) * deep, Math.sin(a) * tall);
      if (i) {
        if (s > 0) w.tri(m, m + i + 1, m + i);
        else w.tri(m, m + i, m + i + 1);
      }
    }
  }
  for (let i = 0; i < n; i++) {
    const a = (i / n) * (Math.PI / 2);
    const b = ((i + 1) / n) * (Math.PI / 2);
    w.quad(
      [x - 0.1, -Math.sin(b) * tall, 0.35 - Math.cos(b) * deep],
      [x + 0.1, -Math.sin(b) * tall, 0.35 - Math.cos(b) * deep],
      [x + 0.1, -Math.sin(a) * tall, 0.35 - Math.cos(a) * deep],
      [x - 0.1, -Math.sin(a) * tall, 0.35 - Math.cos(a) * deep],
    );
  }
}
