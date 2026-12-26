import { CATALOG, Mat, type MeshWriter, type PropName, screenSeed } from '../../../../engine';
import { type Grid, hash, type StyleId } from '../../../../model';
import { type Character, CHARACTERS, characterAt } from './character';
import { LACQUERS } from './colors';
import { buoys, container, crabPots, crane, hauled, hawsers, hut, landed, nets, tetrapods, timber } from './dockside';
import { granite, guardPost, kiosk, sculpture, taxiStand } from './downtown';
import { AQUA_TUBE, downlight, HALOGEN, nits, ROSE_TUBE, TUNGSTEN } from './lamps';
import { at } from './frames';
import { facing, queue, ring } from './gather';
import { batten } from './interior';
import { parasol } from './parasol';
import { perDistrict, spread } from './spread';
import { pick } from './variety';

type Rnd = (i: number) => number;

/** Things that belong together and tell something, with their backs to z = 0. x runs from 0 to `wide`; nothing reaches further out than `deep`. */
export interface Cluster {
  wide: number;
  deep: number;
  draw(w: MeshWriter, r: Rnd): void;
}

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
function vending(w: MeshWriter, x: number, y: number, z: number, seed: number): void {
  w.stream('detail').prop('vending_machine', x, y, z + 0.38, { seed, glow: 1, mode: seed < 0.08 ? 2 : 0, wear: 0.5, tint: pick([0xffffff, 0xd8e0e4, 0xc87a70, 0x7f97b0], (seed * 5.3) % 1) });
  w.light('rect', x, y + 1.18, z + 0.8, { color: 0xeaf3ff, power: 820, w: 0.8, h: 1.15, mode: 0, shadow: 0.5 }).anchor('counter', x, y, z + 0.85);
}

const machines: Cluster = {
  wide: 2.2,
  deep: 0.8,
  draw(w, r) {
    const kind = r(1);
    if (kind < 0.35) {
      vending(w, 0.55, 0, 0.02, r(0));
      vending(w, 1.62, 0, 0.02 + r(3) * 0.06, r(2));
    } else if (kind < 0.7) {
      vending(w, 0.55, 0, 0.02, r(0));
      stack(w, [pick(CRATES, r(3)), pick(CRATES, r(4)), pick(CRATES, r(5))], 1.4, 0, 0.3, r, 6);
      if (r(9) < 0.5) w.prop('trash_can', 1.95, 0, 0.32, { yaw: r(9) * 6, seed: r(9), wear: 0.6, scale: 0.85 });
    } else {
      stack(w, ['container_plastic', pick(CRATES, r(4))], 0.35, 0, 0.36, r, 6, Math.PI / 2);
      vending(w, 1.55, 0, 0.02, r(0));
      w.prop('stool_plastic', 0.8, 0, 0.45, { yaw: r(8) * 6, seed: r(8), tint: pick([0xc05040, 0x4f78a0, 0xe0d8c8], r(8)) });
    }
  },
};

const rubbish: Cluster = {
  wide: 2,
  deep: 1,
  draw(w, r) {
    const side = r(8) < 0.5 ? 0 : 1;
    const x = (v: number) => (side ? 2 - v : v);
    const bag = (n: number) => pick([0xffffff, 0x9fb4c0, 0x7f8f74, 0xffffff], r(20 + n));
    w.stream('detail');
    if (r(9) < 0.6) w.prop('trash_bag_pile', x(0.8), 0, 0.5, { yaw: (r(0) - 0.5) * 0.8 + side * Math.PI, scale: 0.65 + r(10) * 0.25, seed: r(1), wear: 0.7 });
    else for (let i = 0; i < 4; i++) w.prop('trash_bag', x(0.3 + i * 0.36), i === 2 ? 0.02 : 0, 0.3 + r(11 + i) * 0.35, { yaw: r(11 + i) * 6, scale: 0.75 + r(15 + i) * 0.4, seed: r(11 + i), tint: bag(i) });
    if (r(12) < 0.8) w.prop(r(2) < 0.5 ? 'trash_can' : 'trash_can_rusty', x(1.7), 0, 0.36, { yaw: r(3) * 6, seed: r(3), wear: 0.8 });
    if (r(4) < 0.6) w.prop('cardboard_flat', x(1.45), 0, 0.82, { yaw: r(5) * 3, scale: 0.8, seed: r(5), wear: 0.8 });
    if (r(6) < 0.4) w.prop('trash_bag', x(0.1), 0, 0.7, { yaw: r(7) * 6, seed: r(7), tint: bag(5) });
    if (r(13) < 0.3) w.prop('chair_plastic', x(1.75), 0, 0.85, { yaw: r(14) * 6, seed: r(14), wear: 0.9 });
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
    if (r(29) < 0.6) w.prop('hand_truck', 1.72, 0, 0.45, { yaw: 0.4 + r(30), seed: r(31), wear: 0.7 });
    else stack(w, ['crate_wood', 'crate_wood'], 1.75, 0, 0.42, r, 40, 1.4);
    if (r(32) < 0.5) stack(w, ['cardboard_box'], 1.95, 0, 0.85, r, 33, 0.6);
    for (const x of [0.4, 1.3]) facing(w, 'drop', x, 1.3);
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
    if (r(27) < 0.6) w.prop('barrel_plastic', 1.92, 0, 0.32, { yaw: r(22) * 6, seed: r(22), wear: 0.8, tint: pick([0xffffff, 0xc8d0b0, 0xd0b0a0], r(28)) });
    else w.prop('stove', 1.98, 0, 0.36, { seed: r(22), wear: 0.9 }).prop('pot_enamel', 1.98, 0.86, 0.36, { yaw: r(28) * 6, seed: r(28) });
    w.prop('stool_plastic', 0.55, 0, 0.72, { yaw: r(23) * 6, tint: pick([0xc05040, 0x4f78a0, 0xffffff], r(24)), seed: r(24) });
    if (r(25) < 0.5) w.prop('bucket', 1.05, 0, 0.7, { yaw: r(26) * 6, scale: 0.8, seed: r(26) });
    facing(w, 'drop', 1.3, 1.2);
  },
};

