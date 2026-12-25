import { Mat, type PropName } from '../../../engine';
import { DECK_Y, levelBase, levelTop } from '../../../model';
import { edgeIn, edgeOut } from '../../architecture/parts/common/frames';
import { bulb, downlight, SODIUM, TUNGSTEN } from '../../architecture/parts/common/lamps';
import { floorDecal } from '../../architecture/parts/common/rooftop';
import { cableRun } from '../../architecture/parts/common/services';
import { bareBulb } from '../kit/cabin';
import { crabPot, float, lilies, net, rod, rope } from '../kit/harbour';
import { bar, lathe, mix3, type V3 } from '../kit/shapes';
import { corners, openPoints, Region } from '../region';
import type { Builder, Stage } from '../stage';

const SUNK = 0xa6d8b4;
const CYAN = 0x8fd0e0;

export const lagoon: Builder = (s) => {
  const { w, formation: f } = s;
  const { grid } = s.town;
  const region = new Region(grid, f.cells);
  // Lamps stand on the bottom and light the water from below.
  const lamps: { x: number; z: number }[] = [];
  const want = Math.max(1, Math.round(f.cells.length / 3));
  for (const p of openPoints(region)) {
    if (lamps.length >= want) break;
    if (lamps.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < 7)) continue;
    lamps.push(p);
    s.pools.push({ kind: 'lamp', x: p.x, z: p.z, depth: 1.7, radius: 7, color: SUNK, power: 1.5 });
    w.frame(0, 0, 0).light('point', p.x, -1.3, p.z, { color: SUNK, power: 420, range: 9, w: 0.4 });
  }
  s.lives.push({ kind: 'koi', cells: f.cells, count: Math.min(34, 7 + f.cells.length * 3), size: [0.55, 0.95], y: [-0.34, -0.09] });

  // Lilies gather in the corners, out of the current.
  let n = 0;
  for (const [c, k] of region.rim) {
    if (s.rnd(c, k + 80) > 0.6) continue;
    const spread = 0.75 + 0.7 * s.rnd(c, k + 81);
    const foot = region.inset(c, 0.35 + spread);
    const j = (k + 1) & 3;
    const t = 0.15 + s.rnd(c, k + 84) * 0.7;
    const [x, z] = [foot[k * 2]! * (1 - t) + foot[j * 2]! * t, foot[k * 2 + 1]! * (1 - t) + foot[j * 2 + 1]! * t];
    s.beat(0.3 + (n++ % 8) * 0.08, x, 0.03, z);
    lilies(s, x, 0.05, z, s.rnd(c, k + 88), spread);
  }

  // A rowing boat lies at the longest quay, a lantern on its thwart.
  const span = ([c, k]: readonly [number, number]): number => {
    const p = corners(grid, c);
    const j = (k + 1) & 3;
    return Math.hypot(p[j * 2]! - p[k * 2]!, p[j * 2 + 1]! - p[k * 2 + 1]!);
  };
  const quays = region.rim.filter(([c, k]) => s.town.has(s.town.neighbor(c, k), 0)).sort((a, b) => span(b) - span(a));
  const berth = quays[0];
  if (!berth) return;
  const l = edgeIn(w, corners(grid, berth[0]), berth[1], 0);
  s.beat(0.2, ...w.point(l / 2, 0, 1));
  w.prop('boat', l / 2, 0, 0.98, { yaw: Math.PI / 2 + 0.05, tint: 0x8c9a94, wear: 0.8, seed: 0.3 });
  w.prop('lantern_paper', l / 2 + 0.35, 0.92, 0.98, { tint: 0xe2b070, glow: 1 });
  bar(w.stream('detail').surface(Mat.timber, 0x4e4034), [l / 2 + 0.35, 0.05, 0.98], [l / 2 + 0.35, 1.0, 0.98], 0.03);
  bulb(w, l / 2 + 0.35, 0.7, 0.98, 0xf0a860, 75, { w: 0.3 });
  for (const e of [-1, 1]) {
    const x = l / 2 + e * Math.min(2.4, l / 2 - 0.2);
    w.stream('detail').surface(Mat.rust, 0xffffff).cylinder(x, 1.12, 0.03, 1.2, 0.05, 0.05, 8, 'both');
    rope(s, [x, 1.16, 0.06], [l / 2 + e * 1.75, 0.42, 0.95], 0.14);
  }
  w.prop('rope_coil', l / 2 - 0.9, 0.12, 1.0, { scale: 0.7 }).prop('basket', l / 2 - 0.35, 0.16, 0.98, { yaw: 0.5 });
  // Rungs in the wall, tyres to fend off.
  w.stream('detail').surface(Mat.galvanised, 0x8b8880, { wear: 0.9 });
  const x = l * 0.88;
  for (const dx of [-0.2, 0.2]) w.tube([[x + dx, -1, 0.12], [x + dx, DECK_Y + 0.05, 0.12], [x + dx, DECK_Y + 0.12, 0.02], [x + dx, DECK_Y + 0.02, -0.2]], 0.021, 7);
  for (let y = -0.6; y < DECK_Y; y += 0.3) bar(w, [x - 0.2, y, 0.12], [x + 0.2, y, 0.12], 0.025);
  for (const [i, t] of [0.3, 0.66].entries()) {
    w.push().translate(l * t, 0.95, 0.02).rotate('x', Math.PI / 2);
    w.prop('tyre', 0, 0, 0, { yaw: i * 2, wear: 0.9 }).pop();
    rope(s, [l * t, 1.2, 0.09], [l * t, DECK_Y + 0.02, 0.03], 0);
  }
  w.frame(0, 0, 0);
};

