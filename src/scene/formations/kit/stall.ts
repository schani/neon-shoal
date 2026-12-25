import { Mat, type PropName } from '../../../engine';
import { cloth } from '../../architecture/parts/common/cloth';
import { FLUORESCENT, TUNGSTEN } from '../../architecture/parts/common/lamps';
import type { Stage } from '../stage';
import { bareBulb } from './cabin';
import { bar, drape } from './shapes';

/** Tarpaulins that have seen some years of rain. */
const TARPS = [0x5d7480, 0x77745c, 0x8b5a4c, 0xaaa394, 0x5f7566, 0x7d8084] as const;
type Pick = (k: number) => number;

const HALF = 1.35;
const DEEP = 1.45;
/** Height of the counter. */
const TOP = 0.84;

/** Market stall 2.7 m wide, open to +z, its back at z = 0: poles, a slack tarpaulin, a counter and one trade. */
export function stall(s: Stage, seed: number, index: number): void {
  const { w } = s;
  const pick: Pick = (k) => (seed * (7.3 + k * 3.7) + k * 0.31 + index * 0.173) % 1;
  const trade = [kitchen, produce, fish, produce, tea, junk][(Math.floor(seed * 6) + index) % 6]!;
  const tarp = TARPS[Math.floor(pick(1) * TARPS.length)]!;
  const [back, front] = [2.98 + 0.16 * pick(2), 2.68 + 0.12 * pick(3)];

  // Scaffold poles lashed together, guyed out to the front.
  w.stream('detail').surface(Mat.galvanised, 0x9a968c, { wear: 0.85 });
  const lean = (k: number): number => (pick(k) - 0.5) * 0.05;
  for (const [i, x] of [-HALF, HALF].entries()) {
    w.tube([[x + lean(i + 4), 0, 0.1], [x, back, 0.08]], 0.022, 6);
    w.tube([[x + lean(i + 6), 0, DEEP], [x, front + 0.08, DEEP + 0.02]], 0.022, 6);
    w.tube([[x, back - 0.04, -0.05], [x, front, DEEP + 0.35]], 0.018, 6);
  }
  w.tube([[-HALF - 0.2, back, 0.08], [HALF + 0.2, back, 0.08]], 0.02, 6).tube([[-HALF - 0.25, front + 0.06, DEEP + 0.02], [HALF + 0.25, front + 0.06, DEEP + 0.02]], 0.02, 6);
  w.stream('core').surface(Mat.tarp, tarp, { wear: 0.85 });
  const e = 0.32;
  drape(w, [[-HALF - e, front - 0.08, DEEP + 0.55], [HALF + e, front - 0.05, DEEP + 0.5], [HALF + e, back + 0.05, -0.15], [-HALF - e, back + 0.02, -0.12]], 0.13, seed, 10, 5);
  // Skirt of the tarpaulin hangs over the front, tied up at one side; a cloth closes the back.
  w.push().translate(0, 0, DEEP + 0.53);
  cloth(w, -HALF - e, HALF + e, front - 0.07, 0.2, 0, { folds: 4, depth: 0.025, seed, rows: 1 });
  w.pop();
  w.surface(Mat.tarp, TARPS[Math.floor(pick(9) * TARPS.length)]!, { wear: 0.8 });
  cloth(w, -HALF, HALF, back - 0.05, back - 0.25, 0.04, { folds: 2.5, depth: 0.05, seed: pick(10), rows: 3 });
  if (pick(11) > 0.45) {
    const x = pick(12) > 0.5 ? HALF : -HALF;
    w.push().translate(x, 0, 0.75).rotate('y', Math.PI / 2);
    cloth(w, -0.66, 0.6, front, 1.5, 0, { folds: 1.6, depth: 0.05, seed: pick(13), rows: 3 });
    w.pop();
  }
  w.stream('detail').surface(Mat.fabric, 0x8f866f, { wear: 0.6 });
  for (const [i, x] of [-HALF, HALF].entries()) w.tube([[x, front + 0.04, DEEP + 0.02], [x + (i ? 0.45 : -0.45), 0.02, DEEP + 0.62]], 0.006, 3);

  trade(s, pick);

  // What stands behind and beside.
  const stock: readonly PropName[] = ['crate_plastic_yellow', 'styrofoam_box', 'cardboard_box', 'crate_plastic_red', 'container_plastic', 'crate_plastic_pink'];
  const side = pick(20) > 0.5 ? 1 : -1;
  for (let i = 0; i < 4; i++) {
    const name = stock[Math.floor(pick(21 + i) * stock.length)]!;
    w.prop(name, side * (HALF + 0.42 + (i % 2) * 0.06), i < 2 ? i * 0.29 : 0, i < 2 ? 0.35 : 0.35 + (i - 1) * 0.5, { yaw: Math.PI / 2 + (pick(30 + i) - 0.5) * 0.5, wear: 0.75, seed: pick(i + 34) });
  }
  if (pick(40) > 0.55) w.prop('gas_bottle', -side * (HALF - 0.25), 0, 0.3, { wear: 0.7 });
  if (pick(41) > 0.6) w.prop('trash_bag', -side * (HALF + 0.35), 0, 0.3, { yaw: pick(42) * 6 });
  s.spot('stall', 0, 0, 0.42, 0.5);
}

