import { Mat, type MatId, type MeshWriter } from '../../../../engine';
import { hash } from '../../../../model';
import type { WallCtx } from '../../context';
import { mixColor, shade } from './colors';

/** Ragged outline, no two alike: n points as [across, up] in units of its half width and half height. */
function ragged(seed: number, n: number): [number, number][] {
  const lean = (hash(seed * 9973, 2) - 0.5) * 0.7;
  // Large bites and small ones, as render breaks.
  const coarse = (i: number) => hash(seed * 9973, 30 + (Math.floor(((i + n) % n) / 5) % 7));
  return Array.from({ length: n }, (_, i) => {
    const t = ((i + 0.6 * hash(seed * 9973, 40 + i)) / n) * Math.PI * 2;
    // Between an ellipse and a rectangle, bitten here and there.
    const square = 1 / Math.max(Math.abs(Math.cos(t)), Math.abs(Math.sin(t)));
    const r = (1 + (square - 1) * hash(seed * 9973, 3)) * (0.44 + 0.18 * (coarse(i - 1) + coarse(i)) + 0.2 * hash(seed * 9973, 70 + i));
    return [Math.cos(t) * r + lean * Math.sin(t) * r, Math.sin(t) * r];
  });
}

/** Ragged field on a wall. In the current surface. */
export function blotch(w: MeshWriter, x: number, y: number, wide: number, tall: number, seed: number, z = 0.005): void {
  const m = w.vertex(x, y, z, 0, 0, 1, x, y);
  const ring = ragged(seed, 34).map(([a, b]) => [x + (a * wide) / 2, y + (b * tall) / 2] as const).map(([px, py]) => w.vertex(px, py, z, 0, 0, 1, px, py));
  ring.forEach((v, i) => w.tri(m, v, ring[(i + 1) % ring.length]!));
}

const RENDERS: readonly MatId[] = [Mat.plaster, Mat.peelingPlaster, Mat.stucco];
/** How far loose render stands off its wall before it breaks. */
const LOOSE = 0.026;
/** Damage to a wall: its middle and size, and the lines it ends at, such as a ceiling, a sill or the ground. */
interface Wound {
  x: number;
  y: number;
  wide: number;
  tall: number;
  foot?: number;
  top?: number;
}
type Taken = { x0: number; x1: number; y0: number; y1: number };

/**
 * Where water got into a wall `width` by `top`: under the ceiling, from the end of a sill, or up from the ground. Keeps clear
 * of what is `taken`.
 */
export function woundOn(width: number, top: number, grounded: boolean, taken: readonly Taken[], r: (n: number) => number): Wound | null {
  const wide = Math.min(width * 0.7, 0.5 + 1.6 * r(1) ** 1.5);
  const tall = 0.5 + 1.5 * r(2) ** 1.4;
  const across = wide * 0.55 + (width - wide * 1.1) * r(3);
  const sills = taken.filter((o) => o.y0 > 0.5 && o.y1 < top);
  const o = sills[Math.floor(r(4) * sills.length)];
  const places: Wound[] = [
    ...(grounded ? [{ x: across, y: 0.12 * tall, wide: wide * 1.5, tall: tall * 0.9, foot: 0 }] : []),
    { x: across, y: top - 0.22 * tall, wide, tall, top },
    ...(o ? [{ x: r(5) < 0.5 ? o.x0 : o.x1, y: o.y0 - 0.2 * tall, wide: wide * 0.8, tall, top: o.y0 - 0.03 }] : []),
  ];
  const free = ({ x, y, wide: a, tall: b, foot = -1, top: up = 99 }: Wound) =>
    x - a * 0.6 > 0.05 && x + a * 0.6 < width - 0.05 && !taken.some((v) => v.x0 < x + a * 0.6 && v.x1 > x - a * 0.6 && v.y0 < Math.min(up - 0.01, y + b * 0.6) && v.y1 > Math.max(foot, y - b * 0.6));
  const first = Math.floor(r(6) * places.length);
  return [...places.slice(first), ...places.slice(0, first)].find(free) ?? null;
}

/**
 * Where a wall of `skin` was damaged. Render has come away from the bricks: what is left bulges round the hole, breaks off in a
 * crumbling edge and lets the water in, which carries the dirt out below. Harder walls crack and blacken.
 */
