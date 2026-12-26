import { Mat, type MeshWriter } from '../../../../engine';
import { DECK_Y, FLOOR_H, hash, type StyleId } from '../../../../model';
import type { DeckCtx } from '../../context';
import { footingOf } from '../../floor';
import { overhung, type Post, postMayStand } from '../../streetPlan';
import { characterAt, lamplightAt, stretchAt } from './character';
import { DOCK_LAMPS, dress, LAMP_POSTS, LAMPS_IN, type LampLook, type LampState, TIMBER_LAMP } from './lampPosts';
import { FLUORESCENT, MERCURY, SODIUM, TUNGSTEN } from './lamps';
import type { Paving } from './paving';
import { slackAt } from './shapes';
import { perDistrict, spread } from './spread';
import { pick } from './variety';

type V3 = readonly [number, number, number];

const WIRED = new Set<StyleId>([0, 1]);
const TIDY = new Set<StyleId>([2]);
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
    const post = c.lamps[k] && !overhung(c.town, v) ? plan.post(k) : null;
    const wall = plan.wall(k);
    walls.push(wall && wall.floors > 1 ? [wall.x, DECK_Y + 3.75 + hash(v, 8, 820) * 0.6, wall.z] : null);
    if (post) {
      const [x, z] = [grid.verts[v * 2]!, grid.verts[v * 2 + 1]!];
      const quiet = c.lamps[k] === 1;
      // A handful of people have one that finds them home.
      const home = quiet && c.lived > 0 && hash(v, 5, 820) < c.homely;
      // Where nobody lives stand the harbour's own, all of a kind for a stretch.
      const { kind, state } = quiet ? { kind: pick(DOCK_LAMPS[c.style], stretchAt(x, z, 70, 16)), state: 'lit' as const } : lamps.get(v)!;
      const lamp = home ? TIMBER_LAMP : LAMP_POSTS[kind]!;
      const seed = hash(v, 2, 820);
      footFrame(w, post, v, lamp.lean);
      const hook = lamp.hook && w.point(0, lamp.hook, 0.14);
      if (post.own) {
        w.anchor('block', 0, 0, 0, 0.12);
        w.push();
        // Quays keep their sodium: it carries through fog.
        const quay = vertCells[v]!.some((n) => !c.town.has(n, 0));
        const look: LampLook = home ? { seed, state: 'lit', color: TUNGSTEN, candela: 1800, glass: true } : { seed, state, color: quiet && stretchAt(x, z, 60, 13) > 0.5 ? MERCURY : quay ? SODIUM : lamplightAt(c.style, x, z) };
        const draw = (o: MeshWriter) => lamp.draw(o, look);
        draw(w);
        w.pop();
        const at = { x: post.x, z: post.z, dx: post.oz, dz: -post.ox };
        if (!quiet) dress(w, lamp, seed, TIDY.has(c.style), (f) => p.floor.put(f, at));
        p.floor.add(footingOf(w, draw), at);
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
  if (c.reserved || character !== 'market') return;
  const [a, b] = c.crnd(230) < 0.5 ? [0, 2] : [1, 3];
  const [from, to] = [walls[a!], walls[b!]];
  if (!from || !to) return;
  festoon(w, from, to, c.crnd(231));
}

/** Bulbs on a cord across a market street, a few of them gone. */
function festoon(w: MeshWriter, a: V3, b: V3, seed: number): void {
  const span = Math.hypot(b[0] - a[0], b[2] - a[2]);
  const sag = 0.25 + span * 0.04;
  w.stream('detail').surface(Mat.rubber, 0x141516, { wear: 0.5 }).cable(a, b, sag, 0.009, 3);
  const n = Math.round(span / (0.55 + seed * 0.3));
  const color = seed < 0.35 ? TUNGSTEN : seed < 0.6 ? 0xffe2b8 : FLUORESCENT;
  for (let i = 0; i < n; i++) {
    const [x, y, z] = slackAt(a, b, sag, (i + 0.5) / n);
    w.stream('detail').surface(Mat.plastic, 0x16181a).cylinder(x, y - 0.05, z, y, 0.016, 0.012, 5, 'none');
    if ((seed * 37 + i * 0.618) % 1 < 0.12) continue;
    w.stream('core').surface(Mat.neon, color, { glow: 0.72 }).cylinder(x, y - 0.125, z, y - 0.05, 0.034, 0.018, 6, 'both');
  }
  w.light('point', (a[0] + b[0]) / 2, (a[1] + b[1]) / 2 - sag - 0.12, (a[2] + b[2]) / 2, { color, power: 26 * n, w: 0.8, shadow: 0.5, range: 11 });
}

/** Two to five cables of different thickness and slack, one of them often a lashed bundle. */
function bundle(w: MeshWriter, a: V3, b: V3, seed: number): void {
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
