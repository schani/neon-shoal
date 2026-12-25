import { Mat } from '../../../engine';
import { DECK_Y, levelBase, levelTop, LEVELS, roomSwatch } from '../../../model';
import { awning } from '../../architecture/parts/common/facade';
import { edgeIn } from '../../architecture/parts/common/frames';
import { FLUORESCENT } from '../../architecture/parts/common/lamps';
import { block } from '../../architecture/parts/common/shapes';
import { lantern, neonTube, strip, wallSign } from '../../architecture/parts/common/signage';
import { crateStack, noren, stool } from '../../architecture/parts/common/street';
import { rod, stringLights, WARM } from '../lamps';
import { corners } from '../region';
import type { Builder, Stage } from '../stage';

const PARTY = [0xffb45a, 0xff7a4a, 0xffd9a0, 0xffe0b8, 0xf26a3a] as const;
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
    stringLights(s, a, b, 0.35 + d * 0.04, lines % 3 ? [WARM, 0xffd9a0] : [WARM]);
    lines++;
  }
};

const CLOTH = [0x8a3a34, 0x35566a, 0x8a7440, 0x5b5f63, 0x3f5a4a, 0xa89a80] as const;

/** Market stall 2.7 m wide, 1.5 m deep, open to +z, with its back at z = 0. */
function stall(s: Stage, seed: number, index: number): void {
  const { w } = s;
  const pick = (k: number): number => (seed * (7.3 + k * 3.7) + k * 0.31 + index * 0.173) % 1;
  const trade = Math.floor((seed * 4.99 + index) % 5);
  const cloth = CLOTH[Math.floor(pick(1) * 6)]!;
  const [hw, deep, high] = [1.35, 1.45, 2.3];

  // Steel tube frame under a tired canvas.
  w.stream('detail').surface(Mat.galvanised, 0x8b9092, { wear: 0.8 });
  for (const x of [-hw, hw]) {
    w.cylinder(x, 0, 0.06, high + 0.36, 0.02, 0.02, 7, 'none').cylinder(x, 0, deep, high, 0.02, 0.02, 7, 'none');
    w.tube([[x, high + 0.34, 0.06], [x, high, deep], [x, high - 0.1, deep + 0.42]], 0.016, 6);
  }
  for (const [y, z] of [[high + 0.35, 0.06], [high, deep], [high - 0.1, deep + 0.42]] as const) w.tube([[-hw, y, z], [hw, y, z]], 0.016, 6);
  canopy(s, hw, deep, high, cloth, pick);
  for (const [i, x] of [-0.8, 0.05, 0.85].entries()) {
    w.prop('bulb_bare', x, high - 0.02, deep * 0.72, { glow: 1.1, seed: pick(60 + i) });
    w.surface(Mat.rubber, 0x141516).cable([x - 0.45, high + 0.02, deep * 0.72], [x, high - 0.02, deep * 0.72], 0.05, 0.006, 3);
  }
  w.light('spot', 0, high - 0.42, deep * 0.72, { color: WARM, power: 520, angle: 1.3, w: 1.2, shadow: 1 });
  s.glow(0, high - 0.5, deep * 0.7, WARM, 1.9, 0.12);

  // Trestle with a cloth over it.
  const top = 0.86;
  w.stream('detail').surface(Mat.fabric, cloth, { wear: 0.8 });
  const folds = 14;
  const hem = (i: number) => deep - 0.09 + Math.sin(i * 2.3 + seed * 6) * 0.025;
  for (let i = 0; i < folds; i++) {
    const [a, b] = [-hw + (2 * hw * i) / folds, -hw + (2 * hw * (i + 1)) / folds];
    w.quad([a, 0.14, hem(i)], [b, 0.14, hem(i + 1)], [b, top - 0.02, deep - 0.1], [a, top - 0.02, deep - 0.1]);
  }
  w.surface(Mat.plywood, 0x9a8466, { wear: 0.8 }).box(-hw, top - 0.03, deep - 0.75, hw, top, deep - 0.08, '');
  w.surface(Mat.galvanised, 0x8b9092, { wear: 0.8 });
  for (const x of [-hw + 0.1, hw - 0.1]) w.tube([[x, 0, deep - 0.7], [x, top - 0.03, deep - 0.45], [x, 0, deep - 0.2]], 0.014, 5);
  TRADES[trade]!(s, top, deep, pick);

  if (pick(5) > 0.5) wallSign(w, 'wide', pick(6), 0, high + 0.12, 0.42, 1.7, PARTY[Math.floor(pick(2) * 5)]!, 0.36, deep + 0.44);
  lantern(w, pick(7) > 0.5 ? hw + 0.05 : -hw - 0.05, high - 0.12, deep + 0.42, 0.15, 0.42, 0xe04a2c, 1.8);
  // Stock behind and beside.
  if (pick(8) > 0.4) crateStack(w, hw + 0.4, 0, 0.25, (i) => pick(i + 40));
  w.prop('gas_bottle', -hw + 0.2, 0, 0.3, { seed: pick(9), wear: 0.8, scale: 1.2 }).prop('stool_plastic', 0.75, 0, 0.35, { tint: 0x5078a0, seed: pick(10) });
  s.spot('stall', 0, 0, 0.42, 0.5);
  s.spot('browse', -0.65, 0, deep + 0.75, 0.45, Math.PI);
  s.spot('browse', 0.65, 0, deep + 0.9, 0.45, Math.PI);
}