export const orbital: Builder = (s) => {
  const { formation: f, w } = s;
  const { grid } = s.town;
  const { centers, neighbors } = grid;
  // The ring of water sets how wide the whale circles and how big it is.
  const inner = new Set(f.cells);
  const water = new Set<number>();
  for (const c of f.cells) for (let k = 0; k < 4; k++) if (!s.town.has(neighbors[c * 4 + k]!, 0)) water.add(neighbors[c * 4 + k]!);
  const queue = [...water];
  for (const c of queue)
    for (let k = 0; k < 4; k++) {
      const n = neighbors[c * 4 + k]!;
      if (n >= 0 && !inner.has(n) && !s.town.has(n, 0) && !water.has(n)) {
        water.add(n);
        queue.push(n);
      }
    }
  let orbit = 0;
  for (const c of water) orbit += Math.hypot(centers[c * 2]! - f.x, centers[c * 2 + 1]! - f.z) / water.size;
  orbit = Math.min(26, orbit);
  // In a tight ring it clears the roofs; in open water it stays low.
  let roofs = 0;
  let shores = 0;
  for (const c of water)
    for (let k = 0; k < 4; k++) {
      const n = neighbors[c * 4 + k]!;
      if (n < 0 || water.has(n)) continue;
      roofs += levelTop(Math.max(0, s.town.top(n)));
      shores++;
    }
  const tight = Math.max(0, Math.min(1, (13 - orbit) / 4));
  const height = Math.max(6.2, Math.min(26, (roofs / Math.max(1, shores)) * tight + 3.6));
  orbit = Math.max(10.5, orbit);
  s.lives.push({ kind: 'whale', x: f.x, z: f.z, orbit, length: Math.min(20, orbit * 1.35), height, hue: CYAN, hue2: 0x8a86c8 });
  // Projectors on the quay throw the image.
  const rim = f.cells.flatMap((c) => [0, 1, 2, 3].filter((k) => !inner.has(neighbors[c * 4 + k]!)).map((k) => [c, k] as const));
  const step = Math.max(1, Math.ceil(rim.length / 4));
  rim.forEach(([c, k], i) => {
    if (i % step) return;
    const l = edgeOut(w, corners(grid, c), k, DECK_Y);
    s.beat(0.1 + i * 0.05, ...w.point(l / 2, 0, -0.6));
    projector(s, l / 2, -0.75, 0.62, i ? 260 : 620, s.rnd(c, k + 5));
  });
  w.frame(0, 0, 0);
};

