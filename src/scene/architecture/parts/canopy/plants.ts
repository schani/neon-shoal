import { type LeafKind, leafSeed, Mat, type MeshWriter } from '../../../../engine';
import { hash } from '../../../../model';

/**
 * Plants put together from scanned leaf cards. Each grows from (x, y, z) in the writer's current frame, is stable for a
 * given `seed` (any number) and scales with `size` (1 = the natural size noted). Leaves go to 'foliage', stems and pots
 * to 'detail'; the writer is left on 'detail'.
 */

export const GREENS = [0x69944f, 0x74944f, 0x5a8954, 0x728c4f, 0x518157, 0x6d9255] as const;
export const BLOOMS = [0xa85c78, 0xb98f5c, 0xb5abae, 0x8a7299, 0xa35a4e, 0x9c9dab] as const;
const BARK = 0x6a5c50;

/** How far v has come from a to b, 0..1. */
const between = (a: number, b: number, v: number): number => Math.max(0, Math.min(1, (v - a) / (b - a)));
const r = (seed: number, k: number): number => hash(Math.round(seed * 8191) | 0, k, 41);
const pick = <T>(xs: readonly T[], t: number): T => xs[Math.floor(t * xs.length) % xs.length]!;
export const green = (seed: number): number => pick(GREENS, r(seed, 90));

/** Species on the leaf cards, by kind. */
export const HAND = 0;
export const BUSH = 1;
export const CREEPER = 2;
export const FERN = 0;
export const PALM = 1;
export const BROAD = 2;
export const HEART = 0;
export const LOBED = 1;
export const FLOWERING = 2;

export function leafSurface(w: MeshWriter, kind: LeafKind, seed: number, color: number, glow = 0): void {
  w.surface(Mat.leaf, color, { seed: leafSeed(kind, seed - Math.floor(seed)), glow });
}
/** One species of a kind, with `seed` varying its colour. */
const species = (n: number, seed: number): number => (n + 0.04 + 0.9 * (seed - Math.floor(seed))) / 3;

/**
 * One leaf card: stem edge centred on (x, y, z), leaning `lean` radians from vertical towards `yaw`.
 * Normals point away from the plant's middle and up, so clumps shade as soft volumes.
 */
export function leafCard(w: MeshWriter, x: number, y: number, z: number, yaw: number, lean: number, wide: number, tall: number): void {
  const dx = Math.sin(yaw);
  const dz = Math.cos(yaw);
  const s = Math.sin(lean) * tall;
  const h = Math.cos(lean) * tall;
  const rx = (dz * wide) / 2;
  const rz = (-dx * wide) / 2;
  const nx = dx * 0.55;
  const nz = dz * 0.55;
  const i = w.vertex(x - rx, y, z - rz, nx - rx * 0.3, 0.75, nz - rz * 0.3, 0, 0);
  w.vertex(x + rx, y, z + rz, nx + rx * 0.3, 0.75, nz + rz * 0.3, 1, 0);
  w.vertex(x + rx + dx * s, y + h, z + rz + dz * s, nx, 0.83, nz, 1, 1);
  w.vertex(x - rx + dx * s, y + h, z - rz + dz * s, nx, 0.83, nz, 0, 1);
  w.tri(i, i + 1, i + 2);
  w.tri(i, i + 2, i + 3);
}

/** Tuft of blades, 0.5 m. 6 triangles. */
export function grassTuft(w: MeshWriter, x: number, y: number, z: number, seed: number, size = 1, color = green(seed)): void {
  w.stream('foliage');
  leafSurface(w, 'grass', r(seed, 1), color);
  const a = r(seed, 2) * 3;
  for (let i = 0; i < 3; i++) leafCard(w, x, y - 0.03, z, a + i * 1.05 + (i & 1) * Math.PI, 0.2, 0.62 * size, (0.42 + 0.25 * r(seed, i + 3)) * size);
  w.stream('detail');
}

