import { Mat, type MatId } from '../../../../engine';
import type { RoomCtx } from '../../context';
import { shade } from '../common';

/** Signs come in every colour here, whatever the building's own swatch. */
const TRADES = [0xff3b5c, 0x36e0d0, 0xffb030, 0x4aa8ff, 0xff5fc0, 0x3dffb0, 0xff6a2a, 0xb07aff] as const;

export const signColor = (c: RoomCtx, r: number): number =>
  r < 0.35 ? c.swatch.neon : r < 0.55 ? c.swatch.neon2 : TRADES[Math.floor(((r - 0.55) / 0.45) * TRADES.length) % TRADES.length]!;

export const CLOTHES = [0xd9d5cb, 0x5c84a4, 0xc05a4c, 0xd0a84c, 0x7fa27a, 0x8c6a9c, 0x35424e] as const;

/** Render, tile or concrete: one finish per stack, a little uneven in tone. */
export function finish(c: RoomCtx): { mat: MatId; color: number } {
  const mats: readonly MatId[] = [Mat.concrete, Mat.stucco, Mat.tile, Mat.stucco, Mat.stucco, Mat.concrete, Mat.tile, Mat.concrete];
  return { mat: mats[c.hue]!, color: shade(c.swatch.wall, (c.crnd(1) - 0.5) * 0.2) };
}
