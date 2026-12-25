import { filmAt, Mat, type MeshWriter, screenLight, screenSeed } from '../../../../engine';
import { hash } from '../../../../model';
import { face, glassTube, type Landmark, landmarkAt, shade, swanNeck } from '../common';
import { letterEdges, letterFace, letterRim, lineWidth, setLine } from '../common/letters';
import { COOL, dark, lit, metal } from './look';
import { nameOf } from './mark';
import type { Front } from './shaft';

type P2 = readonly [x: number, y: number];
/** Convex part of an emblem, counter-clockwise, in a square from −1 to 1. `tone` is how bright it is, `second` puts it in the other colour. */
interface Plate {
  at: readonly P2[];
  tone: number;
  second?: boolean;
}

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
type Rnd = (salt: number) => number;

const plate = (at: Plate['at'], tone = 1, second = false): Plate => ({ at, tone, second });
const slab = (x0: number, y0: number, x1: number, y1: number, lean = 0): Plate['at'] => [[x0 + y0 * lean, y0], [x1 + y0 * lean, y0], [x1 + y1 * lean, y1], [x0 + y1 * lean, y1]];
const turned = (at: Plate['at'], a: number): Plate['at'] => at.map(([x, y]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]);
const arc = (x: number, y: number, r: number, from: number, to: number, n: number): P2[] => Array.from({ length: n + 1 }, (_, i) => [x + r * Math.cos(from + ((to - from) * i) / n), y + r * Math.sin(from + ((to - from) * i) / n)]);
const HALF = Math.cos(Math.PI / 6);

/** What a firm thinks of itself. */
const EMBLEMS: readonly ((r: Rnd) => Plate[])[] = [
  // Columns that rise.
  (r) => {
    const n = 3 + Math.floor(3 * r(2));
    return Array.from({ length: n }, (_, i) => plate(slab(-0.9 + (1.8 * i) / n, -1, -0.9 + (1.8 * (i + 1)) / n - 0.13, -0.5 + (1.5 * (i + 1)) / n, 0.35 * (r(3) - 0.5)), 1, i === n - 1));
  },
  // Chevrons.
  (r) => {
    const [n, up] = [2 + Math.floor(2 * r(2)), r(3) < 0.5];
    return Array.from({ length: n }, (_, i) => {
      const [y, t] = [-0.8 + (1.35 * i) / n, 0.72 / n];
      const half = (s: number): Plate['at'] => (up ? [[0, y + 0.5], [s, y], [s, y + t], [0, y + 0.5 + t]] : [[0, y], [s, y + 0.5], [s, y + 0.5 + t], [0, y + t]]);
      return [plate(half(0.95), 1, i === 0), plate([...half(-0.95)].reverse(), 0.8, i === 0)];
    }).flat();
  },
  // Half a sun over its reflection.
  (r) => {
    const n = 2 + Math.floor(3 * r(2));
    return [plate(arc(0, 0.04, 0.92, 0, Math.PI, 11), 1, true), ...Array.from({ length: n }, (_, i) => {
      const [y, half] = [-0.12 - (0.85 * i) / n, 0.92 - (0.6 * i) / n];
      return plate(slab(-half, y - 0.45 / n, half, y), 1 - (0.5 * i) / n);
    })];
  },
  // Two angles that hold each other.
  (r) => {
    const [t, g] = [0.28 + 0.2 * r(1), 0.1 + 0.25 * r(2)];
    return [plate(slab(-1, -1, -1 + t, 1)), plate(slab(-1 + t, -1, g, -1 + t)), plate(slab(1 - t, -1, 1, 1), 1, true), plate(slab(-g, 1 - t, 1 - t, 1), 1, true)];
  },
  // Cube.
  (r) => {
    const side: Plate['at'] = [[0, 0.05], [HALF - 0.04, 0.52], [0, 0.99], [0.04 - HALF, 0.52]];
    const lift = Math.floor(r(2) * 3);
    return [0, 1, 2].map((i) => plate(turned(side, (i * Math.PI * 2) / 3), [1, 0.62, 0.3][(i + lift) % 3]!));
  },
  // Field of squares with some left out.
  (r) => {
    const n = 3 + Math.floor(2 * r(2));
    const s = 2 / n;
    return Array.from({ length: n * n }, (_, i) => [i % n, Math.floor(i / n)] as const)
      .filter(([x, y]) => x + y >= n - 1 !== r(10 + x * 4 + y) < 0.18)
      .map(([x, y]) => plate(slab(-1 + x * s + 0.05, -1 + y * s + 0.05, -1 + (x + 1) * s - 0.05, -1 + (y + 1) * s - 0.05), 0.6 + 0.4 * r(30 + x * 4 + y), x === y));
  },
  // Mill of blades.
  (r) => {
    const n = 3 + Math.floor(3 * r(2));
    const wide = (Math.PI * 1.5) / n;
    return Array.from({ length: n }, (_, i) => plate(turned([[0.1, 0.04], [1, 0], [Math.cos(wide * 0.5), Math.sin(wide * 0.5)], [0.45 * Math.cos(wide * 0.8), 0.45 * Math.sin(wide * 0.8)]], ((i + 0.25) * Math.PI * 2) / n), 1, n > 3 && i % 2 === 0));
  },
  // Peak, split by a ridge.
  (r) => {
    const x = 0.5 * (r(2) - 0.5);
    return [plate([[-1, -0.9], [x - 0.35, -0.9], [x - 0.04, -0.2], [x - 0.04, 0.95]], 0.55), plate([[x + 0.04, 0.95], [x + 0.04, -0.2], [x + 0.35, -0.9], [1, -0.9]], 1, true)];
  },
  // Two leaves on a stem.
  (r) => {
    const a = 0.5 + 0.3 * r(2);
    const leaf = [...arc(0.5, -0.4, 0.64, 2.466, 0.675, 5).slice(1), ...arc(0.5, 0.4, 0.64, -0.675, -2.466, 5).slice(1)].reverse();
    return [plate(turned(leaf, a), 1), plate(turned(leaf, Math.PI - a), 0.7, true), plate(slab(-0.06, -1, 0.06, -0.12), 0.8)];
  },
];

