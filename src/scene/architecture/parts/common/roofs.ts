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
  const blunt = 0.018;
  const [capOut, capIn] = [pushed(c, over), pushed(c, -thick - over)];
  const [topOut, topIn] = [pushed(c, over - blunt), pushed(c, -thick - over + blunt)];
  w.push().frame(0, 0, 0);
  for (let k = 0; k < 4; k++) {
    if (c.edges[k] !== 'open') continue;
    /** Strip from line a at y0 up to line b at y1, seen from outside, or from the roof when `inwards`. */
    const strip = (a: Float32Array, y0: number, b: Float32Array, y1: number, inwards: boolean) => {
      const [p, q] = ends(c, a, k, inwards);
      const [r, s] = ends(c, b, k, inwards);
      w.quad([p[0], y0, p[1]], [q[0], y0, q[1]], [s[0], y1, s[1]], [r[0], y1, r[1]]);
    };
    const top = y + height;
    w.surface(mat, color);
    strip(c.foot, y, c.foot, top, false);
    strip(inner, y, inner, top, true);
    if (cap === undefined) strip(c.foot, top, inner, top, false);
    else {
      const t = 0.1;
      w.surface(Mat.concrete, cap, { wear: 0.8 });
      strip(c.foot, top, capOut, top, false);
      strip(capOut, top, capOut, top + t - blunt, false);
      strip(capOut, top + t - blunt, topOut, top + t, false);
      strip(topOut, top + t, topIn, top + t, false);
      strip(capIn, top + t - blunt, topIn, top + t, true);
      strip(capIn, top, capIn, top + t - blunt, true);
    }
    // The roof next door may have another rim, or none.
    for (const [side, next] of [(k + 1) % 4, (k + 3) % 4].entries()) {
      if (c.edges[next] !== 'joined') continue;
      const [a, b] = side ? [c.foot, inner] : [inner, c.foot];
      const [p, q] = [ends(c, a, k, false)[side]!, ends(c, b, k, false)[side]!];
      const high = cap === undefined ? top : top + 0.1;
      w.surface(mat, color).quad([p[0], y, p[1]], [q[0], y, q[1]], [q[0], high, q[1]], [p[0], high, p[1]]);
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
