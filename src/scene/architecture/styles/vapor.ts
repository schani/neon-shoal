import { Mat, type MeshWriter } from '../../../engine';
import type { StyleBuilder, WallCtx } from '../context';
import { bladeSign } from '../parts/common';
import { arcade, awning, balcony, brow, cornerLids, diner, motel, neonFloor, porthole, ribbon, ROUND, speedLines, spine, SPINE_HALF, spineBay } from '../parts/vapor/facade';
import { deck, quay, soffit } from '../parts/vapor/ground';
import { edgePath, mix, type Path, sweep } from '../parts/vapor/outline';
import { rooftop } from '../parts/vapor/rooftop';

/** Doors, shopfronts and entrances. */
function streetFront(w: MeshWriter, c: WallCtx, p: Path, x0: number, x1: number, arc: boolean): void {
  const t = c.crnd(40 + c.wall.edge);
  if (c.level === 1 && c.w > 4 && t < 0.36) diner(w, c, Math.max(p.x0, 0.35), Math.min(p.x1, c.w - 0.35));
  else if (c.level === 1 && c.w > 4 && t < 0.5) arcade(w, c, Math.max(p.x0, 0.2), Math.min(p.x1, c.w - 0.2));
  else motel(w, c, p, x0, x1, arc);
}

/** 1986, on the water: rounded corners, eyebrows, portholes and one endless neon tube. */
export const vapor: StyleBuilder = {
  wall(w, c) {
    const { swatch, h } = c;
    const edge = c.wall.edge;
    const p = edgePath(c, edge, ROUND);
    const arc = p.first > 0;
    w.surface(Mat.stucco, swatch.wall, { wear: 0.35 });
    sweep(w, p, [0, 0, h, 0]);
    if (arc) cornerLids(w, c);
    const x0 = arc ? p.x0 : 0.32;
    const x1 = p.x1 < c.w ? p.x1 : c.w - 0.32;
    const m = c.w / 2;
    const bands = c.crnd(1) < 0.68;
    const walkOut = c.door;
    const kind = c.w > 4 ? spine(c, edge) : 'none';

    if (c.level === 1) {
      w.surface(Mat.tile, mix(swatch.neon, 0x5a5068, 0.62), { wear: 0.35 });
      sweep(w, p, [0, 0.05, 0.3, 0.05, 0.3, 0]);
    }
    if (walkOut) streetFront(w, c, p, x0, x1, arc && bands);
    if (kind !== 'none') {
      spineBay(w, c, kind, walkOut ? 2.62 : 0, h);
      if (c.level === 2 && kind === 'fins' && c.opposite > 5) bladeSign(w, c.frnd(edge, 2), m, 0.3, 2.7, 1.9, swatch.neon, 0.42, 0.5);
      if (!walkOut && bands) {
        ribbon(w, c, p, x0, m - SPINE_HALF - 0.45, arc);
        ribbon(w, c, p, m + SPINE_HALF + 0.45, x1, false);
      }
    } else if (!walkOut && c.rise < 1.5) {
      if (bands) {
        if (!neonFloor(c.level) && c.w > 4.4 && c.opposite > 7 && !c.wall.walkOut && c.crnd(50 + edge) < 0.3) {
          balcony(w, c);
          ribbon(w, c, p, x0, m - 1.7, arc);
          ribbon(w, c, p, m + 1.7, x1, false);
        } else ribbon(w, c, p, x0, x1, arc);
      } else {
        const n = c.w > 4.6 ? 3 : 2;
        for (let i = 0; i < n; i++) porthole(w, c, m + (i - (n - 1) / 2) * 1.35, 1.6, 0.46, c.rnd(65 + edge * 4 + i));
      }
    } else if (walkOut && c.level > 1) awning(w, m - 0.95, m + 0.95, 2.5, 0.9, mix(swatch.neon2, 0xffffff, 0.2), 0xffffff);
    brow(w, c, p);
    if (!bands || c.above === 0) speedLines(w, p, BROW_TOP, bands ? swatch.trim : mix(swatch.neon2, swatch.wall, 0.45));
  },
  ledge: (w, c) => w.surface(Mat.stucco, mix(c.swatch.trim, 0x9a9498, 0.35), { wear: 0.4 }),
  roof: rooftop,
  under: soffit,
  deck,
  quay,
};

const BROW_TOP = 2.86;
