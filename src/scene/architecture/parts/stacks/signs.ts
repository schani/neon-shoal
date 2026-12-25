import { Mat, type MeshWriter, screenLight, screenSeed } from '../../../../engine';
import type { WallCtx } from '../../context';
import { bladeSign, face, signStack } from '../common';
import { signColor } from './family';

/** Signs on brackets over the street, thickest between the second and the sixth floor, each at its own depth. */
export function signs(w: MeshWriter, c: WallCtx): void {
  const e = c.wall.edge;
  if (c.opposite < 4.5 || c.rise > 0 || !c.grounded || !c.town.has(c.wall.outCell, 0)) return;
  const left = c.wall.left !== 'concave' && (c.wall.right === 'concave' || c.frnd(e, 300) < 0.5);
  if (!left && c.wall.right === 'concave') return;
  const slot = [2, 4, 6].indexOf(c.level);
  if (slot < 0) return;
  const reach = Math.min(1.9, c.opposite * 0.24);
  // Some corners are let to everybody at once, up to the fifth floor.
  if (slot < 2 && c.above + c.level >= 4 && c.frnd(e, 330) < 0.2) {
    if (slot === 0) signStack(w, c.frnd(e, 331), left ? 0.2 : c.w - 0.2, 0.3, Math.min(c.above + 1, 4) * c.h - 0.6, reach, signColor(c, c.frnd(e, 332)), 0.1);
    return;
  }
  if (c.frnd(e, 301 + slot) < 0.55 - slot * 0.16) {
    const floors = Math.min(c.above + 1, slot === 2 ? 3 : 2);
    const stand = c.frnd(e, 303 + slot) < 0.4 ? 0.9 : 0.1;
    bladeSign(w, c.frnd(e, 305 + slot), left ? 0.2 : c.w - 0.2, 0.3, floors * c.h - 0.9, Math.min(reach, stand + 1.1), signColor(c, c.frnd(e, 309 + slot)), c.frnd(e, 312 + slot) < 0.2 ? 0 : 0.42, stand);
  }
  if (slot === 0 && c.frnd(e, 320) < 0.3) bladeSign(w, c.frnd(e, 321), c.w * (0.35 + 0.3 * c.frnd(e, 322)), 0.1, 1.7, 1.15, signColor(c, c.frnd(e, 323)), 0.4, 0.25);
}

const FILMS = ['gaze', 'whisky', 'silk', 'water', 'profile', 'orchid', 'smoke'] as const;

/** Which half of a two-storey LED wall this storey carries, 0 below and 1 above, or -1: some fronts over a street are let to one advertiser. */
export function filmed(c: WallCtx): number {
  const e = c.wall.edge;
  const half = c.level - 3 - Math.floor(c.frnd(e, 340) * 6);
  if ((half !== 0 && half !== 1) || c.frnd(e, 341) > 0.3 || !c.grounded || c.w < 4) return -1;
  const other = c.level + 1 - 2 * half;
  return c.town.has(c.cell, other) && !c.town.has(c.wall.outCell, other) ? half : -1;
}

/** One storey of that LED wall. */
export function ledWall(w: MeshWriter, c: WallCtx, half: number): void {
  const e = c.wall.edge;
  const film = FILMS[Math.floor(c.frnd(e, 342) * FILMS.length)]!;
  const glow = 0.4;
  const z = 0.32;
  const [x0, x1] = [0.4, c.w - 0.4];
  const [y0, y1] = half ? [0, c.h - 0.55] : [0.55, c.h];
  w.stream('core').surface(Mat.screen, 0xffffff, { glow, seed: screenSeed(film, c.frnd(e, 343)) }).rect(x0, y0, x1, y1, z, [0, half / 2, 1, (half + 1) / 2]);
  w.surface(Mat.darkMetal, 0x141618, { wear: 0.5 });
  w.box(x0 - 0.07, y0, 0, x0, y1, z + 0.03, 'ktb').box(x1, y0, 0, x1 + 0.07, y1, z + 0.03, 'ktb');
  if (half) w.box(x0 - 0.07, y1, 0, x1 + 0.07, y1 + 0.07, z + 0.2, 'k');
  else w.box(x0 - 0.07, y0 - 0.07, 0, x1 + 0.07, y0, z + 0.03, 'k');
  face(w, x0, y0, x1, y1, z + 0.02, screenLight(film), glow, 0.25, { shadow: 0.5 });
}
