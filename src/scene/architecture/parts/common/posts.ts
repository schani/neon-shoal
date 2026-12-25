import { Mat, type MeshWriter } from '../../../../engine';
import { DECK_Y, FLOOR_H, hash, type StyleId } from '../../../../model';
import type { DeckCtx } from '../../context';
import { type Post, postMayStand } from '../../streetPlan';
import { characterAt, lamplightAt } from './character';
import { dress, LAMP_POSTS, LAMPS_IN, type LampState } from './lampPosts';
import { AQUA, AQUA_TUBE, FLUORESCENT, nits, ROSE_TUBE, SODIUM, TUNGSTEN } from './lamps';
import type { Paving } from './paving';
import { perDistrict, spread } from './spread';

type V3 = readonly [number, number, number];

const WIRED = new Set<StyleId>([0, 1]);
const TIDY = new Set<StyleId>([2]);
/** Districts that hang tubes over their streets instead of bulbs. */
const NEON = new Set<StyleId>([5]);
/** One lamp in ten flickers, one is dead, never two close together. */
const STATES: readonly LampState[] = ['dead', 'flicker', 'lit', 'lit', 'lit', 'lit', 'lit', 'lit', 'lit', 'lit'];

/** Which lamp stands on which grid corner, and how it is doing. */
export const lampsOf = perDistrict((grid, style) => {
  const { verts } = grid;
  const at = Array.from({ length: grid.vertCount }, (_, v) => v).filter((v) => postMayStand(grid, v));
  const points = at.flatMap((v) => [verts[v * 2]!, verts[v * 2 + 1]!]);
  const kind = spread(points, (i) => LAMPS_IN[style][characterAt(style, points[i * 2]!, points[i * 2 + 1]!)], 820, 50);
  const state = spread(points, () => STATES.map((_, i) => i), 821, 50);
  return new Map(at.map((v, i) => [v, { kind: kind[i]!, state: STATES[state[i]!]! }]));
});

/** Posts have given way a little: the frame at the foot leans with them. x along the kerb, z out over the lane. */
function footFrame(w: MeshWriter, p: Post, v: number, lean: number): void {
  w.frame(p.x, DECK_Y, p.z, p.oz, -p.ox).rotate('x', (hash(v, 6, 820) - 0.5) * 2 * lean).rotate('z', (hash(v, 7, 820) - 0.5) * 2 * lean);
}

/** Lamp posts, and what hangs across the street between poles and houses. */
export function posts(w: MeshWriter, c: DeckCtx, p: Paving): void {
  const { plan } = p;
  const { grid } = c.town;
  const { quads, vertCells } = grid;
  const corner = (k: number) => quads[c.cell * 4 + k]!;
  const wired = WIRED.has(c.style);
  const lamps = lampsOf(grid, c.style);
  const walls: (V3 | null)[] = [];
  const hooks = [0, 1, 2, 3].map((k): V3 | null => {
    const v = corner(k);
    const post = vertCells[v]!.some((n) => c.town.has(n, 2) && !c.town.has(n, 1)) ? null : plan.post(k);
    const wall = plan.wall(k);
    walls.push(wall && wall.floors > 1 ? [wall.x, DECK_Y + 3.75 + hash(v, 8, 820) * 0.6, wall.z] : null);
    if (post) {
      const { kind, state } = lamps.get(v)!;
      const lamp = LAMP_POSTS[kind]!;
      const seed = hash(v, 2, 820);
      footFrame(w, post, v, lamp.lean);
      const hook = lamp.hook && w.point(0, lamp.hook, 0.14);
      if (post.own) {
        w.anchor('block', 0, 0, 0, 0.12);
        w.push();
        // Quays keep their sodium: it carries through fog.
        const quay = vertCells[v]!.some((n) => !c.town.has(n, 0));
        lamp.draw(w, { seed, state, color: quay ? SODIUM : lamplightAt(c.style, grid.verts[v * 2]!, grid.verts[v * 2 + 1]!) });
        w.pop();
        dress(w, lamp, seed, TIDY.has(c.style));
      }
      if (wired && hook) return hook;
    }
    return wall && wall.floors > 1 ? [wall.x, DECK_Y + FLOOR_H * Math.min(wall.floors, 2 + Math.floor(hash(v, 3, 820) * 3)) - 0.45 - hash(v, 4, 820) * 0.7, wall.z] : null;
  });
  w.frame(0, 0, 0);
  if (c.covered) return;
  for (const [a, b] of [[0, 2], [1, 3], [0, 1], [1, 2], [2, 3], [3, 0]] as const) {
    const [from, to] = [hooks[a], hooks[b]];
    if (!from || !to || (b - a === 2 ? 0 : plan.sides[a] === 'joined' ? 0 : 1)) continue;
    // Both cells beside a seam know its cables; one of them draws.
    if (b - a !== 2 && c.town.neighbor(c.cell, a) < c.cell) continue;
    const [u, v] = [Math.min(corner(a), corner(b)), Math.max(corner(a), corner(b))];
    if (hash(u, v, 821) > (wired ? 0.6 : 0.16)) continue;
    bundle(w, from, to, hash(u, v, 822));
  }
  const character = characterAt(c.style, c.cx, c.cz);
  if (c.reserved || (character !== 'market' && !(NEON.has(c.style) && character !== 'service'))) return;
  const [a, b] = c.crnd(230) < 0.5 ? [0, 2] : [1, 3];
  const [from, to] = [walls[a!], walls[b!]];
  if (!from || !to) return;
  if (NEON.has(c.style) && c.crnd(232) < 0.7) wave(w, from, to, lamplightAt(c.style, c.cx, c.cz) === AQUA ? [AQUA_TUBE, ROSE_TUBE] : [ROSE_TUBE, AQUA_TUBE], c.crnd(231));
  else festoon(w, from, to, c.crnd(231));
}