/** Ragged shrub, 0.9 m across. 16 triangles. */
export function bush(w: MeshWriter, x: number, y: number, z: number, seed: number, size = 1, color = green(seed)): void {
  w.stream('foliage');
  leafSurface(w, 'cluster', species(r(seed, 1) < 0.45 ? HAND : BUSH, r(seed, 9)), color);
  const a = r(seed, 2) * 6.3;
  for (let i = 0; i < 6; i++) {
    const yaw = a + i * 1.047 + r(seed, i + 20) * 0.5;
    const s = size * (0.62 + 0.36 * r(seed, i + 3));
    leafCard(w, x - Math.sin(yaw) * 0.08 * size, y - 0.05 * size, z - Math.cos(yaw) * 0.08 * size, yaw, 0.2 + 0.75 * r(seed, i + 12), s, s);
  }
  for (let i = 0; i < 2; i++) leafCard(w, x - Math.sin(a + i * 3) * 0.32 * size, y + (0.35 + 0.16 * i) * size, z - Math.cos(a + i * 3) * 0.32 * size, a + i * 3, 1.25, 0.75 * size, 0.72 * size);
  w.stream('detail');
}

/** Arching fronds, 1.1 m across. 54 triangles. */
export function fern(w: MeshWriter, x: number, y: number, z: number, seed: number, size = 1, color = green(seed)): void {
  w.stream('foliage');
  const a = r(seed, 2) * 6.3;
  for (let i = 0; i < 9; i++) {
    leafSurface(w, 'frond', species(FERN, r(seed, i + 10)), color);
    const young = i % 3 === 2;
    frond(w, x, y, z, a + i * 0.698 + r(seed, i) * 0.5, (young ? 0.5 : 0.75) * size, 0.27 * size, young ? 1.1 : 0.55 + 0.4 * r(seed, i + 30), 3);
  }
  w.stream('detail');
}

/** Bent leaf: rises, then droops. `fold` lifts its two halves into a V. */
export function frond(w: MeshWriter, x: number, y: number, z: number, yaw: number, long: number, wide: number, rise: number, segs = 2, fold = 0): void {
  const dx = Math.sin(yaw);
  const dz = Math.cos(yaw);
  const [c, s] = [Math.cos(fold) * wide * 0.5, Math.sin(fold) * wide * 0.5];
  const halves = fold ? [-1, 1] : [0];
  for (const half of halves) {
    let i = 0;
    for (let k = 0; k <= segs; k++) {
      const t = k / segs;
      const d = long * (0.03 + 0.92 * t * (1 - 0.12 * t));
      const h = long * (rise * 1.7 * t - (0.75 + rise * 0.9) * t * t);
      const [px, pz] = [x + dx * d, z + dz * d];
      const slope = (0.75 + rise * 0.9) * 2 * t - rise * 1.7;
      const nx = dx * slope * 0.6;
      const nz = dz * slope * 0.6;
      const put = (side: number): number => {
        const f = half ? -half * 0.6 * Math.sin(fold) : side * 0.25;
        return w.vertex(px + dz * c * side, y + h + (half ? Math.abs(side) * s : 0), pz - dx * c * side, nx + dz * f, 0.85, nz - dx * f, 0.5 + side / 2, t);
      };
      const n = put(half > 0 ? 0 : -1);
      put(half < 0 ? 0 : 1);
      if (k) {
        w.tri(i, n + 1, i + 1);
        w.tri(i, n, n + 1);
      }
      i = n;
    }
  }
}

/** Clump of a flowering creeper or weed, 0.5 m. 6 triangles. */
export function flower(w: MeshWriter, x: number, y: number, z: number, seed: number, size = 1, color: number = pick(BLOOMS, r(seed, 91))): void {
  w.stream('foliage');
  leafSurface(w, 'blossom', species(FLOWERING, r(seed, 1)), color);
  const a = r(seed, 2) * 3;
  for (let i = 0; i < 3; i++) leafCard(w, x, y - 0.04, z, a + i * 2.1, 0.35, 0.55 * size, 0.55 * size);
  w.stream('detail');
}

/**
 * Creepers hanging across x..x+width from a line at y, in front of the plane z. Strands differ in length up to `drop`;
 * long ones are several cards, each behind the tips of the one above. About 10 triangles per 0.5 m.
 */
