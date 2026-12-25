import { Mat, type MeshWriter, signSlot } from '../../../../engine';
import { newSign, signFace, tubeLight } from '../common';
import { COOL, dark, lit, metal } from './look';
import { letters } from './mark';
import { type Pt, rail } from './outline';
import type { Front } from './shaft';
import { boss, shelf } from './solids';

/** Colour of the light lines a building was fitted with. */
export const lineColor = (f: Front): number => (f.d.b.rnd(149) < 0.7 ? COOL : 0xffdcae);

/** Upright line of light let into a wall at x. */
export function seam(w: MeshWriter, f: Front, x: number, y0: number, y1: number, z: number): void {
  dark(w).rect(x - 0.05, y0, x + 0.05, y1, z + 0.012);
  lit(w, lineColor(f), 0.6).rect(x - 0.016, y0 + 0.04, x + 0.016, y1 - 0.04, z + 0.014);
  tubeLight(w, [x, y0 + 0.1, z + 0.09], [x, y1 - 0.1, z + 0.09], lineColor(f), 0.3, 0.05, { range: 7 });
}

/** Two cones, up and down the wall, from a fitting whose foot is at y. */
export function cones(w: MeshWriter, f: Front, x: number, y: number, z: number): void {
  const color = lineColor(f);
  metal(w, f.k).box(x - 0.055, y, z, x + 0.055, y + 0.3, z + 0.13, 'k');
  lit(w, color, 0.7);
  shelf(w, x - 0.035, x + 0.035, y - 0.004, z + 0.03, z + 0.1, false);
  shelf(w, x - 0.035, x + 0.035, y + 0.304, z + 0.03, z + 0.1, true);
  w.light('spot', x, y - 0.03, z + 0.12, { color, power: 170, angle: 0.7, core: 0.7, w: 0.08, shadow: 0.5 });
  w.light('spot', x, y + 0.34, z + 0.12, { color, power: 170, angle: 0.7, core: 0.7, w: 0.08, dir: [0, 1, 0] });
}

/** Draws at (x, z) on a wall `y1` metres high. Seeds run from 0 to 1. */
type Item = (w: MeshWriter, f: Front, x: number, y1: number, z: number, seed: number) => void;

