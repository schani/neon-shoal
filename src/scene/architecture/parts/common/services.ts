import { Mat, type MatId, type MeshWriter } from '../../../../engine';
import type { WallCtx } from '../../context';
import { laundry } from './cloth';
import { at } from './frames';

type V3 = readonly [number, number, number];

/** Pipe standing on a wall from y0 to y1, with sockets and clamps. */
export function standpipe(w: MeshWriter, x: number, z: number, y0: number, y1: number, r: number, color: number, mat: MatId = Mat.plastic): void {
  w.stream('detail').surface(mat, color, { wear: 0.8 });
  const seg = r > 0.045 ? 8 : 6;
  w.cylinder(x, y0, z, y1, r, r, seg, 'none');
  const n = Math.max(1, Math.round((y1 - y0) / 1.7));
  for (let i = 0; i < n; i++) {
    const y = y0 + ((y1 - y0) * (i + 0.35)) / n;
    if (r > 0.035) w.cylinder(x, y, z, y + r * 2.2, r * 1.25, r * 1.25, seg, 'none');
    w.box(x - r * 1.15, y - 0.1, 0, x + r * 1.15, y - 0.07, z + r * 1.08, 'k');
  }
}

/** Waste branch from an opening's edge at (x, y) falling into a standpipe at px. */
export function branch(w: MeshWriter, px: number, z: number, x: number, y: number, r: number, color: number, mat: MatId = Mat.plastic): void {
  const s = Math.sign(x - px);
  const far = Math.abs(x - px);
  w.stream('detail').surface(mat, color, { wear: 0.8 });
  w.tube([[x, y, 0], [x, y, z * 0.7], [x - s * 0.03, y - 0.02, z], [x - s * far * 0.55, y - 0.05 - far * 0.08, z], [px + s * r * 1.5, y - 0.12 - far * 0.12, z], [px, y - 0.25 - far * 0.12, z]], r, 6);
}

/** Thin cable from a to b: 2 triangles a side, for bundles. */
export function wire(w: MeshWriter, a: V3, b: V3, sag: number, r = 0.009, parts = 5): void {
  const path = Array.from({ length: parts + 1 }, (_, i): V3 => {
    const t = i / parts;
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
  });
  w.tube(path, r, 3);
}

/** Bundle of telephone and power cables slung from clip to clip along a wall. */
export function cableRun(w: MeshWriter, clips: readonly V3[], count: number, seed: number): void {
  w.stream('detail').surface(Mat.rubber, 0x16181a, { wear: 0.6 });
  for (let i = 0; i < count; i++) {
    const s = (seed * 9.7 + i * 0.37) % 1;
    const off = (i - (count - 1) / 2) * 0.018;
    for (let k = 0; k + 1 < clips.length; k++) {
      const [a, b] = [clips[k]!, clips[k + 1]!];
      wire(w, [a[0], a[1] + off, a[2] + (i % 2) * 0.015], [b[0], b[1] + off, b[2] + (i % 2) * 0.015], 0.03 + s * s * 0.22 * Math.min(1, Math.abs(b[0] - a[0]) / 2), 0.006 + s * 0.008, 4);
    }
  }
}

/** Air conditioner hung on brackets, y at its foot, with the stain it leaves. */
export function airCon(w: MeshWriter, x: number, y: number, z: number, seed: number, hose = true): void {
  w.prop(seed < 0.55 ? 'ac_unit_rusty' : 'ac_unit', x, y + 0.465, z, { seed, wear: 0.4 + 0.5 * seed });
  if (hose) {
    w.stream('detail').surface(Mat.rubber, 0x8f8b80, { wear: 0.8 });
    const s = seed < 0.5 ? -1 : 1;
    w.tube([[x + s * 0.36, y + 0.62, z + 0.16], [x + s * 0.48, y + 0.6, z + 0.12], [x + s * 0.5, y + 0.75, z + 0.03], [x + s * 0.5, y + 1.05, z]], 0.018, 5);
  }
  w.decal('leak', x - 0.32, y - 1.5 - seed * 1.2, x + 0.3, y + 0.12, z, { seed });
}

/** Sheet-metal duct with a swan neck or cowl; steams at its mouth. */
export function flue(w: MeshWriter, x: number, z: number, y0: number, y1: number, size: number, top: 'through' | 'cowl', steam = true, paint?: number): void {
  const r = size / 2;
  w.stream('core').surface(paint === undefined ? Mat.galvanised : Mat.chippedPaint, paint ?? 0xffffff, { wear: 0.6 });
  w.box(x - r, y0, z - r, x + r, y1, z + r, 'tb');
  w.stream('detail');
  for (let y = y0 + 0.5; y < y1; y += 1.15) w.box(x - r - 0.02, y, z - r - 0.02, x + r + 0.02, y + 0.035, z + r + 0.02, '');
  w.surface(Mat.darkMetal, 0x3a3835, { wear: 0.8 });
  for (let y = y0 + 0.9; y < y1; y += 1.7) w.box(x - r - 0.05, y, 0, x + r + 0.05, y + 0.04, z + r + 0.03, 'kf');
  if (top === 'through') return;
  w.stream('core').surface(Mat.galvanised, 0xb9b2a4, { wear: 0.7 });
  w.box(x - r * 0.9, y1, z - r * 0.9, x + r * 0.9, y1 + 0.16, z + r * 0.9, 'tb').box(x - r * 1.5, y1 + 0.16, z - r * 1.5, x + r * 1.5, y1 + 0.21, z + r * 1.5, '');
  if (steam) w.anchor('steam', x, y1 + 0.25, z, size * 1.2, 0xdfe6ea);
}

/** Cables and washing lines to the building opposite. */
export function overhead(w: MeshWriter, c: WallCtx, paint: number): void {
  const e = c.wall.edge;
  const r = c.rnd(90 + e);
  const far = c.opposite + 0.7;
  const x = c.w * (0.25 + 0.5 * c.rnd(91 + e));
  if (c.rise > 0) return;
  if (r < 0.42) {
    w.stream('detail').surface(Mat.rubber, 0x15181a);
    const n = 2 + Math.floor(c.rnd(92 + e) * 4);
    for (let i = 0; i < n; i++) {
      const s = c.rnd(93 + i + e);
      wire(w, [x + i * 0.05, 2.7 - i * 0.04, 0.05], [x + (s - 0.5) * 2.4, 2.4 + s * 0.7, far], 0.2 + s * 0.6, 0.007 + s * 0.007, 8);
    }
  } else if (r < 0.6 && c.level > 1) {
    w.stream('detail').surface(Mat.galvanised, paint);
    wire(w, [x, 2.45, 0], [x, 2.45, far], 0.08, 0.006, 6);
    at(w, x, 2.4, 0, -Math.PI / 2, () => laundry(w, 0.7, far - 0.9, 0, 0, (i) => c.rnd(110 + i + e * 60), 0.7));
  }
}
