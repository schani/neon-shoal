import { Mat, type MatId, type MeshWriter } from '../../../../engine';
import { DECK_Y, FLOOR_H, hash, type StyleId } from '../../../../model';
import type { DeckCtx } from '../../context';
import type { Post } from '../../streetPlan';
import { downlight, FLUORESCENT, HALOGEN, LED, SODIUM, TUNGSTEN } from './lamps';
import type { Paving } from './paving';
import { block } from './shapes';

type V3 = readonly [number, number, number];

/** Draws one lamp in a frame at its foot, x along the kerb and z out over the lane. */
type Lamp = (w: MeshWriter, seed: number) => void;

/** Round mast on a flange with a service door. */
function mast(w: MeshWriter, high: number, r0: number, r1: number, tint: number, mat: MatId = Mat.galvanised): void {
  w.stream('core').surface(mat, tint, { wear: 0.7 });
  w.cylinder(0, 0, 0, 1.15, r0 * 1.5, r0 * 1.45, 10, 'none').cylinder(0, 1.15, 0, 1.24, r0 * 1.45, r0, 10, 'none').cylinder(0, 1.24, 0, high, r0, r1, 8, 'top');
  w.stream('detail').cylinder(0, 0, 0, 0.03, r0 * 2.4, r0 * 2.3, 10, 'top');
  w.surface(mat, tint, { wear: 0.95 }).box(-0.045, 0.45, r0 * 1.4, 0.045, 0.8, r0 * 1.4 + 0.014, 'k');
}

/** Flat lamp head at the end of an arm, `z` its near end. */
function flatHead(w: MeshWriter, y: number, z: number, length: number, color: number, candela: number, tint: number, wide = 0.13): void {
  w.stream('core').surface(Mat.metal, tint, { wear: 0.5 });
  block(w, -wide, y, z, wide, y + 0.075, z + length, 0.02);
  w.surface(Mat.neon, color, { glow: 0.95 }).quad([-wide + 0.03, y - 0.004, z + 0.1], [wide - 0.03, y - 0.004, z + 0.1], [wide - 0.03, y - 0.004, z + length - 0.05], [-wide + 0.03, y - 0.004, z + length - 0.05]);
  downlight(w, 0, y - 0.03, z + length * 0.55, color, candela, 1.12, { w: length * 0.6, shadow: 1, range: 17 });
  w.anchor('lamp', 0, y - 0.03, z + length * 0.55, 1, color);
}

/** Dark tapered column, one straight arm, cold LED. */
const column: Lamp = (w) => {
  mast(w, 7.1, 0.085, 0.055, 0x2a2d30, Mat.metal);
  w.stream('core').surface(Mat.metal, 0x2a2d30, { wear: 0.5 }).box(-0.03, 6.86, 0, 0.03, 6.93, 1.1, '');
  flatHead(w, 6.84, 1.0, 0.72, LED, 2100, 0x2a2d30);
};

/** Galvanised mast with a curved arm and a sodium head. */
const highway: Lamp = (w, seed) => {
  mast(w, 5.9, 0.08, 0.05, 0x9aa09f);
  w.stream('core').surface(Mat.galvanised, 0x9aa09f, { wear: 0.8 });
  w.tube([[0, 5.8, 0], [0, 6.25, 0.08], [0, 6.52, 0.34], [0, 6.62, 0.75], [0, 6.66, 1.25]], 0.03, 7);
  w.push().translate(0, 6.64, 1.2).rotate('x', -0.08);
  w.surface(Mat.metal, 0x8b8f8c, { wear: 0.8 });
  block(w, -0.12, 0, 0, 0.12, 0.13, 0.7, 0.05);
  w.surface(Mat.neon, SODIUM, { glow: 0.85 }).push().translate(0, 0.01, 0.42).rotate('x', Math.PI).cylinder(0, 0, 0, 0.1, 0.105, 0.05, 9, 'top').pop();
  downlight(w, 0, -0.12, 0.42, SODIUM, seed < 0.12 ? 900 : 2300, 1.15, { w: 0.3, shadow: 1, range: 17, mode: seed < 0.12 ? 2 : 1 });
  w.anchor('lamp', 0, -0.12, 0.42, 1, SODIUM);
  w.pop();
};

/** Timber pole with an enamel shade. */
export const shadeLamp = (w: MeshWriter, _seed: number, candela = 950): void => {
  w.stream('core').surface(Mat.timber, 0x6a6258, { wear: 0.9 }).cylinder(0, 0, 0, 5.1, 0.1, 0.08, 9, 'top');
  w.stream('detail').surface(Mat.rust, 0x6b5a4c, { wear: 0.9 }).tube([[0, 4.5, 0.08], [0, 4.86, 0.22], [0, 4.92, 0.6], [0, 4.78, 0.72]], 0.016, 5);
  enamel(w, 0, 4.76, 0.72, TUNGSTEN, candela);
};