export function vineCurtain(w: MeshWriter, x: number, y: number, z: number, width: number, drop: number, seed: number, color = green(seed), kind: number = r(seed, 95) < 0.6 ? HEART : LOBED): void {
  w.stream('foliage');
  const n = Math.max(1, Math.round(width / 0.42));
  const s = width / n;
  for (let i = 0; i < n; i++) {
    const wave = 0.55 + 0.45 * Math.sin(seed * 9 + i * 1.1);
    const len = Math.max(0.35, drop * wave * (0.45 + 0.55 * r(seed, i * 3)));
    if (r(seed, i * 3 + 1) < 0.14) continue;
    const cx = x + s * (i + 0.5) + (r(seed, i * 3 + 5) - 0.5) * 0.12;
    const half = Math.min(0.42, 0.2 + len * 0.16);
    const out = 0.04 + 0.14 * r(seed, i * 3 + 7);
    const long = Math.min(len, half * 2.4);
    const cards = 1 + Math.ceil((len - long) / (long * 0.6));
    for (let p = 0; p < cards; p++) {
      leafSurface(w, 'blossom', species(kind, r(seed, i * 3 + 2 + p * 31)), lit(color, 0.55 + 0.6 * r(seed, i * 3 + 4)));
      const y0 = p && ((len - long) * p) / (cards - 1);
      const bow = (d: number): number => z + 0.01 + out * (d / len) * (1.6 - d / len) - 0.012 * p;
      const [z0, z1] = [bow(y0), bow(y0 + long)];
      const [px, side] = [cx + (p && (r(seed, i * 3 + p * 17) - 0.5) * 0.2), p & 1 ? -1 : 1];
      const lean = (r(seed, i * 3 + p * 13 + 8) - 0.5) * 0.7;
      const k = w.vertex(px + half, y - y0, z0, 0.35 + lean, 0.4, 0.85, 0.5 - side / 2, 0);
      w.vertex(px - half, y - y0, z0, -0.35 + lean, 0.4, 0.85, 0.5 + side / 2, 0);
      w.vertex(px - half, y - y0 - long, z1, -0.35 + lean, 0.1, 0.94, 0.5 + side / 2, 1);
      w.vertex(px + half, y - y0 - long, z1, 0.35 + lean, 0.1, 0.94, 0.5 - side / 2, 1);
      w.tri(k, k + 1, k + 2);
      w.tri(k, k + 2, k + 3);
    }
  }
  w.stream('detail');
}

/** Creepers let down from a ledge x0..x1 at height y: long in one or two places, up to `drop`, and short or missing between them. */
export function cascade(w: MeshWriter, x0: number, x1: number, y: number, z: number, drop: number, seed: number, color = green(seed)): void {
  const step = 0.45;
  const n = Math.max(1, Math.round((x1 - x0) / step));
  const kind = r(seed, 96) < 0.6 ? HEART : LOBED;
  const wave = 1.1 + 1.5 * r(seed, 97);
  for (let i = 0; i < n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    const v = 0.5 + 0.5 * Math.sin((x - x0) * wave + seed * 30);
    if (v > 0.18) vineCurtain(w, x, y, z, (x1 - x0) / n, 0.3 + drop * v * v * v, seed + i * 0.17, color, kind);
  }
}

/** A colour `by` times as bright. */
const lit = (color: number, by: number): number => [16, 8, 0].reduce((c, s) => c | (Math.max(0, Math.min(255, Math.round(((color >> s) & 255) * by))) << s), 0);

/** A green towards yellow (t > 0) or blue (t < 0). */
const tinge = (color: number, t: number): number => {
  const part = (shift: number, by: number) => Math.max(0, Math.min(255, Math.round(((color >> shift) & 255) * by))) << shift;
  return part(16, 1 + 0.5 * t) | part(8, 1) | part(0, 1 - 0.5 * t);
};

type Vec = readonly [number, number, number];
/**
 * Leaf card in front of a wall, |s| across, mirrored where s < 0 and turned by `a`, lying on a slope of (gx, gy) metres outwards per metre
 * along x and y. With `strip` it is that share of the card's width, |s| across and `tall` long.
 */
function coatCard(w: MeshWriter, x: number, y: number, z: number, a: number, s: number, gx: number, gy: number, lift: number, tall = Math.abs(s), strip: readonly [number, number] = [0, 1]): void {
  const [c, d] = [Math.cos(a), Math.sin(a)];
  const [u0, u1] = s < 0 ? [strip[1], strip[0]] : strip;
  // Leaves turn to the light, whatever the slope they grow on.
  const l = Math.hypot(gx / 2, gy / 2, 1);
  const n: Vec = [-gx / 2 / l, (0.2 - gy / 2) / l, 1 / l];
  const flat = 1 / Math.hypot(gx, gy, 1);
  const put = (across: number, up: number) => {
    const [p, q] = [(across - 0.5) * Math.abs(s), (up - 0.5) * tall];
    const [dx, dy] = [(c * p - d * q) * flat, (d * p + c * q) * flat];
    return w.vertex(x + dx, y + dy, Math.max(0.01, z + gx * dx + gy * dy + lift * (up - 0.5)), ...n, u0 + (u1 - u0) * across, up);
  };
  const k = put(0, 0);
  put(1, 0);
  put(1, 1);
  put(0, 1);
  w.tri(k, k + 1, k + 2);
  w.tri(k, k + 2, k + 3);
}

