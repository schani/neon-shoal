import type { DecalKind, DecalOptions, MeshWriter } from '../../../engine';

export type V3 = readonly [number, number, number];

const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
export const mix3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/** Straight rolled section from a to b, open at its ends. `wide` lies level, `deep` stands. */
export function bar(w: MeshWriter, a: V3, b: V3, wide: number, deep = wide): void {
  const t = unit([b[0] - a[0], b[1] - a[1], b[2] - a[2]]);
  const side = unit(cross([0, 1, 0], Math.abs(t[1]) > 0.95 ? [0, 0, 1] : t));
  const up = cross(t, side);
  const p = (e: V3, i: number): V3 => {
    const [s, u] = [((i === 1 || i === 2 ? 1 : -1) * wide) / 2, ((i > 1 ? 1 : -1) * deep) / 2];
    return [e[0] + side[0] * s + up[0] * u, e[1] + side[1] * s + up[1] * u, e[2] + side[2] * s + up[2] * u];
  };
  for (let i = 0; i < 4; i++) w.quad(p(b, i), p(a, i), p(a, (i + 1) & 3), p(b, (i + 1) & 3));
}

/** Turned shape: rings of [radius, height] from the bottom up, smooth round the axis and creased where the profile bends sharply. */
export function lathe(w: MeshWriter, x: number, y: number, z: number, profile: readonly (readonly [number, number])[], seg = 12, turn = 0): void {
  for (let j = 0; j + 1 < profile.length; j++) {
    const [r0, y0] = profile[j]!;
    const [r1, y1] = profile[j + 1]!;
    const l = Math.hypot(r1 - r0, y1 - y0);
    if (l < 1e-4) continue;
    const [nr, ny] = [(y1 - y0) / l, (r0 - r1) / l];
    const base = w.count;
    for (let i = 0; i <= seg; i++) {
      const a = turn + (i / seg) * Math.PI * 2;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const u = (i / seg) * Math.PI * 2 * Math.max(r0, r1);
      w.vertex(x + c * r0, y + y0, z + s * r0, c * nr, ny, s * nr, u, y0);
      w.vertex(x + c * r1, y + y1, z + s * r1, c * nr, ny, s * nr, u, y0 + l);
    }
    for (let i = 0; i < seg; i++) {
      const k = base + i * 2;
      w.tri(k, k + 1, k + 3);
      w.tri(k, k + 3, k + 2);
    }
  }
}

/** Rough flat stone with a worn edge, top at y + h. */
export function flagstone(w: MeshWriter, x: number, y: number, z: number, r: number, h: number, seed: number): void {
  const n = 9;
  const ring = Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2 + seed * 6.28;
    const d = r * (0.86 + 0.16 * Math.sin(a * 2 + seed * 40) + 0.09 * Math.sin(a * 3 + seed * 90));
    return [Math.cos(a) * d, Math.sin(a) * d] as const;
  });
  const lift = (dx: number, dz: number): number => (dx * Math.sin(seed * 70) + dz * Math.cos(seed * 70)) * 0.05;
  const mid = w.vertex(x, y + h, z, 0, 1, 0, x, z);
  const top = ring.map(([dx, dz]) => w.vertex(x + dx * 0.86, y + h + lift(dx, dz), z + dz * 0.86, 0, 1, 0, x + dx * 0.86, z + dz * 0.86));
  const lip = ring.map(([dx, dz]) => w.vertex(x + dx, y + h - 0.035 + lift(dx, dz), z + dz, (dx / r) * 0.75, 0.65, (dz / r) * 0.75, x + dx, z + dz));
  const foot = ring.map(([dx, dz]) => w.vertex(x + dx * 1.04, y - 0.02, z + dz * 1.04, dx / r, 0.1, dz / r, x + dx, z + dz + h));
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    w.tri(mid, top[j]!, top[i]!);
    for (const [a, b] of [[top, lip], [lip, foot]] as const) {
      w.tri(a[i]!, a[j]!, b[j]!);
      w.tri(a[i]!, b[j]!, b[i]!);
    }
  }
}

/** Two-sided sheet hung from four corners (a, b along one edge, c, d back along the other), bellying `sag` metres with creases. */
export function drape(w: MeshWriter, [a, b, c, d]: readonly [V3, V3, V3, V3], sag: number, seed = 0.5, nu = 8, nv = 5): void {
  const at = (u: number, v: number): V3 => {
    const p = mix3(mix3(a, b, u), mix3(d, c, u), v);
    const belly = 16 * u * (1 - u) * v * (1 - v);
    const edge = 4 * u * (1 - u) * 0.35 + 4 * v * (1 - v) * 0.25;
    const crease = Math.sin(u * 17 + v * 5 + seed * 30) * 0.018 + Math.sin(u * 7 - v * 13 + seed * 50) * 0.022;
    return [p[0], p[1] - sag * (belly * 0.55 + edge) + crease * (0.3 + belly), p[2]];
  };
  const [lu, lv] = [Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2])];
  for (const face of [1, -1]) {
    const first = w.count;
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const [u, v] = [i / nu, j / nv];
        const e = 0.02;
        const [p, pu, pv] = [at(u, v), at(u + e, v), at(u, v + e)];
        const n = unit(cross([pu[0] - p[0], pu[1] - p[1], pu[2] - p[2]], [pv[0] - p[0], pv[1] - p[1], pv[2] - p[2]]));
        const o = face * 0.004;
        w.vertex(p[0] + n[0] * o, p[1] + n[1] * o, p[2] + n[2] * o, n[0] * face, n[1] * face, n[2] * face, u * lu, v * lv);
      }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const p = first + j * (nu + 1) + i;
        const q = p + nu + 1;
        if (face > 0) {
          w.tri(p, p + 1, q + 1);
          w.tri(p, q + 1, q);
        } else {
          w.tri(p, q + 1, p + 1);
          w.tri(p, q, q + 1);
        }
      }
  }
}

/** Mark on level ground, centred on (x, z), its top towards −z. */
export function mark(w: MeshWriter, kind: DecalKind, x: number, z: number, sx: number, sz: number, y = 0, opt: DecalOptions = {}): void {
  w.push().translate(x, y, z).rotate('x', -Math.PI / 2);
  w.decal(kind, -sx / 2, -sz / 2, sx / 2, sz / 2, 0, opt).pop();
}
