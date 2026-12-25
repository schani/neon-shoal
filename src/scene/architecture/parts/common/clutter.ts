import { CATALOG, Mat, type MeshWriter, type PropName, screenSeed } from '../../../../engine';
import type { StyleId } from '../../../../model';
import { downlight, HALOGEN, TUNGSTEN } from './lamps';
import { at } from './frames';
import { batten } from './interior';

type Rnd = (i: number) => number;

/** Things that belong together and tell something, with their backs to z = 0. x runs from 0 to `wide`; nothing reaches further out than `deep`. */
export interface Cluster {
  wide: number;
  deep: number;
  draw(w: MeshWriter, r: Rnd): void;
}

const pick = <T>(list: readonly T[], r: number): T => list[Math.min(list.length - 1, Math.floor(r * list.length))]!;

/** Pile models on each other, a little askew. Returns the height reached. */
export function stack(w: MeshWriter, names: readonly PropName[], x: number, y: number, z: number, r: Rnd, salt: number, turn = 0): number {
  names.forEach((name, i) => {
    const s = r(salt + i);
    w.prop(name, x + (s - 0.5) * 0.05, y, z + (((s * 7) % 1) - 0.5) * 0.05, { yaw: turn + (s - 0.5) * 0.25, seed: s, wear: 0.4 + s * 0.4 });
    y += CATALOG[name].size[1] - 0.01;
  });
  return y;
}

const CRATES = ['crate_plastic_red', 'crate_plastic_yellow', 'crate_plastic_pink'] as const satisfies readonly PropName[];
const BOXES = ['cardboard_box', 'styrofoam_box', 'cardboard_box', 'container_plastic'] as const satisfies readonly PropName[];

/** Drinks machine and the light of its window. */
export function vending(w: MeshWriter, x: number, y: number, z: number, seed: number): void {
  w.stream('detail').prop('vending_machine', x, y, z + 0.38, { seed, glow: 1, mode: seed < 0.08 ? 2 : 0, wear: 0.5, tint: pick([0xffffff, 0xd8e0e4, 0xc87a70, 0x7f97b0], (seed * 5.3) % 1) });
  w.light('rect', x, y + 1.18, z + 0.8, { color: 0xeaf3ff, power: 820, w: 0.8, h: 1.15, mode: 0, shadow: 0.5 });
}

const machines: Cluster = {
  wide: 2.2,
  deep: 0.8,
  draw(w, r) {
    vending(w, 0.55, 0, 0.02, r(0));
    if (r(1) < 0.6) vending(w, 1.62, 0, 0.02, r(2));
    else stack(w, [pick(CRATES, r(3)), pick(CRATES, r(4)), pick(CRATES, r(5))], 1.4, 0, 0.3, r, 6);
  },
};

const rubbish: Cluster = {
  wide: 2,
  deep: 1,
  draw(w, r) {
    w.stream('detail').prop('trash_bag_pile', 0.8, 0, 0.5, { yaw: (r(0) - 0.5) * 0.8, scale: 0.8, seed: r(1), wear: 0.7 });
    w.prop(r(2) < 0.5 ? 'trash_can' : 'trash_can_rusty', 1.7, 0, 0.36, { yaw: r(3) * 6, seed: r(3), wear: 0.8 });
    if (r(4) < 0.6) w.prop('cardboard_flat', 1.55, 0, 0.82, { yaw: r(5) * 3, scale: 0.8, seed: r(5), wear: 0.8 });
    if (r(6) < 0.4) w.prop('trash_bag', 0.1, 0, 0.7, { yaw: r(7) * 6, seed: r(7), tint: 0x9fb4c0 });
  },
};

/** Goods on a pallet, half of them already carried in. */
const delivery: Cluster = {
  wide: 2.1,
  deep: 0.95,
  draw(w, r) {
    w.stream('detail').prop('pallet', 0.65, 0, 0.45, { yaw: (r(0) - 0.5) * 0.12, seed: r(0), wear: 0.8 });
    const kind = r(1);
    for (let i = 0; i < 4; i++) {
      const n = 1 + Math.floor(r(2 + i) * 3);
      stack(w, Array.from({ length: n }, () => pick(kind < 0.4 ? (['styrofoam_box'] as const) : BOXES, kind < 0.4 ? 0 : (kind * 3.3) % 1)), 0.33 + (i % 2) * 0.62, 0.14, 0.24 + Math.floor(i / 2) * 0.44, r, 10 + i * 4, kind < 0.4 ? 0 : Math.PI / 2);
    }
    w.prop('hand_truck', 1.72, 0, 0.45, { yaw: 0.4 + r(30), seed: r(31), wear: 0.7 });
    if (r(32) < 0.5) stack(w, ['cardboard_box'], 1.95, 0, 0.85, r, 33, 0.6);
  },
};

