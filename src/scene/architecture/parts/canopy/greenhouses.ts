import { Mat, type MatId, type MeshWriter } from '../../../../engine';
import { type Landmark, wallUnder } from '../common';
import { bed } from './facade';
import { GLOW, type GlassLook, glazing, PANE, within } from './glass';
import { DARK, drumTint, GROW, lampOf, type Look, PLAIN } from './look';
import { bush, green, hedgeRow, overgrow } from './plants';

type V3 = readonly [number, number, number];
type Skin = readonly [MatId, number];
/** Height and depth, from the foot in front over the top to the foot behind. */
type Path = readonly (readonly [number, number])[];

/** What a face is closed with: glass, slack film, ribbed plastic, shade netting, sheet or boards, nothing. */
type Cover = 'glass' | 'film' | 'plastic' | 'net' | 'solid' | 'open';

interface House {
  w: MeshWriter;
  k: Look;
  /** Half its length and half its depth. */
  a: number;
  b: number;
  r(n: number): number;
  frame: Skin;
  glass: GlassLook;
}

interface Design {
  /** Most it takes of a roof, half length and half depth in metres. */
  size: readonly [number, number];
  frame: Skin;
  /** Which glass and which crop the shader shows, 0..1: a quarter each clean, green, limewashed, lined with film. */
  sort: number;
  pane: number;
  /** Share of its panes that are lost. */
  broken?: number;
  /** Lamp inside; null: none. Without: whatever the grower swears by. */
  lamp?: number | null;
  draw(h: House): void;
}

const WHITE: Skin = [Mat.paintedWood, 0xc4c0b0];
const CREAM: Skin = [Mat.chippedPaint, 0xb5a884];
const RUST: Skin = [Mat.rust, 0x7a5a45];
const ZINC: Skin = [Mat.galvanised, 0x9aa09e];
const TEAL: Skin = [Mat.chippedPaint, 0x3f7672];
const GREEN: Skin = [Mat.chippedPaint, 0x2f4a38];
const BLACK: Skin = [Mat.darkMetal, 0x23282a];
const RED: Skin = [Mat.chippedPaint, 0x7c3a2b];
const TIMBER: Skin = [Mat.timber, 0x7d7160];
const BRICK: Skin = [Mat.brick, 0x8f7568];
const BLOCK: Skin = [Mat.stainedConcrete, 0x85847a];

const bars = ({ w, frame }: House): MeshWriter => w.stream('detail').surface(frame[0], frame[1], { wear: 0.9 });
const solid = (w: MeshWriter, [mat, color]: Skin): MeshWriter => w.stream('core').surface(mat, color, { wear: 0.9 });
const lit = ({ w, glass }: House): MeshWriter => w.stream('core').surface(Mat.glasshouse, glass.lamp ?? DARK, { wear: 0.9, seed: glass.sort, glow: glass.lamp === null ? 0 : GLOW });
/** Low wall all round. */
const plinth = ({ w, a, b }: House, high: number, skin: Skin): void => void solid(w, skin).box(-a, 0, -b, a, high, b, 'bt');

/** A long face in the frame it lies in, u along the house. */
function face(h: House, x0: number, x1: number, long: number, cover: Cover, salt: number, skin: Skin): void {
  const { w, r, glass } = h;
  if (cover === 'open') return;
  if (cover === 'glass') return glazing(w, x0, 0, x1, long, { ...glass, rnd: (i) => r(200 + salt * 40 + (i % 40)), shine: false });
  if (cover === 'solid') return void solid(w, skin).rect(x0, 0, x1, long);
  const n = Math.max(1, Math.round((x1 - x0) / (cover === 'plastic' ? 0.95 : 1.15)));
  for (let i = 0; i < n; i++) {
    const [p, q] = [x0 + ((x1 - x0) * i) / n, x0 + ((x1 - x0) * (i + 1)) / n];
    const t = r(200 + salt * 40 + i);
    if (cover === 'plastic') w.stream('core').surface(Mat.glassFrosted, 0x8f958e, { seed: t, wear: 0.9, glow: glass.lamp === null ? 0 : 0.05 }).rect(p + 0.02, 0, q - 0.02, long, 0.01 * (i % 2), [0, 0, 1, 1]);
    else {
      // Slack between the hoops.
      const m = (p + q) / 2;
      const film = cover === 'film';
      if (film) w.stream('core').surface(Mat.glasshouse, glass.lamp ?? DARK, { wear: 1, seed: 0.76 + 0.2 * r(8), glow: glass.lamp === null ? 0 : GLOW });
      else w.stream('core').surface(Mat.fabric, 0x36463a, { wear: 1 });
      const uv = (j: number): readonly [number, number, number, number] | undefined => (film ? [(i * 2 + j) * 0.31, 0, (i * 2 + j + 1) * 0.31, PANE[1] * 0.96] : undefined);
      w.quad([p, 0, 0], [m, 0, -0.05], [m, long, -0.05], [p, long, 0], uv(0)).quad([m, 0, -0.05], [q, 0, 0], [q, long, 0], [m, long, -0.05], uv(1));
      if (film) w.surface(Mat.tarp, 0x8f958c, { wear: 1 });
      w.quad([q, 0, -0.01], [m, 0, -0.06], [m, long, -0.06], [q, long, -0.01]).quad([m, 0, -0.06], [p, 0, -0.01], [p, long, -0.01], [m, long, -0.06]);
    }
  }
  bars(h);
  for (let i = 0; i <= n; i++) w.box(x0 + ((x1 - x0) * i) / n - 0.016, 0, 0, x0 + ((x1 - x0) * i) / n + 0.016, long, 0.035, 'ktb');
}

