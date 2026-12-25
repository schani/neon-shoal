import { Mat, type MeshWriter, type PropName } from '../../../../engine';
import type { Cluster } from './clutter';
import { facing, queue } from './gather';
import { glyphWidth, paintedGlyph } from './glyphs';
import { face, LED, NEUTRAL, nits, tubeLight, TUNGSTEN } from './lamps';

type Rnd = (i: number) => number;
type V3 = readonly [number, number, number];

const pick = <T>(list: readonly T[], r: number): T => list[Math.min(list.length - 1, Math.floor(r * list.length))]!;

const STONES = [0x4a4c4e, 0x6f6c66, 0x2f3234, 0x86827a] as const;
const DARK = 0x24272a;

/** A word in the current surface, its middle at x and its foot at y. */
function word(w: MeshWriter, text: string, x: number, y: number, tall: number, bold: number, z: number): void {
  const [u, gap] = [tall / 6, 1.7];
  let left = x - ([...text].reduce((sum, ch) => sum + glyphWidth(ch) + gap, -gap) * u) / 2;
  for (const ch of text) {
    const wide = glyphWidth(ch) * u;
    paintedGlyph(w, ch, left + wide / 2, y, tall, bold, z);
    left += wide + gap * u;
  }
}

/** Light hidden under an edge from x0 to x1; it shows on the paving. */
function underglow(w: MeshWriter, x0: number, x1: number, y: number, z: number, color = NEUTRAL): void {
  w.stream('core').surface(Mat.neon, color, { glow: 0.45 }).quad([x0, y, z - 0.03], [x1, y, z - 0.03], [x1, y, z], [x0, y, z]);
  tubeLight(w, [x0, y - 0.03, z + 0.02], [x1, y - 0.03, z + 0.02], color, 0.45, 0.04, { range: 4.5, shadow: 0.3 });
}

const GREENS = [
  ['grass_tall', 1.35, 0.3], ['shrub', 0.55, 0.62], ['pachira', 0.72, 0.7], ['anthurium', 0.75, 0.62], ['fern_large', 0.8, 0.55],
] as const satisfies readonly (readonly [PropName, number, number])[];

/** Stone trough from (x0, z0) to (x1, z1), planted, with a rim to sit on. */
function trough(w: MeshWriter, x0: number, z0: number, x1: number, z1: number, h: number, stone: number, r: Rnd, salt: number, seat = 0.2): void {
  const [t, y] = [0.1, h - 0.09];
  w.stream('core').surface(Mat.polishedStone, stone, { wear: 0.5 }).box(x0 + 0.05, 0, z0 + 0.05, x1 - 0.05, y, z1 - 0.05, 'tb');
  w.bevelBox(x0, y, z1 - seat, x1, h, z1, 0.012).bevelBox(x0, y, z0, x1, h, z0 + t, 0.012).bevelBox(x0, y, z0 + t, x0 + t, h, z1 - seat, 0.012).bevelBox(x1 - t, y, z0 + t, x1, h, z1 - seat, 0.012);
  w.surface(Mat.soil, 0x3a3028).quad([x0 + t, h - 0.05, z1 - seat], [x1 - t, h - 0.05, z1 - seat], [x1 - t, h - 0.05, z0 + t], [x0 + t, h - 0.05, z0 + t]);
  underglow(w, x0 + 0.08, x1 - 0.08, y - 0.002, z1 - 0.01);
  const [name, scale, room] = pick(GREENS, r(salt));
  const n = Math.max(1, Math.floor((x1 - x0 - 0.15) / room));
  for (let i = 0; i < n; i++) w.stream('detail').prop(name, x0 + ((x1 - x0) * (i + 0.5)) / n, h - 0.06, (z0 + z1) / 2 - 0.05, { yaw: r(salt + 1 + i) * 6, seed: r(salt + 1 + i), scale: scale * (0.85 + 0.3 * r(salt + 2 + i)) });
}

/** Long low bed between pavement and road. */
export function bed(w: MeshWriter, r: Rnd): void {
  trough(w, -1.1, -0.22, 1.1, 0.24, 0.4 + r(1) * 0.12, pick(STONES, r(0)), r, 2, 0.09);
}