/** Bent tubes on two wires across the street, one colour above the other. */
function wave(w: MeshWriter, a: V3, b: V3, colors: readonly [number, number], seed: number): void {
  const span = Math.hypot(b[0] - a[0], b[2] - a[2]);
  const at = (t: number, up: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + 0.5 + up, a[2] + (b[2] - a[2]) * t];
  w.stream('detail').surface(Mat.steel, 0x8d9092, { wear: 0.7 });
  for (const up of [-0.3, 0.3]) w.tube([at(0, up), at(1, up)], 0.005, 3);
  const n = Math.max(1, Math.floor((span - 1) / 1.7));
  colors.forEach((color, i) => {
    w.stream('core');
    for (let j = 0; j < n; j++) {
      // One piece in seven has died.
      const dead = (seed * 23 + j * 0.618 + i * 0.29) % 1 < 0.14;
      w.surface(dead ? Mat.plastic : Mat.neon, dead ? 0x9a9c98 : color, { glow: dead ? 0 : 0.5 });
      const [t0, t1] = [0, 1].map((e) => 0.5 + ((j + e - n / 2) * 1.7 - (e - 0.5) * 0.12) / span) as [number, number];
      w.tube(Array.from({ length: 13 }, (_, q) => at(t0 + ((t1 - t0) * q) / 12, Math.sin((q / 12) * 6.2832) * (0.12 + seed * 0.1) + (i ? -0.11 : 0.11))), 0.016, 4);
    }
    const [x, y, z] = at(0.5, i ? -0.3 : 0.3);
    w.light('tube', x, y, z, { color, power: nits(0.5) * 1.3, along: [(b[0] - a[0]) / span, 0, (b[2] - a[2]) / span], w: Math.min(span, n * 1.7), h: 0.07, shadow: 0.4, range: 8 });
  });
}

/** Bulbs on a cord across a market street, a few of them gone. */
function festoon(w: MeshWriter, a: V3, b: V3, seed: number): void {
  const span = Math.hypot(b[0] - a[0], b[2] - a[2]);
  const sag = 0.25 + span * 0.04;
  w.stream('detail').surface(Mat.rubber, 0x141516, { wear: 0.5 }).cable(a, b, sag, 0.009, 3);
  const n = Math.round(span / (0.55 + seed * 0.3));
  const color = seed < 0.35 ? TUNGSTEN : seed < 0.6 ? 0xffe2b8 : FLUORESCENT;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const [x, y, z] = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
    w.stream('detail').surface(Mat.plastic, 0x16181a).cylinder(x, y - 0.05, z, y, 0.016, 0.012, 5, 'none');
    if ((seed * 37 + i * 0.618) % 1 < 0.12) continue;
    w.stream('core').surface(Mat.neon, color, { glow: 0.72 }).cylinder(x, y - 0.125, z, y - 0.05, 0.034, 0.018, 6, 'both');
  }
  w.light('point', (a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - sag - 0.12, (a[2] + b[2]) / 2, { color, power: 26 * n, w: 0.8, shadow: 0.5, range: 11 });
}

/** Two to five cables of different thickness and slack, one of them often a lashed bundle. */
export function bundle(w: MeshWriter, a: V3, b: V3, seed: number): void {
  const n = 2 + Math.floor(seed * 4);
  const span = Math.hypot(b[0] - a[0], b[2] - a[2]);
  const [nx, nz] = [-(b[2] - a[2]) / (span || 1), (b[0] - a[0]) / (span || 1)];
  w.stream('detail');
  for (let i = 0; i < n; i++) {
    const r = (seed * 7.13 + i * 0.381) % 1;
    const off = (i - (n - 1) / 2) * 0.11;
    const thick = i === 0 && seed > 0.4 ? 0.034 : 0.009 + r * 0.008;
    w.surface(Mat.rubber, r > 0.8 ? 0x4a4c4a : 0x141516, { wear: 0.5 });
    w.cable([a[0] + nx * off, a[1] - r * 0.25, a[2] + nz * off], [b[0] + nx * off, b[1] - ((r * 3.7) % 1) * 0.3, b[2] + nz * off], span * (0.025 + r * 0.05), thick, thick > 0.02 ? 5 : 3);
  }
}
