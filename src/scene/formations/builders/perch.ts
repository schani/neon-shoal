import { Mat, type PropName } from '../../../engine';
import { cloth, laundry } from '../../architecture/parts/common/cloth';
import { bulb, downlight, HALOGEN, TUNGSTEN } from '../../architecture/parts/common/lamps';
import { type Landmark, landmarkAt } from '../../architecture/parts/common/landmarks';
import { barsUp } from '../../architecture/parts/common/openings';
import { bareBulb } from '../kit/cabin';
import { crabPot, float, net, rope } from '../kit/harbour';
import { bulbString } from '../kit/lamps';
import { bar, mix3, type V3 } from '../kit/shapes';
import type { Stage } from '../stage';

/*
 * Plank balcony of a stilt house, its rail towards the open sea: no two in sight have the same lamp or the same use.
 */

const FLOOR = -0.06;
const DEEP = 1.35;
/** Depth of the beam between the posts. */
const BEAM = DEEP - 0.1;

/** `l` is the length of the balcony, `e` 1 or -1 for the end the lamp likes, `r` stable 0..1 values. */
interface Perch {
  l: number;
  e: number;
  r(k: number): number;
}
type Draw = (s: Stage, p: Perch) => void;
/** Place at t 0..1 along the balcony, counted from the end of the lamp. */
const at = ({ l, e }: Perch, t: number): number => (e > 0 ? l * t : l * (1 - t));
/** The end post of that side. */
const post = ({ l, e }: Perch): number => (e > 0 ? 0.35 : l - 0.35);
const pick = <T>(list: readonly T[], r: number): T => list[Math.min(list.length - 1, Math.floor(r * list.length))]!;

const PAPERS = [0xd8a05c, 0xc8482e, 0xe6d2a4, 0xb8543a, 0x9ab08a] as const;
const paper = (s: Stage, x: number, y: number, tint: number, long: boolean, scale = 1): void => {
  s.w.prop(long ? 'lantern_paper_long' : 'lantern_paper', x, y, BEAM, { tint, glow: 1, wear: 0.7, scale, yaw: x * 7 });
};

const LAMPS: readonly Draw[] = [
  (s, p) => {
    paper(s, at(p, 0.16), 1.96, pick(PAPERS, p.r(1)), true, 0.85);
    bulb(s.w, at(p, 0.16), 1.55, BEAM + 0.05, TUNGSTEN, 90, { w: 0.3, shadow: 0.5 });
  },
  (s, p) => {
    paper(s, at(p, 0.3), 1.96, pick(PAPERS, p.r(1)), false, 1.25);
    bulb(s.w, at(p, 0.3), 1.6, BEAM + 0.05, 0xffa060, 80, { w: 0.3, shadow: 0.5 });
  },
  // Three small ones for a feast long past.
  (s, p) => {
    for (const i of [0, 1, 2]) paper(s, at(p, 0.3 + i * 0.2), 1.96, PAPERS[(i + Math.floor(5 * p.r(1))) % 5]!, false, 0.62);
    bulb(s.w, at(p, 0.5), 1.65, BEAM + 0.05, 0xffb070, 90, { w: 0.5, shadow: 0.4 });
  },
  (s, p) => bareBulb(s.w, at(p, 0.42), 1.97, BEAM, 0.22 + 0.2 * p.r(1), 85),
  (s, { l, r }) => bulbString(s, [0.35, 1.98, BEAM], [l - 0.35, 1.98, BEAM], 0.12 + 0.12 * r(1), { gap: 0.42 }),
  // Enamel shade on its cable.
  (s, p) => {
    const [x, y] = [at(p, 0.5), 1.5 + 0.15 * p.r(1)];
    s.w.stream('detail').surface(Mat.rubber, 0x17191a).tube([[x, 1.97, BEAM], [x, y + 0.12, BEAM]], 0.006, 4);
    s.w.surface(Mat.paintedWood, pick([0x3f5f52, 0xb9b4a4, 0x7a2c24, 0x2f4458], p.r(2)), { wear: 0.6 }).cylinder(x, y + 0.02, BEAM, y + 0.14, 0.19, 0.05, 16, 'none').cylinder(x, y + 0.14, BEAM, y + 0.2, 0.05, 0.035, 10, 'top');
    s.w.surface(Mat.neon, TUNGSTEN, { glow: 0.55 }).cylinder(x, y, BEAM, y + 0.07, 0.03, 0.04, 8, 'both');
    downlight(s.w, x, y, BEAM, TUNGSTEN, 210, 1.2, { shadow: 0.6, range: 6 });
  },
  // Hurricane lamp on a nail in the post.
  (s, p) => {
    const x = post(p) + 0.14 * p.e;
    s.w.stream('detail').surface(Mat.darkMetal, 0x23201c, { wear: 0.8 }).tube([[post(p), 1.62, BEAM], [x, 1.66, BEAM], [x, 1.6, BEAM]], 0.006, 4);
    s.w.prop('lantern_oil', x, 1.3, BEAM, { glow: 1, scale: 1.1, wear: 0.8 });
    bulb(s.w, x, 1.42, BEAM, 0xff9a48, 45, { w: 0.08, shadow: 0.6 });
  },
  // Candle lantern on the boards.
  (s, p) => {
    s.w.prop('lantern_wood', at(p, 0.12), FLOOR, BEAM - 0.15, { glow: 1, yaw: 0.4, scale: 0.9 });
    bulb(s.w, at(p, 0.12), FLOOR + 0.28, BEAM - 0.15, 0xffa050, 50, { w: 0.12, shadow: 0.6 });
  },
  // Work lamp over the rail, for the catch.
  (s, p) => {
    s.w.push().translate(post(p), 1.86, BEAM + 0.05).prop('flood_light_wall', 0, 0, 0, { glow: 1, wear: 0.9 }).pop();
    downlight(s.w, post(p), 1.86, BEAM + 0.3, HALOGEN, 260, 0.9, { dir: [0, -0.8, 0.6], shadow: 0.6, range: 8 });
  },
  (s, p) => {
    s.w.prop('wall_lamp_caged', post(p), 1.72, BEAM + 0.05, { glow: 1, wear: 0.9, scale: 0.9 });
    bulb(s.w, post(p), 1.62, BEAM + 0.25, TUNGSTEN, 70, { w: 0.15, shadow: 0.5 });
  },
];

