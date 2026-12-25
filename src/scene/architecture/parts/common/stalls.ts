import { Mat, type MeshWriter, type PropName } from '../../../../engine';
import { blocked, queue } from './gather';
import { stockedShelves } from './interior';
import { FLUORESCENT, HALOGEN, nits, TUNGSTEN } from './lamps';
import { parasol as parasolOver } from './parasol';
import { lantern, wallSign } from './signage';
import { perDistrict, spread } from './spread';
import { crateStack, noren } from './street';

const PARTY = [0xffb45a, 0xff7a4a, 0xffd9a0, 0xffe0b8, 0xf26a3a] as const;
const CLOTH = [0x8a3a34, 0x35566a, 0x8a7440, 0x5b5f63, 0x3f5a4a, 0xa89a80] as const;
/** Vapor has kept its beach colours. */
const BEACH = [0xb98a84, 0x7fa9a6, 0xc2b49a, 0x8f8aa0, 0xa9b59a, 0xb8a7a0] as const;

type Pick = (k: number) => number;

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

/** Market stall open to +z, its back at z = 0 and its middle at x = 0, with a trader, customers and people waiting. */
export function stall(w: MeshWriter, pitch: Pitch, seed: number): void {
  const pick: Pick = (k) => (seed * (7.3 + k * 3.7) + k * 0.31) % 1;
  const frame = FRAMES[pitch.frame]!;
  const { hw, top, deep } = frame.draw(w, pitch.cloth, pick);
  w.push();
  TRADES[pitch.trade]!(w, top, deep, pick, hw / 1.35);
  w.pop();
  blocked(w, -hw, 0.1, hw, deep);
  w.anchor('stall', 0, 0, 0.42);
  for (const x of [-0.7, 0.05, 0.75]) w.anchor('counter', x * (hw / 1.35), 0, deep + 0.15 + pick(90 + x) * 0.25);
  const side = pick(94) < 0.5 ? -1 : 1;
  queue(w, side * (hw + 0.35), deep + 0.45, 2 + Math.floor(pick(95) * 3), side);
}

/** Half the width of the counter, its height, and how far out it reaches. */
interface Counter {
  hw: number;
  top: number;
  deep: number;
}
interface Frame {
  trades: readonly Trade[];
  draw(w: MeshWriter, cloth: number, pick: Pick): Counter;
}

