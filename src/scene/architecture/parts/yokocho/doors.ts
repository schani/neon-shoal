import { Mat, type MeshWriter } from '../../../../engine';
import type { WallCtx } from '../../context';
import { barsUp, eyebrow, glazing, type Hole, type Landmark, landmarkAt, mixColor, pick, shade } from '../common';
import { casing, type Parcel } from './house';

/*
 * Doors of the small bars and the windows beside them: each owner went to another joiner.
 */

interface Look {
  /** Plane of the leaf. */
  z: number;
  paint: number;
  timber: number;
  lit: boolean;
  r(k: number): number;
}
type Leaf = (w: MeshWriter, o: Hole, look: Look) => void;

const middle = (o: Hole): number => (o.x0 + o.x1) / 2;
const handle = (w: MeshWriter, x: number, z: number, long = 0.24): void => void w.stream('detail').surface(Mat.steel, 0xd8b070, { wear: 0.6 }).box(x - 0.015, 0.92, z, x + 0.015, 0.92 + long, z + 0.05, 'k');
const flat = (w: MeshWriter, o: Hole, { z, paint, r }: Look): void => void w.stream('core').surface(r(1) < 0.6 ? Mat.paintedWood : Mat.chippedPaint, paint, { wear: 0.6 }).rect(o.x0, 0, o.x1, o.y1, z);
/** Frosted glass in its beads. */
const light = (w: MeshWriter, h: Hole, { z, paint, lit, r }: Look): void => {
  casing(w, h, z, shade(paint, -0.2), 0.03, 0.015);
  glazing(w, h, z + 0.006, { frame: paint, seed: r(2), glow: lit ? 0.13 : 0, mat: Mat.glassFrosted });
};

