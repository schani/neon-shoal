import type { MeshWriter } from '../../../../engine';
import { hash } from '../../../../model';
import type { WallCtx } from '../../context';

/** Panel standing out of a wall from z0 to z1 with a bevelled face. 18 triangles, no back. */
export function raised(w: MeshWriter, x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, b = 0.04): void {
  b = Math.min(b, (x1 - x0) * 0.45, (y1 - y0) * 0.45);
  const z = z1 - b;
  w.rect(x0 + b, y0 + b, x1 - b, y1 - b, z1);
  w.quad([x0, y0, z], [x1, y0, z], [x1 - b, y0 + b, z1], [x0 + b, y0 + b, z1]);
  w.quad([x1, y0, z], [x1, y1, z], [x1 - b, y1 - b, z1], [x1 - b, y0 + b, z1]);
  w.quad([x1, y1, z], [x0, y1, z], [x0 + b, y1 - b, z1], [x1 - b, y1 - b, z1]);
  w.quad([x0, y1, z], [x0, y0, z], [x0 + b, y0 + b, z1], [x0 + b, y1 - b, z1]);
  w.box(x0, y0, z0, x1, y1, z, 'kf');
}

/** Box standing on y0 with a bevelled top. 18 triangles, no bottom. */
export function block(w: MeshWriter, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, b = 0.04): void {
  b = Math.min(b, (x1 - x0) * 0.45, (z1 - z0) * 0.45);
  const y = y1 - b;
  w.box(x0, y0, z0, x1, y, z1, 'tb');
  w.quad([x0, y, z1], [x1, y, z1], [x1 - b, y1, z1 - b], [x0 + b, y1, z1 - b]);
  w.quad([x1, y, z1], [x1, y, z0], [x1 - b, y1, z0 + b], [x1 - b, y1, z1 - b]);
  w.quad([x1, y, z0], [x0, y, z0], [x0 + b, y1, z0 + b], [x1 - b, y1, z0 + b]);
  w.quad([x0, y, z0], [x0, y, z1], [x0 + b, y1, z1 - b], [x0 + b, y1, z0 + b]);
  w.quad([x0 + b, y1, z1 - b], [x1 - b, y1, z1 - b], [x1 - b, y1, z0 + b], [x0 + b, y1, z0 + b], [x0, z0, x1, z1]);
}

type MitreCtx = Pick<WallCtx, 'w' | 'ml' | 'mr' | 'wall'>;

/** Horizontal band along a wall, z from z0 to z1, mitred into the neighbouring walls. */
export function band(w: MeshWriter, c: MitreCtx, y0: number, y1: number, z1: number, b = 0, z0 = 0): void {
  const l = (z: number) => -c.ml * z;
  const r = (z: number) => c.w + c.mr * z;
  const z = z1 - b;
  w.quad([l(z1), y0 + b, z1], [r(z1), y0 + b, z1], [r(z1), y1 - b, z1], [l(z1), y1 - b, z1], [l(z1), y0, r(z1), y1]);
  if (b > 0) {
    w.quad([l(z), y0, z], [r(z), y0, z], [r(z1), y0 + b, z1], [l(z1), y0 + b, z1]);
    w.quad([l(z1), y1 - b, z1], [r(z1), y1 - b, z1], [r(z), y1, z], [l(z), y1, z]);
  }
  w.quad([l(z), y1, z], [r(z), y1, z], [r(z0), y1, z0], [l(z0), y1, z0]);
  w.quad([l(z0), y0, z0], [r(z0), y0, z0], [r(z), y0, z], [l(z), y0, z]);
  if (c.wall.left === 'straight') w.quad([l(z0), y0, z0], [l(z1), y0, z1], [l(z1), y1, z1], [l(z0), y1, z0]);
  if (c.wall.right === 'straight') w.quad([r(z1), y0, z1], [r(z0), y0, z0], [r(z0), y1, z0], [r(z1), y1, z1]);
}