const bikes: Cluster = {
  wide: 2,
  deep: 1,
  draw(w, r) {
    w.stream('detail');
    const n = 1 + Math.floor(r(0) * 2.6);
    for (let i = 0; i < n; i++) w.prop('bicycle', 1 + (r(1 + i) - 0.5) * 0.3, 0, 0.3 + i * 0.32, { yaw: (r(4 + i) < 0.5 ? 1 : -1) * (Math.PI / 2) + (r(7 + i) - 0.5) * 0.2, tint: pick(LACQUERS, r(10 + i)), seed: r(10 + i), wear: 0.7 });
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
    facing(w, 'drop', 0.7, 1.35);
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
    w.stream('detail');
    if (r(4) < 0.5) w.prop('bench_street', 1.3, 0, 0.42, { seed: r(0), wear: 0.6 });
    else {
      // Planks on two cast blocks.
      w.surface(Mat.concrete, 0x7d7c78, { wear: 0.8 }).box(0.45, 0, 0.18, 0.75, 0.38, 0.64, 'b').box(1.85, 0, 0.18, 2.15, 0.38, 0.64, 'b');
      for (let i = 0; i < 3; i++) w.surface(Mat.timber, [0x7a664e, 0x6b5a48, 0x857058][i]!, { wear: 0.8, seed: r(5 + i) }).box(0.2 + r(5 + i) * 0.03, 0.385, 0.16 + i * 0.17, 2.4 - r(8 + i) * 0.03, 0.43, 0.31 + i * 0.17, '');
    }
    const playing = r(3) < 0.45;
    if (playing) board(w, 1.27, 0.445, 0.4, r);
    for (const [i, x] of [0.75, 1.8].entries()) w.push().translate(x, 0.46, 0.5).rotate('y', playing ? (i ? -0.9 : 0.9) : 0).anchor('seat', 0, 0, 0).pop();
    if (playing) for (const x of [1, 1.55]) facing(w, 'game', x, 1.15);
    if (r(1) < 0.4) w.prop('trash_can', 2.75, 0, 0.4, { yaw: r(2) * 6, seed: r(2), scale: 0.9 });
    else if (r(1) < 0.7) w.prop('potted_plant_broad', -0.05, 0, 0.4, { yaw: r(2) * 6, seed: r(2), scale: 0.9 });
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
const cart: Cluster = {
  wide: 2.8,
  deep: 2.2,
  draw(w, r) {
    w.stream('detail').prop('coffee_cart', 1.4, 0, 0.7, { seed: r(0), glow: 1, wear: 0.6 });
    parasol(w, 1.4, 1, r(1), pick([0xc8b89a, 0x9a4a40, 0x5a7282], r(2)), r(3) < 0.5 ? 0xc8c0b0 : undefined);
    w.stream('detail');
    w.prop('bulb_bare', 1.35, 2.05, 1.05, { glow: 1 });
    w.light('point', 1.35, 1.6, 1.05, { color: TUNGSTEN, power: 90, w: 0.08, shadow: 0.6 });
    w.anchor('steam', 1.1, 1.3, 0.6, 0.5, 0xf4e6d8).anchor('counter', 1.2, 0, 1.35).anchor('counter', 1.8, 0, 1.4).anchor('stall', 0.75, 0, 0.55);
    queue(w, 0.1, 2.05, 2, -1);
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
    if (r(5) < 0.5) parasol(w, 1.15, 0.75, r(6), 0xc8b8a0, pick([0xc8b8a0, 0xb98a80, 0x8fb0ac], r(7)));
  },
};

/** Drinks from a chromed counter, neon under its lip. */
const bar: Cluster = {
  wide: 2.9,
  deep: 1.9,
  draw(w, r) {
    const [x0, x1, z0, z1, h] = [0.35, 2.55, 0.68, 1.16, 1.04];
    const [tile, tube] = r(0) < 0.5 ? [0xc08f8c, AQUA_TUBE] : [0x7fb4b0, ROSE_TUBE];
    const m = (z0 + z1) / 2;
    const end = (z1 - z0) / 2;
    /** Outline with round ends, clockwise from the back, `out` metres larger. */
    const outline = (out: number): (readonly [number, number])[] => {
      const arc = (cx: number, from: number) => Array.from({ length: 6 }, (_, i) => [cx + Math.cos(from + (i / 5) * Math.PI) * (end + out), m + Math.sin(from + (i / 5) * Math.PI) * (end + out)] as const);
      return [...arc(x1 - end, -Math.PI / 2), ...arc(x0 + end, Math.PI / 2)];
    };
    const skirt = (y0: number, y1: number, out: number) => {
      const o = outline(out);
      o.forEach(([x, z], i) => {
        const [a, b] = o[(i + 1) % o.length]!;
        w.quad([a, y0, b], [x, y0, z], [x, y1, z], [a, y1, b]);
      });
    };
    w.stream('core').surface(Mat.mosaic, tile, { wear: 0.5 });
    skirt(0.14, h - 0.12, 0);
    w.surface(Mat.polishedStone, 0x2c2e30, { wear: 0.6 });
    skirt(0, 0.14, -0.05);
    w.stream('detail').surface(Mat.chrome, 0xb9b6ae, { wear: 0.6 });
    skirt(h - 0.045, h, 0.09);
    for (const y of [0.14, 0.2]) skirt(y, y + 0.025, 0.012);
    w.surface(Mat.terrazzo, 0xc9bcb0, { wear: 0.4 });
    const top = outline(0.09).map(([x, z]) => w.vertex(x, h, z, 0, 1, 0, x, z));
    for (let i = 1; i + 1 < top.length; i++) w.tri(top[0]!, top[i + 1]!, top[i]!);
    w.stream('core').surface(Mat.neon, tube, { glow: 0.5 }).tube([[x0 + end, h - 0.085, z1 + 0.045], [x1 - end, h - 0.085, z1 + 0.045]], 0.014, 5);
    w.light('tube', (x0 + x1) / 2, h - 0.14, z1 + 0.09, { color: tube, power: nits(0.5) * 2.4, along: [1, 0, 0], w: x1 - x0 - end * 2, h: 0.06, shadow: 0.5, range: 7 });
    // Stools on chromed columns.
    for (const [i, x] of [0.85, 1.45, 2.05].entries()) {
      w.stream('detail').surface(Mat.chrome, 0xb9b6ae, { wear: 0.6 }).lathe(x, z1 + 0.42, [[0.2, 0], [0.19, 0.025], [0.035, 0.05], [0.03, 0.68], [0.15, 0.7], [0.17, 0.73]], 12);
      w.surface(Mat.leather, pick([0xa8685f, 0x4f8480, 0xc9b8a2], r(1)), { wear: 0.5 }).lathe(x, z1 + 0.42, [[0.175, 0.73], [0.18, 0.78], [0.14, 0.81], [0.005, 0.815]], 12);
      if (r(2 + i) < 0.8) w.push().translate(x, 0.78, z1 + 0.42).rotate('y', Math.PI).anchor('seat', 0, 0, 0).pop();
    }
    w.prop('bottle_green', 0.75, h, m, { seed: r(5) }).prop('bottle_dark', 0.88, h, m - 0.06, { seed: r(6) }).prop('teacup', 1.5, h, m + 0.1, { yaw: r(7) * 6 }).prop(r(8) < 0.5 ? 'potted_plant_small' : 'pot_brass', 2.2, h, m - 0.04, { seed: r(8) });
    w.anchor('stall', 1.4, 0, 0.34).anchor('counter', 0.3, 0, z1 + 0.5);
    queue(w, 2.75, z1 + 0.3, 2, 1);
  },
};

/** Tiled basin with a lit pool in it, low enough to sit on. */
const basin: Cluster = {
  wide: 2.5,
  deep: 2.3,
  draw(w, r) {
    const [x, z, R, h] = [1.25, 1.15, 1.08, 0.46];
    w.stream('core').surface(Mat.mosaic, r(0) < 0.5 ? 0x7fb4b0 : 0xc0938e, { wear: 0.6 }).lathe(x, z, [[R - 0.05, 0], [R - 0.05, h - 0.06]], 20);
    w.surface(Mat.terrazzo, 0xc9bcb0, { wear: 0.5 }).lathe(x, z, [[R - 0.05, h - 0.06], [R, h - 0.05], [R, h - 0.01], [R - 0.02, h], [R - 0.26, h], [R - 0.27, h - 0.02]], 20);
    w.surface(Mat.mosaic, 0x66bab4, { wear: 0.4, glow: 0.1 }).cylinder(x, 0.05, z, 0.12, R - 0.28, R - 0.28, 16, 'top');
    w.lathe(x, z, [[R - 0.275, h - 0.02], [R - 0.28, 0.12]], 20);
    w.stream('holo').surface(Mat.glass, 0x2f8f94, { glow: 0.1 }).cylinder(x, 0.3, z, 0.37, R - 0.275, R - 0.275, 20, 'top');
    w.light('point', x, 0.62, z, { color: 0x7fe3d4, power: 70, w: 0.8, mode: 3, range: 8 });
    // What spouts in the middle.
    w.stream('detail').surface(Mat.chrome, 0xb9b6ae, { wear: 0.6 });
    if (r(1) < 0.5) for (let i = 0; i < 3; i++) {
      const [c, s] = [Math.cos(i * 2.094 + r(2)), Math.sin(i * 2.094 + r(2))];
      w.tube([[x, 0.1, z], [x + c * 0.05, 0.75, z + s * 0.05], [x + c * 0.16, 0.95, z + s * 0.16], [x + c * 0.3, 0.9, z + s * 0.3], [x + c * 0.34, 0.8, z + s * 0.34]], 0.022, 7);
    }
    else w.lathe(x, z, [[0.09, 0.1], [0.06, 0.55], [0.34, 0.68], [0.36, 0.72], [0.05, 0.7], [0.04, 0.98], [0.17, 1.05], [0.18, 1.08], [0.01, 1.07]], 14);
    for (let i = 0; i < 4; i++) {
      const a = 0.2 + i * 0.9 + r(3 + i) * 0.4;
      w.push().translate(x, 0, z).rotate('y', Math.PI / 2 - a).anchor('seat', 0, h, R - 0.12).pop();
    }
  },
};

/** Long tiled trough against a wall, water running into it from two spouts. */
const trough: Cluster = {
  wide: 2.6,
  deep: 1.15,
  draw(w, r) {
    const [x0, x1, z0, z1, h, t] = [0.12, 2.48, 0.2, 1.02, 0.5, 0.15];
    const [tile, line] = r(0) < 0.5 ? [0x7fb4b0, 0xc9a09a] : [0xc0938e, 0x7fb4b0];
    w.stream('core').surface(Mat.mosaic, tile, { wear: 0.6 }).box(x0, 0, z0, x1, h - 0.05, z1, 'kbt');
    // Rising behind the water, with a coloured course on top.
    w.box(x0, h - 0.05, z0 - 0.02, x1, 1.32, z0 + 0.06, 'kbt').surface(Mat.mosaic, line, { wear: 0.6 }).box(x0, 1.32, z0 - 0.02, x1, 1.46, z0 + 0.075, 'k');
    w.surface(Mat.terrazzo, 0xc9bcb0, { wear: 0.5 });
    w.bevelBox(x0 - 0.03, h - 0.05, z1 - t, x1 + 0.03, h, z1 + 0.03, 0.012).bevelBox(x0 - 0.03, h - 0.05, z0 + 0.06, x0 + t, h, z1 - t, 0.012).bevelBox(x1 - t, h - 0.05, z0 + 0.06, x1 + 0.03, h, z1 - t, 0.012);
    w.surface(Mat.mosaic, 0x66bab4, { wear: 0.4, glow: 0.1 });
    const [a, b, c, d] = [x0 + t, x1 - t, z0 + 0.06, z1 - t];
    w.quad([a, 0.12, d], [b, 0.12, d], [b, 0.12, c], [a, 0.12, c]).quad([b, 0.12, d], [a, 0.12, d], [a, h - 0.03, d], [b, h - 0.03, d]).quad([a, 0.12, d], [a, 0.12, c], [a, h - 0.03, c], [a, h - 0.03, d]).quad([b, 0.12, c], [b, 0.12, d], [b, h - 0.03, d], [b, h - 0.03, c]);
    w.stream('holo').surface(Mat.glass, 0x2f8f94, { glow: 0.1 }).quad([a, 0.41, d], [b, 0.41, d], [b, 0.41, c], [a, 0.41, c]);
    for (const x of [0.85, 1.75]) {
      w.stream('detail').surface(Mat.chrome, 0xb9b6ae, { wear: 0.6 }).tube([[x, 1.02, c], [x, 1.04, c + 0.14], [x, 1, c + 0.22], [x, 0.94, c + 0.24]], 0.024, 7);
      w.stream('holo').surface(Mat.glass, 0xbfe6e4, { glow: 0.05 }).tube([[x, 0.94, c + 0.24], [x, 0.7, c + 0.27], [x, 0.4, c + 0.285]], 0.011, 5);
    }
    w.light('point', 1.3, 0.62, 0.6, { color: 0x7fe3d4, power: 60, w: 0.8, mode: 3, range: 7 });
    for (const x of [0.55, 1.35, 2.05]) if (r(3 + x) < 0.75) w.anchor('seat', x, h, z1 - 0.06);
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
    const [l, h] = [3.4, 2.5];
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
    for (const x of [0.35, 1.2, 2.75]) w.anchor('shelter', x, 0, 0.95);
    for (const x of [0.5, 1.5, 2.6]) w.anchor('stop', x, 0, 1.55);
    w.anchor('lamp', 1.6, h - 0.1, 0.7, 1, 0xe6ffe0);
  },
};

/** Board under a small roof, layer upon layer of paper, and a tube that lights it. */
const notices: Cluster = {
  wide: 1.9,
  deep: 0.5,
  draw(w, r) {
    const [a, b, h] = [0.12, 1.78, 2 + r(0) * 0.2];
    const steel = r(1) < 0.5;
    w.stream('detail').surface(steel ? Mat.metal : Mat.timber, steel ? pick([0x3f5a4e, 0x5b6062, 0x6a3a32], r(2)) : 0x6a5a4a, { wear: 0.8 });
    for (const x of [a, b]) w.box(x - 0.04, 0, 0.1, x + 0.04, h, 0.18, 'b');
    w.box(a - 0.14, h, -0.02, b + 0.14, h + 0.04, 0.42, '').box(a + 0.04, 0.78, 0.11, b - 0.04, 0.84, 0.17, 'lr').box(a + 0.04, h - 0.16, 0.11, b - 0.04, h - 0.1, 0.17, 'lr');
    w.surface(Mat.plywood, 0x8f8068, { wear: 0.9 }).box(a + 0.04, 0.84, 0.12, b - 0.04, h - 0.16, 0.15, 'tblr');
    for (let i = 0; i < 3; i++) w.decal('flyers', a + 0.08 + i * 0.5, 0.88 + r(3 + i) * 0.1, a + 0.56 + i * 0.5, 1.5 + r(6 + i) * 0.25, 0.152 + i * 0.001, { seed: r(9 + i) });
    batten(w, 0.95, h, 0.3, 0.6, { glow: 0.4 });
    w.anchor('counter', 0.6, 0, 0.55).anchor('counter', 1.25, 0, 0.6);
  },
};

/** The old sofa and the set, put out for whoever wants them. */
const movedOut: Cluster = {
  wide: 2.4,
  deep: 1,
  draw(w, r) {
    w.stream('detail').prop('sofa', 1.15, 0, 0.42, { yaw: (r(0) - 0.5) * 0.2, seed: r(0), wear: 0.9, tint: pick([0xffffff, 0xb08a7a, 0x8a9a8a], r(1)) });
    w.prop(r(2) < 0.5 ? 'tv_crt' : 'tv_wood', 1.75, 0.42, 0.45, { yaw: (r(3) - 0.5) * 0.8, seed: r(3), wear: 0.9 });
    stack(w, r(4) < 0.5 ? ['cardboard_box', 'cardboard_box'] : ['crate_wood', 'basket'], 0.35, 0, 0.95, r, 5, 0.5);
    w.prop('microwave', 0.95, 0, 0.92, { yaw: -0.4, seed: r(8), wear: 0.9 });
  },
};

/** Somebody mends scooters here. */
const repair: Cluster = {
  wide: 2.5,
  deep: 1.1,
  draw(w, r) {
    w.stream('detail').prop('scooter', 0.95, 0, 0.55, { yaw: Math.PI / 2 + (r(0) - 0.5) * 0.25, seed: r(0), wear: 0.9, tint: pick(LACQUERS, r(1)) });
    for (let i = 0; i < 2 + Math.floor(r(2) * 3); i++) w.prop('tyre', 2.15 + (r(3 + i) - 0.5) * 0.08, i * 0.155, 0.36, { yaw: r(3 + i) * 6, scale: 0.9, seed: r(3 + i), wear: 0.9 });
    w.prop('tool_chest', 0.1, 0, 0.8, { yaw: 0.5, seed: r(8), wear: 0.8 }).prop('canister', 1.75, 0, 0.95, { yaw: r(9) * 6, seed: r(9) }).prop('stool_plastic', 1.95, 0, 0.95, { seed: r(10), tint: 0x4f78a0 });
  },
};

/** Street altar with what people have brought. */
const altar: Cluster = {
  wide: 1.3,
  deep: 1.1,
  draw(w, r) {
    w.stream('detail').prop('shrine', 0.62, 0, 0.46, { seed: r(0), glow: 1, wear: 0.7 });
    w.prop(pick(['fruit_pears', 'fruit_limes', 'fruit_lychees'] as const, r(1)), 0.35, 0, 0.98, { yaw: r(1) * 6, seed: r(1) }).prop('teacup', 0.62, 0, 1.02).prop(r(2) < 0.5 ? 'statue_cat' : 'bottle_green', 0.95, 0, 0.95, { yaw: -0.3, seed: r(2) });
    w.prop('potted_plant_small', 0.1, 0, 0.85, { seed: r(3), scale: 1.3 });
    w.light('point', 0.62, 1.05, 0.75, { color: 0xff9a4a, power: 34, w: 0.2, shadow: 0.5, range: 6 });
    w.anchor('smoke', 0.62, 0.35, 1, 0.25, 0xd8d0c8).anchor('counter', 0.62, 0, 1.2);
  },
};

/** Plasterers at lunch. */
const decorators: Cluster = {
  wide: 2,
  deep: 1,
  draw(w, r) {
    w.stream('detail').prop('step_ladder', 0.55, 0, 0.42, { yaw: (r(0) - 0.5) * 0.5, seed: r(0), wear: 0.9 });
    for (let i = 0; i < 3 + Math.floor(r(1) * 3); i++) w.prop('cement_bag', 1.5 + (r(2 + i) - 0.5) * 0.1, i * 0.16, 0.42, { yaw: Math.PI / 2 + (r(2 + i) - 0.5) * 0.3, seed: r(2 + i), wear: 0.8 });
    w.prop('bucket', 0.95, 0, 0.8, { yaw: r(8) * 6, scale: 0.75, seed: r(8), wear: 0.9 }).prop('bucket', 1.25, 0, 0.88, { yaw: r(9) * 6, scale: 0.65, seed: r(9), wear: 0.9 });
    w.surface(Mat.plywood, 0x9a8466, { wear: 0.8 }).push().translate(1.85, 0, 0.1).rotate('x', 0.14);
    for (let i = 0; i < 3; i++) w.box(i * 0.05, 0, i * 0.03, 0.22 + i * 0.04, 2.1 + r(10 + i) * 0.5, 0.025 + i * 0.03, 'b');
    w.pop();
  },
};

/** Flattened boxes in bales, bottles and tins: the round of a paper collector. */
const collector: Cluster = {
  wide: 2.1,
  deep: 1.1,
  draw(w, r) {
    w.stream('detail');
    for (let i = 0; i < 4 + Math.floor(r(0) * 4); i++) w.prop('cardboard_flat', 0.6 + (r(1 + i) - 0.5) * 0.14, i * 0.13, 0.5, { yaw: (r(1 + i) - 0.5) * 0.3 + (i % 2) * Math.PI, seed: r(1 + i), wear: 0.8 });
    w.prop('hand_truck', 1.4, 0, 0.4, { yaw: r(10) * 0.6, seed: r(10), wear: 0.9 });
    w.prop('container_plastic', 1.85, 0, 0.45, { yaw: 1.5, seed: r(11), wear: 0.8 }).prop('cans', 1.85, 0.4, 0.4, { yaw: r(12) * 3, seed: r(12) }).prop('trash_bag', 1.6, 0, 0.92, { yaw: r(13) * 6, seed: r(13), tint: 0x9fb4c0, scale: 0.9 });
  },
};

/** A game under way, its middle at (x, z). */
function board(w: MeshWriter, x: number, y: number, z: number, r: Rnd): void {
  w.stream('detail').surface(Mat.wood, 0x9a7a4e, { wear: 0.6 }).box(x - 0.2, y, z - 0.2, x + 0.2, y + 0.03, z + 0.2, 'b');
  for (let i = 0; i < 9; i++) w.surface(Mat.plastic, i % 2 ? 0x8a3228 : 0x24211e).cylinder(x - 0.15 + ((r(10 + i) * 7) % 1) * 0.3, y + 0.03, z - 0.15 + ((r(20 + i) * 7) % 1) * 0.3, y + 0.043, 0.018, 0.018, 7, 'top');
}

/** Two stools, a crate and a game that has lasted all evening. */
const game: Cluster = {
  wide: 1.8,
  deep: 1.1,
  draw(w, r) {
    w.stream('detail').prop('crate_wood', 0.9, 0, 0.55, { yaw: Math.PI / 2 + (r(0) - 0.5) * 0.3, seed: r(0), wear: 0.8 }).prop('crate_wood', 0.9, 0.34, 0.55, { yaw: Math.PI / 2, seed: r(1), wear: 0.8 });
    board(w, 0.9, 0.69, 0.56, r);
    for (const [i, x] of [0.28, 1.52].entries())
      at(w, x, 0, 0.55, i ? -Math.PI / 2 : Math.PI / 2, () => {
        w.prop(pick(['stool_wood', 'stool_painted', 'stool_plastic'] as const, r(3 + i)), 0, 0, 0, { yaw: r(5 + i), seed: r(5 + i) });
        w.anchor('seat', 0, 0.45, 0);
      });
    w.prop('teapot', 0.2, 0, 0.98, { yaw: r(7) * 6, seed: r(7) }).prop('teacup', 0.42, 0, 1.02);
    for (const x of [0.55, 0.95, 1.4]) facing(w, 'game', x, 1.3);
  },
};

/** Boxes and tins on a steel rack, a cloth tied over the top. */
const rack: Cluster = {
  wide: 1.9,
  deep: 0.8,
  draw(w, r) {
    w.stream('detail').prop('rack_metal', 0.55, 0, 0.34, { seed: r(0), wear: 0.8 });
    for (const [i, y] of [1.92, 0.98].entries()) if (r(1 + i) < 0.7) w.prop(pick(BOXES, r(3 + i)), 0.55, y, 0.34, { yaw: Math.PI / 2, seed: r(3 + i), scale: 0.9 });
    stack(w, Array.from({ length: 1 + Math.floor(r(5) * 4) }, (_, i) => pick(BOXES, r(6 + i))), 1.5, 0, 0.36, r, 12);
  },
};

/** Workshop trolley with whatever it was last used for. */
const trolley: Cluster = {
  wide: 2,
  deep: 1.1,
  draw(w, r) {
    const big = r(0) < 0.5;
    w.stream('detail').prop(big ? 'cart_storage' : 'tool_cart', 0.9, 0, 0.55, { yaw: (r(1) - 0.5) * 0.2, seed: r(1), wear: 0.8 });
    stack(w, big ? ['crate_metal'] : ['cardboard_box', 'cardboard_box'], 0.85, big ? 1.38 : 0.94, 0.5, r, 3, 0.1);
    w.prop(r(6) < 0.5 ? 'jerrycan' : 'gas_bottle_round', 1.85, 0, 0.4, { yaw: r(7) * 6, seed: r(7), wear: 0.9 });
  },
};

/** Standing room round two barrels. */
const barrels: Cluster = {
  wide: 2.3,
  deep: 1.2,
  draw(w, r) {
    w.stream('detail');
    for (const [i, x] of [0.5, 1.7].entries()) {
      const z = 0.5 + r(i) * 0.25;
      w.prop('barrel_wood', x, 0, z, { yaw: r(i) * 6, seed: r(i), wear: 0.7 });
      w.prop(i ? 'bottle_dark' : 'bottle_green', x + 0.1, 0.87, z, { seed: r(2 + i) }).prop(i ? 'teacup' : 'plate', x - 0.12, 0.87, z + 0.08, { seed: r(4 + i) });
      at(w, x + (i ? 0.62 : -0.1), 0, z + (i ? 0.1 : 0.62), i ? -1.7 : Math.PI, () => {
        w.prop('stool_bar', 0, 0, 0, { scale: 0.77, seed: r(6 + i), tint: pick([0x8a3a30, 0x3f5f6a, 0x6a5a48], r(8)) });
        w.anchor('seat', 0, 0.68, 0);
      });
    }
    w.prop('lantern_oil', 1.62, 0.87, 0.72, { glow: 1, seed: r(9) });
    w.light('point', 1.62, 1.1, 0.9, { color: 0xff9a4a, power: 22, w: 0.1, shadow: 0.4, range: 5 });
    facing(w, 'lean', 0.95, 1.15);
    facing(w, 'lean', 1.6, 1.3);
  },
};

/** Fruit and greens in tilted crates under a bulb. */
const greens: Cluster = {
  wide: 2.3,
  deep: 1.1,
  draw(w, r) {
    const goods = ['fruit_pears', 'fruit_limes', 'fruit_lychees', 'veg_onions', 'veg_sweet_potatoes'] as const;
    const first = Math.floor(r(0) * 5);
    w.stream('detail');
    for (let i = 0; i < 4; i++) {
      const [x, high] = [0.32 + i * 0.55, r(1 + i) < 0.5 ? 'crate_wood' : 'styrofoam_box'];
      w.prop(high as PropName, x, 0, 0.42, { yaw: Math.PI / 2, seed: r(1 + i), wear: 0.8 });
      w.push().translate(x, 0.36, 0.55).rotate('x', 0.3).prop('crate_plastic_yellow', 0, 0, 0, { seed: r(5 + i), wear: 0.8, scale: 0.95 }).prop(goods[(first + i) % 5]!, 0, 0.12, 0, { seed: r(9 + i), scale: 1.1 }).pop();
    }
    w.prop('bulb_bare', 1.1, 2.05, 0.6, { glow: 1 });
    w.surface(Mat.rubber, 0x141516).cable([1.1, 2.02, 0.6], [1.5, 2.3, 0], 0.06, 0.006, 3);
    w.light('point', 1.1, 1.55, 0.7, { color: TUNGSTEN, power: 80, w: 0.08, shadow: 0.6, range: 8 });
    w.anchor('stall', 2.35, 0, 0.45).anchor('counter', 0.6, 0, 0.95).anchor('counter', 1.5, 0, 0.95);
  },
};

/** Shirts on a rail, a mirror for those who want to see. */
const clothes: Cluster = {
  wide: 2.1,
  deep: 0.9,
  draw(w, r) {
    const [a, b, h] = [0.15, 1.75, 1.62];
    w.stream('detail').surface(Mat.steel, 0x9da3a5, { wear: 0.6 }).tube([[a, 0.02, 0.45], [a, h, 0.45], [b, h, 0.45], [b, 0.02, 0.45]], 0.014, 6);
    for (const x of [a, b]) w.tube([[x, 0.03, 0.15], [x, 0.03, 0.75]], 0.012, 5);
    const n = 11;
    for (let i = 0; i < n; i++) {
      const x = a + 0.12 + ((b - a - 0.2) * i) / (n - 1);
      const s = r(1 + i);
      const [half, low] = [0.2 + s * 0.05, h - 0.62 - s * 0.35];
      w.stream('foliage').surface(Mat.fabric, pick([0x7a3a34, 0x33485a, 0xb8b0a0, 0x4a5a48, 0x8a6a3a, 0x2a2c30, 0x9a7a88], (s * 7.7) % 1), { wear: 0.5 });
      const lean = (s - 0.5) * 0.08;
      w.quad([x, h - 0.14, 0.45 - half * 0.5], [x + lean, low, 0.45 - half], [x + lean, low, 0.45 + half], [x, h - 0.14, 0.45 + half * 0.5]);
      w.quad([x, h - 0.14, 0.45 - half * 0.5], [x, h - 0.14, 0.45 + half * 0.5], [x, h - 0.05, 0.47], [x, h - 0.05, 0.43]);
    }
    w.stream('detail').surface(Mat.chrome, 0xc8ccd0, { wear: 0.4 }).push().translate(1.95, 0.05, 0.3).rotate('y', -0.5).rotate('x', -0.08).rect(-0.2, 0, 0.2, 1.45, 0.02).surface(Mat.wood, 0x4a3a2c).box(-0.23, -0.03, 0, 0.23, 1.48, 0.015, '').pop();
    w.anchor('counter', 0.55, 0, 0.8).anchor('counter', 1.35, 0, 0.85);
  },
};

/** Parcel lockers with a small screen. */
const lockers: Cluster = {
  wide: 2.3,
  deep: 0.6,
  draw(w, r) {
    const tint = pick([0x3f5a5f, 0x8a8f90, 0x8f7430, 0x5a4a5f], r(0));
    w.stream('core').surface(Mat.metal, tint, { wear: 0.6 }).box(0.05, 0.08, 0.02, 2.2, 1.95, 0.5, 'b').surface(Mat.darkMetal, 0x1c1e20).box(0.08, 0, 0.05, 2.17, 0.08, 0.46, 'b');
    w.stream('detail').surface(Mat.metal, tint, { wear: 0.8 });
    for (let i = 0; i < 5; i++) {
      if (i === 2) continue;
      for (let y = 0.12, j = 0; y < 1.8; j++) {
        const h = [0.3, 0.45, 0.6][Math.floor(r(5 + i * 5 + j) * 3)]!;
        const top = Math.min(1.9, y + h);
        const open = r(40 + i * 5 + j) < 0.05;
        if (open) w.surface(Mat.rubber, 0x0c0d0d).rect(0.08 + i * 0.42, y, 0.46 + i * 0.42, top - 0.02, 0.503).surface(Mat.metal, tint, { wear: 0.8 });
        else w.box(0.08 + i * 0.42, y, 0.5, 0.46 + i * 0.42, top - 0.02, 0.512, 'k');
        y = top;
      }
    }
    w.surface(Mat.darkMetal, 0x202326).box(0.92, 0.12, 0.5, 1.3, 1.88, 0.515, 'k');
    w.stream('core').surface(Mat.screen, 0xffffff, { glow: 0.22, seed: screenSeed('noodles', r(2)) }).rect(0.97, 1.2, 1.25, 1.5, 0.518, [0, 0, 1, 1]);
    w.light('rect', 1.11, 1.35, 0.54, { color: 0xbfd8ff, power: 260, w: 0.28, h: 0.3, mode: 1, range: 4 });
    if (r(3) < 0.4) w.decal('stickers', 0.95, 0.6, 1.27, 1, 0.518, { seed: r(4) });
    w.anchor('counter', 1.1, 0, 0.7);
  },
};

/** Drum of power cable, waiting for the men who will lay it. */
const cableDrum: Cluster = {
  wide: 2,
  deep: 1.1,
  draw(w, r) {
    const R = 0.62 + r(0) * 0.2;
    w.stream('detail').push().translate(0.8, R, 0.55).rotate('y', (r(1) - 0.5) * 0.3).rotate('x', Math.PI / 2);
    w.surface(Mat.plywood, 0x8f7a5c, { wear: 1 });
    for (const y of [-0.36, 0.3]) w.cylinder(0, y, 0, y + 0.06, R, R, 18, 'both');
    w.surface(Mat.rubber, pick([0x17181a, 0x8a3f28, 0x2a4a5a], r(2)), { wear: 0.6 }).cylinder(0, -0.3, 0, 0.3, R * 0.72, R * 0.72, 16, 'none').pop();
    w.surface(Mat.timber, 0x5a4d41).box(0.8 + R * 0.7, 0, 0.3, 0.92 + R * 0.7, 0.12, 0.8, 'b');
    if (r(3) < 0.6) w.prop('traffic_cone', 1.85, 0, 0.6, { yaw: r(4) * 6, seed: r(4), wear: 0.9 });
  },
};

/** Welder's corner. */
const welder: Cluster = {
  wide: 2.4,
  deep: 1,
  draw(w, r) {
    w.stream('detail').prop('welding_cart', 0.5, 0, 0.42, { yaw: (r(0) - 0.5) * 0.4, seed: r(0), wear: 0.8 });
    if (r(1) < 0.5) w.prop('compressor', 1.6, 0, 0.42, { seed: r(2), wear: 0.8, scale: 0.85 });
    else stack(w, ['crate_metal', 'crate_metal', 'crate_metal'], 1.55, 0, 0.4, r, 3, 0.05);
    w.surface(Mat.rust, 0x6a5040, { wear: 1 });
    for (let i = 0; i < 4; i++) w.tube([[0.9 + i * 0.03, 0.04 + (i % 2) * 0.05, 0.85 + i * 0.05], [2.35 - r(6 + i) * 0.3, 0.04 + (i % 2) * 0.05, 0.88 + i * 0.05]], 0.025, 6);
  },
};

/** Wok, pots and three low tables: a kitchen that opens when the offices close. */
const wok: Cluster = {
  wide: 2.9,
  deep: 1.9,
  draw(w, r) {
    w.stream('detail').prop('wok_burner', 0.4, 0, 0.45, { seed: r(0), wear: 0.8 }).prop('stove', 1, 0, 0.4, { seed: r(1), wear: 0.8 }).prop('steamer', 1, 0.86, 0.4, { yaw: r(2) * 6, seed: r(2) }).prop('gas_bottle', 1.45, 0, 0.3, { seed: r(3), wear: 0.8, scale: 1.2 });
    const [x, z] = [2.1, 1];
    w.prop('table_round', x, 0, z, { seed: r(4), wear: 0.8, scale: 0.85, tint: pick([0xffffff, 0xb0c0c8, 0xc8a898], r(5)) });
    for (let i = 0; i < 2 + Math.floor(r(6) * 2); i++) {
      const a = 0.9 + i * 2 + r(7 + i) * 0.4;
      at(w, x + Math.sin(a) * 0.62, 0, z + Math.cos(a) * 0.62, a + Math.PI, () => {
        w.prop('stool_plastic', 0, 0, 0, { tint: pick([0xc05040, 0x5078a0, 0xe0d8c8, 0x5a8a5a], r(10)), seed: r(7 + i) });
        w.anchor('seat', 0, 0.45, 0);
      });
    }
    w.prop('bowl_noodle', x - 0.12, 0.64, z + 0.12, { seed: r(11) }).prop('bottle_dark', x + 0.14, 0.64, z - 0.1, { seed: r(12) });
    w.surface(Mat.galvanised, 0x8b9092).cylinder(0.72, 0, 0.12, 2.15, 0.014, 0.014, 6, 'none').tube([[0.72, 2.14, 0.12], [0.72, 2.2, 0.5], [0.72, 2.1, 0.72]], 0.012, 5);
    w.prop('bulb_bare', 0.72, 2.1, 0.72, { glow: 1 });
    w.light('point', 0.72, 1.6, 0.72, { color: TUNGSTEN, power: 95, w: 0.08, shadow: 0.7, range: 9 });
    w.light('point', 0.4, 0.75, 0.5, { color: 0xff7a34, power: 18, w: 0.3, mode: 2 });
    w.anchor('steam', 0.4, 0.82, 0.45, 0.65, 0xf4e6d8).anchor('steam', 1, 1.24, 0.4, 0.4, 0xf4e6d8);
    facing(w, 'stall', 0.65, 1.05);
    queue(w, 1.2, 1.75, 2, -1);
  },
};

/** Scooters nosed in side by side, no two of a colour. */
const scooters: Cluster = {
  wide: 2.4,
  deep: 1.9,
  draw(w, r) {
    const first = Math.floor(r(0) * 4);
    w.stream('detail');
    for (let i = 0; i < 2 + Math.floor(r(1) * 2); i++) w.prop('scooter', 0.45 + i * 0.78, 0, 0.95 + (r(2 + i) - 0.5) * 0.2, { yaw: (r(5 + i) - 0.5) * 0.3 + (r(8 + i) < 0.25 ? Math.PI : 0), tint: LACQUERS[(first + i) % 4]!, seed: r(2 + i), wear: 0.5 + r(5 + i) * 0.4 });
  },
};

/** Picnic table left out in the rain. */
const picnic: Cluster = {
  wide: 2.4,
  deep: 2.1,
  draw(w, r) {
    w.stream('detail').prop('table_picnic', 1.2, 0, 1.05, { yaw: Math.PI / 2 + (r(0) - 0.5) * 0.1, scale: 0.72, seed: r(0), wear: 0.8 });
    if (r(1) < 0.6) w.prop('bottle_green', 1.05, 0.55, 1, { seed: r(2) }).prop('cans', 1.35, 0.55, 1.1, { yaw: r(3) * 3, seed: r(3), scale: 0.8 });
    if (r(4) < 0.5) w.prop('umbrella', 0.4, 0, 0.3, { yaw: r(5) * 6, seed: r(5), tint: pick([0x7a3a34, 0x33485a, 0xb8b0a0], r(5)) });
  },
};

/** Where the smokers of three offices and a kitchen meet: an ash bin or a tin on a post, a stool, empty cans. */
const ashtray: Cluster = {
  wide: 1.7,
  deep: 0.75,
  draw(w, r) {
    const x = 0.75 + r(0) * 0.2;
    const kind = r(1);
    w.stream('detail');
    if (kind < 0.4) {
      w.surface(Mat.steel, 0x8f9496, { wear: 0.8 }).cylinder(x, 0, 0.36, 0.72, 0.14, 0.14, 14, 'none').cylinder(x, 0.72, 0.36, 0.76, 0.165, 0.165, 14, 'both');
      w.surface(Mat.gravel, 0x9a958a, { wear: 0.8 }).cylinder(x, 0.76, 0.36, 0.764, 0.14, 0.14, 12, 'top');
    } else if (kind < 0.7) {
      // A paint tin wired to a post.
      w.surface(Mat.rust, 0x7a5a48, { wear: 1 }).cylinder(x, 0, 0.24, 1.1, 0.02, 0.02, 6, 'none').cylinder(x, 0.86, 0.34, 1.06, 0.085, 0.085, 12, 'none').cylinder(x, 0.96, 0.34, 0.965, 0.08, 0.08, 10, 'top');
    } else w.prop('barrel_steel', x, 0, 0.36, { yaw: r(2) * 6, seed: r(2), wear: 1, scale: 0.85 }).prop('cans', x + 0.05, 0.77, 0.34, { yaw: r(3) * 6, seed: r(3), scale: 0.8 });
    w.prop(r(4) < 0.5 ? 'stool_plastic' : 'crate_plastic_red', 0.2, 0, 0.3, { yaw: r(5) * 6, seed: r(5), wear: 0.9 });
    w.anchor('seat', 0.2, r(4) < 0.5 ? 0.45 : 0.3, 0.3);
    if (r(6) < 0.6) w.prop('cans', 1.45, 0, 0.2, { yaw: r(7) * 6, seed: r(7) });
    ring(w, 'smokers', x, 0.4, 0.75, 2 + Math.floor(r(9) * 2.9), r(10));
  },
};

const CLUSTERS = { machines, rubbish, delivery, kitchen, bikes, cabinets, pots, supper, drums, pallets, generator, shut, planterBench, shrubs, cart, terrace, bar, basin, trough, booth, shelter, notices, movedOut, repair, altar, decorators, collector, game, rack, trolley, barrels, greens, clothes, lockers, cableDrum, welder, wok, scooters, picnic, ashtray, granite, sculpture, guardPost, taxiStand, kiosk, crane, nets, landed, hut, hauled, container, buoys, tetrapods, crabPots, timber, hawsers } as const satisfies Record<string, Cluster>;
type Kind = keyof typeof CLUSTERS;
const NAMES = Object.keys(CLUSTERS) as Kind[];
/** Groups further apart than this may be alike, metres. */
const REACH = 18;
type Pools = Record<StyleId, Record<Character, readonly Kind[]>>;

/** What collects in the dead corners between houses, by the kind of street. */
const CORNERS: Pools = {
  0: {
    living: ['notices', 'machines', 'bikes', 'pots', 'booth', 'game', 'altar', 'repair', 'movedOut', 'ashtray'],
    market: ['notices', 'greens', 'machines', 'kitchen', 'clothes', 'shut', 'collector', 'barrels', 'altar'],
    service: ['ashtray', 'rubbish', 'delivery', 'kitchen', 'cabinets', 'collector', 'decorators', 'rack', 'trolley'],
    wide: ['notices', 'machines', 'cabinets', 'booth', 'shut', 'movedOut', 'rubbish', 'bikes'],
  },
  1: {
    living: ['notices', 'pots', 'bikes', 'altar', 'game', 'supper', 'machines', 'barrels'],
    market: ['ashtray', 'notices', 'kitchen', 'greens', 'barrels', 'supper', 'clothes', 'machines', 'altar', 'shut'],
    service: ['ashtray', 'kitchen', 'rubbish', 'delivery', 'collector', 'rack', 'cabinets', 'repair', 'pots'],
    wide: ['pots', 'bikes', 'machines', 'game', 'altar', 'rubbish', 'shut'],
  },
  2: {
    living: ['granite', 'guardPost', 'kiosk', 'ashtray', 'shrubs', 'machines', 'lockers', 'taxiStand', 'bikes', 'pots'],
    market: ['kiosk', 'granite', 'machines', 'shrubs', 'lockers', 'clothes', 'taxiStand', 'booth'],
    service: ['guardPost', 'ashtray', 'cabinets', 'delivery', 'lockers', 'rack', 'trolley', 'rubbish'],
    wide: ['granite', 'guardPost', 'taxiStand', 'kiosk', 'ashtray', 'notices', 'shrubs', 'booth', 'machines', 'bikes'],
  },
  3: {
    living: ['ashtray', 'notices', 'drums', 'game', 'bikes', 'machines', 'trolley', 'repair'],
    market: ['kitchen', 'barrels', 'machines', 'supper', 'delivery', 'shut'],
    service: ['ashtray', 'drums', 'pallets', 'welder', 'generator', 'cableDrum', 'trolley', 'rubbish', 'rack'],
    wide: ['notices', 'pallets', 'drums', 'cableDrum', 'generator', 'shut', 'welder', 'decorators'],
  },
  4: { living: [], market: [], service: [], wide: [] },
  5: {
    living: ['trough', 'bar', 'notices', 'machines', 'lockers', 'bikes', 'booth', 'game'],
    market: ['bar', 'trough', 'clothes', 'machines', 'greens', 'notices', 'shut', 'booth'],
    service: ['ashtray', 'lockers', 'cabinets', 'delivery', 'machines', 'trolley', 'rack', 'decorators'],
    wide: ['trough', 'bar', 'booth', 'notices', 'machines', 'lockers', 'movedOut', 'bikes'],
  },
};

/** What people set up where there is room, facing the open. */
const PLACES: Pools = {
  0: {
    living: ['planterBench', 'supper', 'scooters', 'picnic', 'cart', 'game', 'shelter'],
    market: ['cart', 'wok', 'supper', 'greens', 'barrels', 'clothes', 'shut'],
    service: ['pallets', 'delivery', 'collector', 'repair', 'cableDrum', 'scooters', 'shut'],
    wide: ['shelter', 'planterBench', 'scooters', 'cart', 'movedOut', 'decorators'],
  },
  1: {
    living: ['supper', 'planterBench', 'pots', 'game', 'picnic', 'scooters'],
    market: ['wok', 'cart', 'supper', 'barrels', 'greens', 'clothes', 'game'],
    service: ['repair', 'pots', 'collector', 'delivery', 'bikes', 'kitchen', 'trolley'],
    wide: ['planterBench', 'cart', 'supper', 'scooters', 'pots', 'picnic'],
  },
  2: {
    living: ['granite', 'sculpture', 'terrace', 'cart', 'kiosk', 'planterBench', 'shelter', 'taxiStand'],
    market: ['cart', 'terrace', 'kiosk', 'granite', 'shrubs', 'clothes', 'greens', 'bikes'],
    service: ['cabinets', 'shrubs', 'delivery', 'scooters', 'decorators', 'planterBench', 'trolley'],
    wide: ['granite', 'sculpture', 'taxiStand', 'cart', 'shelter', 'kiosk', 'terrace', 'planterBench', 'bikes'],
  },
  3: {
    living: ['supper', 'game', 'pallets', 'bikes', 'planterBench', 'drums'],
    market: ['wok', 'barrels', 'supper', 'delivery', 'cart', 'drums'],
    service: ['pallets', 'cableDrum', 'drums', 'welder', 'delivery', 'trolley', 'collector'],
    wide: ['cableDrum', 'pallets', 'shelter', 'drums', 'movedOut', 'decorators'],
  },
  4: {
    living: ['notices', 'planterBench', 'pots', 'supper', 'picnic', 'game', 'altar', 'bikes'],
    market: ['notices', 'greens', 'wok', 'pots', 'cart', 'clothes', 'barrels'],
    service: ['ashtray', 'collector', 'pots', 'pallets', 'repair', 'trolley', 'drums'],
    wide: ['notices', 'planterBench', 'picnic', 'pots', 'bikes', 'shut', 'game'],
  },
  5: {
    living: ['basin', 'terrace', 'bar', 'planterBench', 'notices', 'scooters', 'lockers'],
    market: ['bar', 'cart', 'terrace', 'basin', 'clothes', 'greens', 'wok'],
    service: ['lockers', 'delivery', 'scooters', 'cabinets', 'trolley', 'planterBench'],
    wide: ['basin', 'shelter', 'planterBench', 'bar', 'terrace', 'notices', 'cart', 'bikes'],
  },
};

/** What a dock is for where nobody lives: what can be seen from afar, and what lies between that. */
const DOCKS: Record<StyleId, readonly [large: readonly Kind[], small: readonly Kind[]]> = {
  0: [['crane', 'hut', 'nets', 'container', 'hauled'], ['landed', 'buoys', 'tetrapods', 'crabPots', 'hawsers']],
  1: [['hut', 'nets', 'hauled', 'crane', 'timber'], ['crabPots', 'landed', 'hawsers']],
  2: [['crane', 'container', 'buoys', 'timber'], ['tetrapods', 'hawsers', 'cableDrum', 'landed']],
  3: [['crane', 'container', 'hut', 'timber'], ['drums', 'cableDrum', 'tetrapods', 'hawsers', 'pallets']],
  4: [['hauled', 'nets', 'hut', 'timber'], ['crabPots', 'buoys', 'hawsers', 'landed']],
  5: [['buoys', 'hut', 'hauled', 'crane', 'nets'], ['landed', 'crabPots', 'tetrapods']],
};
/** Share of the first. */
const LARGE = 0.6;
/** Metres between two cells with something to do for their dock, at least. */
const DOCK = 11;
const docks = new WeakMap<Grid, readonly number[]>();
/** The cells that have. */
function docksOn(grid: Grid): readonly number[] {
  let at = docks.get(grid);
  if (!at) {
    const { centers, cellCount } = grid;
    const far = (a: number, b: number): boolean => Math.hypot(centers[a * 2]! - centers[b * 2]!, centers[a * 2 + 1]! - centers[b * 2 + 1]!) > DOCK;
    const cells = Array.from({ length: cellCount }, (_, c) => c).sort((a, b) => hash(a, 7, 832) - hash(b, 7, 832));
    at = cells.reduce<number[]>((all, c) => (all.every((n) => far(n, c)) ? [...all, c] : all), []);
    docks.set(grid, at);
  }
  return at;
}

/**
 * What stands in the corner or along the quay that starts at each grid corner, and on the cells of a dock where nobody lives; like groups
 * keep their distance.
 */
export const clustersOf = perDistrict((grid, style) => {
  const { verts } = grid;
  const pool = (pools: Pools) => {
    const ids = Object.fromEntries(CHARACTERS.map((c) => [c, pools[style][c].map((k) => NAMES.indexOf(k))])) as Record<Character, number[]>;
    return (v: number) => ids[characterAt(style, verts[v * 2]!, verts[v * 2 + 1]!)];
  };
  const [corners, places] = [pool(CORNERS), pool(PLACES)];
  const corner = spread(verts, corners, 830, REACH);
  const place = spread(verts, (v) => places(v).filter((k) => k !== corner[v]), 831, REACH);
  const get = (kinds: Int16Array) => (v: number): Cluster | null => (kinds[v]! < 0 ? null : CLUSTERS[NAMES[kinds[v]!]!]);
  const sites = docksOn(grid);
  const pools = sites.map((c) => (hash(c, 7, 834) < LARGE ? DOCKS[style] : DOCKS[style].toReversed()));
  const first = spread(sites.flatMap((c) => [grid.centers[c * 2]!, grid.centers[c * 2 + 1]!]), (i) => pools[i]![0]!.map((k) => NAMES.indexOf(k)), 833, 90);
  /** What a dock is for, then what else it might be where there is no room for that. */
  const sets = new Map(sites.map((c, i) => {
    const [own, others] = pools[i]! as [readonly Kind[], readonly Kind[]];
    const from = own.indexOf(NAMES[first[i]!]!);
    return [c, [...own.slice(from), ...own.slice(0, from), ...others].map((k): Cluster => CLUSTERS[k])];
  }));
  return { corner: get(corner), place: get(place), dock: (cell: number): readonly Cluster[] => sets.get(cell) ?? [] };
});