const LEAVES = {
  /** A pane the size of a hand mirror. */
  pane(w, o, k) {
    flat(w, o, k);
    const [m, half, y] = [middle(o), 0.11 + 0.08 * k.r(3), 1.2 + 0.2 * k.r(4)];
    light(w, { x0: m - half, x1: m + half, y0: y, y1: Math.min(o.y1 - 0.15, y + 0.3 + 0.25 * k.r(5)) }, k);
    handle(w, o.x1 - 0.1, k.z);
  },
  /** Boards on ledges, a slot to see who knocks. */
  boards(w, o, k) {
    const { z, r } = k;
    w.stream('core').surface(Mat.planks, mixColor(k.paint, 0x7a5c40, 0.5), { wear: 0.8 }).rect(o.x0, 0, o.x1, o.y1, z);
    w.stream('detail').surface(Mat.darkMetal, 0x26231f, { wear: 0.9 });
    for (const y of [0.32, 1.72]) w.box(o.x0 + 0.02, y, z, o.x1 - 0.14 - 0.2 * r(3), y + 0.05, z + 0.012, 'k');
    w.tube(Array.from({ length: 9 }, (_, i) => [o.x1 - 0.11 + 0.045 * Math.sin(i * 0.785), 1 + 0.045 * Math.cos(i * 0.785), z + 0.03] as const), 0.007, 4);
    light(w, { x0: middle(o) - 0.13, x1: middle(o) + 0.13, y0: 1.48, y1: 1.55 }, k);
  },
  /** Six panes over a panel. */
  panes(w, o, k) {
    flat(w, o, k);
    const { z } = k;
    const h = { x0: o.x0 + 0.1, x1: o.x1 - 0.1, y0: 0.95, y1: o.y1 - 0.12 };
    light(w, h, k);
    w.stream('detail').surface(Mat.paintedWood, shade(k.paint, -0.2), { wear: 0.7 }).box(middle(o) - 0.012, h.y0, z, middle(o) + 0.012, h.y1, z + 0.022, 'ktb');
    for (const t of [1, 2]) w.box(h.x0, h.y0 + ((h.y1 - h.y0) * t) / 3 - 0.012, z, h.x1, h.y0 + ((h.y1 - h.y0) * t) / 3 + 0.012, z + 0.02, 'klr');
    w.box(h.x0, 0.18, z, h.x1, 0.2, z + 0.015, 'k').box(h.x0, 0.78, z, h.x1, 0.8, z + 0.015, 'k').box(h.x0, 0.2, z, h.x0 + 0.02, 0.78, z + 0.015, 'ktb').box(h.x1 - 0.02, 0.2, z, h.x1, 0.78, z + 0.015, 'ktb');
    handle(w, o.x1 - 0.06, z, 0.14);
  },
  /** Lattice from top to bottom, paper light behind it. */
  lattice(w, o, k) {
    const { z, timber, lit, r } = k;
    glazing(w, o, z - 0.01, { frame: timber, seed: r(2), glow: lit ? 0.12 : 0, mat: Mat.glassFrosted, wear: 0.7 });
    w.stream('core').surface(Mat.wood, shade(timber, 0.1), { wear: 0.75 }).box(o.x0, 0, z, o.x0 + 0.06, o.y1, z + 0.03, 'ktb').box(o.x1 - 0.06, 0, z, o.x1, o.y1, z + 0.03, 'ktb');
    for (const y of [0, 0.62, o.y1 - 0.09]) w.box(o.x0 + 0.06, y, z, o.x1 - 0.06, y + 0.09, z + 0.028, 'klr');
    barsUp(w.stream('detail'), o.x0 + 0.09, o.x1 - 0.09, 0.09, o.y1 - 0.09, z + 0.012, 0.045 + 0.05 * r(3), 0.013);
  },
  /** Steel, with a grille to breathe through. */
  steel(w, o, k) {
    const { z, paint, r } = k;
    w.stream('core').surface(Mat.chippedPaint, mixColor(paint, 0x7f8a86, 0.5), { wear: 0.85 }).rect(o.x0, 0, o.x1, o.y1, z);
    w.stream('detail').surface(Mat.steel, 0xb8b6ae, { wear: 0.8 }).box(o.x0 + 0.03, 0.04, z, o.x1 - 0.03, 0.3, z + 0.004, 'k').box(o.x1 - 0.2, 1.02, z + 0.03, o.x1 - 0.07, 1.045, z + 0.05, '').box(o.x1 - 0.1, 0.94, z, o.x1 - 0.06, 1.12, z + 0.012, 'k');
    w.surface(Mat.darkMetal, 0x1f2122);
    for (let i = 0, y = r(3) < 0.5 ? 0.4 : 1.5; i < 6; i++, y += 0.045) w.quad([o.x0 + 0.17, y, z + 0.016], [o.x1 - 0.17, y, z + 0.016], [o.x1 - 0.17, y + 0.034, z + 0.002], [o.x0 + 0.17, y + 0.034, z + 0.002]);
    if (r(4) < 0.6) w.decal('stickers', middle(o) - 0.2, 1.2, middle(o) + 0.12, 1.48, z, { seed: r(5) });
  },
  /** A ship's window in a varnished leaf. */
  porthole(w, o, k) {
    const { z, r, lit } = k;
    w.stream('core').surface(Mat.wood, pick([0x7a4a2c, 0x4a2c22, 0x8a6a48], r(3)), { wear: 0.35 }).rect(o.x0, 0, o.x1, o.y1, z);
    const [m, y, size] = [middle(o), 1.42 + 0.1 * r(4), 0.13 + 0.05 * r(5)];
    w.push().translate(m, y, z).rotate('x', Math.PI / 2);
    w.surface(Mat.glassBlock, 0xffc890, { seed: r(2), glow: lit ? 0.16 : 0 }).cylinder(0, 0, 0, 0.008, size, size, 18, 'top');
    w.stream('detail').surface(Mat.chrome, 0xc8a050, { wear: 0.5 }).tube(Array.from({ length: 19 }, (_, i) => [Math.cos((i / 18) * 6.2832) * size, 0.01, Math.sin((i / 18) * 6.2832) * size] as const), 0.016, 5);
    w.pop();
    handle(w, o.x1 - 0.09, z, 0.4);
  },
  /** Buttoned leather, so that nobody hears the singing. */
  padded(w, o, k) {
    const { z, r } = k;
    const [n, rows] = [3, 7];
    const [a, s, t] = [o.x0 + 0.03, (o.x1 - o.x0 - 0.06) / n, (o.y1 - 0.06) / rows];
    w.stream('core').surface(Mat.leather, pick([0x6a1f1c, 0x2f3a2c, 0x5a3a24, 0x26262c, 0x7a5a2c], r(3)), { wear: 0.45 }).rect(o.x0, 0, o.x1, o.y1, z);
    for (let i = 0; i < n * rows; i++) {
      const [x, y] = [a + (i % n) * s, 0.03 + Math.floor(i / n) * t];
      const top = [x + s / 2, y + t / 2, z + 0.03] as const;
      const rim = [[x, y, z], [x + s, y, z], [x + s, y + t, z], [x, y + t, z]] as const;
      for (let e = 0; e < 4; e++) {
        const [p, q] = [rim[e]!, rim[(e + 1) & 3]!];
        const out = [[0, -1], [1, 0], [0, 1], [-1, 0]][e]!;
        const ids = [p, q, top].map(([vx, vy, vz], j) => w.vertex(vx, vy, vz, out[0]! * (j < 2 ? 0.35 : 0), out[1]! * (j < 2 ? 0.35 : 0), j < 2 ? 0.94 : 1, vx, vy));
        w.tri(ids[0]!, ids[1]!, ids[2]!);
      }
    }
    handle(w, o.x1 - 0.1, z + 0.02, 0.3);
  },
  /** Two narrow leaves of louvres. */
  louvres(w, o, k) {
    const { z, paint } = k;
    w.stream('core').surface(Mat.wood, 0x14110f).rect(o.x0, 0, o.x1, o.y1, z - 0.02);
    const half = (o.x1 - o.x0) / 2;
    for (const x of [o.x0, o.x0 + half]) {
      w.stream('core').surface(Mat.paintedWood, paint, { wear: 0.75 }).box(x + 0.004, 0.01, z - 0.01, x + 0.055, o.y1, z + 0.02, 'ktb').box(x + half - 0.055, 0.01, z - 0.01, x + half - 0.004, o.y1, z + 0.02, 'ktb');
      for (const y of [0.01, 0.9, o.y1 - 0.08]) w.box(x + 0.055, y, z - 0.01, x + half - 0.055, y + 0.08, z + 0.018, 'klr');
      w.stream('detail');
      for (let y = 0.1; y < o.y1 - 0.12; y += 0.062) if (y < 0.85 || y > 0.98) w.quad([x + 0.055, y, z + 0.014], [x + half - 0.055, y, z + 0.014], [x + half - 0.055, y + 0.05, z - 0.012], [x + 0.055, y + 0.05, z - 0.012]);
    }
    handle(w, middle(o) + 0.03, z + 0.01, 0.12);
  },
  /** Out of business: a sheet of plywood, a hasp, whatever people stuck on it. */
  closed(w, o, { z, r }) {
    w.stream('core').surface(Mat.plywood, 0x9a8c74, { wear: 0.9 }).rect(o.x0, 0, o.x1, o.y1, z);
    w.stream('detail').surface(Mat.galvanised, 0xb0aca0, { wear: 0.7 }).box(o.x1 - 0.2, 1.02, z, o.x1 - 0.02, 1.06, z + 0.012, 'k').box(o.x1 - 0.14, 0.94, z + 0.008, o.x1 - 0.08, 1.02, z + 0.034, 'k');
    if (r(3) < 0.5) w.decal('poster', middle(o) - 0.22, 1.15, middle(o) + 0.12, 1.62, z, { seed: r(4) });
    else w.decal('tag', o.x0 + 0.04, 1.1, o.x1 - 0.06, 1.6, z, { seed: r(4), tint: 0x2a2f38 });
  },
  /** Aluminium and one long pane under a bar's film. */
  shopdoor(w, o, k) {
    const { z, r, lit } = k;
    const film = pick([0xff9a5a, 0xc05a4a, 0x5a8a8a, 0xb88a4a], r(3));
    w.stream('core').surface(Mat.metal, r(4) < 0.5 ? 0x9a9c9a : 0x3a3530, { wear: 0.6 }).rect(o.x0, 0, o.x1, o.y1, z);
    w.surface(Mat.glassDyed, film, { seed: r(2), glow: lit ? 0.14 : 0, wear: 0.5 }).rect(o.x0 + 0.08, 0.3, o.x1 - 0.08, o.y1 - 0.1, z + 0.004, [0, 0, 1, 1]);
    w.stream('detail').surface(Mat.steel, 0xc0beb8, { wear: 0.6 }).box(o.x0 + 0.06, 1, z + 0.03, o.x1 - 0.06, 1.03, z + 0.05, '').box(o.x0 + 0.06, 1, z, o.x0 + 0.09, 1.03, z + 0.03, 'k').box(o.x1 - 0.09, 1, z, o.x1 - 0.06, 1.03, z + 0.03, 'k');
    w.decal('stickers', middle(o) - 0.14, 1.35, middle(o) + 0.14, 1.6, z + 0.004, { seed: r(5) });
  },
} as const satisfies Record<string, Leaf>;
const NAMES = Object.keys(LEAVES) as (keyof typeof LEAVES)[];
const DOOR: Landmark = { name: 'yokocho door', kinds: NAMES.length, apart: 40, slots: 2, always: true };

