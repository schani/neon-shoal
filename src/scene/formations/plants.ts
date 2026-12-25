import { Mat, type MatId, type MeshWriter } from '../../engine';
import { hash } from '../../model';
import { BLOOMS, GREENS, leafSurface } from '../architecture/parts/canopy/plants';

type V3 = readonly [number, number, number];
const r = (seed: number, k: number): number => hash(Math.round(seed * 8191) | 0, k, 611);

/** Tapering round limb through a list of points. */
export function limb(w: MeshWriter, pts: readonly V3[], r0: number, r1: number, seg = 7): void {
  const first = w.count;
  const end = pts[pts.length - 1]!;
  const upright = Math.abs(end[1] - pts[0]![1]) > 0.7 * Math.hypot(end[0] - pts[0]![0], end[1] - pts[0]![1], end[2] - pts[0]![2]);
  let along = 0;
  pts.forEach((p, i) => {
    const a = pts[Math.max(0, i - 1)]!;
    const b = pts[Math.min(pts.length - 1, i + 1)]!;
    const t: V3 = norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
    const u: V3 = norm(cross(t, upright ? [1, 0, 0] : [0, 1, 0]));
    const v = cross(u, t);
    if (i) along += Math.hypot(p[0] - a[0], p[1] - a[1], p[2] - a[2]);
    const rad = r0 + (r1 - r0) * (i / (pts.length - 1));
    for (let k = 0; k <= seg; k++) {
      const q = (k / seg) * Math.PI * 2;
      const [c, s] = [Math.cos(q), Math.sin(q)];
      const n = [u[0] * c + v[0] * s, u[1] * c + v[1] * s, u[2] * c + v[2] * s] as const;
      w.vertex(p[0] + n[0] * rad, p[1] + n[1] * rad, p[2] + n[2] * rad, ...n, along * 1.6, q * rad * 3);
    }
  });
  for (let i = 0; i < pts.length - 1; i++)
    for (let k = 0; k < seg; k++) {
      const a = first + i * (seg + 1) + k;
      const b = a + seg + 1;
      w.tri(a, b + 1, a + 1);
      w.tri(a, b, b + 1);
    }
}

const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/** Ball of overlapping leaf cards, `radius` metres. Normals point away from `heart`, so the whole crown shades as one volume. */
export function clump(w: MeshWriter, at: V3, radius: number, seed: number, heart: V3, leaf: number): void {
  const half = 0.3 + radius * 0.12;
  const cards = Math.max(9, Math.round((radius * radius * 8.5) / (half * half * 2.6)));
  let shade = -1;
  for (let i = 0; i < cards; i++) {
    const y = 1 - (2 * (i + 0.5)) / cards;
    const a = i * 2.39996 + seed * 6.28;
    const f = Math.sqrt(Math.max(0, 1 - y * y));
    const d = norm([Math.cos(a) * f, y * 0.9 + 0.1, Math.sin(a) * f]);
    const deep = 0.62 + 0.3 * r(seed, i + 20);
    const p: V3 = [at[0] + d[0] * radius * deep, at[1] + d[1] * radius * 0.8 * deep, at[2] + d[2] * radius * deep];
    // Three tones from the shaded underside to the sunlit top.
    const tone = d[1] > 0.45 ? 2 : d[1] > -0.25 ? 1 : 0;
    if (tone !== shade) leafSurface(w, 'cluster', 0.7 + 0.28 * r(seed, 70 + tone), lighter(leaf, (tone - 1) * 0.16 + 0.04));
    shade = tone;
    // Cards lie across their direction, rolled at random, every other one tipped outwards to break the outline.
    const spin = r(seed, i) * 6.28;
    const side = norm(cross(d, [Math.cos(spin), 0.35, Math.sin(spin)]));
    const up = cross(side, d);
    const n = norm([p[0] - heart[0], (p[1] - heart[1]) * 0.9 + radius * 0.55, p[2] - heart[2]]);
    const h = half * (0.85 + 0.35 * r(seed, i + 50));
    const lift = i & 1 ? 0.75 : 0.25;
    const c = (sx: number, sy: number): V3 => [
      p[0] + (side[0] * sx + up[0] * sy + d[0] * lift * sy) * h,
      p[1] + (side[1] * sx + up[1] * sy + d[1] * lift * sy) * h,
      p[2] + (side[2] * sx + up[2] * sy + d[2] * lift * sy) * h,
    ];
    const k = w.vertex(...c(-1, -1), ...n, 0, 0);
    w.vertex(...c(1, -1), ...n, 1, 0);
    w.vertex(...c(1, 1), ...n, 1, 1);
    w.vertex(...c(-1, 1), ...n, 0, 1);
    // Fronts face out: the material turns normals round on backs.
    w.tri(k, k + 2, k + 1);
    w.tri(k, k + 3, k + 2);
  }
}

const lighter = (color: number, by: number): number => {
  const c = (sh: number) => Math.max(0, Math.min(255, Math.round(((color >> sh) & 255) * (1 + by) + by * 24)));
  return (c(16) << 16) | (c(8) << 8) | c(0);
};