interface Extent {
  /** Cover of each stretch of the path; the last holds for the rest. */
  covers?: readonly Cover[];
  /** What its ends are closed with, right and left. */
  ends?: Cover;
  skin?: Skin;
  x0?: number;
  x1?: number;
  salt?: number;
  /** A way in at the right end. */
  door?: boolean;
}

/** A house of one section all along. The path's depth falls all the way, except where it stands upright. */
function along(h: House, path: Path, { covers = ['glass'], ends = 'glass', skin = TIMBER, x0 = -h.a, x1 = h.a, salt = 0, door = true }: Extent = {}): void {
  const { w } = h;
  for (let i = 1; i < path.length; i++) {
    const [[y0, z0], [y1, z1]] = [path[i - 1]!, path[i]!];
    w.push().translate(0, y0, z0).rotate('x', Math.atan2(z1 - z0, y1 - y0));
    face(h, x0, x1, Math.hypot(y1 - y0, z1 - z0), covers[Math.min(i - 1, covers.length - 1)]!, salt + i, skin);
    w.pop();
  }
  // Purlins where the section bends.
  bars(h);
  for (const [y, z] of path.slice(1, -1)) w.box(x0 - 0.03, y - 0.03, z - 0.03, x1 + 0.03, y + 0.03, z + 0.03, '');
  if (ends === 'open') return;
  for (const side of [1, -1]) {
    w.push().translate(side > 0 ? x1 : x0, 0, 0).rotate('y', (side * Math.PI) / 2);
    gableEnd(h, side > 0 ? path.map(([y, z]) => [-z, y] as const) : path.map(([y, z]) => [z, y] as const).reverse(), ends, skin, door && side > 0);
    w.pop();
  }
}

/** Upright end under an outline from left to right. */
function gableEnd(h: House, top: Path, cover: Cover, skin: Skin, door: boolean): void {
  const { w, glass, r } = h;
  const floor = Math.min(top[0]![1], top.at(-1)![1]);
  const [x0, x1] = [top[0]![0], top.at(-1)![0]];
  const high = (x: number): number => {
    const i = Math.max(1, top.findIndex(([q]) => q >= x - 1e-4));
    const [[p, u], [q, v]] = [top[i - 1]!, top[i]!];
    return q - p < 1e-3 ? Math.max(u, v) : u + ((v - u) * (x - p)) / (q - p);
  };
  if (cover === 'glass' || cover === 'film') lit(h);
  else if (cover === 'plastic') w.stream('core').surface(Mat.glassFrosted, 0x8f958e, { seed: r(9), wear: 0.9 });
  else solid(w, cover === 'net' ? [Mat.fabric, 0x36463a] : skin);
  wallUnder(w, top, floor);
  bars(h);
  const n = Math.max(2, Math.round((x1 - x0) / (glass.pane! * (cover === 'glass' ? 1.1 : 2))));
  for (let i = 0; i <= n; i++) {
    const x = Math.min(x1 - 0.02, Math.max(x0 + 0.02, x0 + ((x1 - x0) * i) / n));
    if (high(x) > floor + 0.05) w.box(x - 0.014, floor, 0, x + 0.014, high(x), 0.045, 'ktb');
  }
  for (let i = 1; i < top.length; i++) if (top[i]![0] - top[i - 1]![0] > 0.05) w.tube([[top[i - 1]![0], top[i - 1]![1], 0.02], [top[i]![0], top[i]![1], 0.02]], 0.032, 4);
  if (cover === 'glass') w.box(x0, 1.86, 0, x1, 1.9, 0.05, 'klr');
  if (!door || floor > 1.1 || x1 - x0 < 1.5) return;
  const m = x0 + 0.75 + (x1 - x0 - 1.5) * r(12);
  const lintel = Math.min(1.95, high(m - 0.4) - 0.05, high(m + 0.4) - 0.05);
  if (lintel < 1.5) return;
  solid(w, r(13) < 0.5 ? h.frame : TIMBER).box(m - 0.42, 0, 0, m + 0.42, lintel, 0.06, 'kb');
  if (r(14) < 0.7) lit(h).rect(m - 0.3, lintel * 0.45, m + 0.3, lintel - 0.12, 0.065, [0.04, 0.05, 0.58, 1.1]);
  bars(h).box(m - 0.47, 0, 0, m - 0.42, lintel + 0.05, 0.09, 'kb').box(m + 0.42, 0, 0, m + 0.47, lintel + 0.05, 0.09, 'kb').box(m - 0.47, lintel, 0, m + 0.47, lintel + 0.05, 0.09, 'k');
}