/** Large-format projector on a scaffold stand under a rain hood, aimed over local +z. */
function projector(s: Stage, x: number, z: number, up: number, candela: number, seed: number): void {
  const { w } = s;
  w.push().translate(x, 0, z);
  w.stream('detail').surface(Mat.galvanised, 0x9a988f, { wear: 0.8 });
  for (const dx of [-0.36, 0.36]) {
    for (const dz of [-0.42, 0.42]) w.tube([[dx, 0, dz], [dx, 0.95, dz]], 0.024, 8);
    for (const y of [0.18, 0.9]) w.tube([[dx, y, -0.5], [dx, y, 0.5]], 0.024, 8);
    w.tube([[dx, 0.2, -0.4], [dx, 0.86, 0.4]], 0.02, 7);
  }
  for (const dz of [-0.42, 0.42]) for (const y of [0.24, 0.96]) w.tube([[-0.44, y, dz], [0.44, y, dz]], 0.024, 8);
  w.stream('core').surface(Mat.diamondPlate, 0x8f8f8a, { wear: 0.8 }).box(-0.4, 0.985, -0.5, 0.4, 1.0, 0.5, '');
  w.push().translate(0, 1.36, 0).rotate('x', -up);
  w.surface(Mat.darkMetal, 0x4a4b49, { wear: 0.6 }).bevelBox(-0.31, -0.24, -0.5, 0.31, 0.24, 0.42, 0.04);
  w.stream('detail').surface(Mat.steel, 0x9a988f, { wear: 0.7 });
  for (let i = 0; i < 9; i++) w.box(0.31, -0.16, -0.42 + i * 0.05, 0.322, 0.16, -0.4 + i * 0.05, 'l').box(-0.322, -0.16, -0.42 + i * 0.05, -0.31, 0.16, -0.4 + i * 0.05, 'r');
  w.push().translate(0.05, 0, 0.4).rotate('x', Math.PI / 2);
  w.surface(Mat.darkMetal, 0x2c2c2b);
  lathe(w, 0, 0, 0, [[0.17, 0], [0.17, 0.12], [0.145, 0.14], [0.145, 0.34], [0.165, 0.36], [0.165, 0.42], [0.13, 0.42], [0.12, 0.3]], 16);
  w.stream('core').surface(Mat.neon, 0xd6ecf0, { glow: 0.8 });
  lathe(w, 0, 0, 0, [[0.122, 0.33], [0.07, 0.365], [0.004, 0.375]], 14);
  w.pop();
  w.light('spot', 0.05, 0, 0.9, { color: 0xbfe2ec, power: candela, dir: [0, 0, 1], angle: 0.24, w: 0.2, range: 26, shadow: 1 });
  // Hood of folded sheet and a red light that says it is running.
  w.stream('core').surface(Mat.galvanised, 0x8b8880, { wear: 0.8 }).box(-0.38, 0.3, -0.56, 0.38, 0.315, 0.86, '');
  w.stream('detail').surface(Mat.neon, 0xff3a24, { glow: 0.35 }).box(0.2, 0.05, -0.505, 0.23, 0.08, -0.5, 'k');
  w.pop();
  w.prop(seed > 0.5 ? 'crate_metal' : 'crate_wood', 0.95, 0, -0.1, { yaw: 1.4 + seed, wear: 0.8 }).prop('generator', -1.05, 0, -0.15, { yaw: 0.3 * seed, wear: 0.7 });
  cableRun(w, [[-0.8, 0.12, -0.2], [-0.6, 0.02, -0.5], [-0.2, 0.02, -0.62], [0, 0.6, -0.55], [0, 1.2, -0.5]], 3, seed);
  floorDecal(w, 'grime', 0, 0, 2.4, 1.8, 0.004, { seed });
  w.pop();
}