/** Bell of enamelled steel with a bulb in it, its rim 0.18 below y. */
function enamel(w: MeshWriter, x: number, y: number, z: number, color: number, candela: number): void {
  w.stream('detail').surface(Mat.metal, 0x2f3a36, { wear: 0.6 }).cylinder(x, y - 0.1, z, y, 0.07, 0.035, 9, 'top').cylinder(x, y - 0.18, z, y - 0.1, 0.21, 0.07, 12, 'none');
  w.surface(Mat.metal, 0xd8d2c4, { wear: 0.4 }).push().translate(x, y - 0.14, z).rotate('x', Math.PI).cylinder(0, -0.035, 0, 0.04, 0.065, 0.205, 12, 'none').pop();
  w.surface(Mat.neon, color, { glow: 0.95 }).cylinder(x, y - 0.2, z, y - 0.12, 0.034, 0.03, 7, 'both');
  downlight(w, x, y - 0.2, z, color, candela, 1.15, { w: 0.2, shadow: 1, range: 13 });
  w.anchor('lamp', x, y - 0.2, z, 0.8, color);
}

/** Slim mast with a shallow round head, as along a promenade. */
const disc: Lamp = (w) => {
  mast(w, 4.75, 0.055, 0.04, 0xb9b4aa, Mat.metal);
  w.stream('core').surface(Mat.metal, 0xb9b4aa, { wear: 0.5 }).cylinder(0, 4.98, 0, 5.05, 0.36, 0.1, 16, 'top').cylinder(0, 4.93, 0, 4.98, 0.37, 0.36, 16, 'none');
  w.surface(Mat.metal, 0x8f8a80, { wear: 0.5 }).cylinder(0, 4.75, 0, 4.9, 0.045, 0.1, 10, 'none');
  w.surface(Mat.neon, HALOGEN, { glow: 0.62 }).push().translate(0, 4.93, 0).rotate('x', Math.PI).cylinder(0, -0.01, 0, 0, 0.33, 0.33, 16, 'top').pop();
  downlight(w, 0, 4.86, 0, HALOGEN, 1250, 1.25, { w: 0.6, shadow: 1, range: 14 });
  w.anchor('lamp', 0, 4.86, 0, 1, HALOGEN);
};

/** Height of the lower cross-arm of a utility pole. */
const ARM = 7.5;

/** Concrete pole with cross-arms, a transformer now and then, and a lamp clamped on. */
function pole(w: MeshWriter, seed: number, color: number): void {
  w.stream('core').surface(Mat.concrete, 0x8a8883, { wear: 0.8 }).cylinder(0, 0, 0, 8.6, 0.155, 0.1, 10, 'top');
  w.surface(Mat.galvanised, 0x8d9291, { wear: 0.9 });
  for (const y of [ARM, ARM + 0.65]) {
    w.box(-0.85, y, 0.1, 0.85, y + 0.08, 0.18, '');
    for (const x of [-0.72, -0.3, 0.72]) w.cylinder(x, y + 0.08, 0.14, y + 0.16, 0.012, 0.012, 5, 'none');
  }
  w.surface(Mat.tile, 0xcfd2cf, { wear: 0.4 });
  for (const y of [ARM, ARM + 0.65]) for (const x of [-0.72, -0.3, 0.72]) w.cylinder(x, y + 0.14, 0.14, y + 0.19, 0.055, 0.045, 7, 'top').cylinder(x, y + 0.21, 0.14, y + 0.27, 0.045, 0.02, 7, 'top');
  w.stream('detail').surface(Mat.galvanised, 0x7d8180, { wear: 0.9 });
  // Steps start out of a child's reach.
  for (let i = 0; i < 9; i++) w.box(i % 2 ? -0.26 : 0.1, 2.3 + i * 0.45, -0.012, i % 2 ? -0.1 : 0.26, 2.324 + i * 0.45, 0.012, '');
  w.cylinder(0, 1.62, 0, 1.65, 0.152, 0.152, 10, 'none').cylinder(0, 4.62, 0, 4.66, 0.135, 0.135, 10, 'none');
  if (seed < 0.45) {
    w.stream('core').surface(Mat.metal, 0x8f9694, { wear: 0.7 }).cylinder(0.42, 6.15, 0, 6.95, 0.25, 0.25, 12, 'both').cylinder(0.42, 6.95, 0, 7.02, 0.27, 0.2, 12, 'top');
    w.stream('detail').box(0.1, 6.3, -0.04, 0.2, 6.36, 0.04, '').box(0.1, 6.75, -0.04, 0.2, 6.81, 0.04, '');
    for (const x of [0.33, 0.51]) w.surface(Mat.tile, 0xbfc4c0).cylinder(x, 7.02, 0, 7.16, 0.03, 0.02, 6, 'top');
  } else w.surface(Mat.metal, 0x8f9694, { wear: 0.8 }).box(-0.17, 2.6, -0.32, 0.17, 3.1, -0.13, '');
  // Conduit down to the ground.
  w.surface(Mat.galvanised, 0x74797a, { wear: 0.9 }).tube([[-0.12, 0, -0.12], [-0.12, 3, -0.11], [-0.1, 6.9, -0.08]], 0.028, 6);
  w.tube([[0, 5.1, 0.1], [0, 5.32, 0.35], [0, 5.36, 0.78]], 0.018, 6);
  flatHead(w, 5.32, 0.72, 0.46, color, 1500, 0xa9adab, 0.1);
}