/** A face with four corners, a to b along its foot, in panes. */
function facet(h: House, a: V3, b: V3, c: V3, d: V3, salt: number): void {
  const { w, glass, r } = h;
  const on = (u: number, v: number): V3 => [0, 1, 2].map((i) => (a[i]! + (b[i]! - a[i]!) * u) * (1 - v) + (d[i]! + (c[i]! - d[i]!) * u) * v) as unknown as V3;
  const dist = (p: V3, q: V3) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
  const nx = Math.max(1, Math.round(dist(a, b) / glass.pane!));
  const ny = Math.max(1, Math.round(dist(on(0.5, 0), on(0.5, 1)) / 1));
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < ny; j++) {
      const lost = r(200 + ((salt * 31 + i * 7 + j * 13) % 240)) < glass.broken! * 0.6;
      if (lost) w.stream('core').surface(Mat.plywood, 0x857862, { wear: 1 });
      else lit(h);
      const uv = [i * PANE[0], j * PANE[1], (i + 1) * PANE[0], (j + 1) * PANE[1]] as const;
      const [p, q, s, t] = [on(i / nx, j / ny), on((i + 1) / nx, j / ny), on((i + 1) / nx, (j + 1) / ny), on(i / nx, (j + 1) / ny)];
      if (dist(s, t) > 0.02) w.quad(p, q, s, t, lost ? undefined : uv);
      else {
        // Panes that end in a point.
        const [ux, uy, uz] = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
        const [vx, vy, vz] = [t[0] - p[0], t[1] - p[1], t[2] - p[2]];
        const n = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
        const l = Math.hypot(n[0]!, n[1]!, n[2]!) || 1;
        const vert = (g: V3, u: number, v: number) => w.vertex(g[0], g[1], g[2], n[0]! / l, n[1]! / l, n[2]! / l, u, v);
        w.tri(vert(p, uv[0], uv[1]), vert(q, uv[2], uv[1]), vert(t, (uv[0] + uv[2]) / 2, uv[3]));
      }
    }
  bars(h);
  for (let i = 0; i <= nx; i++) w.tube([on(i / nx, 0), on(i / nx, 1)], i % nx ? 0.012 : 0.03, 4);
  for (let j = 0; j <= ny; j++) if (dist(on(0, j / ny), on(1, j / ny)) > 0.05) w.tube([on(0, j / ny), on(1, j / ny)], j % ny ? 0.01 : 0.028, 4);
}

/** Rings of `n` corners one above another, [radius, height] from the foot up, squeezed to a × b. */
function turned(h: House, n: number, rings: Path, from = 0, to = n): void {
  const { a, b } = h;
  const at = (i: number, [q, y]: readonly [number, number]): V3 => {
    const t = ((i + 0.5) / n) * Math.PI * 2;
    return [Math.sin(t) * a * q, y, Math.cos(t) * b * q];
  };
  for (let j = 1; j < rings.length; j++) for (let i = from; i < to; i++) facet(h, at(i, rings[j - 1]!), at(i + 1, rings[j - 1]!), at(i + 1, rings[j]!), at(i, rings[j]!), i * 3 + j);
}

const gabled = (b: number, foot: number, eave: number, ridge: number, m = 0): Path => [[foot, b], [eave, b], [ridge, m], [eave, -b], [foot, -b]];
const arched = (b: number, foot: number, eave: number, rise: number, n: number, point = 1): Path => {
  const out: [number, number][] = foot < eave ? [[foot, b]] : [];
  for (let i = 0; i <= n; i++) out.push([eave + rise * Math.sin((i / n) * Math.PI) ** (0.8 * point), Math.cos((i / n) * Math.PI) * b]);
  return foot < eave ? [...out, [foot, -b]] : out;
};
const drums = ({ w, a, b, r }: House, n: number): void => {
  for (let i = 0; i < n; i++) w.prop(r(60 + i) < 0.7 ? 'barrel_plastic' : 'barrel_steel', a - 0.3 - i * 0.64, 0, b + 0.33, { seed: r(63 + i), yaw: r(66 + i) * 6, tint: drumTint(r(63 + i)), wear: 0.9 });
};
const stovepipe = (h: House, x: number, z: number, y0: number, y1: number): void => {
  h.w.stream('detail').surface(Mat.rust, 0x5c463a, { wear: 1 }).cylinder(x, y0, z, y1, 0.07, 0.07, 8, 'none').cylinder(x, y1 + 0.06, z, y1 + 0.18, 0.15, 0.02, 8, 'none');
  h.w.anchor('smoke', x, y1 + 0.2, z, 0.35, 0x9a9a98);
};

