import { Mat, type MeshWriter, PRINTS } from '../../../../engine';
import { bookRow, faceOut, from, LARGE, openBox, PAPERBACKS, type Pick, pile, recordBox, spineBox } from './books';
import { blocked, queue } from './gather';
import { FLUORESCENT, HALOGEN, nits, TUNGSTEN } from './lamps';
import { parasol as parasolOver } from './parasol';
import { lantern, wallSign } from './signage';
import { perDistrict, spread } from './spread';
import { crateStack, noren } from './street';
import { CARTONS, catchBox, clayPot, dish, packedShelf, phones, price, SPARES, sprig, SUNDRIES, TEA, tin, tray } from './wares';

const PARTY = [0xffb45a, 0xff7a4a, 0xffd9a0, 0xffe0b8, 0xf26a3a] as const;
const CLOTH = [0x8a3a34, 0x35566a, 0x8a7440, 0x5b5f63, 0x3f5a4a, 0xa89a80] as const;
/** Vapor has kept its beach colours. */
const BEACH = [0xb98a84, 0x7fa9a6, 0xc2b49a, 0x8f8aa0, 0xa9b59a, 0xb8a7a0] as const;

/** Who sells what from under which roof: indices into the tables below, and the colour of the cloth. */
export interface Pitch {
  frame: number;
  trade: number;
  cloth: number;
}

/** Whose stall may stand in each cell. Those close to each other differ in build, trade and colour. */
export const pitchesOf = perDistrict((grid, style) => {
  const { centers } = grid;
  const all = (n: number) => () => Array.from({ length: n }, (_, i) => i);
  const frame = spread(centers, all(FRAMES.length), 860, 20);
  const trade = spread(centers, (i) => FRAMES[frame[i]!]!.trades.map((t) => TRADES.indexOf(t)), 861, 20);
  const cloth = spread(centers, all(CLOTH.length), 862, 20);
  return Array.from({ length: grid.cellCount }, (_, i): Pitch => ({ frame: frame[i]!, trade: trade[i]!, cloth: (style === 5 ? BEACH : CLOTH)[cloth[i]!]! }));
});

/** Room a stall needs, metres. */
export const STALL = { wide: 2.9, deep: 1.78 } as const;

/** Market stall open to +z, its back at z = 0 and its middle at x = 0, with a trader, customers and people waiting. Its crates stand on `side`, or nowhere if that is 0. */
export function stall(w: MeshWriter, pitch: Pitch, seed: number, side: Side): void {
  const pick: Pick = (k) => (seed * (7.3 + k * 3.7) + k * 0.31) % 1;
  const frame = FRAMES[pitch.frame]!;
  const { hw, top, deep, shelves = [] } = frame.draw(w, pitch.cloth, pick, side);
  const trade = TRADES[pitch.trade]!;
  trade(w, top, deep, pick, hw / 1.35);
  for (const [i, y] of shelves.entries()) {
    const room = (shelves[i + 1] ?? y + 0.42) - y - 0.03;
    const shuffled: Pick = (k) => pick(k + i * 97);
    if (trade === books) bookRow(w, -hw, hw, y, room, SHELF, shuffled);
    else packedShelf(w, -hw, hw, y, room, SHELF, 0.24, shuffled, trade === tea ? TEA : trade === gadgets ? [...SPARES, ...CARTONS] : SUNDRIES);
  }
  blocked(w, -hw, 0.1, hw, deep);
  w.anchor('stall', 0, 0, 0.42);
  for (const x of [-0.7, 0.05, 0.75]) w.anchor('counter', x * (hw / 1.35), 0, deep + 0.15 + pick(90 + x) * 0.25);
  const end = pick(94) < 0.5 ? -1 : 1;
  queue(w, end * (hw + 0.35), deep + 0.45, 2 + Math.floor(pick(95) * 3), end);
}

export type Side = -1 | 0 | 1;
/** Crates at one end of a stall. */
const crates = (w: MeshWriter, side: Side, hw: number, pick: Pick): void => {
  if (side) crateStack(w, side * (hw + 0.74) - 0.34, 0, 0.3, (i) => pick(i + 40));
};

/** Half the width of the counter, its height, and how far out it reaches. */
interface Counter {
  hw: number;
  top: number;
  deep: number;
  /** Heights of the boards behind the seller. */
  shelves?: readonly number[];
}
/** Front edge of those boards. */
const SHELF = 0.31;
interface Frame {
  trades: readonly Trade[];
  draw(w: MeshWriter, cloth: number, pick: Pick, side: Side): Counter;
}

/** Boards on trestles, a cloth down to the ground in front. */
function trestle(w: MeshWriter, hw: number, top: number, deep: number, cloth: number, seed: number): void {
  w.stream('detail').surface(Mat.fabric, cloth, { wear: 0.8 });
  const folds = 64;
  let last: readonly [number, number] | undefined;
  for (let i = 0; i <= folds; i++) {
    const x = -hw + (2 * hw * i) / folds;
    const [p, q, s] = [x * 15 + seed * 6, x * 23.5 + seed * 17, x * 41 + seed * 11];
    const [out, slope] = [0.018 * Math.sin(p) + 0.013 * Math.sin(q) + 0.008 * Math.sin(s), 0.27 * Math.cos(p) + 0.31 * Math.cos(q) + 0.33 * Math.cos(s)];
    const l = Math.hypot(slope, 1);
    const low = 0.12 + 0.012 * Math.sin(x * 5 + seed * 9);
    const next = [w.vertex(x, low, deep - 0.075 + out, -slope / l, 0, 1 / l, x, low), w.vertex(x, top - 0.02, deep - 0.085 + out * 0.15, (-slope / l) * 0.2, 0.1, 1, x, top)] as const;
    if (last) {
      w.tri(last[0], next[0], next[1]);
      w.tri(last[0], next[1], last[1]);
    }
    last = next;
  }
  w.surface(Mat.plywood, 0x9a8466, { wear: 0.8 }).box(-hw, top - 0.03, deep - 0.75, hw, top, deep - 0.08, '');
  w.surface(Mat.galvanised, 0x8b9092, { wear: 0.8 });
  for (const x of [-hw + 0.1, hw - 0.1]) w.tube([[x, 0, deep - 0.7], [x, top - 0.03, deep - 0.45], [x, 0, deep - 0.2]], 0.014, 5);
}

