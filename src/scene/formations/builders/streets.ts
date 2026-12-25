import { Mat } from '../../../engine';
import { DECK_Y, levelBase, levelTop, LEVELS, roomSwatch } from '../../../model';
import { flower } from '../../architecture/parts/canopy/plants';
import { awning } from '../../architecture/parts/common/facade';
import { edgeIn } from '../../architecture/parts/common/frames';
import { block } from '../../architecture/parts/common/shapes';
import { lantern, neonTube, strip, wallSign } from '../../architecture/parts/common/signage';
import { crateStack, noren, stool } from '../../architecture/parts/common/street';
import { rod, stringLights, WARM } from '../lamps';
import { ball, bloomOf } from '../plants';
import { corners } from '../region';
import type { Builder, Stage } from '../stage';

const PARTY = [0xffb45a, 0xff5a7a, 0x5ae0ff, 0xffe08a, 0xb47aff] as const;
/** Walls stand this far behind a deck's edge. */
const WALL = -0.35;

const isWall = (s: Stage, c: number, k: number): boolean => s.town.has(s.town.neighbor(c, k), 1);

export const nightmarket: Builder = (s) => {
  const { w, formation: f } = s;
  const { grid } = s.town;
  const posts: { p: [number, number, number]; n: [number, number] }[] = [];
  const stalls: [number, number][] = [];
  let n = 0;
  for (const c of f.cells) {
    const foot = corners(grid, c);
    const walls = [0, 1, 2, 3].filter((k) => isWall(s, c, k));
    const backs = walls.length ? walls : [0, 1, 2, 3].filter((k) => !s.town.has(s.town.neighbor(c, k), 0)).slice(0, 1);
    for (const k of backs) {
      const l = edgeIn(w, foot, k, DECK_Y);
      const x = (s.rnd(c, k + 40) > 0.5 ? [0.31, 0.69] : [0.69, 0.31])
        .map((t) => l * t)
        .find((u) => {
          const [px, , pz] = w.point(u, 0, 1);
          return stalls.every(([a, b]) => Math.hypot(a - px, b - pz) > 3.5);
        });
      if (x === undefined) continue;
      const [px, , pz] = w.point(x, 0, 1);
      stalls.push([px, pz]);
      s.beat(0.08 * (n % 9), ...w.point(x, 0, 0.9));
      w.push().translate(x, 0, 0.28);
      stall(s, s.rnd(c, k + 44), n++);
      w.pop();
    }
    for (let k = 0; k < 4; k++) {
      const free = !s.town.has(s.town.neighbor(c, k), 0);
      if (!isWall(s, c, k) && !free) continue;
      const l = edgeIn(w, foot, k, DECK_Y);
      const [ax, , az] = w.point(0, 0, 0);
      const [bx, , bz] = w.point(0, 0, 1);
      const high = 4.15 + s.rnd(c, k + 50) * 0.7;
      posts.push({ p: w.point(l / 2, high, free ? 0.25 : WALL), n: [bx - ax, bz - az] });
      if (!free) continue;
      s.beat(0.15 + 0.03 * k, ...w.point(l / 2, 0, 0.25));
      w.stream('core').surface(Mat.wood, 0x5a4636, { wear: 0.7 }).cylinder(l / 2, 0, 0.25, high + 0.3, 0.09, 0.07, 7, 'top');
      lantern(w, l / 2, high - 0.5, 0.52, 0.2, 0.46, PARTY[k]!, 3);
      w.stream('detail').surface(Mat.wood, 0x5a4636).box(l / 2 - 0.03, high - 0.52, 0.25, l / 2 + 0.03, high - 0.46, 0.62, 'k');
      s.glow(l / 2, high - 0.85, 0.52, PARTY[k]!, 1.1, 0.5, 'lantern', s.rnd(c, k + 54));
    }
  }
  w.frame(0, 0, 0);

  // Bulbs criss-cross between points that face each other, nearest pairs first.
  const pairs: [number, number, number][] = [];
  posts.forEach((a, i) => posts.forEach((b, j) => {
    if (j <= i) return;
    const [dx, dz] = [b.p[0] - a.p[0], b.p[2] - a.p[2]];
    const d = Math.hypot(dx, dz);
    if (d < 4.5 || d > 14 || (dx * a.n[0] + dz * a.n[1]) / d < 0.35 || (dx * b.n[0] + dz * b.n[1]) / d > -0.35) return;
    const over = [0.25, 0.5, 0.75].every((t) => !s.town.has(grid.cellAt(a.p[0] + dx * t, a.p[2] + dz * t), 1));
    if (over) pairs.push([d, i, j]);
  }));
  pairs.sort((a, b) => a[0] - b[0]);
  const used = new Map<number, number>();
  let lines = 0;
  for (const [d, i, j] of pairs) {
    if ((used.get(i) ?? 0) > 1 || (used.get(j) ?? 0) > 1 || lines > f.cells.length * 1.3) continue;
    used.set(i, (used.get(i) ?? 0) + 1);
    used.set(j, (used.get(j) ?? 0) + 1);
    const [a, b] = [posts[i]!.p, posts[j]!.p];
    s.beat(0.45 + (lines % 7) * 0.07, (a[0] + b[0]) / 2, a[1], (a[2] + b[2]) / 2);
    stringLights(s, a, b, 0.35 + d * 0.04, lines % 3 ? [WARM, 0xffd9a0] : PARTY, 0.85);
    lines++;
  }
};