/** Folding tables under a cloth or boards on crates. */
function counter(s: Stage, pick: Pick, x0: number, x1: number, covered = true): void {
  const { w } = s;
  w.stream('detail').surface(Mat.wood, 0x8d7a64, { wear: 0.75 });
  for (let i = 0; i < 4; i++) {
    const z = DEEP - 0.66 + i * 0.155;
    w.bevelBox(x0 - 0.02 * pick(50 + i), TOP - 0.035, z, x1 + 0.02 * pick(54 + i), TOP, z + 0.148, 0.006);
  }
  w.surface(Mat.galvanised, 0x8f8b82, { wear: 0.85 });
  for (const x of [x0 + 0.12, x1 - 0.12]) for (const z of [DEEP - 0.58, DEEP - 0.12]) bar(w, [x, 0, z], [x, TOP - 0.03, z], 0.032);
  if (!covered) return;
  w.surface(Mat.fabric, [0x7c7466, 0x5a646a, 0x7d5a4e, 0x8d8676][Math.floor(pick(58) * 4)]!, { wear: 0.7 });
  cloth(w, x0 - 0.02, x1 + 0.02, TOP + 0.004, TOP - 0.14, DEEP - 0.035, { folds: (x1 - x0) * 2.2, depth: 0.03, seed: pick(59), rows: 2 });
}

const buyers = (s: Stage, places: readonly (readonly [number, number])[]): void => {
  for (const [x, z] of places) s.spot('browse', x, 0, DEEP + z, 0.45, Math.PI);
};

