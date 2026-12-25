import { Mat } from '../../../engine';
import type { StyleBuilder } from '../context';
import { band, bladeSign, doorUnit, type Hole, holedWall, parapet, streetDeck, standardQuay, streetClutter, windowUnit } from '../parts/common';

/** Neutral reference. Shows how the shared parts fit together; every real style replaces the methods it cares about. */
export const plain: StyleBuilder = {
  wall(w, c) {
    const e = c.wall.edge;
    const n = Math.max(1, Math.floor(c.w / 2.1));
    const sill = Math.max(0.9, c.rise + 0.15);
    const doorAt = c.door ? Math.floor(c.frnd(e, 1) * n) : -1;
    const holes: Hole[] = Array.from({ length: n }, (_, i) => {
      const x = (c.w * (i + 0.5)) / n;
      return i === doorAt ? { x0: x - 0.5, x1: x + 0.5, y0: 0, y1: 2.15 } : { x0: x - 0.55, x1: x + 0.55, y0: sill, y1: 2.5 };
    });
    w.surface(Mat.concrete, c.swatch.wall);
    holedWall(w, 0, 0, c.w, c.h, holes);
    w.surface(Mat.concrete, c.swatch.trim);
    band(w, c, c.h - 0.24, c.h, 0.12, 0.04);
    holes.forEach((h, i) => {
      if (i === doorAt) doorUnit(w, h, c.swatch.trim, 0xffc890);
      else windowUnit(w, h, c.rnd(i + e * 7), { frame: c.swatch.trim, sill: c.swatch.trim });
    });
    if (c.door && c.level === 1) {
      const d = holes[doorAt]!;
      streetClutter(w, [[0.2, d.x0 - 0.2], [d.x1 + 0.2, c.w - 0.2]], { swatch: c.swatch, rnd: (i) => c.frnd(e, 500 + i) });
    }
    if (c.level === 2 && c.frnd(e, 2) > 0.7) bladeSign(w, c.frnd(e, 3), 0.3, 0.3, 2.6, Math.min(1.4, c.opposite * 0.3), c.swatch.neon);
  },
  roof(w, c) {
    w.surface(Mat.concrete, c.swatch.trim).slab(c.foot, c.y);
    parapet(w, c, c.y, { height: 0.7, color: c.swatch.wall, cap: c.swatch.trim });
  },
  under(w, c) {
    w.surface(Mat.concrete, c.swatch.trim).slab(c.foot, c.y, false);
  },
  deck: (w, c) => void streetDeck(w, c),
  quay: (w, c) => standardQuay(w, c),
};
