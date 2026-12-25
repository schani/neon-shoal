import { Mat, type MeshWriter } from '../../../../engine';
import type { StyleId } from '../../../../model';
import { type Character, CHARACTERS, characterAt } from './character';
import { stack } from './clutter';
import { LACQUERS } from './colors';
import { bed, bowl, ledge, pylon, taxis } from './downtown';
import { at } from './frames';
import { AQUA_TUBE, nits, ROSE_TUBE } from './lamps';
import { newSign, signBody } from './signage';
import { perDistrict, spread } from './spread';

type Rnd = (i: number) => number;
/** Draws one thing on the pavement beside the kerb, x along the kerb, z out over the lane, at most 0.45 deep. */
type Item = (w: MeshWriter, r: Rnd) => void;

const pick = <T>(list: readonly T[], r: number): T => list[Math.min(list.length - 1, Math.floor(r * list.length))]!;

const hydrant: Item = (w, r) => {
  w.stream('detail').prop('hydrant', 0, 0, 0, { yaw: r(0) * 6, seed: r(0), wear: 0.8, tint: pick([0xffffff, 0xd8c060, 0x9ab0b8], r(1)) });
};

/** Bin with a hood, usually full. */
const bin: Item = (w, r) => {
  const tint = pick([0x3f5148, 0x55595a, 0x7a4a34, 0x2f4660], r(0));
  w.stream('detail').surface(Mat.metal, tint, { wear: 0.8 }).cylinder(0, 0.06, 0, 0.78, 0.2, 0.22, 12, 'none').cylinder(0, 0, 0, 0.06, 0.15, 0.15, 10, 'none');
  w.surface(Mat.rubber, 0x0e0f0f).cylinder(0, 0.7, 0, 0.72, 0.21, 0.21, 12, 'top');
  w.surface(Mat.metal, tint, { wear: 0.8 });
  if (r(1) < 0.6) {
    for (const x of [-0.19, 0.19]) w.box(x - 0.015, 0.76, -0.02, x + 0.015, 1, 0.02, 'tb');
    w.cylinder(0, 1, 0, 1.1, 0.25, 0.08, 12, 'both');
  }
  if (r(2) < 0.6) w.prop('cans', 0.02, 0.72, 0, { yaw: r(3) * 6, seed: r(3), scale: 0.6 });
  if (r(4) < 0.5) w.prop('trash_bag', 0.36, 0, 0, { yaw: r(5) * 6, seed: r(5), scale: 0.75 });
};

const pillarBox: Item = (w, r) => {
  const tint = pick([0x9a2f26, 0x2f5a42, 0x8f7a34], r(0));
  w.stream('detail').surface(Mat.metal, tint, { wear: 0.7 }).lathe(0, 0, [[0.25, 0], [0.25, 0.14], [0.21, 0.18], [0.21, 1.18], [0.26, 1.21], [0.26, 1.26], [0.16, 1.36], [0.01, 1.4]], 14);
  w.surface(Mat.rubber, 0x080808).rect(-0.1, 1.04, 0.1, 1.08, 0.213);
  w.surface(Mat.metal, 0xc8c4b4, { wear: 0.5 }).rect(-0.075, 0.82, 0.075, 0.96, 0.216);
  if (r(1) < 0.5) w.decal('stickers', -0.12, 0.45, 0.1, 0.7, 0.216, { seed: r(1) });
};

/** Parking meters, one of them robbed. */
const meters: Item = (w, r) => {
  for (const [i, x] of [-0.8, 0.8].entries()) {
    at(w, x, 0, 0, (r(i) - 0.5) * 0.3, () => {
      w.rotate('z', (r(2 + i) - 0.5) * 0.14).stream('detail').surface(Mat.galvanised, 0x868b8a, { wear: 0.9 }).cylinder(0, 0, 0, 1.05, 0.028, 0.028, 7, 'none');
      if (r(4 + i) < 0.18) return;
      w.surface(Mat.metal, 0x4b5558, { wear: 0.8 }).box(-0.085, 1.05, -0.06, 0.085, 1.34, 0.06, '').cylinder(0, 1.34, 0, 1.4, 0.075, 0.03, 9, 'top');
      w.surface(Mat.glassFrosted, 0x8fa39a).rect(-0.06, 1.2, 0.06, 1.3, 0.063);
      w.stream('core').surface(Mat.neon, r(6 + i) < 0.5 ? 0xff3a24 : 0x4aff8a, { glow: 0.3 }).rect(-0.012, 1.14, 0.012, 1.16, 0.064);
    });
  }
};

