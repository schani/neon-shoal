import { Mat, type MeshWriter, type PropName, PRINTS } from '../../../../engine';
import type { WallCtx } from '../../context';
import { barsUp, cloth, type Hole, type Landmark, landmarkAt, mixColor, neonSign, posterCase, shade, wallSign, wire } from '../common';
import { price } from '../common/wares';
import { type Parcel, pick } from './house';

/*
 * What a house hangs or stands beside its door. One of a kind to a wall, as far as can be from the next of its kind.
 */

/** A free stretch of wall, its plane at z. */
interface Spot {
  a: number;
  b: number;
  z: number;
  r(k: number): number;
  timber: number;
}
interface Item {
  /** Least width of wall it needs, metres. */
  wide: number;
  /** Stands on the ground, with nothing else before it. */
  stands?: true;
  draw(w: MeshWriter, s: Spot): void;
}

const middle = ({ a, b }: Spot): number => (a + b) / 2;
/** Middle of something `wide` metres wide, anywhere it fits. */
const along = ({ a, b, r }: Spot, wide: number, k = 0): number => a + wide / 2 + Math.max(0, b - a - wide) * r(k);
const PASTEL = [0xe8d9a8, 0xe2b9a0, 0xd8d8c8, 0xc9d3b4, 0xe0c0c4] as const;
const WOOD = [0xb89a70, 0x8a6c4c, 0xa08a6a, 0x6e5642] as const;
const FIGURES = ['martini', 'lips', 'rose', 'coffee', 'crescent', 'koi', 'microphone', 'dice', 'anchor', 'heart', 'lotus', 'eye'] as const;