/** Slab to sit on, light under it. */
export function ledge(w: MeshWriter, r: Rnd): void {
  const stone = pick(STONES, r(0));
  w.stream('core').surface(Mat.polishedStone, stone, { wear: 0.5 });
  for (const x of [-0.72, 0.52]) w.box(x, 0, -0.14, x + 0.2, 0.36, 0.14, 'tb');
  if (r(1) < 0.5) w.bevelBox(-0.95, 0.36, -0.22, 0.95, 0.44, 0.22, 0.012);
  else for (let i = 0; i < 3; i++) w.surface(Mat.timber, 0x7d6448, { wear: 0.5, seed: r(2 + i) }).box(-0.95, 0.37, -0.22 + i * 0.15, 0.95, 0.43, -0.09 + i * 0.15, '');
  underglow(w, -0.85, 0.85, 0.355, 0.2);
  for (const [i, x] of [-0.6, 0, 0.6].entries()) if (r(5 + i) < 0.75) w.anchor('seat', x, 0.44, 0.06);
}

/** Planters of dark stone, whole, with a bench between two, or with a drum to sit on. */
export const granite: Cluster = {
  wide: 2.7,
  deep: 0.95,
  draw(w, r) {
    const [stone, h] = [pick(STONES, r(0)), 0.44 + r(1) * 0.06];
    const kind = r(2);
    if (kind < 0.35) {
      trough(w, 0.1, 0.12, 2.6, 0.9, h, stone, r, 3);
      for (const x of [0.65, 1.35, 2.05]) if (r(12 + x) < 0.7) w.anchor('seat', x, h, 0.84);
    } else if (kind < 0.7) {
      trough(w, 0.1, 0.12, 0.92, 0.9, h + 0.12, stone, r, 3);
      trough(w, 1.86, 0.12, 2.6, 0.9, h, stone, r, 8);
      w.stream('detail').surface(Mat.darkMetal, DARK).box(0.92, 0.32, 0.25, 1.86, 0.38, 0.31, 'lr').box(0.92, 0.32, 0.69, 1.86, 0.38, 0.75, 'lr');
      for (let i = 0; i < 4; i++) w.surface(Mat.timber, 0x7d6448, { wear: 0.5, seed: r(14 + i) }).box(0.9, 0.38, 0.2 + i * 0.155, 1.88, 0.42, 0.335 + i * 0.155, 'lr');
      for (const x of [1.15, 1.63]) w.anchor('seat', x, 0.43, 0.55);
    } else {
      trough(w, 0.1, 0.12, 1.5, 0.9, h, stone, r, 3);
      for (const [i, x] of [1.85, 2.4].entries()) {
        w.stream('core').surface(Mat.polishedStone, pick(STONES, r(14 + i)), { wear: 0.5 }).lathe(x, 0.4 + i * 0.22, [[0.2, 0], [0.2, 0.36], [0.22, 0.38], [0.22, 0.42], [0.19, 0.44], [0.01, 0.44]], 18);
        w.anchor('seat', x, 0.44, 0.4 + i * 0.22);
      }
    }
  },
};

