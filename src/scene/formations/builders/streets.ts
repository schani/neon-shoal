import { Mat, type PropName } from '../../../engine';
import { DECK_Y, levelBase, levelTop, LEVELS, roomSwatch, TURNS, turnsOf } from '../../../model';
import { cloth, laundry } from '../../architecture/parts/common/cloth';
import { LACQUERS } from '../../architecture/parts/common/colors';
import { edgeIn } from '../../architecture/parts/common/frames';
import { bulb, downlight, FLUORESCENT, TUNGSTEN } from '../../architecture/parts/common/lamps';
import { parasol } from '../../architecture/parts/common/parasol';
import { cableRun } from '../../architecture/parts/common/services';
import { bladeSign } from '../../architecture/parts/common/signage';
import { StreetPlan } from '../../architecture/streetPlan';
import { bareBulb } from '../kit/cabin';
import { bulbString } from '../kit/lamps';
import { bar, stain, type V3 } from '../kit/shapes';
import { stall } from '../kit/stall';
import { corners } from '../region';
import type { Builder, Stage } from '../stage';

/** Walls stand this far behind a deck's edge. */
const WALL = -0.35;
const LANTERN_RED = 0xc23a24;

const isWall = (s: Stage, c: number, k: number): boolean => s.town.has(s.town.neighbor(c, k), 1);

/** Paper lantern with its light, hung from (x, y, z). */
function paperLantern(s: Stage, x: number, y: number, z: number, tint: number, candela: number, long = false): void {
  s.w.prop(long ? 'lantern_paper_long' : 'lantern_paper', x, y, z, { tint, glow: 1, yaw: x * 7, wear: 0.6 });
  bulb(s.w, x, y - (long ? 0.45 : 0.24), z, tint, candela, { w: 0.3 });
}

