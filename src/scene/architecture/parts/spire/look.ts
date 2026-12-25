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

/** What each family is built of: structure, planes, base. */
const STUFF: Record<Design['scheme'], readonly [body: MatId, plane: MatId, base: MatId]> = {
  glass: [Mat.polishedStone, Mat.polishedStone, Mat.polishedStone],
  crate: [Mat.concrete, Mat.concrete, Mat.castConcrete],
  fins: [Mat.castConcrete, Mat.castConcrete, Mat.polishedStone],
  brace: [Mat.metal, Mat.metal, Mat.polishedStone],
  blank: [Mat.castConcrete, Mat.castConcrete, Mat.castConcrete],
  terrace: [Mat.stainedConcrete, Mat.stainedConcrete, Mat.castConcrete],
  capsule: [Mat.castConcrete, Mat.castConcrete, Mat.polishedStone],
  bands: [Mat.panel, Mat.panel, Mat.castConcrete],
};
/** What the client ordered, by swatch, bleached and sooted as it is by now. */
const TINTS: readonly (readonly [body: number, base: number, glass: number, metal: number])[] = [
  [0x54585e, 0x3a3e44, 0x1b242c, 0x8a9094],
  [0xdad4c6, 0xa8a294, 0x2a3238, 0x6a6c6c],
  [0x8a7c88, 0x5a4f5a, 0x2a2630, 0x4d4a4e],
  [0x9a7d54, 0x5a4c3c, 0x3a2e1c, 0x5d4d36],
  [0x9a7068, 0x5c4844, 0x2a2022, 0x4c4442],
  [0x98a088, 0x6c7264, 0x222a26, 0x4a504c],
  [0x7c7890, 0x4c4a5a, 0x23222c, 0x8c8a90],
  [0xb8bcc0, 0x84888c, 0x262c32, 0x5a5f64],
];

/** Every channel times t, warmer or colder by `warm`. */
const toned = (c: number, t: number, warm = 0): number => {
  const ch = (s: number, q: number) => Math.max(0, Math.min(255, Math.round(((c >> s) & 255) * q))) << s;
  return ch(16, t * (1 + warm)) | ch(8, t) | ch(0, t * (1 - warm));
};

/** Each storey of a cell was one pour, and no two pours came out alike. */
export function lookFor(d: Design, cell: number, level: number): Look {
  const [body, plane, base] = STUFF[d.scheme];
  const [color, baseColor, glass, metal] = TINTS[d.hue]!;
  const pour = d.tone * (0.91 + 0.18 * hash(cell, level, 412));
  return { body, color: toned(color, pour, d.warm), plane, planeColor: toned(color, pour * 0.9, d.warm), base, baseColor: toned(baseColor, d.tone, d.warm), glass, metal };
}

/** Which offices stand behind the glass, the same all round a floor. */
export const officeSeed = (d: Design, i = 0): number => d.b.rnd(4090 + i);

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
const WHITES = [COOL, 0xfff0da, 0xbcd2ff, 0xffd6a0] as const;
/** The lamps a building was fitted with. */
export const white = (d: Design): number => WHITES[Math.floor(d.b.rnd(159) * WHITES.length)]!;
const RED = 0xff2418;

/** Obstruction light. */
export function beacon(w: MeshWriter, x: number, y: number, z: number): void {
  lit(w, RED, 0.75).cylinder(x, y, z, y + 0.2, 0.075, 0.06, 8, 'top');
}
