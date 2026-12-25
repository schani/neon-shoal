import { filmAt, Mat, type MeshWriter, screenLight, screenSeed } from '../../../../engine';
import { hash } from '../../../../model';
import { face, glassTube, shade, swanNeck } from '../common';
import { letterEdges, letterFace, letterRim, lineWidth, setLine } from '../common/letters';
import { COOL, dark, lit, metal } from './look';
import { nameOf } from './mark';
import type { Front } from './shaft';
import { washed } from './solids';

type P2 = readonly [x: number, y: number];
/** Part of a sign, counter-clockwise, in a square from −1 to 1. */
type Plate = readonly P2[];

/** Room for a sign before a wall at depth z: its middle, foot and head, and how wide it may be. `top` is the edge of the roof. */
export interface Place {
  x: number;
  y0: number;
  y1: number;
  wide: number;
  z: number;
  top: number;
  on: boolean;
}
type Draw = (w: MeshWriter, f: Front, at: Place, r: (salt: number) => number) => void;

const COLORS = [COOL, 0xffffff, 0xffd9a0, 0xff5038, 0x8fc4ff, 0x9fe8c8] as const;
const PAINTS = [0x8a3a2c, 0x2f4c60, 0xa88a48, 0x46584a, 0x5a3f58] as const;
const colorOf = (r: (salt: number) => number): number => COLORS[Math.floor(r(30) * COLORS.length)]!;
const sizeOf = ({ y0, y1, wide }: Place): number => Math.min(y1 - y0, wide);

const slab = (x0: number, y0: number, x1: number, y1: number, lean = 0): Plate => [[x0 + y0 * lean, y0], [x1 + y0 * lean, y0], [x1 + y1 * lean, y1], [x0 + y1 * lean, y1]];

/** Boxes of acrylic with sheet metal sides, on two rails. `glow(i)` lights plate i; bare steel where it is off. */
function boxes(w: MeshWriter, { k }: Front, at: Place, plates: readonly Plate[], color: (i: number) => number, glow: (i: number) => number): void {
  const s = sizeOf(at) / 2;
  const [m, z0, z1] = [(at.y0 + at.y1) / 2, at.z + 0.08, at.z + 0.24];
  const point = ([u, v]: P2, z: number) => [at.x + u * s, m + v * s, z] as const;
  dark(w);
  for (const e of [-0.45, 0.45]) w.box(at.x - s, m + e * s - 0.04, at.z, at.x + s, m + e * s + 0.04, z0, 'k');
  for (const p of plates) p.forEach((a, i) => { const b = p[(i + 1) % p.length]!; w.quad(point(a, z0), point(b, z0), point(b, z1), point(a, z1)); });
  plates.forEach((p, i) => {
    if (at.on) lit(w, color(i), glow(i));
    else metal(w, k);
    for (let j = 1; j + 1 < p.length; j += 2) w.quad(point(p[0]!, z1), point(p[j]!, z1), point(p[j + 1]!, z1), point(p[(j + 2) % p.length]!, z1));
  });
}

/** Sheet metal in an angle frame, for whatever is mounted on it. */
function board(w: MeshWriter, { k }: Front, x0: number, y0: number, x1: number, y1: number, z: number, color: number): void {
  w.surface(Mat.chippedPaint, color, { wear: 0.75 }).box(x0, y0, z, x1, y1, z + 0.1, 'k');
  metal(w, k).box(x0 - 0.05, y0 - 0.05, z, x1 + 0.05, y0, z + 0.14, 'k').box(x0 - 0.05, y1, z, x1 + 0.05, y1 + 0.05, z + 0.14, 'k').box(x0 - 0.05, y0, z, x0, y1, z + 0.14, 'ktb').box(x1, y0, z, x1 + 0.05, y1, z + 0.14, 'ktb');
}

