import { Mat, type MatId, type MeshWriter } from '../../../../engine';
import type { Town } from '../../../../model';
import { type Shop, shopOf, type Works } from './works';

/** Sodium for the yards, a few old mercury lamps among them, and fire. */
export const SODIUM = 0xff8a2a;
export const MERCURY = 0xcfeadc;
export const FIRE = 0xff6a1c;
export const BEACON = 0xff2418;

/** What the owner painted it with, by swatch, and what the sun and the sea made of it. */
type Row = readonly [sheet: number, patch: number, steel: number, brick: number];
const PAINTS: readonly Row[] = [
  [0x6f4a3e, 0x7a6a5c, 0x4a3a34, 0x6e5a50],
  [0x8a7c56, 0x6b6c62, 0x6f5f38, 0x6a6258],
  [0x4d5e5c, 0x767c7a, 0x33403f, 0x5e5c58],
  [0x82878a, 0x5f6e78, 0x44494c, 0x6a625c],
  [0x4a4644, 0x5a5652, 0x34302e, 0x5a4a44],
  [0x4f5f70, 0x7c7f80, 0x343e4a, 0x5a5a5c],
  [0x9a6244, 0x7d6a58, 0x7a4a34, 0x6e5a50],
  [0x5d6e64, 0x7a7a6c, 0x3a4640, 0x625c56],
];
const SKINS: Record<Works, MatId> = {
  mill: Mat.corrugated, box: Mat.boxProfile, brick: Mat.brick, plant: Mat.corrugated, silo: Mat.stainedConcrete, grid: Mat.boxProfile, plate: Mat.chippedPaint, still: Mat.corrugated,
};

/** One building's materials. */
export interface Look {
  works: Works;
  skin: MatId;
  color: number;
  /** Odd sheets put in over the years. */
  patch: MatId;
  patchColor: number;
  steel: number;
  brick: number;
  wear: number;
}

const toned = (c: number, t: number, warm: number): number => {
  const ch = (s: number, q: number) => Math.min(255, Math.round(((c >> s) & 255) * q)) << s;
  return ch(16, t * (1 + warm)) | ch(8, t) | ch(0, t * (1 - warm));
};

/** Each zone was clad in its own year; no two storeys weathered alike. */
export function lookOf({ b, works, hue, care, storeys }: Shop, level: number): Look {
  const [sheet, patch, steel, brick] = PAINTS[hue]!;
  const zone = storeys[level - b.from]!.zone;
  const [tone, warm] = [(0.78 + 0.42 * b.rnd(301)) * (0.86 + 0.28 * b.rnd(430 + zone)), 0.16 * (b.rnd(302) - 0.5)];
  const rusty = b.rnd(303) < 0.5;
  return {
    works, skin: SKINS[works], color: toned(sheet, tone, warm), steel: toned(steel, 0.85 + 0.35 * b.rnd(304), warm), brick: toned(brick, 0.8 + 0.4 * b.rnd(305), warm),
    patch: rusty ? Mat.rustCorrugated : Mat.corrugated, patchColor: rusty ? 0xffffff : toned(patch, tone, -warm),
    wear: 0.38 + 0.26 * (1 - care) + 0.16 * b.rnd(440 + level),
  };
}

export const lookAt = (town: Town, cell: number, level: number): Look => lookOf(shopOf(town, cell, level), level);

/** Storeys round which a rack of pipes runs, never two in a row. */
export const pipeLevel = ({ b }: Shop, level: number): boolean => b.rnd(450 + level) < 0.32 && b.rnd(449 + level) >= 0.32;
/** Walkways hang where the cladding changes. */
export const walkLevel = ({ b, storeys }: Shop, level: number): boolean => {
  const { zone, at } = storeys[level - b.from]!;
  return zone > 0 && at === 0 && b.rnd(480 + zone) < 0.62;
};

const LAGGING = [0x9a9c9a, 0x8a5a42, 0x6b7a76, 0xa39a80, 0x7c4636, 0x868a8c];
export const sheet = (w: MeshWriter, k: Look, wear = k.wear): MeshWriter => w.surface(k.skin, k.color, { wear });
export const steel = (w: MeshWriter, k: Look, wear = 0.85): MeshWriter => w.surface(Mat.chippedPaint, k.steel, { wear });
export const zinc = (w: MeshWriter, wear = 0.8): MeshWriter => w.surface(Mat.galvanised, 0x83888a, { wear });
export const dark = (w: MeshWriter): MeshWriter => w.surface(Mat.darkMetal, 0x1f1d1c, { wear: 0.6 });
export const grating = (w: MeshWriter): MeshWriter => w.surface(Mat.grate, 0x5a5c5c, { wear: 0.8 });
/** Handrails once were yellow. */
export const railing = (w: MeshWriter): MeshWriter => w.surface(Mat.metal, 0x8f7430, { wear: 0.95 });
/** Painted or lagged pipe. */
export const pipe = (w: MeshWriter, seed: number): MeshWriter => {
  const i = Math.floor(seed * LAGGING.length) % LAGGING.length;
  return w.surface(i === 0 || i === 5 ? Mat.galvanised : Mat.chippedPaint, LAGGING[i]!, { wear: 0.5 + 0.4 * ((seed * 7) % 1), seed });
};
export const lit = (w: MeshWriter, color: number, glow: number): MeshWriter => w.surface(Mat.plastic, color, { glow, wear: 0.1 });