/** What the company in the tower thinks of as art. */
export const sculpture: Cluster = {
  wide: 2,
  deep: 1.5,
  draw(w, r) {
    const [x, z, top] = [1, 0.75, 0.42 + r(0) * 0.2];
    w.stream('core').surface(Mat.polishedStone, pick(STONES, r(1)), { wear: 0.4 }).box(x - 0.6, 0, z - 0.5, x + 0.6, 0.1, z + 0.5, 'tb').bevelBox(x - 0.68, 0.1, z - 0.58, x + 0.68, top, z + 0.58, 0.015);
    underglow(w, x - 0.6, x + 0.6, 0.098, z + 0.57);
    w.push().translate(x, top, z).rotate('y', r(2) * 6.28);
    const metal = () => w.stream('core').surface(Mat.steel, r(3) < 0.5 ? 0xc2c6c8 : 0xa8845c, { wear: 0.35 });
    const kind = Math.floor(r(4) * 5);
    if (kind === 0) {
      // Two rings, one through the other.
      metal();
      for (const [i, R] of [0.62, 0.44].entries()) {
        w.push().rotate('y', i * (0.9 + r(5)));
        w.tube(Array.from({ length: 25 }, (_, j): V3 => [Math.cos((j / 24) * 6.2832) * R, 0.66 + Math.sin((j / 24) * 6.2832) * R, 0]), 0.055 + 0.03 * r(6), 8).pop();
      }
    } else if (kind === 1) {
      // A twisted stack.
      w.stream('core').surface(Mat.marble, 0xc9c6be, { wear: 0.3 });
      let y = 0;
      for (let i = 0; i < 5; i++) {
        const s = 0.33 - i * 0.035;
        w.push().translate(0, y, 0).rotate('y', i * (0.35 + r(5) * 0.3)).bevelBox(-s, 0, -s * 0.8, s, 0.3, s * 0.8, 0.02).pop();
        y += 0.3;
      }
    } else if (kind === 2) {
      // Reeds.
      metal();
      for (let i = 0; i < 9; i++) {
        const [a, out] = [i * 2.4, 0.05 + i * 0.03];
        const lean = 0.12 + r(5 + i) * 0.16;
        w.tube([[Math.cos(a) * out, 0, Math.sin(a) * out], [Math.cos(a) * (out + lean), 1 + r(6 + i) * 0.7, Math.sin(a) * (out + lean)]], 0.026, 6);
      }
    } else if (kind === 3) w.stream('detail').prop('statue_whale', 0, 0, 0, { seed: r(5), wear: 0.5 });
    else {
      // Three slabs that lean on each other.
      for (let i = 0; i < 3; i++) w.push().rotate('y', i * 2.09 + r(5)).translate(0, 0, 0.36).rotate('x', -0.24).stream('core').surface(Mat.polishedStone, [0x33373a, 0x6f6c66, 0x24282b][i]!, { wear: 0.3 }).bevelBox(-0.24, 0, -0.05, 0.24, 1.2 + r(6 + i) * 0.35, 0.05, 0.012).pop();
    }
    w.pop();
    w.stream('detail').surface(Mat.darkMetal, DARK).cylinder(x + 0.55, top, z + 0.46, top + 0.07, 0.05, 0.05, 9, 'top');
    w.light('spot', x + 0.55, top + 0.12, z + 0.5, { color: LED, power: 240, angle: 0.75, w: 0.06, shadow: 0.5, range: 5, dir: [-0.5, 0.85, -0.35] });
    facing(w, 'game', x - 0.5, z + 1.05);
    facing(w, 'game', x + 0.35, z + 1.2);
  },
};

/** Glazed box for whoever checks passes at the drive, and the guard beside it. */
export const guardPost: Cluster = {
  wide: 2.1,
  deep: 1.4,
  draw(w, r) {
    const [x0, x1, z0, z1, h] = [0.1, 1.4, 0.06, 1.25, 2.4];
    const color = r(0) < 0.7 ? LED : NEUTRAL;
    w.stream('core').surface(Mat.metal, pick([DARK, 0x5e6468, 0x3a4248], r(1)), { wear: 0.4 });
    w.box(x0, 0, z0, x1, 0.95, z0 + 0.05, 'tb').box(x0, 0, z0 + 0.05, x0 + 0.05, 0.95, z1, 'tbk').box(x1 - 0.05, 0, z0 + 0.05, x1, 0.95, z1, 'tbk').box(x0 + 0.05, 0, z1 - 0.05, x1 - 0.05, 0.95, z1, 'tblr');
    w.box(x0 - 0.01, 0.95, z0 - 0.01, x1 + 0.01, 0.98, z1 + 0.01, '');
    for (const x of [x0, x1 - 0.05]) for (const z of [z0, z1 - 0.05]) w.box(x, 0.98, z, x + 0.05, h - 0.3, z + 0.05, 'tb');
    // Roof with a deep fascia, the name of the trade in it.
    w.bevelBox(x0 - 0.12, h - 0.3, z0, x1 + 0.12, h, z1 + 0.14, 0.02);
    w.surface(Mat.neon, color, { glow: 0.5 });
    word(w, 'SECURITY', (x0 + x1) / 2, h - 0.225, 0.13, 0.17, z1 + 0.144);
    w.quad([x0 + 0.1, h - 0.303, z0 + 0.12], [x1 - 0.1, h - 0.303, z0 + 0.12], [x1 - 0.1, h - 0.303, z1 - 0.1], [x0 + 0.1, h - 0.303, z1 - 0.1]);
    w.stream('holo').surface(Mat.glass, 0x10161a, { glow: 0 }).rect(x0 + 0.05, 0.98, x1 - 0.05, h - 0.3, z1 - 0.03).stream('detail');
    w.surface(Mat.metal, 0x8d9194).box(x0 + 0.05, 0.9, z1 - 0.5, x1 - 0.05, 0.93, z1 - 0.05, 'lrf');
    // Two pictures nobody looks at.
    for (const [i, x] of [0.42, 0.92].entries()) {
      w.push().translate(x, 0.93, z1 - 0.3).rotate('y', Math.PI + (i ? 0.25 : -0.25));
      w.surface(Mat.plastic, 0x141618).box(-0.2, 0.08, -0.03, 0.2, 0.36, 0, '').box(-0.04, 0, -0.03, 0.04, 0.08, 0.05, 'b');
      w.surface(Mat.neon, 0x5f86a0, { glow: 0.16 }).rect(-0.18, 0.1, 0.18, 0.34, 0.002).pop();
    }
    w.prop('stool_bar', 0.7, 0, 0.42, { scale: 0.75, seed: r(2) });
    w.light('point', (x0 + x1) / 2, h - 0.42, (z0 + z1) / 2, { color, power: 110, w: 0.8, shadow: 0.5, range: 8 });
    if (r(3) < 0.6) w.prop('traffic_cone', 1.95, 0, 0.25, { yaw: r(4) * 6, seed: r(4), wear: 0.6 });
    w.anchor('guard', 1.75, 0, 0.95);
  },
};