/** What grows on a wall, in the wall's own metres. */
export interface Coat {
  /** 0 at the outline of the mass and beyond, 1 where it is thickest. */
  cover(x: number, y: number): number;
  /** 0 alive, 1 long dead: bare stems with a few dry leaves. */
  dead(x: number, y: number): number;
  /** Smooth 0..1 swelling of the mass, continuous round corners. */
  swell(x: number, y: number): number;
  /** Depth of what it grows over. */
  front(x: number, y: number): number;
  /** Cut back round these. */
  clear: readonly { x0: number; x1: number; y0: number; y1: number }[];
}

const DRY = 0x7d6a44;
const TURNED = 0x8f8a45;
/** Leaves in a mass are darker than one alone: most of the light that gets in stays there. */
const MASSED = 0.8;
/** Metres between the plants of a coat. */
const STEP = 0.38;
/**
 * Creepers over the part of a wall, `wide` × `high`, that they cover: loose sprays with the wall between their leaves, from 3 cm off it to
 * 40 cm where the mass swells, runners up to 2 m past the outline, ends hanging from the underside, and bare stems where a stretch has died.
 * `hue` picks the species. 2 triangles a plant.
 */
export function creeper(w: MeshWriter, wide: number, high: number, coat: Coat, seed: number, hue: number): void {
  const { cover, dead, swell, front, clear } = coat;
  const color = green(hue);
  const kind = r(hue, 82) < 0.55 ? LOBED : HEART;
  const thick = (x: number, y: number): number => Math.min(1, cover(x, y) * 2) * (0.03 + 0.37 * between(0.27, 0.8, swell(x, y)) ** 1.4);
  const [nx, ny] = [Math.max(1, Math.round(wide / STEP)), Math.max(1, Math.round(high / STEP))];
  w.stream('foliage');
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const q = (n: number) => r(seed, (j * nx + i) * 16 + n);
      const [x, y] = [((i + 0.1 + 0.8 * q(0)) * wide) / nx, ((j + 0.1 + 0.8 * q(1)) * high) / ny];
      const v = cover(x, y);
      if (v <= 0.02) continue;
      let room = 1;
      for (const o of clear) room = Math.min(room, Math.max(o.x0 - x, x - o.x1, o.y0 - y, y - o.y1));
      if (room < 0.1) continue;
      const [z, t] = [front(x, y), thick(x, y)];
      const dry = dead(x, y) > q(3);
      // Between the swellings it has gaps, with the wall and its stems in them.
      const gap = q(2) > Math.min(0.92, 0.4 + 2.4 * v) * (0.15 + 0.85 * between(0.3, 0.42, swell(x, y)));
      const a = (q(4) - 0.5) * 1.6;
      if (dry || (gap && v > 0.15 && q(12) < 0.25)) {
        const long = 0.45 + 0.5 * q(5);
        w.stream('detail').surface(Mat.bark, BARK, { wear: 0.8 });
        limb(w, [[x, y, z + 0.02], [x + Math.sin(a) * long, Math.min(high, y + Math.cos(a) * long), z + 0.05 + 0.05 * q(6)]], 0.015, 0.009, 3);
        w.stream('foliage');
      }
      if (gap) continue;
      if (dry) {
        if (q(7) > 0.3) continue;
        leafSurface(w, 'blossom', species(kind, q(8)), lit(DRY, 0.6 + 0.6 * q(5)));
        coatCard(w, x, y, z + 0.06, Math.PI + a, Math.min(0.26, room * 2), 0, 0, 0.1);
        continue;
      }
      const [gx, gy] = [(thick(x + 0.2, y) - t) / 0.2, (thick(x, y + 0.25) - t) / 0.25].map((g) => Math.max(-1.2, Math.min(1.2, g))) as [number, number];
      // The top of a swelling is in the light, its underside in its own shadow; a plant is its own shade of green, and here and there one has turned.
      const bright = MASSED * Math.max(0.6, Math.min(1.1, 0.9 - 0.3 * gy + 0.6 * (t - 0.12))) * (0.72 + 0.56 * q(9));
      const own = q(10) < 0.04 + 0.2 * Math.max(0, 0.25 - v) ? lit(TURNED, bright) : lit(tinge(color, q(11) - 0.5), bright);
      leafSurface(w, 'cluster', species(CREEPER, q(8)), own);
      const size = Math.min(0.7 + 0.4 * q(5), 0.3 + room * 1.5);
      // Sprays look every way, the more the further they stand out; some show their face only to who looks along the wall.
      const loose = t > 0.08 && q(15) < 0.28 ? 2 : Math.min(0.75, 0.12 + 3 * t);
      coatCard(w, x, y, z + 0.03 + t + 0.1 * (q(4) - 0.5) * Math.min(1, t * 8), Math.PI + (q(6) - 0.5) * 1.3, q(7) < 0.5 ? -size : size, gx + loose * (q(13) < 0.5 ? -1 : 1) * (0.5 + 0.5 * q(14)), gy + loose * (q(3) - 0.7), 0.05);
      if (v > 0.3 || q(12) > 0.6) continue;
      const [ex, ey] = [cover(x - 0.2, y) - cover(x + 0.2, y), cover(x, y - 0.2) - cover(x, y + 0.2)];
      const free = y > 0.5 && ey < 0 && cover(x, y - 0.55) <= 0.02;
      // A runner heads away from the mass and up; it hangs where it has nothing left to hold on to.
      const way = free ? Math.PI : Math.atan2(-ex, Math.max(ey, 0) + 0.35 * Math.hypot(ex, ey)) + (q(13) - 0.5) * 0.7;
      let long = free ? 0.5 + 0.9 * q(3) * q(3) : 0.5 + 1.5 * q(14) * q(14);
      const [ux, uy] = [-Math.sin(way), Math.cos(way)];
      if (!free) long = Math.min(long, ux > 0.05 ? (wide - x) / ux : ux < -0.05 ? -x / ux : long, uy > 0.05 ? (high - y) / uy : long);
      const met = [0.35, 0.7, 1].some((f) => {
        const [px, py] = [x + ux * long * f, y + uy * long * f];
        return clear.some((o) => px > o.x0 - 0.15 && px < o.x1 + 0.15 && py > o.y0 - 0.1 && py < o.y1 + 0.1) || (!free && Math.abs(front(px, py) - z) > 0.05);
      });
      if (long < 0.4 || met) continue;
      leafSurface(w, 'blossom', species(kind, q(1)), lit(own, free ? 1.1 : 1.25));
      if (free) coatCard(w, x, y - long / 2, z + 0.06 + t * 0.7, way, long, 0, -0.12, 0);
      else {
        const parts = Math.ceil(long);
        const each = long / (1 + 0.7 * (parts - 1));
        for (let p = 0; p < parts; p++) coatCard(w, x + ux * each * (0.5 + 0.7 * p), y + uy * each * (0.5 + 0.7 * p), z + 0.04 + 0.03 * p, way + 0.3 * (q(15) - 0.5) * p, 0.12 + 0.2 * each, 0, 0, 0.04, each, (q(15) < 0.5) === !p ? [0.1, 0.4] : [0.58, 0.9]);
      }
    }
  w.stream('detail');
}