const DESIGNS: readonly Design[] = [
  // Vinery: white timber on a high brick wall, a louvred lantern along the ridge.
  {
    size: [3, 1.9], frame: WHITE, sort: 0.1, pane: 0.5,
    draw(h) {
      const { w, a, b } = h;
      plinth(h, 0.95, BRICK);
      const top = 1.7 + b * 0.85;
      along(h, [[0.95, b], [1.7, b], [top - 0.3, 0.35], [top - 0.3, -0.35], [1.7, -b], [0.95, -b]], { covers: ['glass', 'glass', 'open', 'glass', 'glass'], door: false });
      w.stream('core').surface(Mat.shutter, 0xb0ac9c, { wear: 0.9 }).box(-a, top - 0.32, -0.33, a, top, 0.33, 'tb');
      along(h, [[top, 0.45], [top + 0.32, 0], [top, -0.45]], { covers: ['solid'], ends: 'solid', skin: [Mat.galvanised, 0x9b998e], x0: -a - 0.08, x1: a + 0.08, door: false });
      bars(h).cylinder(-a, top + 0.3, 0, top + 0.75, 0.04, 0.005, 6, 'none').cylinder(a, top + 0.3, 0, top + 0.75, 0.04, 0.005, 6, 'none');
    },
  },
  // Two spans side by side, limewashed, the gutter between them.
  {
    size: [2.9, 2.3], frame: ZINC, sort: 0.55, pane: 0.8,
    draw(h) {
      const b = h.b;
      along(h, [[0.12, b], [1.9, b], [2.75, b / 2], [1.95, 0], [2.75, -b / 2], [1.9, -b], [0.12, -b]]);
      h.w.stream('detail').surface(Mat.galvanised, 0x7f8480, { wear: 1 }).box(-h.a - 0.25, 1.9, -0.09, h.a + 0.25, 2, 0.09, '');
      drums(h, 1);
    },
  },
  // Pointed arch of film on zinc hoops, its sides rolled up for the wind.
  {
    size: [3.1, 1.6], frame: ZINC, sort: 0.9, pane: 1.1,
    draw(h) {
      const { w, a, b, k, r } = h;
      along(h, [[0, b], [0.75, b], [1.55, b * 0.86], [2.25, b * 0.5], [2.75, 0], [2.25, -b * 0.5], [1.55, -b * 0.86], [0, -b]], { covers: ['open', 'film', 'film', 'film', 'film', 'film', 'film'], ends: 'film' });
      w.stream('detail').surface(Mat.plastic, 0xb6bab2, { wear: 0.9 }).tube([[-a, 0.78, b + 0.05], [a, 0.74, b + 0.05]], 0.07, 7);
      bed(w, -a + 0.15, 0, b * 0.35, 2 * a - 0.3, b * 0.5, 0.25, r(43), k.grown);
      hedgeRow(w, -a + 0.2, a - 0.2, 0.05, -b * 0.5, r(44), 1.1);
    },
  },
  // Palm house: a barrel with a smaller one on its back.
  {
    size: [2.9, 2.1], frame: WHITE, sort: 0.03, pane: 0.62,
    draw(h) {
      const { b } = h;
      plinth(h, 0.45, BLOCK);
      const low = arched(b, 0.45, 1.35, 1.25, 8);
      const upto = low.findIndex(([, z]) => z < b * 0.42);
      const [y, z] = low[upto]!;
      along(h, [...low.slice(0, upto + 1), [y, -z], ...low.slice(low.length - upto - 1).slice(1)], { covers: [...Array(upto).fill('glass'), 'open', 'glass'] });
      along(h, arched(z, y, y + 0.45, z * 0.95, 6), { door: false, salt: 9, x0: -h.a + 0.3, x1: h.a - 0.3 });
    },
  },
  // Eight-sided pavilion, copper green, a spike on top.
  {
    size: [1.9, 1.9], frame: TEAL, sort: 0.12, pane: 0.7,
    draw(h) {
      const { w } = h;
      const s = Math.min(h.a, h.b);
      const o = { ...h, a: s, b: s };
      solid(w, BRICK);
      for (let i = 0; i < 8; i++) {
        const [t, u] = [((i + 0.5) / 8) * Math.PI * 2, ((i + 1.5) / 8) * Math.PI * 2];
        w.quad([Math.sin(t) * s, 0, Math.cos(t) * s], [Math.sin(u) * s, 0, Math.cos(u) * s], [Math.sin(u) * s, 0.5, Math.cos(u) * s], [Math.sin(t) * s, 0.5, Math.cos(t) * s]);
      }
      turned(o, 8, [[1, 0.5], [1, 2.1], [0.36, 3.05], [0.32, 3.4], [0, 3.85]]);
      bars(h).cylinder(0, 3.8, 0, 4.5, 0.05, 0.004, 7, 'none').lathe(0, 0, [[0, 3.92], [0.1, 4], [0, 4.08]], 8);
    },
  },
  // Glass dome on a ring of concrete.
  {
    size: [2.2, 2.2], frame: BLACK, sort: 0.15, pane: 1,
    draw(h) {
      const s = Math.min(h.a, h.b);
      h.w.stream('core').surface(Mat.castConcrete, 0x8d8c84, { wear: 0.9 }).lathe(0, 0, [[s + 0.12, 0], [s + 0.12, 0.34], [s - 0.12, 0.34]], 12);
      turned({ ...h, a: s, b: s }, 12, [[1, 0.34], [0.93, 1.15], [0.74, 1.85], [0.42, 2.35], [0, 2.55]]);
    },
  },
  // One slope of old sashes against a tall brick wall, the wall warmed by drums of water.
  {
    size: [3, 1.35], frame: TIMBER, sort: 0.62, pane: 0.72, broken: 0.2,
    draw(h) {
      const { w, a, b } = h;
      solid(w, BRICK).box(-a, 0, -b - 0.22, a, 3.1, -b, 'b').box(-a - 0.02, 3.1, -b - 0.27, a + 0.02, 3.18, -b + 0.05, '');
      along(h, [[0.1, b], [0.75, b], [2.75, -b + 0.02], [0.1, -b]], { covers: ['solid', 'glass', 'open'], skin: [Mat.planks, 0x786d5c] });
      stovepipe(h, -a + 0.4, -b - 0.1, 3.1, 4);
    },
  },
  // Three teeth: glass upright, sheet on the slopes.
  {
    size: [2.9, 2.3], frame: RUST, sort: 0.3, pane: 0.6, broken: 0.1,
    draw(h) {
      const { b } = h;
      const path: [number, number][] = [[0.1, b]];
      for (let i = 0; i < 3; i++) path.push([2.65, b - (2 * b * i) / 3], [1.75, b - (2 * b * (i + 1)) / 3]);
      along(h, [...path, [0.1, -b]], { covers: ['glass', 'solid', 'glass', 'solid', 'glass', 'solid', 'solid'], skin: [Mat.corrugated, 0x8b8f88] });
    },
  },
  // Mansard, dark green on brick.
  {
    size: [2.9, 2], frame: GREEN, sort: 0.35, pane: 0.52,
    draw(h) {
      const { w, a, b } = h;
      plinth(h, 0.7, BRICK);
      along(h, [[0.7, b], [1.15, b], [2.5, b * 0.66], [2.95, 0], [2.5, -b * 0.66], [1.15, -b], [0.7, -b]], { door: false });
      bars(h);
      for (let i = 0; i <= Math.round(a * 5); i++) w.box(-a + i * 0.4 - 0.01, 2.93, -0.01, -a + i * 0.4 + 0.01, 3.14, 0.01, 'b');
    },
  },
  // Ribbed plastic on a carpenter's frame, its ridge far off the middle.
  {
    size: [2.7, 1.9], frame: TIMBER, sort: 0.8, pane: 0.9,
    draw(h) {
      const b = h.b;
      along(h, [[0.05, b], [1.25, b], [2.85, -b * 0.45], [1.85, -b], [0.05, -b]], { covers: ['solid', 'plastic', 'plastic', 'solid'], ends: 'solid', skin: [Mat.plywood, 0x93846a] });
      drums(h, 2);
    },
  },
  // Two gables across each other.
  {
    size: [2.9, 2.2], frame: CREAM, sort: 0.2, pane: 0.58,
    draw(h) {
      const { w, a, b } = h;
      const c = b * 0.62;
      along(h, gabled(c, 0.1, 1.75, 1.75 + c * 0.9), { salt: 0 });
      w.push().rotate('y', Math.PI / 2);
      along({ ...h, a: b, b: a * 0.42 }, gabled(a * 0.42, 0.1, 1.75, 1.75 + c * 0.9 + 0.04), { salt: 6 });
      w.pop();
    },
  },
  // Ribs that lost their glass, and what outgrew them.
  {
    size: [2.9, 1.9], frame: RUST, sort: 0.4, pane: 0.9, broken: 0.6, lamp: null,
    draw(h) {
      const { w, a, b, r } = h;
      plinth(h, 0.4, BLOCK);
      const path = gabled(b, 0.4, 1.8, 3);
      bars(h);
      const n = Math.round((2 * a) / 0.85);
      for (let i = 0; i <= n; i++) if (!i || i === n || r(50 + i) > 0.18) w.tube(path.map(([y, z]) => [-a + (2 * a * i) / n, y, z] as const), 0.026, 4);
      for (const [y, z] of [...path, [2.4, b / 2], [2.4, -b / 2]] as const) w.box(-a, y - 0.02, z - 0.02, a, y + 0.02, z + 0.02, '');
      w.push().translate(0, 0, b);
      glazing(w, -a, 0.4, -a * 0.2, 1.8, { ...h.glass, rnd: (i) => r(200 + (i % 40)) });
      w.pop();
      overgrow(w, -a, -b, a, b, 0.05, r(20));
      hedgeRow(w, -a + 0.2, a - 0.2, 0.3, -b * 0.4, r(46), 1.6);
      for (let i = 0; i < 9; i++) bush(w, a * (2 * r(80 + i) - 1), 1.8 + 1.1 * r(90 + i), b * (r(100 + i) - 0.5), r(80 + i) * 9, 1.1, green(r(21)));
      w.prop('pachira_tall', a * 0.4, 0, 0, { yaw: 2, seed: r(22), scale: 1.5 });
    },
  },
  // A farm of racks behind flush glass, flat on top.
  {
    size: [2.6, 1.9], frame: BLACK, sort: 0.16, pane: 1.25, broken: 0, lamp: GROW,
    draw(h) {
      const { w, a, b } = h;
      along(h, [[0.08, b], [3.3, b], [3.3, -b], [0.08, -b]], { covers: ['glass', 'solid', 'glass'], skin: [Mat.metal, 0x6d7374] });
      bars(h).box(-a - 0.08, 3.3, -b - 0.08, a + 0.08, 3.48, b + 0.08, 'tb');
      w.prop('ac_condenser', -a * 0.45, 3.32, 0, { seed: h.r(30), wear: 0.7 }).prop('ac_condenser', a * 0.3, 3.32, -b * 0.2, { seed: h.r(31), wear: 0.7 });
    },
  },
  // Hipped, all of it glass, low and long.
  {
    size: [3.1, 1.9], frame: RUST, sort: 0.02, pane: 0.6, broken: 0.12,
    draw(h) {
      const { a, b } = h;
      plinth(h, 0.3, BRICK);
      const [e, t, m] = [1.65, 1.65 + b * 0.75, Math.max(0.1, a - b)];
      const [p, q, s, u, l, k]: [V3, V3, V3, V3, V3, V3] = [[-a, e, b], [a, e, b], [a, e, -b], [-a, e, -b], [-m, t, 0], [m, t, 0]];
      along(h, [[0.3, b], [e, b], [e, -b], [0.3, -b]], { covers: ['glass', 'open', 'glass'], salt: 0 });
      facet(h, p, q, k, l, 1);
      facet(h, s, u, l, k, 2);
      facet(h, q, s, k, k, 3);
      facet(h, u, p, l, l, 4);
    },
  },
  // Roof to the floor.
  {
    size: [2.6, 1.75], frame: RED, sort: 0.05, pane: 0.65,
    draw(h) {
      const { b } = h;
      along(h, [[0.05, b], [1, b * 0.72], [3.45, 0], [1, -b * 0.72], [0.05, -b]], { covers: ['solid', 'glass', 'glass', 'solid'], ends: 'solid', skin: [Mat.planks, 0x6d6253] });
    },
  },
  // In two steps, the upper one all light.
  {
    size: [3, 2.2], frame: TEAL, sort: 0.6, pane: 0.7,
    draw(h) {
      const b = h.b;
      along(h, [[0.1, b], [1.35, b], [1.95, b * 0.45], [2.7, b * 0.45], [3.1, 0], [2.7, -b * 0.45], [1.95, -b * 0.45], [1.35, -b], [0.1, -b]]);
    },
  },
  // Low arch of dark netting for whatever cannot stand the sun.
  {
    size: [3.1, 1.8], frame: ZINC, sort: 0.5, pane: 1.2, lamp: null,
    draw(h) {
      const { w, a, b, r } = h;
      along(h, [[0, b], [1.25, b * 0.92], [1.95, b * 0.55], [2.15, 0], [1.95, -b * 0.55], [1.25, -b * 0.92], [0, -b]], { covers: ['open', 'net'], ends: 'open' });
      bed(w, -a + 0.15, 0, -b * 0.8, 2 * a - 0.3, b * 0.6, 0.35, r(43), h.k.grown);
      bed(w, -a + 0.15, 0, b * 0.15, 2 * a - 0.3, b * 0.6, 0.35, r(44), h.k.grown);
    },
  },
  // Half a pipe of glass between two walls of brick that stand higher.
  {
    size: [2.8, 1.9], frame: GREEN, sort: 0.32, pane: 0.75,
    draw(h) {
      const { w, a, b } = h;
      along(h, arched(b, 0, 0.35, 1.95, 10), { ends: 'open' });
      const line = arched(b + 0.14, 0, 0.45, 2.1, 10).map(([y, z]) => [-z, y] as const);
      for (const x of [-a - 0.2, a]) for (const s of [1, -1]) {
        w.push().translate(s > 0 ? x + 0.2 : x, 0, 0).rotate('y', (s * Math.PI) / 2);
        solid(w, BRICK);
        wallUnder(w, line);
        if (s === Math.sign(x)) w.surface(Mat.window, 0x77746a, { seed: 0.7, wear: 1 }).rect(-0.35, 1.05, 0.35, 1.75, 0.01, [0, 0, 1, 1]), solid(w, [Mat.chippedPaint, 0x3c4c42]).box(-1.35, 0, 0, -0.6, 1.4, 0.04, 'kb');
        w.pop();
      }
      solid(w, BLOCK);
      for (const x of [-a - 0.2, a]) for (let i = 1; i < line.length; i++) w.quad([x, line[i]![1], line[i]![0]], [x, line[i - 1]![1], line[i - 1]![0]], [x + 0.2, line[i - 1]![1], line[i - 1]![0]], [x + 0.2, line[i]![1], line[i]![0]]);
    },
  },
  // Its roof falls to the middle, where the rain is caught.
  {
    size: [2.8, 2.2], frame: CREAM, sort: 0.85, pane: 0.85,
    draw(h) {
      const { w, a, b } = h;
      along(h, [[0.1, b], [2.85, b], [1.95, 0], [2.85, -b], [0.1, -b]], {});
      w.stream('detail').surface(Mat.galvanised, 0x7f8480, { wear: 1 }).box(-a - 0.4, 1.87, -0.1, a + 0.4, 1.98, 0.1, '').tube([[a + 0.33, 1.88, 0], [a + 0.33, 1, 0]], 0.05, 7);
      w.prop('barrel_plastic', a + 0.36, 0, 0, { seed: h.r(63), tint: drumTint(h.r(63)), wear: 0.9 });
    },
  },
  // A shipping container with a small glass roof on it.
  {
    size: [2.9, 1.2], frame: ZINC, sort: 0.08, pane: 0.55,
    draw(h) {
      const { w, a, b, r } = h;
      const paint = [0x8a4a34, 0x35586a, 0x6d6f3c, 0x7d7a70][Math.floor(r(24) * 4)]!;
      w.stream('core').surface(Mat.container, paint, { wear: 1, seed: r(25) }).box(-a, 0.12, -b, a, 2.4, b, 'b');
      bars({ ...h, frame: [Mat.chippedPaint, paint] });
      for (const x of [-a, a]) for (const z of [-b, b]) w.box(x - 0.07, 0, z - 0.07, x + 0.07, 2.45, z + 0.07, 'b');
      w.push().translate(0, 2.4, 0);
      along({ ...h, a: a * 0.86, b: b * 0.95 }, gabled(b * 0.95, 0, 0.75, 1.6), { door: false });
      w.pop();
      w.stream('core').surface(Mat.window, 0x77746a, { seed: 0.4 + 0.5 * r(26), wear: 1 }).rect(-a * 0.55, 1, a * 0.05, 1.9, b + 0.012, [0, 0, 1, 1]);
      bars(h).box(a + 0.05, 0, b * 0.2, a + 0.08, 3.1, b * 0.2 + 0.04, 'b').box(a + 0.05, 0, b * 0.2 + 0.42, a + 0.08, 3.1, b * 0.2 + 0.46, 'b');
      for (let y = 0.3; y < 3; y += 0.32) w.box(a + 0.05, y, b * 0.2, a + 0.07, y + 0.025, b * 0.2 + 0.44, 'kf');
    },
  },
  // Four little roofs in a row.
  {
    size: [3.1, 1.9], frame: RED, sort: 0.57, pane: 0.6, broken: 0.14,
    draw(h) {
      const { w, a, b } = h;
      const n = Math.max(3, Math.round(a / 0.75));
      const path: [number, number][] = [[0.1, a], [1.7, a]];
      for (let i = 0; i < n; i++) path.push([2.4, a - (2 * a * (i + 0.5)) / n], [1.7, a - (2 * a * (i + 1)) / n]);
      w.push().rotate('y', Math.PI / 2);
      along({ ...h, a: b, b: a }, [...path, [0.1, -a]], { door: false });
      w.pop();
    },
  },
  // One end rounded like a chapel's.
  {
    size: [3, 1.8], frame: WHITE, sort: 0.34, pane: 0.56,
    draw(h) {
      const { w, a, b } = h;
      const [m, eave, ridge] = [a - b, 1.85, 1.85 + b * 0.95];
      along(h, gabled(b, 0.1, eave, ridge), { x1: m, ends: 'glass', door: false });
      w.push().translate(m, 0, 0);
      const corner = (i: number, q: number, y: number): V3 => [Math.sin((i / 5) * Math.PI) * b * q, y, Math.cos((i / 5) * Math.PI) * b * q];
      for (let i = 0; i < 5; i++) {
        facet(h, corner(i, 1, 0.1), corner(i + 1, 1, 0.1), corner(i + 1, 1, eave), corner(i, 1, eave), i);
        facet(h, corner(i, 1, eave), corner(i + 1, 1, eave), corner(i + 1, 0, ridge), corner(i, 0, ridge), i + 5);
      }
      w.pop();
      bars(h).cylinder(m, ridge, 0, ridge + 0.6, 0.05, 0.004, 7, 'none');
    },
  },
  // Slats on posts, half shade, half sky.
  {
    size: [2.9, 2], frame: TIMBER, sort: 0.7, pane: 0.9, lamp: PLAIN,
    draw(h) {
      const { w, a, b, k, r } = h;
      bars(h);
      const n = Math.max(2, Math.round(a / 0.9));
      for (let i = 0; i <= n; i++) for (const z of [-b, b]) w.box(-a + (2 * a * i) / n - 0.05, 0, z - 0.05, -a + (2 * a * i) / n + 0.05, 2.35, z + 0.05, 'tb');
      for (const z of [-b, 0, b]) w.box(-a - 0.2, 2.35, z - 0.05, a + 0.2, 2.47, z + 0.05, '');
      const m = Math.round((2 * a) / 0.17);
      for (let i = 0; i < m; i++) if (r(50 + (i % 60)) > 0.07) w.box(-a + (2 * a * i) / m, 2.47, -b - 0.2, -a + (2 * a * i) / m + 0.09, 2.5, b + 0.2 - 0.3 * r(120 + i), 'b');
      w.push().translate(0, 0.9, -b);
      face(h, -a, a, 1.4, 'net', 1, TIMBER);
      w.pop();
      for (const z of [-b * 0.75, b * 0.2]) bed(w, -a + 0.2, 0, z, 2 * a - 0.4, b * 0.5, 0.45, r(43) + z, k.grown);
      w.stream('detail').surface(Mat.neon, PLAIN, { glow: 0.42 }).cylinder(0, 2.15, 0, 2.27, 0.05, 0.05, 7, 'both');
    },
  },
  // A thick wall behind, a curve of film in front, straw mats rolled up on top for the night.
  {
    size: [3.1, 1.6], frame: ZINC, sort: 0.95, pane: 1.15,
    draw(h) {
      const { w, a, b, r } = h;
      solid(w, [Mat.plaster, 0x8a7c66]).box(-a, 0, -b, a, 2.5, -b + 0.45, 'b');
      along(h, [[0.05, b], [0.95, b * 0.82], [1.7, b * 0.4], [2.25, -b * 0.15], [2.5, -b + 0.4], [0.05, -b + 0.4]], { covers: ['film', 'film', 'film', 'film', 'open'], ends: 'solid', skin: [Mat.plaster, 0x8a7c66] });
      const n = Math.round(a / 0.55);
      for (let i = 0; i < n; i++) {
        const [x0, x1, t] = [-a + (2 * a * i) / n + 0.03, -a + (2 * a * (i + 1)) / n - 0.03, r(70 + i)];
        w.stream('core').surface(Mat.fabric, 0x94835a, { wear: 1 });
        if (t < 0.25) w.quad([x0, 1.73, b * 0.42], [x1, 1.73, b * 0.42], [x1, 2.3, -b * 0.15], [x0, 2.3, -b * 0.15]).quad([x0, 2.3, -b * 0.15], [x1, 2.3, -b * 0.15], [x1, 2.54, -b + 0.4], [x0, 2.54, -b + 0.4]);
        w.push().translate(0, t < 0.25 ? 1.78 : 2.68, t < 0.25 ? b * 0.42 : -b + 0.4 + 0.1 * t).rotate('z', -Math.PI / 2).cylinder(0, x0, 0, x1, 0.17, 0.17, 8, 'both').pop();
      }
      stovepipe(h, a * 0.6, -b + 0.2, 2.5, 3.5);
    },
  },
];

/** Its design where a roof may have one: no two alike in sight of each other. */
export const GREENHOUSE: Landmark = { name: 'greenhouse', kinds: DESIGNS.length, clear: 25 };

/** One on a roof, in the frame of its middle with x along the longer side, `hx` × `hz` metres either way. */
export function greenhouse(w: MeshWriter, k: Look, design: number, hx: number, hz: number, r: (n: number) => number): void {
  const { size, frame, sort, pane, broken = 0.06, lamp = r(1) < 0.88 ? lampOf(k, r(2)) : null, draw } = DESIGNS[design]!;
  const [a, b] = [Math.min(hx, size[0]), Math.min(hz, size[1])];
  // To one side, where there is room.
  w.push().translate((hx - a) * (r(3) < 0.5 ? -1 : 1), 0, (hz - b) * (r(4) < 0.5 ? -1 : 1));
  draw({ w, k, a, b, r, frame, glass: { lamp, rnd: r, pane, sort, broken, frame } });
  if (lamp !== null) within(w, 2.6, lamp, 70);
  if (r(5) < 0.35) w.anchor('steam', 0, 3, 0, 0.8, 0xdfe6ea);
  w.pop();
}