/** Lit sign on a mast with a call button, read from both ends of the street; its broad sides face along z. */
function taxiSign(w: MeshWriter, x: number, z: number, r: Rnd): void {
  const amber = pick([0xffb648, 0xffd98a, 0xf4f6ff], r(0));
  w.push().translate(x, 0, z);
  w.stream('core').surface(Mat.metal, DARK, { wear: 0.4 }).box(-0.05, 0, -0.05, 0.05, 2.3, 0.05, 'tb').box(-0.52, 2.3, -0.11, 0.52, 2.68, 0.11, '');
  for (const e of [0, Math.PI]) {
    w.push().rotate('y', e).surface(Mat.neon, amber, { glow: 0.42 }).rect(-0.49, 2.33, 0.49, 2.65, 0.113).surface(Mat.plastic, 0x17181a);
    word(w, 'TAXI', 0, 2.39, 0.2, 0.2, 0.116);
    face(w, -0.49, 2.33, 0.49, 2.65, 0.14, amber, 0.42, 0.7, { range: 9 });
    w.pop();
  }
  w.stream('detail').surface(Mat.steel, 0xb4b8ba).box(-0.09, 1.05, 0.05, 0.09, 1.4, 0.11, 'k').surface(Mat.neon, 0x6fe0a0, { glow: 0.4 }).push().translate(0, 1.18, 0.11).rotate('x', Math.PI / 2).cylinder(0, 0, 0, 0.012, 0.028, 0.028, 10, 'top').pop().pop();
}

/** Rail to queue along, from a to b. */
function rail(w: MeshWriter, a: number, b: number, z: number): void {
  w.stream('detail').surface(Mat.steel, 0xb4b8ba, { wear: 0.5 }).tube([[a, 0, z], [a, 0.95, z], [b, 0.95, z], [b, 0, z]], 0.022, 7).tube([[a, 0.5, z], [b, 0.5, z]], 0.014, 6);
}

/** Taxi rank at the kerb; people wait on the pavement behind it. */
export function taxis(w: MeshWriter, r: Rnd): void {
  w.push().translate(-1.2, 0, 0).rotate('y', Math.PI / 2);
  taxiSign(w, 0, 0, r);
  w.pop();
  rail(w, -0.75, 1.35, 0.05);
  queue(w, -0.7, -0.5, 3, 1);
  w.anchor('stop', -1.2, 0, 0.5);
}