export function* nightmarket(s: Stage): Generator<void> {
  const { w, formation: f } = s;
  const { grid } = s.town;
  const posts: { p: V3; n: [number, number] }[] = [];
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
          return stalls.every(([a, b]) => Math.hypot(a - px, b - pz) > 3.9);
        });
      if (x === undefined) continue;
      const [px, , pz] = w.point(x, 0, 1);
      stalls.push([px, pz]);
      s.beat(0.08 * (n % 9), ...w.point(x, 0, 0.9));
      w.push().translate(x, 0, 0.28);
      stall(s, s.rnd(c, k + 44), n++);
      w.pop();
      stain(w, 'grime', x, 0.9, 2.6, 1.6, 0.002, { seed: s.rnd(c, k + 46) });
      yield;
    }
    for (let k = 0; k < 4; k++) {
      const free = !s.town.has(s.town.neighbor(c, k), 0);
      if (!isWall(s, c, k) && !free) continue;
      const l = edgeIn(w, foot, k, DECK_Y);
      const [ax, , az] = w.point(0, 0, 0);
      const [bx, , bz] = w.point(0, 0, 1);
      const high = 4 + s.rnd(c, k + 50) * 0.8;
      posts.push({ p: w.point(l / 2, high, free ? 0.3 : WALL), n: [bx - ax, bz - az] });
      if (!free) continue;
      s.beat(0.15 + 0.03 * k, ...w.point(l / 2, 0, 0.25));
      w.stream('core').surface(Mat.wood, 0x6b5a48, { wear: 0.85 }).cylinder(l / 2, 0, 0.3, high + 0.35, 0.075, 0.055, 9, 'top');
      w.surface(Mat.rubber, 0x20201f).cylinder(l / 2, 0, 0.3, 0.16, 0.19, 0.16, 10, 'top');
      w.stream('detail').surface(Mat.wood, 0x6b5a48, { wear: 0.85 }).box(l / 2 - 0.02, high - 0.45, 0.3, l / 2 + 0.02, high - 0.4, 0.75, 'k');
      paperLantern(s, l / 2, high - 0.45, 0.68, LANTERN_RED, 55);
    }
  }
  w.frame(0, 0, 0);

  // Wires criss-cross between points that face each other, nearest pairs first.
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
    if ((used.get(i) ?? 0) > 1 || (used.get(j) ?? 0) > 1 || lines > f.cells.length) continue;
    used.set(i, (used.get(i) ?? 0) + 1);
    used.set(j, (used.get(j) ?? 0) + 1);
    const [a, b] = [posts[i]!.p, posts[j]!.p];
    s.beat(0.45 + (lines % 7) * 0.07, (a[0] + b[0]) / 2, a[1], (a[2] + b[2]) / 2);
    bulbString(s, a, b, 0.4 + d * 0.045, { gap: 0.95 });
    if (lines % 2) {
      w.stream('detail').surface(Mat.rubber, 0x1b1b1a);
      for (const [k, r] of [0.012, 0.018].entries()) w.cable([a[0], a[1] + 0.25 + k * 0.2, a[2]], [b[0], b[1] + 0.3 - k * 0.1, b[2]], 0.5 + d * 0.05 + k * 0.2, r, 4);
    }
    lines++;
    yield;
  }

  // Shared tables where four cells meet, out of everyone's way.
  const inside = new Set(f.cells);
  const middles = new Set(f.cells.flatMap((c) => [0, 1, 2, 3].map((k) => grid.quads[c * 4 + k]!)).filter((v) => grid.vertCells[v]!.length > 2 && grid.vertCells[v]!.every((c) => inside.has(c))));
  for (const v of middles) {
    const [x, z] = [grid.verts[v * 2]!, grid.verts[v * 2 + 1]!];
    if (stalls.some(([a, b]) => Math.hypot(a - x, b - z) < 3.4) || s.rnd(v, 70) < 0.12) continue;
    s.beat(0.35 + 0.05 * (v % 6), x, DECK_Y, z);
    w.frame(x, DECK_Y - 0.03, z, Math.cos(v), Math.sin(v));
    tables(s, s.rnd(v, 71));
    yield;
  }
  w.frame(0, 0, 0);

  // What a market leaves in its lanes.
  const litter: readonly PropName[] = ['bicycle', 'hand_truck', 'crate_plastic_yellow', 'trash_can', 'scooter', 'cardboard_flat', 'wet_floor_sign', 'umbrella'];
  f.cells.forEach((c, i) => {
    const q = s.rnd(c, 60);
    if (q > 0.55) return;
    const k = [0, 1, 2, 3].find((e) => isWall(s, c, e));
    if (k === undefined) return;
    const l = edgeIn(w, corners(grid, c), k, DECK_Y);
    const [x, , z] = w.point(l * (q < 0.27 ? 0.07 : 0.93), 0, 0.5);
    if (stalls.some(([a, b]) => Math.hypot(a - x, b - z) < 2.6)) return;
    s.beat(0.3, x, DECK_Y, z);
    const name = litter[i % litter.length]!;
    w.prop(name, l * (q < 0.27 ? 0.07 : 0.93), 0, 0.45, { yaw: q * 9, seed: q, tint: name === 'bicycle' || name === 'scooter' ? LACQUERS[Math.floor(q * 40) % 4]! : 0xffffff, wear: 0.8 });
  });
  w.frame(0, 0, 0);
}

/** Two tables pushed together under a bulb on a pole, stools and what was eaten. */
function tables(s: Stage, seed: number): void {
  const { w } = s;
  const pick = (k: number): number => (seed * (7.7 + k * 1.9) + k * 0.413) % 1;
  for (const [i, x] of [-0.52, 0.5].entries()) {
    w.prop('table_round', x, 0, (pick(i) - 0.5) * 0.3, { scale: 0.9, wear: 0.8, seed: pick(i + 2), yaw: pick(i + 4) * 6 });
    for (let j = 0; j < 4; j++) {
      const a = (i ? -0.9 : 2.2) + j * 0.9 - 0.4;
      const [px, pz] = [x + Math.cos(a) * 0.24, (pick(i) - 0.5) * 0.3 + Math.sin(a) * 0.24];
      if (pick(j + i * 4 + 10) < 0.75) w.prop(j === 1 ? 'bottle_green' : j === 2 ? 'teacup' : 'bowl_noodle', px, 0.675, pz, { yaw: j });
    }
  }
  const seats = [[-1.3, 0.1, Math.PI / 2], [-0.55, 0.92, Math.PI], [0.55, 0.95, Math.PI], [1.3, -0.1, -Math.PI / 2], [0.5, -0.95, 0], [-0.5, -0.92, 0]] as const;
  seats.forEach(([x, z, turn], i) => {
    if (pick(i + 30) < 0.2) return;
    w.prop(i % 3 ? 'stool_plastic' : 'crate_plastic_red', x, 0, z, { tint: i % 3 ? [0xa8685a, 0x6f8a98, 0x8a9a8c][Math.floor(pick(40) * 3)]! : 0xffffff, wear: 0.8, yaw: turn + (pick(i + 50) - 0.5) * 0.5 });
    s.spot('seat', x, i % 3 ? 0.45 : 0.3, z, 0.4, turn);
  });
  // The pole stands in a tin of cement.
  w.stream('detail').surface(Mat.rust, 0xffffff, { wear: 0.8 }).cylinder(0, -0.02, 0.62, 0.3, 0.17, 0.17, 12, 'top');
  w.surface(Mat.galvanised, 0x9a968c, { wear: 0.8 }).tube([[0, 0, 0.62], [0, 2.35, 0.62], [0, 2.42, 0.5], [0, 2.4, 0.15]], 0.019, 7);
  bareBulb(w, 0, 2.4, 0.16, 0.34, 170);
  if (seed > 0.5) parasol(w, 0.05, 0.3, seed, 0xa8a090, seed > 0.75 ? 0x8a5a4c : 0xa8a090);
}