const COLORS = [[COOL, 0xff5038], [0xffffff, 0x6fb4ff], [0xffd9a0, 0xff7a40], [0xff5038, 0xffffff], [0x8fc4ff, 0xffb060], [0x9fe8c8, 0xffffff], [0xffb050, 0xffe0b0]] as const;
const PAINTS = [0x8a3a2c, 0x2f4c60, 0xa88a48, 0x46584a, 0x5a3f58] as const;
const GAS = [0xff4a3c, 0x58c8ff, 0xffb050, 0x7dffb0, 0xff6ab8] as const;
const oneOf = <T>(list: readonly T[], v: number): T => list[Math.floor(v * list.length)]!;

/** A square in the middle of the place: half its side, and what turns an emblem's points into points on the wall. */
function square({ x, y0, y1, wide }: Place, fill = 1): { s: number; m: number; on: (p: P2, z: number) => [number, number, number] } {
  const s = (Math.min(y1 - y0, wide) / 2) * fill;
  const m = (y0 + y1) / 2;
  return { s, m, on: ([u, v], z) => [x + u * s, m + v * s, z] };
}

function flat(w: MeshWriter, p: Plate, z: number, on: (p: P2, z: number) => [number, number, number]): void {
  const n = p.at.length;
  for (let j = 1; j + 1 < n; j += 2) w.quad(on(p.at[0]!, z), on(p.at[j]!, z), on(p.at[j + 1]!, z), on(p.at[(j + 2) % n]!, z));
}

const sides = (w: MeshWriter, p: Plate, z0: number, z1: number, on: (p: P2, z: number) => [number, number, number]): void => p.at.forEach((a, i) => {
  const b = p.at[(i + 1) % p.at.length]!;
  w.quad(on(a, z0), on(b, z0), on(b, z1), on(a, z1));
});

/** Rails that carry loose parts. */
function rails(w: MeshWriter, { x, z }: Place, half: number, ...ys: number[]): void {
  dark(w);
  for (const y of ys) w.box(x - half, y - 0.035, z, x + half, y + 0.035, z + 0.08, 'k');
}

/** Painted sheet in an angle frame. */
function board(w: MeshWriter, { k }: Front, x0: number, y0: number, x1: number, y1: number, z: number, color: number): void {
  w.surface(Mat.chippedPaint, color, { wear: 0.75 }).box(x0, y0, z, x1, y1, z + 0.1, 'k');
  metal(w, k).box(x0 - 0.05, y0 - 0.05, z, x1 + 0.05, y0, z + 0.14, 'k').box(x0 - 0.05, y1, z, x1 + 0.05, y1 + 0.05, z + 0.14, 'k').box(x0 - 0.05, y0, z, x0, y1, z + 0.14, 'ktb').box(x1, y0, z, x1 + 0.05, y1, z + 0.14, 'ktb');
}

