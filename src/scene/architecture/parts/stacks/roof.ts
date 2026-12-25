import { Mat, type MatId, type MeshWriter } from '../../../../engine';
import type { RoofCtx } from '../../context';
import {
  antenna,
  block,
  canopy,
  centreFrame,
  clothesline,
  dish,
  edgeOut,
  hvac,
  openEdge,
  parapet,
  planter,
  roofSign,
  shack,
  shade,
  skylight,
  strip,
  ventPipe,
  waterTank,
} from '../common';
import { CLOTHES, finish, signColor } from './look';

/** Flat roof with a parapet and whatever forty years of tenants carried up there. */
export function stacksRoof(w: MeshWriter, c: RoofCtx): void {
  const { mat, color } = finish(c);
  w.surface(Mat.concrete, shade(c.swatch.trim, 0.12), { wear: 0.85 }).slab(c.foot, c.y);
  const height = 0.5 + Math.floor(c.crnd(700) * 3) * 0.2;
  parapet(w, c, c.y, { height, mat, color, cap: shade(c.swatch.trim, 0.05) });
  if (c.crnd(698) < 0.22 && c.level > 1) {
    const color = signColor(c, c.crnd(699));
    for (let k = 0; k < 4; k++) {
      if (c.edges[k] !== 'open') continue;
      const l = edgeOut(w, c.foot, k, c.y);
      strip(w, 0.1, height * 0.5, l - 0.1, height * 0.5 + 0.09, 0.02, color, 1.6, 0.4);
    }
    w.frame(c.cx, c.y, c.cz);
  }
  if (c.reserved) return;

  const low = c.headroom < 5;
  const tall = c.level >= 3;
  const { hx, hz } = centreFrame(w, c.foot, c.y, Math.floor(c.crnd(701) * 4));
  const ax = hx - 0.45;
  const az = hz - 0.45;
  const pick = c.crnd(702);

  // One big thing on the left, smaller ones on the right.
  if (low) hvac(w, -ax * 0.4, 0, 1.6, 1.1, 0.9);
  else if (pick < 0.3) {
    shack(w, -ax * 0.42, -az * 0.25, ax * 1.05, az * 1.1, 2.1, [0x8a6a50, 0x5f7f86, 0x8d8a80, 0x7a4a3c][Math.floor(c.crnd(703) * 4)]!, c.crnd(704));
    if (c.crnd(705) < 0.6) dish(w, -ax * 0.3, 2.35, -az * 0.4, 0.42, c.crnd(706) * 6, 0xb9bec0);
  } else if (pick < 0.55) waterTank(w, -ax * 0.4, -az * 0.3, 0.85, 1.7, [0x7d8a8c, 0x5a7f8a, 0x8c6a58][Math.floor(c.crnd(707) * 3)]!, tall ? 1.3 : 0.7);
  else if (pick < 0.75) stairHead(w, c, -ax * 0.4, -az * 0.3, mat === Mat.tile ? Mat.stucco : mat, color);
  else if (pick < 0.88) {
    canopy(w, -ax * 0.35, 0, ax * 1.1, az * 1.3, 2.1, 0x4f7f8a);
    planter(w, -ax * 0.35, 0, -0.3, ax, 0x6d6f6a, c.crnd(708));
  } else skylight(w, -ax * 0.35, 0, 1.7, 1.7, 0.7 + c.crnd(709) * 0.3, 0x5a6265);

  if (c.crnd(710) < 0.5) hvac(w, ax * 0.55, -az * 0.55, 1.5, 0.95, 0.95, 0x8f9698);
  else ventPipe(w, ax * 0.6, -az * 0.6, 0.9 + c.crnd(711), 0.14, c.crnd(712) < 0.4);
  if (!low && c.crnd(713) < 0.45) clothesline(w, ax * 0.05, ax, az * 0.45, 1.9, (i) => c.crnd(720 + i), CLOTHES);
  else if (c.crnd(714) < 0.5) ventPipe(w, ax * 0.7, az * 0.5, 0.6, 0.1, false);
  if (!low && c.crnd(715) < 0.5) antenna(w, ax * 0.92, -az * 0.92, 2.2 + c.crnd(716) * 2.4 + (tall ? 1 : 0), c.crnd(717), tall && c.crnd(718) < 0.5 ? 0xff3030 : undefined);
  if (c.crnd(719) < 0.35) dish(w, ax * 0.85, height, az * 0.92, 0.4, c.crnd(740) * 6);

  // Services that wander from the plant to the parapet.
  if (c.crnd(750) < 0.6) {
    w.stream('detail').surface(Mat.metal, 0x868e8f, { wear: 0.8 });
    const z = az * (c.crnd(751) - 0.3);
    w.tube([[-ax * 0.2, 0.18, -az * 0.1], [ax * 0.25, 0.18, z], [ax, 0.18, z], [ax, height + 0.2, z]], 0.07, 5);
    w.tube([[-ax * 0.2, 0.14, 0], [ax * 0.2, 0.14, z + 0.25], [ax, 0.14, z + 0.25]], 0.05, 4);
  }
  if (!low) for (let i = 0; i < 3; i++) if (c.crnd(752 + i) < 0.45) antenna(w, -ax * (0.95 - i * 0.55), az * 0.96, 1.6 + c.crnd(756 + i) * 1.8, c.crnd(760 + i));
  if (c.crnd(764) < 0.35) for (let i = 0; i < 3; i++) planter(w, -ax * 0.55 + i * ax * 0.45, 0, az * 0.72, 0.8, 0x7a6a58, c.crnd(765 + i));

  if (!low && c.level >= 2 && c.crnd(741) < (tall ? 0.34 : 0.16)) {
    const k = openEdge(c, Math.floor(c.crnd(742) * 4));
    if (k >= 0) roofSign(w, c.foot, k, c.y, 1.7, c.crnd(743), signColor(c, c.crnd(744)));
  }
}

/** Top of the stairwell with a lit door. */
function stairHead(w: MeshWriter, c: RoofCtx, x: number, z: number, mat: MatId, color: number): void {
  w.stream('core').surface(mat, shade(color, -0.05), { wear: 0.7 });
  block(w, x - 0.95, 0, z - 0.95, x + 0.95, 2.45, z + 0.95, 0.05);
  w.surface(Mat.concrete, c.swatch.trim).box(x - 1.1, 2.4, z - 1.1, x + 1.1, 2.55, z + 1.25, '');
  w.surface(Mat.panel, 0x4c6468, { wear: 0.7 }).rect(x - 0.45, 0, x + 0.45, 2.05, z + 0.965);
  w.surface(Mat.neon, 0xffc890, { glow: 0.45 }).box(x - 0.2, 2.18, z + 0.95, x + 0.2, 2.28, z + 1.08);
  w.emit(x, 2, z + 1.4, 0xffc890, 2.5);
}