/** Creeper on something small, x0..x1 × y0..y1 at depth z, thickest at one end of its foot. */
export function ivyPatch(w: MeshWriter, x0: number, y0: number, x1: number, y1: number, z: number, seed: number): void {
  const [wide, high] = [x1 - x0, y1 - y0];
  const root = wide * r(seed, 80);
  w.push().translate(x0, y0, z);
  creeper(w, wide, high, { cover: (x, y) => 1 - Math.abs(x - root) / wide - (0.6 * y) / high, dead: () => 0, swell: (x, y) => 0.5 + 0.5 * Math.sin(x * 4 + y * 3 + seed * 20), front: () => 0, clear: [] }, seed, seed);
  w.pop();
}

/** Woody stem up a wall `high` metres tall. `at` gives its place along the wall and its radius at a height, or null above its end. */
export function stem(w: MeshWriter, at: (y: number) => readonly [number, number] | null, high: number, front: (x: number, y: number) => number): void {
  const pts: [number, number, number][] = [];
  let [r0, r1] = [0, 0];
  for (let i = 0; i <= 5; i++) {
    const y = (high * i) / 5;
    const p = at(y);
    if (!p) break;
    pts.push([p[0], y, front(p[0], y)]);
    if (!i) r0 = p[1];
    r1 = p[1];
  }
  if (pts.length > 1) limb(w.stream('detail').surface(Mat.bark, BARK, { wear: 0.7 }), pts, r0, r1, 5);
}