/** Roofed taxi rank against a wall. */
export const taxiStand: Cluster = {
  wide: 3.2,
  deep: 1,
  draw(w, r) {
    taxiSign(w, 0.35, 0.35, r);
    const [a, b, z] = [0.85, 3.05, 0.28];
    rail(w, a, b, z);
    if (r(1) < 0.6) {
      // A roof over those who wait.
      w.stream('core').surface(Mat.metal, DARK, { wear: 0.4 }).box(a + 0.1, 0, z - 0.14, a + 0.18, 2.5, z - 0.06, 'tb').box(b - 0.18, 0, z - 0.14, b - 0.1, 2.5, z - 0.06, 'tb').bevelBox(a - 0.05, 2.5, 0.05, b + 0.1, 2.58, 1.15, 0.02);
      w.surface(Mat.neon, LED, { glow: 0.5 }).quad([a + 0.1, 2.497, 0.5], [b - 0.1, 2.497, 0.5], [b - 0.1, 2.497, 0.56], [a + 0.1, 2.497, 0.56]);
      w.light('tube', (a + b) / 2, 2.44, 0.53, { color: LED, power: nits(0.5) * 2, along: [1, 0, 0], w: b - a - 0.2, h: 0.06, shadow: 0.5, range: 9 });
      for (const s of [1.5, 2.4]) w.anchor('shelter', s, 0, 0.62);
    } else w.prop('bench_street', (a + b) / 2, 0, 0.62, { seed: r(2), scale: 0.85, wear: 0.4 }).anchor('seat', 1.6, 0.42, 0.66).anchor('seat', 2.35, 0.42, 0.66);
    queue(w, 1.05, 1.3, 3, 1);
    for (const s of [0.1, 0.62]) w.anchor('stop', s, 0, 1.2);
  },
};

/** Coffee bar in a steel box, lit under its lid. */
export const kiosk: Cluster = {
  wide: 2.7,
  deep: 1.75,
  draw(w, r) {
    const [x0, x1, z0, z1, h] = [0.1, 2.45, 0.08, 1.1, 2.5];
    const skin = pick([DARK, 0x6a4a34, 0x2f4540, 0xb9b2a4], r(0));
    w.stream('core').surface(r(1) < 0.5 ? Mat.metal : Mat.timber, skin, { wear: 0.35 });
    w.box(x0, 0, z0, x1, h, z0 + 0.06, 'tb').box(x0, 0, z0 + 0.06, x0 + 0.06, h, z1 - 0.2, 'tbk').box(x1 - 0.06, 0, z0 + 0.06, x1, h, z1 - 0.2, 'tbk').box(x0, 0, z1 - 0.2, x1, 1.02, z1 - 0.14, 'tb');
    w.surface(Mat.steel, 0xb9bcbe, { wear: 0.4 }).bevelBox(x0 - 0.02, 1.02, z1 - 0.5, x1 + 0.02, 1.06, z1 + 0.1, 0.01);
    underglow(w, x0 + 0.1, x1 - 0.1, 1.015, z1 + 0.08, TUNGSTEN);
    // The lid tips up over the customers.
    w.surface(Mat.metal, skin, { wear: 0.35 }).push().translate(0, h, z0).rotate('x', -0.07).box(x0 - 0.05, 0, 0, x1 + 0.05, 0.07, 1.75, '').surface(Mat.neon, TUNGSTEN, { glow: 0.55 }).quad([x0 + 0.12, -0.004, 0.72], [x1 - 0.12, -0.004, 0.72], [x1 - 0.12, -0.004, 0.77], [x0 + 0.12, -0.004, 0.77]).pop();
    // Shelf with cups and tins, and a lit board of prices.
    w.surface(Mat.wood, 0x7a5c40, { wear: 0.3 }).box(x0 + 0.06, 1.42, z0 + 0.06, x1 - 0.06, 1.45, z0 + 0.3, 'lrk');
    w.surface(Mat.neon, 0xffe2b8, { glow: 0.16 }).rect(0.35, 1.78, 1.3, 2.2, z0 + 0.065).surface(Mat.plastic, 0x2a2420);
    for (let i = 0; i < 5; i++) for (const [a, l] of [[0.42, 0.25 + r(2 + i) * 0.22], [1.08, 0.12]] as const) w.box(a, 1.83 + i * 0.07, z0 + 0.065, a + l, 1.85 + i * 0.07, z0 + 0.068, 'klrtb');
    w.stream('detail');
    for (let i = 0; i < 5; i++) w.prop(i % 2 ? 'teacup' : 'cans', 0.35 + i * 0.42, 1.45, z0 + 0.18, { yaw: r(8 + i) * 0.5, seed: r(8 + i), scale: i % 2 ? 1.2 : 0.7 });
    // The machine.
    w.surface(Mat.chrome, 0xc8ccd0, { wear: 0.3 }).bevelBox(1.5, 1.06, z1 - 0.46, 2.15, 1.46, z1 - 0.1, 0.03).surface(Mat.plastic, 0x141618).box(1.56, 1.1, z1 - 0.1, 2.09, 1.24, z1 - 0.09, 'k');
    for (const x of [1.68, 1.96]) w.surface(Mat.chrome, 0xc8ccd0).cylinder(x, 1.26, z1 - 0.06, 1.32, 0.032, 0.032, 9, 'both');
    w.prop('teacup', 0.55, 1.06, z1 - 0.05, { yaw: r(14) * 6 }).prop('potted_plant_small', 0.25, 1.06, z1 - 0.15, { seed: r(15) });
    w.light('tube', (x0 + x1) / 2, h - 0.12, 0.85, { color: TUNGSTEN, power: nits(0.55) * 4, along: [1, 0, 0], w: x1 - x0 - 0.3, h: 0.05, shadow: 0.6, range: 9 });
    w.anchor('steam', 1.82, 1.48, z1 - 0.2, 0.35, 0xf4e6d8).anchor('stall', 0.95, 0, 0.45);
    for (const x of [0.7, 1.4]) w.anchor('counter', x, 0, z1 + 0.3);
    queue(w, 2.1, z1 + 0.62, 3, 1);
  },
};