/** Back door of a kitchen. */
const kitchen: Cluster = {
  wide: 2,
  deep: 0.9,
  draw(w, r) {
    w.stream('detail');
    for (let i = 0; i < 2 + Math.floor(r(0) * 2); i++) w.prop('gas_bottle', 0.24 + i * 0.36, 0, 0.24 + r(1 + i) * 0.06, { yaw: r(4 + i) * 6, seed: r(4 + i), tint: pick([0xffffff, 0xb9c0c0, 0x9fb0a0], r(8)), wear: 0.8, scale: 1.25 });
    stack(w, Array.from({ length: 2 + Math.floor(r(9) * 4) }, (_, i) => pick(CRATES, r(10 + i))), 1.45, 0, 0.3, r, 16);
    w.prop('barrel_plastic', 1.92, 0, 0.32, { yaw: r(22) * 6, seed: r(22), wear: 0.8 });
    w.prop('stool_plastic', 0.55, 0, 0.72, { yaw: r(23) * 6, tint: pick([0xc05040, 0x4f78a0, 0xffffff], r(24)), seed: r(24) });
    if (r(25) < 0.5) w.prop('bucket', 1.05, 0, 0.7, { yaw: r(26) * 6, scale: 0.8, seed: r(26) });
  },
};

const bikes: Cluster = {
  wide: 2,
  deep: 1,
  draw(w, r) {
    w.stream('detail');
    const n = 1 + Math.floor(r(0) * 2.6);
    for (let i = 0; i < n; i++) w.prop('bicycle', 1 + (r(1 + i) - 0.5) * 0.3, 0, 0.3 + i * 0.32, { yaw: (r(4 + i) < 0.5 ? 1 : -1) * (Math.PI / 2) + (r(7 + i) - 0.5) * 0.2, tint: pick([0xffffff, 0x9a5a4a, 0x55707f, 0x6f7a60], r(10 + i)), seed: r(10 + i), wear: 0.7 });
  },
};

const cabinets: Cluster = {
  wide: 1.8,
  deep: 0.55,
  draw(w, r) {
    w.stream('detail').prop('electric_cabinet_wide', 0.5, 0, 0.26, { seed: r(0), wear: 0.9, tint: 0xd8dcd4 });
    if (r(1) < 0.6) w.prop('electric_cabinet', 1.32, 0, 0.26, { seed: r(2), wear: 0.9, tint: 0xc8ccc8 });
    w.decal(r(3) < 0.5 ? 'stickers' : 'flyers', 0.2, 0.45, 0.75, 0.95, 0.48, { seed: r(4) });
    if (r(5) < 0.5) w.prop('traffic_cone', 1.75, 0, 0.35, { yaw: r(6) * 6, seed: r(6), wear: 0.9 });
  },
};

const pots: Cluster = {
  wide: 1.9,
  deep: 0.75,
  draw(w, r) {
    w.stream('detail');
    const plants = ['potted_plant_tall', 'potted_plant_broad', 'pachira_small', 'fern', 'anthurium_small', 'potted_plant_broad'] as const;
    for (let i = 0; i < 4; i++) {
      const name = pick(plants, r(i));
      w.prop(name, 0.3 + i * 0.44, 0, 0.3 + r(10 + i) * 0.15, { yaw: r(20 + i) * 6, scale: 0.7 + r(30 + i) * 0.35, seed: r(20 + i), wear: 0.6 });
    }
    w.prop('styrofoam_box', 0.85, 0, 0.68, { yaw: 0.2, wear: 0.9, seed: r(40) }).prop('weeds', 0.85, 0.28, 0.68, { seed: r(41), scale: 1.1 });
    w.prop('plant_pot', 1.72, 0, 0.7, { yaw: r(42) * 6, seed: r(42) });
  },
};

