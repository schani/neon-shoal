import { Mat, type MatId, type MeshWriter } from '../../../../engine';
import { hash } from '../../../../model';
import type { RoomCtx } from '../../context';
import { mixColor, shade } from '../common';

export type Rail = 'panel' | 'bars' | 'sheet';

/** One block of the old estate and what its growers made of it. Rooms of a colour within a neighbourhood share it. */
export interface Look {
  /** Columns and slabs. */
  frame: MatId;
  frameColor: number;
  /** Wall between them. */
  infill: MatId;
  infillColor: number;
  rail: Rail;
  /** Paint that is left on balcony fronts and doors. */
  paint: number;
  /** How far the plants have got, 0..1. */
  grown: number;
  rnd(salt: number): number;
}

const BLOCK = 23;
const GREY = 0x8b8a80;
const FRAMES: readonly (readonly [MatId, number])[] = [[Mat.stainedConcrete, 0x8a887d], [Mat.mossConcrete, 0x84867a], [Mat.castConcrete, 0x7f7e76], [Mat.stainedConcrete, 0x79796f]];
const INFILLS: readonly MatId[] = [Mat.castConcrete, Mat.peelingPlaster, Mat.mosaic, Mat.stainedConcrete, Mat.peelingPlaster];
const RAILS: readonly Rail[] = ['panel', 'bars', 'panel', 'sheet'];

export function lookFor(c: RoomCtx): Look {
  const { centers } = c.town.grid;
  const rnd = (salt: number) => hash(Math.round(centers[c.cell * 2]! / BLOCK), Math.round(centers[c.cell * 2 + 1]! / BLOCK), c.hue, 900 + salt);
  const pick = <T>(a: readonly T[], salt: number): T => a[Math.floor(rnd(salt) * a.length)]!;
  const [frame, frameColor] = pick(FRAMES, 1);
  const infill = pick(INFILLS, 2);
  return {
    frame,
    frameColor,
    infill,
    infillColor: shade(mixColor(c.swatch.wall, infill === Mat.peelingPlaster ? 0xb3ad9d : GREY, 0.45), -0.02 - 0.1 * rnd(3)),
    rail: pick(RAILS, 4),
    paint: mixColor(c.swatch.wall, 0x6f7068, 0.45),
    grown: 0.35 + 0.65 * rnd(5),
    rnd,
  };
}

export const concrete = (w: MeshWriter, k: Look): MeshWriter => w.surface(k.frame, k.frameColor, { wear: 0.9 });
export const infill = (w: MeshWriter, k: Look): MeshWriter => w.surface(k.infill, k.infillColor, { wear: 0.9 });
export const rust = (w: MeshWriter): MeshWriter => w.surface(Mat.rust, 0x7a5a45, { wear: 0.9 });

/** Grow lamps seen through wet glass: mostly pink-white, some plain. Most houses are dark. */
export const GROW = 0xffb3ec;
export const PLAIN = 0xffeed8;
export const DARK = 0x3c443c;

const DRUMS = [0x5e6f78, 0x857e6e, 0x596356, 0x6b5a4e] as const;
/** What the sun left of a plastic drum's colour. */
export const drumTint = (seed: number): number => DRUMS[Math.floor(seed * 37) % DRUMS.length]!;
