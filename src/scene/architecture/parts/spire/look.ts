import { Mat, type MatId, type MeshWriter } from '../../../../engine';
import { hash } from '../../../../model';
import type { Design } from './design';

/** One building's materials. */
export interface Look {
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
}

const D = Mat.polishedStone;
type Row = readonly [body: MatId, number, plane: MatId, number, base: MatId, number, glass: number, metal: number];
/** By family. Pale, dark, warm and cold ones, so that façades part under a white sky. */
const ROWS: Record<Design['scheme'], Row> = {
  glass: [D, 0x54585e, D, 0x44484e, D, 0x3e4248, 0x1b242c, 0x8a9094],
  crate: [Mat.concrete, 0xdad4c6, Mat.concrete, 0xcfc8b8, Mat.castConcrete, 0xa8a294, 0x2a3238, 0x6a6c6c],
  fins: [Mat.castConcrete, 0x8a8085, Mat.castConcrete, 0x7a7076, D, 0x5e565a, 0x2a2630, 0x4d4a4e],
  brace: [Mat.metal, 0x54422c, Mat.metal, 0x463826, D, 0x5a4c3c, 0x3a2e1c, 0x5d4d36],
  blank: [Mat.castConcrete, 0x9a7c70, Mat.castConcrete, 0x8f7064, Mat.castConcrete, 0x74605a, 0x2a2022, 0x4c4442],
  terrace: [Mat.stainedConcrete, 0xa4a894, Mat.stainedConcrete, 0x8f9482, Mat.castConcrete, 0x757a6e, 0x222a26, 0x4a504c],
  capsule: [Mat.castConcrete, 0x5a5862, Mat.castConcrete, 0x4c4a54, D, 0x4c4a56, 0x23222c, 0x8c8a90],
  bands: [Mat.panel, 0xc2c6c8, Mat.panel, 0xb2b6b9, Mat.castConcrete, 0x9a9da0, 0x262c32, 0x5a5f64],
};

/** Every channel times t. */
const toned = (c: number, t: number): number => {
  const ch = (s: number) => Math.max(0, Math.min(255, Math.round(((c >> s) & 255) * t))) << s;
  return ch(16) | ch(8) | ch(0);
};

/** Each storey of a cell was one pour, and no two pours came out alike. */
export function lookFor(d: Design, cell: number, level: number): Look {
  const [body, color, plane, planeColor, base, baseColor, glass, metal] = ROWS[d.scheme];
  const pour = d.tone * (0.92 + 0.16 * hash(cell, level, 412));
  return { body, color: toned(color, pour), plane, planeColor: toned(planeColor, pour), base, baseColor: toned(baseColor, d.tone), glass, metal };
}

/** Which offices stand behind the glass, the same all round a floor. */
export const officeSeed = (d: Design, i = 0): number => hash(d.id, i, 409);

export const body = (w: MeshWriter, k: Look): MeshWriter => w.surface(k.body, k.color, { wear: 0.5 });
export const plane = (w: MeshWriter, k: Look): MeshWriter => w.surface(k.plane, k.planeColor, { wear: 0.6 });
export const stone = (w: MeshWriter, k: Look): MeshWriter => w.surface(k.base, k.baseColor, { wear: 0.4 });
export const metal = (w: MeshWriter, k: Look): MeshWriter => w.surface(Mat.darkMetal, k.metal, { wear: 0.3 });
export const dark = (w: MeshWriter): MeshWriter => w.surface(Mat.darkMetal, 0x1d2023, { wear: 0.4 });
/** A shade lighter or darker than the pour around it: panels, repairs, single castings. */
export const cast = (w: MeshWriter, mat: MatId, color: number, seed: number, spread = 0.16): MeshWriter => w.surface(mat, toned(color, 1 - spread / 2 + spread * seed), { wear: 0.4 + 0.4 * ((seed * 5.3) % 1) });
/** Lamp or lit panel: 0.55 is a bare tube, 0.2 a wall one can look at. */
export const lit = (w: MeshWriter, color: number, glow: number): MeshWriter => w.surface(Mat.plastic, color, { glow, wear: 0.1 });

export const COOL = 0xdfe9ff;
export const BEACON = 0xff2418;