const FRUIT = [0xff8a2a, 0xe8402a, 0xf4d03a, 0x7ac43a, 0x9a3a8a, 0xff5f7a] as const;
const CLOTH = [0xc83a3a, 0x2f7f9a, 0xe0a030, 0x7a4aa0, 0x3f8f5a, 0xd8567a] as const;

/** Market stall 2.7 m wide, 1.5 m deep, open to +z, with its back at z = 0. */
function stall(s: Stage, seed: number, index: number): void {
  const { w } = s;
  const pick = (k: number): number => (seed * (7.3 + k * 3.7) + k * 0.31 + index * 0.173) % 1;
  const trade = Math.floor(((seed * 4.99) + index) % 6);
  const cloth = CLOTH[Math.floor(pick(1) * 6)]!;
  const neon = PARTY[Math.floor(pick(2) * 5)]!;
  const [hw, deep, high] = [1.35, 1.45, 2.35];

  // Frame and striped roof with a scalloped valance.
  w.stream('detail').surface(Mat.wood, 0x5f4a38, { wear: 0.7 });
  for (const x of [-hw, hw]) {
    w.box(x - 0.045, 0, 0.02, x + 0.045, high + 0.3, 0.11, '');
    w.box(x - 0.045, 0, deep - 0.1, x + 0.045, high, deep - 0.01, '');
  }
  w.box(-hw, high - 0.08, deep - 0.09, hw, high, deep - 0.02, '');
  w.stream('core');
  const strips = 9;
  for (let i = 0; i < strips; i++) {
    const [a, b] = [-hw - 0.2 + ((2 * hw + 0.4) * i) / strips, -hw - 0.2 + ((2 * hw + 0.4) * (i + 1)) / strips];
    const color = i % 2 ? 0xf0e6d2 : cloth;
    w.surface(Mat.fabric, color, { wear: 0.4 });
    const back = high + 0.5;
    const front = high + 0.02;
    w.quad([a, front, deep + 0.4], [b, front, deep + 0.4], [b, back, -0.05], [a, back, -0.05]);
    w.quad([b, front - 0.03, deep + 0.4], [a, front - 0.03, deep + 0.4], [a, back - 0.03, -0.05], [b, back - 0.03, -0.05]);
    const m = (a + b) / 2;
    w.quad([a, front - 0.2, deep + 0.41], [m, front - 0.3, deep + 0.41], [m, front, deep + 0.4], [a, front, deep + 0.4]);
    w.quad([m, front - 0.3, deep + 0.41], [b, front - 0.2, deep + 0.41], [b, front, deep + 0.4], [m, front, deep + 0.4]);
  }
  strip(w, -hw, high - 0.13, hw, high - 0.09, deep, WARM, 0);
  w.light('spot', 0, high - 0.16, deep * 0.75, { color: WARM, power: 620, angle: 1.2, w: 1, shadow: 1 });
  s.glow(0, high - 0.35, deep * 0.7, WARM, 1.9, 0.28);

  // Counter.
  const top = 0.86;
  w.stream('detail').surface(Mat.wood, 0x7a5a40, { wear: 0.6 }).box(-hw + 0.06, 0, deep - 0.62, hw - 0.06, top - 0.06, deep - 0.12, 'b');
  w.surface(Mat.fabric, cloth, { wear: 0.5 }).rect(-hw + 0.02, 0.18, hw - 0.02, top - 0.03, deep - 0.1);
  w.surface(Mat.wood, 0xa8845c, { wear: 0.5 }).box(-hw, top - 0.06, deep - 0.68, hw, top, deep - 0.04, '');

  if (trade === 0 || trade === 3) fruitCrates(s, top, deep, hw, pick);
  else if (trade === 1) skewers(s, top, deep, hw);
  else if (trade === 2) iceCounter(s, top, deep, hw, pick);
  else if (trade === 4) {
    for (let i = 0; i < 7; i++) {
      const x = -hw + 0.25 + i * 0.37;
      w.stream('detail').surface(Mat.plastic, [0xd8d0c0, 0x7a4a3a, 0x3a5a6a][i % 3]!).cylinder(x, top, deep - 0.36, top + 0.2, 0.09, 0.13, 7, 'top');
      flower(w, x, top + 0.18, deep - 0.36, pick(i + 10), 0.95, bloomOf(pick(i + 20)));
    }
    for (let i = 0; i < 5; i++) flower(w, -hw + 0.4 + i * 0.5, 0, deep + 0.18, pick(i + 30), 1.35, bloomOf(pick(i + 25)));
  } else gadgets(s, top, deep, hw, pick);

  // Sign over the front, lantern at one post.
  if (pick(5) > 0.35) wallSign(w, 'wide', pick(6), 0, high + 0.2, 0.55, 2.1, neon, 0.4, deep + 0.42);
  lantern(w, pick(7) > 0.5 ? hw + 0.12 : -hw - 0.12, high - 0.32, deep + 0.3, 0.15, 0.36, neon, 1.8);
  // Stock behind and beside.
  if (pick(8) > 0.5) crateStack(w, hw + 0.55, 0, 0.45, (i) => pick(i + 40));
  s.spot('stall', 0, 0, 0.42, 0.5);
  s.spot('browse', -0.65, 0, deep + 0.75, 0.45, Math.PI);
  s.spot('browse', 0.65, 0, deep + 0.9, 0.45, Math.PI);
}

