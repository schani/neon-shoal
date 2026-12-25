import { Mat, type MatId } from '../../../../engine';
import { type Choices, choose, mixColor } from '../common';
import type { Skin, Tower } from './house';

/**
 * What the walls beside and behind a front are like. wrap: the front goes round the corner. blind: a party wall with something
 * to sell on it. pipes: kitchens and bathrooms with all that belongs to them. sheet: clad in whatever keeps the rain out.
 */
export const FLANKS = ['wrap', 'blind', 'pipes', 'sheet'] as const;
export type Flank = (typeof FLANKS)[number];
/** column: names from the first floor to the roof. fins: a blade to a floor. case: everybody in one box. roof: one big name on top. */
export type Signs = 'column' | 'fins' | 'case' | 'roof' | 'none';

/** What tells a tower from the next of its kind. */
export interface Character {
  main: Skin;
  second: Skin;
  flank: Flank;
  signs: Signs;
  /** Steel that shows: stairs, cages, frames. */
  steel: number;
  /** Film on the windows of those who sell the night, sRGB. */
  film: number;
}

const skin = (mat: MatId, color: number, wear = 0.6): Skin => ({ mat, color, wear });
const CONCRETE = skin(Mat.castConcrete, 0xa09c94, 0.85);

/** Glazes and paints of a tower, for each colour of the district. */
const TONES = [
  [0x9c7240, 0x5c4330, 0xb39a74], // Cedar
  [0xb98570, 0x9a5a42, 0xa8713f], // Persimmon
  [0xb8908c, 0x5c4250, 0x8c7a84], // Plum
  [0x2f3d50, 0x5a7288, 0x93a5ae], // Indigo
  [0x2e473a, 0x849c8a, 0x74764e], // Matcha
  [0xc8bb9a, 0xcfcdc4, 0xb0904c], // Paper
  [0x642c26, 0x5f8a86, 0x9c5a4c], // Lacquer
  [0x2a2d30, 0x46544f, 0x8c9390], // Char
] as const;
/** And those that any street has: oxblood, bottle green, ochre, cream, brown, celadon, terracotta, black. */
const COMMON = [0x642c26, 0x2e473a, 0x9c7240, 0xc8bb9a, 0x5c4330, 0x5f8a86, 0x9a5a42, 0x2a2d30] as const;
/** What each kind was clad in: a material that comes in any tone, or a finish that does not. */
const WALLS: Record<Tower, readonly (MatId | Skin)[]> = {
  ribbons: [Mat.glazedTile, Mat.glazedMosaic, Mat.glazedTile],
  stages: [Mat.metal, Mat.glazedTile, skin(Mat.metal, 0x1f2225), skin(Mat.panel, 0xc9c6bc)],
  cages: [Mat.glazedMosaic, Mat.peelingPlaster, Mat.glazedMosaic],
  mirrors: [Mat.metal, skin(Mat.metal, 0x2b2c2e), skin(Mat.metal, 0xa4a8aa), Mat.metal],
  arches: [skin(Mat.brick, 0xffe4d2, 0.7), Mat.glazedTile, Mat.paintedBrick, skin(Mat.brick, 0xb4705a, 0.8)],
  drums: [Mat.glazedTile, Mat.glazedMosaic],
  louvres: [Mat.metal, Mat.boxProfile, skin(Mat.metal, 0xb0a07c, 0.4)],
  shafts: [Mat.glazedTile, Mat.stucco, Mat.glazedMosaic],
  flights: [Mat.stucco, Mat.paintedBrick, CONCRETE, Mat.glazedMosaic],
  spirals: [Mat.stucco, Mat.glazedMosaic, Mat.glazedTile],
  decks: [Mat.stucco, Mat.glazedTile, CONCRETE, Mat.glazedTile],
  pods: [skin(Mat.stainedConcrete, 0xa29c90, 0.85), Mat.metal, Mat.paintedBrick],
};
/** Paint on the walls nobody was meant to see. */
const PAINTS: readonly Skin[] = [
  skin(Mat.stucco, 0xd6c49a, 0.85), skin(Mat.plaster, 0xb56a52, 0.85), skin(Mat.stucco, 0x9fb8a6, 0.85), skin(Mat.plaster, 0x8fa6b8, 0.85), skin(Mat.paintedBrick, 0xd9d2c4, 0.8),
  skin(Mat.stucco, 0xd19a86, 0.85), skin(Mat.plaster, 0xc9a24e, 0.85), skin(Mat.stainedConcrete, 0xb0a89a, 0.85),
];
export const CLADDING: readonly Skin[] = [skin(Mat.boxProfile, 0x4c6e64, 0.5), skin(Mat.corrugated, 0xb9b4a4, 0.6), skin(Mat.boxProfile, 0x7d3a30, 0.5), skin(Mat.rustCorrugated, 0xffffff, 0.8), skin(Mat.boxProfile, 0x4a5f7c, 0.5), skin(Mat.corrugated, 0x9a8f58, 0.6)];

