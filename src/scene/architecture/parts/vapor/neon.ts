import { Mat, type MeshWriter } from '../../../../engine';
import { hash } from '../../../../model';
import type { RoomCtx, WallCtx } from '../../context';
import { tubeLight } from '../common';
import { type Look, trim, type Tubes } from './look';
import { cut, type Path, stand } from './outline';
import { lined, type Storey } from './plan';

type V3 = readonly [number, number, number];

const GLOW = 0.62;
const RADIUS = 0.014;
/** Bent glass on holders, `z` off the wall, or hung under a ledge if it is negative. */
export interface Tube {
  z: number;
  color: number;
  /** Tells one run from another. */
  seed: number;
  /** Share of its lengths that still burn. */
  burn: number;
  /** Metres from one electrode to the next. */
  pitch: number;
}
export const tubeOf = (k: Look, seed: number, z = 0.1, color = k.lamp): Tube => ({ z, color, seed, burn: k.burn, pitch: 1.1 + 1.2 * k.rnd(26) });

type State = 'on' | 'faulty' | 'dead';
function stateOf(t: Tube, i: number): State {
  const h = hash(Math.round(t.seed * 0xffff), i, 79);
  return h > t.burn ? 'dead' : h < 0.07 ? 'faulty' : 'on';
}
const glass = (w: MeshWriter, t: Tube, s: State): MeshWriter =>
  s === 'dead' ? w.stream('detail').surface(Mat.plastic, 0x9a958c, { wear: 0.7 }) : w.stream('detail').surface(Mat.neon, t.color, { glow: GLOW, seed: s === 'on' ? 0.4 : 0.96 + 0.03 * t.seed });
const holder = (w: MeshWriter): MeshWriter => w.surface(Mat.darkMetal, 0x4a4845, { wear: 0.8 });

/** Its light on the wall, from a little further out than the glass, or it would only graze it. */
function spill(w: MeshWriter, a: V3, b: V3, t: Tube, s: State, by = 1): void {
  tubeLight(w, a, b, t.color, GLOW, 0.11 * by, { mode: s === 'faulty' ? 2 : 1 });
}
const off = (p: Path, u: number, y: number, z: number): V3 => {
  const q = cut(p, u, u + 1e-3);
  return [q.x[0]! + q.mx[0]! * z, y, q.z[0]! + q.mz[0]! * z];
};

/** Tubes end to end along a path at height y. `shine`: how much of their light is real, 0 for the lines beside another. */
export function line(w: MeshWriter, p: Path, from: number, to: number, y: number, t: Tube, shine = 1): void {
  if (to - from < 0.3) return;
  const n = Math.max(1, Math.round((to - from) / t.pitch));
  const step = (to - from) / n;
  let run: [number, State] | null = null;
  for (let i = 0; i <= n; i++) {
    const u = from + i * step;
    const s = i < n ? stateOf(t, i) : 'dead';
    if (i < n) {
      const q = cut(p, u + 0.025, u + step - 0.025);
      glass(w, t, s).tube(q.x.map((x, j) => [x + q.mx[j]! * t.z, y, q.z[j]! + q.mz[j]! * t.z] as const), RADIUS, 5);
      holder(w);
      for (const v of [u + 0.05, u + step - 0.05]) stand(w, p, v, () => (t.z > 0 ? w.box(-0.018, y - 0.03, 0, 0.018, y + 0.022, t.z + 0.012, 'k') : w.box(-0.018, y - 0.02, t.z - 0.018, 0.018, y + 0.06, t.z + 0.018, 't')));
    }
    if (run && s !== run[1]) {
      if (shine && u - run[0] > 0.4) {
        // A lamp is straight: a curve takes two.
        const bend = Math.min(u, p.first ? p.x0 : p.u[0]!);
        const cuts = bend - run[0] > 0.3 ? [run[0], (run[0] + bend) / 2, bend, u] : [run[0], u];
        for (let j = 0; j + 1 < cuts.length; j++) if (cuts[j + 1]! - cuts[j]! > 0.25) spill(w, off(p, cuts[j]! + 0.02, y, t.z + 0.24), off(p, cuts[j + 1]! - 0.02, y, t.z + 0.24), t, run[1], shine);
      }
      run = null;
    }
    if (!run && s !== 'dead') run = [u, s];
  }
}

/** Tubes one above the other, from y0 to y1. */
export function upright(w: MeshWriter, x: number, y0: number, y1: number, t: Tube, salt: number, shine = 1): void {
  const n = Math.max(1, Math.round((y1 - y0) / (t.pitch + 0.4)));
  const step = (y1 - y0) / n;
  for (let i = 0; i < n; i++) {
    const s = stateOf(t, salt * 8 + i);
    const [a, b] = [y0 + i * step + 0.03, y0 + (i + 1) * step - 0.03];
    glass(w, t, s).tube([[x, a, t.z], [x, b, t.z]], RADIUS, 5);
    holder(w);
    for (const y of [a + 0.02, b - 0.05]) w.box(x - 0.022, y, t.z - 0.1, x + 0.022, y + 0.03, t.z + 0.012, 'k');
    if (shine && s !== 'dead') spill(w, [x, a, t.z + 0.22], [x, b, t.z + 0.22], t, s, shine);
  }
}

/** Ring round a window. */
export function ring(w: MeshWriter, x: number, y: number, r: number, t: Tube): void {
  const s = stateOf(t, 0);
  const n = 14;
  // Where its ends meet there is a gap.
  glass(w, t, s).tube(Array.from({ length: n + 1 }, (_, i) => [x + Math.cos((i / n) * 6.1 - 1.48) * r, y + Math.sin((i / n) * 6.1 - 1.48) * r, t.z] as const), RADIUS, 5);
  holder(w);
  for (const [dx, dy] of [[-1, 0], [1, 0], [0, 1]] as const) w.box(x + dx * r - 0.018, y + dy * r - 0.018, 0, x + dx * r + 0.018, y + dy * r + 0.018, t.z, 'k');
  if (s !== 'dead') w.light('point', x, y, t.z + 0.22, { color: t.color, power: 62, w: r, mode: s === 'faulty' ? 2 : 1 });
}