/** Weeds and creepers over the ground of x0..x1, z0..z1 in drifts, low and ragged. 2 triangles a patch, 3 patches a square metre. */
export function overgrow(w: MeshWriter, x0: number, z0: number, x1: number, z1: number, y: number, seed: number): void {
  w.stream('foliage');
  const color = green(seed);
  const n = Math.round((x1 - x0) * (z1 - z0) * 3);
  for (let i = 0; i < n; i++) {
    const [x, z] = [x0 + (x1 - x0) * r(seed, i * 5), z0 + (z1 - z0) * r(seed, i * 5 + 1)];
    if (Math.sin(x * 1.3 + seed * 9) * Math.sin(z * 1.5 + seed * 5) < -0.1) continue;
    const q = r(seed, i * 5 + 3);
    leafSurface(w, 'cluster', species(q < 0.55 ? BUSH : HAND, r(seed, i * 5 + 2)), lit(color, 0.6 + 0.5 * r(seed, i * 5 + 4)));
    const s = 0.35 + 0.4 * q;
    const a = r(seed, i * 5 + 4) * 6.3;
    leafCard(w, x - Math.sin(a) * s * 0.4, y - 0.03, z - Math.cos(a) * s * 0.4, a, 0.7 + 0.5 * r(seed, i * 5 + 2), s, s);
  }
  w.stream('detail');
}

/** Round, bending limb through its points. 2 × seg triangles a joint. */
export function limb(w: MeshWriter, pts: readonly (readonly [number, number, number])[], r0: number, r1: number, seg: number): void {
  const base = w.count;
  let along = 0;
  pts.forEach((p, k) => {
    const t = k / (pts.length - 1);
    const rad = r0 + (r1 - r0) * t;
    if (k) along += Math.hypot(p[0] - pts[k - 1]![0], p[1] - pts[k - 1]![1], p[2] - pts[k - 1]![2]);
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      w.vertex(p[0] + c * rad, p[1], p[2] + s * rad, c, 0.1, s, a * r0, along);
    }
  });
  for (let k = 0; k + 1 < pts.length; k++)
    for (let i = 0; i < seg; i++) {
      const a = base + k * (seg + 1) + i;
      const b = a + seg + 1;
      w.tri(a, b, b + 1);
      w.tri(a, b + 1, a + 1);
    }
}

/** Bent, tapering trunk; returns its top. */
export function trunk(w: MeshWriter, x: number, y: number, z: number, h: number, r0: number, bend: number, yaw: number, color = BARK): [number, number, number] {
  w.stream('detail').surface(Mat.bark, color, { wear: 0.6 });
  const dx = Math.sin(yaw) * bend;
  const dz = Math.cos(yaw) * bend;
  limb(w, [0, 0.12, 0.5, 1].map((t) => [x + dx * t * t, y + h * t, z + dz * t * t] as const), r0 * 1.25, r0 * 0.6, 7);
  return [x + dx, y + h, z + dz];
}

/** Mass of foliage built of loose clumps with gaps between them, `r0` in radius. 6 triangles per clump. */
export function crown(w: MeshWriter, x: number, y: number, z: number, r0: number, tall: number, seed: number, clumps: number, color = green(seed), bloom = 0): void {
  w.stream('foliage');
  const s = Math.min(0.95, r0 * 0.85);
  const kind = r(seed, 60) < 0.5 ? BUSH : HAND;
  for (let i = 0; i < clumps; i++) {
    // Golden-angle spiral over a dome.
    const t = (i + 0.5) / clumps;
    const a = seed * 40 + i * 2.4;
    const d = r0 * (0.45 + 0.5 * r(seed, i + 70)) * Math.sqrt(1 - t * t * 0.85);
    const px = x + Math.sin(a) * d;
    const pz = z + Math.cos(a) * d;
    const py = y + tall * t - s * 0.35;
    const petals = bloom && r(seed, i + 50) < 0.5;
    leafSurface(w, petals ? 'blossom' : 'cluster', petals ? species(FLOWERING, r(seed, i + 9)) : species(kind, r(seed, i + 9)), petals ? bloom : color);
    const q = s * (0.75 + 0.5 * r(seed, i + 30));
    leafCard(w, px - Math.sin(a) * 0.3 * q, py, pz - Math.cos(a) * 0.3 * q, a, 0.45 + 0.6 * t, q, q);
    leafCard(w, px, py - 0.05, pz, a + 1.5, 0.2, q, q);
    leafCard(w, px - Math.sin(a) * 0.45 * q, py + 0.5 * q, pz - Math.cos(a) * 0.45 * q, a + 0.7, 1.3, q, q);
  }
  w.stream('detail');
}