/** Cloth hanging between the tubes, its front edge loose. */
function canopy(s: Stage, hw: number, deep: number, high: number, color: number, pick: Pick): void {
  const { w } = s;
  w.stream('foliage').surface(Mat.tarp, color, { wear: 0.8 });
  const n = 12;
  const rows = [[high + 0.37, 0], [high + 0.19, deep / 2], [high + 0.02, deep], [high - 0.08, deep + 0.43], [high - 0.3, deep + 0.45]] as const;
  const id = rows.map(([y, z], j) =>
    Array.from({ length: n + 1 }, (_, i) => {
      const u = i / n;
      const sag = j === 1 ? Math.sin(u * Math.PI) * 0.09 + Math.sin(u * 17) * 0.012 : 0;
      const loose = j === 4 ? Math.sin(u * 26 + pick(70) * 6) * 0.03 : 0;
      return w.vertex((u - 0.5) * 2 * (hw + 0.06), y - sag + loose * 0.5, z + loose, 0, j < 3 ? 0.95 : 0.3, j < 3 ? 0.25 : 0.95, u * 2.7, y + z);
    }),
  );
  for (let j = 0; j + 1 < rows.length; j++)
    for (let i = 0; i < n; i++) {
      w.tri(id[j + 1]![i]!, id[j + 1]![i + 1]!, id[j]![i + 1]!);
      w.tri(id[j + 1]![i]!, id[j]![i + 1]!, id[j]![i]!);
    }
}

type Pick = (k: number) => number;

/** Lays a trade's goods out on the counter. */
type Trade = (s: Stage, top: number, deep: number, pick: Pick) => void;

const produce: Trade = (s, top, deep, pick) => {
  const { w } = s;
  const goods = ['fruit_pears', 'fruit_limes', 'fruit_lychees', 'veg_onions', 'veg_sweet_potatoes'] as const;
  w.stream('detail');
  for (let i = 0; i < 5; i++) {
    const x = -1.08 + i * 0.54;
    w.push().translate(x, top + 0.06, deep - 0.36).rotate('x', 0.26);
    w.prop(i % 2 ? 'crate_plastic_yellow' : 'basket', 0, -0.06, 0, { scale: i % 2 ? 0.95 : 1.25, seed: pick(i + 10), wear: 0.7 });
    w.prop(goods[Math.floor(pick(i + 20) * 5)]!, 0, i % 2 ? 0.14 : 0.03, 0, { seed: pick(i + 30) });
    w.pop();
  }
  w.prop('crate_plastic_red', -0.9, 0, deep + 0.12, { yaw: 0.1, seed: pick(12) }).prop('crate_plastic_yellow', 0.2, 0, deep + 0.14, { yaw: -0.05, seed: pick(13) });
  w.prop(goods[Math.floor(pick(14) * 5)]!, 0.2, 0.2, deep + 0.14, { seed: pick(14) });
};

const noodles: Trade = (s, top, deep, pick) => {
  const { w } = s;
  w.stream('detail').prop('wok_burner', -0.85, 0.12, deep - 0.42, { seed: pick(10), wear: 0.8 });
  w.prop('steamer', -0.2, top, deep - 0.42, { yaw: pick(11) * 6, seed: pick(11) }).prop('steamer', 0.2, top, deep - 0.46, { yaw: pick(12) * 6, seed: pick(12), scale: 0.85 });
  w.prop('pot_brass', 0.62, top, deep - 0.44, { seed: pick(13), wear: 0.7 });
  for (let i = 0; i < 4; i++) w.prop('bowl_noodle', 0.95 + (i % 2) * 0.2, top + (i > 1 ? 0.045 : 0), deep - 0.3, { seed: pick(14 + i) });
  w.prop('bottle_dark', 1.2, top, deep - 0.6, { seed: pick(18) }).prop('bottle_green', 1.1, top, deep - 0.62, { seed: pick(19) });
  w.anchor('steam', -0.85, top + 0.2, deep - 0.4, 0.8, 0xffe8d0).anchor('steam', 0, top + 0.45, deep - 0.4, 0.5, 0xffe8d0);
  w.light('point', -0.85, top - 0.02, deep - 0.4, { color: 0xff7a34, power: 26, w: 0.3, mode: 2 });
};