/** Shapes of the window beside the door: width, foot and head; null where there is none. */
const EYES = [
  { what: 'barred', wide: 0.44, y0: 1.3, y1: 1.86 },
  { what: 'slit', wide: 0.8, y0: 1.66, y1: 1.88 },
  { what: 'tall', wide: 0.24, y0: 0.72, y1: 1.9 },
  { what: 'hatch', wide: 0.6, y0: 1.08, y1: 1.62 },
  { what: 'blocks', wide: 0.42, y0: 0.9, y1: 1.88 },
  { what: 'grid', wide: 0.72, y0: 0.98, y1: 1.72 },
  { what: 'twins', wide: 0.7, y0: 1.24, y1: 1.7 },
  { what: 'hooded', wide: 0.56, y0: 1.36, y1: 1.92 },
  { what: 'blank', wide: 0, y0: 0, y1: 0 },
] as const;
type Eye = (typeof EYES)[number]['what'];
const EYE: Landmark = { name: 'yokocho eye', kinds: EYES.length, apart: 40, slots: 2, always: true };
/** Houses of one wall are a few kinds apart. */
const kindAt = (c: WallCtx, part: Landmark, i: number): number => (landmarkAt(c.town.grid, c.cell, part, c.wall.edge & 1) + i * 4) % part.kinds;