/** Low table and plastic stools, with what is left of dinner. */
const supper: Cluster = {
  wide: 2,
  deep: 1.3,
  draw(w, r) {
    const [x, z] = [1, 0.68];
    w.stream('detail').prop('table_round', x, 0, z, { seed: r(0), wear: 0.7, scale: 0.92 });
    for (let i = 0; i < 3; i++) {
      const a = 0.4 + i * 2.1 + r(1 + i) * 0.5;
      at(w, x + Math.sin(a) * 0.68, 0, z + Math.cos(a) * 0.6, a + Math.PI, () => {
        w.prop('stool_plastic', 0, 0, 0, { yaw: r(4 + i), tint: pick([0xc05040, 0x5078a0, 0xe0d8c8], r(7)), seed: r(4 + i) });
        w.anchor('seat', 0, 0.45, 0);
      });
      if (r(10 + i) < 0.7) w.prop('bowl_noodle', x + Math.sin(a) * 0.24, 0.69, z + Math.cos(a) * 0.24, { seed: r(10 + i) });
    }
    w.prop('bottle_green', x + 0.05, 0.69, z - 0.05, { seed: r(14) }).prop('bottle_dark', x - 0.07, 0.69, z + 0.04, { seed: r(15) }).prop('teacup', x + 0.13, 0.69, z + 0.1);
  },
};

const drums: Cluster = {
  wide: 2.1,
  deep: 1.1,
  draw(w, r) {
    w.stream('detail').prop('barrel_steel', 0.36, 0, 0.36, { yaw: r(0) * 6, seed: r(0), wear: 0.9 }).prop(r(1) < 0.5 ? 'barrel_rusty' : 'barrel_steel', 1.02, 0, 0.34, { yaw: r(1) * 6, seed: r(1), tint: 0xb08a6a, wear: 1 });
    w.prop('barrel_steel', 0.66, 0, 0.9, { yaw: r(2) * 6, seed: r(2), tint: 0x9aa8a0, wear: 0.9 });
    if (r(3) < 0.6) for (let i = 0; i < 3; i++) w.prop('tyre', 1.72 + (r(4 + i) - 0.5) * 0.08, i * 0.155, 0.42, { yaw: r(4 + i) * 6, seed: r(4 + i), wear: 0.9 });
    else w.prop('jerrycan', 1.5, 0, 0.5, { yaw: r(7) * 6, seed: r(7), wear: 0.8 });
  },
};

const pallets: Cluster = {
  wide: 1.6,
  deep: 1,
  draw(w, r) {
    const n = 4 + Math.floor(r(0) * 6);
    w.stream('detail');
    for (let i = 0; i < n; i++) w.prop('pallet', 0.72 + (r(1 + i) - 0.5) * 0.06, i * 0.14, 0.48 + (r(20 + i) - 0.5) * 0.06, { yaw: (r(40 + i) - 0.5) * 0.08, seed: r(1 + i), wear: 0.9 });
    if (r(50) < 0.5) w.prop('crate_wood_long', 0.72, n * 0.14, 0.45, { yaw: 0.06, seed: r(51), wear: 0.7 });
  },
};

const generator: Cluster = {
  wide: 2,
  deep: 1,
  draw(w, r) {
    w.stream('detail').prop('generator', 0.5, 0, 0.45, { yaw: 0.2, seed: r(0), wear: 0.8 }).prop('jerrycan', 1.1, 0, 0.35, { yaw: r(1) * 6, seed: r(1), wear: 0.8 }).prop('flood_light_stand', 1.6, 0, 0.5, { yaw: (r(2) - 0.5) * 0.8, glow: 1, mode: 1, seed: r(2) });
    w.surface(Mat.rubber, 0x1a1b1c).tube([[0.8, 0.2, 0.5], [1, 0.012, 0.75], [1.3, 0.012, 0.8], [1.6, 0.02, 0.6]], 0.011, 5);
    downlight(w, 1.6, 1.7, 0.72, HALOGEN, 520, 0.95, { dir: [0, -0.35, 1], shadow: 0.9, w: 0.3 });
  },
};