/** Broadleaf tree, 3 m tall with a 2.4 m crown. About 190 triangles; blossoming when `bloom` is given. */
export function smallTree(w: MeshWriter, x: number, y: number, z: number, seed: number, size = 1, color = green(seed), bloom = 0): void {
  const [tx, ty, tz] = trunk(w, x, y, z, 1.35 * size, 0.075 * size, 0.3 * size, r(seed, 1) * 6.3);
  for (let i = 0; i < 3; i++) {
    const a = r(seed, 2) * 6.3 + i * 2.1;
    const [dx, dz] = [Math.sin(a) * 0.6 * size, Math.cos(a) * 0.6 * size];
    limb(w, [[tx, ty - 0.1 * size, tz], [tx + dx * 0.5, ty + 0.35 * size, tz + dz * 0.5], [tx + dx, ty + 0.75 * size, tz + dz]], 0.04 * size, 0.015 * size, 5);
  }
  crown(w, tx, ty, tz, 1.15 * size, 1.15 * size, seed, 14, color, bloom);
}

const TREES = [['tree_broad', 5], ['tree_slender', 4.55], ['tree_broad', 5], ['tree_gnarled', 3.4]] as const;
/** Scanned tree, `tall` metres high. */
export function tree(w: MeshWriter, x: number, y: number, z: number, tall: number, seed: number): void {
  const [name, h] = pick(TREES, r(seed, 1));
  w.prop(name, x, y, z, { yaw: r(seed, 2) * 6.3, scale: tall / h, seed: r(seed, 3) });
}

/** Coconut palm, 6 m tall, with a skirt of dead fronds. About 330 triangles. */
export function palm(w: MeshWriter, x: number, y: number, z: number, seed: number, size = 1, color = 0x758a50): void {
  const h = (4.6 + 1.9 * r(seed, 1)) * size;
  const yaw = r(seed, 2) * 6.3;
  const bend = (0.3 + 0.9 * r(seed, 4)) * size;
  const at = (t: number): readonly [number, number, number] => [x + Math.sin(yaw) * bend * t * t, y + h * t, z + Math.cos(yaw) * bend * t * t];
  w.stream('detail').surface(Mat.bark, 0x8f8576, { wear: 0.5 });
  limb(w, [at(0), at(0.06), at(0.35), at(0.7), at(1)], 0.17 * size, 0.09 * size, 8);
  const [tx, ty, tz] = at(1);
  w.surface(Mat.bark, 0x7d6a4c).cylinder(tx, ty - 0.35 * size, tz, ty + 0.12 * size, 0.1 * size, 0.15 * size, 7, 'none');
  w.stream('foliage');
  const n = 15;
  for (let i = 0; i < n; i++) {
    const t = i / n;
    leafSurface(w, 'frond', species(PALM, r(seed, i + 40)), color);
    frond(w, tx, ty, tz, yaw + i * 2.4, (2.35 - 0.55 * t + 0.3 * r(seed, i + 20)) * size, 0.72 * size, 0.12 + 1.05 * t + 0.2 * r(seed, i + 30), 4, 0.5);
  }
  for (let i = 0; i < 4; i++) {
    leafSurface(w, 'frond', species(PALM, 0.99), 0x9a7a48);
    const a = yaw + 1 + i * 1.7;
    frond(w, tx + Math.sin(a) * 0.08, ty - 0.15 * size, tz + Math.cos(a) * 0.08, a, (1.2 + 0.5 * r(seed, i + 60)) * size, 0.42 * size, -0.55, 2);
  }
  w.stream('detail');
}