const LAMPS: Record<StyleId, Lamp> = {
  0: (w, seed) => pole(w, seed, seed < 0.35 ? SODIUM : FLUORESCENT),
  1: (w, seed) => pole(w, seed, TUNGSTEN),
  2: column,
  3: highway,
  4: shadeLamp,
  5: disc,
};
const WIRED = new Set<StyleId>([0, 1]);

/** Frame at a post's foot, x along the kerb, z out over the lane. */
const footFrame = (w: MeshWriter, p: Post): MeshWriter => w.frame(p.x, DECK_Y, p.z, p.oz, -p.ox);

/** Lamp posts, and the cables that cross the street between poles and houses. */
export function posts(w: MeshWriter, c: DeckCtx, p: Paving): void {
  const { plan } = p;
  const { quads, vertCells } = c.town.grid;
  const corner = (k: number) => quads[c.cell * 4 + k]!;
  const wired = WIRED.has(c.style);
  const hooks = [0, 1, 2, 3].map((k): V3 | null => {
    const v = corner(k);
    const post = vertCells[v]!.some((n) => c.town.has(n, 2) && !c.town.has(n, 1)) ? null : plan.post(k);
    const seed = hash(v, 2, 820);
    if (post) {
      if (post.own) LAMPS[c.style](footFrame(w, post), seed);
      if (wired) return [post.x, DECK_Y + ARM + 0.27, post.z];
    }
    const wall = plan.wall(k);
    return wall && wall.floors > 1 ? [wall.x, DECK_Y + FLOOR_H * Math.min(wall.floors, 2 + Math.floor(hash(v, 3, 820) * 3)) - 0.45 - hash(v, 4, 820) * 0.7, wall.z] : null;
  });
  w.frame(0, 0, 0);
  if (c.covered) return;
  for (const [a, b] of [[0, 2], [1, 3], [0, 1], [1, 2], [2, 3], [3, 0]] as const) {
    const [from, to] = [hooks[a], hooks[b]];
    if (!from || !to || (b - a === 2 ? 0 : plan.sides[a] === 'joined' ? 0 : 1)) continue;
    // Both cells beside a seam know its cables; one of them draws.
    if (b - a !== 2 && c.town.neighbor(c.cell, a) < c.cell) continue;
    const [u, v] = [Math.min(corner(a), corner(b)), Math.max(corner(a), corner(b))];
    if (hash(u, v, 821) > (wired ? 0.6 : 0.16)) continue;
    bundle(w, from, to, hash(u, v, 822));
  }
}

/** Two to five cables of different thickness and slack, one of them often a lashed bundle. */
export function bundle(w: MeshWriter, a: V3, b: V3, seed: number): void {
  const n = 2 + Math.floor(seed * 4);
  const span = Math.hypot(b[0] - a[0], b[2] - a[2]);
  const [nx, nz] = [-(b[2] - a[2]) / (span || 1), (b[0] - a[0]) / (span || 1)];
  w.stream('detail');
  for (let i = 0; i < n; i++) {
    const r = (seed * 7.13 + i * 0.381) % 1;
    const off = (i - (n - 1) / 2) * 0.11;
    const thick = i === 0 && seed > 0.4 ? 0.034 : 0.009 + r * 0.008;
    w.surface(Mat.rubber, r > 0.8 ? 0x4a4c4a : 0x141516, { wear: 0.5 });
    w.cable([a[0] + nx * off, a[1] - r * 0.25, a[2] + nz * off], [b[0] + nx * off, b[1] - ((r * 3.7) % 1) * 0.3, b[2] + nz * off], span * (0.025 + r * 0.05), thick, thick > 0.02 ? 5 : 3);
  }
}