export const arch: Builder = (s) => {
  const { w, formation: f } = s;
  const { grid } = s.town;
  const ceil = (c: number): number => {
    for (let l = 1; l < LEVELS; l++) if (s.town.has(c, l)) return levelBase(l);
    return DECK_Y + 3.4;
  };
  const walls = f.cells.flatMap((c) => [0, 1, 2, 3].filter((k) => isWall(s, c, k)).map((k) => [c, k] as const)).sort((a, b) => s.rnd(a[0], a[1] + 9) - s.rnd(b[0], b[1] + 9));
  const kitchen = walls[0];
  if (kitchen) {
    const [c, k] = kitchen;
    const l = edgeIn(w, corners(grid, c), k, DECK_Y);
    s.beat(0.1, ...w.point(l / 2, 0, 0.8));
    w.push().translate(l / 2, 0, WALL + 0.02);
    noodleBar(s, Math.min(2.35, l / 2 - 0.55), s.rnd(c, k));
    w.pop();
  }
  // Across the way: beer crates to sit on, meters, a bicycle, posters.
  const other = walls.find(([c, k]) => kitchen && (c !== kitchen[0] || k !== kitchen[1]));
  if (other) {
    const [c, k] = other;
    const l = edgeIn(w, corners(grid, c), k, DECK_Y);
    const seed = s.rnd(c, k + 3);
    s.beat(0.35, ...w.point(l / 2, 1, 0));
    w.prop('meter_row', l * 0.24, 1.55, WALL, { wear: 0.8 }).prop('bicycle', l * 0.3, 0, WALL + 0.42, { yaw: Math.PI / 2 + 0.12, tint: LACQUERS[3], wear: 0.7 });
    w.prop('table_round', l * 0.68, 0, 0.5, { scale: 0.85, wear: 0.8 }).prop('bottle_dark', l * 0.68 + 0.1, 0.64, 0.45).prop('bowl_noodle', l * 0.68 - 0.15, 0.64, 0.55);
    for (const [dx, turn] of [[-0.68, Math.PI / 2], [0.68, -Math.PI / 2]] as const) {
      w.prop('crate_plastic_red', l * 0.68 + dx, 0, 0.5, { yaw: turn, wear: 0.8 }).prop('crate_plastic_yellow', l * 0.68 + dx, 0.26, 0.5, { yaw: turn + 0.1, wear: 0.7, scale: 0.8 });
      s.spot('seat', l * 0.68 + dx, 0.46, 0.5, 0.4, turn);
    }
    for (let i = 0; i < 3; i++) w.decal('poster', l * 0.55 + i * 0.64, 1.25, l * 0.55 + i * 0.64 + 0.6, 2.1, WALL + 0.012, { seed: (seed + i * 0.29) % 1 });
    w.decal('leak', l * 0.44, 0.3, l * 0.52, 3, WALL + 0.012, { seed }).decal('flyers', l * 0.86, 0.9, l * 0.98, 1.7, WALL + 0.012, { seed });
    w.prop('wall_lamp_bulkhead', l * 0.5, 2.55, WALL, { glow: 1, wear: 0.8 });
    downlight(w, l * 0.5, 2.5, WALL + 0.22, FLUORESCENT, 260, 1.3, { w: 0.25, shadow: 0.8, dir: [0, -0.9, 0.45] });
  }
  // Pipes run along the soffit; one lantern hangs in the mouth of the passage.
  f.cells.forEach((c, i) => {
    const y = ceil(c);
    if (y - DECK_Y > 7) return;
    const k = [0, 1, 2, 3].find((e) => isWall(s, c, e)) ?? 0;
    const l = edgeIn(w, corners(grid, c), k, y);
    const seed = s.rnd(c, 13);
    s.beat(0.2 + i * 0.08, grid.centers[c * 2]!, y, grid.centers[c * 2 + 1]!);
    for (const [z, r, dy, tint, mat] of [[0.35, 0.09, 0.2, 0x8f8a7c, Mat.chippedPaint], [0.62, 0.055, 0.16, 0x9a988f, Mat.galvanised], [0.8, 0.03, 0.14, 0x9a988f, Mat.galvanised], [2.6, 0.14, 0.26, 0x9a988f, Mat.galvanised]] as const) {
      w.stream('detail').surface(mat, tint, { wear: 0.8 }).tube([[0, -dy, z], [l, -dy, z]], r, 9);
      for (let x = 0.6; x < l; x += 1.9) bar(w, [x, 0, z], [x, -dy - r, z], 0.02, 0.05);
    }
    cableRun(w, [0, 1, 2, 3, 4].map((j): V3 => [(l * j) / 4, -0.1 - 0.05 * (j % 2), 1.15]), 5, seed);
    const drop = Math.max(0.3, y - DECK_Y - 2.95);
    w.stream('detail').surface(Mat.rubber, 0x1b1b1a).tube([[l / 2, 0, 3], [l / 2, -drop, 3]], 0.008, 4);
    paperLantern(s, l / 2, -drop, 3, i % 2 ? 0xd8b88a : LANTERN_RED, 90, i % 2 === 0);
  });
  w.frame(0, 0, 0);
};