/** The firm's name as open boxes, `tall` metres high, their feet at y: lit faces, dark rims. */
function name(w: MeshWriter, f: Front, at: Place, y: number, tall: number, z: number, color: number, inner: boolean): void {
  const text = nameOf(f.d.b);
  const size = Math.min(tall, (tall * at.wide) / lineWidth(text, tall, 'plain', 0.12));
  setLine(text, at.x, size, 'plain', 0.12, (ch, left) => {
    if (at.on) lit(w, color, 0.46);
    else metal(w, f.k);
    letterFace(w, 'plain', ch, left, y, size, z + 0.16);
    letterRim(dark(w), 'plain', ch, left, y, size, z, z + 0.16, inner);
  });
}

const HALF = Math.cos(Math.PI / 6);
const shrink = (p: Plate, by: number): Plate => {
  const [x, y] = [0, 1].map((i) => p.reduce((sum, q) => sum + q[i]!, 0) / p.length) as [number, number];
  return p.map(([u, v]) => [x + (u - x) * by, y + (v - y) * by]);
};

/** No two are built alike or drawn alike. */
const LOGOS: readonly Draw[] = [
  /** Lit columns that rise. */
  (w, f, at, r) => {
    const n = 3 + Math.floor(3 * r(2));
    const lean = 0.35 * (r(3) - 0.5);
    const plates = Array.from({ length: n }, (_, i) => slab(-0.9 + (1.8 * i) / n, -1, -0.9 + (1.8 * (i + 1)) / n - 0.13, -0.5 + (1.5 * (i + 1)) / n, lean));
    boxes(w, f, at, plates, (i) => (i === n - 1 ? 0xff5038 : COOL), () => 0.5);
  },
  /** Name in channel letters on the wall. */
  (w, f, at, r) => {
    const m = (at.y0 + at.y1) / 2;
    dark(w);
    for (const e of [-0.35, 0.35]) w.box(at.x - at.wide / 2, m + e - 0.03, at.z, at.x + at.wide / 2, m + e + 0.03, at.z + 0.08, 'k');
    name(w, f, at, m - 0.65, 1.3, at.z + 0.08, colorOf(r), false);
  },
  /** Chevrons drawn in tubes on a dark sheet. */
  (w, f, at, r) => {
    const s = sizeOf(at) / 2;
    const m = (at.y0 + at.y1) / 2;
    board(w, f, at.x - s, m - s, at.x + s, m + s, at.z, 0x1c2126);
    const gas = at.on ? { color: [0xff4a3c, 0x58c8ff, 0xffb050][Math.floor(r(31) * 3)]!, glow: 0.62, seed: 0.5 } : null;
    const [n, up] = [2 + Math.floor(2 * r(2)), r(3) < 0.5 ? 1 : -1];
    for (let i = 0; i < n; i++) {
      const y = (-0.6 + (1.2 * i) / n) * up;
      const line: Plate = [[-0.78, y], [0, y + 0.42 * up], [0.78, y], [0.78, y + 0.24 * up], [0, y + 0.66 * up], [-0.78, y + 0.24 * up]];
      line.forEach(([u, v], j) => {
        const [p, q] = line[(j + 1) % 6]!;
        glassTube(w, [[u, v], [p, q]].map(([a, b]) => ({ foot: [at.x + a! * s * 0.95, m + b! * s * 0.95, at.z + 0.1], out: [0, 0, 1] })), 0.09, gas);
      });
    }
    w.stream('core');
  },
  /** Square of LED cabinets that shows a film about the firm. */
  (w, f, at, r) => {
    const s = sizeOf(at) / 2;
    const m = (at.y0 + at.y1) / 2;
    const film = filmAt(f.c.cx + 2, f.c.cz + 2);
    metal(w, f.k).box(at.x - s, m - s, at.z, at.x + s, m + s, at.z + 0.2, 'k');
    w.surface(Mat.screen, at.on ? 0xffffff : 0x202224, { glow: at.on ? 0.4 : 0, seed: screenSeed(film, r(4)) }).rect(at.x - s + 0.06, m - s + 0.06, at.x + s - 0.06, m + s - 0.06, at.z + 0.204, [0, 0, 1, 1]);
    if (at.on) face(w, at.x - s, m - s, at.x + s, m + s, at.z + 0.24, screenLight(film), 0.4, 0.25, { shadow: 0.5 });
  },
  /** Enamel board with an initial between two bands, under swan-neck lamps. */
  (w, f, at, r) => {
    const high = at.y1 - at.y0 - 0.5;
    const half = Math.min(at.wide / 2, high * 0.8);
    const paint = PAINTS[Math.floor(r(32) * PAINTS.length)]!;
    const z = at.z + 0.102;
    board(w, f, at.x - half, at.y0, at.x + half, at.y0 + high, at.z, paint);
    w.surface(Mat.chippedPaint, 0xc8bfa8, { wear: 0.8 });
    for (const v of [0.08, 0.86]) w.rect(at.x - half, at.y0 + high * v, at.x + half, at.y0 + high * (v + 0.06), z);
    const ch = nameOf(f.d.b)[0]!;
    letterFace(w, 'poster', ch, at.x - lineWidth(ch, high * 0.58, 'poster') / 2, at.y0 + high * 0.21, high * 0.58, z);
    w.decal('rust', at.x - half, at.y0, at.x - half + 0.8, at.y0 + high, z + 0.004, { seed: r(5) }).decal('leak', at.x, at.y0, at.x + half, at.y0 + high, z + 0.004, { seed: r(6), opacity: 0.7 });
    if (!at.on) return;
    for (const e of [-0.55, 0.55]) {
      swanNeck(w, at.x + e * half, at.y0 + high + 0.08, at.z, 0.7);
      w.stream('core').light('spot', at.x + e * half, at.y0 + high + 0.02, at.z + 0.7, { color: 0xffd8a8, power: 420, angle: 1.05, w: 0.12, shadow: 0.5, range: 9, dir: [0, -1, -0.45] });
    }
  },
  /** Half a sun over its reflection, cut from steel, with light behind it. */
  (w, f, at, r) => {
    const s = sizeOf(at) / 2;
    const m = (at.y0 + at.y1) / 2;
    const reach = Math.min(at.wide / 2, s * 1.45);
    const color = r(7) < 0.5 ? 0xffb060 : COOL;
    washed(w, Mat.plaster, shade(color, -0.3), 14, 10, (u, v) => [at.x + (u * 2 - 1) * reach, m + (v * 2 - 1) * s * 1.05, at.z + 0.02], [0, 0, 1], (u, v) => {
      const d = Math.hypot((u * 2 - 1) * reach, (v * 2 - 1) * s * 1.05) / s;
      return at.on ? 0.44 * Math.exp(-Math.max(0, d - 0.75) * 3.2) * Math.max(0, 1 - Math.max(0, d - 0.9) / 0.6) : 0;
    }, [reach * 2, s * 2.1]);
    const n = 3 + Math.floor(2 * r(2));
    const sun: P2[] = Array.from({ length: 13 }, (_, i) => [Math.cos((i / 12) * Math.PI) * 0.8, 0.04 + Math.sin((i / 12) * Math.PI) * 0.8]);
    dark(w);
    const point = ([u, v]: P2, d: number) => [at.x + u * s, m + v * s, at.z + d] as const;
    for (let i = 1; i < 12; i += 2) w.quad(point(sun[0]!, 0.3), point(sun[i]!, 0.3), point(sun[i + 1]!, 0.3), point(sun[Math.min(12, i + 2)]!, 0.3));
    for (let i = 0; i < n; i++) {
      const [y, half] = [-0.12 - (0.75 * i) / n, 0.8 - (0.55 * i) / n];
      w.box(at.x - half * s, m + (y - 0.42 / n) * s, at.z + 0.26, at.x + half * s, m + y * s, at.z + 0.3, 'k');
    }
  },
  /** Initial in light bulbs, some of them gone. */
  (w, f, at, r) => {
    const tall = Math.min(at.y1 - at.y0, 3.2);
    const ch = nameOf(f.d.b)[0]!;
    const left = at.x - lineWidth(ch, tall, 'poster') / 2;
    w.surface(Mat.chippedPaint, PAINTS[Math.floor(r(32) * PAINTS.length)]!, { wear: 0.6 });
    letterFace(w, 'poster', ch, left, at.y0, tall, at.z + 0.2);
    letterRim(dark(w), 'poster', ch, left, at.y0, tall, at.z, at.z + 0.27, true);
    let along = 0;
    let count = 0;
    for (const line of letterEdges('poster', ch, left, at.y0, tall, 0.12))
      line.forEach(([ax, ay], i) => {
        const [bx, by] = line[(i + 1) % line.length]!;
        const l = Math.hypot(bx - ax, by - ay);
        for (; along < l; along += 0.24) {
          const [x, y, z] = [ax + ((bx - ax) * along) / l, ay + ((by - ay) * along) / l, at.z + 0.24];
          if (at.on && hash(f.d.b.id, count++, 722) > 0.09) lit(w, 0xffd59a, 0.75);
          else w.surface(Mat.plastic, 0x8a867c, { wear: 0.5 });
          w.quad([x - 0.05, y, z], [x, y - 0.05, z], [x + 0.05, y, z], [x, y + 0.05, z]);
        }
        along -= l;
      });
  },
  /** Name that stands on the edge of the roof, propped from behind. */
  (w, f, at, r) => {
    const [y, tall, z] = [at.top + 0.3, 1.5, -0.12];
    name(w, f, at, y, tall, z, r(8) < 0.5 ? 0xff5038 : 0xfff0da, true);
    metal(w, f.k);
    const half = at.wide / 2;
    for (const e of [0.12, 0.8]) w.box(at.x - half, y + tall * e, z - 0.08, at.x + half, y + tall * e + 0.07, z - 0.01, '');
    const n = Math.max(2, Math.round(at.wide / 1.3));
    for (let i = 0; i <= n; i++) {
      const x = at.x - half + (at.wide * i) / n;
      w.box(x - 0.035, at.top - 0.05, z - 0.14, x + 0.035, y + tall * 0.85, z - 0.08, 'b');
      if (i % 2 === 0) w.tube([[x, y + tall * 0.8, z - 0.12], [x, at.top - 0.9, z - 1.1]], 0.03, 4);
    }
  },
  /** Two angles that hold each other. */
  (w, f, at, r) => {
    const [t, g] = [0.26 + 0.2 * r(1), 0.1 + 0.25 * r(2)];
    const plates = [slab(-1, -1, -1 + t, 1), slab(-1 + t, -1, g, -1 + t), slab(1 - t, -1, 1, 1), slab(-g, 1 - t, 1 - t, 1)];
    boxes(w, f, at, plates, (i) => (i < 2 ? 0x6fb4ff : 0xffffff), () => 0.48);
  },
  /** Cube of three tones. */
  (w, f, at, r) => {
    const cube: Plate[] = [[[0, 0], [HALF, 0.5], [0, 1], [-HALF, 0.5]], [[0, 0], [-HALF, 0.5], [-HALF, -0.5], [0, -1]], [[0, 0], [0, -1], [HALF, -0.5], [HALF, 0.5]]];
    const color = [0xffb050, 0x7fe0c0, 0xff7a5a][Math.floor(r(33) * 3)]!;
    boxes(w, f, at, cube.map((p) => shrink(p, 0.93)), () => color, (i) => [0.52, 0.36, 0.2][i]!);
  },
  /** Field of squares with some left out. */
  (w, f, at, r) => {
    const plates = Array.from({ length: 16 }, (_, i): Plate => slab(-1 + (i % 4) * 0.5 + 0.04, -1 + Math.floor(i / 4) * 0.5 + 0.04, -0.54 + (i % 4) * 0.5, -0.54 + Math.floor(i / 4) * 0.5)).filter((_, i) => (i % 4) + Math.floor(i / 4) > 2 !== r(10 + i) < 0.2);
    boxes(w, f, at, plates, () => colorOf(r), (i) => 0.3 + 0.2 * r(40 + i));
  },
];
export const LOGO_KINDS = LOGOS.length;

/** The owner's sign number `kind`, below `LOGO_KINDS`. */
export const logo = (w: MeshWriter, f: Front, kind: number, at: Place): void => LOGOS[kind]!(w, f, at, (salt) => hash(f.d.b.id, salt, 720));