/** Soup and dumplings: the steam stands between the lamp and the guests. */
function kitchen(s: Stage, pick: Pick): void {
  const { w } = s;
  counter(s, pick, -HALF + 0.05, HALF - 0.75, false);
  w.stream('core').surface(Mat.steel, 0xc9c6bd, { wear: 0.8 }).box(-HALF + 0.03, TOP, DEEP - 0.68, HALF - 0.72, TOP + 0.012, DEEP - 0.02, 'b');
  w.stream('detail').surface(Mat.rustCorrugated, 0xffffff, { wear: 0.6 }).box(-HALF + 0.05, 0.08, DEEP - 0.07, HALF - 0.75, TOP - 0.05, DEEP - 0.05, 'k');
  w.prop('wok_burner', HALF - 0.38, 0, DEEP - 0.42, { yaw: 0.4 });
  for (const [x, n] of [[-0.98, 1], [-0.55, 2]] as const) for (let i = 0; i < n; i++) w.prop('steamer', x, TOP + 0.012 + i * 0.4, DEEP - 0.36, { yaw: i + x, scale: 0.98 });
  w.prop('pot_brass', -0.12, TOP + 0.012, DEEP - 0.42, { scale: 1.25, wear: 0.7 }).prop('pot_enamel', 0.25, TOP + 0.012, DEEP - 0.5);
  for (let i = 0; i < 5; i++) w.prop('bowl_noodle', 0.2 + (i % 2) * 0.2, TOP + 0.012 + Math.floor(i / 2) * 0.035, DEEP - 0.2, { yaw: i });
  w.prop('bottle_dark', 0.52, TOP + 0.012, DEEP - 0.55).prop('bottle_green', 0.5, TOP + 0.012, DEEP - 0.42);
  w.anchor('steam', -0.55, TOP + 0.85, DEEP - 0.36, 0.2, 0xf4ece0).anchor('steam', -0.1, TOP + 0.4, DEEP - 0.4, 0.36, 0xf4ece0).anchor('smoke', HALF - 0.38, 1.05, DEEP - 0.42, 0.45, 0xd8ccbc);
  w.light('point', HALF - 0.38, 0.62, DEEP - 0.25, { color: 0x6a9cff, power: 14, w: 0.3, mode: 2, range: 2.5 });
  bareBulb(w, -0.4, 2.78, DEEP - 0.5, 0.42, 300);
  bareBulb(w, 0.8, 2.74, DEEP - 0.35, 0.36, 170);
  // Low table and stools out on the pavement.
  w.prop('table_round', -0.55, 0, DEEP + 1.35, { scale: 0.86, wear: 0.8 }).prop('bowl_noodle', -0.62, 0.645, DEEP + 1.28).prop('bottle_dark', -0.42, 0.645, DEEP + 1.45, { scale: 0.8 });
  for (const [x, z, turn] of [[-1.15, 1.35, Math.PI / 2], [-0.55, 1.98, Math.PI]] as const) {
    w.prop('stool_plastic', x, 0, DEEP + z, { tint: pick(60) > 0.5 ? 0xb06a58 : 0x6f8a98, wear: 0.7 });
    s.spot('seat', x, 0.45, DEEP + z, 0.4, turn);
  }
  buyers(s, [[0.45, 0.55], [0.75, 1.25], [0.6, 2.0]]);
}

const HEAPS: readonly PropName[] = ['fruit_pears', 'fruit_limes', 'fruit_lychees', 'veg_onions', 'veg_sweet_potatoes'];

/** Fruit and roots in crates, tipped towards the street under low bulbs. */
function produce(s: Stage, pick: Pick): void {
  const { w } = s;
  counter(s, pick, -HALF + 0.03, HALF - 0.03);
  for (let row = 0; row < 2; row++)
    for (let i = 0; i < 5; i++) {
      if (row && i === 2) continue;
      const x = -HALF + 0.31 + i * 0.52;
      const [y, z] = row ? [0.36, DEEP + 0.24] : [TOP + 0.1, DEEP - 0.33];
      w.push().translate(x, y, z).rotate('x', 0.3);
      w.prop(row ? 'crate_wood' : 'crate_plastic_yellow', 0, -0.13, 0, { scale: row ? 0.6 : 0.96, tint: [0xffffff, 0xb0b8a8, 0xc8a898][Math.floor(pick(60 + i) * 3)]!, wear: 0.7, seed: pick(i + 66) });
      w.prop(HEAPS[Math.floor(pick(70 + i + row * 6) * 5)]!, 0, row ? 0.06 : 0.02, 0.01, { yaw: (pick(80 + i) - 0.5) * 0.3, seed: pick(i + 90) });
      w.pop();
      if (row) w.prop('crate_plastic_red', x, 0, DEEP + 0.22, { yaw: Math.PI / 2, wear: 0.8, scale: 0.9 });
    }
  w.prop('basket', 0.05, TOP + 0.33, DEEP - 0.62, { yaw: 0.4 });
  bareBulb(w, -0.72, 2.78, DEEP - 0.2, 0.5, 260);
  bareBulb(w, 0.7, 2.78, DEEP - 0.25, 0.4, 260);
  buyers(s, [[-0.65, 0.95], [0.6, 1.05]]);
}