export const pier: Builder = (s) => {
  const { w, formation: f } = s;
  const { grid } = s.town;
  const c = f.cells[0]!;
  const foot = corners(grid, c);
  const land = [0, 1, 2, 3].find((k) => s.town.has(grid.neighbors[c * 4 + k]!, 0)) ?? 0;
  const out = (land + 2) & 3;

  // Jetty of two sections; the far one has lost some planks.
  const l = edgeOut(w, foot, out, 0);
  const m = l / 2;
  const y = 1.15;
  const half = 1.22;
  const long = 6.4;
  s.beat(0.1, ...w.point(m, y, 0.2));
  w.prop('pier_section', m, y, 1.6, { wear: 0.8, seed: 0.2 });
  w.stream('core').surface(Mat.timber, 0x7d715f, { wear: 0.8 });
  for (const [k, h] of [0.15, 0.3].entries()) w.bevelBox(m - 0.65, y, -0.1 - k * 0.28, m + 0.65, y + h, 0.36 - k * 0.28, 0.02);
  s.beat(0.25, ...w.point(m, y, long * 0.75));
  w.prop('pier_section_worn', m, y, 4.85, { wear: 0.9, seed: 0.7 }).prop('pier_gantry', m, y, long + 0.05, { wear: 0.8 });

  // One sodium lamp hangs from the gantry; a green light marks the head for boats.
  downlight(w, m + 0.4, y + 3.3, long - 0.25, SODIUM, 1100, 1.15, { w: 0.35, shadow: 1, range: 15 });
  w.prop('hanging_lamp_industrial', m + 0.4, y + 4.55, long - 0.25, { glow: 1, tint: 0x5d6a60, wear: 0.8 });
  w.stream('detail').surface(Mat.galvanised, 0x8b8880, { wear: 0.8 }).tube([[m + 0.4, y + 4.55, long + 0.1], [m + 0.4, y + 4.55, long - 0.35]], 0.025, 7);
  w.surface(Mat.darkMetal, 0x3a3c3a).cylinder(m - half, y + 1.5, long - 0.05, y + 1.6, 0.075, 0.075, 10, 'both').cylinder(m - half, y + 1.78, long - 0.05, y + 1.84, 0.085, 0.05, 10, 'both');
  w.surface(Mat.neon, 0x3adf8a, { glow: 0.6 }).cylinder(m - half, y + 1.6, long - 0.05, y + 1.78, 0.055, 0.055, 10, 'none');
  w.surface(Mat.galvanised, 0x8b8880).tube([[m - half, y - 0.1, long - 0.05], [m - half, y + 1.5, long - 0.05]], 0.025, 7);
  bulb(w, m - half, y + 1.69, long + 0.1, 0x3adf8a, 70, { w: 0.12 });
  s.glow(m - half, y + 1.69, long - 0.05, 0x3adf8a, 0.35, 0.5, 'lamp');

  // Tackle, pots and floats at the edges; the middle stays clear.
  s.beat(0.4, ...w.point(m, y, long * 0.6));
  crabPot(s, m - half + 0.4, y, 2.5, 0.2, 0.2);
  crabPot(s, m - half + 0.38, y, 3.15, -0.12, 0.8);
  crabPot(s, m - half + 0.42, y + 0.36, 2.82, 0.5, 0.6);
  rope(s, [m - half + 0.4, y + 0.72, 2.8], [m - half + 0.1, y + 0.05, 1.6], 0.2);
  w.prop('rope_coil', m + half - 0.42, y, 1.35).prop('bucket', m + half - 0.3, y, long - 1.7, { yaw: 1, scale: 0.75, wear: 0.8 }).prop('styrofoam_box', m + half - 0.42, y, 2.55, { yaw: 1.5, wear: 0.7 });
  w.prop('lifebuoy', m + half - 0.02, y + 1.25, 3.4, { yaw: -Math.PI / 2, wear: 0.6 });
  bar(w.stream('detail').surface(Mat.timber, 0x6b5f4e), [m + half + 0.05, y - 0.4, 3.4], [m + half + 0.05, y + 1.75, 3.4], 0.09);
  for (let i = 0; i < 4; i++) float(s, m + half - 0.2 - (i % 2) * 0.2, y, 1.8 + i * 0.16, 0.1 + 0.02 * (i % 2), [0xa85a34, 0xb8b2a0, 0xa07a34][i % 3]!);
  for (const [i, x] of [m - 0.55, m + 0.6].entries()) {
    rod(s, x + (i ? 0.35 : -0.35), y, long - 0.75, i ? 0.35 : -0.45, 0.04);
    s.spot('angler', x, y, long - 0.75, 0.6);
    w.prop(i ? 'crate_plastic_pink' : 'canister', x + (i ? -0.45 : 0.3), y, long - 1.5, { yaw: i + 0.3, wear: 0.8 });
  }
  for (const side of [-1, 1]) {
    w.push().translate(m + side * (half + 1.25), 0, long * 0.42).rotate('y', side > 0 ? 0 : Math.PI);
    s.spot('berth', 0, 0, 0, 1.2);
    w.pop();
  }
  const boat = m + half + 0.95;
  s.beat(0.45, ...w.point(boat, 0, 4.6));
  w.prop('boat', boat, 0, 4.6, { yaw: 0.04, tint: 0x9a8f7c, wear: 0.9, seed: 0.6 });
  rope(s, [boat - 0.1, 0.45, 6.2], [m + half, y + 0.05, long - 0.3], 0.12);
  w.prop('buoy', m - half - 3.4, 0, long + 2.4, { yaw: 1, wear: 0.9 });

  // On the quay: bollards, a net drying over a rail, fish boxes.
  s.beat(0.2, f.x, DECK_Y, f.z);
  for (let k = 0; k < 4; k++) {
    if (k === land || k === out) continue;
    const e = edgeIn(w, foot, k, DECK_Y);
    for (const t of [0.22, 0.78]) w.prop('bollard', e * t, 0, 0.42, { wear: 0.9 });
    if (k === ((land + 1) & 3)) {
      const boxes: readonly PropName[] = ['styrofoam_box', 'crate_plastic_yellow', 'styrofoam_box', 'crate_plastic_red', 'crate_plastic_yellow'];
      boxes.forEach((b, i) => w.prop(b, e * 0.5 + ((i % 3) - 1) * 0.66, i > 2 ? 0.29 : 0, 0.55, { yaw: (s.rnd(c, i + 200) - 0.5) * 0.4, seed: s.rnd(c, i + 210), wear: 0.8 }));
      w.prop('barrel_plastic', e * 0.36, 0, 0.6, { wear: 0.7 });
    } else {
      const [a, b] = [e * 0.5 - 1.3, e * 0.5 + 1.3];
      w.stream('detail').surface(Mat.timber, 0x6b5f4e, { wear: 0.9 });
      for (const x of [a, b]) {
        bar(w, [x, 0, 0.55], [x, 1.62, 0.8], 0.07);
        bar(w, [x, 0, 1.05], [x, 1.62, 0.8], 0.07);
      }
      bar(w, [a - 0.2, 1.64, 0.8], [b + 0.2, 1.64, 0.8], 0.07);
      net(s, [a, 1.69, 0.85], [b, 1.69, 0.85], 1.35, s.rnd(c, 9));
      net(s, [b, 1.69, 0.75], [a, 1.69, 0.75], 1.1, s.rnd(c, 8));
    }
  }
  w.frame(0, 0, 0);
};