export const leafAt = (c: WallCtx, i: number): keyof typeof LEAVES => NAMES[kindAt(c, DOOR, i)]!;
/** Window of the `i`th house of a wall within a..b, and the holes it needs. */
export function eyeAt(c: WallCtx, i: number, h: Parcel, a: number, b: number): { eye: Eye; holes: Hole[] } {
  const e = EYES[kindAt(c, EYE, i)]!;
  const wide = Math.min(b - a, e.wide * (0.85 + 0.3 * h.r(26)));
  if (!e.wide || wide < Math.min(0.24, e.wide * 0.85)) return { eye: 'blank', holes: [] };
  const [x, dy] = [a + (b - a - wide) * h.r(27), 0.12 * (h.r(28) - 0.5)];
  const whole = { x0: x, x1: x + wide, y0: e.y0 + dy, y1: e.y1 + Math.max(0, dy) * 0.5 };
  if (e.what !== 'twins' || wide < 0.5) return { eye: e.what, holes: [whole] };
  return { eye: e.what, holes: [{ ...whole, x1: x + wide * 0.4 }, { ...whole, x0: x + wide * 0.6 }] };
}

export const leaf = (w: MeshWriter, kind: keyof typeof LEAVES, o: Hole, look: Look): void => (LEAVES[kind] as Leaf)(w, o, look);

