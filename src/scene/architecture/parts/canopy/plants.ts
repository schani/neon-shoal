import { Mat, type MeshWriter } from '../../../../engine';
import { hash } from '../../../../model';

/**
 * Plant kit. Every plant grows from (x, y, z) in the writer's current frame, is stable for a given `seed` (any number)
 * and scales with `size` (1 = the natural size noted). Leaves go to 'foliage', stems and pots to 'detail';
 * the writer is left on 'detail'.
 */

type Band = 'cluster' | 'grass' | 'frond' | 'blossom';
const BAND: Record<Band, number> = { cluster: 0, grass: 0.25, frond: 0.5, blossom: 0.75 };

export const GREENS = [0x5f9e44, 0x7fae46, 0x4a9058, 0x9aba50, 0x3f8262, 0x70a562] as const;
export const BLOOMS = [0xff7ab8, 0xffb45a, 0xf4e6ff, 0xc48aff, 0xff6a5a, 0x7adfff] as const;
const GLOWS = [0x4affc8, 0x5ab4ff, 0xc77aff, 0x7dff7a] as const;
const BARK = 0x5d4a3a;

const r = (seed: number, k: number): number => hash(Math.round(seed * 8191) | 0, k, 41);
const pick = <T>(xs: readonly T[], t: number): T => xs[Math.floor(t * xs.length) % xs.length]!;
export const green = (seed: number): number => pick(GREENS, r(seed, 90));

export function leafSurface(w: MeshWriter, band: Band, seed: number, color: number, glow = 0): void {
  w.surface(Mat.leaf, color, { seed: BAND[band] + 0.01 + 0.23 * (seed - Math.floor(seed)), glow });
}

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

/** Tuft of blades, 0.5 m. 4–6 triangles. */
export function grassTuft(w: MeshWriter, x: number, y: number, z: number, seed: number, size = 1, color = green(seed)): void {
  w.stream('foliage');
  leafSurface(w, 'grass', r(seed, 1), color);
  const a = r(seed, 2) * 3;
  for (let i = 0; i < 2; i++) leafCard(w, x, y - 0.03, z, a + i * 1.7, 0.12, 0.75 * size, (0.42 + 0.2 * r(seed, i + 3)) * size);
  w.stream('detail');
}

/** Rounded shrub, 0.9 m across. 10 triangles. */
export function bush(w: MeshWriter, x: number, y: number, z: number, seed: number, size = 1, color = green(seed)): void {
  w.stream('foliage');
  leafSurface(w, 'cluster', r(seed, 1), color);
  const a = r(seed, 2) * 6.3;
  for (let i = 0; i < 4; i++) {
    const yaw = a + i * 1.57;
    leafCard(w, x - Math.sin(yaw) * 0.12 * size, y - 0.06 * size, z - Math.cos(yaw) * 0.12 * size, yaw, 0.32 + 0.3 * r(seed, i + 3), 0.95 * size, 0.85 * size);
  }
  leafCard(w, x - Math.sin(a) * 0.4 * size, y + 0.5 * size, z - Math.cos(a) * 0.4 * size, a, 1.4, 0.9 * size, 0.85 * size);
  w.stream('detail');
}

/** Arching fronds, 0.8 m across. 16 triangles. */
export function fern(w: MeshWriter, x: number, y: number, z: number, seed: number, size = 1, color = green(seed)): void {
  w.stream('foliage');
  const a = r(seed, 2) * 6.3;
  for (let i = 0; i < 4; i++) {
    leafSurface(w, 'frond', r(seed, i + 10), color);
    frond(w, x, y, z, a + i * 1.57 + r(seed, i) * 0.6, 0.75 * size, 0.34 * size, 0.5);
  }
  w.stream('detail');
}

/** Bent leaf in two segments: rises, then droops. */
export function frond(w: MeshWriter, x: number, y: number, z: number, yaw: number, long: number, wide: number, rise: number): void {
  const dx = Math.sin(yaw);
  const dz = Math.cos(yaw);
  const rx = (dz * wide) / 2;
  const rz = (-dx * wide) / 2;
  let i = 0;
  for (let k = 0; k < 3; k++) {
    const t = k / 2;
    const d = long * (0.1 + 0.85 * t);
    const h = long * (rise * 1.7 * t - (0.75 + rise * 0.9) * t * t);
    const px = x + dx * d;
    const pz = z + dz * d;
    const n = w.vertex(px - rx, y + h, pz - rz, dx * t * 0.6, 0.8, dz * t * 0.6, 0, t);
    w.vertex(px + rx, y + h, pz + rz, dx * t * 0.6, 0.8, dz * t * 0.6, 1, t);
    if (k) {
      w.tri(i, n + 1, i + 1);
      w.tri(i, n, n + 1);
    }
    i = n;
  }
}