/** Stall shut for the day: a tarpaulin tied down over it. */
const shut: Cluster = {
  wide: 2.1,
  deep: 1.05,
  draw(w, r) {
    const [x0, x1] = [0.1, 2];
    const tint = pick([0x3f5f86, 0x4a6b50, 0x8c8a80, 0x3f5f86], r(0));
    w.stream('detail').surface(Mat.tarp, tint, { wear: 0.8 });
    const [n, m] = [10, 6];
    const grid = Array.from({ length: m + 1 }, (_, j) =>
      Array.from({ length: n + 1 }, (_, i) => {
        const [u, v] = [i / n, j / m];
        const end = Math.min(1, Math.min(u, 1 - u) * 6);
        // Up the front, over the load, down behind.
        const over = v < 0.45 ? v / 0.45 : v < 0.85 ? 1 : (1 - v) / 0.15;
        const fold = Math.sin(u * 23 + r(1) * 6) * 0.035 * (1 - over * 0.7) + Math.sin(u * 9 + v * 5) * 0.02;
        const y = 0.06 + over * (0.35 + 0.65 * end) * (1.02 + 0.16 * Math.sin(u * 5.1 + r(2) * 6) - (v > 0.45 ? 0 : 0.03)) + fold * 0.4;
        const z = v < 0.45 ? 1 - v * 0.35 + fold : 0.84 - ((v - 0.45) / 0.55) * 0.78;
        return [x0 + (x1 - x0) * u + (u - 0.5) * 0.14 * (1 - over), y, z] as const;
      }),
    );
    const slope = (i: number, j: number) => {
      const [a, b] = [grid[j]![Math.max(0, i - 1)]!, grid[j]![Math.min(n, i + 1)]!];
      const [c, d] = [grid[Math.max(0, j - 1)]![i]!, grid[Math.min(m, j + 1)]![i]!];
      const [ux, uy, uz, vx, vy, vz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2], d[0] - c[0], d[1] - c[1], d[2] - c[2]];
      const [nx, ny, nz] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
      const l = Math.hypot(nx, ny, nz) || 1;
      return [nx / l, ny / l, nz / l] as const;
    };
    const id = grid.map((row, j) => row.map(([x, y, z], i) => w.vertex(x, y, z, ...slope(i, j), x, y + z)));
    for (let j = 0; j < m; j++)
      for (let i = 0; i < n; i++) {
        w.tri(id[j]![i]!, id[j]![i + 1]!, id[j + 1]![i + 1]!);
        w.tri(id[j]![i]!, id[j + 1]![i + 1]!, id[j + 1]![i]!);
      }
    w.surface(Mat.fabric, 0x9a8c70, { wear: 0.6 });
    for (const u of [2, 5, 8]) w.tube([0, 1, 2, 3, 4, 5, 6].map((j) => { const [x, y, z] = grid[j]![u]!; return [x, y + 0.012, z + (j < 3 ? 0.012 : 0)] as const; }), 0.008, 4);
    w.prop('stool_plastic', 0.05, 0, 0.9, { yaw: r(5) * 6, tint: 0xc05040, seed: r(5) });
  },
};

const planterBench: Cluster = {
  wide: 2.6,
  deep: 0.8,
  draw(w, r) {
    w.stream('detail').prop('bench_street', 1.3, 0, 0.42, { seed: r(0), wear: 0.6 });
    for (const x of [0.75, 1.8]) w.anchor('seat', x, 0.46, 0.5);
    if (r(1) < 0.5) w.prop('trash_can', 2.75, 0, 0.4, { yaw: r(2) * 6, seed: r(2), scale: 0.9 });
  },
};

const shrubs: Cluster = {
  wide: 1.9,
  deep: 0.7,
  draw(w, r) {
    w.stream('detail').prop('planter_box_long', 0.7, 0, 0.32, { seed: r(0), tint: 0x8a8c8c, wear: 0.5 });
    for (let i = 0; i < 3; i++) w.prop(r(1) < 0.5 ? 'anthurium_small' : 'fern', 0.36 + i * 0.34, 0.4, 0.32, { yaw: r(2 + i) * 6, seed: r(2 + i), scale: 0.85 });
    if (r(6) < 0.5) w.prop('potted_plant_tall', 1.65, 0, 0.36, { yaw: r(7) * 6, seed: r(7) });
  },
};

