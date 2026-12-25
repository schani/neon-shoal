import { leafSeed, Mat, type MeshWriter, screenLight, type ScreenProgramme, screenSeed, signSlot } from '../../../../engine';
import { face as shining, tubeLight } from '../common';
import { cast, COOL, dark, lit, metal, stone } from './look';
import { mark, word } from './mark';
import type { Front } from './shaft';
import { boss, cheek, louvres, pour, shelf, washed } from './solids';

/** Colour of the light lines a building was fitted with. */
export const lineColor = (f: Front): number => (f.d.b.rnd(149) < 0.7 ? COOL : 0xffdcae);

/** Upright line of light let into a wall at x. */
function seam(w: MeshWriter, f: Front, x: number, y0: number, y1: number, z: number): void {
  dark(w).rect(x - 0.05, y0, x + 0.05, y1, z + 0.012);
  lit(w, lineColor(f), 0.6).rect(x - 0.016, y0 + 0.04, x + 0.016, y1 - 0.04, z + 0.014);
  tubeLight(w, [x, y0 + 0.1, z + 0.09], [x, y1 - 0.1, z + 0.09], lineColor(f), 0.3, 0.05, { range: 7 });
}

/** Closed bay of the base: concrete cast in panels, their tie holes, what drains and serves the building, a louvre. */
export function screen(w: MeshWriter, f: Front, x0: number, x1: number, y1: number, z: number, upper: boolean): void {
  const { c, k } = f;
  const s = c.frnd(c.wall.edge, 425);
  const wide = x1 - x0;
  pour(w, k.plane, k.planeColor, [x0, 0, x1, y1], z, c.rnd(425));
  const [n, m] = [Math.max(1, Math.round(wide / 1.8)), Math.max(1, Math.round(y1 / 1.13))];
  dark(w.stream('detail'));
  for (let i = 0; i < n; i++)
    for (let j = 0; j < m; j++)
      for (const u of [0.22, 0.78]) {
        const [x, y] = [x0 + (wide * (i + u)) / n, (y1 * (j + 0.5)) / m];
        w.quad([x - 0.028, y, z + 0.009], [x, y - 0.028, z + 0.009], [x + 0.028, y, z + 0.009], [x, y + 0.028, z + 0.009]);
      }
  w.stream('core');
  const drained = s > 0.55;
  if (drained) {
    // Rainwater pipe with its brackets and shoe.
    const x = s > 0.78 ? x0 + 0.22 : x1 - 0.22;
    w.stream('detail').surface(Mat.metal, 0x565a5c, { wear: 0.8 });
    w.tube(upper ? [[x, 0, z + 0.11], [x, y1, z + 0.11]] : [[x + 0.02, 0.1, z + 0.24], [x, 0.24, z + 0.11], [x, y1, z + 0.11]], 0.055, 8);
    for (let i = 0; i < m; i++) w.box(x - 0.08, (y1 * (i + 0.5)) / m + 0.1, z, x + 0.08, (y1 * (i + 0.5)) / m + 0.15, z + 0.175);
    w.stream('core');
  }
  w.decal('leak', x0 + 0.1, y1 * 0.25, x1 - 0.1, y1, z + 0.01, { seed: s, opacity: 0.8 });
  if (n > 1 && f.d.b.rnd(151) < 0.6) seam(w, f, x0 + (wide * (1 + Math.floor((n - 1) * s))) / n, upper ? 0 : 0.3, y1, z);
  if (s < 0.4 && wide > 1.8) {
    const a = (x0 + x1) / 2;
    metal(w, k);
    louvres(w, a - 0.7, a + 0.7, y1 - 1.3, y1 - 0.4, z + 0.12, 0.13);
    w.box(a - 0.78, y1 - 1.38, z, a - 0.7, y1 - 0.32, z + 0.13).box(a + 0.7, y1 - 1.38, z, a + 0.78, y1 - 0.32, z + 0.13).box(a - 0.7, y1 - 0.4, z, a + 0.7, y1 - 0.32, z + 0.13);
  }
  if (!upper && wide > 1.3) kit(w, f, x0 + (drained ? 0.45 : 0.15), x1 - (drained ? 0.45 : 0.15), y1, z + 0.007);
}

/** What serves a building within reach of the street. */
const KIT = ['inlet', 'conduits', 'hatch', 'meter', 'notice'] as const;