/** Bare bulbs on a cord under the roof, and the light they give. */
function bulbs(w: MeshWriter, xs: readonly number[], y: number, z: number, pick: Pick, power = 520): void {
  w.stream('detail');
  for (const [i, x] of xs.entries()) {
    const low = y - pick(64 + i) * 0.14;
    w.prop('bulb_bare', x, low, z, { glow: 1.1, seed: pick(60 + i) });
    w.surface(Mat.rubber, 0x141516).cable([x - 0.45, y + 0.04, z], [x, low, z], 0.05, 0.006, 3);
  }
  w.light('spot', 0, y - 0.4, z, { color: TUNGSTEN, power, angle: 1.3, w: 1.2, shadow: 1 });
}

/** People under it hold umbrellas: nothing over the pavement hangs lower. */
const HEAD = 2.4;

/** Steel tubes under tired canvas, plain or striped. */
const canvas: Frame = {
  get trades() {
    return [produce, noodles, fish, plants, gadgets, tea];
  },
  draw(w, cloth, pick, side) {
    const [hw, deep, high] = [1.15 + pick(20) * 0.3, 1.34, HEAD + 0.24 + pick(21) * 0.16];
    const top = 0.86;
    w.stream('detail').surface(Mat.galvanised, 0x8b9092, { wear: 0.8 });
    for (const x of [-hw, hw]) {
      w.cylinder(x, 0, 0.06, high + 0.36, 0.02, 0.02, 7, 'none').cylinder(x, 0, deep, high, 0.02, 0.02, 7, 'none');
      w.tube([[x, high + 0.34, 0.06], [x, high, deep], [x, high - 0.1, deep + 0.42]], 0.016, 6);
    }
    for (const [y, z] of [[high + 0.35, 0.06], [high, deep], [high - 0.1, deep + 0.42]] as const) w.tube([[-hw, y, z], [hw, y, z]], 0.016, 6);
    canopy(w, hw, deep, high, cloth, pick(22) < 0.35 ? 0xb8b0a0 : cloth, pick);
    bulbs(w, pick(23) < 0.5 ? [-0.8, 0.05, 0.85] : [-0.5, 0.6], high - 0.02, deep * 0.72, pick);
    trestle(w, hw, top, deep, cloth, pick(24));
    if (pick(5) > 0.5) wallSign(w, 'wide', pick(6), 0, high + 0.12, 0.42, 1.7, PARTY[Math.floor(pick(2) * 5)]!, 0.36, deep + 0.44);
    if (pick(3) < 0.6) lantern(w, pick(7) > 0.5 ? hw + 0.05 : -hw - 0.05, high - 0.02, deep + 0.42, 0.15, 0.38, 0xe04a2c, 1.8);
    if (pick(8) > 0.4) crates(w, side, hw, pick);
    w.stream('detail').prop('gas_bottle', -hw + 0.2, 0, 0.3, { seed: pick(9), wear: 0.8, scale: 1.2 }).prop('stool_plastic', 0.75, 0, 0.35, { tint: 0x5078a0, seed: pick(10) });
    return { hw, top, deep };
  },
};

/** Cloth hanging between the tubes, its front edge loose. */
function canopy(w: MeshWriter, hw: number, deep: number, high: number, color: number, stripe: number, pick: Pick): void {
  const n = 12;
  const rows = [[high + 0.37, 0], [high + 0.19, deep / 2], [high + 0.02, deep], [high - 0.08, deep + 0.43], [high - 0.22, deep + 0.45]] as const;
  const at = (i: number, j: number): number => {
    const u = i / n;
    const [y, z] = rows[j]!;
    const sag = j === 1 ? Math.sin(u * Math.PI) * 0.09 + Math.sin(u * 17) * 0.012 : 0;
    const loose = j === 4 ? Math.sin(u * 26 + pick(70) * 6) * 0.03 : 0;
    return w.vertex((u - 0.5) * 2 * (hw + 0.06), y - sag + loose * 0.5, z + loose, 0, j < 3 ? 0.95 : 0.3, j < 3 ? 0.25 : 0.95, u * 2.7, y + z);
  };
  w.stream('foliage');
  for (let i = 0; i < n; i++) {
    w.surface(Mat.tarp, i % 2 ? color : stripe, { wear: 0.8 });
    const id = rows.map((_, j) => [at(i, j), at(i + 1, j)] as const);
    for (let j = 0; j + 1 < rows.length; j++) {
      w.tri(id[j + 1]![0], id[j + 1]![1], id[j]![1]);
      w.tri(id[j + 1]![0], id[j]![1], id[j]![0]);
    }
  }
}

/** Tarpaulin over four bamboo poles, heavy with rain in the middle. */
const leanTo: Frame = {
  get trades() {
    return [produce, plants, fish, books, tea];
  },
  draw(w, cloth, pick) {
    const [hw, deep, back, front] = [1.4, 1.4, 3.02, HEAD + 0.12 + pick(21) * 0.12];
    w.stream('detail').surface(Mat.timber, 0x8f7f55, { wear: 0.8 });
    const poles = [-hw + pick(22) * 0.2, hw - pick(23) * 0.2] as const;
    for (const [i, x] of poles.entries()) w.tube([[x + (pick(24 + i) - 0.5) * 0.08, 0, 1.68], [x, front + 0.12, 1.66]], 0.026, 6);
    for (const x of [-hw, hw]) w.tube([[x, 0, -0.1], [x, back + 0.1, -0.2]], 0.026, 6);
    const [n, m] = [10, 6];
    const at = (i: number, j: number) => {
      const [u, v] = [i / n, j / m];
      const belly = Math.sin(u * Math.PI) * Math.sin(v * Math.PI) * 0.22 + Math.sin(u * 13 + v * 4) * 0.012;
      const edge = j === m ? Math.sin(u * Math.PI) * 0.1 : 0;
      return [(u - 0.5) * 2 * (hw + 0.1) * (1 - 0.05 * Math.sin(v * Math.PI)), back + (front - back) * v - belly - edge, -0.25 + 1.91 * v] as const;
    };
    w.stream('foliage').surface(Mat.tarp, cloth, { wear: 0.9 });
    const id = Array.from({ length: m + 1 }, (_, j) =>
      Array.from({ length: n + 1 }, (_, i) => {
        const [x, y, z] = at(i, j);
        return w.vertex(x, y, z, 0, 0.94, 0.34, x, z);
      }),
    );
    for (let j = 0; j < m; j++)
      for (let i = 0; i < n; i++) {
        w.tri(id[j + 1]![i]!, id[j + 1]![i + 1]!, id[j]![i + 1]!);
        w.tri(id[j + 1]![i]!, id[j]![i + 1]!, id[j]![i]!);
      }
    w.stream('detail').surface(Mat.fabric, 0xa8a090, { wear: 0.6 });
    for (const [i, x] of poles.entries()) w.tube([at(i ? n : 0, m), [x, front + 0.08, 1.67]], 0.007, 4).tube([[x + 0.03, front + 0.1, 1.68], [x + 0.034, front - 0.32, 1.69]], 0.006, 4);
    const top = 0.7;
    // Doors and boards laid over crates.
    w.surface(Mat.paintedWood, 0x6a7a72, { wear: 1 }).box(-hw + 0.1, top - 0.045, deep - 0.8, hw - 0.1, top, deep - 0.05, '');
    for (const x of [-hw + 0.45, hw - 0.45]) w.prop('crate_wood', x, 0, deep - 0.42, { yaw: Math.PI / 2, seed: pick(26), wear: 0.8 }).prop('crate_wood', x, 0.33, deep - 0.42, { yaw: Math.PI / 2, seed: pick(27), wear: 0.8 });
    bulbs(w, [-0.35, 0.7], front, 1.2, pick, 430);
    return { hw: hw - 0.12, top, deep };
  },
};

