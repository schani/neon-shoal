import { Mat, type MeshWriter } from '../../../../engine';
import type { RoomCtx } from '../../context';
import { hazard, SODIUM, steel } from './look';
import { downlight } from '../common';

/** Nothing stands or hangs above this level across edge k. */
export const clearOver = (c: Pick<RoomCtx, 'town' | 'cell' | 'level'>, k: number): boolean => c.town.top(c.town.neighbor(c.cell, k)) <= c.level;

/** Point the frame out of the footprint through the middle of edge k. Returns the distance from the centre to the edge. */
export function facing(w: MeshWriter, c: RoomCtx, k: number, y: number): number {
  const j = (k + 1) % 4;
  const mx = (c.foot[k * 2]! + c.foot[j * 2]!) / 2 - c.cx;
  const mz = (c.foot[k * 2 + 1]! + c.foot[j * 2 + 1]!) / 2 - c.cz;
  const l = Math.hypot(mx, mz) || 1;
  w.frame(c.cx, y, c.cz, mx / l, mz / l);
  return l;
}

/** Jib crane on a mast at the frame's origin, boom along +x, a crate on its hook. */
export function crane(w: MeshWriter, c: RoomCtx, h: number, reach: number, drop: number): void {
  w.stream('core');
  steel(w, c.swatch).box(-0.5, 0, -0.5, 0.5, 0.35, 0.5, 'b');
  w.surface(Mat.metal, 0xd0a02a, { wear: 0.55 });
  w.box(-0.22, 0.35, -0.22, 0.22, h, 0.22, 'b');
  for (const z of [-0.2, 0.14]) w.box(-1.7, h, z, reach, h + 0.1, z + 0.06, '');
  w.box(-1.7, h + 0.55, -0.03, reach - 0.6, h + 0.63, 0.03, '');
  const n = 5;
  for (let i = 0; i < n; i++) {
    const a = -1.2 + ((reach + 0.4) * i) / n;
    const b = a + (reach + 0.4) / n / 2;
    for (const [p, q, y0, y1] of [[a, b, h + 0.08, h + 0.58], [b, 2 * b - a, h + 0.58, h + 0.08]] as const) {
      w.quad([p, y0, 0.03], [q, y1, 0.03], [q, y1 + 0.09, 0.03], [p, y0 + 0.09, 0.03]);
      w.quad([q, y1, -0.03], [p, y0, -0.03], [p, y0 + 0.09, -0.03], [q, y1 + 0.09, -0.03]);
    }
  }
  w.surface(Mat.concrete, 0x5c5f5d, { wear: 0.7 }).box(-1.95, h - 0.5, -0.4, -1.15, h + 0.3, 0.4, '');
  hazard(w).box(reach - 0.3, h - 0.05, -0.24, reach, h + 0.2, 0.24, '');
  const hook = reach - 0.9;
  w.stream('detail').surface(Mat.darkMetal, 0x1c1f20).box(hook - 0.03, h - drop, -0.03, hook + 0.03, h, 0.03, 'tb');
  w.stream('core').surface(Mat.wood, 0x8a6a48, { wear: 0.6 }).box(hook - 0.45, h - drop - 0.95, -0.45, hook + 0.45, h - drop - 0.2, 0.45, '');
  w.surface(Mat.neon, SODIUM, { glow: 0.5 }).box(hook - 0.5, h - 0.1, -0.12, hook - 0.2, h - 0.03, 0.12, 't');
  downlight(w, hook - 0.35, h - 0.12, 0, SODIUM, 900, 0.8, { w: 0.24, shadow: 1 });
}