/** Flower clump, 0.5 m. 4 triangles; `glow` makes it bioluminescent. */
export function flower(w: MeshWriter, x: number, y: number, z: number, seed: number, size = 1, color: number = pick(BLOOMS, r(seed, 91)), glow = 0): void {
  w.stream('foliage');
  leafSurface(w, 'blossom', r(seed, 1), color, glow);
  const a = r(seed, 2) * 3;
  for (let i = 0; i < 2; i++) leafCard(w, x, y - 0.04, z, a + i * 1.57, 0.2, 0.6 * size, 0.55 * size);
  w.stream('detail');
}

/**
 * Hanging ivy across x..x+width, its top edge at y in the plane z. Strands differ in length up to `drop`.
 * 2–4 triangles per 0.55 m.
 */
export function vineCurtain(w: MeshWriter, x: number, y: number, z: number, width: number, drop: number, seed: number, color = green(seed), glow = 0): void {
  w.stream('foliage');
  const n = Math.max(1, Math.round(width / 0.62));
  const s = width / n;
  for (let i = 0; i < n; i++) {
    const len = drop * (0.4 + 0.6 * r(seed, i * 3));
    if (r(seed, i * 3 + 1) < 0.12) continue;
    leafSurface(w, 'blossom', r(seed, i * 3 + 2), color, glow);
    const cx = x + s * (i + 0.5);
    const half = s * 0.72;
    const dz = 0.05 + 0.12 * r(seed, i * 3 + 7);
    const parts = len > 1.7 ? 2 : 1;
    for (let p = 0; p < parts; p++) {
      const y0 = y - (len * p) / parts;
      const y1 = y - (len * (p + 1)) / parts;
      const k = w.vertex(cx + half, y0, z + dz * (p ? 1 : 0.3), 0.3, 0.45, 0.84, 0, 0);
      w.vertex(cx - half, y0, z + dz * (p ? 1 : 0.3), -0.3, 0.45, 0.84, 1, 0);
      w.vertex(cx - half * 0.8, y1, z + dz, -0.3, 0.1, 0.95, 1, 1);
      w.vertex(cx + half * 0.8, y1, z + dz, 0.3, 0.1, 0.95, 0, 1);
      w.tri(k, k + 1, k + 2);
      w.tri(k, k + 2, k + 3);
    }
  }
  w.stream('detail');
}

/** Ivy creeping over a wall: flat patches in the plane z, inside x0..x1, y0..y1. 2 triangles each. */
export function ivyPatch(w: MeshWriter, x0: number, y0: number, x1: number, y1: number, z: number, seed: number, count: number, color = green(seed)): void {
  w.stream('foliage');
  for (let i = 0; i < count; i++) {
    leafSurface(w, r(seed, i * 5) < 0.6 ? 'cluster' : 'blossom', r(seed, i * 5 + 1), color);
    const s = 0.55 + 0.45 * r(seed, i * 5 + 2);
    const x = x0 + s * 0.6 + (x1 - x0 - s * 1.2) * r(seed, i * 5 + 3);
    const y = y0 + s * 0.6 + Math.max(0, y1 - y0 - s * 1.2) * r(seed, i * 5 + 4);
    const a = r(seed, i * 5 + 5) * 6.3;
    const c = Math.cos(a) * s * 0.72;
    const d = Math.sin(a) * s * 0.72;
    const k = w.vertex(x - c, y - d, z + 0.03, -0.35, -0.1, 0.9, 0, 0);
    w.vertex(x + d, y - c, z + 0.1, 0.35, -0.1, 0.9, 1, 0);
    w.vertex(x + c, y + d, z + 0.14, 0.35, 0.5, 0.8, 1, 1);
    w.vertex(x - d, y + c, z + 0.08, -0.35, 0.5, 0.8, 0, 1);
    w.tri(k, k + 1, k + 2);
    w.tri(k, k + 2, k + 3);
  }
  w.stream('detail');
}