/** Table under a big parasol. */
const parasol: Frame = {
  get trades() {
    return [plants, books, tea, gadgets, produce];
  },
  draw(w, cloth, pick, side) {
    const [hw, deep, top] = [1.05, 1.35, 0.8];
    parasolOver(w, 0.1, 0.75, pick(20), cloth, pick(21) < 0.5 ? 0xb8b0a0 : cloth);
    trestle(w, hw, top, deep, cloth, pick(24));
    w.stream('detail').prop('stool_wood', -0.6, 0, 0.3, { yaw: pick(22) * 6, seed: pick(22) });
    // Clamp lamp on the shaft.
    w.prop('flood_light_wall', 0.1, 1.72, 0.82, { glow: 1, seed: pick(23) });
    w.light('spot', 0.1, 1.68, 1.05, { color: HALOGEN, power: 420, angle: 1.25, w: 0.3, shadow: 1, dir: [0, -0.85, 0.5] });
    crates(w, side, hw, pick);
    return { hw, top, deep };
  },
};

/** Wooden cart on two wheels with a roof of its own, stools along the front. */
const handcart: Frame = {
  get trades() {
    return [noodles, skewers, tea];
  },
  draw(w, cloth, pick) {
    const [hw, deep, top, eave] = [1.05, 1.25, 0.92, HEAD + 0.05];
    const wood = [0x6a4a34, 0x54443a, 0x7a3a2c][Math.floor(pick(20) * 3)]!;
    w.stream('detail').surface(Mat.wood, wood, { wear: 0.8 }).box(-hw, 0.32, deep - 0.8, hw, top, deep - 0.12, '').box(-hw - 0.06, top, deep - 0.86, hw + 0.06, top + 0.035, deep, '');
    w.surface(Mat.timber, wood, { wear: 0.8 });
    for (const x of [-hw + 0.04, hw - 0.04]) for (const z of [deep - 0.78, deep - 0.14]) w.box(x - 0.03, top, z - 0.03, x + 0.03, eave + 0.1, z + 0.03, 'tb');
    // Shafts to pull it by, and a prop under them.
    for (const z of [deep - 0.7, deep - 0.22]) w.box(-hw - 0.75, 0.62, z - 0.025, -hw, 0.67, z + 0.025, '');
    w.box(-hw - 0.45, 0, deep - 0.48, -hw - 0.39, 0.62, deep - 0.42, 'tb');
    for (const z of [deep - 0.9, deep - 0.04]) {
      const [cx, cy, R] = [0.25, 0.36, 0.36];
      const rim = Array.from({ length: 17 }, (_, i) => [cx + Math.cos((i / 16) * 6.2832) * R, cy + Math.sin((i / 16) * 6.2832) * R, z] as const);
      w.surface(Mat.rust, 0x5a4a40, { wear: 0.9 }).tube(rim, 0.022, 5);
      w.surface(Mat.timber, 0x7a6850);
      for (let i = 0; i < 4; i++) w.tube([rim[i * 2]!, rim[i * 2 + 8]!], 0.014, 4);
    }
    // Hipped tin roof.
    const [a, b, y0, y1] = [hw + 0.2, 0.62, eave, eave + 0.42];
    const m = deep - 0.46;
    w.surface(pick(21) < 0.5 ? Mat.rustCorrugated : Mat.wood, pick(21) < 0.5 ? 0x8a6a58 : 0x4a3a30, { wear: 0.9 });
    w.quad([-a, y0, m + b], [a, y0, m + b], [a - 0.35, y1, m], [-a + 0.35, y1, m]).quad([a, y0, m - b], [-a, y0, m - b], [-a + 0.35, y1, m], [a - 0.35, y1, m]);
    w.quad([a, y0, m + b], [a, y0, m - b], [a - 0.35, y1, m], [a - 0.35, y1, m]).quad([-a, y0, m - b], [-a, y0, m + b], [-a + 0.35, y1, m], [-a + 0.35, y1, m]);
    w.surface(Mat.timber, wood).box(-a, y0 - 0.05, m - b, a, y0 + 0.004, m + b, '');
    noren(w, -hw + 0.02, hw - 0.02, eave - 0.06, 0.5, deep - 0.02, pick(22));
    for (const x of pick(23) < 0.5 ? [hw + 0.1] : [-hw - 0.1, hw + 0.1]) lantern(w, x, eave - 0.05, deep + 0.02, 0.15, 0.44, 0xe04a2c, 2);
    w.stream('detail').prop('bulb_bare', 0, eave - 0.08, m, { glow: 1.1, seed: pick(24) });
    w.light('spot', 0, eave - 0.45, m, { color: TUNGSTEN, power: 380, angle: 1.3, w: 0.8, shadow: 1 });
    const seats = pick(25) < 0.5 ? [-0.7, 0, 0.7] : [-0.45, 0.5];
    for (const [i, x] of seats.entries()) {
      w.stream('detail').prop(cloth % 2 ? 'stool_wood' : 'stool_painted', x, 0, deep + 0.34, { yaw: pick(26 + i) * 6, seed: pick(26 + i), wear: 0.8 });
      w.anchor('seat', x, 0.45, deep + 0.34);
    }
    w.prop('bucket', hw + 0.35, 0, deep - 0.4, { yaw: pick(29) * 6, seed: pick(29), scale: 0.8 });
    return { hw: hw - 0.08, top: top + 0.035, deep: deep + 0.02 };
  },
};