function kit(w: MeshWriter, f: Front, x0: number, x1: number, y1: number, z: number): void {
  const { c, k } = f;
  const r = (i: number) => c.frnd(c.wall.edge, 480 + i);
  const n = Math.min(3, Math.floor((x1 - x0) / 1.1));
  for (let i = 0; i < n; i++) {
    const slot = (x1 - x0) / n;
    const x = x0 + slot * (i + 0.35 + 0.3 * r(i));
    const seed = r(4 + i);
    w.stream('detail');
    switch (KIT[Math.floor(r(9) * 5 + i * 2) % 5]!) {
      case 'inlet': {
        // Where the fire brigade feeds the risers.
        w.surface(Mat.steel, 0x8a8f92, { wear: 0.6 }).box(x - 0.34, 0.5, z, x + 0.34, 1.02, z + 0.05, 'k');
        w.surface(Mat.chippedPaint, 0x8c2a20, { wear: 0.7, seed }).rect(x - 0.3, 0.54, x + 0.3, 0.98, z + 0.052);
        w.surface(Mat.metal, 0x9a7a3c, { wear: 0.5 });
        for (const s of [-0.14, 0.14]) w.push().translate(x + s, 0.72, z + 0.05).rotate('x', Math.PI / 2 - 0.3).cylinder(0, 0, 0, 0.13, 0.055, 0.055, 10, 'none').cylinder(0, 0.13, 0, 0.17, 0.075, 0.075, 10, 'both').pop();
        break;
      }
      case 'conduits': {
        w.surface(Mat.galvanised, 0x8f9496, { wear: 0.7 }).box(x - 0.2, 1.05, z, x + 0.2, 1.6, z + 0.14, 'k');
        const count = 2 + Math.floor(3 * seed);
        for (let j = 0; j < count; j++) {
          const at = x - 0.14 + (0.28 * j) / Math.max(1, count - 1);
          w.cylinder(at, 1.6, z + 0.05, y1, 0.02, 0.02, 6, 'none');
        }
        for (let y = 2; y < y1; y += 0.9) w.box(x - 0.19, y, z, x + 0.19, y + 0.03, z + 0.075, 'k');
        break;
      }
      case 'hatch':
        boss(w.surface(Mat.metal, 0x5c6062, { wear: 0.8, seed }), x - 0.38, 0.3, x + 0.38, 1.25, z - 0.02, z + 0.045, 0.012);
        w.surface(Mat.steel, 0x9aa0a4, { wear: 0.5 }).box(x + 0.24, 0.72, z + 0.045, x + 0.28, 0.9, z + 0.08, 'k');
        for (const y of [0.42, 1.08]) w.box(x - 0.41, y, z, x - 0.36, y + 0.1, z + 0.065, 'k');
        break;
      case 'meter':
        w.stream('core').prop(seed < 0.5 ? 'electric_cabinet' : 'electric_cabinet_wide', x, 0.02, z + 0.24, { wear: 0.6, seed });
        break;
      default: {
        const board = signSlot('label', seed, { tags: ['notice'] });
        const wide = Math.min(0.62, 0.42 * board.aspect);
        const high = wide / board.aspect;
        metal(w, k).box(x - wide / 2 - 0.02, 1.7 - high / 2 - 0.02, z, x + wide / 2 + 0.02, 1.7 + high / 2 + 0.02, z + 0.02, 'k');
        w.surface(Mat.sign, 0xffffff, { wear: 0.4 }).rect(x - wide / 2, 1.7 - high / 2, x + wide / 2, 1.7 + high / 2, z + 0.022, board.uv);
        w.stream('core').prop('cctv_small', x, 2.7, z);
      }
    }
    w.stream('core');
  }
}

/** Wall that carries the owner's name in steel letters, lit from behind: polished slabs, or concrete cast in flutes and raked by a line of light. */
export function nameWall(w: MeshWriter, f: Front, x0: number, x1: number, y1: number, z: number): void {
  const { c, d, k } = f;
  const r = (i: number) => c.frnd(c.wall.edge, 490 + i);
  const wide = x1 - x0;
  const color = lineColor(f);
  const foot = Math.min(2.55, y1 - 0.75) - 0.5 * r(0);
  const tall = Math.min(0.24 + 0.24 * r(1), (y1 - foot) * 0.6);
  if (d.b.rnd(152) < 0.5) {
    const side = r(2) < 0.5 ? 0 : 1;
    const reach = (x: number) => (side ? x1 - x : x - x0);
    flutes(w, f, x0, x1, 0, y1, z, (x, facing) => (facing === (side ? 1 : -1) ? 1.6 : facing ? 0.15 : 1) * 0.17 * Math.exp(-reach(x) / 1.1));
    const x = side ? x1 - 0.06 : x0 + 0.06;
    lit(w, color, 0.62).rect(x - 0.02, 0.02, x + 0.02, y1, z + 0.02);
    tubeLight(w, [x, 0.2, z + 0.12], [x, y1 - 0.2, z + 0.12], color, 0.3, 0.05, { range: 7 });
    word(w, f, (x0 + x1) / 2, foot, tall, wide * 0.72, z + 0.11);
    return;
  }
  const slabs = Math.max(1, Math.round(wide / 1.2));
  const reach = Math.min(wide * 0.4, 1.5);
  washed(w, k.base, k.baseColor, 14, 8, (u, v) => [x0 + wide * u, y1 * v, z], [0, 0, 1], (u, v) => {
    const [dx, dy] = [Math.max(0, Math.abs(u - 0.5) * wide - reach), Math.max(0, Math.abs(y1 * v - foot - tall / 2) - tall * 0.4)];
    return 0.2 * Math.exp(-(dx * dx + dy * dy) * 6);
  }, [wide, y1]);
  dark(w.stream('detail'));
  for (let i = 1; i < slabs; i++) w.rect(x0 + (wide * i) / slabs - 0.006, 0, x0 + (wide * i) / slabs + 0.006, y1, z + 0.003);
  w.rect(x0, 1.2, x1, 1.212, z + 0.003).stream('core');
  word(w, f, (x0 + x1) / 2, foot, tall, wide * 0.72, z + 0.055);
  if (wide > 2.6 && foot > 1.9 && r(3) < 0.6) mark(w, f, (x0 + x1) / 2, foot - 1.15, 0.8, z, false);
  shining(w, x0 + wide * 0.2, foot, x1 - wide * 0.2, foot + tall, z + 0.12, color, 0.06, 1, { shadow: 0.3 });
}

