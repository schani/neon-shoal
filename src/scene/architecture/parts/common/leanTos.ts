import { Mat, type MatId, type MeshWriter } from '../../../../engine';
import type { Landmark } from './landmarks';
import { wallUnder } from './tops';

type Rnd = (n: number) => number;
type Skin = readonly [MatId, number];
/** A section: height and depth, from the foot in front over the top to the foot behind. The depth falls all the way, except where it stands upright. */
type Path = readonly (readonly [number, number])[];

/** What the household had to build with. */
export interface LeanToLook {
  wall: { mat: MatId; color: number };
  frame: number;
}

interface House {
  w: MeshWriter;
  /** Half its length and half its depth. */
  a: number;
  b: number;
  /** Height of its eaves and of its top. */
  e: number;
  t: number;
  r: Rnd;
  /** The wall of the building below. */
  own: Skin;
}

/** GLASS stands for the glazing of the house, null for nothing at all. */
type Cover = Skin | null;
const GLASS: Skin = [Mat.glasshouse, 0];

interface Design {
  /** Which glass and which crop the shader shows, 0..1: a quarter each clean, green, limewashed, lined with film. */
  sort: number;
  frame?: Skin;
  /** Metres between bars. */
  bay?: number;
  /** Runs from the edge of the roof to the front, its end there, instead of along the edge. */
  across?: true;
  path(h: House): Path;
  /** Cover of each stretch of the path; the last holds for the rest. */
  covers?: readonly Cover[];
  ends?: Cover;
  /** Low wall all round, metres. */
  base?: number;
  /** In front, or at the end and how far from its middle, as a share of half its depth. */
  door?: 'front' | number;
  more?(h: House): void;
}

const TIMBER: Skin = [Mat.timber, 0x7d7160];
const BAMBOO: Skin = [Mat.timber, 0xa08c58];
const RUST: Skin = [Mat.rust, 0x7a5a45];
const STEEL: Skin = [Mat.chippedPaint, 0x3f7672];
const ALUMINIUM: Skin = [Mat.steel, 0xa9adab];
const SHEET: Skin = [Mat.corrugated, 0x8b8f88];
const PLY: Skin = [Mat.plywood, 0x93846a];
const PLANKS: Skin = [Mat.planks, 0x6d6253];
const NET: Skin = [Mat.fabric, 0x2f4a38];
const RIBBED: Skin = [Mat.boxProfile, 0x9fa88f];
const BUS: Skin = [Mat.chippedPaint, 0xb9b094];

const core = (w: MeshWriter, [mat, color]: Skin): MeshWriter => w.stream('core').surface(mat, color, { wear: 0.9 });
const drum = ({ w, r }: House, x: number, z: number, n: number): void => void w.prop(r(60 + n) < 0.6 ? 'barrel_plastic' : 'barrel_steel', x, 0, z, { seed: r(63 + n), yaw: r(66 + n) * 6, wear: 0.9 });
const PLANTS = ['shrub', 'fern_large', 'calathea', 'pachira', 'potted_plant_broad'] as const;
/** Whatever grows where there is no glass before it. */
const crop = ({ w, a, r }: House, z: number, y = 0): void => {
  const n = Math.max(2, Math.round(a * 1.8));
  for (let i = 0; i < n; i++) w.prop(PLANTS[Math.floor(r(80 + i) * PLANTS.length)]!, -a + (2 * a * (i + 0.5)) / n, y, z, { seed: r(90 + i), yaw: r(100 + i) * 6, scale: 0.6 + 0.4 * r(110 + i) });
};
const arch = ({ b, t }: House, foot: number, n: number): Path => Array.from({ length: n + 1 }, (_, i) => [foot + (t - foot) * Math.sin((i / n) * Math.PI) ** 0.8, b * Math.cos((i / n) * Math.PI)] as const);