const BOARDS = [1.15, 1.5, 1.85] as const;
/** Tin booth with its front let up on stays, goods to the ceiling. */
const kiosk: Frame = {
  get trades() {
    return [gadgets, tea, produce, books];
  },
  draw(w, cloth, pick) {
    const [hw, deep, high, top] = [1.2, 1.2, HEAD + 0.22, 0.95];
    const skin = pick(20) < 0.5 ? Mat.corrugated : Mat.paintedWood;
    w.stream('core').surface(skin, cloth, { wear: 0.9 });
    w.box(-hw, 0, 0, -hw + 0.04, high, deep, '').box(hw - 0.04, 0, 0, hw, high, deep, '').box(-hw, 0, 0, hw, high, 0.04, '').box(-hw + 0.04, 0, deep - 0.04, hw - 0.04, top - 0.03, deep, '');
    w.surface(Mat.galvanised, 0x8b9092, { wear: 0.9 }).box(-hw - 0.08, high, -0.05, hw + 0.08, high + 0.05, deep + 0.1, '');
    w.stream('detail').surface(Mat.plywood, 0x9a8466, { wear: 0.8 }).box(-hw, top - 0.03, deep - 0.55, hw, top, deep + 0.12, '');
    w.push().translate(0, high - 0.02, deep + 0.02).rotate('x', -1.4).surface(skin, cloth, { wear: 0.9 }).box(-hw + 0.02, -1, -0.02, hw - 0.02, 0, 0.015, '').pop();
    w.surface(Mat.galvanised, 0x8b9092);
    for (const x of [-hw + 0.1, hw - 0.1]) w.tube([[x, high - 0.5, deep], [x, high - 0.11, deep + 0.46]], 0.009, 5);
    w.surface(Mat.timber, 0x4a3a2c, { wear: 0.6 });
    for (const y of BOARDS) w.box(-hw + 0.04, y - 0.025, 0.04, hw - 0.04, y, SHELF, 'klr');
    w.stream('core').surface(Mat.neon, FLUORESCENT, { glow: 0.55 }).tube([[-0.6, high - 0.08, 0.75], [0.6, high - 0.08, 0.75]], 0.016, 6);
    w.light('tube', 0, high - 0.12, 0.8, { color: FLUORESCENT, power: nits(0.55) * 3, along: [1, 0, 0], w: 1.2, h: 0.06, shadow: 0.8, mode: pick(21) < 0.12 ? 4 : 1 });
    wallSign(w, 'wide', pick(6), 0, high + 0.06, 0.44, 2, PARTY[Math.floor(pick(2) * 5)]!, 0.36, deep + 0.08);
    w.decal('stickers', -hw + 0.1, 0.3, -hw + 0.7, 0.8, deep + 0.002, { seed: pick(22) });
    // Its sides have been a notice board for years; the meter hangs on one of them.
    for (const e of [-1, 1]) {
      w.push().translate(e * (hw + 0.004), 0, deep / 2).rotate('y', (e * Math.PI) / 2);
      w.decal('flyers', -0.55, 0.9 + pick(27 + e) * 0.3, 0.05, 1.7 + pick(30 + e) * 0.3, 0.004, { seed: pick(31 + e) }).decal('grime', -0.65, 0, 0.65, 0.7, 0.003, { seed: pick(33 + e) });
      if (e > 0) w.stream('detail').surface(Mat.metal, 0x8f9694, { wear: 0.8 }).box(0.22, 1.2, 0, 0.5, 1.62, 0.14, 'k').surface(Mat.galvanised, 0x7d8180, { wear: 0.9 }).tube([[0.36, 1.62, 0.05], [0.36, high - 0.06, 0.05]], 0.016, 5).stream('core');
      w.pop();
    }
    return { hw: hw - 0.1, top, deep: deep + 0.14, shelves: BOARDS };
  },
};

/** Goods laid out on a sheet on the ground, the seller on a low stool behind. */
const sheet: Frame = {
  get trades() {
    return [books, gadgets, plants];
  },
  draw(w, cloth, pick, side) {
    const [hw, deep] = [1.25, 1.35];
    w.stream('detail').surface(Mat.tarp, cloth, { wear: 0.8 });
    const n = 8;
    for (let i = 0; i < n; i++) {
      const [a, b] = [i, i + 1].map((j) => -hw + (2 * hw * j) / n);
      const lift = (j: number) => 0.012 + Math.abs(Math.sin(j * 2.1 + pick(20) * 6)) * 0.02;
      w.quad([a!, lift(i), deep], [b!, lift(i + 1), deep], [b!, lift(i + 1) + 0.01, 0.55], [a!, lift(i) + 0.01, 0.55]);
    }
    w.prop('stool_wood', 0.2, 0, 0.25, { yaw: pick(21) * 6, seed: pick(21) }).prop('umbrella', -hw + 0.1, 0, 0.3, { yaw: pick(22) * 6, seed: pick(22), tint: [0x7a3a34, 0x33485a, 0xb8b0a0][Math.floor(pick(22) * 3)]! });
    w.prop('flood_light_stand', hw - 0.1, 0, 0.35, { yaw: -0.5, glow: 1, seed: pick(23), scale: 0.95 });
    w.light('spot', hw - 0.15, 1.6, 0.5, { color: HALOGEN, power: 420, angle: 1.1, w: 0.25, shadow: 1, dir: [-0.5, -0.75, 0.45] });
    if (pick(24) < 0.6) crates(w, side, hw, pick);
    return { hw: hw - 0.08, top: 0.035, deep };
  },
};

/** Lays a trade's goods out on the counter; `u` scales it to the width of the stall. */
type Trade = (w: MeshWriter, top: number, deep: number, pick: Pick, u: number) => void;

