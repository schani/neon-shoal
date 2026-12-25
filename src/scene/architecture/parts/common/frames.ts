import type { MeshWriter } from '../../../../engine';

interface Outline {
  foot: ArrayLike<number>;
  out: ArrayLike<number>;
}

/** Frame on edge k as seen from outside: x runs from corner k + 1 to corner k, z points out. Returns the length. */
export function edgeOut(w: MeshWriter, foot: ArrayLike<number>, k: number, y: number): number {
  return along(w, foot, (k + 1) % 4, k, y);
}

/** Frame on edge k as seen from the middle: x runs from corner k to corner k + 1, z points inwards. Returns the length. */
export function edgeIn(w: MeshWriter, foot: ArrayLike<number>, k: number, y: number): number {
  return along(w, foot, k, (k + 1) % 4, y);
}

function along(w: MeshWriter, foot: ArrayLike<number>, a: number, b: number, y: number): number {
  const dx = foot[b * 2]! - foot[a * 2]!;
  const dz = foot[b * 2 + 1]! - foot[a * 2 + 1]!;
  const l = Math.hypot(dx, dz) || 1;
  w.frame(foot[a * 2]!, y, foot[a * 2 + 1]!, dx / l, dz / l);
  return l;
}

/** The outline moved d metres outwards (negative: inwards). Corners inside the building stay put. */
export function pushed(c: Outline, d: number): Float32Array {
  return Float32Array.from({ length: 8 }, (_, i) => c.foot[i]! + c.out[i]! * d);
}

/** Every edge k moved inwards by its own distance. */
export function insetBy(foot: ArrayLike<number>, d: (k: number) => number): Float32Array {
  const out = new Float32Array(8);
  for (let k = 0; k < 4; k++) {
    const [x, z] = [foot[k * 2]!, foot[k * 2 + 1]!];
    const dir = (j: number) => {
      const dx = foot[j * 2]! - x;
      const dz = foot[j * 2 + 1]! - z;
      const l = Math.hypot(dx, dz) || 1;
      return [dx / l, dz / l] as const;
    };
    const [ax, az] = dir((k + 1) % 4);
    const [bx, bz] = dir((k + 3) % 4);
    const s = 1 / Math.max(0.3, Math.abs(ax * bz - az * bx));
    const [along, across] = [d((k + 3) % 4) * s, d(k) * s];
    out[k * 2] = x + ax * along + bx * across;
    out[k * 2 + 1] = z + az * along + bz * across;
  }
  return out;
}

/** All four edges moved inwards, whatever lies beyond them. */
export const shrunk = (foot: ArrayLike<number>, d: number): Float32Array => insetBy(foot, () => d);

/** Frame in the middle of a footprint with x along edges 0 and 2 (plus quarter turns). Returns half sizes of a rectangle that fits inside. */
export function centreFrame(w: MeshWriter, foot: ArrayLike<number>, y: number, turns = 0): { hx: number; hz: number } {
  const p = (k: number, i: number) => foot[(k % 4) * 2 + i]!;
  const cx = (p(0, 0) + p(1, 0) + p(2, 0) + p(3, 0)) / 4;
  const cz = (p(0, 1) + p(1, 1) + p(2, 1) + p(3, 1)) / 4;
  let rx = p(1, 0) + p(2, 0) - p(0, 0) - p(3, 0);
  let rz = p(1, 1) + p(2, 1) - p(0, 1) - p(3, 1);
  const l = Math.hypot(rx, rz) || 1;
  rx /= l;
  rz /= l;
  let a = l / 4;
  let b = Math.hypot(p(2, 0) + p(3, 0) - p(0, 0) - p(1, 0), p(2, 1) + p(3, 1) - p(0, 1) - p(1, 1)) / 4;
  for (let i = 0; i < turns % 4; i++) {
    [rx, rz] = [-rz, rx];
    [a, b] = [b, a];
  }
  let s = 1;
  for (let k = 0; k < 4; k++) {
    const dx = p(k + 1, 0) - p(k, 0);
    const dz = p(k + 1, 1) - p(k, 1);
    const n = Math.hypot(dx, dz) || 1;
    const dist = Math.abs((p(k, 0) - cx) * dz - (p(k, 1) - cz) * dx) / n;
    const nx = Math.abs(dz * rx - dx * rz) / n;
    const nz = Math.abs(dz * rz + dx * rx) / n;
    s = Math.min(s, dist / Math.max(1e-3, nx * a + nz * b));
  }
  w.frame(cx, y, cz, rx, rz);
  return { hx: a * s, hz: b * s };
}

/** Run `draw` in a nested frame moved to (x, y, z) and turned about y. */
export function at(w: MeshWriter, x: number, y: number, z: number, turn: number, draw: () => void): void {
  w.push().translate(x, y, z);
  if (turn) w.rotate('y', turn);
  draw();
  w.pop();
}