type Pick = (k: number) => number;

function fruitCrates(s: Stage, top: number, deep: number, hw: number, pick: Pick): void {
  const { w } = s;
  for (let i = 0; i < 4; i++) {
    const x = -hw + 0.36 + i * 0.655;
    w.push().translate(x, top + 0.1, deep - 0.36).rotate('x', 0.32);
    w.stream('detail').surface(Mat.wood, 0xb08a5a, { wear: 0.5 }).box(-0.29, -0.09, -0.28, 0.29, 0.05, 0.28, 'b');
    w.surface(Mat.plastic, FRUIT[Math.floor(pick(i + 10) * 6)]!, { wear: 0.2 });
    for (let j = 0; j < 9; j++) ball(w, -0.18 + (j % 3) * 0.18, 0.07 + (j === 4 ? 0.07 : 0), -0.18 + Math.floor(j / 3) * 0.18, 0.092, 5);
    w.pop();
  }
  // Bunches hang from the beam.
  w.stream('detail').surface(Mat.plastic, 0xf4d03a);
  for (const x of [-0.8, 0.75]) for (let j = 0; j < 4; j++) w.tube([[x, 1.95, deep - 0.1], [x + (j - 1.5) * 0.05, 1.8, deep - 0.02], [x + (j - 1.5) * 0.09, 1.66, deep - 0.08]], 0.028, 4);
}