const produce: Trade = (w, top, deep, pick, u) => {
  const goods = ['fruit_pears', 'fruit_lychees', 'veg_onions', 'veg_sweet_potatoes', 'bananas'] as const;
  // On a green liner; `i`: neighbours sell different things.
  const first = Math.floor(pick(19) * 5);
  const heap = (i: number, y: number, x = 0, z = 0) => {
    const kind = goods[(first + i * 2) % 5]!;
    w.surface(Mat.fabric, 0x3f6648, { wear: 0.5 }).box(x - 0.2, y - 0.02, z - 0.155, x + 0.2, y + 0.012, z + 0.155, 'b');
    w.prop(kind, x, y, z, { seed: pick(i + 20), scale: kind === 'bananas' ? 0.98 : 1.27 });
  };
  w.stream('detail');
  for (let i = 0; i < 5; i++) {
    const x = (-1.08 + i * 0.54) * u;
    w.push().translate(x, top + 0.06, deep - 0.36).rotate('x', 0.26);
    w.prop(i % 2 ? 'crate_plastic_yellow' : 'basket', 0, -0.06, 0, { scale: i % 2 ? 0.95 : 1.25, seed: pick(i + 10), wear: 0.7 });
    heap(i, i % 2 ? 0.12 : 0.02);
    w.pop();
  }
  w.prop('crate_plastic_red', -0.9 * u, 0, deep + 0.12, { yaw: 0.1, seed: pick(12) }).prop('crate_plastic_yellow', 0.2, 0, deep + 0.14, { yaw: -0.05, seed: pick(13) });
  heap(6, 0.14, 0.2, deep + 0.14);
  for (const [i, x] of [-0.8, 0.28, 0.82].entries()) price(w, x * u, top, deep - 0.115, pick(40 + i), 'food', 0.09);
};

const noodles: Trade = (w, top, deep, pick, u) => {
  // Let into the counter, the hose at the back.
  const wok = top - 0.62;
  w.stream('detail').prop('wok_burner', -0.85 * u, wok, deep - 0.42, { yaw: Math.PI, seed: pick(10), wear: 0.8 });
  if (top < 0.9) w.surface(Mat.timber, 0x6a5a46, { wear: 0.9 }).box(-0.85 * u - 0.3, 0, deep - 0.7, -0.85 * u + 0.3, wok, deep - 0.16, 'b');
  w.prop('steamer', -0.26 * u, top, deep - 0.42, { yaw: pick(11) * 6, seed: pick(11) });
  if (pick(20) < 0.5) w.prop('steamer', 0.2 * u, top, deep - 0.46, { yaw: pick(12) * 6, seed: pick(12), scale: 0.85 });
  else dish(w, 0.17 * u, top, deep - 0.16, 0.42, pick(21));
  w.prop('pot_brass', 0.55 * u, top, deep - 0.44, { seed: pick(13), wear: 0.7 });
  for (let i = 0; i < 4; i++) w.prop('bowl_noodle', (0.85 + (i % 2) * 0.2) * u, top + (i > 1 ? 0.045 : 0), deep - 0.3, { seed: pick(14 + i) });
  w.prop('bottle_dark', 1.2 * u, top, deep - 0.6, { seed: pick(18) }).prop('bottle_green', 1.1 * u, top, deep - 0.62, { seed: pick(19) });
  w.anchor('steam', -0.85 * u, wok + 0.82, deep - 0.42, 0.7, 0xffe8d0).anchor('steam', -0.2, top + 0.38, deep - 0.42, 0.4, 0xffe8d0);
  w.light('point', -0.85 * u, wok + 0.72, deep - 0.4, { color: 0xff8a44, power: 12, w: 0.3, mode: 2 });
};

const fish: Trade = (w, top, deep, pick, u) => {
  const first = pick(9);
  for (let i = 0; i < 4; i++) {
    w.push().translate((-0.98 + i * 0.65) * u, top + 0.03, deep - 0.16).rotate('x', 0.16);
    catchBox(w, 0, 0, 0, 0.62 * u, 0.44, first + i * 0.255);
    if (pick(i + 50) < 0.7) price(w, (pick(i + 54) - 0.5) * 0.3, 0.06, -0.03, pick(i + 58), 'food', 0.09);
    w.pop();
  }
  w.stream('detail');
  for (let i = 0; i < 2; i++) w.prop('styrofoam_box', -0.7 + i * 0.8, 0, deep + 0.16, { yaw: (pick(30 + i) - 0.5) * 0.3, seed: pick(30 + i), wear: 0.6 });
};

/** Part of a display: `wide` metres of counter from x, its front edge at z. */
interface Display {
  wide: number;
  lay(w: MeshWriter, x: number, y: number, z: number, pick: Pick): void;
}
/** Fills the counter with displays, each of them once. */
function displays(w: MeshWriter, all: readonly Display[], top: number, deep: number, pick: Pick, u: number): void {
  const end = 1.32 * u;
  const order = all.map((d, i) => ({ ...d, turn: pick(100 + i) })).sort((a, b) => a.turn - b.turn);
  let [taken, n] = [0, 0];
  while (n < order.length && taken + order[n]!.wide <= 2 * end) taken += order[n++]!.wide;
  const gap = (2 * end - taken) / n;
  let x = -end + gap / 2;
  for (const [i, d] of order.slice(0, n).entries()) {
    d.lay(w, x, top, deep - 0.11, (k) => pick(k + 110 + i * 31));
    x += d.wide + gap;
  }
}

