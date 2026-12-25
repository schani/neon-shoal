import { Mat, type MatId, type MeshWriter } from '../../../../engine';
import { hash, type Swatch } from '../../../../model';
import type { RoomCtx } from '../../context';

/**
 * fins: deep concrete ribs with glass between. bands: ribbon windows under heavy spandrels. crate: splayed precast window boxes.
 * glass: dark curtain wall between stone piers. blank: a plane of concrete with one slot.
 */
export type Scheme = 'fins' | 'bands' | 'crate' | 'glass' | 'blank';

/** One building's design. Chosen by hue, so joined rooms of a colour read as one tower. */
export interface Look {
  scheme: Scheme;
  /** Structure: piers, ribs, spandrels. */
  body: MatId;
  color: number;
  /** Large planes and the cap. */
  plane: MatId;
  planeColor: number;
  /** Facing of the base. */
  base: MatId;
  baseColor: number;
  glass: number;
  metal: number;
  /** The one colour of light this owner allows itself. */
  accent: number;
}

const D = Mat.polishedStone;
type Row = readonly [Scheme, MatId, number, MatId, number, MatId, number, glass: number, metal: number];
const ROWS: readonly Row[] = [
  ['glass', D, 0x6d7278, Mat.concrete, 0x6f7274, D, 0x5c6066, 0x1b242c, 0x565c62],
  ['crate', Mat.concrete, 0xb0aca2, Mat.concrete, 0xaaa69d, Mat.castConcrete, 0x9c9890, 0x2a3238, 0x6a6c6c],
  ['fins', Mat.castConcrete, 0x8f8889, Mat.castConcrete, 0x8a8384, D, 0x6e6668, 0x2a2630, 0x4d4a4e],
  ['fins', Mat.chippedPaint, 0x4d4030, Mat.stainedConcrete, 0x8d8272, D, 0x6b5f50, 0x2c261c, 0x5d4d36],
  ['blank', Mat.stainedConcrete, 0x907f78, Mat.castConcrete, 0x8d7b74, Mat.castConcrete, 0x7d6d68, 0x2a2022, 0x4c4442],
  ['bands', Mat.stainedConcrete, 0x8b8f86, Mat.stainedConcrete, 0x868a82, Mat.castConcrete, 0x7a7e78, 0x222a26, 0x4a504c],
  ['crate', Mat.castConcrete, 0x7a7a82, Mat.stainedConcrete, 0x74747c, D, 0x62626c, 0x23222c, 0x4a4a54],
  ['bands', Mat.panel, 0x9a9da0, Mat.panel, 0x94979a, Mat.castConcrete, 0x85888a, 0x262c32, 0x5a5f64],
];

export function lookFor(c: { hue: number; swatch: Swatch }): Look {
  const [scheme, body, color, plane, planeColor, base, baseColor, glass, metal] = ROWS[c.hue]!;
  return { scheme, body, color, plane, planeColor, base, baseColor, glass, metal, accent: c.swatch.neon };
}

/** The same for all rooms of one building on a floor, so that whole floors stay lit. */
export const officeSeed = (c: RoomCtx): number => hash(Math.round(c.cx / 26), Math.round(c.cz / 26), c.hue, 409);

export const body = (w: MeshWriter, k: Look): MeshWriter => w.surface(k.body, k.color, { wear: 0.5 });
export const plane = (w: MeshWriter, k: Look): MeshWriter => w.surface(k.plane, k.planeColor, { wear: 0.6 });
export const stone = (w: MeshWriter, k: Look): MeshWriter => w.surface(k.base, k.baseColor, { wear: 0.4 });
export const metal = (w: MeshWriter, k: Look): MeshWriter => w.surface(Mat.darkMetal, k.metal, { wear: 0.3 });
export const dark = (w: MeshWriter): MeshWriter => w.surface(Mat.darkMetal, 0x1d2023, { wear: 0.4 });
/** Lamp or lit panel: 0.55 is a bare tube, 0.2 a wall one can look at. */
export const lit = (w: MeshWriter, color: number, glow: number): MeshWriter => w.surface(Mat.plastic, color, { glow, wear: 0.1 });

export const COOL = 0xdfe9ff;
export const BEACON = 0xff2418;