/** Noodle counter along a wall at z = 0, guests on +z. `h` is half its length. */
function noodleBar(s: Stage, h: number, seed: number): void {
  const { w } = s;
  const front = 1.5;
  const top = 1.0;
  // Tiled kitchen wall with shelves, worktop, hood and duct.
  w.stream('core').surface(Mat.whiteTile, 0xc9c4b2, { wear: 0.8 }).box(-h, 0, 0, h, 1.55, 0.03, 'kb');
  w.surface(Mat.timberWall, 0xffffff, { wear: 0.6 }).box(-h, 1.55, 0, h, 2.75, 0.03, 'kb');
  w.surface(Mat.steel, 0xb9b6ad, { wear: 0.7 }).box(-h, 0.12, 0.03, h, 0.84, 0.5, 'k').box(-h - 0.01, 0.84, 0.03, h + 0.01, 0.88, 0.54, 'k');
  w.stream('detail').surface(Mat.wood, 0x6e5a46, { wear: 0.7 });
  for (const y of [1.6, 1.98]) w.bevelBox(-h + 0.08, y, 0.03, h - 0.08, y + 0.03, 0.27, 0.006);
  const pick = (k: number): number => (seed * (9.1 + k) + k * 0.618) % 1;
  for (let i = 0; i < Math.floor(h * 13); i++) {
    const x = -h + 0.18 + ((2 * h - 0.36) * i) / Math.floor(h * 13);
    const q = pick(i);
    if (q < 0.18) continue;
    w.prop(q < 0.5 ? 'bottle_dark' : q < 0.72 ? 'bottle_green' : q < 0.86 ? 'pot_enamel' : 'cans', x, i % 2 ? 1.63 : 2.01, 0.15, { yaw: q * 9, scale: q < 0.72 ? 0.85 + 0.2 * q : 0.7 });
  }
  w.stream('core').surface(Mat.steel, 0x9d9a90, { wear: 0.85 });
  const hx = -h * 0.42;
  w.quad([hx - 0.75, 2.05, 0.78], [hx + 0.75, 2.05, 0.78], [hx + 0.3, 2.42, 0.4], [hx - 0.3, 2.42, 0.4]);
  w.quad([hx + 0.75, 2.05, 0.78], [hx + 0.75, 2.05, 0.05], [hx + 0.3, 2.42, 0.05], [hx + 0.3, 2.42, 0.4]).quad([hx - 0.75, 2.05, 0.05], [hx - 0.75, 2.05, 0.78], [hx - 0.3, 2.42, 0.4], [hx - 0.3, 2.42, 0.05]);
  w.box(hx - 0.75, 1.98, 0.05, hx + 0.75, 2.05, 0.78, 'ktb');
  w.surface(Mat.galvanised, 0x9a988f, { wear: 0.8 }).box(hx - 0.2, 2.42, 0.04, hx + 0.2, 3.0, 0.38, 'kb');

  // Two boiling pots, a wok, steamers; a lamp behind the steam.
  w.prop('pot_brass', hx - 0.35, 0.88, 0.3, { scale: 1.3, wear: 0.7 }).prop('pot_brass', hx + 0.2, 0.88, 0.3, { scale: 1.15, wear: 0.8, yaw: 2 });
  for (let i = 0; i < 2; i++) w.prop('steamer', h * 0.35, 0.88 + i * 0.4, 0.29, { yaw: i });
  w.prop('teapot', h * 0.62, 0.88, 0.3).prop('microwave', h - 0.45, 0.88, 0.28, { wear: 0.6, glow: 1 }).prop('gas_bottle', h - 0.3, 0, 0.75, { wear: 0.8 });
  w.anchor('steam', hx - 0.35, 1.25, 0.3, 0.36, 0xf6eee2).anchor('steam', h * 0.35, 1.67, 0.29, 0.3, 0xf6eee2);
  w.prop('tube_light', h * 0.4, 1.58, 0.24, { glow: 1 });
  w.light('tube', h * 0.4, 1.55, 0.26, { color: 0xffe9c4, power: 2600, w: 0.86, h: 0.04 });
  downlight(w, hx, 2.0, 0.42, TUNGSTEN, 420, 1.2, { w: 0.3, shadow: 0.8 });

  // Counter: worn plank on a boarded front.
  w.stream('core').surface(Mat.paintedWood, 0x9a8a78, { wear: 0.8 }).box(-h, 0.1, front - 0.42, h, top - 0.05, front - 0.14, 'b');
  w.surface(Mat.darkMetal, 0x3a3835, { wear: 0.8 }).box(-h, 0, front - 0.4, h, 0.1, front - 0.2, 'b');
  w.surface(Mat.wood, 0x9b7c5c, { wear: 0.6 }).bevelBox(-h - 0.08, top - 0.05, front - 0.5, h + 0.08, top, front + 0.08, 0.012);
  w.stream('detail').surface(Mat.steel, 0xa8a59c, { wear: 0.8 }).tube([[-h + 0.05, 0.22, front], [h - 0.05, 0.22, front]], 0.02, 7);
  for (const x of [-h + 0.2, 0, h - 0.2]) bar(w, [x, 0.22, front - 0.14], [x, 0.22, front], 0.02);
  const seats = Math.max(3, Math.round((h * 2) / 0.85));
  for (let i = 0; i < seats; i++) {
    const x = -h + ((i + 0.5) * 2 * h) / seats;
    if (pick(i + 60) < 0.7) w.prop('bowl_noodle', x, top, front - 0.16, { yaw: i });
    if (pick(i + 70) < 0.5) w.prop('bottle_dark', x + 0.22, top, front - 0.3, { scale: 0.7 });
    if (pick(i + 80) < 0.35) w.prop('teacup', x - 0.18, top, front - 0.12, { yaw: i * 2 });
    w.prop('stool_bar', x, 0, front + 0.42, { yaw: i * 1.3, wear: 0.7, scale: 0.8 });
    s.spot('seat', x, 0.7, front + 0.42, 0.35, Math.PI);
  }
  s.spot('counter', -h * 0.2, 0, 0.78, 0.5);

  // Bulkhead over the counter with the curtain and its lanterns.
  w.stream('core').surface(Mat.wood, 0x4e4034, { wear: 0.7 });
  for (const x of [-h - 0.04, h + 0.04]) w.box(x - 0.05, 0, front - 0.14, x + 0.05, 2.72, front - 0.04, 'b');
  w.box(-h - 0.12, 2.42, front - 0.15, h + 0.12, 2.72, front - 0.03, '');
  w.surface(Mat.boxProfile, 0x7d7a70, { wear: 0.85 }).quad([-h - 0.2, 2.62, front + 0.5], [h + 0.2, 2.62, front + 0.5], [h + 0.2, 2.86, 0], [-h - 0.2, 2.86, 0]);
  w.surface(Mat.galvanised, 0x8b8880, { wear: 0.8 }).quad([h + 0.2, 2.6, front + 0.5], [-h - 0.2, 2.6, front + 0.5], [-h - 0.2, 2.84, 0], [h + 0.2, 2.84, 0]);
  w.stream('detail').surface(Mat.fabric, 0x31424f, { wear: 0.6 });
  const strips = Math.max(3, Math.round(h * 2.2));
  for (let i = 0; i < strips; i++) {
    const [a, b] = [-h + ((2 * h) * i) / strips + 0.012, -h + ((2 * h) * (i + 1)) / strips - 0.012];
    cloth(w, a, b, 2.44, 0.46 + 0.02 * pick(i + 90), front - 0.02, { folds: 1.1, depth: 0.03, lean: 0.05 * pick(i + 95), seed: pick(i + 91), rows: 3 });
  }
  for (const x of [-h * 0.5, h * 0.5]) bareBulb(w, x, 2.66, 0.92, 0.42, 210);
  for (const x of [-h - 0.05, h + 0.05]) paperLantern(s, x, 2.55, front + 0.34, LANTERN_RED, 60, true);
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
  const hook = (c: number, k: number, t: number, y: number): V3 => {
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
      const swatch = roomSwatch(s.town.get(s.town.neighbor(a.c, a.k), 2));
      let row = 0;
      for (let y = DECK_Y + 4.6 + s.rnd(c, k + 1) * 1.6; y < high; y += 3.1 + s.rnd(c, row + 5) * 2, row++) {
        const t = 0.25 + 0.5 * s.rnd(c, row * 3 + 11);
        const p = hook(a.c, a.k, t, y);
        const q = hook(b.c, b.k, 1 - t + (s.rnd(c, row * 3 + 12) - 0.5) * 0.3, y + (s.rnd(c, row * 3 + 13) - 0.5) * 0.7);
        const span = Math.hypot(q[0] - p[0], q[2] - p[2]);
        s.beat(0.1 + 0.09 * row + (n % 5) * 0.04, (p[0] + q[0]) / 2, y, (p[2] + q[2]) / 2);
        if ((n + row) % 2 === 0) bundle(s, p, q, span, c * 7 + row);
        else washing(s, p, q, span, c * 7 + row);
      }
      // One tall sign owns the street; its colour lies on everything below.
      if (n % 3 === 0) {
        const l = edgeIn(w, corners(grid, a.c), a.k, DECK_Y);
        const y = 3.1 + 0.4 * s.rnd(c, 40);
        const h = Math.min(6.4, high - DECK_Y - y);
        if (h > 2.4) {
          s.beat(0.25, ...w.point(l * 0.7, y, 0));
          w.signs.next = turnsOf(grid)[a.c]! + TURNS * (2 + n);
          w.signs.names.clear();
          bladeSign(w, s.rnd(c, 41), l * 0.74, y, h, 1.7, n % 2 ? swatch.neon : 0xff2f1e, 0.4, WALL);
          w.stream('detail').surface(Mat.galvanised, 0x8b8880, { wear: 0.8 });
          for (const t of [0.15, 0.85]) w.tube([[l * 0.74, y + h * t, WALL], [l * 0.74, y + h * t + 0.7, WALL], [l * 0.74, y + h * t, 0.9]], 0.012, 4);
        }
      }
      const wall = edgeIn(w, corners(grid, b.c), b.k, DECK_Y);
      s.beat(0.3, ...w.point(wall * 0.5, 0, 0));
      if (s.rnd(c, k + 30) > 0.4) drain(s, wall * (s.rnd(c, 33) > 0.5 ? 0.12 : 0.88), s.rnd(c, 34));
      if (n % 2 === 0) grating(s, wall * 0.5, 1.7, s.rnd(c, 36));
      n++;
    }
  w.frame(0, 0, 0);
};