/** Boards on trestles, a cloth down to the ground in front. */
function trestle(w: MeshWriter, hw: number, top: number, deep: number, cloth: number, seed: number): void {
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
  draw(w, cloth, pick) {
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
    if (pick(8) > 0.4) crateStack(w, hw + 0.4, 0, 0.25, (i) => pick(i + 40));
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
    for (const [i, x] of poles.entries()) w.tube([[x + (pick(24 + i) - 0.5) * 0.3, 0, 1.72], [x, front + 0.12, 1.66]], 0.026, 6);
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
    for (const [i, x] of poles.entries()) w.tube([at(i ? n : 0, m), [x, front + 0.08, 1.67], [x + (i ? 0.25 : -0.25), 0.03, 1.74]], 0.007, 4);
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
  draw(w, cloth, pick) {
    const [hw, deep, top] = [1.05, 1.35, 0.8];
    parasolOver(w, 0.1, 0.75, pick(20), cloth, pick(21) < 0.5 ? 0xb8b0a0 : cloth);
    trestle(w, hw, top, deep, cloth, pick(24));
    w.stream('detail').prop('stool_wood', -0.6, 0, 0.3, { yaw: pick(22) * 6, seed: pick(22) });
    // Clamp lamp on the shaft.
    w.prop('flood_light_wall', 0.1, 1.72, 0.82, { glow: 1, seed: pick(23) });
    w.light('spot', 0.1, 1.68, 1.05, { color: HALOGEN, power: 420, angle: 1.25, w: 0.3, shadow: 1, dir: [0, -0.85, 0.5] });
    crateStack(w, -hw - 0.75, 0, 0.35, (i) => pick(i + 40));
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

/** Tin booth with its front let up on a stay, goods to the ceiling. */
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
    for (const x of [-hw + 0.1, hw - 0.1]) w.tube([[x, top + 0.35, deep], [x, high - 0.15, deep + 0.85]], 0.011, 5);
    stockedShelves(w, -hw + 0.06, hw - 0.06, [1.15, 1.5, 1.85], 0.05, 0.26, (i) => pick(i + 80), [0x8a3a30, 0x3f5a6a, 0xa08a4a, 0x55604a, 0xb8b0a0, 0x6a4a5a]);
    w.stream('core').surface(Mat.neon, FLUORESCENT, { glow: 0.55 }).tube([[-0.6, high - 0.08, 0.75], [0.6, high - 0.08, 0.75]], 0.016, 6);
    w.light('tube', 0, high - 0.12, 0.8, { color: FLUORESCENT, power: nits(0.55) * 3, along: [1, 0, 0], w: 1.2, h: 0.06, shadow: 0.8, mode: pick(21) < 0.12 ? 2 : 1 });
    wallSign(w, 'wide', pick(6), 0, high + 0.06, 0.44, 2, PARTY[Math.floor(pick(2) * 5)]!, 0.36, deep + 0.08);
    w.decal('stickers', -hw + 0.1, 0.3, -hw + 0.7, 0.8, deep + 0.002, { seed: pick(22) });
    // Its sides have been a notice board for years; the meter hangs on one of them.
    for (const e of [-1, 1]) {
      w.push().translate(e * (hw + 0.004), 0, deep / 2).rotate('y', (e * Math.PI) / 2);
      w.decal('flyers', -0.55, 0.9 + pick(27 + e) * 0.3, 0.05, 1.7 + pick(30 + e) * 0.3, 0.004, { seed: pick(31 + e) }).decal('grime', -0.65, 0, 0.65, 0.7, 0.003, { seed: pick(33 + e) });
      if (e > 0) w.stream('detail').surface(Mat.metal, 0x8f9694, { wear: 0.8 }).box(0.22, 1.2, 0, 0.5, 1.62, 0.14, 'k').surface(Mat.galvanised, 0x7d8180, { wear: 0.9 }).tube([[0.36, 1.62, 0.05], [0.36, high - 0.06, 0.05]], 0.016, 5).stream('core');
      w.pop();
    }
    return { hw: hw - 0.1, top, deep: deep + 0.14 };
  },
};

/** Goods laid out on a sheet on the ground, the seller on a low stool behind. */
const sheet: Frame = {
  get trades() {
    return [books, gadgets, plants];
  },
  draw(w, cloth, pick) {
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
    if (pick(24) < 0.6) crateStack(w, -hw - 0.7, 0, 0.3, (i) => pick(i + 40));
    return { hw: hw - 0.08, top: 0.035, deep };
  },
};

/** Lays a trade's goods out on the counter; `u` scales it to the width of the stall. */
type Trade = (w: MeshWriter, top: number, deep: number, pick: Pick, u: number) => void;

const produce: Trade = (w, top, deep, pick, u) => {
  const goods = ['fruit_pears', 'fruit_limes', 'fruit_lychees', 'veg_onions', 'veg_sweet_potatoes'] as const;
  w.stream('detail');
  for (let i = 0; i < 5; i++) {
    const x = (-1.08 + i * 0.54) * u;
    w.push().translate(x, top + 0.06, deep - 0.36).rotate('x', 0.26);
    w.prop(i % 2 ? 'crate_plastic_yellow' : 'basket', 0, -0.06, 0, { scale: i % 2 ? 0.95 : 1.25, seed: pick(i + 10), wear: 0.7 });
    w.prop(goods[Math.floor(pick(i + 20) * 5)]!, 0, i % 2 ? 0.14 : 0.03, 0, { seed: pick(i + 30) });
    w.pop();
  }
  w.prop('crate_plastic_red', -0.9 * u, 0, deep + 0.12, { yaw: 0.1, seed: pick(12) }).prop('crate_plastic_yellow', 0.2, 0, deep + 0.14, { yaw: -0.05, seed: pick(13) });
  w.prop(goods[Math.floor(pick(14) * 5)]!, 0.2, 0.2, deep + 0.14, { seed: pick(14) });
};

const noodles: Trade = (w, top, deep, pick, u) => {
  w.stream('detail').prop('wok_burner', -0.85 * u, 0.12, deep - 0.42, { seed: pick(10), wear: 0.8 });
  w.prop('steamer', -0.2, top, deep - 0.42, { yaw: pick(11) * 6, seed: pick(11) }).prop('steamer', 0.2, top, deep - 0.46, { yaw: pick(12) * 6, seed: pick(12), scale: 0.85 });
  w.prop('pot_brass', 0.55 * u, top, deep - 0.44, { seed: pick(13), wear: 0.7 });
  for (let i = 0; i < 4; i++) w.prop('bowl_noodle', (0.85 + (i % 2) * 0.2) * u, top + (i > 1 ? 0.045 : 0), deep - 0.3, { seed: pick(14 + i) });
  w.prop('bottle_dark', 1.2 * u, top, deep - 0.6, { seed: pick(18) }).prop('bottle_green', 1.1 * u, top, deep - 0.62, { seed: pick(19) });
  w.anchor('steam', -0.85 * u, 0.94, deep - 0.42, 0.7, 0xffe8d0).anchor('steam', -0.2, top + 0.38, deep - 0.42, 0.4, 0xffe8d0);
  w.light('point', -0.85 * u, top - 0.02, deep - 0.4, { color: 0xff7a34, power: 26, w: 0.3, mode: 2 });
};

const fish: Trade = (w, top, deep, pick, u) => {
  w.stream('detail');
  for (let i = 0; i < 4; i++) {
    const x = (-0.98 + i * 0.65) * u;
    w.push().translate(x, top + 0.04, deep - 0.38).rotate('x', 0.2);
    // Crushed ice in open boxes.
    w.surface(Mat.plastic, 0xe4e8e8, { wear: 0.5 }).box(-0.3 * u, 0, -0.2, 0.3 * u, 0.12, 0.2, 'bt');
    w.surface(Mat.gravel, 0xd4e0e4, { wear: 0 }).quad([-0.29 * u, 0.1, 0.19], [0.29 * u, 0.1, 0.19], [0.29 * u, 0.1, -0.19], [-0.29 * u, 0.1, -0.19]);
    for (let j = 0; j < 4; j++) {
      const q = pick(i * 4 + j + 10);
      w.push().translate((-0.21 + j * 0.14) * u, 0.13, (q - 0.5) * 0.05).rotate('y', (q - 0.5) * 0.3);
      w.surface(Mat.steel, i % 2 ? 0xb8908a : 0x9aa6ae, { wear: 0.4 }).tube([[0, 0, -0.16], [0, 0.008, -0.09], [0, 0.01, 0.02], [0, 0.004, 0.1]], 0.034, 7).tube([[0, 0.004, 0.1], [0, 0, 0.16]], 0.014, 5);
      w.pop();
    }
    w.pop();
  }
  for (let i = 0; i < 2; i++) w.prop('styrofoam_box', -0.7 + i * 0.8, 0, deep + 0.16, { yaw: (pick(30 + i) - 0.5) * 0.3, seed: pick(30 + i), wear: 0.6 });
};

const plants: Trade = (w, top, deep, pick, u) => {
  w.stream('detail');
  for (let i = 0; i < 5; i++) w.prop(i % 3 === 1 ? 'fern' : 'potted_plant_small', (-1.05 + i * 0.52) * u, top, deep - 0.38 + (pick(i + 10) - 0.5) * 0.14, { yaw: pick(i + 10) * 6, scale: i % 3 === 1 ? 0.6 : 1.1, seed: pick(i + 10) });
  for (let i = 0; i < 3; i++) w.prop((['potted_plant_broad', 'anthurium_small', 'pachira_small', 'potted_plant_tall'] as const)[(i + Math.floor(pick(24) * 4)) % 4]!, (-0.9 + i * 0.85) * u, 0, deep + 0.2, { yaw: pick(i + 20) * 6, scale: 0.8, seed: pick(i + 20) });
};

const gadgets: Trade = (w, top, deep, pick, u) => {
  w.stream('detail').prop('tv_crt', -0.95 * u, top, deep - 0.42, { yaw: 0.2, glow: 0.7, mode: 2, seed: pick(10) }).prop('tv_crt', -0.45 * u, top, deep - 0.45, { yaw: -0.1, seed: pick(11), wear: 0.8 });
  w.prop('tv_wood', 0.15 * u, top, deep - 0.42, { yaw: 0.08, glow: 0.7, mode: 1, seed: pick(12) }).prop('microwave', 0.85 * u, top, deep - 0.42, { yaw: -0.15, seed: pick(13), wear: 0.7 });
  w.prop('cans', 0.86 * u, top + 0.29, deep - 0.4, { seed: pick(14) }).prop('container_plastic', -0.6, 0, deep + 0.2, { yaw: 1.5, seed: pick(15) }).prop('cardboard_box', 0.4, 0, deep + 0.18, { yaw: 0.3, seed: pick(16), wear: 0.8 });
  w.light('point', -0.7, top + 0.25, deep, { color: 0x9fc4ff, power: 14, w: 0.3, mode: 2 });
};

/** Charcoal in a steel trough, skewers across it. */
const skewers: Trade = (w, top, deep, pick, u) => {
  const [a, b, z] = [-0.95 * u, 0.25 * u, deep - 0.4];
  w.stream('detail').surface(Mat.darkMetal, 0x2a2826, { wear: 0.9 }).box(a, top, z - 0.13, b, top + 0.16, z + 0.13, 'tb');
  w.stream('core').surface(Mat.neon, 0xff5a1c, { glow: 0.2 }).quad([a + 0.02, top + 0.1, z + 0.12], [b - 0.02, top + 0.1, z + 0.12], [b - 0.02, top + 0.1, z - 0.12], [a + 0.02, top + 0.1, z - 0.12]);
  w.stream('detail');
  const n = Math.round((b - a) / 0.075);
  for (let i = 0; i < n; i++) {
    const [x, q] = [a + 0.05 + ((b - a - 0.1) * i) / (n - 1), pick(10 + i)];
    if (q < 0.15) continue;
    w.surface(Mat.timber, 0xb09a70).tube([[x, top + 0.17, z - 0.16], [x, top + 0.175, z + 0.24]], 0.004, 3);
    w.surface(Mat.leather, q < 0.6 ? 0x7a3f24 : 0x9a6a30, { wear: 0.3 }).tube([[x, top + 0.18, z - 0.12], [x, top + 0.18, z + 0.08]], 0.02, 5);
  }
  w.prop('plate', 0.5 * u, top, z, { seed: pick(30) }).prop('plate', 0.5 * u, top + 0.02, z, { seed: pick(31) }).prop('bottle_dark', 0.78 * u, top, z - 0.1, { seed: pick(32) }).prop('bottle_green', 0.88 * u, top, z - 0.05, { seed: pick(33) }).prop('pot_enamel', 0.95 * u, top, z + 0.12, { yaw: pick(34) * 6, seed: pick(34) });
  w.anchor('smoke', (a + b) / 2, top + 0.3, z, 0.7, 0xd8c8b8);
  w.light('point', (a + b) / 2, top + 0.35, z + 0.1, { color: 0xff7a34, power: 34, w: 0.7, mode: 2 });
};

/** Kettles, cups and jars. */
const tea: Trade = (w, top, deep, pick, u) => {
  const z = deep - 0.4;
  w.stream('detail').prop('pot_brass', -0.9 * u, top, z, { yaw: pick(10) * 6, seed: pick(10), scale: 1.15, wear: 0.6 }).prop('teapot', -0.5 * u, top, z + 0.05, { yaw: pick(11) * 6, seed: pick(11), scale: 1.2 }).prop('teapot', -0.24 * u, top, z - 0.1, { yaw: pick(12) * 6, seed: pick(12) });
  for (let i = 0; i < 6; i++) w.prop('teacup', (0.02 + (i % 3) * 0.15) * u, top, z + 0.16 - Math.floor(i / 3) * 0.16, { yaw: pick(13 + i) * 6, seed: pick(13 + i) });
  for (let i = 0; i < 4; i++) {
    const x = (0.62 + i * 0.17) * u;
    const h = 0.2 + pick(20 + i) * 0.1;
    w.surface(Mat.glassFrosted, [0x9a7a40, 0x6a7a4a, 0x8a4a30, 0xa89a70][i]!, { wear: 0.3 }).cylinder(x, top, z - 0.05, top + h, 0.065, 0.065, 9, 'none');
    w.surface(Mat.metal, 0x8a7a50).cylinder(x, top + h, z - 0.05, top + h + 0.03, 0.068, 0.068, 9, 'top');
  }
  w.anchor('steam', -0.5 * u, top + 0.18, z + 0.08, 0.28, 0xf4ece0);
};

/** Paperbacks and magazines, spines up, in boxes. */
const books: Trade = (w, top, deep, pick, u) => {
  const covers = [0x8a3a30, 0x35566a, 0xa89a60, 0x4a5a48, 0xb8b0a0, 0x5a4060, 0xa86a30] as const;
  w.stream('detail');
  let q = 0;
  for (let j = 0; j < 4; j++) {
    const x0 = (-1.15 + j * 0.6) * u;
    const [z0, long] = [deep - 0.62, 0.48 * u];
    w.surface(Mat.plywood, 0x9a8260, { wear: 0.8 });
    w.box(x0, top, z0, x0 + long, top + 0.1, z0 + 0.012, 'b').box(x0, top, z0 + 0.4, x0 + long, top + 0.1, z0 + 0.412, 'b').box(x0, top, z0, x0 + 0.012, top + 0.1, z0 + 0.4, 'b').box(x0 + long - 0.012, top, z0, x0 + long, top + 0.1, z0 + 0.4, 'b');
    for (let z = z0 + 0.02; z < z0 + 0.36; q++) {
      const r = pick(10 + q);
      const t = 0.022 + r * 0.03;
      w.surface(Mat.plaster, covers[Math.floor(((r * 7.3) % 1) * 7)]!, { wear: 0.5 }).box(x0 + 0.03, top + 0.004, z, x0 + long - 0.03 - ((r * 3) % 1) * 0.08, top + 0.15 + ((r * 5) % 1) * 0.05, z + t - 0.003, 'b');
      z += t;
    }
  }
  for (let i = 0; i < 3; i++) w.prop('cardboard_box' satisfies PropName, (-0.8 + i * 0.75) * u, 0, deep + 0.16, { yaw: Math.PI / 2 + (pick(70 + i) - 0.5) * 0.3, seed: pick(70 + i), wear: 0.8, scale: 0.85 });
};

const TRADES: readonly Trade[] = [produce, noodles, fish, plants, gadgets, skewers, tea, books];
const FRAMES: readonly Frame[] = [canvas, leanTo, parasol, handcart, kiosk, sheet];