const DESIGNS: readonly Design[] = [
  // Old window sashes, one slope up to the edge of the roof.
  { sort: 0.1, bay: 0.8, base: 0.35, door: 'front', path: ({ b, e, t }) => [[0.35, b], [e, b], [t, -b], [0.35, -b]] },
  // Polythene over bamboo hoops.
  {
    sort: 0.9, frame: BAMBOO, bay: 0.6, door: 0, path: (h) => arch(h, 0.05, 8),
    more({ w, a, b }) {
      core(w, BAMBOO);
      for (const z of [-b, b]) w.box(-a - 0.2, 0, z - 0.05, a + 0.2, 0.1, z + 0.05, 'b');
    },
  },
  // Three teeth of steel windows, sheet iron on their backs.
  {
    sort: 0.3, frame: RUST, across: true, base: 0.5, covers: [GLASS, SHEET, GLASS, SHEET, GLASS, SHEET, SHEET], door: 0,
    path: ({ b, e, t }) => [[0.5, b], ...[0, 1, 2].flatMap((i) => [[t, b - (2 * b * i) / 3], [e, b - (2 * b * (i + 1)) / 3]] as const), [0.5, -b]],
  },
  // Sliding doors out of a flat, whitewashed, under a gable that faces the roof.
  {
    sort: 0.6, frame: ALUMINIUM, bay: 0.75, across: true, door: 0, path: ({ b, e, t }) => [[0.04, b], [e, b], [t + 0.1, 0], [e, -b], [0.04, -b]],
    more({ w, a, t }) {
      core(w, ALUMINIUM).box(-a - 0.1, t + 0.06, -0.07, a + 0.1, t + 0.16, 0.07, '');
    },
  },
  // A carpenter's box, high in front and low behind, its roof of ribbed plastic.
  {
    sort: 0.45, frame: TIMBER, bay: 0.95, covers: [PLY, GLASS, RIBBED, PLY], ends: PLY, door: -0.35, path: ({ b, t }) => [[0.04, b], [0.95, b], [t, b * 0.85], [1.35, -b], [0.04, -b]],
    more(h) {
      drum(h, h.a - 0.35, h.b + 0.33, 0);
    },
  },
  // A small one of painted steel up on a stand, drums under it.
  {
    sort: 0.15, frame: STEEL, bay: 0.5, path: ({ b, e, t }) => [[0.95, b], [e - 0.1, b], [t, 0], [e - 0.1, -b], [0.95, -b]],
    more(h) {
      const { w, a, b } = h;
      core(w, RUST);
      for (const x of [-a, 0, a]) for (const z of [-b, b]) w.box(x - 0.04, 0, z - 0.04, x + 0.04, 0.9, z + 0.04, 'tb');
      w.box(-a - 0.06, 0.86, -b - 0.06, a + 0.06, 0.95, b + 0.06, '');
      for (let i = 0; i < Math.floor(a * 2.4); i++) if (h.r(70 + i) < 0.75) drum(h, -a + 0.42 + i * 0.72, b * 0.2, i);
    },
  },
  // Shade netting slung over poles, the crop open to the wind.
  {
    sort: 0, frame: BAMBOO, bay: 1.2, covers: [null, NET, NET, NET, NET, null], ends: null, path: ({ b, e, t }) => [[0, b], [e, b], [e + 0.12, b * 0.5], [t - 0.1, 0], [e + 0.2, -b * 0.5], [e + 0.1, -b], [0, -b]],
    more(h) {
      const { w, a, b } = h;
      for (const [i, z] of [b * 0.5, -b * 0.5].entries()) {
        core(w, i ? PLANKS : h.own).box(-a + 0.1, 0, z - 0.3, a - 0.1, 0.4, z + 0.3, 'b');
        crop({ ...h, r: (n) => h.r(n + i * 40) }, z, 0.35);
      }
    },
  },
  // Two slopes one above the other on a wall of the house's own making.
  { sort: 0.35, frame: [Mat.chippedPaint, 0x2f4a38], bay: 0.5, base: 0.75, door: 0.35, path: ({ b, e, t }) => [[0.75, b], [e - 0.7, b], [t - 0.25, b * 0.35], [t, -b * 0.55], [e - 0.3, -b], [0.75, -b]] },
  // The body of an old bus on blocks.
  {
    sort: 0.55, frame: BUS, bay: 0.72, covers: [BUS, GLASS, BUS, BUS, BUS, BUS, GLASS, BUS], ends: BUS,
    path: ({ b, e }) => [[0.3, b], [1.15, b], [e - 0.1, b * 0.97], [e + 0.18, b * 0.8], [e + 0.27, 0], [e + 0.18, -b * 0.8], [e - 0.1, -b * 0.97], [1.15, -b], [0.3, -b]],
    more({ w, a, b, e, r }) {
      core(w, [Mat.stainedConcrete, 0x85847a]);
      for (const x of [-a * 0.7, a * 0.7]) w.box(x - 0.2, 0, -b * 0.9, x + 0.2, 0.3, b * 0.9, 'tb');
      core(w, [Mat.chippedPaint, r(20) < 0.5 ? 0x8c3a2c : 0x35624c]);
      for (const z of [b, -b]) w.box(-a - 0.01, 0.92, z - 0.012, a + 0.01, 1.08, z + 0.012, 'tb');
      // Windscreen and door.
      for (const s of [1, -1]) {
        w.push().translate(s * a, 0, 0).rotate('y', (s * Math.PI) / 2);
        w.stream('core').surface(Mat.glasshouse, 0xffe0b0, { seed: 0.55, wear: 1 }).rect(-b * 0.8, 1.15, b * 0.8, e - 0.08, 0.015);
        w.pop();
      }
      w.stream('core').surface(Mat.rubber, 0x15181a).box(a * 0.35, 0.36, b, a * 0.35 + 0.72, e - 0.12, b + 0.014, 'kb');
      w.surface(Mat.glasshouse, 0xffe0b0, { seed: 0.55, wear: 1 }).rect(a * 0.35 + 0.05, 0.8, a * 0.35 + 0.67, e - 0.18, b + 0.02);
    },
  },
  // Roof to the floor, boards at both ends.
  { sort: 0.05, frame: [Mat.chippedPaint, 0x7c3a2b], bay: 0.62, covers: [PLANKS, GLASS, GLASS, PLANKS], ends: PLANKS, door: 0, path: ({ b, t }) => [[0.04, b], [0.45, b * 0.9], [t + 0.1, 0], [0.45, -b * 0.9], [0.04, -b]] },
  // Cold frames in three steps, a lid of glass on each.
  {
    sort: 0.02, frame: TIMBER, bay: 0.7, covers: [PLANKS, GLASS, PLANKS, GLASS, PLANKS, GLASS, PLANKS], ends: PLANKS,
    path: ({ b }) => [[0, b], [0.32, b], [0.5, b * 0.36], [0.82, b * 0.34], [1, -b * 0.3], [1.32, -b * 0.32], [1.5, -b], [0, -b]],
    more(h) {
      crop({ ...h, a: h.a * 0.8 }, -h.b * 0.6, 1.4);
    },
  },
  // Its roof falls to the middle, where the rain is caught.
  {
    sort: 0.8, frame: [Mat.chippedPaint, 0xb5a884], bay: 0.85, across: true, door: 0.5, path: ({ b, e, t }) => [[0.08, b], [t, b], [e, 0], [t, -b], [0.08, -b]],
    more(h) {
      const { w, a, e } = h;
      w.stream('detail').surface(Mat.galvanised, 0x7f8480, { wear: 1 }).box(-a - 0.1, e - 0.1, -0.09, a + 0.4, e, 0.09, '').tube([[a + 0.32, e - 0.1, 0], [a + 0.32, 1, 0]], 0.045, 6);
      drum(h, a + 0.34, 0, 0);
    },
  },
  // A tall wall of the house's own making, film from its top to the floor.
  {
    sort: 0.95, frame: RUST, bay: 0.9, covers: [GLASS, GLASS, GLASS, GLASS, null], door: 0.4, path: ({ b, t }) => [[0.04, b], [t * 0.4, b * 0.86], [t * 0.72, b * 0.45], [t * 0.93, -b * 0.2], [t, -b], [0.04, -b]],
    more({ w, a, b, t, own }) {
      core(w, own).box(-a - 0.12, 0, -b - 0.16, a + 0.12, t + 0.12, -b, 'b');
    },
  },
];