/** What grows in one of the larger clay pots, and its size. */
const POTTED = [['fern', 0.74], ['calathea', 0.62], ['anthurium_small', 0.6]] as const;
/** Leaves, then flowers. */
const SPRIGS = [0x69944f, 0x5a8954, 0x74944f, 0xb8566a, 0xc99a4a, 0xc8bcc0, 0x8d6fae, 0xb84a3a] as const;
const PLANTS: readonly Display[] = [
  {
    wide: 0.66,
    lay(w, x, y, z, pick) {
      w.stream('detail').surface(Mat.plywood, 0x8f7a5a, { wear: 0.8 }).box(x, y, z - 0.46, x + 0.66, y + 0.11, z - 0.23, 'bk');
      for (let i = 0; i < 5; i++) {
        const [q, back] = [pick(i), i > 2];
        w.prop('potted_plant_small', x + 0.09 + (back ? (i - 3) * 1.4 + 0.7 : i * 1.35) * 0.18, y + (back ? 0.11 : 0), z - (back ? 0.34 : 0.12) - q * 0.03, { yaw: q * 6, seed: q, scale: 0.72 + ((q * 7) % 1) * 0.36 });
      }
    },
  },
  {
    // Seedlings by the tray.
    wide: 0.42,
    lay(w, x, y, z, pick) {
      for (let i = 0; i < 2; i++) {
        const back = z - 0.03 - i * 0.29;
        w.stream('detail').surface(Mat.plastic, 0x1f2224, { wear: 0.6 });
        openBox(w, x + 0.01, y, back, 0.4, 0.27, 0.06, 0.006);
        w.surface(Mat.soil, 0x4a3a2c).box(x + 0.016, y, back - 0.264, x + 0.404, y + 0.045, back - 0.006, 'bklrf');
        for (let k = 0; k < 8; k++) sprig(w, i ? 'blossom' : 'cluster', x + 0.066 + (k % 4) * 0.096, y + 0.04, back - (k > 3 ? 0.2 : 0.075), pick(k + i * 8), 0.1 + pick(k + 20) * 0.05, SPRIGS[(i * 3 + Math.floor(pick(i + 30) * 3)) % 6]!);
      }
      price(w, x + 0.3, y + 0.05, z - 0.02, pick(9), 'any', 0.08);
    },
  },
  {
    // Cut flowers, a colour to a tin.
    wide: 0.6,
    lay(w, x, y, z, pick) {
      for (let i = 0; i < 5; i++) {
        const [cx, cz, r, high] = [x + 0.1 + (i > 2 ? i - 2.5 : i) * 0.2, z - (i > 2 ? 0.34 : 0.11), 0.06 + pick(i) * 0.015, 0.16 + (i > 2 ? 0.08 : 0)];
        w.stream('detail').surface(Mat.galvanised, 0x9aa0a2, { wear: 0.6 }).cylinder(cx, y, cz, y + high, r * 0.8, r, 12, 'none').surface(Mat.soil, 0x2a2c24).cylinder(cx, y, cz, y + high - 0.02, r * 0.75, r * 0.95, 8, 'top');
        const color = SPRIGS[3 + Math.floor(((pick(9) + i * 0.29) % 1) * 5)]!;
        for (let k = 0; k < 4; k++) sprig(w, k ? 'blossom' : 'cluster', cx + Math.cos(k * 2.1) * r * 0.6, y + high - 0.05, cz + Math.sin(k * 2.1) * r * 0.6, pick(k + i * 4 + 10), 0.2 + pick(k + i) * 0.06, k ? color : SPRIGS[0]);
      }
      price(w, x + 0.3, y, z - 0.03, pick(8));
    },
  },
  ...POTTED.map(
    ([plant, scale]): Display => ({
      wide: 0.44,
      lay(w, x, y, z, pick) {
        const soil = clayPot(w, x + 0.22, y, z - 0.24, 0.2 + pick(0) * 0.05, [0x9a5f42, 0xa8a49a, 0x5f6a68][Math.floor(pick(1) * 3)]!);
        w.stream('detail').prop(plant, x + 0.22, soil - 0.01, z - 0.24, { yaw: pick(2) * 6, seed: pick(2), scale });
        if (pick(3) < 0.6) price(w, x + 0.24, y + 0.02, z - 0.06, pick(4));
      },
    }),
  ),
];
/** Pots on the counter, the bigger ones on the ground in front. */
const plants: Trade = (w, top, deep, pick, u) => {
  displays(w, PLANTS, top, deep, pick, u);
  const first = Math.floor(pick(24) * 4);
  for (let i = 0; i < 2; i++) w.stream('detail').prop((['potted_plant_broad', 'planter_box', 'pachira_small', 'potted_plant_tall'] as const)[(i + first) % 4]!, (-0.8 + i * 1.3) * u, 0, deep + 0.2, { yaw: (first + i) % 4 === 1 ? (pick(i + 20) - 0.5) * 0.2 : pick(i + 20) * 6, scale: 0.8, seed: pick(i + 20) });
};