const planter: Item = (w, r) => {
  const long = r(0) < 0.5;
  const kinds = ['anthurium_small', 'fern', 'calathea', 'shrub', 'pachira_small'] as const;
  w.stream('detail').prop(long ? 'planter_box_long' : 'planter_box', 0, 0, 0, { seed: r(1), wear: 0.7, tint: pick([0xffffff, 0x8a8c8c, 0xb09a80], r(2)) });
  for (let i = 0; i < (long ? 3 : 2); i++) {
    const kind = pick(kinds, r(3 + i));
    w.prop(kind, (i - (long ? 1 : 0.5)) * 0.36, 0.36, 0, { yaw: r(6 + i) * 6, seed: r(6 + i), scale: kind === 'shrub' ? 0.5 : 0.8 });
  }
};

/** Steel hoops with a bicycle or two against them. */
const hoops: Item = (w, r) => {
  w.stream('detail').surface(Mat.galvanised, 0x8d9294, { wear: 0.7 });
  for (const x of [-0.6, 0.6]) w.tube([[x - 0.35, 0, 0], [x - 0.35, 0.68, 0], [x - 0.27, 0.78, 0], [x + 0.27, 0.78, 0], [x + 0.35, 0.68, 0], [x + 0.35, 0, 0]], 0.022, 6);
  for (const [i, x] of [-0.5, 0.6].entries()) if (r(i) < 0.62) w.prop('bicycle', x, 0, i ? -0.2 : 0.17, { yaw: (r(2 + i) < 0.5 ? 1 : -1) * (Math.PI / 2) + (r(4 + i) - 0.5) * 0.1, seed: r(4 + i), wear: 0.8, tint: pick(LACQUERS, r(6 + i)) });
};

/** Glowing box sign on feet with its cable trailing off. */
const boxSign: Item = (w, r) => {
  const color = pick([0xffd9a0, 0xff7a4a, 0xdfe9ff, 0x7fd8b8, 0xffb45a], r(0));
  const seed = r(1) * 0.85;
  const turn = Math.PI / 2 + (r(2) - 0.5) * 0.5;
  at(w, 0, 0, 0, turn, () => {
    w.stream('detail').surface(Mat.metal, 0x3a3d3e, { wear: 0.7 }).box(-0.24, 0.12, -0.085, 0.24, 1.18, 0.085, '').box(-0.2, 0, -0.2, -0.15, 0.12, 0.2, 'b').box(0.15, 0, -0.2, 0.2, 0.12, 0.2, 'b');
    const slot = newSign(w, 'tall', { color });
    const width = Math.min(0.42, 0.96 * slot.aspect);
    signBody(w, slot, 0, 0.17, width, { z: 0.09, seed, glow: 0.36 });
    w.push().rotate('y', Math.PI);
    signBody(w, slot, 0, 0.17, width, { z: 0.09, seed, glow: 0.36 });
    w.pop();
    for (const e of [-1, 1]) w.light('rect', 0, 0.65, 0.12 * e, { color, power: nits(0.36) * 0.45, w: 0.4, h: 0.9, dir: [0, 0, e], along: [e, 0, 0], range: 6 });
  });
  w.stream('detail').surface(Mat.rubber, 0x141516).tube([[0.05, 0.06, -0.05], [0.3, 0.012, -0.15], [0.7, 0.012, -0.1], [1.1, 0.012, -0.4]], 0.009, 4);
};