/** Power and telephone cables lashed together, some slack, one coil hanging. */
function bundle(s: Stage, p: V3, q: V3, span: number, seed: number): void {
  const { w } = s;
  w.frame(0, 0, 0).stream('detail').surface(Mat.rubber, 0x1b1b1a, { wear: 0.6 });
  const n = 5 + Math.floor(s.rnd(seed, 1) * 4);
  for (let i = 0; i < n; i++) {
    const r = s.rnd(seed, i + 2);
    const o = (i - n / 2) * 0.03;
    w.cable([p[0], p[1] + o, p[2]], [q[0], q[1] + o * 0.6, q[2]], 0.25 + span * (0.03 + 0.05 * r * r), 0.007 + 0.014 * s.rnd(seed, i + 20), 4);
  }
}

/** Washing on a line between two windows. */
function washing(s: Stage, p: V3, q: V3, span: number, seed: number): void {
  const { w } = s;
  w.frame(p[0], p[1], p[2], (q[0] - p[0]) / span, (q[2] - p[2]) / span);
  const dy = q[1] - p[1];
  w.stream('detail').surface(Mat.fabric, 0x9a9484).cable([0, 0, 0], [span, dy, 0], 0.09 * span ** 0.5, 0.006, 3);
  // The middle third hangs level enough to carry clothes.
  const y = dy / 2 - 0.09 * span ** 0.5 * 0.9;
  laundry(w, span * 0.24, span * 0.76, y, 0, (i) => s.rnd(seed, i + 40), 0.85);
}