/** The firm's name in boxes of sheet metal with lit fronts, their feet at y. `open` shows the insides of the boxes from behind. */
function name(w: MeshWriter, f: Front, at: Place, y: number, tall: number, z: number, color: number, open: boolean): void {
  const text = nameOf(f.d.b);
  const size = Math.min(tall, (tall * at.wide) / lineWidth(text, tall, 'plain', 0.12));
  setLine(text, at.x, size, 'plain', 0.12, (ch, left) => {
    if (at.on) lit(w, color, 0.46);
    else metal(w, f.k);
    letterFace(w, 'plain', ch, left, y, size, z + 0.16);
    letterRim(dark(w), 'plain', ch, left, y, size, z, z + 0.16, open);
  });
}

/** Plate `2 · half` metres wide with light on it from behind an emblem of size s. In rings, which keep their shape when they are simplified. */
function halo(w: MeshWriter, { x, y0, y1, z, on }: Place, s: number, half: number, color: number): void {
  const m = (y0 + y1) / 2;
  const at = (u: number, v: number, glow: number) => w.surface(Mat.plaster, color, { glow: on ? glow : 0, wear: 0.2 }).vertex(x + u, m + v, z + 0.02, 0, 0, 1, u, v);
  const n = 16;
  // Once round the edge of a square, counter-clockwise from a corner.
  const edge = Array.from({ length: n }, (_, i): P2 => {
    const t = ((i % 4) / 4) * 2 - 1;
    return ([[1, t], [-t, 1], [-1, -t], [t, -1]] as const)[i >> 2]!;
  });
  const ring = (r: number, glow: number) => edge.map(([u, v]) => at((u / Math.hypot(u, v)) * r * s, (v / Math.hypot(u, v)) * r * s, glow));
  const middle = at(0, 0, 0.34);
  const rings = [ring(0.68, 0.34), ring(0.92, 0.17), edge.map(([u, v]) => at(u * half, v * s * 1.16, 0))];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    w.tri(middle, rings[0]![i]!, rings[0]![j]!);
    for (const k of [0, 1]) {
      const [a, b] = [rings[k]!, rings[k + 1]!];
      w.tri(a[i]!, b[i]!, b[j]!);
      w.tri(a[i]!, b[j]!, a[j]!);
    }
  }
}

type Build = (w: MeshWriter, f: Front, at: Place, emblem: readonly Plate[], r: Rnd) => void;