/** Concrete cast in upright flutes. `glow(x, facing)` lights a flute's left flank (−1), face (0) and right flank (1). */
function flutes(w: MeshWriter, { k, d }: Front, x0: number, x1: number, y0: number, y1: number, z: number, glow: (x: number, facing: -1 | 0 | 1) => number): void {
  const n = Math.max(3, Math.round((x1 - x0) / (0.15 + 0.1 * d.b.rnd(153))));
  const p = (x1 - x0) / n;
  const [a, b, out] = [p * 0.22, p * 0.34, 0.07];
  for (let i = 0; i < n; i++) {
    const x = x0 + p * i;
    const on = (facing: -1 | 0 | 1) => w.surface(Mat.castConcrete, k.planeColor, { glow: glow(x + p / 2, facing), wear: 0.6 });
    dark(w).rect(x, y0, x + a, y1, z);
    on(-1).quad([x + a, y0, z], [x + b, y0, z + out], [x + b, y1, z + out], [x + a, y1, z]);
    on(0).rect(x + b, y0, x + p - (b - a), y1, z + out);
    on(1).quad([x + p - (b - a), y0, z + out], [x + p, y0, z], [x + p, y1, z], [x + p - (b - a), y1, z + out]);
  }
}

const SHOWS: readonly ScreenProgramme[] = ['water', 'silk', 'smoke', 'water', 'profile'];

/** Tall screen let into the stone, over as many storeys as the base has: this piece runs from `from` to `from + y1` of `total` metres. */
export function tallScreen(w: MeshWriter, f: Front, x0: number, x1: number, y1: number, z: number, from: number, total: number): void {
  const { c, k } = f;
  const r = (i: number) => c.frnd(c.wall.edge, 500 + i);
  const [m, half] = [(x0 + x1) / 2, Math.min((x1 - x0) / 2 - 0.3, 0.8 + 0.8 * r(0))];
  const [lo, hi] = [0.55, total - 0.5];
  const [a, b] = [Math.max(0, lo - from), Math.min(y1, hi - from)];
  const programme = SHOWS[Math.floor(r(1) * SHOWS.length)]!;
  const deep = 0.22;
  stone(w, k);
  w.rect(x0, 0, m - half, y1, z).rect(m + half, 0, x1, y1, z);
  cheek(w, m - half, a, b, z - deep, z, 1);
  cheek(w, m + half, a, b, z - deep, z, -1);
  if (a > 0) shelf(w.rect(m - half, 0, m + half, a, z), m - half, m + half, a, z - deep, z, true);
  if (b < y1) shelf(w.rect(m - half, b, m + half, y1, z), m - half, m + half, b, z - deep, z, false);
  w.surface(Mat.screen, 0xffffff, { glow: 0.3, seed: screenSeed(programme, r(2)) }).rect(m - half, a, m + half, b, z - deep, [0, (from + a - lo) / (hi - lo), 1, (from + b - lo) / (hi - lo)]);
  shining(w, m - half, a, m + half, b, z + 0.02, screenLight(programme), 0.3, 0.6, { shadow: 0.6 });
}

/** What stands between two columns: stone bench on a line of light, trough of reeds, steel posts. */
export const SEATS = ['bench', 'trough', 'posts'] as const;