/** Sloping strip along a wall from (y1, z0) down to (y0, z1), mitred: pent roofs and skirts. uv.y runs up the slope. */
export function slope(w: MeshWriter, c: MitreCtx, y0: number, z1: number, y1: number, z0: number, thick = 0.1): void {
  const l = (z: number) => -c.ml * z;
  const r = (z: number) => c.w + c.mr * z;
  const run = Math.hypot(y1 - y0, z1 - z0);
  w.quad([l(z1), y0, z1], [r(z1), y0, z1], [r(z0), y1, z0], [l(z0), y1, z0], [0, 0, r(z1) - l(z1), run]);
  w.quad([l(z1), y0 - thick, z1], [r(z1), y0 - thick, z1], [r(z1), y0, z1], [l(z1), y0, z1]);
  w.quad([l(z0), y0 - thick, z0], [r(z0), y0 - thick, z0], [r(z1), y0 - thick, z1], [l(z1), y0 - thick, z1]);
  const side = (x: (z: number) => number, flip: boolean) => {
    const i = [
      w.vertex(x(z0), y0 - thick, z0, flip ? 1 : -1, 0, 0, 0, 0),
      w.vertex(x(z1), y0 - thick, z1, flip ? 1 : -1, 0, 0, z1 - z0, 0),
      w.vertex(x(z1), y0, z1, flip ? 1 : -1, 0, 0, z1 - z0, thick),
      w.vertex(x(z0), y1, z0, flip ? 1 : -1, 0, 0, 0, y1 - y0),
    ] as const;
    for (const [a, b, d] of [[0, 1, 2], [0, 2, 3]] as const) w.tri(i[a], i[flip ? d : b], i[flip ? b : d]);
  };
  if (c.wall.left === 'straight') side(l, false);
  if (c.wall.right === 'straight') side(r, true);
}

/** Two-sided upright cloth or sheet from x0 to x1, optionally swung out at the bottom. */
export function sheet(w: MeshWriter, x0: number, y0: number, x1: number, y1: number, z: number, swing = 0): void {
  w.quad([x0, y0, z + swing], [x1, y0, z + swing], [x1, y1, z], [x0, y1, z]);
  w.quad([x1, y0, z + swing], [x0, y0, z + swing], [x0, y1, z], [x1, y1, z]);
}

/** Cable between two local points, sagging in the middle. */
export function cable(w: MeshWriter, a: readonly [number, number, number], b: readonly [number, number, number], sag: number, r = 0.03, parts = 5): void {
  w.tube(
    Array.from({ length: parts + 1 }, (_, i) => {
      const t = i / parts;
      return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t] as const;
    }),
    r,
    3,
  );
}

/** Lumpy boulder. 60 triangles. */
export function boulder(w: MeshWriter, x: number, y: number, z: number, r: number, seed: number): void {
  const seg = 6;
  const rows = 5;
  const first = w.count;
  const s = Math.floor(seed * 1e6);
  const stretch = 0.75 + hash(s, 7) * 0.5;
  for (let j = 0; j <= rows; j++) {
    const a = (j / rows) * Math.PI;
    for (let i = 0; i <= seg; i++) {
      const pole = j === 0 || j === rows;
      const k = 0.78 + 0.44 * hash(s, pole ? 0 : i % seg, j);
      const b = ((i + (j % 2) * 0.5) / seg) * Math.PI * 2;
      const nx = Math.sin(a) * Math.cos(b);
      const ny = Math.cos(a);
      const nz = Math.sin(a) * Math.sin(b);
      w.vertex(x + nx * r * k * stretch, y + ny * r * k * 0.72, z + (nz * r * k) / stretch, nx, ny, nz, b * r, a * r);
    }
  }
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < seg; i++) {
      const a = first + j * (seg + 1) + i;
      const b = a + seg + 1;
      if (j < rows - 1) w.tri(a, b + 1, b);
      if (j > 0) w.tri(a, a + 1, b + 1);
    }
}