/** Transformer and its feed to a tube at (y, z). */
function transformer(w: MeshWriter, x: number, y0: number, y: number, z: number): void {
  w.stream('detail').surface(Mat.galvanised, 0x9c998f, { wear: 0.9 }).box(x - 0.15, y0, 0, x + 0.15, y0 + 0.24, 0.13, 'k');
  w.surface(Mat.rubber, 0x1c1d1e).tube([[x - 0.1, y > y0 ? y0 + 0.24 : y0, 0.06], [x - 0.12, (y0 + y) / 2, 0.03], [x - 0.12, y, z - 0.02]], 0.008, 4);
}

/** Whether the house has its tubes here: a run of storeys, the same for all its walls. */
export function has(c: RoomCtx, k: Look, what: Tubes): boolean {
  if (k.tubes !== what || lined(c.building, k)) return false;
  const top = c.building.to;
  const from = 2 + Math.floor((top - 1) * 0.6 * k.rnd(22));
  return c.level >= from && c.level <= from + (what === 'bands' ? 0 : Math.floor(1 + 4 * k.rnd(27)));
}

/** Tubes on the wall itself. Those on balconies, bays and round windows come with them. */
export function tubes(w: MeshWriter, c: WallCtx, k: Look, p: Path, s: Storey, a: number, b: number): void {
  const e = c.wall.edge;
  const own = (n: number) => hash(c.building.id, c.cell * 4 + e, n, 80);
  const [first, last] = [p.first ? p.u[0]! + 0.05 : 0.05, Math.min(p.x1, c.w - 0.05)];
  const open = s.balconies.every((o) => !o.along);
  if (has(c, k, 'cove') && s.brow) {
    const { y, reach, parts } = s.brow;
    for (const [x0, x1] of parts) line(w, p, Math.max(first, x0 + 0.08), Math.min(last, x1 - 0.08), y - 0.05, tubeOf(k, own(c.level), Math.min(0.14, reach * 0.4)));
  } else if (has(c, k, 'bands') && s.aspect !== 'rear') {
    // Two or three lines above the windows, round the corner and on.
    const tall = [...s.bows.map((o) => [o.x0, o.x1] as const), ...s.features.filter((f) => f.kind !== 'riser').map((f) => [f.x0, f.x1] as const), ...s.units.filter((o) => o.up).map((o) => [o.u0, o.u1] as const)].sort((u, v) => u[0] - v[0]);
    const n = 2 + Math.floor(2 * k.rnd(23));
    const low = Math.max(2.84, s.brow ? s.brow.y + 0.24 : 0, ...s.units.filter((o) => !o.up).map((o) => o.y1 + 0.12));
    const stop = first + (last - first) * (k.rnd(24) < 0.5 ? 1 : 0.5 + 0.4 * own(1));
    let from = first;
    for (const [x0, x1] of [...tall, [stop, stop] as const]) {
      for (let i = 0; i < n && low + i * 0.13 < 3.2; i++) line(w, p, from, Math.min(stop, x0 - 0.12), low + i * 0.13, tubeOf(k, own(10 + i)), i === 0 ? 1.6 : 0);
      from = Math.max(from, x1 + 0.12);
    }
    if (b - a > 1.5) transformer(w, Math.min(stop, b) - 0.25, low - 0.5, low, 0.1);
  } else if (has(c, k, 'fins') && s.ribs.length) {
    const every = 1 + Math.floor(2 * k.rnd(28));
    s.ribs.forEach((r, i) => {
      if (i % every) return;
      const front = k.rnd(29) < 0.5;
      upright(w, front ? r.x : r.x + r.half + 0.05, 0.02, c.h - 0.02, tubeOf(k, own(20 + i), front ? r.out + 0.04 : 0.1), c.level, i % (2 * every) ? 0 : 1.5);
    });
  } else if (has(c, k, 'stairs')) {
    for (const f of s.features) if (f.kind === 'stairs') {
      trim(w.stream('core'), k);
      for (const x of [f.x0 - 0.1, f.x1 + 0.1]) w.box(x - 0.06, 0, 0, x + 0.06, c.h, 0.16, 'ktb');
      for (const [i, x] of [f.x0 - 0.1, f.x1 + 0.1].entries()) upright(w, x, 0.02, c.h - 0.02, tubeOf(k, own(30 + i), 0.2), c.level, i === c.level % 2 ? 1.6 : 0);
    }
  } else if ((has(c, k, 'upright') || (has(c, k, 'fins') && s.aspect === 'front')) && s.aspect !== 'rear' && open && b - a > 1.3) {
    const x = k.rnd(29) < 0.5 ? a + 0.02 : b - 0.06;
    const n = 1 + Math.floor(2.4 * k.rnd(23));
    const at = (i: number) => x + (x < c.w / 2 ? 0.14 : -0.14) * i;
    if ([...s.balconies, ...s.units.map((o) => ({ u0: o.u0, u1: o.u1 })), ...s.features.map((f) => ({ u0: f.x0, u1: f.x1 }))].some((o) => o.u0 < Math.max(x, at(n - 1)) + 0.08 && o.u1 > Math.min(x, at(n - 1)) - 0.08)) return;
    for (let i = 0; i < n; i++) upright(w, at(i), 0.02, c.h - 0.02, tubeOf(k, own(40 + i)), c.level, i ? 0 : 1.2);
  }
}