export function seat(w: MeshWriter, f: Front, what: string, x0: number, x1: number, z: number): void {
  const { c, k } = f;
  if (what === 'posts') {
    w.surface(Mat.steel, 0x9aa0a4, { wear: 0.5 });
    const n = Math.max(1, Math.round((x1 - x0) / 1.1));
    for (let i = 0; i < n; i++) w.cylinder(x0 + ((x1 - x0) * (i + 0.5)) / n, 0.02, z, 0.92, 0.055, 0.055, 12, 'top');
    return;
  }
  if (what === 'bench') {
    dark(w).box(x0 + 0.1, 0.02, z - 0.12, x1 - 0.1, 0.13, z + 0.12, 'bt');
    lit(w, lineColor(f), 0.55).rect(x0 + 0.12, 0.09, x1 - 0.12, 0.115, z + 0.125);
    stone(w, k);
    boss(w, x0, 0.13, x1, 0.45, z - 0.2, z + 0.22, 0.02);
    w.quad([x1, 0.13, z - 0.2], [x0, 0.13, z - 0.2], [x0, 0.45, z - 0.2], [x1, 0.45, z - 0.2]);
    tubeLight(w, [x0 + 0.15, 0.09, z + 0.2], [x1 - 0.15, 0.09, z + 0.2], lineColor(f), 0.12, 0.04, { range: 3 });
    return;
  }
  cast(w, Mat.castConcrete, k.baseColor, c.frnd(c.wall.edge, 505));
  boss(w, x0, 0.02, x1, 0.5, z - 0.2, z + 0.2, 0.02);
  w.quad([x1, 0.02, z - 0.2], [x0, 0.02, z - 0.2], [x0, 0.5, z - 0.2], [x1, 0.5, z - 0.2]);
  shelf(w.surface(Mat.soil, 0x2c2822, { wear: 0.5 }), x0 + 0.03, x1 - 0.03, 0.503, z - 0.17, z + 0.17, true);
  // Reeds, clipped level.
  const n = Math.max(2, Math.round((x1 - x0) / 0.32));
  w.stream('foliage');
  for (let i = 0; i < n; i++) {
    const [r, x] = [c.frnd(c.wall.edge, 506 + i), x0 + ((x1 - x0) * (i + 0.5)) / n];
    w.surface(Mat.leaf, 0x6d7a68, { seed: leafSeed('grass', r) }).rect(x - 0.3, 0.48, x + 0.3, 1.12 + 0.14 * r, z + (i % 2 ? 0.07 : -0.07), [0, 0, 1, 1]);
  }
  w.stream('core');
}

/** Lamp over a back door, by building. */
export function doorLamp(w: MeshWriter, f: Front, x: number, z: number): void {
  const { c, d, k } = f;
  const color = lineColor(f);
  const kind = Math.floor(d.b.rnd(154) * 4);
  if (kind === 0) {
    // A line beside the frame.
    metal(w, k).box(x - 0.61, 0.3, z, x - 0.55, 2.2, z + 0.03, 'k');
    lit(w, color, 0.6).rect(x - 0.594, 0.34, x - 0.566, 2.16, z + 0.032);
    tubeLight(w, [x - 0.58, 0.4, z + 0.08], [x - 0.58, 2.1, z + 0.08], color, 0.3, 0.05, { range: 6 });
  } else if (kind === 1) {
    // A slot in a steel hood as wide as the door.
    metal(w, k).box(x - 0.62, 2.24, z, x + 0.62, 2.31, z + 0.42, 'k');
    lit(w, color, 0.6);
    shelf(w, x - 0.5, x + 0.5, 2.236, z + 0.3, z + 0.34, false);
    w.light('spot', x, 2.2, z + 0.3, { color, power: 130, angle: 1.2, w: 0.5, shadow: 0.5 });
  } else if (kind === 2) {
    // Two cones, up and down the wall.
    metal(w, k).box(x - 0.055, 2.36, z, x + 0.055, 2.66, z + 0.13, 'k');
    lit(w, color, 0.7);
    shelf(w, x - 0.035, x + 0.035, 2.356, z + 0.03, z + 0.1, false);
    shelf(w, x - 0.035, x + 0.035, 2.664, z + 0.03, z + 0.1, true);
    w.light('spot', x, 2.33, z + 0.12, { color, power: 170, angle: 0.7, core: 0.7, w: 0.08, shadow: 0.5 });
    w.light('spot', x, 2.7, z + 0.12, { color, power: 170, angle: 0.7, core: 0.7, w: 0.08, dir: [0, 1, 0] });
  } else {
    w.prop('wall_lamp_bulkhead', x, 2.45, z, { glow: 1, seed: c.rnd(8) });
    w.light('point', x, 2.42, z + 0.3, { color: 0xffe9c8, power: 85, w: 0.2 });
  }
}