function skewers(s: Stage, top: number, deep: number, hw: number): void {
  const { w } = s;
  w.stream('detail').surface(Mat.darkMetal, 0x25282a).box(-hw + 0.15, top, deep - 0.6, 0.15, top + 0.16, deep - 0.22, 'b');
  w.stream('core').surface(Mat.neon, 0xff5a1e, { glow: 0.24 });
  w.quad([-hw + 0.2, top + 0.165, deep - 0.26], [0.1, top + 0.165, deep - 0.26], [0.1, top + 0.165, deep - 0.56], [-hw + 0.2, top + 0.165, deep - 0.56]);
  w.stream('detail');
  for (let i = 0; i < 8; i++) {
    const x = -hw + 0.28 + i * 0.15;
    w.surface(Mat.wood, 0xc8a878).box(x - 0.01, top + 0.2, deep - 0.6, x + 0.01, top + 0.215, deep - 0.12, '');
    w.surface(Mat.plastic, i % 3 ? 0x8a4a24 : 0xc87a3a).box(x - 0.04, top + 0.18, deep - 0.52, x + 0.04, top + 0.245, deep - 0.26, '');
  }
  for (const x of [0.48, 0.98]) {
    w.surface(Mat.metal, 0xb4babc).cylinder(x, top, deep - 0.38, top + 0.34, 0.19, 0.2, 10, 'top');
    w.surface(Mat.darkMetal, 0x33383a).cylinder(x, top + 0.34, deep - 0.38, top + 0.38, 0.21, 0.05, 10, 'top');
  }
  w.anchor('steam', 0.5, top + 0.45, deep - 0.38, 0.5, 0xffe0c0).anchor('smoke', -0.5, top + 0.4, deep - 0.4, 0.35, 0xd8c8b8);
  w.light('point', -0.5, top + 0.35, deep - 0.3, { color: 0xff6a2a, power: 90, w: 0.3, mode: 2 });
}

function iceCounter(s: Stage, top: number, deep: number, hw: number, pick: Pick): void {
  const { w } = s;
  w.stream('core').surface(Mat.plastic, 0xdcf2f8, { wear: 0.1 }).quad([-hw + 0.08, top + 0.06, deep - 0.08], [0.35, top + 0.06, deep - 0.08], [0.35, top + 0.28, deep - 0.62], [-hw + 0.08, top + 0.28, deep - 0.62]);
  w.surface(Mat.neon, 0x8adfff, { glow: 0.2 }).rect(-hw + 0.08, top, 0.35, top + 0.05, deep - 0.06);
  w.stream('detail');
  for (let i = 0; i < 6; i++) {
    const x = -hw + 0.26 + i * 0.24;
    w.push().translate(x, top + 0.2, deep - 0.35).rotate('x', 0.38).rotate('y', (pick(i + 10) - 0.5) * 0.4);
    w.surface(Mat.metal, [0xff8a5a, 0xc8d4dc, 0x8aa8c0][i % 3]!, { wear: 0.1 });
    w.tube([[0, 0, -0.2], [0, 0.02, -0.05], [0, 0.02, 0.08]], 0.055, 5).tube([[0, 0.02, 0.08], [0, 0.02, 0.2]], 0.035, 4);
    w.pop();
  }
  // Live tank.
  w.stream('core').surface(Mat.neon, 0x1ab8d8, { glow: 0.15 }).box(0.5, top, deep - 0.6, hw - 0.12, top + 0.42, deep - 0.18, 'b');
  w.stream('detail').surface(Mat.darkMetal, 0x23282b).box(0.47, top + 0.42, deep - 0.63, hw - 0.09, top + 0.47, deep - 0.15, '');
  w.light('point', 0.85, top + 0.3, deep - 0.1, { color: 0x3ad8f0, power: 70, w: 0.5 });
}

function gadgets(s: Stage, top: number, deep: number, hw: number, pick: Pick): void {
  const { w } = s;
  w.stream('detail').surface(Mat.darkMetal, 0x2a2f33);
  w.box(-hw + 0.1, top + 0.5, 0.1, hw - 0.1, top + 0.54, 0.42, '');
  w.box(-hw + 0.1, top + 0.98, 0.1, hw - 0.1, top + 1.02, 0.36, '');
  for (let i = 0; i < 9; i++) {
    const row = i % 3;
    const x = -hw + 0.32 + Math.floor(i / 3) * 0.85 + row * 0.08;
    const y = [top, top + 0.54, top + 1.02][row]!;
    const z = [deep - 0.55, 0.14, 0.12][row]!;
    const [a, b] = [0.2 + pick(i + 10) * 0.12, 0.18 + pick(i + 20) * 0.14];
    w.stream('detail').surface(Mat.plastic, [0x3a4046, 0xd8d4c4, 0x7a3a3a][i % 3]!).box(x - a, y, z, x + a, y + b * 2, z + 0.24, 'b');
    w.stream('core').surface(Mat.neon, PARTY[Math.floor(pick(i + 30) * 5)]!, { glow: 0.2 }).rect(x - a + 0.04, y + 0.05, x + a - 0.04, y + b * 2 - 0.05, z + 0.25);
  }
  w.light('point', 0, top + 0.6, 0.6, { color: 0x7ad8ff, power: 60, w: 0.8 });
}