/** Newspaper boxes in the colours of their owners. */
const news: Item = (w, r) => {
  const n = 2 + Math.floor(r(0) * 2.5);
  const tints = [0x2f4f86, 0x9a3a2a, 0xb09030, 0x3f6a55, 0x8a8a84];
  for (let i = 0; i < n; i++) {
    at(w, (i - (n - 1) / 2) * 0.48, 0, 0, (r(1 + i) - 0.5) * 0.18, () => {
      w.stream('detail').surface(Mat.metal, tints[(i + Math.floor(r(5) * 5)) % 5]!, { wear: 0.8 }).box(-0.21, 0.3, -0.18, 0.21, 1 + (i % 2) * 0.12, 0.18, '').box(-0.05, 0, -0.05, 0.05, 0.3, 0.05, 'tb').box(-0.18, 0, -0.16, 0.18, 0.025, 0.16, 'b');
      w.surface(Mat.glassFrosted, 0x7f8a86).rect(-0.16, 0.55, 0.16, 0.94, 0.184);
      if (r(6 + i) < 0.4) w.decal('tag', -0.18, 0.32, 0.18, 0.54, 0.184, { seed: r(6 + i), tint: 0x1a1c1e });
    });
  }
};

/** Pole with blades that point to the ferry, the station, the market. */
const directions: Item = (w, r) => {
  const tint = pick([0x2f4f86, 0x2f5a45, 0x3a3d40], r(0));
  w.stream('detail').surface(Mat.metal, 0x5b6062, { wear: 0.7 }).cylinder(0, 0, 0, 2.95, 0.035, 0.035, 8, 'top');
  for (let i = 0; i < 2 + Math.floor(r(1) * 2); i++) {
    const [y, e] = [2.7 - i * 0.24, r(2 + i) < 0.5 ? 1 : -1];
    w.push().rotate('y', (r(4 + i) - 0.5) * 1.2);
    w.surface(Mat.metal, tint, { wear: 0.6 }).box(Math.min(0, e * 0.72), y, 0.03, Math.max(0, e * 0.72), y + 0.18, 0.045, '');
    w.surface(Mat.metal, 0xd8d6cc, { wear: 0.6 });
    for (const z of [0.0465, 0.0285]) w.box(Math.min(e * 0.08, e * (0.45 + r(7 + i) * 0.2)), y + 0.07, z - 0.0005, Math.max(e * 0.08, e * (0.45 + r(7 + i) * 0.2)), y + 0.12, z + 0.0005, 'tblr');
    w.pop();
  }
};

const crates: Item = (w, r) => {
  const kinds = ['crate_plastic_red', 'crate_plastic_yellow', 'styrofoam_box', 'crate_wood'] as const;
  const [a, b] = [pick(kinds, r(0)), pick(kinds, (r(0) + 0.3) % 1)];
  w.stream('detail');
  stack(w, Array.from({ length: 2 + Math.floor(r(1) * 4) }, () => a), -0.35, 0, 0, r, 10, Math.PI / 2);
  stack(w, Array.from({ length: 1 + Math.floor(r(2) * 3) }, () => b), 0.35, 0, 0, r, 20, Math.PI / 2);
  if (r(3) < 0.4) w.prop('cardboard_flat', 0.85, 0, 0, { yaw: r(4) * 6, scale: 0.7, seed: r(4) });
};

const cans: Item = (w, r) => {
  const same = r(0) < 0.5;
  w.stream('detail').prop('trash_can', -0.45, 0, 0, { yaw: Math.PI + (r(1) - 0.5) * 0.4, seed: r(1), wear: 0.8, scale: 0.9, tint: pick([0xffffff, 0xa8c0a0, 0xa0b0c8], r(2)) });
  if (same) w.prop('trash_can_rusty', 0.4, 0, 0.02, { yaw: Math.PI + (r(3) - 0.5) * 0.6, seed: r(3), wear: 0.9, scale: 0.9 });
  else w.prop('trash_bag', 0.2, 0, 0, { yaw: r(3) * 6, seed: r(3), tint: 0x9fb4c0 }).prop('trash_bag', 0.62, 0, 0.05, { yaw: r(4) * 6, seed: r(4), scale: 0.8 });
};