export const stilt: Builder = (s) => {
  const { w, formation: f } = s;
  const { grid } = s.town;
  const y = levelBase(f.level);
  for (const c of f.cells) {
    const region = new Region(grid, [c]);
    const foot = region.inset(c, 0.5);
    s.beat(0.1, f.x, y, f.z);
    const free = [0, 1, 2, 3].filter((k) => !s.town.has(grid.neighbors[c * 4 + k]!, f.level));
    const held = [0, 1, 2, 3].find((k) => !free.includes(k)) ?? 0;
    // One bulb under the floor finds the joists, the nets and the water.
    w.frame(grid.centers[c * 2]!, y, grid.centers[c * 2 + 1]!);
    bareBulb(w, 0, -0.3, 0, 0.55, 520);
    for (const [i, k] of free.entries()) {
      const l = edgeOut(w, foot, k, y);
      s.beat(0.25 + i * 0.12, ...w.point(l / 2, 0, 0));
      if (k === ((held + 2) & 3)) perch(s, l, s.rnd(c, 20));
      else if (f.level < 5) {
        const seed = s.rnd(c, k + 30);
        w.stream('detail').surface(Mat.timber, 0x6b5f4e, { wear: 0.9 });
        for (const x of [0.5, l - 0.5]) bar(w, [x, -0.16, -0.3], [x, -0.16, 0.5], 0.08);
        bar(w, [0.3, -0.1, 0.42], [l - 0.3, -0.1, 0.42], 0.06);
        net(s, [0.5, -0.12, 0.42], [l * 0.62, -0.12, 0.42], 1.9, seed);
        crabPot(s, l * 0.8, -1.5, 0.42, 0.4, seed);
        rope(s, [l * 0.8, -0.1, 0.42], [l * 0.8, -1.16, 0.42], 0);
        for (let j = 0; j < 3; j++) float(s, l * 0.7 + 0.07 * j, -0.62 - 0.2 * j, 0.45, 0.095, [0xa85a34, 0xb8b2a0, 0xa07a34][j]!);
        rope(s, [l * 0.7 + 0.05, -0.1, 0.42], [l * 0.7 + 0.12, -0.9, 0.44], 0);
      }
    }
    // A boat waits below, a ladder comes down to it.
    const l = edgeOut(w, foot, (held + 2) & 3, y);
    s.beat(0.5, ...w.point(l / 2, -y, 0.4));
    w.prop('boat', l * 0.42, -y, 1.25, { yaw: Math.PI / 2 - 0.12, tint: 0x7c8a86, wear: 0.9 });
    if (f.level < 4) {
      const x = l * 0.86;
      w.stream('detail').surface(Mat.fabric, 0x8f8468, { wear: 0.8 });
      for (const dx of [-0.19, 0.19]) w.cable([x + dx, -0.12, 0.9], [x + dx * 0.9, -y + 0.35, 1.05], 0.02, 0.013, 5);
      w.surface(Mat.timber, 0x7d715f, { wear: 0.8 });
      for (let h = 0.45; h < y - 0.4; h += 0.36) bar(w, [x - 0.23, -h, 0.91 + h * 0.02], [x + 0.23, -h, 0.91 + h * 0.02], 0.035);
      rope(s, [x, -0.12, 0.8], [l * 0.42 + 1.85, -y + 0.45, 1.1], 0.05);
    }
  }
  w.frame(0, 0, 0);
};