const GADGETS: readonly Display[] = [
  { wide: 0.48, lay: (w, x, y, z, pick) => void w.stream('detail').prop('tv_crt', x + 0.24, y, z - 0.24, { yaw: (pick(0) - 0.5) * 0.5, glow: 0.7, mode: 2, seed: pick(1) }).light('point', x + 0.24, y + 0.25, z + 0.1, { color: 0x9fc4ff, power: 14, w: 0.3, mode: 2 }) },
  { wide: 0.5, lay: (w, x, y, z, pick) => phones(w, x + 0.25, y, z, pick, 0, [0x2a2c34, 0x5a1c22, 0x1f3a34][Math.floor(pick(12) * 3)]!) },
  {
    wide: 0.44,
    lay(w, x, y, z, pick) {
      for (let i = 0; i < 2; i++) {
        if (i) w.stream('detail').surface(Mat.plywood, 0x8f7a5a, { wear: 0.8 }).box(x + 0.01, y, z - 0.62, x + 0.43, y + 0.09, z - 0.32, 'bk');
        tray(w, x + 0.22, y + (i ? 0.092 : 0.002), z - 0.01 - i * 0.31, pick(i), [0x2f5a7a, 0x8a3a2c, 0x3a3c40, 0x6a6f58][Math.floor(pick(i + 4) * 4)]!);
      }
      // Cable by the metre.
      const r = 0.07 + pick(6) * 0.02;
      for (let i = 0; i < 3; i++) w.surface(Mat.rubber, [0x17181a, 0xb8541c, 0xc8c4b8][Math.floor(pick(7) * 3)]!).tube(Array.from({ length: 13 }, (_, k) => [x + 0.13 + Math.cos(k * 0.5236) * (r - i * 0.006), y + 0.148 + i * 0.009, z - 0.46 + Math.sin(k * 0.5236) * r] as const), 0.0055, 4);
      price(w, x + 0.34, y + 0.06, z - 0.02, pick(8), 'used');
    },
  },
  {
    wide: 0.46,
    lay(w, x, y, z, pick) {
      const p = from(CARTONS.slice(0, 4), pick(3));
      const [half, high] = [p.size[0]! / 2, p.size[1]!];
      w.stream('detail').surface(Mat.plastic, p.color, { wear: 0.3 }).box(x + 0.23 - half, y, z - 0.6, x + 0.23 + half, y + high, z - 0.36, 'bk').print(p, x + 0.23 - half, y, x + 0.23 + half, y + high, z - 0.36);
      w.prop('boombox', x + 0.23, y + high, z - 0.47, { yaw: (pick(1) - 0.5) * 0.3, scale: 0.75, seed: pick(1), wear: 0.6 });
      w.prop('radio_transceiver', x + 0.21, y, z - 0.19, { yaw: (pick(2) - 0.5) * 0.4, seed: pick(2), wear: 0.6 });
    },
  },
  {
    wide: 0.46,
    lay(w, x, y, z, pick) {
      w.stream('detail').prop('laptop', x + 0.2, y, z - 0.42, { yaw: (pick(1) - 0.5) * 0.5, scale: 0.85, seed: pick(1), wear: 0.6 });
      w.prop('film_camera', x + 0.1, y, z - 0.13, { yaw: pick(2) * 2 - 1, seed: pick(2) }).prop('alarm_clock', x + 0.25, y, z - 0.12, { yaw: pick(3) - 0.5, seed: pick(3) }).prop('cassette_player', x + 0.39, y, z - 0.1, { yaw: pick(4) - 0.5, seed: pick(4) });
      price(w, x + 0.18, y, z - 0.03, pick(5), 'used');
    },
  },
  {
    wide: 0.46,
    lay(w, x, y, z, pick) {
      w.stream('detail').prop('game_console', x + 0.2, y, z - 0.4, { yaw: (pick(1) - 0.5) * 0.5, seed: pick(1), wear: 0.6 }).prop('gamepad', x + 0.2, y, z - 0.2, { yaw: pick(2) - 0.5, seed: pick(2) });
      w.prop('multimeter', x + 0.36, y, z - 0.15, { yaw: pick(3) - 0.5, scale: 0.8, seed: pick(3), wear: 0.6 });
    },
  },
  { wide: 0.62, lay: (w, x, y, z, pick) => void (w.stream('detail').prop(pick(0) < 0.5 ? 'microwave' : 'tv_wood', x + 0.31, y, z - 0.3, { yaw: (pick(1) - 0.5) * 0.4, seed: pick(2), wear: 0.7 }), price(w, x + 0.3, y, z - 0.03, pick(3), 'used')) },
  {
    wide: 0.5,
    lay(w, x, y, z, pick) {
      packedShelf(w, x, x + 0.5, y, 0.17, z - 0.06, 0.2, pick, SPARES);
      w.stream('detail').surface(Mat.plywood, 0x8f7a5a, { wear: 0.8 }).box(x, y, z - 0.6, x + 0.5, y + 0.15, z - 0.3, 'bk');
      packedShelf(w, x, x + 0.5, y + 0.15, 0.26, z - 0.32, 0.24, (k) => pick(k + 40), [...SPARES, ...CARTONS]);
    },
  },
];
/** Second-hand electronics and parts to repair them with. */
const gadgets: Trade = (w, top, deep, pick, u) => {
  displays(w, GADGETS, top, deep, pick, u);
  if (top < 0.3) return;
  w.stream('detail').prop('container_plastic', -0.6, 0, deep + 0.2, { yaw: 1.5, seed: pick(15) }).prop('cardboard_box', 0.4, 0, deep + 0.18, { yaw: 0.3, seed: pick(16), wear: 0.8 });
};

/** Charcoal in a steel trough, skewers across it. */
const skewers: Trade = (w, top, deep, pick, u) => {
  const [a, b, z] = [-0.95 * u, 0.25 * u, deep - 0.4];
  w.stream('detail').surface(Mat.rust, 0x4a4440, { wear: 0.9 });
  openBox(w, a, top + 0.045, z + 0.13, b - a, 0.26, 0.115, 0.008);
  for (const x of [a + 0.05, b - 0.05]) for (const e of [-0.1, 0.1]) w.box(x - 0.012, top, z + e - 0.012, x + 0.012, top + 0.05, z + e + 0.012, 'tb');
  w.stream('core').surface(Mat.neon, 0xff5a1c, { glow: 0.2 }).quad([a + 0.02, top + 0.1, z + 0.12], [b - 0.02, top + 0.1, z + 0.12], [b - 0.02, top + 0.1, z - 0.12], [a + 0.02, top + 0.1, z - 0.12]);
  w.stream('detail');
  const n = Math.round((b - a) / 0.07);
  for (let i = 0; i < n; i++) {
    const [x, q] = [a + 0.05 + ((b - a - 0.1) * i) / (n - 1), pick(10 + i)];
    if (q < 0.1) continue;
    w.push().translate(x, top + 0.178, z + 0.24).rotate('y', (q - 0.5) * 0.12).rotate('x', -Math.PI / 2);
    w.surface(Mat.timber, 0xb09a70).tube([[0, 0, 0], [0, 0.4, 0]], 0.0035, 3);
    // Three or four pieces with the stick showing between them.
    const pieces = q < 0.55 ? 4 : 3;
    const long = 0.23 / pieces;
    w.surface(Mat.leather, [0x6a3018, 0x8f5a26, 0x7a3f1c][i % 3]!, { wear: 0.4 });
    w.lathe(0, 0, Array.from({ length: pieces }, (_, k) => {
      const [y, r] = [0.13 + k * long, 0.015 + ((q * (13 + k * 7)) % 1) * 0.009];
      return [[0.004, y], [r, y + long * 0.22], [r * 0.92, y + long * 0.75], [0.004, y + long * 0.97]] as const;
    }).flat(), 6);
    w.pop();
  }
  for (let i = 0; i < 2; i++) dish(w, 0.62 * u, top + i * 0.075, z + 0.25 - i * 0.31, 0.44, pick(30) + i * 0.38);
  price(w, 0.5 * u, top, z + 0.275, pick(31), 'food');
  w.stream('detail').surface(Mat.plywood, 0x7a6448, { wear: 0.8 }).box(0.62 * u - 0.22, top, z - 0.36, 0.62 * u + 0.22, top + 0.074, z - 0.07, 'bk');
  w.prop('bottle_dark', 0.96 * u, top, z - 0.1, { seed: pick(32) }).prop('bottle_green', 1.02 * u, top, z - 0.02, { seed: pick(33) });
  w.anchor('smoke', (a + b) / 2, top + 0.3, z, 0.7, 0xd8c8b8);
  w.light('point', (a + b) / 2, top + 0.35, z + 0.1, { color: 0xff7a34, power: 34, w: 0.7, mode: 2 });
};