/** Boxes of ice under a cold tube, meltwater on the ground. */
function fish(s: Stage, pick: Pick): void {
  const { w } = s;
  counter(s, pick, -HALF + 0.03, HALF - 0.03, false);
  for (let i = 0; i < 4; i++) {
    const x = -HALF + 0.36 + i * 0.66;
    w.push().translate(x, TOP + 0.04, DEEP - 0.34).rotate('x', 0.18);
    w.stream('detail').surface(Mat.plastic, 0xd4d4cc, { wear: 0.6 });
    for (const [x0, z0, x1, z1] of [[-0.31, 0.19, 0.31, 0.22], [-0.31, -0.22, 0.31, -0.19], [-0.31, -0.19, -0.28, 0.19], [0.28, -0.19, 0.31, 0.19]] as const) w.box(x0, 0, z0, x1, 0.2, z1, 'b');
    // Crushed ice, heaped.
    w.surface(Mat.marble, 0xe2ecf0, { wear: 0 });
    const n = 5;
    const first = w.count;
    for (let a = 0; a <= n; a++)
      for (let b = 0; b <= n; b++) {
        const [u, v] = [a / n - 0.5, b / n - 0.5];
        w.vertex(u * 0.56, 0.15 + 0.05 * (1 - 4 * u * u) * (1 - 4 * v * v) + 0.012 * Math.sin(a * 5 + b * 3 + i), v * 0.38, u * 0.4, 1, v * 0.4, u, v);
      }
    for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
      const q = first + a * (n + 1) + b;
      w.tri(q, q + 1, q + n + 2);
      w.tri(q, q + n + 2, q + n + 1);
    }
    // Fish side by side, heads to the street.
    const lie = (pick(i + 75) - 0.5) * 2.2;
    for (let k = 0; k < 4; k++) fishBody(s, -0.18 + k * 0.12 + (pick(k + i * 5) - 0.5) * 0.04, 0.2 + 0.012 * (k % 2), (pick(k + i * 3) - 0.5) * 0.06, 0.27 + 0.07 * pick(k + 60), lie + (pick(k + i * 7) - 0.5) * 0.5, pick(i + 70) > 0.6 ? 0xb88674 : 0xa9b2b2);
    w.pop();
  }
  w.prop('bucket', HALF - 0.3, 0, DEEP + 0.3, { yaw: 1 }).prop('styrofoam_box', -HALF + 0.3, 0, DEEP + 0.32, { yaw: 0.2 }).prop('styrofoam_box', -HALF + 0.34, 0.32, DEEP + 0.3, { yaw: 0.35 });
  w.prop('tube_light', -0.45, 2.12, DEEP - 0.25, { glow: 1 }).prop('tube_light', 0.5, 2.12, DEEP - 0.25, { glow: 1 });
  for (const x of [-0.45, 0.5]) {
    w.stream('detail').surface(Mat.rubber, 0x1b1b1a).tube([[x - 0.3, 2.12, DEEP - 0.25], [x - 0.3, 2.45, DEEP - 0.3]], 0.006, 3).tube([[x + 0.3, 2.12, DEEP - 0.25], [x + 0.3, 2.45, DEEP - 0.3]], 0.006, 3);
    w.light('tube', x, 2.07, DEEP - 0.25, { color: FLUORESCENT, power: 4200, w: 0.86, h: 0.04, shadow: 0.6 });
  }
  buyers(s, [[-0.6, 0.95], [0.65, 1.0]]);
}

/** One fish on its side, `long` metres, along z. */
function fishBody(s: Stage, x: number, y: number, z: number, long: number, turn: number, tint: number): void {
  const { w } = s;
  w.push().translate(x, y, z).rotate('y', turn);
  w.stream('detail').surface(Mat.steel, tint, { wear: 0.2 });
  const profile = [[0, 0.01], [0.08, 0.08], [0.25, 0.13], [0.5, 0.12], [0.75, 0.05], [0.86, 0.025], [1, 0.1]] as const;
  const seg = 6;
  const first = w.count;
  for (const [t, r] of profile)
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      const flat = t > 0.9 ? 0.06 : 0.45;
      w.vertex(Math.cos(a) * r * long, Math.sin(a) * r * long * flat + 0.01, (0.5 - t) * long, Math.cos(a) * flat, Math.sin(a), 0, i * 0.02, t * long);
    }
  for (let j = 0; j + 1 < profile.length; j++)
    for (let i = 0; i < seg; i++) {
      const p = first + j * (seg + 1) + i;
      const q = p + seg + 1;
      w.tri(p, p + 1, q + 1);
      w.tri(p, q + 1, q);
    }
  w.pop();
}

