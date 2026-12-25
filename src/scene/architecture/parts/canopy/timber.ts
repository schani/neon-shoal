import { Mat, type MeshWriter } from '../../../../engine';
import type { Hole } from '../common';
import { bulb } from '../common';

type P = readonly [number, number, number];

/** Boards come this many times longer than drawn, or short joints read as bricks. */
const LONG = 3;

/** Boarded wall in the plane z = 0 with openings `deep` metres into it. Boards stand up or lie flat. */
export function boards(w: MeshWriter, wide: number, tall: number, holes: readonly Hole[], upright: boolean, deep = 0.14): void {
  const panel = (x0: number, y0: number, x1: number, y1: number) => {
    if (x1 - x0 < 1e-3 || y1 - y0 < 1e-3) return;
    // Straight to vertices: the writer would take a small panel for one timber.
    const corner = (x: number, y: number) => (upright ? w.vertex(x, y, 0, 0, 0, 1, y / LONG, -x) : w.vertex(x, y, 0, 0, 0, 1, x / LONG, y));
    const i = corner(x0, y0);
    corner(x1, y0);
    corner(x1, y1);
    corner(x0, y1);
    w.tri(i, i + 1, i + 2);
    w.tri(i, i + 2, i + 3);
  };
  let x = 0;
  for (const h of [...holes].sort((a, b) => a.x0 - b.x0)) {
    panel(x, 0, h.x0, tall);
    panel(h.x0, 0, h.x1, h.y0);
    panel(h.x0, h.y1, h.x1, tall);
    if (h.y0 > 0) w.quad([h.x0, h.y0, 0], [h.x1, h.y0, 0], [h.x1, h.y0, -deep], [h.x0, h.y0, -deep]);
    w.quad([h.x0, h.y1, -deep], [h.x1, h.y1, -deep], [h.x1, h.y1, 0], [h.x0, h.y1, 0]);
    w.quad([h.x0, h.y0, 0], [h.x0, h.y0, -deep], [h.x0, h.y1, -deep], [h.x0, h.y1, 0]);
    w.quad([h.x1, h.y0, -deep], [h.x1, h.y0, 0], [h.x1, h.y1, 0], [h.x1, h.y1, -deep]);
    x = h.x1;
  }
  panel(x, 0, wide, tall);
}

/** Slack string of warm bulbs between two points, one light in the middle. */
export function festoon(w: MeshWriter, a: P, b: P, sag: number, color = 0xffc070, bulbs = 5): void {
  const at = (t: number): [number, number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
  w.stream('detail').surface(Mat.darkMetal, 0x26241f).tube(Array.from({ length: 6 }, (_, i) => at(i / 5)), 0.018, 3);
  w.surface(Mat.neon, color, { glow: 0.34 });
  for (let i = 0; i < bulbs; i++) {
    const [x, y, z] = at((i + 0.5) / bulbs);
    w.cylinder(x, y - 0.17, z, y - 0.03, 0.075, 0.045, 5, 'none');
  }
  const [x, y, z] = at(0.5);
  bulb(w, x, y - 0.1, z, color, 16 * bulbs, { w: 0.8 });
}