/** Broad old tree with real limbs. `height` to the crown's top, `spread` its radius. Fruit glows softly. */
export function greatTree(w: MeshWriter, x: number, y: number, z: number, height: number, spread: number, seed: number, leaf: number = GREENS[Math.floor(seed * 5)]!, fruit = 0): void {
  const trunkTop = height * 0.42;
  const lean = (r(seed, 1) - 0.5) * 0.5;
  const turn = r(seed, 2) * 6.28;
  const fork: V3 = [x + Math.cos(turn) * lean, y + trunkTop, z + Math.sin(turn) * lean];
  const heart: V3 = [fork[0], y + height * 0.62, fork[2]];
  w.stream('core').surface(Mat.wood, 0x5a4636, { wear: 0.7 });
  const thick = 0.1 + height * 0.024;
  limb(w, [[x, y - 0.1, z], [x + Math.cos(turn) * lean * 0.15, y + trunkTop * 0.12, z + Math.sin(turn) * lean * 0.15], [x + Math.cos(turn) * lean * 0.5, y + trunkTop * 0.55, z + Math.sin(turn) * lean * 0.5], fork], thick * 1.55, thick * 0.75, 8);
  for (let i = 0; i < 4; i++) {
    const a = turn + i * 1.57 + r(seed, i + 30) * 0.5;
    limb(w, [[x, y + 0.16, z], [x + Math.cos(a) * thick * 2.2, y + 0.06, z + Math.sin(a) * thick * 2.2], [x + Math.cos(a) * thick * 3.8, y - 0.08, z + Math.sin(a) * thick * 3.8]], thick * 0.6, 0.03, 5);
  }
  const boughs = 5 + Math.round(spread * 0.9);
  const tips: V3[] = [[heart[0], y + height * 0.86, heart[2]]];
  for (let i = 0; i < boughs; i++) {
    const a = turn + (i / boughs) * 6.28 + r(seed, i + 10) * 0.7;
    const out = spread * (0.52 + 0.2 * r(seed, i + 40));
    const up = height * (0.5 + 0.24 * r(seed, i + 50));
    const tip: V3 = [fork[0] + Math.cos(a) * out, y + up, fork[2] + Math.sin(a) * out];
    const mid: V3 = [fork[0] + Math.cos(a) * out * 0.42, y + trunkTop + (up - trunkTop) * 0.62, fork[2] + Math.sin(a) * out * 0.42];
    limb(w, [[fork[0], fork[1] - 0.12, fork[2]], mid, tip], thick * 0.55, 0.035, 5);
    tips.push(tip);
  }
  w.stream('foliage');
  tips.forEach((t, i) => clump(w, t, spread * (i ? 0.4 + 0.1 * r(seed, i + 60) : 0.5), r(seed, i + 80), heart, i % 3 === 1 ? lighter(leaf, 0.12) : leaf));
  clump(w, [heart[0], y + height * 0.66, heart[2]], spread * 0.55, r(seed, 98), heart, lighter(leaf, -0.1));
  if (!fruit) return;
  w.stream('detail').surface(Mat.neon, fruit, { glow: 0.16 });
  for (let i = 0; i < 12; i++) {
    const t = tips[i % tips.length]!;
    const a = r(seed, i + 120) * 6.28;
    const d = spread * 0.36;
    ball(w, t[0] + Math.cos(a) * d, t[1] - spread * (0.12 + 0.2 * r(seed, i + 140)), t[2] + Math.sin(a) * d, 0.09 + 0.03 * r(seed, i + 160));
  }
}

/** Low-poly sphere. */
export function ball(w: MeshWriter, x: number, y: number, z: number, radius: number, seg = 6): void {
  const rows = Math.max(3, seg - 2);
  const first = w.count;
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i <= seg; i++) {
      const a = (j / rows) * Math.PI;
      const b = (i / seg) * Math.PI * 2;
      const n = [Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)] as const;
      w.vertex(x + n[0] * radius, y + n[1] * radius, z + n[2] * radius, ...n, i / seg, 1 - j / rows);
    }
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < seg; i++) {
      const a = first + j * (seg + 1) + i;
      const b = a + seg + 1;
      if (j) w.tri(a, a + 1, b + 1);
      if (j < rows - 1) w.tri(a, b + 1, b);
    }
}

/** Flat irregular stepping stone. */
export function stone(w: MeshWriter, x: number, y: number, z: number, radius: number, high: number, seed: number, mat: MatId = Mat.concrete, color = 0x9a968a): void {
  const n = 7;
  w.surface(mat, color, { wear: 0.3 + 0.5 * r(seed, 0) });
  const ring = (k: number, yy: number, ny: number): number[] =>
    Array.from({ length: n }, (_, i) => {
      const a = (i / n) * 6.2832 + seed * 6.28;
      const d = radius * (0.8 + 0.34 * r(seed, i + 1)) * k;
      const nx = Math.cos(a) * (1 - ny);
      const nz = Math.sin(a) * (1 - ny);
      return w.vertex(x + Math.cos(a) * d, yy, z + Math.sin(a) * d, nx, ny, nz, Math.cos(a) * d + seed * 9, Math.sin(a) * d);
    });
  const foot = ring(1.04, y - 0.05, 0.1);
  const edge = ring(1, y + high * 0.7, 0.35);
  const top = ring(0.88, y + high, 0.9);
  const mid = w.vertex(x, y + high * 1.04, z, 0, 1, 0, seed * 9, 0);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    w.tri(foot[i]!, edge[j]!, foot[j]!);
    w.tri(foot[i]!, edge[i]!, edge[j]!);
    w.tri(edge[i]!, top[j]!, edge[j]!);
    w.tri(edge[i]!, top[i]!, top[j]!);
    w.tri(mid, top[j]!, top[i]!);
  }
}

export const bloomOf = (t: number): (typeof BLOOMS)[number] => BLOOMS[Math.floor(t * BLOOMS.length) % BLOOMS.length]!;