/** Slab with a map and arrows, lit from within. */
export function pylon(w: MeshWriter, r: Rnd): void {
  const [wide, h] = [0.3, 1.95 + r(0) * 0.3];
  w.stream('core').surface(Mat.metal, pick([DARK, 0x4c5358, 0x1f3040], r(1)), { wear: 0.35 }).bevelBox(-wide, 0, -0.07, wide, h, 0.07, 0.012);
  for (const e of [0, Math.PI]) {
    w.push().rotate('y', e).surface(Mat.neon, r(2) < 0.6 ? 0xdfe9ff : 0xfff1de, { glow: 0.2 }).rect(-wide + 0.05, 1, wide - 0.05, h - 0.32, 0.073);
    w.surface(Mat.plastic, 0x29323a);
    // Streets, and where you are.
    for (let i = 0; i < 4; i++) w.box(-wide + 0.07, 1.08 + i * 0.17 + r(3 + i) * 0.05, 0.073, wide - 0.07 - r(4 + i) * 0.2, 1.095 + i * 0.17 + r(3 + i) * 0.05, 0.076, 'klrtb');
    for (let i = 0; i < 3; i++) w.box(-wide + 0.12 + i * 0.15 + r(8 + i) * 0.04, 1.04, 0.074, -wide + 0.135 + i * 0.15 + r(8 + i) * 0.04, h - 0.36, 0.077, 'klrtb');
    w.surface(Mat.neon, 0xff5038, { glow: 0.45 }).box(-0.02 + r(12) * 0.1, 1.3, 0.074, 0.02 + r(12) * 0.1, 1.34, 0.079, 'k');
    w.surface(Mat.neon, 0xffffff, { glow: 0.4 });
    word(w, String(1 + Math.floor(r(13) * 28)), 0, h - 0.24, 0.15, 0.2, 0.074);
    w.pop();
  }
  w.light('rect', 0, 1.35, 0.12, { color: 0xdfe9ff, power: nits(0.2) * 0.8, w: 0.5, h: 0.7, range: 5, mode: 0 }).anchor('counter', 0, 0, 0.55);
}

/** Round stone bowl on a ring of light, clipped green in it. */
export function bowl(w: MeshWriter, r: Rnd): void {
  const R = 0.36 + r(0) * 0.08;
  w.stream('core').surface(r(1) < 0.5 ? Mat.polishedStone : Mat.concrete, pick(STONES, r(2)), { wear: 0.5 }).lathe(0, 0, [[R * 0.62, 0.06], [R * 0.95, 0.3], [R, 0.56], [R - 0.05, 0.58], [R - 0.07, 0.5]], 20);
  w.surface(Mat.neon, NEUTRAL, { glow: 0.45 }).cylinder(0, 0, 0, 0.06, R * 0.56, R * 0.56, 16, 'none');
  w.surface(Mat.soil, 0x3a3028).cylinder(0, 0.4, 0, 0.5, R - 0.07, R - 0.07, 14, 'top');
  const [name, scale] = pick(GREENS, r(3));
  w.stream('detail').prop(name, 0, 0.48, 0, { yaw: r(4) * 6, seed: r(4), scale: scale * 1.1 });
  w.light('point', 0, 0.1, R * 0.7, { color: NEUTRAL, power: 16, w: 0.4, shadow: 0.2, range: 4 });
}
