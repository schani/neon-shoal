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
  leafSurface(w, 'cluster', species(r(seed, 1) < 0.35 ? HAND : r(seed, 1) < 0.75 ? BUSH : CREEPER, r(seed, 9)), color);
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
      leafSurface(w, 'blossom', species(kind, r(seed, i * 3 + 2 + p * 31)), color);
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

/** One creeper card pressed against a wall, its strands hanging at angle `a` from straight down. */
function ivyCard(w: MeshWriter, x: number, y: number, z: number, lift: number, a: number, s: number): void {
  const [c, d] = [Math.cos(a) * s * 0.6, Math.sin(a) * s * 0.6];
  const k = w.vertex(x - c + d, y - d - c, z, -0.35, -0.1, 0.9, 0, 0);
  w.vertex(x + c + d, y + d - c, z, 0.35, -0.1, 0.9, 1, 0);
  w.vertex(x + c - d, y + d + c, z + lift, 0.35, 0.5, 0.8, 1, 1);
  w.vertex(x - c - d, y - d + c, z + lift, -0.35, 0.5, 0.8, 0, 1);
  w.tri(k, k + 1, k + 2);
  w.tri(k, k + 2, k + 3);
}

/** Creeper spreading over a wall, densest at its root (x, y0) and thinning upwards and outwards. 2 triangles a patch. */
export function ivyPatch(w: MeshWriter, x0: number, y0: number, x1: number, y1: number, z: number, seed: number, count: number, color = green(seed)): void {
  w.stream('foliage');
  const root = x0 + (x1 - x0) * (0.25 + 0.5 * r(seed, 80));
  for (let i = 0; i < count; i++) {
    const up = r(seed, i * 5 + 4) ** 1.35;
    leafSurface(w, 'blossom', species(r(seed, 81) < 0.5 ? HEART : LOBED, r(seed, i * 5 + 1)), color);
    const s = 0.4 + 0.45 * r(seed, i * 5 + 2);
    const reach = 0.25 + 0.75 * Math.sin(Math.PI * Math.min(1, 0.25 + up * 0.75));
    const side = r(seed, i * 5 + 3) * 2 - 1;
    const x = Math.max(x0 + s * 0.6, Math.min(x1 - s * 0.6, root + side * reach * (side < 0 ? root - x0 : x1 - root)));
    const y = Math.max(y0 + s * 0.3, Math.min(y1 - s * 0.6, y0 + (y1 - y0) * up));
    ivyCard(w, x, y, z + 0.015 + 0.02 * (i % 4), 0.05 + 0.07 * r(seed, i * 5), Math.PI + side * 1.1 + (r(seed, i * 5 + 5) - 0.5) * 0.9, s);
  }
  w.stream('detail');
}

/**
 * Creepers over the part of a wall, `wide` × `high`, where `cover` is above 0: single shoots at the outline, a thick coat
 * well inside it. They keep `front` metres off the wall and are cut back round `clear`. `hue` picks the species. 2 triangles a patch.
 */
export function creeper(w: MeshWriter, wide: number, high: number, cover: (x: number, y: number) => number, front: (x: number, y: number) => number, clear: readonly { x0: number; x1: number; y0: number; y1: number }[], seed: number, hue: number): void {
  w.stream('foliage');
  const color = green(hue);
  const kind = r(hue, 82) < 0.55 ? LOBED : HEART;
  const n = Math.round(wide * high * 6.5);
  for (let i = 0; i < n; i++) {
    const [x, y] = [wide * r(seed, i * 6), high * r(seed, i * 6 + 1)];
    const v = cover(x, y);
    if (v <= 0.02 || r(seed, i * 6 + 5) > 0.2 + 1.5 * v) continue;
    let s = 0.34 + 0.3 * r(seed, i * 6 + 2) + 0.38 * Math.min(1, v * 1.5);
    // Small shoots next to openings.
    for (const o of clear) s = Math.min(s, 0.2 + 1.6 * Math.max(o.x0 - x, x - o.x1, o.y0 - y, y - o.y1) + 0.12 * v);
    if (s < 0.26) continue;
    leafSurface(w, 'blossom', species(kind, r(seed, i * 6 + 3)), color);
    ivyCard(w, x, y, front(x, y) + 0.025 + 0.03 * (i % 5) * Math.min(1, 0.4 + v), 0.06 + 0.1 * r(seed, i * 6 + 4), Math.PI + (r(seed, i * 6 + 5) - 0.5) * 1.5, s);
  }
  w.stream('detail');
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

/** Weeds and creepers lying over the ground of x0..x1, z0..z1 in drifts. 2 triangles a patch, 2 patches a square metre. */
export function overgrow(w: MeshWriter, x0: number, z0: number, x1: number, z1: number, y: number, seed: number): void {
  w.stream('foliage');
  const color = green(seed);
  const n = Math.round((x1 - x0) * (z1 - z0) * 2);
  for (let i = 0; i < n; i++) {
    const [x, z] = [x0 + (x1 - x0) * r(seed, i * 5), z0 + (z1 - z0) * r(seed, i * 5 + 1)];
    if (Math.sin(x * 1.3 + seed * 9) * Math.sin(z * 1.5 + seed * 5) < -0.15) continue;
    leafSurface(w, 'cluster', species(i & 1 ? CREEPER : BUSH, r(seed, i * 5 + 2)), color);
    const s = 0.7 + 0.5 * r(seed, i * 5 + 3);
    const a = r(seed, i * 5 + 4) * 6.3;
    leafCard(w, x - Math.sin(a) * s * 0.5, y + 0.03 + 0.015 * (i % 4), z - Math.cos(a) * s * 0.5, a, 1.4, s, s);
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
  const kind = r(seed, 60) < 0.5 ? BUSH : CREEPER;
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