const SIDES: Record<Tower, Choices<Flank>> = {
  ribbons: [['wrap', 3], ['blind', 2], ['pipes', 1]],
  stages: [['blind', 2], ['wrap', 2], ['sheet', 1.4]],
  cages: [['wrap', 3], ['pipes', 2]],
  mirrors: [['wrap', 4], ['blind', 1.4]],
  arches: [['wrap', 2], ['blind', 2], ['pipes', 1.4]],
  drums: [['wrap', 3], ['blind', 1.4]],
  louvres: [['sheet', 1.6], ['blind', 2], ['wrap', 1.4]],
  shafts: [['pipes', 1], ['blind', 2], ['wrap', 1.6]],
  flights: [['pipes', 2], ['blind', 1.4], ['sheet', 1], ['wrap', 1]],
  spirals: [['blind', 1.6], ['wrap', 2], ['sheet', 1]],
  decks: [['wrap', 1.4], ['sheet', 1.6], ['blind', 2]],
  pods: [['pipes', 2], ['wrap', 1.4], ['sheet', 1.4]],
};
const SIGNS: Choices<Signs> = [['column', 2], ['none', 1.6], ['fins', 2], ['roof', 1.4], ['case', 1.6]];
/** Paint on stairs and frames. */
const STEEL = [0xd6d2c6, 0x8f2c22, 0x2a2d30, 0x2f6650, 0xc9922c, 0x4a6f8c, 0x6a4a3a] as const;
/** What the night is sold behind. */
export const FILM = [0xff2f6e, 0x16b8b4, 0xff8a1e, 0x7a3cff, 0x22b85a, 0xff2418, 0x2a62ff] as const;

const at = <T>(list: readonly T[], r: number): T => list[Math.min(list.length - 1, Math.floor(r * list.length))]!;

/** `draw`: 0..1 values that lie far apart in towers near each other. One owner in three has no eye for the colour of the street. */
export function characterOf(kind: Tower, hue: number, draw: (k: number) => number): Character {
  const wall = at(WALLS[kind], draw(2));
  const own = draw(10) / 0.32;
  const tone = own < 1 ? at(COMMON, own) : at(TONES[hue]!, draw(12));
  const main = typeof wall === 'number' ? skin(wall, tone, wall === Mat.stucco || wall === Mat.peelingPlaster || wall === Mat.paintedBrick ? 0.8 : 0.55) : wall;
  const flank = choose(SIDES[kind], draw(3));
  // Half of those who could afford tiles had them carried round.
  const second = flank === 'wrap' ? main : flank === 'sheet' ? at(CLADDING, draw(6)) : draw(7) < 0.35 ? { ...main, color: mixColor(main.color, 0x8a8478, 0.12) } : at(PAINTS, draw(6));
  return { main, second, flank, signs: choose(SIGNS, draw(5)), steel: at(STEEL, draw(8)), film: at(FILM, draw(9)) };
}
