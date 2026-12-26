import { Mat, type MeshWriter } from '../../../../engine';
import type { Feature } from '../../plan';
import type { WallCtx } from '../../context';
import { doorLight } from './doorLights';
import { buildingSign, signFace } from './signage';

export interface Hole {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/**
 * Wall rectangle at depth z with rectangular holes and reveals `deep` metres into the wall, in the current surface.
 * Holes must not overlap in x. Draw panes and doors at z - deep afterwards.
 */
export function holedWall(w: MeshWriter, x0: number, y0: number, x1: number, y1: number, holes: readonly Hole[], deep = 0.18, z = 0): void {
  let x = x0;
  for (const h of [...holes].sort((a, b) => a.x0 - b.x0)) {
    if (h.x0 > x + 1e-3) w.rect(x, y0, h.x0, y1, z);
    if (h.y0 > y0 + 1e-3) {
      w.rect(h.x0, y0, h.x1, h.y0, z);
      w.quad([h.x0, h.y0, z], [h.x1, h.y0, z], [h.x1, h.y0, z - deep], [h.x0, h.y0, z - deep]);
    }
    if (h.y1 < y1 - 1e-3) {
      w.rect(h.x0, h.y1, h.x1, y1, z);
      w.quad([h.x0, h.y1, z - deep], [h.x1, h.y1, z - deep], [h.x1, h.y1, z], [h.x0, h.y1, z]);
    }
    w.quad([h.x0, h.y0, z], [h.x0, h.y0, z - deep], [h.x0, h.y1, z - deep], [h.x0, h.y1, z]);
    w.quad([h.x1, h.y0, z - deep], [h.x1, h.y0, z], [h.x1, h.y1, z], [h.x1, h.y1, z - deep]);
    x = h.x1;
  }
  if (x1 > x + 1e-3) w.rect(x, y0, x1, y1, z);
}

/** Door leaf for a hole reaching the ground, with a lamp above and an anchor for people; r tells its lamp from the next. */
export function doorUnit(w: MeshWriter, c: WallCtx, h: Hole, color: number, r: number, z = 0, deep = 0.18): void {
  const back = z - deep;
  w.stream('core').surface(Mat.panel, color, { wear: 0.6 }).rect(h.x0, h.y0, h.x1, h.y1, back);
  w.stream('detail').surface(Mat.metal, 0xb8bcc0);
  w.box(h.x1 - 0.2, h.y0 + 0.95, back, h.x1 - 0.14, h.y0 + 1.25, back + 0.07);
  w.surface(Mat.darkMetal, 0x2a2d30).rect(h.x0 + 0.08, h.y0 + 0.08, h.x1 - 0.08, h.y0 + 0.4, back + 0.01);
  const x = (h.x0 + h.x1) / 2;
  doorLight(w, c, x, Math.min(h.y1 + 0.26, c.h - 0.3), z, r, 90);
  w.anchor('door', x, h.y0, z + 0.7);
}

/** Rectangle whose texture runs sideways, so that vertical corrugation becomes horizontal slats. */
export function slats(w: MeshWriter, x0: number, y0: number, x1: number, y1: number, z: number): void {
  const i = w.vertex(x0, y0, z, 0, 0, 1, y0, x0);
  w.vertex(x1, y0, z, 0, 0, 1, y0, x1);
  w.vertex(x1, y1, z, 0, 0, 1, y1, x1);
  w.vertex(x0, y1, z, 0, 0, 1, y1, x0);
  w.tri(i, i + 1, i + 2);
  w.tri(i, i + 2, i + 3);
}

/** Advertisement on a bare wall, several floors tall, that outlived its trade. */
export function fadedAd(w: MeshWriter, c: WallCtx, { whole, x0, x1, y0, y1, r }: Feature): void {
  const slot = buildingSign(c, 'tall', r(101), { kinds: ['painted'] });
  const { aspect } = slot;
  const height = Math.min(whole.y1 - whole.y0 - 0.5, (whole.x1 - whole.x0 - 0.2) / aspect);
  const [l, b] = [(whole.x0 + whole.x1 - height * aspect) / 2, whole.y0 + 0.2 + (whole.y1 - whole.y0 - height - 0.3) * r(100)];
  signFace(w.stream('core'), slot, (s, t) => [l + height * aspect * s, b + height * t, 0.006], { glow: 0, wear: 0.9 }, [(x0 - l) / (height * aspect), (y0 - b) / height, (x1 - l) / (height * aspect), (y1 - b) / height]);
}