const truck: Item = (w, r) => {
  w.stream('detail').prop('hand_truck', 0, 0, -0.05, { yaw: (r(0) - 0.5) * 0.5, seed: r(0), wear: 0.8 });
  stack(w, Array.from({ length: 1 + Math.floor(r(1) * 3) }, () => (r(2) < 0.5 ? 'cardboard_box' : 'styrofoam_box')), 0, 0.12, 0.1, r, 4, Math.PI / 2);
};

const cabinet: Item = (w, r) => {
  const wide = r(0) < 0.5;
  w.stream('detail').prop(wide ? 'electric_cabinet_wide' : 'electric_cabinet', 0, 0, 0, { yaw: Math.PI, seed: r(1), wear: 0.9, tint: pick([0xd8dcd4, 0x9fb0a0, 0xb0a890, 0x8f9aa8], r(2)) });
  at(w, 0, 0, 0, Math.PI, () => {
    const a = r(3) * 0.2 - 0.2;
    w.decal(r(4) < 0.35 ? 'stickers' : r(4) < 0.7 ? 'flyers' : 'tag', a, 0.4, a + 0.42, 0.85, 0.22, { seed: r(5), tint: r(4) < 0.7 ? 0xffffff : 0x1c2024 });
  });
};

const barriers: Item = (w, r) => {
  w.stream('detail');
  if (r(0) < 0.5) {
    w.prop('barrier_concrete', -0.85, 0, 0, { yaw: (r(1) - 0.5) * 0.12, seed: r(1), wear: 0.9, scale: 0.85 });
    if (r(2) < 0.6) w.prop('barrier_concrete', 0.65, 0, 0.03, { yaw: (r(3) - 0.5) * 0.2, seed: r(3), wear: 0.9, scale: 0.85 });
    w.decal('tag', -1.4, 0.3, -0.5, 0.7, 0.19, { seed: r(4), tint: 0x20242a });
  } else {
    w.prop('barrier_striped', 0, 0, 0, { yaw: (r(1) - 0.5) * 0.3, seed: r(1), wear: 0.9, scale: 0.85 });
    for (let i = 0; i < 1 + Math.floor(r(2) * 2); i++) w.prop('traffic_cone', 1 + i * 0.35, 0, (r(3 + i) - 0.5) * 0.2, { yaw: r(3 + i) * 6, seed: r(3 + i), wear: 0.9 });
  }
};

/** Bottled gas behind mesh. */
const gasCage: Item = (w, r) => {
  const n = 2 + Math.floor(r(0) * 2);
  const wide = 0.42 * n + 0.1;
  w.stream('detail').surface(Mat.galvanised, 0x858b8a, { wear: 0.9 });
  for (const x of [-wide / 2, wide / 2]) for (const z of [-0.22, 0.22]) w.box(x - 0.015, 0, z - 0.015, x + 0.015, 1.05, z + 0.015, 'tb');
  w.box(-wide / 2, 1.05, -0.24, wide / 2, 1.08, 0.24, '');
  for (const y of [0.35, 0.7]) w.tube([[-wide / 2, y, 0.22], [wide / 2, y, 0.22]], 0.008, 4).tube([[-wide / 2, y, -0.22], [wide / 2, y, -0.22]], 0.008, 4);
  for (let x = -wide / 2 + 0.12; x < wide / 2; x += 0.12) w.tube([[x, 0, 0.22], [x, 1.05, 0.22]], 0.005, 3);
  for (let i = 0; i < n; i++) if (r(1 + i) < 0.85) w.prop(r(5) < 0.5 ? 'gas_bottle_round' : 'gas_bottle', (i - (n - 1) / 2) * 0.42, 0, 0, { yaw: r(1 + i) * 6, seed: r(1 + i), wear: 0.8, scale: r(5) < 0.5 ? 1 : 1.25 });
};