/** Its design where a roof may have one: no two alike in sight of each other. */
export const LEAN_TO: Landmark = { name: 'lean-to', kinds: DESIGNS.length, clear: 25 };

/** A household's glasshouse of whatever others threw away, `sx` × `sz` metres, `h` to the eaves; its front looks along +z. */
export function leanTo(w: MeshWriter, k: LeanToLook, design: number, sx: number, sz: number, h: number, r: Rnd): void {
  const { sort, frame = [Mat.paintedWood, k.frame], bay = 0.6, across, path, covers = [GLASS], ends = GLASS, base = 0, door, more } = DESIGNS[design]!;
  const own: Skin = [k.wall.mat, k.wall.color];
  const [a, b] = across ? [sz / 2, sx / 2] : [sx / 2, sz / 2];
  const house: House = { w, a, b, e: h, t: h + 0.55, r, own };
  const line = path(house);
  const skin = (s: Skin): MeshWriter => (s === GLASS ? w.stream('core').surface(Mat.glasshouse, 0xffe0b0, { seed: sort, wear: 0.9 }) : core(w, s));
  const bars = (): MeshWriter => w.stream('detail').surface(frame[0], frame[1], { wear: 0.9 });
  w.push();
  if (across) w.rotate('y', -Math.PI / 2);
  if (base) core(w, own).box(-a, 0, -b, a, base, b, 'b');
  const n = Math.max(2, Math.round((2 * a) / bay));
  for (let i = 1; i < line.length; i++) {
    const [[y0, z0], [y1, z1]] = [line[i - 1]!, line[i]!];
    const cover = covers[Math.min(i, covers.length) - 1]!;
    if (cover) {
      // From the foot up, on either side.
      skin(cover);
      const [p, q, u, v] = y1 >= y0 ? ([[-a, y0, z0], [a, y0, z0], [a, y1, z1], [-a, y1, z1]] as const) : ([[a, y1, z1], [-a, y1, z1], [-a, y0, z0], [a, y0, z0]] as const);
      w.quad(p, q, u, v);
      // Seen from below as well.
      if (!ends) w.push().translate(0, -0.01, 0).quad(q, p, v, u).pop();
    }
    if (cover && cover !== GLASS && cover !== NET) continue;
    bars();
    for (let j = 0; j <= n; j++) w.tube([[-a + (2 * a * j) / n, y0, z0], [-a + (2 * a * j) / n, y1, z1]], 0.024, 4);
  }
  bars();
  for (const [y, z] of line.slice(1, -1)) w.box(-a - 0.02, y - 0.025, z - 0.025, a + 0.02, y + 0.025, z + 0.025, '');
  if (door === 'front') way(w, frame, -a + 0.55 + (2 * a - 1.1) * r(12), b, h - 0.08);
  for (const s of ends ? [1, -1] : []) {
    w.push().translate(s * a, 0, 0).rotate('y', (s * Math.PI) / 2);
    const top = s > 0 ? line.map(([y, z]) => [-z, y] as const) : line.map(([y, z]) => [z, y] as const).reverse();
    skin(ends!);
    wallUnder(w, top, base || line[0]![0]);
    bars();
    for (let i = 1; i < top.length; i++) w.tube([[...top[i - 1]!, 0.01], [...top[i]!, 0.01]], 0.03, 4);
    if (typeof door === 'number' && s > 0) way(w, frame, door * b, 0, Math.min(1.85, ...[-0.42, 0.42].map((d) => under(top, door * b + d) - 0.12)));
    w.pop();
  }
  more?.(house);
  w.pop();
}

/** Height of an outline from left to right at `x`. */
function under(top: readonly (readonly [number, number])[], x: number): number {
  const i = Math.max(1, top.findIndex(([q]) => q >= x));
  const [[p, u], [q, v]] = [top[i - 1]!, top[i]!];
  return u + ((v - u) * (x - p)) / Math.max(q - p, 1e-3);
}

/** Door of boards with a pane in it, on the wall at `z`. */
function way(w: MeshWriter, frame: Skin, x: number, z: number, high: number): void {
  core(w, PLANKS).box(x - 0.36, 0.02, z, x + 0.36, high, z + 0.045, 'kb');
  w.surface(Mat.glasshouse, 0xffe0b0, { seed: 0.4, wear: 1 }).rect(x - 0.24, high * 0.5, x + 0.24, high - 0.14, z + 0.05);
  w.stream('detail').surface(frame[0], frame[1], { wear: 0.9 });
  for (const s of [-1, 1]) w.box(x + s * 0.39 - 0.03, 0, z, x + s * 0.39 + 0.03, high + 0.05, z + 0.07, 'kb');
  w.box(x - 0.42, high, z, x + 0.42, high + 0.06, z + 0.07, 'k');
}