const CLOTHS = [0x9a8a70, 0x8a3f34, 0x4a6478, 0xb8a060, 0x5f7258, 0xb9b2a2] as const;
const USES: readonly Draw[] = [
  // Somebody's afternoon.
  (s, p) => {
    const { l, r } = p;
    hammock(s, [0.42, 1.5, DEEP - 0.35], [l - 0.42, 1.5, DEEP - 0.35], r(10), pick(CLOTHS, r(11)));
    s.w.prop('teapot', l * 0.7, FLOOR, 0.3, { yaw: 1 }).prop('teacup', l * 0.7 + 0.25, FLOOR, 0.42);
    s.spot('seat', l / 2, 0.55, DEEP - 0.35, 0.6);
  },
  // Tea for two.
  (s, p) => {
    const [x, z] = [at(p, 0.55), 0.62];
    s.w.prop('table_bistro', x, FLOOR, z, { yaw: p.r(10), scale: 0.85, wear: 0.8 }).prop('tea_set', x, FLOOR + 0.62, z, { yaw: p.r(11) * 6 });
    for (const e of [-1, 1]) {
      s.w.prop(p.r(12) < 0.5 ? 'stool_plastic' : 'stool_wood', x + e * 0.62, FLOOR, z + 0.06, { yaw: p.r(13), tint: pick([0xffffff, 0xb05a48, 0x5a84a0], p.r(14)) });
      s.spot('seat', x + e * 0.62, FLOOR + 0.45, z + 0.06, 0.35, -e * 1.2);
    }
  },
  // Wash day.
  (s, p) => {
    const { l, r } = p;
    s.w.stream('detail').surface(Mat.fabric, 0xb8b2a0).tube([[0.35, 1.86, BEAM - 0.25], [l / 2, 1.82, BEAM - 0.25], [l - 0.35, 1.86, BEAM - 0.25]], 0.004, 3);
    laundry(s.w, 0.5, l - 0.5, 1.83, BEAM - 0.25, (i) => r(20 + i), 0.92);
    s.w.prop('basket', at(p, 0.75), FLOOR, 0.45, { yaw: r(10) * 3, scale: 1.3 }).prop('stool_plastic', at(p, 0.4), FLOOR, 0.4, { tint: 0x7ab0c0 });
    s.spot('seat', at(p, 0.4), FLOOR + 0.45, 0.4, 0.4);
  },
  // A pot, floats and a net over the rail.
  (s, p) => {
    const { l, r } = p;
    s.w.prop('crate_wood', at(p, 0.7), FLOOR, 0.5, { yaw: r(10) * 0.5, wear: 0.9 }).prop('basket', at(p, 0.42), FLOOR, 0.45, { yaw: r(11) * 6, scale: 1.2 });
    crabPot(s, at(p, 0.7), FLOOR + 0.3, 0.5, r(14) * 2, r(15));
    net(s, [Math.min(at(p, 0.1), at(p, 0.55)), 0.96, BEAM + 0.04], [Math.max(at(p, 0.1), at(p, 0.55)), 0.96, BEAM + 0.04], 0.85, r(16));
    for (let i = 0; i < 3; i++) float(s, at(p, 0.9), 0.35 + 0.19 * i, BEAM - 0.1, 0.095, pick([0xa85a34, 0xb8b2a0, 0xa07a34, 0x5a7c88], r(17 + i)));
    rope(s, [at(p, 0.9), 1.05, BEAM], [at(p, 0.9), 0.3, BEAM - 0.1], 0);
    s.w.prop('bucket', l * 0.5, FLOOR, 0.35, { scale: 0.7 });
    s.spot('seat', l * 0.5, FLOOR + 0.3, 0.75, 0.4);
  },
  // Garden, as far as pots will do.
  (s, p) => {
    const plants: readonly [PropName, number][] = [['potted_plant_tall', 0.8], ['pachira_small', 1], ['potted_plant_broad', 0.7], ['planter_box', 0.9], ['potted_plant_small', 1.6], ['shrub', 0.6]];
    for (let i = 0; i < 5; i++) {
      const [name, scale] = plants[(i + Math.floor(p.r(10) * 6)) % 6]!;
      const [x, z] = [at(p, 0.32 + i * 0.14), i % 2 ? 0.35 : BEAM - 0.3];
      s.w.prop(name, x, FLOOR, z, { yaw: p.r(20 + i) * 6, scale, seed: p.r(20 + i) });
      if (name === 'planter_box') s.w.prop('anthurium_small', x, FLOOR + 0.3, z, { yaw: i, scale: 0.8 });
    }
    s.w.prop('stool_wood', at(p, 0.2), FLOOR, 0.45).prop('statue_cat', at(p, 0.93), FLOOR, BEAM - 0.2, { yaw: 0.6 });
    s.spot('seat', at(p, 0.2), FLOOR + 0.44, 0.45, 0.4);
  },
  // An armchair and the radio.
  (s, p) => {
    const x = at(p, 0.45);
    s.w.prop(p.r(10) < 0.5 ? 'chair_plastic' : 'chair_school', x, FLOOR, 0.6, { yaw: 0.3 - 0.6 * p.r(11), wear: 0.8 }).prop('crate_plastic_yellow', x + 0.7 * p.e, FLOOR, 0.5, { yaw: 0.2 });
    s.w.prop('boombox', x + 0.7 * p.e, FLOOR + 0.25, 0.5, { yaw: 0.3 }).prop('bottle_green', x + 0.4 * p.e, FLOOR, 0.75).prop('potted_plant_broad', at(p, 0.86), FLOOR, 0.45, { scale: 0.7, yaw: 2 });
    s.spot('seat', x, FLOOR + 0.44, 0.6, 0.4);
  },
  // Bath in a cask behind a curtain.
  (s, p) => {
    const x = at(p, 0.68);
    s.w.prop('barrel_wood', x, FLOOR, 0.55, { scale: 0.95 }).prop('bucket', at(p, 0.48), FLOOR, 0.5, { scale: 0.7 }).prop('stool_wood', at(p, 0.36), FLOOR, 0.5, { scale: 0.8 });
    s.w.stream('detail').surface(Mat.fabric, pick(CLOTHS, p.r(11)), { wear: 0.5 });
    const [a, b] = [at(p, 0.52), at(p, 0.9)];
    cloth(s.w, Math.min(a, b), Math.max(a, b), 1.96, 1.35, BEAM - 0.05, { folds: 5, depth: 0.05, seed: p.r(12), rows: 3 });
    s.spot('seat', at(p, 0.36), FLOOR + 0.36, 0.5, 0.35);
  },
  // Nets to mend, boxes to sit on.
  (s, p) => {
    const { r } = p;
    const box: readonly PropName[] = ['styrofoam_box', 'crate_plastic_red', 'crate_wood', 'crate_plastic_yellow'];
    for (let i = 0; i < 4; i++) s.w.prop(box[(i + Math.floor(r(10) * 4)) % 4]!, at(p, 0.58 + 0.13 * (i % 3)), FLOOR + (i > 2 ? 0.3 : 0), 0.5, { yaw: (r(20 + i) - 0.5) * 0.4, seed: r(24 + i), wear: 0.8 });
    s.w.prop('rope_coil', at(p, 0.4), FLOOR, 0.5, { scale: 0.8, yaw: r(11) * 6 }).prop('lifebuoy', at(p, 0.25), 1.35, 0.02, { wear: 0.8 }).prop('jerrycan', at(p, 0.93), FLOOR, 0.4, { yaw: r(12) });
    s.spot('seat', at(p, 0.4), FLOOR + 0.3, 0.8, 0.4);
  },
];