const GEAR = {
  /** Where the fire brigade feeds the risers. */
  inlet(w, _, x, _y1, z, seed) {
    w.stream('detail').surface(Mat.steel, 0x8a8f92, { wear: 0.6 }).box(x - 0.34, 0.5, z, x + 0.34, 1.02, z + 0.05, 'k');
    w.surface(Mat.chippedPaint, 0x8c2a20, { wear: 0.7, seed }).rect(x - 0.3, 0.54, x + 0.3, 0.98, z + 0.052);
    w.surface(Mat.metal, 0x9a7a3c, { wear: 0.5 });
    for (const s of [-0.14, 0.14]) w.push().translate(x + s, 0.72, z + 0.05).rotate('x', Math.PI / 2 - 0.3).cylinder(0, 0, 0, 0.13, 0.055, 0.055, 10, 'none').cylinder(0, 0.13, 0, 0.17, 0.075, 0.075, 10, 'both').pop();
  },
  conduits(w, _, x, y1, z, seed) {
    w.stream('detail').surface(Mat.galvanised, 0x8f9496, { wear: 0.7 }).box(x - 0.2, 1.05, z, x + 0.2, 1.6, z + 0.14, 'k');
    const count = 2 + Math.floor(2 * seed);
    for (let j = 0; j < count; j++) {
      const at = x - 0.14 + (0.28 * j) / Math.max(1, count - 1);
      w.cylinder(at, 1.6, z + 0.05, y1, 0.02, 0.02, 5, 'none');
    }
    for (let y = 2; y < y1; y += 0.9) w.box(x - 0.19, y, z, x + 0.19, y + 0.03, z + 0.075, 'k');
  },
  hatch(w, _, x, _y1, z, seed) {
    w.stream('detail');
    boss(w.surface(Mat.metal, 0x5c6062, { wear: 0.8, seed }), x - 0.38, 0.3, x + 0.38, 1.25, z - 0.02, z + 0.045, 0.012);
    w.surface(Mat.steel, 0x9aa0a4, { wear: 0.5 }).box(x + 0.24, 0.72, z + 0.045, x + 0.28, 0.9, z + 0.08, 'k');
    for (const y of [0.42, 1.08]) w.box(x - 0.41, y, z, x - 0.36, y + 0.1, z + 0.065, 'k');
  },
  meter(w, _, x, _y1, z, seed) {
    w.prop(seed < 0.5 ? 'electric_cabinet' : 'electric_cabinet_wide', x, 0.02, z + 0.24, { wear: 0.6, seed });
  },
  notice(w, { k }, x, _y1, z, seed) {
    const board = signSlot('label', seed, { tags: ['notice'] });
    const wide = Math.min(0.62, 0.42 * board.aspect);
    const high = wide / board.aspect;
    metal(w.stream('detail'), k).box(x - wide / 2 - 0.02, 1.7 - high / 2 - 0.02, z, x + wide / 2 + 0.02, 1.7 + high / 2 + 0.02, z + 0.02, 'k');
    w.surface(Mat.sign, 0xffffff, { wear: 0.4 }).rect(x - wide / 2, 1.7 - high / 2, x + wide / 2, 1.7 + high / 2, z + 0.022, board.uv);
    w.stream('core').prop('cctv_small', x, 2.7, z);
  },
  /** Number of the house, under a lamp of its own: large digits stand off the wall, small ones are screwed flat to it. */
  number(w, f, x, _y1, z) {
    const color = lineColor(f);
    const tall = 0.34 + 0.3 * f.d.b.rnd(161);
    letters(w, f, String(2 + Math.floor(f.d.b.rnd(162) * 480)), x, 1.72, tall, 0.8, tall > 0.5 ? z + 0.05 : z + 0.01, tall > 0.5 ? 0.035 : 0);
    metal(w, f.k).box(x - 0.24, 2.6, z, x + 0.24, 2.65, z + 0.2, 'k');
    shelf(lit(w, color, 0.62), x - 0.2, x + 0.2, 2.596, z + 0.12, z + 0.17, false);
    w.light('spot', x, 2.56, z + 0.17, { color, power: 150, angle: 0.95, w: 0.3, shadow: 0.5, dir: [0, -1, -0.12] });
  },
  /** Plates of those who have offices upstairs. */
  tenants(w, f, x, _y1, z) {
    const { b } = f.d;
    const [half, rows] = [0.3 + 0.08 * b.rnd(163), 4 + Math.floor(2 * b.rnd(165))];
    const [y0, y1] = [2.06 - rows * 0.17, 2.18];
    metal(w, f.k).box(x - half, y0, z, x + half, y1, z + 0.06, 'k');
    lit(w, lineColor(f), 0.4).rect(x - half + 0.04, y1 - 0.06, x + half - 0.04, y1 - 0.035, z + 0.062);
    w.stream('detail');
    for (let i = 0; i < rows; i++) {
      // Every sixth floor stands empty.
      if (b.rnd(166 + i) < 0.17) continue;
      const slot = newSign(w, 'wide', { kinds: ['painted', 'lightbox'] });
      const wide = half * 2 - 0.08;
      const high = Math.min(0.15, wide / slot.aspect);
      signFace(w, slot, (s, t) => [x + (s - 0.5) * high * slot.aspect, y1 - 0.25 - i * 0.17 + t * high, z + 0.064], { glow: 0.13, seed: b.rnd(172 + i) });
    }
  },
  /** A bill in a lit case; some cases have nothing but an old one pasted over the glass. */
  poster(w, f, x, _y1, z, seed) {
    metal(w, f.k).box(x - 0.4, 0.92, z, x + 0.4, 2.02, z + 0.09, 'k');
    if (seed < 0.25) {
      w.surface(Mat.plastic, 0x8a8c88, { wear: 0.8 }).rect(x - 0.35, 0.97, x + 0.35, 1.97, z + 0.092);
      w.decal('poster', x - 0.3, 1.03, x + 0.3, 1.88, z + 0.095, { seed: seed * 4 });
      return;
    }
    const bill = signSlot('poster', (seed - 0.25) / 0.75);
    w.surface(Mat.sign, 0xffffff, { wear: 0.3, glow: 0.16 }).rect(x - 0.35, 0.97, x + 0.35, 0.97 + 0.7 / bill.aspect, z + 0.092, bill.uv);
  },
  /** What gets pasted where nobody looks. */
  bills(w, _, x, _y1, z, seed) {
    const s = (i: number) => (seed * (7 + i * 4)) % 1;
    w.decal('patch', x - 0.5, 0.7, x + 0.3, 1.9, z + 0.004, { seed: s(0), opacity: 0.6 });
    w.decal('flyers', x - 0.42 + 0.2 * s(1), 0.85, x + 0.3 + 0.2 * s(1), 1.85, z + 0.007, { seed: s(2) });
    w.decal('stickers', x + 0.1, 1.1 + 0.3 * s(3), x + 0.46, 1.5 + 0.3 * s(3), z + 0.01, { seed: s(4) });
  },
  lamp: (w, f, x, _y1, z) => cones(w, f, x, 2.3, z),
  /** Speaking tube to the porter: a steel plate, its screen on. */
  intercom(w, _, x, _y1, z, seed) {
    w.stream('detail').surface(Mat.steel, 0x969c9f, { wear: 0.4 }).box(x - 0.09, 1.18, z, x + 0.09, 1.58, z + 0.035, 'k');
    dark(w).rect(x - 0.065, 1.4, x + 0.065, 1.54, z + 0.037);
    if (seed < 0.8) lit(w, seed < 0.3 ? 0xffb060 : 0x9fd0ff, 0.3).rect(x - 0.055, 1.41, x + 0.055, 1.53, z + 0.039);
    dark(w);
    for (let i = 0; i < 9; i++) w.rect(x - 0.05 + 0.04 * (i % 3), 1.22 + 0.045 * Math.floor(i / 3), x - 0.03 + 0.04 * (i % 3), 1.245 + 0.045 * Math.floor(i / 3), z + 0.037);
  },
  watch(w, _, x, y1, z, seed) {
    w.prop('cctv_box', x, 2.75, z, { yaw: seed - 0.5 });
    w.stream('detail').surface(Mat.galvanised, 0x8f9496, { wear: 0.7 }).cylinder(x, 2.85, z + 0.02, y1, 0.014, 0.014, 6, 'none');
  },
  stickers(w, _, x, _y1, z, seed) {
    w.decal('stickers', x - 0.16, 1.05 + 0.4 * seed, x + 0.16, 1.4 + 0.4 * seed, z + 0.005, { seed });
  },
} satisfies Record<string, Item>;