const fish: Trade = (s, top, deep, pick) => {
  const { w } = s;
  w.stream('detail');
  for (let i = 0; i < 4; i++) {
    const x = -0.98 + i * 0.65;
    w.push().translate(x, top + 0.04, deep - 0.38).rotate('x', 0.2);
    // Crushed ice in open boxes.
    w.surface(Mat.plastic, 0xe4e8e8, { wear: 0.5 }).box(-0.3, 0, -0.2, 0.3, 0.12, 0.2, 'bt');
    w.surface(Mat.gravel, 0xd4e0e4, { wear: 0 }).quad([-0.29, 0.1, 0.19], [0.29, 0.1, 0.19], [0.29, 0.1, -0.19], [-0.29, 0.1, -0.19]);
    for (let j = 0; j < 4; j++) {
      const q = pick(i * 4 + j + 10);
      w.push().translate(-0.21 + j * 0.14, 0.13, (q - 0.5) * 0.05).rotate('y', (q - 0.5) * 0.3);
      w.surface(Mat.steel, i % 2 ? 0xb8908a : 0x9aa6ae, { wear: 0.4 }).tube([[0, 0, -0.16], [0, 0.008, -0.09], [0, 0.01, 0.02], [0, 0.004, 0.1]], 0.034, 7).tube([[0, 0.004, 0.1], [0, 0, 0.16]], 0.014, 5);
      w.pop();
    }
    w.pop();
  }
  for (let i = 0; i < 2; i++) w.prop('styrofoam_box', -0.7 + i * 0.8, 0, deep + 0.16, { yaw: (pick(30 + i) - 0.5) * 0.3, seed: pick(30 + i), wear: 0.6 });
};

const plants: Trade = (s, top, deep, pick) => {
  const { w } = s;
  w.stream('detail');
  for (let i = 0; i < 6; i++) w.prop(i % 3 === 1 ? 'fern' : 'potted_plant_small', -1.1 + i * 0.44, top, deep - 0.38 + (pick(i + 10) - 0.5) * 0.14, { yaw: pick(i + 10) * 6, scale: i % 3 === 1 ? 0.6 : 1.1, seed: pick(i + 10) });
  for (let i = 0; i < 4; i++) w.prop((['potted_plant_broad', 'anthurium_small', 'pachira_small', 'potted_plant_tall'] as const)[i]!, -1 + i * 0.66, 0, deep + 0.2, { yaw: pick(i + 20) * 6, scale: 0.8, seed: pick(i + 20) });
};

const gadgets: Trade = (s, top, deep, pick) => {
  const { w } = s;
  w.stream('detail').prop('tv_crt', -0.95, top, deep - 0.42, { yaw: 0.2, glow: 0.7, mode: 2, seed: pick(10) }).prop('tv_crt', -0.45, top, deep - 0.45, { yaw: -0.1, seed: pick(11), wear: 0.8 });
  w.prop('tv_wood', 0.15, top, deep - 0.42, { yaw: 0.08, glow: 0.7, mode: 1, seed: pick(12) }).prop('microwave', 0.85, top, deep - 0.42, { yaw: -0.15, seed: pick(13), wear: 0.7 });
  w.prop('cans', 0.86, top + 0.29, deep - 0.4, { seed: pick(14) }).prop('container_plastic', -0.6, 0, deep + 0.2, { yaw: 1.5, seed: pick(15) }).prop('cardboard_box', 0.4, 0, deep + 0.18, { yaw: 0.3, seed: pick(16), wear: 0.8 });
  w.light('point', -0.7, top + 0.25, deep, { color: 0x9fc4ff, power: 14, w: 0.3, mode: 2 });
};

