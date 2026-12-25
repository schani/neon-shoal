import { Mat, type MatId, type MeshWriter } from '../../../../engine';
import type { WallCtx } from '../../context';
import type { Hole } from './facade';
import { FLUORESCENT, nits } from './lamps';
import { packedShelf, SUNDRIES } from './wares';

/** A modelled room behind an opening: open to the front at depth z0. */
export interface Nook {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  z0: number;
  depth: number;
  wall: MatId;
  wallColor: number;
  floor: MatId;
  floorColor: number;
  ceiling?: number;
}

/** Back, sides, floor and ceiling of a nook. */
export function nook(w: MeshWriter, { x0, x1, y0, y1, z0, depth, wall, wallColor, floor, floorColor, ceiling = 0x77746a }: Nook): void {
  const z = z0 - depth;
  w.stream('core').surface(wall, wallColor, { wear: 0.75 });
  w.rect(x0, y0, x1, y1, z);
  w.quad([x0, y0, z0], [x0, y0, z], [x0, y1, z], [x0, y1, z0]);
  w.quad([x1, y0, z], [x1, y0, z0], [x1, y1, z0], [x1, y1, z]);
  w.surface(floor, floorColor, { wear: 0.8 }).quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z], [x0, y0, z]);
  w.surface(Mat.plaster, ceiling, { wear: 0.9 }).quad([x0, y1, z], [x1, y1, z], [x1, y1, z0], [x0, y1, z0]);
}

/** Bare fluorescent batten under a ceiling, along x or z, with the light it gives. */
export function batten(w: MeshWriter, x: number, y: number, z: number, length: number, { color = FLUORESCENT, glow = 0.5, axis = 'x' as 'x' | 'z', shadow = 0.5, mode = 1 as 0 | 1 | 2, light = true } = {}): void {
  const l = length / 2;
  const box = (a: number, b: number, y0: number, y1: number, skip: string) => (axis === 'x' ? w.box(x - a, y0, z - b, x + a, y1, z + b, skip) : w.box(x - b, y0, z - a, x + b, y1, z + a, skip));
  w.stream('detail').surface(Mat.metal, 0xa9a79c, { wear: 0.7 });
  box(l + 0.03, 0.028, y - 0.045, y, 't');
  w.stream('core').surface(Mat.neon, color, { glow });
  const p = (s: number) => (axis === 'x' ? ([x + s * l, y - 0.066, z] as const) : ([x, y - 0.066, z + s * l] as const));
  w.tube([p(-1), p(1)], 0.014, 6);
  if (light) w.light('tube', x, y - 0.09, z, { color, power: nits(glow) * 1.6, along: axis === 'x' ? [1, 0, 0] : [0, 0, 1], w: length, h: 0.04, mode, shadow });
}

/** Flight of steps rising away from the viewer. */
export function steps(w: MeshWriter, x0: number, x1: number, y: number, z: number, count: number, rise = 0.17, going = 0.25): void {
  for (let i = 0; i < count; i++) {
    const [a, b] = [y + i * rise, z - i * going];
    w.rect(x0, a, x1, a + rise, b);
    w.quad([x0, a + rise, b], [x1, a + rise, b], [x1, a + rise, b - going], [x0, a + rise, b - going]);
  }
}

/** Shelf boards on a back wall with packets, soap and batteries, or with bottles of the given colours. */
export function stockedShelves(w: MeshWriter, x0: number, x1: number, ys: readonly number[], z: number, deep: number, rnd: (i: number) => number, board = 0x4a3a2c, bottles?: readonly number[]): void {
  let k = 0;
  for (const [row, y] of ys.entries()) {
    w.stream('detail').surface(Mat.timber, board, { wear: 0.6 }).box(x0, y - 0.03, z, x1, y, z + deep, 'klr');
    if (!bottles) packedShelf(w, x0 + 0.03, x1 - 0.03, y, (ys[row + 1] ?? y + 0.4) - y - 0.04, z + deep * 0.9, deep * 0.7, (i) => rnd(i + row * 60), SUNDRIES);
    for (let x = x0 + 0.04; bottles && x < x1 - 0.08 && k < 60; ) {
      const width = 0.07 + rnd(k++) * 0.02;
      const h = 0.2 + rnd(k + 90) * 0.1;
      if (rnd(k + 180) > 0.16) {
        w.surface(Mat.plastic, bottles[Math.floor(rnd(k + 270) * bottles.length)]!, { wear: 0.1 });
        w.cylinder(x + width / 2, y, z + deep * 0.55, y + h * 0.7, width * 0.42, width * 0.42, 5, 'none').cylinder(x + width / 2, y + h * 0.7, z + deep * 0.55, y + h, width * 0.4, width * 0.14, 5, 'none');
      }
      x += width + (rnd(k + 360) < 0.12 ? 0.12 : 0.008);
    }
  }
}

/** One wall of a room may open into a modelled shop: the other sides end at their glass or shutter. */
export function showsRoom(c: WallCtx): boolean {
  const sides = [0, 1, 2, 3].filter((k) => !c.town.has(c.town.neighbor(c.cell, k), c.level));
  return sides[Math.floor(c.crnd(406) * sides.length)] === c.wall.edge;
}

/** How deep a shop can be before it breaks through the wall around a sharp corner. */
export function roomBehind(c: WallCtx, h: Hole, want: number): number {
  const cot = (m: number) => (m > 1 ? (m * m - 1) / (2 * m) : 0);
  const [l, r] = [c.wall.left === 'convex' ? cot(c.ml) : 0, c.wall.right === 'convex' ? cot(c.mr) : 0];
  return Math.min(want, l > 0 ? (h.x0 - 0.12) / l - 0.3 : want, r > 0 ? (c.w - h.x1 - 0.12) / r - 0.3 : want);
}
