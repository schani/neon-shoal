import { type MatId, Mat, type MeshWriter } from '../../../../engine';
import type { EdgeKind, RoomCtx } from '../../context';
import { pushed } from './frames';

interface Top extends RoomCtx {
  edges: readonly [EdgeKind, EdgeKind, EdgeKind, EdgeKind];
}

export interface ParapetLook {
  height: number;
  thick?: number;
  mat?: MatId;
  color: number;
  /** Coping colour; it projects a little on both sides. */
  cap?: number;
}

/** Wall around the open edges of a flat roof, mitred at corners and running into taller neighbours. World frame. */
export function parapet(w: MeshWriter, c: Top, y: number, look: ParapetLook): void {
  const { height, thick = 0.22, mat = Mat.concrete, color, cap } = look;
  const inner = pushed(c, -thick);
  const over = 0.06;
  const capOut = pushed(c, over);
  const capIn = pushed(c, -thick - over);
  w.push().frame(0, 0, 0);
  for (let k = 0; k < 4; k++) {
    if (c.edges[k] !== 'open') continue;
    const wall = (a: Float32Array, y0: number, y1: number, inwards: boolean) => {
      const [p, q] = ends(c, a, k, inwards);
      w.quad([p[0], y0, p[1]], [q[0], y0, q[1]], [q[0], y1, q[1]], [p[0], y1, p[1]]);
    };
    const top = (a: Float32Array, b: Float32Array, y0: number) => {
      const [p, q] = ends(c, a, k, false);
      const [r, s] = ends(c, b, k, false);
      w.quad([p[0], y0, p[1]], [q[0], y0, q[1]], [s[0], y0, s[1]], [r[0], y0, r[1]]);
    };
    w.surface(mat, color);
    wall(c.foot, y, y + height, false);
    wall(inner, y, y + height, true);
    if (cap === undefined) top(c.foot, inner, y + height);
    else {
      const t = 0.1;
      w.surface(Mat.concrete, cap);
      wall(capOut, y + height, y + height + t, false);
      wall(capIn, y + height, y + height + t, true);
      top(capOut, capIn, y + height + t);
    }
  }
  w.pop();
}

/** World xz of an open edge's two ends (seen from outside: left, right), extended into a taller neighbour's wall. */
function ends(c: Top, line: Float32Array, k: number, inwards: boolean): [[number, number], [number, number]] {
  const j = (k + 1) % 4;
  const l: [number, number] = [line[j * 2]!, line[j * 2 + 1]!];
  const r: [number, number] = [line[k * 2]!, line[k * 2 + 1]!];
  const dx = r[0] - l[0];
  const dz = r[1] - l[1];
  const s = 0.36 / (Math.hypot(dx, dz) || 1);
  if (c.edges[j] === 'abuts') {
    l[0] -= dx * s;
    l[1] -= dz * s;
  }
  if (c.edges[(k + 3) % 4] === 'abuts') {
    r[0] += dx * s;
    r[1] += dz * s;
  }
  return inwards ? [r, l] : [l, r];
}