/** What fills the window beside a bar's door; `z` is the wall, `back` the glass. */
export function eyeGlass(w: MeshWriter, eye: Eye, o: Hole, z: number, back: number, { timber, lit, r }: Pick<Look, 'timber' | 'lit' | 'r'>): void {
  const m = middle(o);
  if (eye === 'blocks') {
    w.stream('core').surface(Mat.glassBlock, pick([0xffd8a0, 0xa8d8d0, 0xe8a0a0], r(1)), { seed: r(2), glow: lit ? 0.14 : 0 }).rect(o.x0, o.y0, o.x1, o.y1, back + 0.05);
    return;
  }
  casing(w, o, z, timber, eye === 'slit' ? 0.035 : 0.045);
  if (eye === 'hatch') {
    // Its flap propped open over a sill with the bottles of the house.
    w.surface(Mat.wood, 0x17120e).rect(o.x0, o.y0, o.x1, o.y1, back);
    w.surface(Mat.glassFrosted, timber, { seed: r(2), glow: lit ? 0.14 : 0 }).rect(o.x0, o.y0 + 0.02, o.x1, o.y1, back + 0.004, [0, 0, 1, 1]);
    w.surface(Mat.planks, shade(timber, 0.15), { wear: 0.8 }).box(o.x0 - 0.05, o.y0 - 0.03, back, o.x1 + 0.05, o.y0, z + 0.17, 'k');
    w.quad([o.x0 - 0.03, o.y1 - 0.05, z + 0.4], [o.x1 + 0.03, o.y1 - 0.05, z + 0.4], [o.x1 + 0.03, o.y1 + 0.05, z + 0.02], [o.x0 - 0.03, o.y1 + 0.05, z + 0.02]);
    w.quad([o.x1 + 0.03, o.y1 - 0.07, z + 0.4], [o.x0 - 0.03, o.y1 - 0.07, z + 0.4], [o.x0 - 0.03, o.y1 + 0.03, z + 0.02], [o.x1 + 0.03, o.y1 + 0.03, z + 0.02]);
    w.stream('detail').tube([[o.x0 + 0.03, o.y0, z + 0.12], [o.x0 + 0.03, o.y1 - 0.05, z + 0.34]], 0.009, 4);
    for (let i = 0, x = o.x0 + 0.1; x < o.x1 - 0.06; i++, x += 0.09 + 0.12 * r(20 + i)) w.prop(r(30 + i) < 0.5 ? 'bottle_dark' : r(30 + i) < 0.8 ? 'bottle_green' : 'teacup', x, o.y0, z + 0.08, { yaw: i, scale: 0.9 });
    return;
  }
  glazing(w, o, back, { frame: timber, seed: r(2), glow: lit ? 0.1 + 0.04 * r(3) : 0, mat: Mat.glassFrosted });
  w.stream('detail').surface(Mat.wood, shade(timber, 0.1), { wear: 0.8 });
  if (eye === 'grid') {
    for (let i = 1, n = Math.round((o.x1 - o.x0) / 0.13); i < n; i++) w.box(o.x0 + ((o.x1 - o.x0) * i) / n - 0.008, o.y0, back, o.x0 + ((o.x1 - o.x0) * i) / n + 0.008, o.y1, back + 0.025, 'ktb');
    for (let i = 1, n = Math.round((o.y1 - o.y0) / 0.17); i < n; i++) w.box(o.x0, o.y0 + ((o.y1 - o.y0) * i) / n - 0.008, back, o.x1, o.y0 + ((o.y1 - o.y0) * i) / n + 0.008, back + 0.022, 'klr');
  } else if (eye === 'barred') barsUp(w.surface(Mat.darkMetal, 0x2a2826), o.x0, o.x1, o.y0, o.y1, z - 0.02, 0.1, 0.012);
  else if (eye === 'slit') w.box(m - 0.01, o.y0, back, m + 0.01, o.y1, back + 0.03, 'ktb');
  else if (eye === 'tall') for (const t of [0.33, 0.67]) w.box(o.x0, o.y0 + (o.y1 - o.y0) * t - 0.01, back, o.x1, o.y0 + (o.y1 - o.y0) * t + 0.01, back + 0.03, 'klr');
  else if (eye === 'hooded') eyebrow(w, o.x0 - 0.12, o.x1 + 0.12, o.y1 + 0.08, 0.22, shade(timber, 0.05), z);
}