/** Coffee or noodles from a handcart under a parasol. */
export const cart: Cluster = {
  wide: 2.8,
  deep: 2.2,
  draw(w, r) {
    w.stream('detail').prop('coffee_cart', 1.4, 0, 0.7, { seed: r(0), glow: 1, wear: 0.6 }).prop('parasol', 1.4, 0, 1, { yaw: r(1), tint: pick([0xc8b89a, 0x9a4a40, 0x5a7282], r(2)), seed: r(2), wear: 0.7 });
    w.prop('bulb_bare', 1.35, 2.05, 1.05, { glow: 1 });
    w.light('point', 1.35, 1.6, 1.05, { color: TUNGSTEN, power: 90, w: 0.08, shadow: 0.6 });
    w.anchor('steam', 1.1, 1.3, 0.6, 0.5, 0xf4e6d8).anchor('counter', 1.4, 0, 1.4);
    for (const [i, x] of [0.4, 2.4].entries())
      at(w, x, 0, 1.7, i ? -2.4 : 2.4, () => {
        w.prop('stool_plastic', 0, 0, 0, { tint: 0xc05040, seed: r(5 + i) });
        w.anchor('seat', 0, 0.45, 0);
      });
    w.prop('gas_bottle', 0.35, 0, 0.45, { seed: r(8), wear: 0.8, scale: 1.2 });
  },
};

const terrace: Cluster = {
  wide: 2.3,
  deep: 1.6,
  draw(w, r) {
    w.stream('detail').prop('table_bistro', 1.15, 0, 0.75, { yaw: r(0), seed: r(0), wear: 0.5 });
    for (const [i, a] of [1.2, -1.5].entries())
      at(w, 1.15 + Math.sin(a) * 0.72, 0, 0.75 + Math.cos(a) * 0.4, a + Math.PI, () => {
        w.prop('chair_bistro', 0, 0, 0, { yaw: (r(1 + i) - 0.5) * 0.5, seed: r(1 + i), wear: 0.5 });
        w.anchor('seat', 0, 0.45, 0);
      });
    w.prop('teacup', 1.05, 0.73, 0.7).prop('bottle_green', 1.28, 0.73, 0.82, { seed: r(4) });
    if (r(5) < 0.5) w.prop('parasol', 1.15, 0, 0.75, { yaw: r(6), tint: 0xd8c8b0, seed: r(6), wear: 0.6 });
  },
};

/** Glazed telephone box with a tube in its roof. */
const booth: Cluster = {
  wide: 1.2,
  deep: 1,
  draw(w, r) {
    const [x0, x1, z0, z1, h] = [0.12, 1.02, 0.05, 0.95, 2.25];
    w.stream('detail').surface(Mat.metal, 0x51605c, { wear: 0.8 });
    for (const x of [x0, x1 - 0.05]) for (const z of [z0, z1 - 0.05]) w.box(x, 0, z, x + 0.05, h, z + 0.05, 'tb');
    for (const y of [0, 0.85, h - 0.34]) for (const z of [z0 + 0.01, z1 - 0.04]) w.box(x0 + 0.05, y, z, x1 - 0.05, y + 0.05, z + 0.03, 'lr');
    for (const y of [0, 0.85, h - 0.34]) for (const x of [x0 + 0.01, x1 - 0.04]) w.box(x, y, z0 + 0.05, x + 0.03, y + 0.05, z1 - 0.05, 'fk');
    w.box(x0 - 0.03, h, z0 - 0.03, x1 + 0.03, h + 0.06, z1 + 0.03, '');
    w.box(x0 + 0.05, 0.05, z0, x1 - 0.05, h - 0.34, z0 + 0.02, 'lrtb').quad([x0, 0.02, z1], [x1, 0.02, z1], [x1, 0.02, z0], [x0, 0.02, z0]);
    // Frosted to waist height, broken out above.
    w.surface(Mat.glassFrosted, 0x9fb0a8, { wear: 0.8 });
    for (const x of [x0 + 0.015, x1 - 0.035]) w.box(x, 0.05, z0 + 0.05, x + 0.02, 0.85, z1 - 0.05, 'tbkf');
    w.stream('core').surface(Mat.neon, 0xe4fff0, { glow: 0.42 }).box(x0 + 0.02, h - 0.26, z0 + 0.02, x1 - 0.02, h - 0.04, z1 - 0.02, 'tb');
    w.stream('detail').prop('payphone', 0.57, 1.3, z0 + 0.06, { seed: r(0), wear: 0.8 });
    w.light('point', 0.57, h - 0.42, 0.5, { color: 0xe4fff0, power: 75, w: 0.6, mode: r(1) < 0.15 ? 2 : 0, shadow: 0.4 });
    w.decal('stickers', x0 + 0.08, 1.35, x0 + 0.3, 1.75, z0 + 0.021, { seed: r(2) });
  },
};

