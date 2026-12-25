import type { MeshWriter } from '../../../../engine';

/** Nobody walks through this rectangle of the current frame; the way past it lies towards +z. */
export function blocked(w: MeshWriter, x0: number, z0: number, x1: number, z1: number): void {
  const r = Math.min(x1 - x0, z1 - z0) / 2;
  const [cx, cz] = [(x0 + x1) / 2, (z0 + z1) / 2];
  const [ex, ez] = [(x1 - x0) / 2 - r, (z1 - z0) / 2 - r];
  const n = Math.ceil((2 * Math.max(ex, ez)) / Math.max(0.3, r * 1.2));
  for (let i = 0; i <= n; i++) {
    const t = n ? (2 * i) / n - 1 : 0;
    w.anchor('block', cx + ex * t, 0, cz + ez * t, r);
  }
}

/** People waiting one behind the other along x, from (x, z) away from the counter: `side` 1 to the right, -1 to the left. */
export function queue(w: MeshWriter, x: number, z: number, n: number, side: number): void {
  for (let i = 0; i < n; i++) {
    w.push().translate(x + side * i * 0.62, 0, z + Math.sin(i * 2.4 + x) * 0.07).rotate('y', (-side * Math.PI) / 2);
    w.anchor('queue', 0, 0, 0).pop();
  }
}

/** Somebody with their back to +z: over a railing, at a stove. */
export function facing(w: MeshWriter, kind: 'lean' | 'stall', x: number, z: number): void {
  w.push().translate(x, 0, z).rotate('y', Math.PI).anchor(kind, 0, 0, 0).pop();
}