/** Chair and cone that hold a parking space. */
const kept: Item = (w, r) => {
  w.stream('detail').prop(pick(['chair_plastic', 'chair_school', 'stool_metal'] as const, r(0)), -0.4, 0, 0, { yaw: r(1) * 6, seed: r(1), wear: 0.9 });
  w.prop(r(2) < 0.6 ? 'traffic_cone' : 'bucket', 0.35, 0, 0.02, { yaw: r(3) * 6, seed: r(3), wear: 0.9 });
};

const stools: Item = (w, r) => {
  const tint = pick([0xc05040, 0x5078a0, 0x5a8a5a, 0xe0d8c8], r(0));
  w.stream('detail');
  for (let i = 0; i < 3 + Math.floor(r(1) * 5); i++) w.prop('stool_plastic', -0.3 + (r(2 + i) - 0.5) * 0.02, i * 0.085, 0, { yaw: (r(2 + i) - 0.5) * 0.2, tint, seed: r(2 + i) });
  w.prop('container_plastic', 0.3, 0, 0, { yaw: Math.PI / 2, seed: r(9), wear: 0.8 }).prop('pot_enamel', 0.3, 0.42, 0, { yaw: r(10) * 6, seed: r(10) });
};

const board: Item = (w, r) => {
  w.stream('detail').prop('chalkboard', 0, 0, 0, { yaw: Math.PI / 2 + (r(0) - 0.5) * 0.6, scale: 0.68, seed: r(0), wear: 0.7 });
  if (r(1) < 0.5) w.prop('potted_plant_small', 0.5, 0, 0, { seed: r(2), scale: 1.4 });
};

const tubs: Item = (w, r) => {
  w.stream('detail').prop('barrel_plastic', -0.35, 0, 0, { yaw: r(0) * 6, seed: r(0), wear: 0.8, tint: pick([0xffffff, 0xd8a090, 0xb0c890], r(1)) }).prop('bucket', 0.12, 0, 0.05, { yaw: r(2) * 6, scale: 0.8, seed: r(2) });
  w.surface(Mat.rubber, 0x3f6a4a, { wear: 0.5 }).tube(Array.from({ length: 15 }, (_, i) => [0.6 + Math.cos(i * 0.9) * (0.2 - i * 0.004), 0.015 + i * 0.004, Math.sin(i * 0.9) * (0.2 - i * 0.004)] as const), 0.013, 5);
};

/** Palm-like tree in a terrazzo tub, lit from below. */
const palm: Item = (w, r) => {
  const color = r(0) < 0.5 ? AQUA_TUBE : ROSE_TUBE;
  w.stream('detail').surface(Mat.terrazzo, pick([0xc9b9b0, 0xa9bab5, 0xc79f98], r(1)), { wear: 0.7 }).lathe(0, 0, [[0.27, 0], [0.33, 0.5], [0.36, 0.52], [0.36, 0.58], [0.3, 0.6], [0.29, 0.52]], 14);
  w.surface(Mat.soil, 0x4a3c30).cylinder(0, 0.4, 0, 0.53, 0.3, 0.3, 10, 'top');
  w.prop('tree_aloe', 0, 0.5, 0, { yaw: r(2) * 6, seed: r(2), scale: 0.78 + r(3) * 0.14 });
  w.stream('core').surface(Mat.neon, color, { glow: 0.45 }).cylinder(0.16, 0.53, 0.14, 0.57, 0.05, 0.05, 8, 'top');
  w.light('spot', 0.16, 0.6, 0.16, { color, power: 170, angle: 1, w: 0.1, shadow: 0.5, range: 6, dir: [-0.12, 1, -0.1] });
};