/** Plank balcony over the sea with a hammock, a paper lantern and washing-up. */
function perch(s: Stage, l: number, seed: number): void {
  const { w } = s;
  const deep = 1.35;
  w.stream('core').surface(Mat.timber, 0x7d715f, { wear: 0.8 });
  for (let i = 0, n = Math.round(deep / 0.15); i < n; i++) w.box(0.15 + 0.05 * ((i * 7) % 3), -0.1, (i * deep) / n + 0.008, l - 0.15 - 0.04 * ((i * 5) % 3), -0.06, ((i + 1) * deep) / n - 0.004, '');
  for (const x of [0.4, l / 2, l - 0.4]) {
    bar(w, [x, -0.16, -0.2], [x, -0.16, deep], 0.09, 0.12);
    bar(w, [x, -1.25, 0.02], [x, -0.2, deep - 0.15], 0.075);
  }
  for (const x of [0.35, l - 0.35]) bar(w, [x, -0.2, deep - 0.1], [x, 2.05, deep - 0.1], 0.09);
  bar(w, [0.35, 2.0, deep - 0.1], [l - 0.35, 2.0, deep - 0.1], 0.07);
  for (const h of [0.45, 0.9]) bar(w, [0.35, h, deep - 0.1], [l * 0.3, h, deep - 0.1], 0.045);
  hammock(s, [0.42, 1.5, deep - 0.35], [l - 0.42, 1.5, deep - 0.35], seed);
  w.prop('lantern_paper_long', 0.62, 1.96, deep - 0.1, { tint: 0xd8a05c, glow: 1, wear: 0.7 });
  bulb(w, 0.62, 1.55, deep - 0.05, TUNGSTEN, 90, { w: 0.3, shadow: 0.5 });
  w.prop('teapot', l * 0.7, -0.06, 0.3, { yaw: 1 }).prop('teacup', l * 0.7 + 0.25, -0.06, 0.42).prop('potted_plant_broad', l - 0.6, -0.06, 0.4, { scale: 0.7, yaw: 2 });
  s.spot('seat', l / 2, 0.55, deep - 0.35, 0.6);
}

/** Cotton hammock between two hooks, with a blanket left in it. */
function hammock(s: Stage, a: V3, b: V3, seed: number): void {
  const { w } = s;
  const on = (t: number): V3 => {
    const p = mix3(a, b, t);
    return [p[0], p[1] - 0.72 * 4 * t * (1 - t), p[2]];
  };
  const [n, m] = [14, 8];
  w.stream('foliage').surface(Mat.fabric, 0x9a8a70, { wear: 0.7 });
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