export function damaged(w: MeshWriter, { x, y, wide, tall, foot = 0, top = Infinity }: Wound, seed: number, skin: MatId, color: number): void {
  w.stream('detail');
  const [l, r] = [x - wide / 2, x + wide / 2];
  const [low, high] = [Math.max(foot, y - tall / 2), Math.min(top, y + tall / 2)];
  w.decal('leak', l - 0.1, Math.max(0, low - 0.9), r + 0.1, high, 0.003, { seed, opacity: 0.8 });
  if (!RENDERS.includes(skin)) {
    w.decal('grime', l, low, r, high, 0.004, { seed }).decal('crack', l, low, r, high, 0.005, { seed });
    return;
  }
  const n = 34;
  const ring = ragged(seed, n);
  const level = (v: number) => Math.min(top, Math.max(foot, v));
  /** Points on the outline moved outwards by `d`, at depth z; their normals lean by `tilt` away from the middle. */
  const loop = (d: number, z: number, tilt: number): [number, readonly number[]] => {
    const at = ring.map(([a, b]) => {
      const [dx, dy] = [(a * wide) / 2, (b * tall) / 2];
      const q = Math.hypot(dx, dy) || 1;
      const [px, py] = [x + dx + (dx / q) * d, level(y + dy + (dy / q) * d)];
      return [w.vertex(px, py, z, (dx / q) * tilt, (dy / q) * tilt, Math.sqrt(1 - tilt * tilt), px, py), py] as const;
    });
    return [at[0]![0], at.map((v) => v[1])];
  };
  const strip = ([outer, up]: [number, readonly number[]], [inner, down]: [number, readonly number[]]) => {
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      if (up[i] !== up[j] || up[i] !== down[j]) w.tri(outer + i, outer + j, inner + j);
      if (up[i] !== down[j] || up[i] !== down[i]) w.tri(outer + i, inner + j, inner + i);
    }
  };
  w.surface(skin, shade(color, -0.06), { wear: 1 });
  strip(loop(0.16, 0.001, 0.1), loop(0, LOOSE, 0.3));
  w.surface(Mat.concrete, shade(mixColor(color, 0x8a8172, 0.6), -0.25), { wear: 1 });
  strip(loop(0, LOOSE, -0.75), loop(-0.03, 0.005, -0.75));
  w.surface(seed < 0.7 ? Mat.brick : Mat.concrete, seed < 0.7 ? 0x7c6052 : 0x6f6a61, { wear: 1 });
  const middle = level(y);
  const m = w.vertex(x, middle, 0.005, 0, 0, 1, x, middle);
  const [inner, rim] = loop(-0.03, 0.005, 0);
  for (let i = 0; i < n; i++) if (rim[i] !== rim[(i + 1) % n] || rim[i] !== middle) w.tri(m, inner + i, inner + ((i + 1) % n));
  w.decal('grime', l, low, r, high, 0.007, { seed, opacity: 0.8 }).decal('leak', l + wide * 0.15, Math.max(0, low - 0.7), r - wide * 0.15, low + tall * 0.2, LOOSE + 0.003, { seed, opacity: 0.9 });
  if (seed < 0.6) w.decal('crack', l - wide * 0.2, low + tall * 0.4, r, Math.min(top, high + tall * 0.5), LOOSE + 0.004, { seed });
}

/**
 * Streaks that began somewhere on the building and run down through its storeys: from the roof, or from a pipe that
 * burst. `count` a wall, more or less.
 */
export function streaks(w: MeshWriter, c: WallCtx, count: number, top = c.h): void {
  const { building: b, level } = c;
  const e = c.wall.edge;
  for (let i = 0; i < count; i++) {
    const r = (n: number) => c.frnd(e, 620 + i * 7 + n);
    const wide = 0.3 + 1.1 * r(0) ** 2;
    const x = 0.1 + (c.w - wide - 0.2) * r(1);
    const from = r(2) < 0.45 ? b.to : b.from + Math.floor((b.to - b.from + 1) * r(3));
    const fade = 1 - (from - level + (from === b.to ? 0 : r(5) * 0.6)) / (1.2 + 5 * r(4));
    if (level > from || fade <= 0) continue;
    const end = level === from && from < b.to ? top * (0.4 + 0.6 * r(6)) : top;
    w.decal('leak', x, 0, x + wide, end, 0.002, { seed: (r(1) + level * 0.37) % 1, opacity: 0.25 + 0.7 * fade });
  }
}
