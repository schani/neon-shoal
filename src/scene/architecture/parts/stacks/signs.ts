import { Mat, type MeshWriter, screenLight, screenSeed, type SignWish } from '../../../../engine';
import type { Town } from '../../../../model';
import type { RoomCtx, WallCtx } from '../../context';
import { bladeSign, cornerSign, face, type Landmark, landmarkAt, platformsBy, signSeed, signStack } from '../common';
import { signColor, standing } from './building';

/** Storeys that hang them out. */
const HUNG = [2, 4, 6, 8];
/** For `StyleBuilder.key`: which walls there have a street in front, and on the top storey which have open water. */
export function signKey(town: Town, cell: number, level: number): number {
  const water = town.has(cell, level + 1) ? 0 : [0, 1, 2, 3].reduce((h, k) => h * 2 + (town.top(town.neighbor(cell, k)) < 0 ? 1 : 0), 0);
  return water * 16 + (HUNG.includes(level) ? platformsBy(town, cell) : 0);
}
const SEAWARD: Landmark = { name: 'stacks seaward', kinds: 6, apart: 40, always: true };
/** The edge over open water where the top storey of a house in a small town has its name, on the corner or on the roof: guests come by boat. */
export function seaward(c: RoomCtx): { edge: number; onRoof: boolean } | null {
  if (c.above > 0 || landmarkAt(c.town.grid, c.cell, SEAWARD) >= (c.under > 0 ? 4 : 3) * c.homely) return null;
  const { town, cell, level, corners } = c;
  const free = !c.isReserved(cell, level);
  const onRoof = free && (c.under === 0 || c.crnd(330) < 0.4);
  for (let i = 0, k = Math.floor(c.crnd(331) * 4); i < 4; i++, k = (k + 1) & 3) {
    const n = town.neighbor(cell, k);
    if (town.top(n) < 0 && (onRoof || corners[k] === 'convex' || corners[(k + 1) & 3] === 'convex')) return { edge: k, onRoof };
  }
  return null;
}

/** A name down the corner of the upper storeys, where boats read it from two sides. */
function overWater(w: MeshWriter, c: WallCtx): void {
  const e = c.wall.edge;
  const own = seaward(c);
  if (!own || own.onRoof || own.edge !== e || c.opposite < 6 || c.rise > 0) return;
  const left = c.wall.left === 'convex' && (c.wall.right !== 'convex' || c.frnd(e, 300) < 0.5);
  // Clear of the stage at the foot of the house.
  const height = c.under ? Math.min(2, c.under) * c.h + 0.6 + 0.4 * c.frnd(e, 332) : 1.8;
  const y = c.h - 0.4 - height;
  const color = signColor(c, c.frnd(e, 309));
  const wish: SignWish = { color: undefined, kinds: ['neon', 'channel'] };
  if (c.under && c.frnd(e, 333) < 0.3) bladeSign(w, signSeed(c, e * 5), left ? 0.2 : c.w - 0.2, y, height, 2, color, 0.42, 0.1, wish);
  else cornerSign(w, signSeed(c, e * 5), left ? 0 : c.w, y, height, left ? -Math.atan(c.ml) : Math.atan(c.mr), 1.5, color, 0.42, wish);
}

/** Signs on brackets over the street up to the ninth floor, the thinner the higher, each at its own depth. */
export function signs(w: MeshWriter, c: WallCtx): void {
  const e = c.wall.edge;
  if (c.wall.outBelow < 0) return overWater(w, c);
  if (c.opposite < 4.5 || c.rise > 0 || !c.grounded || !c.town.has(c.wall.outCell, 0)) return;
  const left = c.wall.left !== 'concave' && (c.wall.right === 'concave' || c.frnd(e, 300) < 0.5);
  if (!left && c.wall.right === 'concave') return;
  const slot = HUNG.indexOf(c.level);
  if (slot < 0) return;
  const reach = Math.min(1.9, c.opposite * 0.24);
  // Whatever its colour, as long as it is not that of the corner before.
  const any = { color: undefined };
  const pick = (k: number) => signSeed(c, e * 5 + k);
  if (slot < 2 && c.above + c.level > 2 && c.opposite >= 7 && c.frnd(e, 324) < 0.3) {
    if (slot === 0) signStack(w, pick(0), left ? 0.2 : c.w - 0.2, 0.25, Math.min(c.above + 1, 3) * c.h - 0.7, reach, signColor(c, c.frnd(e, 326)), 0.1);
    return;
  }
  if (c.frnd(e, 301 + slot) < 0.78 - slot * 0.15) {
    const floors = Math.min(c.above + 1, slot > 1 ? 3 : 2);
    const stand = c.frnd(e, 303 + slot) < 0.4 ? 0.9 : 0.1;
    bladeSign(w, pick(1 + slot), left ? 0.2 : c.w - 0.2, 0.3, floors * c.h - 0.9, Math.min(reach, stand + 1.1), signColor(c, c.frnd(e, 309 + slot)), c.frnd(e, 312 + slot) < 0.2 ? 0 : 0.42, stand, any);
  }
  if (slot === 0 && c.frnd(e, 320) < 0.3) bladeSign(w, pick(4), c.w * (0.35 + 0.3 * c.frnd(e, 322)), 0.1, 1.7, 1.15, signColor(c, c.frnd(e, 323)), 0.4, 0.25, any);
}

/** Which half of a two-storey LED wall this storey carries, 0 below and 1 above, or -1: some fronts over a street are let to one advertiser. */
export function filmed(c: WallCtx): number {
  const e = c.wall.edge;
  const half = c.level - 3 - Math.floor(c.frnd(e, 340) * 6);
  if ((half !== 0 && half !== 1) || c.frnd(e, 341) > 0.16 || !c.grounded || c.w < 4) return -1;
  const other = c.level + 1 - 2 * half;
  const { from, to } = c.building;
  // Of one width as well: the walls around the corner must not step between the two.
  const even = [1, 3].every((k) => standing(c.town, c.building, c.cell, (e + k) % 4, c.level) === standing(c.town, c.building, c.cell, (e + k) % 4, other));
  const flush = half ? c.flush.down : c.flush.up;
  return flush && even && other >= from && other <= to && !c.town.has(c.wall.outCell, other) ? half : -1;
}

/** One storey of that LED wall. */
export function ledWall(w: MeshWriter, c: WallCtx, half: number): void {
  const e = c.wall.edge;
  const film = c.film(e);
  const glow = 0.4;
  const z = 0.32;
  const [x0, x1] = [0.4, c.w - 0.4];
  const [y0, y1] = half ? [0, c.h - 0.55] : [0.55, c.h];
  w.stream('core').surface(Mat.screen, 0xffffff, { glow, seed: screenSeed(film, c.frnd(e, 343)) }).rect(x0, y0, x1, y1, z, [0, half / 2, 1, (half + 1) / 2]);
  w.surface(Mat.darkMetal, 0x141618, { wear: 0.5 });
  w.box(x0 - 0.07, y0, 0, x0, y1, z + 0.03, 'ktb').box(x1, y0, 0, x1 + 0.07, y1, z + 0.03, 'ktb');
  if (half) w.box(x0 - 0.07, y1, 0, x1 + 0.07, y1 + 0.07, z + 0.2, 'k');
  else w.box(x0 - 0.07, y0 - 0.07, 0, x1 + 0.07, y0, z + 0.03, 'k');
  face(w, x0, y0, x1, y1, z + 0.02, screenLight(film, x1 - x0), glow, 0.25, { shadow: 0.5 });
}