/** Bent, tapering trunk; returns its top. `ringed` for palms, bark otherwise. */
export function trunk(w: MeshWriter, x: number, y: number, z: number, h: number, r0: number, bend: number, yaw: number, color = BARK, ringed = false): [number, number, number] {
  w.stream('detail').surface(ringed ? Mat.wood : Mat.bark, color, { wear: 0.6 });
  const seg = 5;
  const base = w.count;
  const dx = Math.sin(yaw) * bend;
  const dz = Math.cos(yaw) * bend;
  for (let k = 0; k < 3; k++) {
    const t = k / 2;
    const rad = r0 * (k === 0 ? 1.35 : 1 - 0.45 * t);
    const px = x + dx * t * t;
    const pz = z + dz * t * t;
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2;
      const c = Math.cos(a);
      const s = Math.sin(a);
      w.vertex(px + c * rad, y + h * t, pz + s * rad, c, 0.1, s, a * r0, h * t);
    }
  }
  for (let k = 0; k < 2; k++)
    for (let i = 0; i < seg; i++) {
      const a = base + k * (seg + 1) + i;
      const b = a + seg + 1;
      w.tri(a, b, b + 1);
      w.tri(a, b + 1, a + 1);
    }
  return [x + dx, y + h, z + dz];
}

/** Rounded mass of small-leaved foliage, `r` across. 6 triangles per clump. */
export function crown(w: MeshWriter, x: number, y: number, z: number, r0: number, tall: number, seed: number, clumps: number, color = green(seed), bloom = 0): void {
  w.stream('foliage');
  const s = Math.min(1.25, r0 * 1.15);
  for (let i = 0; i < clumps; i++) {
    // Golden-angle spiral over a dome.
    const t = (i + 0.5) / clumps;
    const a = seed * 40 + i * 2.4;
    const d = r0 * 0.78 * Math.sqrt(1 - t * t);
    const px = x + Math.sin(a) * d;
    const pz = z + Math.cos(a) * d;
    const py = y + tall * t - s * 0.3;
    const petals = bloom && r(seed, i + 50) < 0.6;
    leafSurface(w, petals ? 'blossom' : 'cluster', petals ? 0.4 + 0.55 * r(seed, i + 9) : 0.68 + 0.3 * r(seed, i + 9), petals ? bloom : color);
    const lean = 0.35 + 0.6 * t;
    leafCard(w, px - Math.sin(a) * 0.35 * s, py, pz - Math.cos(a) * 0.35 * s, a, lean, s, s * 0.95);
    leafCard(w, px, py - 0.05, pz, a + 1.5, 0.15, s, s * 0.95);
    leafCard(w, px - Math.sin(a) * 0.55 * s, py + 0.55 * s, pz - Math.cos(a) * 0.55 * s, a, 1.35, s, s);
  }
  w.stream('detail');
}

/** Broadleaf tree, 3 m tall with a 2.4 m crown. 20 + 42 triangles; blossoming when `bloom` is given. */
export function smallTree(w: MeshWriter, x: number, y: number, z: number, seed: number, size = 1, color = green(seed), bloom = 0): void {
  const [tx, ty, tz] = trunk(w, x, y, z, 1.45 * size, 0.1 * size, 0.35 * size, r(seed, 1) * 6.3);
  crown(w, tx, ty - 0.15 * size, tz, 1.15 * size, 1.05 * size, seed, 7, color, bloom);
}

/** Palm, 4.5 m tall. 20 + 28 triangles. */
export function palm(w: MeshWriter, x: number, y: number, z: number, seed: number, size = 1, color = 0x4f8f4a): void {
  const h = (3.4 + 1.1 * r(seed, 1)) * size;
  const [tx, ty, tz] = trunk(w, x, y, z, h, 0.13 * size, 0.7 * size, r(seed, 2) * 6.3, 0x8a7460, true);
  w.stream('foliage');
  const a = r(seed, 3) * 6.3;
  for (let i = 0; i < 7; i++) {
    leafSurface(w, 'frond', r(seed, 5) * 0.62, color);
    frond(w, tx, ty - 0.05 * size, tz, a + i * 0.898, (1.7 + 0.3 * r(seed, i + 20)) * size, 0.62 * size, 0.35 + 0.3 * r(seed, i + 30));
  }
  w.stream('detail');
}