export const arch: Builder = (s) => {
  const { w, formation: f } = s;
  const { grid } = s.town;
  const ceil = (c: number): number => {
    for (let l = 1; l < LEVELS; l++) if (s.town.has(c, l)) return levelBase(l);
    return DECK_Y + 3.4;
  };
  const walls = f.cells.flatMap((c) => [0, 1, 2, 3].filter((k) => isWall(s, c, k)).map((k) => [c, k] as const)).sort((a, b) => s.rnd(a[0], a[1] + 9) - s.rnd(b[0], b[1] + 9));
  const bar = walls[0];
  if (bar) {
    const [c, k] = bar;
    const l = edgeIn(w, corners(grid, c), k, DECK_Y);
    const swatch = roomSwatch(s.town.get(s.town.neighbor(c, k), 1));
    s.beat(0.1, ...w.point(l / 2, 0, 0.8));
    w.push().translate(l / 2, 0, WALL + 0.02);
    noodleBar(s, Math.min(2.35, l / 2 - 0.55), s.rnd(c, k), swatch.neon);
    w.pop();
  }
  // A lit board on the wall across the way.
  const board = walls.find(([c, k]) => !bar || c !== bar[0] || k !== bar[1]);
  if (board) {
    const [c, k] = board;
    const l = edgeIn(w, corners(grid, c), k, DECK_Y);
    s.beat(0.35, ...w.point(l / 2, 1.5, 0));
    const color = roomSwatch(s.town.get(s.town.neighbor(c, k), 1)).neon;
    wallSign(w, 'icon', s.rnd(c, k + 3), l * 0.3, 1.35, 1.1, 1.3, color, 0.4, WALL + 0.02);
    neonTube(w, [[l * 0.55, 1.4, WALL + 0.1], [l * 0.66, 2.0, WALL + 0.1], [l * 0.77, 1.4, WALL + 0.1], [l * 0.88, 2.0, WALL + 0.1]], color, 2);
    crateStack(w, l * 0.68, 0, 0.35, (i) => s.rnd(c, i + 70));
  }
  // Lanterns hang in a row along the passage.
  f.cells.forEach((c, i) => {
    const l0 = edgeIn(w, corners(grid, c), 0, 0);
    const [ax, , az] = w.point(l0 / 2, 0, 0);
    const l2 = edgeIn(w, corners(grid, c), 2, 0);
    const [bx, , bz] = w.point(l2 / 2, 0, 0);
    w.frame(0, 0, 0);
    const y = ceil(c);
    s.beat(0.25 + i * 0.08, grid.centers[c * 2]!, y, grid.centers[c * 2 + 1]!);
    for (const t of [0.22, 0.5, 0.78]) {
      const [x, z] = [ax + (bx - ax) * t, az + (bz - az) * t];
      const drop = Math.max(0.3, y - DECK_Y - 2.95) + (t === 0.5 ? 0.25 : 0);
      w.stream('detail').surface(Mat.darkMetal, 0x1c1f21);
      rod(w, [x, y, z], [x, y - drop, z], 0.015, 3);
      const color = t === 0.5 ? 0xff5a3a : WARM;
      lantern(w, x, y - drop, z, 0.21, 0.48, color, 4);
      s.glow(x, y - drop - 0.36, z, color, 1.2, 0.5, 'lantern', s.rnd(c, t * 100));
    }
  });
};