const LAMP: Landmark = { name: 'stilt lamp', kinds: LAMPS.length, apart: 60, always: true };
const USE: Landmark = { name: 'stilt balcony', kinds: USES.length, apart: 60, always: true };

/** Balcony along a side of a cell, `l` metres long, its floor at y = 0 and open water in front of it. */
export function perch(s: Stage, cell: number, l: number): void {
  const { w } = s;
  const { grid } = s.town;
  const r = (k: number) => s.rnd(cell, 200 + k);
  const p: Perch = { l, e: r(0) < 0.5 ? 1 : -1, r };
  w.stream('core').surface(Mat.timber, 0x7d715f, { wear: 0.8 });
  for (let i = 0, n = Math.round(DEEP / 0.15); i < n; i++) w.box(0.15 + 0.05 * ((i * 7) % 3), -0.1, (i * DEEP) / n + 0.008, l - 0.15 - 0.04 * ((i * 5) % 3), FLOOR, ((i + 1) * DEEP) / n - 0.004, '');
  for (const x of [0.4, l / 2, l - 0.4]) {
    bar(w, [x, -0.16, -0.2], [x, -0.16, DEEP], 0.09, 0.12);
    bar(w, [x, -1.25, 0.02], [x, -0.2, DEEP - 0.15], 0.075);
  }
  for (const x of [0.35, l - 0.35]) bar(w, [x, -0.2, BEAM], [x, 2.05, BEAM], 0.09);
  bar(w, [0.35, 2.0, BEAM], [l - 0.35, 2.0, BEAM], 0.07);
  // Rail on the side of the lamp; the other one is for climbing down.
  const [a, b] = [post(p), at(p, 0.3 + 0.25 * r(1))];
  if (r(2) < 0.55) for (const h of [0.45, 0.9]) bar(w, [a, h, BEAM], [b, h, BEAM], 0.045);
  else {
    bar(w, [a, 0.92, BEAM], [b, 0.92, BEAM], 0.05);
    bar(w, [b, FLOOR, BEAM], [b, 0.92, BEAM], 0.05);
    barsUp(w.stream('detail'), Math.min(a, b), Math.max(a, b), FLOOR, 0.92, BEAM, 0.12, 0.018);
  }
  LAMPS[landmarkAt(grid, cell, LAMP)]!(s, p);
  USES[landmarkAt(grid, cell, USE)]!(s, p);
}

