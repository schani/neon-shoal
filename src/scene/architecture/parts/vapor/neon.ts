import type { MeshWriter } from '../../../../engine';
import { hash } from '../../../../model';
import type { RoomCtx, WallCtx } from '../../context';
import { AQUA_TUBE, type Gas, glassTube, jumper, type Perch, ROSE_TUBE, transformer, tubeLight } from '../common';
import { type Look, trim, type Tubes } from './look';
import { cut, nose, type Path, stand } from './outline';
import { lined, type Storey } from './plan';

type V3 = readonly [number, number, number];

const GLOW = 0.62;
/** Metres from crest to crest of a wave. */
const SWELL = 1.5;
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
  /** Rises and falls by this much. */
  swing?: number;
}
export const tubeOf = (k: Look, seed: number, z = 0.1, color = k.lamp): Tube => ({ z, color, seed, burn: k.burn, pitch: 1.1 + 1.2 * k.rnd(26) });

type State = 'on' | 'faulty' | 'dead';
function stateOf(t: Tube, i: number): State {
  const h = hash(Math.round(t.seed * 0xffff), i, 79);
  return h > t.burn ? 'dead' : h < 0.07 ? 'faulty' : 'on';
}
const gasOf = (t: Tube, s: State): Gas | null => (s === 'dead' ? null : { color: t.color, glow: GLOW, seed: s === 'on' ? 0.4 : 0.96 + 0.03 * t.seed });

/** Its light on the wall, from a little further out than the glass, or it would only graze it. */
function spill(w: MeshWriter, a: V3, b: V3, t: Tube, s: State, by = 1): void {
  tubeLight(w, a, b, t.color, GLOW, 0.02 * by, { mode: s === 'faulty' ? 4 : 1 });
}
const off = (p: Path, u: number, y: number, z: number): V3 => {
  const q = cut(p, u, u + 1e-3);
  return [q.x[0]! + q.mx[0]! * z, y, q.z[0]! + q.mz[0]! * z];
};

/** How a tube sits at distance u: on the wall, or under a ledge. */
function perch(p: Path, u: number, y: number, z: number): Perch {
  const [x, , depth] = off(p, u, 0, Math.min(z, 0));
  const [ox, , oz] = off(p, u, 0, Math.min(z, 0) + 1);
  return z > 0 ? { foot: [x, y, depth], out: [ox - x, 0, oz - depth] } : { foot: [x, y + 0.07, depth], out: [0, -1, 0] };
}