/** Two of different height in one planter, over whatever was cheap that spring. */
const palmPair: Item = (w, r) => {
  w.stream('detail').prop('planter_box_long', 0, 0, 0, { seed: r(0), wear: 0.7, tint: pick([0xe0cfc4, 0xb8cac4, 0xd8b4ac], r(1)) });
  for (const [i, x] of [-0.36, 0.34].entries()) w.prop('tree_aloe', x, 0.34, 0, { yaw: r(2 + i) * 6, seed: r(2 + i), scale: 0.5 + i * 0.16 + r(4) * 0.1 });
  w.prop(r(5) < 0.5 ? 'anthurium_small' : 'fern', 0, 0.36, 0.04, { yaw: r(6) * 6, seed: r(6), scale: 0.7 });
};

/** Everything there is, with half the length of kerb it takes. */
const ITEMS = {
  hydrant: [hydrant, 0.2], bin: [bin, 0.3], pillarBox: [pillarBox, 0.26], meters: [meters, 0.9], planter: [planter, 0.65], hoops: [hoops, 1.1],
  boxSign: [boxSign, 0.25], news: [news, 0.8], directions: [directions, 0.1], crates: [crates, 0.65], cans: [cans, 0.75], truck: [truck, 0.35],
  cabinet: [cabinet, 0.5], barriers: [barriers, 1.3], gasCage: [gasCage, 0.65], kept: [kept, 0.6], stools: [stools, 0.5], board: [board, 0.35], tubs: [tubs, 0.7], palm: [palm, 0.4], palmPair: [palmPair, 0.7], pylon: [pylon, 0.32], bowl: [bowl, 0.45], bed: [bed, 1.15], ledge: [ledge, 1], taxis: [taxis, 1.4],
} as const satisfies Record<string, readonly [Item, number]>;
type Kind = keyof typeof ITEMS;
const NAMES = Object.keys(ITEMS) as Kind[];

const BY_CHARACTER: Record<Character, readonly Kind[]> = {
  living: ['bin', 'planter', 'hoops', 'pillarBox', 'board', 'hydrant', 'news', 'boxSign', 'kept', 'directions'],
  market: ['boxSign', 'crates', 'stools', 'tubs', 'board', 'cans', 'truck', 'hoops', 'gasCage', 'planter'],
  service: ['cabinet', 'cans', 'barriers', 'crates', 'gasCage', 'truck', 'hydrant', 'kept', 'tubs'],
  wide: ['meters', 'directions', 'hydrant', 'bin', 'news', 'cabinet', 'barriers', 'pillarBox'],
};
/** Things only one district has. */
const OWN: Partial<Record<StyleId, readonly Kind[]>> = { 2: ['pylon', 'bowl', 'bed', 'ledge', 'taxis'], 5: ['palm', 'palmPair'] };
/** Things a district has no use for. */
const NEVER: Record<StyleId, readonly Kind[]> = {
  0: [],
  1: ['meters', 'news', 'barriers', 'directions'],
  2: ['gasCage', 'stools', 'tubs', 'kept', 'cans', 'barriers'],
  3: ['meters', 'board', 'planter', 'news', 'pillarBox'],
  4: ['meters', 'news', 'gasCage', 'barriers'],
  5: ['gasCage', 'cans', 'barriers', 'kept'],
};

/** What stands in each of up to four places at the kerbs of every cell. */
export const kerbItemsOf = perDistrict((grid, style) => {
  const n = grid.cellCount;
  const { centers } = grid;
  const places = Float32Array.from({ length: n * 8 }, (_, i) => centers[i % (n * 2)]!);
  const ids = Object.fromEntries(CHARACTERS.map((c) => [c, [...(OWN[style] ?? []), ...BY_CHARACTER[c].filter((k) => !NEVER[style].includes(k))].map((k) => NAMES.indexOf(k))])) as Record<Character, number[]>;
  const kinds = spread(places, (i) => ids[characterAt(style, places[i * 2]!, places[i * 2 + 1]!)], 850, 16);
  return (cell: number, place: number): { draw: Item; half: number } => {
    const [draw, half] = ITEMS[NAMES[kinds[cell + place * n]!]!];
    return { draw, half };
  };
});