/** Cotton hammock between two hooks, with a blanket left in it. */
function hammock(s: Stage, a: V3, b: V3, seed: number, color: number): void {
  const { w } = s;
  const on = (t: number): V3 => {
    const p = mix3(a, b, t);
    return [p[0], p[1] - 0.72 * 4 * t * (1 - t), p[2]];
  };
  const [n, m] = [14, 8];
  w.stream('foliage').surface(Mat.fabric, color, { wear: 0.7 });
  let prev: number[] | null = null;
  for (let i = 0; i <= n; i++) {
    const t = 0.16 + (0.68 * i) / n;
    const [x, y, z] = on(t);
    const wide = 0.1 + 0.42 * Math.sin(Math.PI * (i / n)) ** 0.7;
    const row = Array.from({ length: m + 1 }, (_, j) => {
      const k = (j / m) * 2 - 1;
      const pleat = Math.sin(j * 2.6 + seed * 9) * 0.03 * (1 - Math.sin(Math.PI * (i / n)) * 0.7);
      return w.vertex(x, y + k * k * wide * 0.62 + pleat, z + k * wide * 0.8, 0, 0.8, -k * 0.6, x, k * wide);
    });
    if (prev) for (let j = 0; j < m; j++) {
      w.tri(prev[j]!, row[j + 1]!, row[j]!);
      w.tri(prev[j]!, prev[j + 1]!, row[j + 1]!);
    }
    prev = row;
  }
  w.stream('detail').surface(Mat.fabric, 0x8f8468);
  for (const [hook, t] of [[a, 0.16], [b, 0.84]] as const) {
    const [x, y, z] = on(t);
    for (let j = 0; j <= 4; j++) {
      const k = j / 2 - 1;
      w.tube([hook, [x, y + k * k * 0.07, z + k * 0.09]], 0.005, 3);
    }
  }
}