const BUILDS: readonly Build[] = [
  /** Boxes of acrylic, lit from inside. */
  (w, f, at, emblem, r) => {
    const { s, m, on } = square(at);
    const colors = oneOf(COLORS, r(40));
    const [z0, z1] = [at.z + 0.08, at.z + 0.24];
    rails(w, at, s * 0.95, m - 0.45 * s, m + 0.45 * s);
    for (const p of emblem) sides(w, p, z0, z1, on);
    for (const p of emblem) {
      if (at.on) lit(w, colors[p.second ? 1 : 0], 0.5 * p.tone);
      else metal(w, f.k);
      flat(w, p, z1, on);
    }
  },
  /** Channel letters on the wall. */
  (w, f, at, _, r) => {
    // High up, clear of the lamps that wash the wall below.
    const y = at.y1 - 1.4;
    rails(w, at, at.wide / 2, y + 0.3, y + 1);
    name(w, f, at, y, 1.3, at.z + 0.08, oneOf(COLORS, r(40))[0], false);
  },
  /** Neon along the edges of the emblem, on a dark sheet. */
  (w, f, at, emblem, r) => {
    const { s, m } = square(at);
    const { on } = square(at, 0.84);
    board(w, f, at.x - s, m - s, at.x + s, m + s, at.z, 0x1c2126);
    const [a, b] = [r(41), r(42)].map((v) => ({ color: oneOf(GAS, v), glow: 0.62, seed: 0.5 }));
    for (const p of emblem)
      p.at.forEach((q, i) => glassTube(w, [q, p.at[(i + 1) % p.at.length]!].map((e) => ({ foot: on(e, at.z + 0.1), out: [0, 0, 1] })), 0.09, at.on ? (p.second ? b! : a!) : null, 0.03));
    w.stream('core');
  },
  /** Square of LED cabinets. */
  (w, f, at, _, r) => {
    const { s, m } = square(at);
    const film = filmAt(f.c.cx + 2, f.c.cz + 2);
    metal(w, f.k).box(at.x - s, m - s, at.z, at.x + s, m + s, at.z + 0.2, 'k');
    w.surface(Mat.screen, at.on ? 0xffffff : 0x202224, { glow: at.on ? 0.4 : 0, seed: screenSeed(film, r(4)) }).rect(at.x - s + 0.06, m - s + 0.06, at.x + s - 0.06, m + s - 0.06, at.z + 0.204, [0, 0, 1, 1]);
    if (at.on) face(w, at.x - s, m - s, at.x + s, m + s, at.z + 0.24, screenLight(film), 0.4, 0.25, { shadow: 0.5 });
  },
  /** Painted on a board under swan-neck lamps. */
  (w, f, at, emblem, r) => {
    const high = at.y1 - at.y0 - 0.5;
    const [y1, half, z] = [at.y0 + high, Math.min(at.wide / 2, high * 0.75), at.z + 0.102];
    board(w, f, at.x - half, at.y0, at.x + half, y1, at.z, oneOf(PAINTS, r(43)));
    const { on } = square({ ...at, y1, wide: half * 2 }, 0.72);
    for (const p of emblem) flat(w.surface(Mat.chippedPaint, shade(p.second ? oneOf(PAINTS, r(44)) : 0xcfc6b0, p.second ? 0.35 : p.tone * 0.5 - 0.5), { wear: 0.8 }), p, z, on);
    w.decal('rust', at.x - half, at.y0, at.x - half + 0.8, y1, z + 0.004, { seed: r(5) }).decal('leak', at.x, at.y0, at.x + half, y1, z + 0.004, { seed: r(6), opacity: 0.7 });
    if (!at.on) return;
    for (const x of [at.x - half * 0.55, at.x + half * 0.55]) {
      swanNeck(w, x, y1 + 0.08, at.z, 0.7);
      w.stream('core').light('spot', x, y1 + 0.02, at.z + 0.7, { color: 0xffd8a8, power: 420, angle: 1.05, w: 0.12, shadow: 0.5, range: 9, dir: [0, -1, -0.45] });
    }
  },
  /** Cut from steel, with light behind it. */
  (w, _, at, emblem, r) => {
    const { s, on } = square(at, 0.86);
    halo(w, at, s, Math.min(at.wide / 2, s * 1.4), shade(oneOf(COLORS, r(40))[1], -0.3));
    dark(w);
    for (const p of emblem) {
      sides(w, p, at.z + 0.22, at.z + 0.3, on);
      flat(w, p, at.z + 0.3, on);
    }
  },
  /** The firm's initial in light bulbs, some of them gone. */
  (w, f, at, _, r) => {
    const tall = Math.min(at.y1 - at.y0, 3.2);
    const ch = nameOf(f.d.b)[0]!;
    const left = at.x - lineWidth(ch, tall, 'poster') / 2;
    rails(w, at, tall * 0.35, at.y0 + tall * 0.2, at.y0 + tall * 0.8);
    letterFace(w.surface(Mat.chippedPaint, oneOf(PAINTS, r(43)), { wear: 0.6 }), 'poster', ch, left, at.y0, tall, at.z + 0.2);
    letterRim(dark(w), 'poster', ch, left, at.y0, tall, at.z + 0.08, at.z + 0.27, true);
    let count = 0;
    for (const line of letterEdges('poster', ch, left, at.y0, tall, 0.12)) {
      let along = 0;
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
    }
  },
  /** The name on the edge of the roof, propped from behind. */
  (w, f, at, _, r) => {
    const [y, tall, z] = [at.top + 0.3, 1.5, -0.12];
    name(w, f, at, y, tall, z, oneOf(COLORS, r(40))[1], true);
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
];

const BUILD: Landmark = { name: 'logo build', kinds: BUILDS.length, lots: true, always: true };
const EMBLEM: Landmark = { name: 'logo emblem', kinds: EMBLEMS.length, lots: true, always: true };

/** The owner's sign: neither its build nor its emblem has its like nearby. */
export function logo(w: MeshWriter, f: Front, at: Place): void {
  const { town, cell } = f.c;
  const r = (salt: number) => hash(f.d.b.id, salt, 720);
  BUILDS[landmarkAt(town.grid, cell, BUILD)]!(w, f, at, EMBLEMS[landmarkAt(town.grid, cell, EMBLEM)]!(r), r);
}