/** Noodle counter along a wall at z = 0, guests on +z. `h` is half its length. */
function noodleBar(s: Stage, h: number, seed: number, neon: number): void {
  const { w } = s;
  const front = 1.55;
  const top = 1.02;
  // Back wall: tiles, shelf with bottles, menu strips.
  w.stream('core').surface(Mat.tile, 0xd8cbb0, { wear: 0.5 }).box(-h, 0, 0, h, 1.25, 0.05, 'kb');
  w.surface(Mat.wood, 0x4a3426, { wear: 0.5 }).box(-h, 1.25, 0, h, 2.55, 0.05, 'kb');
  w.surface(Mat.wood, 0x8a6442, { wear: 0.4 }).box(-h, 0, 0.05, h, 0.88, 0.5, 'kb').box(-h + 0.1, 1.42, 0.05, h - 0.1, 1.47, 0.3, 'k');
  w.stream('detail');
  for (let i = 0; i < Math.floor(h * 7); i++) {
    const q = (seed * 9 + i * 0.618) % 1;
    const x = -h + 0.25 + i * 0.28;
    w.surface(Mat.glass, [0x5a8a4a, 0x8a4a2a, 0xc8b05a, 0x3a6a8a][Math.floor(q * 4)]!).cylinder(x, 1.47, 0.18, 1.66 + q * 0.1, 0.05, 0.05, 6, 'none').cylinder(x, 1.66 + q * 0.1, 0.18, 1.8 + q * 0.1, 0.05, 0.018, 6, 'top');
  }
  for (let i = 0; i < 7; i++) {
    const x = -h + 0.35 + (i * (2 * h - 0.7)) / 6;
    w.surface(Mat.fabric, i % 3 ? 0xf4ead0 : 0xe8c23a, { wear: 0.2 }).box(x - 0.09, 1.92, 0.05, x + 0.09, 2.42, 0.065, 'k');
    w.surface(Mat.plastic, 0x7a1f1a).box(x - 0.045, 2.0, 0.065, x + 0.045, 2.34, 0.07, 'k');
  }
  strip(w, -h + 0.1, 1.38, h - 0.1, 1.415, 0.31, WARM, 2.5, 0.4);

  // Pots on the back counter.
  for (const [i, x] of [-h * 0.45, -h * 0.45 + 0.62].entries()) {
    w.stream('detail').surface(Mat.metal, 0xb8bec0, { wear: 0.3 }).cylinder(x, 0.88, 0.28, 1.3, 0.22, 0.24, 11, 'none');
    w.stream('core').surface(Mat.neon, 0xe8a04a, { glow: 0.06 }).cylinder(x, 1.2, 0.28, 1.24, 0.22, 0.22, 11, 'top');
    w.anchor('steam', x, 1.35, 0.3, i ? 0.5 : 0.8, 0xffe8d0);
  }

  // Front counter with a raised ledge.
  w.stream('core').surface(Mat.wood, 0x6a3f28, { wear: 0.4 });
  block(w, -h, 0, front - 0.5, h, top - 0.06, front - 0.12, 0.02);
  w.surface(Mat.wood, 0xb07a48, { wear: 0.25 });
  block(w, -h - 0.08, top - 0.06, front - 0.55, h + 0.08, top, front + 0.1, 0.025);
  strip(w, -h + 0.05, 0.12, h - 0.05, 0.16, front - 0.1, neon, 2.5);
  w.stream('detail').surface(Mat.wood, 0x8a5a38, { wear: 0.4 });
  for (let i = 0; i < Math.floor(h * 8); i++) w.box(-h + 0.12 + i * 0.25, 0.22, front - 0.12, -h + 0.18 + i * 0.25, top - 0.1, front - 0.09, 'k');

  // Bowls and stools.
  const seats = Math.max(3, Math.round((h * 2) / 0.85));
  for (let i = 0; i < seats; i++) {
    const x = -h + ((i + 0.5) * 2 * h) / seats;
    if ((seed * 13 + i * 0.41) % 1 < 0.75) {
      w.stream('detail').surface(Mat.plastic, i % 2 ? 0x8a1f1f : 0x1f3a5a).cylinder(x, top, front - 0.18, top + 0.1, 0.07, 0.14, 9, 'none');
      w.stream('core').surface(Mat.neon, 0xe0a050, { glow: 0.07 }).cylinder(x, top + 0.06, front - 0.18, top + 0.075, 0.12, 0.12, 9, 'top');
    }
    stool(w, x, 0, front + 0.48, 0xb83a2a);
    s.spot('seat', x, 0.68, front + 0.48, 0.35, Math.PI);
  }
  s.spot('counter', -h * 0.2, 0, 0.78, 0.5);

  // Roof on posts, cloth and lanterns along the front.
  w.stream('detail').surface(Mat.wood, 0x3f2c20, { wear: 0.5 });
  for (const x of [-h, h]) w.box(x - 0.05, 0, front - 0.14, x + 0.05, 2.5, front - 0.04, 'b');
  w.box(-h - 0.05, 2.4, front - 0.14, h + 0.05, 2.52, front - 0.04, '');
  awning(w, -h - 0.15, h + 0.15, 2.75, front + 0.45, 0x8a2a20, 0.3, 0.02);
  noren(w, -h + 0.08, h - 0.08, 2.4, 0.52, front - 0.02, 0x1f2f4a, 0xf4ead0, seed);
  for (let i = 0; i < 4; i++) {
    const x = -h + 0.3 + (i * (2 * h - 0.6)) / 3;
    lantern(w, x, 2.42, front + 0.4, 0.16, 0.36, 0xff4a2a, 2.2);
    s.glow(x, 2.1, front + 0.4, 0xff5a3a, 0.8, 0.5, 'lantern', i * 0.23);
  }
  w.light('spot', 0, 2.3, 0.7, { color: WARM, power: 620, angle: 1.2, w: 0.8, shadow: 1 });
}