/** Pipe that empties beside the wall, and the pool it has made. */
function drain(s: Stage, x: number, seed: number): void {
  const { w } = s;
  w.stream('detail').surface(Mat.rust, 0xffffff, { wear: 0.9 }).tube([[x, 4.6, WALL + 0.12], [x, 0.62, WALL + 0.12], [x, 0.46, WALL + 0.17], [x, 0.4, WALL + 0.36]], 0.07, 9);
  for (const y of [1.2, 2.7, 4.2]) w.box(x - 0.09, y, WALL, x + 0.09, y + 0.05, WALL + 0.2, 'k');
  w.decal('rust', x - 0.2, 0, x + 0.25, 1.6, WALL + 0.012, { seed }).decal('moss', x - 0.6, 0, x + 0.5, 0.8, WALL + 0.012, { seed });
  const [gx, , gz] = w.point(x, 0, 0.6);
  const low = new StreetPlan(s.town, () => false, s.town.grid.cellAt(gx, gz)).height(gx, gz);
  stain(w, 'puddle', x, 0.5, 2.2, 1.4, low + 0.012, { seed });
  const at = (dx: number, dz: number): [number, number] => {
    const [px, , pz] = w.point(x + dx, 0, WALL + dz);
    return [px, pz];
  };
  // One across and one along, for a cord of water has no edge to be seen by.
  for (const [ax, az] of [[1, 0], [0, 1]] as const) {
    const side = (d: number, dz: number): [number, number] => at(ax * d, dz + az * d);
    s.pools.push({ kind: 'fall', corners: [...side(-0.05, 0.36), ...side(0.05, 0.36), ...side(0.07, 0.4), ...side(-0.07, 0.4)], ys: [DECK_Y + 0.37, DECK_Y + 0.37, DECK_Y + 0.01, DECK_Y + 0.01], rain: true });
  }
}