const ITEMS = {
  /** Lit case with the menu. */
  case: { wide: 0.42, draw: (w, s) => posterCase(w, s.r(1), along(s, 0.42), 0.95 + 0.3 * s.r(2), Math.min(0.5 + 0.3 * s.r(3), (s.b - s.a) * 1.25), s.z, { tags: ['food', 'drink'] }) },
  /** Bills pasted over bills. */
  bills: {
    wide: 0.4,
    draw(w, s) {
      const wide = Math.min(s.b - s.a, 0.4 + 0.8 * s.r(1));
      const [m, y] = [along(s, wide), 0.7 + 0.6 * s.r(2)];
      w.decal('flyers', m - wide / 2, y, m + wide / 2, y + 0.45 + 0.6 * s.r(3), s.z, { seed: s.r(4) });
      if (s.r(5) < 0.5) w.decal('stickers', m - 0.2, y - 0.35, m + 0.15, y - 0.05, s.z, { seed: s.r(6) });
    },
  },
  /** Today's dishes on slips of paper under a batten. */
  slips: {
    wide: 0.45,
    draw(w, s) {
      const n = Math.min(9, Math.floor((s.b - s.a) / 0.13));
      const [x, y] = [middle(s) - n * 0.065, 1.62 + 0.2 * s.r(1)];
      w.stream('detail').surface(Mat.wood, pick(WOOD, s.r(2)), { wear: 0.8 }).box(x - 0.03, y, s.z, x + n * 0.13, y + 0.035, s.z + 0.02, 'k');
      for (let i = 0; i < n; i++) {
        if (s.r(20 + i) < 0.18) continue;
        const [long, lift] = [0.3 + 0.16 * s.r(3), 0.02 + 0.03 * s.r(30 + i)];
        const x0 = x + 0.13 * i;
        w.surface(Mat.fabric, pick(PASTEL, s.r(4) + 0.24 * s.r(40 + i)), { wear: 0.5 });
        w.quad([x0, y - long, s.z + lift], [x0 + 0.1, y - long, s.z + lift], [x0 + 0.1, y, s.z + 0.021], [x0, y, s.z + 0.021]);
        w.surface(Mat.wood, 0x1d1a18);
        // Ink, a word to a slip.
        for (let j = 0, down = 0.05; down < long - 0.07; j++, down += 0.062) w.rect(x0 + 0.03, y - down - 0.036, x0 + 0.045 + 0.028 * s.r(50 + i * 5 + j), y - down, s.z + 0.023 + (lift - 0.021) * (down / long));
      }
    },
  },
  /** Photographs of the dishes, gone blue behind their plastic. */
  photos: {
    wide: 0.5,
    draw(w, s) {
      const n = Math.max(2, Math.min(4, Math.floor((s.b - s.a) / 0.27)));
      const rows = 1 + Math.floor(s.r(1) * 2.9);
      const [x, y] = [middle(s) - n * 0.125, 1.05 + 0.25 * s.r(2)];
      w.stream('detail').surface(Mat.wood, shade(s.timber, 0.1), { wear: 0.7 }).box(x - 0.03, y - 0.03, s.z, x + n * 0.25 + 0.01, y + rows * 0.21 + 0.01, s.z + 0.02, 'k');
      const dishes = PRINTS.packs.filter((p) => p.kind === 'dish' || p.kind === 'catch');
      for (let i = 0; i < n * rows; i++) {
        const [x0, y0] = [x + (i % n) * 0.25, y + Math.floor(i / n) * 0.21];
        w.surface(Mat.plastic, 0xd9d5c6, { wear: 0.6 }).rect(x0, y0, x0 + 0.23, y0 + 0.19, s.z + 0.022);
        w.print(pick(dishes, s.r(20 + i)), x0 + 0.012, y0 + 0.045, x0 + 0.218, y0 + 0.178, s.z + 0.022, 0xb8c4cc);
        price(w, x0 + 0.12, y0 + 0.002, s.z + 0.03, s.r(40 + i));
      }
    },
  },
  /** Plates of wood with the names of the regulars. */
  plaques: {
    wide: 0.5,
    draw(w, s) {
      const n = Math.min(8, Math.floor((s.b - s.a) / 0.105));
      const [x, rows] = [middle(s) - n * 0.0525, 2 + Math.floor(s.r(1) * 1.6)];
      for (let j = 0; j < rows; j++) {
        const y = 1.86 - j * 0.34;
        w.stream('detail').surface(Mat.wood, shade(s.timber, -0.1), { wear: 0.8 }).box(x - 0.04, y, s.z, x + n * 0.105 + 0.02, y + 0.03, s.z + 0.03, 'k');
        for (let i = 0; i < n; i++) {
          const v = s.r(20 + j * 8 + i);
          if (v < 0.14) continue;
          w.surface(Mat.timber, mixColor(0xc6a878, 0x7a5c40, v), { wear: 0.6 }).box(x + i * 0.105, y - 0.27, s.z + 0.004, x + i * 0.105 + 0.085, y - 0.01, s.z + 0.018, 'k');
          w.surface(Mat.wood, v < 0.9 ? 0x1d1a18 : 0xa03024);
          for (let k = 0; k < 3; k++) w.rect(x + i * 0.105 + 0.022, y - 0.09 - k * 0.07, x + i * 0.105 + 0.045 + 0.02 * s.r(60 + i * 3 + k), y - 0.05 - k * 0.07, s.z + 0.019);
        }
      }
    },
  },
  /** Painted board, taller than wide. */
  board: { wide: 0.3, draw: (w, s) => void wallSign(w, 'tall', s.r(1), along(s, 0.32), 0.75 + 0.3 * s.r(2), 0.95 + 0.35 * s.r(3), Math.min(0.42, s.b - s.a), 0xffffff, 0, s.z + 0.01, { color: undefined, tags: ['food', 'drink'], kinds: ['painted'] }) },
  /** A drawing in bent glass. */
  neon: { wide: 0.6, draw: (w, s) => neonSign(w.translate(middle(s), 1.45 + 0.2 * s.r(1), s.z), pick(FIGURES, s.r(2)), 0, 0, Math.min(0.75, s.b - s.a - 0.05), { seed: 0.89 * s.r(3), ails: s.r(4) < 0.12 ? { faulty: 0 } : null, lamps: 1 }) },
  /** Letter boxes of everybody upstairs. */
  letters: {
    wide: 0.36,
    draw(w, s) {
      const [n, rows, size] = [s.b - s.a > 0.72 && s.r(1) < 0.6 ? 2 : 1, 2 + Math.floor(3 * s.r(2)), 0.3];
      const [x, y] = [along(s, n * size) - (n * size) / 2, 1.5 - rows * 0.12];
      const [paint, bent] = [pick([0x7c8a80, 0x8f3a2c, 0xa8a498, 0x46596a, 0x6d6250], s.r(3)), s.r(4)];
      for (let i = 0; i < n * rows; i++) {
        const [x0, y0] = [x + (i % n) * size, y + Math.floor(i / n) * 0.225];
        w.stream('detail').surface(Mat.chippedPaint, s.r(20 + i) < 0.2 ? 0x9a978c : paint, { wear: 0.5 + 0.5 * s.r(30 + i) }).box(x0 + 0.006, y0, s.z, x0 + size - 0.006, y0 + 0.213, s.z + 0.13, 'k');
        w.surface(Mat.darkMetal, 0x17191a).rect(x0 + 0.05, y0 + 0.15, x0 + size - 0.05, y0 + 0.175, s.z + 0.132);
        w.surface(Mat.fabric, 0xd8d2c0, { wear: 0.6 }).rect(x0 + 0.08, y0 + 0.06, x0 + size - 0.08, y0 + 0.1, s.z + 0.132);
        if (s.r(40 + i) < 0.3) w.quad([x0 + 0.08, y0 + 0.14, s.z + 0.132], [x0 + 0.2, y0 + 0.14, s.z + 0.2], [x0 + 0.2, y0 + 0.17, s.z + 0.2 + 0.02 * bent], [x0 + 0.08, y0 + 0.17, s.z + 0.132]);
      }
    },
  },
  /** Gas meter, its valve, its pipes. */
  gas: {
    wide: 0.36,
    draw(w, s) {
      const [x, y, z] = [along(s, 0.36), 0.75 + 0.5 * s.r(1), s.z];
      w.stream('detail').surface(Mat.metal, 0xb9b6a6, { wear: 0.8 }).box(x - 0.12, y, z + 0.03, x + 0.12, y + 0.24, z + 0.17, '');
      w.surface(Mat.glassFrosted, 0x3a3d3c).rect(x - 0.07, y + 0.12, x + 0.07, y + 0.17, z + 0.172);
      w.surface(Mat.galvanised, 0xb0ada2, { wear: 0.8 }).tube([[x - 0.07, y + 0.24, z + 0.1], [x - 0.07, y + 0.42, z + 0.1], [x - 0.13, y + 0.46, z + 0.05], [x - 0.13, 2.5, z + 0.05]], 0.016, 6).tube([[x + 0.07, y + 0.24, z + 0.1], [x + 0.07, y + 0.36, z + 0.1], [x + 0.13, y + 0.38, z + 0.05], [x + 0.13, 0.02, z + 0.05]], 0.016, 6);
      w.surface(Mat.paintedWood, 0xc23a26).box(x - 0.075, y + 0.33, z + 0.12, x - 0.065, y + 0.41, z + 0.15, '');
      w.decal('rust', x - 0.16, y - 0.5, x + 0.1, y, z, { seed: s.r(2) });
    },
  },
  /** Shelf with a cat, a bottle and whatever else brings customers. */
  altar: {
    wide: 0.36,
    draw(w, s) {
      const [x, y, z] = [along(s, 0.36), 1.42 + 0.2 * s.r(1), s.z];
      w.stream('detail').surface(Mat.wood, pick([0x7a2c22, 0x5a4636, 0x9a7a50], s.r(2)), { wear: 0.6 }).box(x - 0.17, y - 0.02, z, x + 0.17, y, z + 0.2, 'k');
      for (const e of [-0.13, 0.13]) w.box(x + e - 0.01, y - 0.14, z, x + e + 0.01, y - 0.02, z + 0.12, 'k');
      w.box(x - 0.165, y, z, x - 0.15, y + 0.36, z + 0.17, 'kb').box(x + 0.15, y, z, x + 0.165, y + 0.36, z + 0.17, 'kb');
      w.quad([x - 0.22, y + 0.33, z + 0.25], [x + 0.22, y + 0.33, z + 0.25], [x + 0.18, y + 0.46, z], [x - 0.18, y + 0.46, z]).quad([x + 0.22, y + 0.33, z + 0.25], [x - 0.22, y + 0.33, z + 0.25], [x - 0.18, y + 0.45, z], [x + 0.18, y + 0.45, z]);
      w.prop('statue_cat', x - 0.05, y, z + 0.1, { scale: 0.8, tint: s.r(3) < 0.6 ? 0xffffff : 0xc89a4a, yaw: 0.4 * s.r(4) }).prop(s.r(5) < 0.5 ? 'bottle_green' : 'bottle_dark', x + 0.09, y, z + 0.09, { scale: 0.75 }).prop('teacup', x + 0.08, y, z + 0.16, { scale: 0.7 });
    },
  },
  /** Umbrellas that customers left. */
  umbrellas: {
    wide: 0.4,
    stands: true,
    draw(w, s) {
      const [x, z] = [along(s, 0.4), s.z + 0.2];
      w.stream('detail').surface(Mat.galvanised, 0x9a978c, { wear: 0.8 });
      if (s.r(1) < 0.5) w.cylinder(x, 0, z, 0.42, 0.13, 0.15, 12, 'none').cylinder(x, 0, z, 0.03, 0.12, 0.12, 12, 'top');
      else {
        for (const y of [0.1, 0.5]) w.tube([[x - 0.18, y, z - 0.09], [x + 0.18, y, z - 0.09], [x + 0.18, y, z + 0.09], [x - 0.18, y, z + 0.09], [x - 0.18, y, z - 0.09]], 0.008, 4);
        for (const [e, f] of [[-0.18, -0.09], [0.18, -0.09], [0.18, 0.09], [-0.18, 0.09]] as const) w.tube([[x + e, 0, z + f], [x + e, 0.5, z + f]], 0.008, 4);
      }
      for (let i = 0, n = 2 + Math.floor(3 * s.r(2)); i < n; i++) {
        const [u, v] = [s.r(20 + i) - 0.5, s.r(30 + i) - 0.5];
        w.push().translate(x + u * 0.08, 0.04, z + v * 0.05).rotate('z', -u * 0.32).rotate('x', v * 0.2);
        w.surface(Mat.fabric, pick([0x23272e, 0xc7cbc8, 0x7a2f2a, 0x2f4a5e, 0xc7cbc8, 0x4d5a3c], s.r(40 + i)), { wear: 0.4 }).cylinder(0, 0.05, 0, 0.62, 0.012, 0.042, 7, 'top');
        w.surface(Mat.plastic, 0x1c1c1c).tube([[0, 0, 0], [0, 0.8, 0], [0.02, 0.86, 0], [0.06, 0.86, 0], [0.075, 0.81, 0]], 0.008, 4).pop();
      }
    },
  },
  /** Straw-bound casks, the brewer's present. */
  casks: {
    wide: 0.55,
    stands: true,
    draw(w, s) {
      const across = s.b - s.a > 1.1 && s.r(1) < 0.6 ? 2 : 1;
      const x = along(s, across * 0.5) - (across - 1) * 0.25;
      for (let i = 0; i < across; i++)
        for (let j = 0, up = 1 + Math.floor((i ? 1.6 : 2.7) * s.r(2 + i)); j < up; j++) {
          const [cx, y, z] = [x + i * 0.5, j * 0.47, s.z + 0.27];
          w.stream('detail').surface(Mat.fabric, mixColor(0xd9cba0, 0xa9946a, s.r(10 + i * 3 + j)), { wear: 0.6 }).cylinder(cx, y, z, y + 0.46, 0.225, 0.235, 14, 'top');
          w.surface(Mat.fabric, 0x9a8456);
          for (const h of [0.05, 0.4]) w.cylinder(cx, y + h, z, y + h + 0.035, 0.243, 0.243, 14, 'none');
          const mark = pick([0x9c2c22, 0x22344e, 0x1d1a18, 0x2f5a3c], s.r(20 + i * 3 + j));
          w.surface(Mat.paintedWood, mark, { wear: 0.5 });
          for (let k = -2; k < 2; k++) {
            const at = (t: number, h: number) => [cx + Math.sin(t) * 0.241, y + h, z + Math.cos(t) * 0.241] as const;
            const [t, low, high] = [k * 0.24 + 0.02, 0.13 + 0.08 * s.r(40 + k + i * 9 + j * 5), 0.36 - 0.06 * s.r(60 + k + i * 9 + j * 5)];
            w.quad(at(t, low), at(t + 0.17, low), at(t + 0.17, high), at(t, high));
          }
        }
    },
  },
  /** Pots on a stepped stand. */
  pots: {
    wide: 0.6,
    stands: true,
    draw(w, s) {
      const wide = Math.min(1.2, s.b - s.a);
      const m = along(s, wide);
      const steps = 2 + Math.floor(1.7 * s.r(1));
      w.stream('detail').surface(Mat.planks, pick(WOOD, s.r(2)), { wear: 0.9 });
      for (let j = 0; j < steps; j++) w.box(m - wide / 2, 0.22 + j * 0.24, s.z + 0.02 + (steps - 1 - j) * 0.17, m + wide / 2, 0.245 + j * 0.24, s.z + 0.2 + (steps - 1 - j) * 0.17, '');
      for (const e of [-1, 1]) w.box(m + e * (wide / 2 - 0.05) - 0.015, 0, s.z + 0.05, m + e * (wide / 2 - 0.05) + 0.015, 0.22 + (steps - 1) * 0.24, s.z + 0.09, 't').box(m + e * (wide / 2 - 0.05) - 0.015, 0, s.z + steps * 0.17 - 0.06, m + e * (wide / 2 - 0.05) + 0.015, 0.22, s.z + steps * 0.17 - 0.02, 't');
      const plants: readonly [PropName, number][] = [['potted_plant_small', 1.2], ['anthurium_small', 0.45], ['fern', 0.5], ['pachira_small', 0.55], ['calathea', 0.5], ['potted_plant_broad', 0.42]];
      for (let j = 0; j < steps; j++)
        for (let i = 0, n = Math.max(2, Math.round(wide / 0.32)); i < n; i++) {
          const v = s.r(20 + j * 5 + i);
          if (v < 0.15) continue;
          const [name, scale] = pick(plants, s.r(40 + j * 5 + i));
          const [x, y, z] = [m - wide / 2 + (wide * (i + 0.5)) / n, 0.245 + j * 0.24, s.z + 0.11 + (steps - 1 - j) * 0.17];
          const low = name !== 'potted_plant_small' && name !== 'potted_plant_broad' && name !== 'pachira_small';
          if (low) w.surface(Mat.concrete, pick([0xa8603c, 0x8a4a34, 0x5f7a86, 0xb8b2a0], v), { wear: 0.6 }).cylinder(x, y, z, y + 0.11, 0.055, 0.075, 9, 'none');
          w.prop(name, x, y + (low ? 0.08 : 0), z, { yaw: v * 20, scale: scale * (0.85 + 0.3 * v), seed: v });
        }
    },
  },
  /** Reed blind leaning on the wall against the afternoon sun. */
  reeds: {
    wide: 0.6,
    stands: true,
    draw(w, s) {
      const wide = Math.min(1.5, s.b - s.a);
      const [m, high, foot] = [along(s, wide), 1.7 + 0.4 * s.r(1), 0.3 + 0.15 * s.r(2)];
      const [x0, x1] = [m - wide / 2, m + wide / 2];
      const n = Math.round(wide / 0.045);
      w.stream('detail').surface(Mat.timber, mixColor(0xb79a60, 0x8c8468, s.r(3)), { wear: 0.7 });
      for (let i = 0; i < n; i++) {
        const [x, up] = [x0 + (wide * i) / n, high - 0.05 * s.r(20 + (i % 40))];
        w.quad([x, 0.01, s.z + foot], [x + 0.036, 0.01, s.z + foot], [x + 0.036, up, s.z + 0.03], [x, up, s.z + 0.03]);
      }
      w.surface(Mat.fabric, 0x3a342a);
      for (const t of [0.08, 0.36, 0.64, 0.92]) w.quad([x0, high * t, s.z + foot * (1 - t) + 0.035], [x1, high * t, s.z + foot * (1 - t) + 0.035], [x1, high * t + 0.018, s.z + foot * (1 - t) + 0.033], [x0, high * t + 0.018, s.z + foot * (1 - t) + 0.033]);
    },
  },
  /** Tap with its hose, and a pail. */
  tap: {
    wide: 0.5,
    stands: true,
    draw(w, s) {
      const x = along(s, 0.5);
      w.stream('detail').surface(Mat.galvanised, 0xb0ada2, { wear: 0.8 }).tube([[x - 0.16, 0, s.z + 0.04], [x - 0.16, 0.62, s.z + 0.04], [x - 0.16, 0.64, s.z + 0.12], [x - 0.16, 0.6, s.z + 0.15]], 0.014, 6);
      w.surface(Mat.chrome, 0xc8a050, { wear: 0.6 }).box(x - 0.2, 0.68, s.z + 0.08, x - 0.12, 0.69, s.z + 0.1, '');
      w.prop('hose_coil', x + 0.08, 1.05 + 0.2 * s.r(1), s.z, { seed: s.r(2), tint: pick([0xffffff, 0x9ac0d8, 0xd8a890], s.r(3)), wear: 0.7 }).prop('bucket', x - 0.1, 0, s.z + 0.27, { scale: 0.62, seed: s.r(4) });
      w.decal('moss', x - 0.4, 0, x + 0.3, 0.5, s.z, { seed: s.r(5) });
    },
  },
  /** Cloths and aprons of the kitchen, drying. */
  towels: {
    wide: 0.55,
    draw(w, s) {
      const y = 1.72 + 0.15 * s.r(1);
      w.stream('detail').surface(Mat.rubber, 0x8f8b80);
      wire(w, [s.a, y, s.z + 0.12], [s.b, y, s.z + 0.12], 0.02, 0.004);
      for (const x of [s.a, s.b]) w.box(x - 0.012, y - 0.01, s.z, x + 0.012, y + 0.01, s.z + 0.13, 'k');
      for (let i = 0, x = s.a + 0.06; x < s.b - 0.3 && i < 5; i++) {
        const wide = 0.22 + 0.16 * s.r(20 + i);
        if (x + wide > s.b - 0.03) break;
        w.surface(Mat.fabric, pick([0xc9c5b8, 0xb8c0c0, 0x33425a, 0xc9c5b8, 0xa84a3a, 0x7a8a6a], s.r(30 + i)), { wear: 0.5 });
        cloth(w, x, x + wide, y, 0.32 + 0.4 * s.r(40 + i), s.z + 0.12, { folds: 0.8, depth: 0.015, seed: s.r(50 + i) });
        x += wide + 0.03 + 0.08 * s.r(60 + i);
      }
    },
  },
  /** Railing before the wall with a bicycle's lock and a pot still on it. */
  rail: {
    wide: 0.7,
    stands: true,
    draw(w, s) {
      const [x0, x1, z] = [s.a + 0.04, s.b - 0.04, s.z + 0.28];
      w.stream('detail').surface(Mat.wood, pick(WOOD, s.r(1)), { wear: 0.8 });
      for (let i = 0, n = Math.max(2, Math.round((x1 - x0) / 0.5)); i <= n; i++) w.box(x0 + ((x1 - x0) * i) / n - 0.02, 0, z - 0.02, x0 + ((x1 - x0) * i) / n + 0.02, 0.62, z + 0.02, 'b');
      w.box(x0 - 0.05, 0.58, z - 0.025, x1 + 0.05, 0.62, z + 0.025, '');
      barsUp(w, x0, x1, 0.06, 0.58, z, 0.075, 0.014);
      const v = s.r(2);
      w.prop(v < 0.35 ? 'pachira_small' : v < 0.7 ? 'shrub' : 'potted_plant_tall', middle(s), 0, s.z + 0.15, { scale: v < 0.35 ? 1 : v < 0.7 ? 0.55 : 0.75, yaw: v * 30, seed: v });
    },
  },
} as const satisfies Record<string, Item>;
const KINDS = Object.keys(ITEMS) as (keyof typeof ITEMS)[];
const BESIDE: Landmark = { name: 'yokocho beside', kinds: KINDS.length, apart: 40, slots: 2, always: true };

/** Hangs or stands something beside the openings of a house, the `i`th of its wall to have any; tells whether it takes the ground there. */
export function beside(w: MeshWriter, c: WallCtx, { h, i, holes }: { h: Parcel; i: number; holes: readonly Hole[] }, timber: number): boolean {
  const stops = holes.map((o) => [o.x0 - 0.1, o.x1 + 0.1] as const).sort((a, b) => a[0] - b[0]);
  let [a, b, x] = [0, 0, h.x0 + 0.1];
  for (const [from, to] of [...stops, [h.x1 - 0.1, 0] as const]) {
    if (from - x > b - a) [a, b] = [x, from];
    x = Math.max(x, to);
  }
  // The next house has a board, which has a name of its own, or nothing.
  if (i && h.s(400) < 0.5) return false;
  const item: Item = i ? ITEMS.board : ITEMS[KINDS[landmarkAt(c.town.grid, c.cell, BESIDE, c.wall.edge & 1)]!];
  if (b - a < item.wide || (item.stands && c.opposite < 2.5)) return false;
  w.push();
  item.draw(w, { a, b, z: item.stands ? Math.max(0, h.z) : h.z, r: (k) => h.s(400 + k), timber });
  w.pop();
  return item.stands ?? false;
}