export const canyon: Builder = (s) => {
  const { w, formation: f } = s;
  const { grid } = s.town;
  const { neighbors, neighborEdges } = grid;
  const tall = (c: number): number => {
    let l = 0;
    while (s.town.has(c, l + 1)) l++;
    return l;
  };
  /** First wall seen from cell c through edge k. */
  const across = (c: number, k: number): { c: number; k: number; floors: number } | null => {
    for (let d = 0; d < 2; d++) {
      const n = neighbors[c * 4 + k]!;
      if (n < 0) return null;
      const floors = tall(n);
      if (floors >= 4) return { c, k, floors };
      if (floors || !s.town.has(n, 0)) return null;
      k = (neighborEdges[c * 4 + k]! + 2) & 3;
      c = n;
    }
    return null;
  };
  const hook = (c: number, k: number, t: number, y: number): [number, number, number] => {
    const l = edgeIn(w, corners(grid, c), k, y);
    return w.point(l * t, 0, WALL + 0.05);
  };
  let n = 0;
  for (const c of f.cells)
    for (const k of [0, 1]) {
      const a = across(c, k);
      const b = across(c, k + 2);
      // Of a two-cell street only the first cell strings the cables.
      if (!a || !b || a.c !== c) continue;
      const high = levelTop(Math.min(a.floors, b.floors)) - 1.2;
      const colors = [roomSwatch(s.town.get(s.town.neighbor(a.c, a.k), 2)), roomSwatch(s.town.get(s.town.neighbor(b.c, b.k), 2))];
      let row = 0;
      for (let y = DECK_Y + 5.1 + s.rnd(c, k + 1) * 1.6; y < high; y += 3.5 + s.rnd(c, row + 5) * 2.2, row++) {
        const p = hook(a.c, a.k, 0.25 + 0.5 * s.rnd(c, row * 3 + 11), y);
        const q = hook(b.c, b.k, 0.25 + 0.5 * s.rnd(c, row * 3 + 12), y + (s.rnd(c, row * 3 + 13) - 0.5) * 1.2);
        w.frame(0, 0, 0);
        const span = Math.hypot(q[0] - p[0], q[2] - p[2]);
        const sag = 0.3 + span * 0.06;
        s.beat(0.1 + 0.09 * row + (n % 5) * 0.04, (p[0] + q[0]) / 2, y, (p[2] + q[2]) / 2);
        const kind = (n + row) % 3;
        if (kind === 0) stringLights(s, p, q, sag, [colors[0]!.neon, WARM, colors[1]!.neon2, WARM], 1.05, 0.1);
        else hung(s, p, q, sag, kind === 1, colors[row & 1]!, c * 7 + row);
      }
      n++;
      const wall = edgeIn(w, corners(grid, a.c), a.k, DECK_Y);
      s.beat(0.3, ...w.point(wall * 0.5, 0, 0));
      if (s.rnd(c, k + 30) > 0.4) drain(s, wall * (s.rnd(c, 33) > 0.5 ? 0.12 : 0.88), colors[0]!.neon);
      const [gx, gz] = [grid.centers[c * 2]!, grid.centers[c * 2 + 1]!];
      if (n % 2) manhole(s, gx, gz, colors[1]!.neon);
    }
  w.frame(0, 0, 0);
};