const TEAS: readonly Display[] = [
  {
    wide: 0.72,
    lay(w, x, y, z, pick) {
      w.stream('detail').prop('pot_brass', x + 0.17, y, z - 0.34, { yaw: pick(0) * 6, seed: pick(0), wear: 0.6 }).prop('teapot', x + 0.5, y, z - 0.42, { yaw: pick(1) * 6, seed: pick(1) });
      for (let i = 0; i < 5; i++) w.prop('teacup', x + 0.36 + (i % 3) * 0.13, y, z - 0.1 - Math.floor(i / 3) * 0.13, { yaw: pick(2 + i) * 6, seed: pick(2 + i) });
      w.anchor('steam', x + 0.17, y + 0.36, z - 0.34, 0.28, 0xf4ece0);
      price(w, x + 0.14, y, z - 0.04, pick(9));
    },
  },
  {
    wide: 0.62,
    lay(w, x, y, z, pick) {
      for (let j = 0; j < 2; j++) {
        if (j) w.stream('detail').surface(Mat.timber, 0x6a4a34, { wear: 0.6 }).box(x, y, z - 0.44, x + 0.62, y + 0.1, z - 0.24, 'bk');
        for (let i = 0; i < 5; i++) {
          const q = pick(i + j * 5);
          tin(w, from(TEA, q * 5.3), x + 0.07 + i * 0.12, y + j * 0.1, z - 0.1 - j * 0.23, 0.045 + q * 0.01, 0.13 + ((q * 7) % 1) * 0.07);
        }
      }
    },
  },
  {
    wide: 0.5,
    lay(w, x, y, z, pick) {
      for (let j = 0; j < 3; j++) {
        if (j) w.stream('detail').surface(Mat.timber, 0x6a4a34, { wear: 0.6 }).box(x, y, z - 0.1 - j * 0.14, x + 0.5, y + j * 0.1, z - j * 0.14 + 0.02, 'bk');
        packedShelf(w, x, x + 0.5, y + j * 0.1, 0.15, z - 0.02 - j * 0.14, 0.11, (k) => pick(k + j * 20), TEA);
      }
      price(w, x + 0.4, y, z + 0.005, pick(5));
    },
  },
  { wide: 0.42, lay: (w, x, y, z, pick) => void w.stream('detail').prop('basket_round', x + 0.2, y, z - 0.16, { yaw: pick(0) - 0.5, seed: pick(0) }).prop('thermos', x + 0.12, y, z - 0.42, { yaw: pick(1) - 0.5, seed: pick(1) }).prop('jug', x + 0.3, y, z - 0.44, { yaw: pick(2) * 6, seed: pick(2) }) },
  { wide: 0.56, lay: (w, x, y, z, pick) => void (w.stream('detail').prop('tea_set', x + 0.22, y, z - 0.17, { seed: pick(0) }).prop('kettle_electric', x + 0.25, y, z - 0.5, { yaw: pick(1) - 0.5, seed: pick(1), wear: 0.6 }), price(w, x + 0.48, y, z - 0.44, pick(2))) },
];
/** Tea by the cup, by the tin and by the box. */
const tea: Trade = (w, top, deep, pick, u) => displays(w, TEAS, top, deep, pick, u);

const BOOKS: readonly Display[] = [
  {
    wide: 0.54,
    lay(w, x, y, z, pick) {
      spineBox(w, x, y, z, 0.52, pick, 0);
      w.stream('detail').surface(Mat.plywood, 0x7a6448, { wear: 0.8 }).box(x, y, z - 0.5, x + 0.52, y + 0.09, z - 0.24, 'bk');
      spineBox(w, x + 0.01, y + 0.09, z - 0.25, 0.5, pick, 14, 0x6f5a40);
      price(w, x + 0.12 + pick(28) * 0.3, y + 0.03, z + 0.024, pick(29), 'book');
    },
  },
  {
    wide: 0.62,
    lay(w, x, y, z, pick) {
      for (let i = 0; i < 6; i++) pile(w, x + 0.12 + (i % 3) * 0.2, y, z - 0.01 - Math.floor(i / 3) * 0.26, (i > 2 ? 0.16 : 0.06) + pick(i) * 0.1, pick(i + 8), i > 2 ? undefined : PAPERBACKS);
    },
  },
  {
    // Magazines on a sloping rack.
    wide: 0.68,
    lay(w, x, y, z, pick) {
      w.stream('detail').surface(Mat.plywood, 0x7a6448, { wear: 0.8 }).box(x, y, z - 0.44, x + 0.68, y + 0.13, z - 0.2, 'bk');
      for (let i = 0; i < 6; i++) faceOut(w, from(PRINTS.magazines, pick(0) + i * 0.29), x + 0.115 + (i % 3) * 0.225, y + (i > 2 ? 0.13 : 0), z - (i > 2 ? 0.24 : 0.03), 0.42, 0.006 + pick(i + 4) * 0.02);
    },
  },
  {
    wide: 0.4,
    lay(w, x, y, z, pick) {
      recordBox(w, x + 0.02, y, z - 0.06, pick(0), 0x8a6a48);
    },
  },
  {
    // The better ones: covers in front of a row between two bricks.
    wide: 0.66,
    lay(w, x, y, z, pick) {
      w.stream('detail').surface(Mat.brick, 0xffffff, { wear: 0.6 }).box(x, y, z - 0.42, x + 0.065, y + 0.2, z - 0.3, 'b').box(x + 0.595, y, z - 0.42, x + 0.66, y + 0.2, z - 0.3, 'b');
      bookRow(w, x + 0.068, x + 0.592, y, 0.34, z - 0.27, pick, LARGE);
      for (let i = 0; i < 4; i++) faceOut(w, from(PRINTS.covers, pick(50) + i * 0.37), x + 0.1 + i * 0.155, y, z - 0.09 - pick(51 + i) * 0.02, 0.5, 0.016);
      price(w, x + 0.33, y, z - 0.01, pick(56), 'book');
    },
  },
];
/** Second-hand paperbacks, magazines and records. */
const books: Trade = (w, top, deep, pick, u) => {
  displays(w, BOOKS, top, deep, pick, u);
  if (top < 0.3) return;
  for (const [i, x] of [-0.62, 0.55].entries()) {
    w.stream('detail').prop('crate_plastic_red', x, 0, deep + 0.2, { yaw: Math.PI / 2, seed: pick(70 + i), wear: 0.8 });
    recordBox(w, x - 0.175, 0.26, deep + 0.38, pick(72 + i), 0x6f5a40);
  }
};

const TRADES: readonly Trade[] = [produce, noodles, fish, plants, gadgets, skewers, tea, books];
const FRAMES: readonly Frame[] = [canvas, leanTo, parasol, handcart, kiosk, sheet];