const put = (w: MeshWriter, f: Front, what: keyof typeof GEAR, x: number, y1: number, z: number, seed: number): void => {
  const draw: Item = GEAR[what];
  draw(w, f, x, y1, z, seed);
  w.stream('core');
};

/** What serves a building within reach of the street, along a closed bay. */
const KIT = ['inlet', 'conduits', 'hatch', 'meter', 'notice'] as const;

export function kit(w: MeshWriter, f: Front, x0: number, x1: number, y1: number, z: number): void {
  const { c } = f;
  const r = (i: number) => c.frnd(c.wall.edge, 480 + i);
  const n = Math.min(3, Math.floor((x1 - x0) / 1.1));
  for (let i = 0; i < n; i++) put(w, f, KIT[Math.floor(r(9) * 5 + i * 2) % 5]!, x0 + ((x1 - x0) / n) * (i + 0.35 + 0.3 * r(i)), y1, z, r(4 + i));
}

/** On the faces of a pier, by their width: broad ones always carry something, those by the doors say whose house it is. */
const DOORS = ['tenants', 'inlet', 'number', 'lamp'] as const;
const BROAD = ['bills', 'conduits', 'hatch', 'poster', 'tenants', 'inlet', 'lamp'] as const;
const SLIM = ['intercom', 'conduits', 'watch', 'stickers', null, null, 'lamp'] as const;

/** Fits out the stone at both ends of a wall, up to x0 and from x1 on, and the whole of the chamfer at its left. */
export function dress(w: MeshWriter, f: Front, x0: number, x1: number, y1: number, z: number, doors: boolean): void {
  const { p, c } = f;
  const r = (i: number) => c.frnd(c.wall.edge, 530 + i);
  const line = rail(p, z);
  const [tip, first, last] = [line[0]!, line[p.left.cut ? 1 : 0]!, line[line.length - (p.right.cut ? 2 : 1)]!];
  const faces: (readonly [a: Pt, b: Pt])[] = [[first, { x: x0, z }], [{ x: x1, z }, last]];
  if (p.left.cut) faces.push([{ x: tip.x * 2 - first.x, z: tip.z * 2 - first.z }, first]);
  const plated = f.d.b.rnd(164) < 0.4;
  // Walls that meet at a corner carry different things.
  const turn = (i: number) => (Math.floor(c.crnd(530) * 7) + c.wall.edge * 2 + i) % 7;
  faces.forEach(([a, b], i) => {
    const half = Math.hypot(b.x - a.x, b.z - a.z) / 2;
    w.push().translate((a.x + b.x) / 2, 0, (a.z + b.z) / 2).rotate('y', Math.atan2(a.z - b.z, b.x - a.x));
    const what = half < 0.22 ? null : half < 0.47 ? SLIM[turn(i)]! : doors ? DOORS[Math.floor(r(0) * 2) + i]! : BROAD[turn(i)]!;
    const spare = half - 0.45;
    if (what) put(w, f, what, spare > 0.4 ? -half / 2 : Math.max(0, spare) * (r(1 + i) - 0.5), y1, 0.002, r(4 + i));
    if (spare > 0.4) put(w, f, BROAD[turn(i + 3)]!, half / 2, y1, 0.002, r(7 + i));
    if (plated && half < 0.15) w.surface(Mat.steel, 0x7c8184, { wear: 0.7 }).rect(-half, 0.45, half, 1.5, 0.006);
    else if (plated) {
      // Steel on the arrises, against trolleys.
      w.surface(Mat.steel, 0x7c8184, { wear: 0.7 });
      if (i !== 1 && (i === 2 || p.left.kind === 'convex')) w.rect(-half, 0.45, -half + 0.07, 1.5, 0.006);
      if (i !== 0 && (i === 2 || p.right.kind === 'convex')) w.rect(half - 0.07, 0.45, half, 1.5, 0.006);
    }
    w.pop();
  });
}
