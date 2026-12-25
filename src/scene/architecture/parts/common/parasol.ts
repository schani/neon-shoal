import { Mat, type MeshWriter } from '../../../../engine';

/** Market parasol 2.8 m across with its foot at x, z. Its hem hangs at 2.42 m, over people with umbrellas of their own. */
export function parasol(w: MeshWriter, x: number, z: number, seed: number, color: number, stripe = color): void {
  const r = (i: number) => (seed * (9.7 + i * 4.3) + i * 0.37) % 1;
  const [n, R, hub, rim] = [8, 1.32 + r(0) * 0.14, 3.12 + r(1) * 0.1, 2.56];
  w.push().translate(x, 0, z);
  w.stream('detail').surface(Mat.concrete, 0x8a877f, { wear: 0.9 }).cylinder(0, 0, 0, 0.09, 0.27, 0.25, 12, 'top');
  w.surface(Mat.galvanised, 0x8d9294, { wear: 0.8 }).cylinder(0, 0.09, 0, 0.42, 0.032, 0.032, 8, 'top');
  w.translate(0, 0.09, 0).rotate('z', (r(2) - 0.5) * 0.05).rotate('y', r(3) * 6);
  w.surface(Mat.timber, 0x8f7a58, { wear: 0.7 }).cylinder(0, 0, 0, hub - 0.03, 0.024, 0.022, 8, 'top');
  const spoke = (i: number): [number, number] => [Math.cos((i / n) * 6.2832), Math.sin((i / n) * 6.2832)];
  const [y0, y1] = [rim - 0.09, hub - 0.09];
  for (let i = 0; i < n; i++) {
    const [c, s] = spoke(i);
    w.tube([[c * R * 0.98, y0 - 0.02, s * R * 0.98], [0, y1 - 0.03, 0]], 0.009, 4).tube([[c * R * 0.52, y0 + (y1 - y0) * 0.46, s * R * 0.52], [0, y0 - 0.22, 0]], 0.007, 3);
  }
  // Cloth sags between the ribs; the hem is a little ragged.
  w.stream('foliage');
  for (let i = 0; i < n; i++) {
    w.surface(Mat.tarp, i % 2 ? color : stripe, { wear: 0.7 });
    const row = [0, 0.5, 1].map((u) => {
      const [a, b] = [spoke(i), spoke(i + 1)];
      const [c, s] = [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
      const slack = u === 0.5 ? 0.045 : 0;
      const at = (t: number, y: number, v: number) => w.vertex(c * R * t, y, s * R * t, c * 0.45, 0.89, s * 0.45, (i + u) * 0.9, v);
      return [at(0.5, (y0 + y1) / 2 + 0.03 - slack, 0.7), at(1, y0 - slack, 1.4), at(1.01, y0 - 0.13 + (u === 0.5 ? 0.02 : 0), 1.55)];
    });
    const top = w.vertex(0, y1, 0, 0, 1, 0, (i + 0.5) * 0.9, 0);
    for (const [p, q] of [[row[0]!, row[1]!], [row[1]!, row[2]!]] as const) {
      w.tri(p[0]!, top, q[0]!);
      for (const j of [0, 1]) {
        w.tri(p[j]!, q[j]!, q[j + 1]!);
        w.tri(p[j]!, q[j + 1]!, p[j + 1]!);
      }
    }
  }
  w.pop();
}