/** Subway grating that breathes steam into the sign light, a work lamp under it. */
function grating(s: Stage, x: number, z: number, seed: number): void {
  const { w } = s;
  const [gx, , gz] = w.point(x, 0, z);
  w.push().translate(x, new StreetPlan(s.town, () => false, s.town.grid.cellAt(gx, gz)).height(gx, gz) + 0.012, z).rotate('y', (seed - 0.5) * 0.3);
  w.stream('core').surface(Mat.grate, 0x4a4b49, { wear: 0.9 }).box(-0.95, 0, -0.42, 0.95, 0.014, 0.42, 'blrkf');
  w.stream('detail').surface(Mat.galvanised, 0x7d7a72, { wear: 0.9 });
  for (const e of [-0.42, 0.4]) w.box(-0.97, 0, e, 0.97, 0.022, e + 0.03, 'b');
  for (const e of [-0.97, -0.015, 0.94]) w.box(e, 0, -0.39, e + 0.03, 0.022, 0.4, 'bkf');
  w.anchor('mist', 0, 0.1, 0, 0.95, 0xe4e8ea);
  w.light('spot', 0.3, 0.05, 0, { color: FLUORESCENT, power: 120, dir: [0, 1, 0], angle: 0.9, w: 0.5 });
  w.pop();
}