/** Cloud-pruned miniature in its own tray, 0.7 m. 30 + 6 triangles. */
export function bonsai(w: MeshWriter, x: number, y: number, z: number, seed: number, size = 1, color = 0x3f7a48): void {
  w.stream('detail').surface(Mat.tile, 0x3a5a6a, { wear: 0.2 }).box(x - 0.28 * size, y, z - 0.18 * size, x + 0.28 * size, y + 0.13 * size, z + 0.18 * size, 'b');
  const yaw = r(seed, 1) * 6.3;
  const [tx, ty, tz] = trunk(w, x, y + 0.1 * size, z, 0.42 * size, 0.045 * size, 0.2 * size, yaw);
  w.stream('foliage');
  leafSurface(w, 'cluster', 0.7 + 0.25 * r(seed, 2), color);
  for (let i = 0; i < 3; i++) {
    const s = (0.55 - 0.1 * i) * size;
    const a = yaw + i * 2.4;
    leafCard(w, tx + Math.sin(a) * 0.12 * size - Math.sin(a) * s * 0.5, ty + (i * 0.13 - 0.14) * size, tz + Math.cos(a) * 0.12 * size - Math.cos(a) * s * 0.5, a, 1.42, s, s);
  }
  w.stream('detail');
}

/** Glowing toadstool, 0.45 m. 26 triangles, no emitter. */
export function mushroom(w: MeshWriter, x: number, y: number, z: number, seed: number, size = 1, color: number = pick(GLOWS, r(seed, 92)), glow = 0.22): void {
  const h = (0.28 + 0.2 * r(seed, 1)) * size;
  const c = (0.16 + 0.1 * r(seed, 2)) * size;
  w.stream('detail').surface(Mat.plastic, 0xe6dcc8, { wear: 0.5 }).cylinder(x, y, z, y + h, 0.05 * size, 0.035 * size, 4, 'none');
  w.surface(Mat.neon, color, { glow }).cylinder(x, y + h - 0.02 * size, z, y + h + 0.1 * size, c, c * 0.55, 6, 'top');
}

/** 1–4 mushrooms of falling size around a point, with one emitter. */
export function mushroomPatch(w: MeshWriter, x: number, y: number, z: number, seed: number, size = 1, count = 3): void {
  const color = pick(GLOWS, r(seed, 92));
  for (let i = 0; i < count; i++) {
    const a = r(seed, i + 20) * 6.3;
    const d = i ? (0.2 + 0.2 * r(seed, i + 30)) * size : 0;
    mushroom(w, x + Math.cos(a) * d, y, z + Math.sin(a) * d, seed + i * 0.17, size * (1 - i * 0.2), color);
  }
  w.emit(x, y + 0.5 * size, z, color, 0.7 * size);
}

/** Round pot under a plant, rim at y + 0.42 × size. 24 triangles. */
export function pot(w: MeshWriter, x: number, y: number, z: number, size = 1, color = 0xa8684a): void {
  w.stream('detail').surface(Mat.stucco, color, { wear: 0.5 }).cylinder(x, y, z, y + 0.42 * size, 0.2 * size, 0.29 * size, 8, 'none');
  w.surface(Mat.soil, 0x4a3a2c).cylinder(x, y + 0.3 * size, z, y + 0.36 * size, 0.27 * size, 0.27 * size, 6, 'top');
}

/** Assorted small growth along x0..x1 on a ledge at height y, depth z. About 7 triangles per 0.5 m. */
export function hedgeRow(w: MeshWriter, x0: number, x1: number, y: number, z: number, seed: number, size = 1, bloom = 0.3): void {
  const n = Math.max(1, Math.round((x1 - x0) / (0.62 * size)));
  for (let i = 0; i < n; i++) {
    const x = x0 + ((x1 - x0) * (i + 0.5)) / n;
    const s = r(seed, i + 40);
    const zz = z + (r(seed, i + 60) - 0.5) * 0.1;
    if (s < bloom) flower(w, x, y, zz, seed + i * 0.13, size * 1.1);
    else if (s < 0.62) grassTuft(w, x, y, zz, seed + i * 0.13, size);
    else if (s < 0.8) fern(w, x, y, zz, seed + i * 0.13, size * 0.8);
    else bush(w, x, y, zz, seed + i * 0.13, size * 0.62);
  }
}