/** Tea and bottles, with stools at the counter. */
function tea(s: Stage, pick: Pick): void {
  const { w } = s;
  counter(s, pick, -HALF + 0.03, HALF - 0.03);
  w.stream('detail').surface(Mat.wood, 0x7c6a56, { wear: 0.7 });
  for (const y of [1.2, 1.55]) w.bevelBox(-HALF + 0.1, y, 0.12, HALF - 0.1, y + 0.03, 0.34, 0.006);
  for (const x of [-HALF + 0.12, 0, HALF - 0.12]) bar(w, [x, 0, 0.2], [x, 1.85, 0.2], 0.04);
  for (let i = 0; i < 16; i++) {
    const y = i % 2 ? 1.23 : 1.58;
    w.prop(pick(i + 60) > 0.5 ? 'bottle_dark' : 'bottle_green', -HALF + 0.25 + Math.floor(i / 2) * 0.3 + pick(i + 80) * 0.08, y, 0.23, { scale: 0.8 + 0.2 * pick(i + 90), yaw: i });
  }
  w.prop('teapot', -0.7, TOP + 0.004, DEEP - 0.35, { scale: 1.3, yaw: 0.6 }).prop('pot_brass', 0.55, TOP + 0.004, DEEP - 0.45).prop('cash_register', 0.98, TOP + 0.004, DEEP - 0.4, { scale: 0.62, wear: 0.6 });
  for (let i = 0; i < 6; i++) w.prop('teacup', -0.4 + (i % 3) * 0.13, TOP + 0.004, DEEP - 0.42 + Math.floor(i / 3) * 0.15, { yaw: i });
  w.anchor('steam', 0.55, TOP + 0.35, DEEP - 0.45, 0.35, 0xf4ece0);
  bareBulb(w, 0.1, 2.78, DEEP - 0.4, 0.4, 290);
  for (const x of [-0.75, 0.05]) {
    w.prop('stool_plastic', x, 0, DEEP + 0.42, { wear: 0.7, tint: 0x8a9a8c });
    s.spot('seat', x, 0.45, DEEP + 0.42, 0.35, Math.PI);
  }
  buyers(s, [[0.85, 0.7]]);
}

/** Second-hand sets, half of them still working. */
function junk(s: Stage, pick: Pick): void {
  const { w } = s;
  counter(s, pick, -HALF + 0.03, HALF - 0.03);
  const sets: readonly (readonly [PropName, number, number, number])[] = [['tv_crt', -1.02, TOP, 0.4], ['tv_crt', -0.5, TOP, 0.42], ['tv_wood', 0.12, TOP, 0.42], ['tv_crt', -0.78, TOP + 0.42, 0.44], ['microwave', 0.85, TOP, 0.42], ['tv_crt', 0.8, TOP + 0.3, 0.45]];
  sets.forEach(([name, x, y, z], i) => w.prop(name, x, y + 0.004, DEEP - z, { yaw: (pick(i + 60) - 0.5) * 0.4, glow: i % 3 === 1 ? 0 : 1, mode: 2, seed: pick(i + 70), wear: 0.7 }));
  w.light('rect', -0.75, TOP + 0.4, DEEP - 0.18, { color: 0x9cc4ff, power: 260, w: 0.7, h: 0.6, mode: 2 });
  w.prop('cans', 0.4, TOP + 0.004, DEEP - 0.2).prop('lantern_oil', 0.35, TOP + 0.47, DEEP - 0.42).prop('tool_chest', 0.7, 0, DEEP + 0.3, { yaw: 0.3, wear: 0.8 }).prop('cardboard_box', -0.4, 0, DEEP + 0.35, { yaw: 0.8 });
  bareBulb(w, 0.45, 2.78, DEEP - 0.55, 0.4, 190, TUNGSTEN);
  buyers(s, [[-0.55, 1.05], [0.5, 1.1]]);
}