/** Bus stop: glass on steel, a seat, a lit panel at one end. */
const shelter: Cluster = {
  wide: 3.5,
  deep: 1.4,
  draw(w, r) {
    const [l, h] = [3.4, 2.35];
    w.stream('detail').surface(Mat.steel, 0x9da3a5, { wear: 0.7 });
    for (const x of [0.05, 1.7, l - 0.1]) w.box(x, 0, 0.06, x + 0.06, h, 0.14, 'tb').box(x, h - 0.12, 0.14, x + 0.06, h, 1.3, '');
    w.box(0, h, 0, l, h + 0.05, 1.35, '').box(0.1, 0.42, 0.2, l - 0.95, 0.47, 0.56, '').box(0.4, 0, 0.32, 0.46, 0.42, 0.4, 'tb').box(l - 1.3, 0, 0.32, l - 1.24, 0.42, 0.4, 'tb');
    w.surface(Mat.glassFrosted, 0x93a6a4, { wear: 0.7 }).box(0.11, 0.25, 0.09, 1.7, h - 0.15, 0.1, 'lrtb').box(1.76, 0.25, 0.09, l - 0.1, h - 0.15, 0.1, 'lrtb');
    w.decal('flyers', 0.4, 1.1, 1.2, 1.9, 0.102, { seed: r(0) });
    // Advertising panel, seen from both ends of the street.
    w.surface(Mat.steel, 0x3a3f42, { wear: 0.6 }).box(l - 0.12, 0.3, 0.2, l + 0.02, 2.15, 1.3, '');
    const seed = screenSeed(r(1) < 0.5 ? 'whisky' : 'noodles', r(2));
    w.stream('core').surface(Mat.screen, 0xffffff, { glow: 0.24, seed });
    w.quad([l + 0.025, 0.4, 1.22], [l + 0.025, 0.4, 0.28], [l + 0.025, 2.05, 0.28], [l + 0.025, 2.05, 1.22], [0, 0, 1, 1]);
    w.quad([l - 0.125, 0.4, 0.28], [l - 0.125, 0.4, 1.22], [l - 0.125, 2.05, 1.22], [l - 0.125, 2.05, 0.28], [0, 0, 1, 1]);
    for (const e of [-1, 1]) w.light('rect', e > 0 ? l + 0.05 : l - 0.15, 1.2, 0.75, { color: 0xdfe9ff, power: 260, w: 0.9, h: 1.6, dir: [e, 0, 0], along: [0, 0, -e], mode: 0 });
    batten(w, 1.6, h, 0.7, 1.2, { glow: 0.46 });
    for (const x of [0.7, 1.6]) w.anchor('seat', x, 0.47, 0.42);
    w.anchor('lamp', 1.6, h - 0.1, 0.7, 1, 0xe6ffe0);
  },
};

/** What collects in the dead corners between houses. */
export const CORNERS: Record<StyleId, readonly Cluster[]> = {
  0: [machines, kitchen, rubbish, delivery, shut, bikes, pots, cabinets, machines, booth],
  1: [kitchen, pots, bikes, rubbish, supper, delivery, machines],
  2: [cabinets, shrubs, machines, shrubs, booth],
  3: [drums, pallets, rubbish, generator, drums, shut],
  4: [],
  5: [],
};

/** What people set up where there is room, facing the open. */
export const PLACES: Record<StyleId, readonly Cluster[]> = {
  0: [planterBench, cart, supper, shut, bikes, shelter],
  1: [supper, cart, planterBench, pots],
  2: [planterBench, shelter, shrubs, planterBench],
  3: [pallets, drums, delivery, cabinets],
  4: [planterBench, pots, supper],
  5: [terrace, planterBench, cart, terrace, shelter],
};