const TRADES = [produce, noodles, fish, plants, gadgets] as const;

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
    s.beat(0.1, ...w.point(l / 2, 0, 0.8));
    w.push().translate(l / 2, 0, WALL + 0.02);
    noodleBar(s, Math.min(2.35, l / 2 - 0.55), s.rnd(c, k));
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
    neonTube(w, [[l * 0.62, 2.35, WALL + 0.08], [l * 0.62 + 1.2, 2.35, WALL + 0.08]], FLUORESCENT, 1, 0.014, 0.5);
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
function noodleBar(s: Stage, h: number, seed: number): void {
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
  w.stream('detail').prop('pot_brass', -h * 0.45, 0.88, 0.28, { scale: 1.3, wear: 0.7 }).prop('steamer', -h * 0.45 + 0.6, 0.88, 0.28, { yaw: seed * 6 }).prop('pot_enamel', h * 0.5, 0.88, 0.26, { scale: 1.3 });
  w.anchor('steam', -h * 0.45, 1.3, 0.3, 0.8, 0xffe8d0).anchor('steam', -h * 0.45 + 0.6, 1.35, 0.3, 0.5, 0xffe8d0);

  // Front counter with a raised ledge.
  w.stream('core').surface(Mat.wood, 0x6a3f28, { wear: 0.4 });
  block(w, -h, 0, front - 0.5, h, top - 0.06, front - 0.12, 0.02);
  w.surface(Mat.wood, 0xb07a48, { wear: 0.25 });
  block(w, -h - 0.08, top - 0.06, front - 0.55, h + 0.08, top, front + 0.1, 0.025);
  w.stream('detail').surface(Mat.wood, 0x8a5a38, { wear: 0.4 });
  for (let i = 0; i < Math.floor(h * 8); i++) w.box(-h + 0.12 + i * 0.25, 0.22, front - 0.12, -h + 0.18 + i * 0.25, top - 0.1, front - 0.09, 'k');

  // Bowls and stools.
  const seats = Math.max(3, Math.round((h * 2) / 0.85));
  for (let i = 0; i < seats; i++) {
    const x = -h + ((i + 0.5) * 2 * h) / seats;
    if ((seed * 13 + i * 0.41) % 1 < 0.75) w.stream('detail').prop('bowl_noodle', x, top, front - 0.18, { seed: (seed * 7 + i * 0.3) % 1 }).prop('bottle_dark', x + 0.22, top, front - 0.24, { seed: (seed * 3 + i * 0.7) % 1 });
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
        if (kind === 0) stringLights(s, p, q, sag, [WARM, 0xffd9a0, 0xffc88a]);
        else hung(s, p, q, sag, kind === 1, colors[row & 1]!, c * 7 + row);
      }
      n++;
      const wall = edgeIn(w, corners(grid, a.c), a.k, DECK_Y);
      s.beat(0.3, ...w.point(wall * 0.5, 0, 0));
      if (s.rnd(c, k + 30) > 0.4) drain(s, wall * (s.rnd(c, 33) > 0.5 ? 0.12 : 0.88));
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
      const big = 0.15 + 0.06 * r;
      const color = i % 3 ? 0xff5a3a : WARM;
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
function drain(s: Stage, x: number): void {
  const { w } = s;
  w.stream('detail').surface(Mat.rust, 0x6a5244).tube([[x, 4.2, WALL + 0.12], [x, 1.35, WALL + 0.12], [x, 1.2, WALL + 0.2], [x, 1.15, WALL + 0.42]], 0.075, 6);
  const at = (a: number, d: number, e: number) => w.point(x + Math.cos(a) * d, 0, WALL + 0.75 + Math.sin(a) * e);
  const puddle = Array.from({ length: 8 }, (_, i) => {
    const [px, , pz] = at(-(i / 8) * 6.2832, 0.75 + 0.2 * Math.sin(i * 2.3), 0.5 + 0.12 * Math.cos(i * 1.7));
    return [px, pz];
  }).flat();
  s.pools.push({ kind: 'basin', corners: puddle, y: DECK_Y + 0.03, open: Array.from({ length: 8 }, () => 0.1), color: 0x9fb4b8, glow: 0 });
  const fall = [[-0.05, 0.44], [0.05, 0.44], [0.06, 0.56], [-0.06, 0.56]].flatMap(([dx, dz]) => {
    const [px, , pz] = w.point(x + dx!, 0, WALL + dz!);
    return [px, pz];
  });
  s.pools.push({ kind: 'fall', corners: fall, y: 0, ys: [DECK_Y + 1.12, DECK_Y + 1.12, DECK_Y + 0.04, DECK_Y + 0.04], open: [1, 1, 1, 1], color: 0xb8c8cc, glow: 0.05 });
}
