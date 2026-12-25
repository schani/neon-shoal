import type { MeshWriter } from '../../../../engine';
import type { WallCtx } from '../../context';
import { bladeSign, signSeed, signStack } from '../common';
import { signColor } from './building';

/** Signs on brackets over the street, thickest between the second and the sixth floor, each at its own depth. */
export function signs(w: MeshWriter, c: WallCtx): void {
  const e = c.wall.edge;
  if (c.opposite < 4.5 || c.rise > 0 || !c.grounded || !c.town.has(c.wall.outCell, 0)) return;
  const left = c.wall.left !== 'concave' && (c.wall.right === 'concave' || c.frnd(e, 300) < 0.5);
  if (!left && c.wall.right === 'concave') return;
  const slot = [2, 4, 6].indexOf(c.level);
  if (slot < 0) return;
  const reach = Math.min(1.9, c.opposite * 0.24);
  // Whatever its colour, as long as it is not that of the corner before.
  const any = { color: undefined };
  const pick = (k: number) => signSeed(c, e * 5 + k);
  if (slot === 0 && c.above > 0 && c.opposite >= 7 && c.frnd(e, 324) < 0.18) {
    signStack(w, pick(0), left ? 0.2 : c.w - 0.2, 0.25, Math.min(c.above + 1, 3) * c.h - 0.7, reach, signColor(c, c.frnd(e, 326)), 0.1);
    return;
  }
  if (c.frnd(e, 301 + slot) < 0.55 - slot * 0.16) {
    const floors = Math.min(c.above + 1, slot === 2 ? 3 : 2);
    const stand = c.frnd(e, 303 + slot) < 0.4 ? 0.9 : 0.1;
    bladeSign(w, pick(1 + slot), left ? 0.2 : c.w - 0.2, 0.3, floors * c.h - 0.9, Math.min(reach, stand + 1.1), signColor(c, c.frnd(e, 309 + slot)), c.frnd(e, 312 + slot) < 0.2 ? 0 : 0.42, stand, any);
  }
  if (slot === 0 && c.frnd(e, 320) < 0.3) bladeSign(w, pick(4), c.w * (0.35 + 0.3 * c.frnd(e, 322)), 0.1, 1.7, 1.15, signColor(c, c.frnd(e, 323)), 0.4, 0.25, any);
}
