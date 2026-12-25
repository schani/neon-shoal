import { Mat, type MatId, type MeshWriter } from '../../../../engine';
import { hash, roomHue, roomStyle, type Town } from '../../../../model';

const FOUNDRY = 3;

/** Sodium for the yards, a few old mercury lamps among them, and fire. */
export const SODIUM = 0xff8a2a;
export const MERCURY = 0xcfeadc;
export const FIRE = 0xff6a1c;
export const BEACON = 0xff2418;

export const isFoundry = (town: Town, cell: number, level: number): boolean => {
  const r = town.get(cell, level);
  return level > 0 && r !== 0 && roomStyle(r) === FOUNDRY;
};

/**
 * mill: corrugated iron in a visible steel frame. box: profiled sheet over everything. brick: old works with pilasters.
 * plant: open steel floors full of machinery, sheeted here and there.
 */
export type Works = 'mill' | 'box' | 'brick' | 'plant';

/** One building's make. Chosen by hue, so joined rooms of a colour read as one works. */
export interface Look {
  works: Works;
  skin: MatId;
  color: number;
  /** Odd sheets put in over the years. */
  patch: MatId;
  patchColor: number;
  steel: number;
  brick: number;
}

type Row = readonly [Works, MatId, number, MatId, number, steel: number, brick: number];
const ROWS: readonly Row[] = [
  ['mill', Mat.corrugated, 0x6f4a3e, Mat.rustCorrugated, 0xffffff, 0x4a3a34, 0x6e5a50],
  ['plant', Mat.corrugated, 0x8a7c56, Mat.rustCorrugated, 0xffffff, 0x6f5f38, 0x6a6258],
  ['box', Mat.boxProfile, 0x4d5e5c, Mat.corrugated, 0x767c7a, 0x33403f, 0x5e5c58],
  ['mill', Mat.corrugated, 0x82878a, Mat.corrugated, 0x5f6e78, 0x44494c, 0x6a625c],
  ['brick', Mat.brick, 0x8a7a70, Mat.paintedBrick, 0x5a5652, 0x34302e, 0x7a6a60],
  ['box', Mat.boxProfile, 0x4f5f70, Mat.boxProfile, 0x7c7f80, 0x343e4a, 0x5a5a5c],
  ['plant', Mat.rustCorrugated, 0xffffff, Mat.corrugated, 0x7d6a58, 0x7a4a34, 0x6e5a50],
  ['mill', Mat.corrugated, 0x5d6e64, Mat.rustCorrugated, 0xffffff, 0x3a4640, 0x625c56],
];

export function lookFor(hue: number): Look {
  const [works, skin, color, patch, patchColor, steel, brick] = ROWS[hue]!;
  return { works, skin, color, patch, patchColor, steel, brick };
}

export const lookAt = (town: Town, cell: number, level: number): Look => lookFor(roomHue(town.get(cell, level)));

/** Pipe racks and walkways run at the same levels in the whole district, so they meet between buildings. */
export const pipeLevel = (level: number): boolean => level % 3 === 2 || hash(level, 71) < 0.18;
export const walkLevel = (level: number): boolean => level % 4 === 3;

const LAGGING = [0x9a9c9a, 0x8a5a42, 0x6b7a76, 0xa39a80, 0x7c4636, 0x868a8c];
export const sheet = (w: MeshWriter, k: Look, wear = 0.72): MeshWriter => w.surface(k.skin, k.color, { wear });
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