/** Cloud-pruned miniature in its own tray, 0.7 m. */
export function bonsai(w: MeshWriter, x: number, y: number, z: number, seed: number, size = 1, color = 0x4f6f48): void {
  w.stream('detail').surface(Mat.tile, 0x3a4a50, { wear: 0.4 }).box(x - 0.28 * size, y, z - 0.18 * size, x + 0.28 * size, y + 0.13 * size, z + 0.18 * size, 'b');
  const yaw = r(seed, 1) * 6.3;
  const [tx, ty, tz] = trunk(w, x, y + 0.1 * size, z, 0.42 * size, 0.045 * size, 0.2 * size, yaw);
  w.stream('foliage');
  leafSurface(w, 'cluster', species(BUSH, r(seed, 2)), color);
  for (let i = 0; i < 3; i++) {
    const s = (0.55 - 0.1 * i) * size;
    const a = yaw + i * 2.4;
    for (const t of [0, 1.57]) leafCard(w, tx + Math.sin(a) * 0.12 * size - Math.sin(a + t) * s * 0.5, ty + (i * 0.13 - 0.14) * size, tz + Math.cos(a) * 0.12 * size - Math.cos(a + t) * s * 0.5, a + t, 1.42, s, s);
  }
  w.stream('detail');
}

/** Clay pot, rim at y + 0.42 × size. */
export function pot(w: MeshWriter, x: number, y: number, z: number, size = 1, color = 0x8a5f48): void {
  w.stream('detail').surface(Mat.stucco, color, { wear: 0.7 }).cylinder(x, y, z, y + 0.36 * size, 0.17 * size, 0.24 * size, 10, 'none').cylinder(x, y + 0.36 * size, z, y + 0.42 * size, 0.265 * size, 0.265 * size, 10, 'none');
  w.surface(Mat.soil, 0x4a3a2c).cylinder(x, y + 0.3 * size, z, y + 0.37 * size, 0.24 * size, 0.24 * size, 8, 'top');
}

/** Mixed growth along x0..x1 on a ledge at height y, depth z: thick in some places, bare in others. About 30 triangles per metre. */
export function hedgeRow(w: MeshWriter, x0: number, x1: number, y: number, z: number, seed: number, size = 1, bloom = 0.035): void {
  const n = Math.max(1, Math.round((x1 - x0) / (0.42 * size)));
  for (let i = 0; i < n; i++) {
    const thick = 0.5 + 0.5 * Math.sin(seed * 11 + i * 0.9);
    const s = r(seed, i + 40);
    if (r(seed, i + 100) > 0.45 + 0.6 * thick) continue;
    const x = x0 + ((x1 - x0) * (i + 0.5)) / n;
    const zz = z + (r(seed, i + 60) - 0.5) * 0.12;
    const k = size * (0.6 + 0.6 * thick);
    if (s < bloom) flower(w, x, y, zz, seed + i * 0.13, k);
    else if (s < 0.4) grassTuft(w, x, y, zz, seed + i * 0.13, k);
    else if (s < 0.68) fern(w, x, y, zz, seed + i * 0.13, k * 0.75);
    else bush(w, x, y, zz, seed + i * 0.13, k * 0.72);
  }
}

/**
 * Cable from a to b that a creeper has taken over: leaves along it, strands of any length below, stretches of it still bare.
 * About 40 triangles a metre.
 */
export function garland(w: MeshWriter, a: Vec, b: Vec, sag: number, seed: number, lush: number): void {
  const at = (t: number): Vec => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
  w.stream('detail').surface(Mat.rubber, 0x1b1b18).tube(Array.from({ length: 9 }, (_, i) => at(i / 8)), 0.01, 3);
  const n = Math.max(3, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / 0.32));
  const color = green(seed);
  const along = Math.atan2(a[2] - b[2], b[0] - a[0]);
  for (let i = 0; i < n; i++) {
    const cover = Math.max(0, 0.35 + 0.65 * Math.sin(seed * 7 + i * 0.42) + 0.5 * (lush - 0.6));
    if (cover < 0.08) continue;
    const [x, y, z] = at((i + 0.5) / n);
    w.push().translate(x, y, z).rotate('y', along + (i & 1 ? Math.PI : 0));
    if (r(seed, i + 200) < 0.55) vineCurtain(w, -0.2, 0.05, 0, 0.42, 0.3 + 1.5 * cover * lush * r(seed, i + 240), seed + i * 0.21, color);
    w.stream('foliage');
    leafSurface(w, 'cluster', species(BUSH, r(seed, i + 280)), lit(color, 0.95));
    for (const side of [0, 2.1, 4.2]) leafCard(w, 0, -0.05, 0, side + 2 * r(seed, i + 320), 0.3 + 1.7 * r(seed, i * 3 + 360 + side), 0.4 + 0.25 * cover, 0.26 + 0.2 * cover);
    w.pop().stream('detail');
  }
}