/** Cable with a row of lanterns or double-sided boards at staggered heights. */
function hung(s: Stage, p: readonly number[], q: readonly number[], sag: number, lanterns: boolean, swatch: { neon: number; neon2: number }, seed: number): void {
  const { w } = s;
  const span = Math.hypot(q[0]! - p[0]!, q[2]! - p[2]!);
  const on = (t: number): [number, number, number] => [p[0]! + (q[0]! - p[0]!) * t, p[1]! + (q[1]! - p[1]!) * t - sag * 4 * t * (1 - t), p[2]! + (q[2]! - p[2]!) * t];
  w.stream('detail').surface(Mat.plastic, 0x14161a).tube(Array.from({ length: 7 }, (_, i) => on(i / 6)), 0.028, 3);
  const count = lanterns ? Math.max(2, Math.round(span / 1.9)) : Math.max(1, Math.round(span / 3.6));
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    const [x, y, z] = on(t);
    const r = s.rnd(seed, i + 3);
    if (lanterns) {
      const big = 0.24 + 0.12 * r;
      const color = i % 3 === 1 ? swatch.neon : i % 3 === 2 ? 0xffb45a : 0xff5a3a;
      lantern(w, x, y - 0.05, z, big, big * 2.2, color, 4);
      s.glow(x, y - 0.17 - big * 1.1, z, color, big * 5, 0.5, 'lantern', r);
      continue;
    }
    // Boards hang square to the street so they read from both ends.
    w.push().translate(x, y - 0.4 - r * 0.9, z).rotate('y', Math.atan2(-(q[2]! - p[2]!), q[0]! - p[0]!));
    w.stream('detail').surface(Mat.darkMetal, 0x1c1f22);
    for (const e of [-0.35, 0.35]) rod(w, [e, 0, 0], [e * 0.6, 0.4 + r * 0.9, 0], 0.014, 3);
    const color = i % 2 ? swatch.neon2 : swatch.neon;
    for (const turn of [0, Math.PI]) {
      w.push().rotate('y', turn);
      wallSign(w, r > 0.6 ? 'icon' : 'label', r, 0, -0.95, 0.9, 1.9, color, 0.42, 0);
      w.pop();
    }
    w.pop();
  }
}

/** Pipe that runs into a puddle beside the wall. */
function drain(s: Stage, x: number, color: number): void {
  const { w } = s;
  w.stream('detail').surface(Mat.rust, 0x6a5244).tube([[x, 4.2, WALL + 0.12], [x, 1.35, WALL + 0.12], [x, 1.2, WALL + 0.2], [x, 1.15, WALL + 0.42]], 0.075, 6);
  const at = (a: number, d: number, e: number) => w.point(x + Math.cos(a) * d, 0, WALL + 0.75 + Math.sin(a) * e);
  const puddle = Array.from({ length: 8 }, (_, i) => {
    const [px, , pz] = at(-(i / 8) * 6.2832, 0.75 + 0.2 * Math.sin(i * 2.3), 0.5 + 0.12 * Math.cos(i * 1.7));
    return [px, pz];
  }).flat();
  s.pools.push({ kind: 'basin', corners: puddle, y: DECK_Y + 0.03, open: Array.from({ length: 8 }, () => 0.1), color, glow: 0.35 });
  const fall = [[-0.05, 0.44], [0.05, 0.44], [0.06, 0.56], [-0.06, 0.56]].flatMap(([dx, dz]) => {
    const [px, , pz] = w.point(x + dx!, 0, WALL + dz!);
    return [px, pz];
  });
  s.pools.push({ kind: 'fall', corners: fall, y: 0, ys: [DECK_Y + 1.12, DECK_Y + 1.12, DECK_Y + 0.04, DECK_Y + 0.04], open: [1, 1, 1, 1], color: 0xb8e8ff, glow: 0.25 });
}

/** Steaming grate lit from below. */
function manhole(s: Stage, x: number, z: number, color: number): void {
  const { w } = s;
  w.frame(x, DECK_Y, z);
  w.stream('core').surface(Mat.neon, color, { glow: 0.16 }).cylinder(0, 0.01, 0, 0.03, 0.5, 0.5, 12, 'top');
  w.stream('detail').surface(Mat.darkMetal, 0x2a2e31);
  for (let i = -3; i <= 3; i++) {
    const h = Math.sqrt(Math.max(0, 0.27 - (i * 0.14) ** 2));
    w.box(i * 0.14 - 0.035, 0.03, -h, i * 0.14 + 0.035, 0.06, h, 'b');
  }
  w.anchor('steam', 0, 0.15, 0, 1.4, 0xdfe8f0);
  w.light('point', 0, 0.3, 0, { color, power: 70, w: 0.8 });
  s.glow(0, 0.35, 0, color, 1.6, 0.25);
}