/** Tubes end to end along a path at height y. `shine`: how much of their light is real, 0 for the lines beside another. */
export function line(w: MeshWriter, p: Path, from: number, to: number, y: number, t: Tube, shine = 1): void {
  if (to - from < 0.3) return;
  const n = Math.max(1, Math.round((to - from) / t.pitch));
  const step = (to - from) / n;
  const height = (u: number) => y + (t.swing ?? 0) * Math.sin(((u - from) / SWELL) * Math.PI * 2);
  const sit = (u: number) => perch(p, u, height(u), t.z);
  const stand = t.z > 0 ? t.z : 0.07;
  let run: [number, State] | null = null;
  for (let i = 0; i <= n; i++) {
    const u = from + i * step;
    const s = i < n ? stateOf(t, i) : 'dead';
    if (i < n) {
      const [u0, u1] = [u + 0.03, u + step - 0.03];
      const bends = t.swing ? Array.from({ length: Math.ceil((u1 - u0) / 0.035) - 1 }, (_, j, all = Math.ceil((u1 - u0) / 0.035)) => u0 + ((u1 - u0) * (j + 1)) / all) : p.u.filter((v) => v > u0 + 0.05 && v < u1 - 0.05);
      glassTube(w, [u0, ...bends, u1].map(sit), stand, gasOf(t, s));
      if (i + 1 < n && t.z > 0) jumper(w, sit(u1).foot, sit(u1 + 0.06).foot);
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

/** Two waves one above the other from `from` to `to` around height y, and what feeds them. */
export function waves(w: MeshWriter, p: Path, from: number, to: number, y: number, k: Look, seed: number): void {
  const swing = 0.075 + 0.045 * k.rnd(36);
  const end = to - 0.45;
  for (const [i, color] of [k.lamp, k.letters === k.lamp ? partner(k.lamp) : k.letters].entries()) line(w, p, from, end, y + (i ? -0.055 : 0.055), { ...tubeOf(k, (seed + i * 0.37) % 1, 0.09, color), swing }, i ? 0.8 : 1);
  stand(w, p, to - 0.17, () => transformer(w, 0, y - 0.12, [-0.31, y - 0.055 + swing * Math.sin(((end - 0.03 - from) / SWELL) * Math.PI * 2), 0]));
}

/** Tubes round a canopy from the wall to its letterboard, `board` wide, on both sides. */
export function wrap(w: MeshWriter, x0: number, x1: number, reach: number, r: number, board: number, y0: number, y1: number, k: Look, seed: number): void {
  const q = nose(x0, x1, reach, r, 16);
  const end = q.u[q.u.length - 1]!;
  const till = (end - board) / 2 - 0.1;
  const t: Tube = { ...tubeOf(k, seed, 0.06), burn: 0.94, pitch: 3 };
  const lines = y1 - y0 > 0.4 ? [0.27, 0.7] : [0.27];
  for (const [from, to] of board ? [[0.08, till], [end - till, end - 0.08]] as const : [[0.08, end - 0.08]] as const)
    for (const [i, v] of lines.entries()) line(w, q, from, to, y0 + (y1 - y0) * v, i ? { ...t, color: k.letters === k.lamp ? partner(k.lamp) : k.letters } : t, 0);
  for (const x of [x0 - 0.25, x1 + 0.25]) spill(w, [x, y0 + (y1 - y0) * lines[0]!, 0.15], [x, y0 + (y1 - y0) * lines[0]!, Math.max(0.6, reach - r)], t, 'on', 1.3);
}

/** Tubes one above the other, from y0 to y1. */
export function upright(w: MeshWriter, x: number, y0: number, y1: number, t: Tube, salt: number, shine = 1): void {
  const n = Math.max(1, Math.round((y1 - y0) / (t.pitch + 0.4)));
  const step = (y1 - y0) / n;
  const sit = (y: number): Perch => ({ foot: [x, y, t.z - 0.1], out: [0, 0, 1] });
  for (let i = 0; i < n; i++) {
    const s = stateOf(t, salt * 8 + i);
    const [a, b] = [y0 + i * step + 0.03, y0 + (i + 1) * step - 0.03];
    glassTube(w, [sit(a), sit(b)], 0.1, gasOf(t, s));
    if (shine && s !== 'dead') spill(w, [x, a, t.z + 0.22], [x, b, t.z + 0.22], t, s, shine);
  }
}

/** Ring round a window. */
export function ring(w: MeshWriter, x: number, y: number, r: number, t: Tube): void {
  const s = stateOf(t, 0);
  const n = 44;
  // Where its ends meet there is a gap.
  const at = (i: number): Perch => ({ foot: [x + Math.cos((i / n) * 6.1 - 1.48) * r, y + Math.sin((i / n) * 6.1 - 1.48) * r, 0], out: [0, 0, 1] });
  glassTube(w, Array.from({ length: n + 1 }, (_, i) => at(i)), t.z, gasOf(t, s));
  jumper(w, at(0).foot, at(n).foot);
  if (s !== 'dead') w.light('point', x, y, t.z + 0.22, { color: t.color, power: 22, w: r, mode: s === 'faulty' ? 4 : 1 });
}

/** Whether the owner took waves instead of straight lines. */
export const hasWaves = (k: Look): boolean => k.rnd(35) < 0.6;
/** What goes with a colour of gas: cold with warm. */
const partner = (color: number): number => ((color >> 16) > (color & 255) ? AQUA_TUBE : ROSE_TUBE);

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
  if (c.level === 1 && s.aspect === 'front' && hasWaves(k)) {
    // Between the shops and the first windows.
    let from = first;
    const taken = [...s.balconies, ...s.units.filter((o) => o.y0 < 0.72), ...[...s.bows, ...s.features].map((o) => ({ u0: o.x0, u1: o.x1 })), { u0: last + 0.12, u1: last }].sort((u, v) => u.u0 - v.u0);
    for (const o of taken) {
      if (o.u0 - 0.12 - from > 1.6) waves(w, p, from, o.u0 - 0.12, 0.42, k, own(5));
      from = Math.max(from, o.u1 + 0.12);
    }
  }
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
      const till = Math.min(stop, x0 - 0.12);
      if (hasWaves(k) && till - from > 1.2) waves(w, p, from, till, Math.max(3, low + 0.16), k, own(2));
      else for (let i = 0; i < n && low + i * 0.13 < 3.2; i++) line(w, p, from, till, low + i * 0.13, tubeOf(k, own(10 + i)), i === 0 ? 1.6 : 0);
      from = Math.max(from, x1 + 0.12);
    }
    if (!hasWaves(k) && b - a > 1.5) transformer(w, Math.min(stop, b) - 0.4, low - 0.5, [Math.min(stop, b) - 0.15, low, 0]);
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
