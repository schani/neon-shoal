import { Mat, type MatId, type SurfaceOptions } from '../../../../engine';
import type { Town } from '../../../../model';
import type { RoomCtx } from '../../context';
import { massOf, type MassingRule } from '../../plan';
import { type Building, type Choices, mixColor, shade, type Tier, tierOf, vivid } from '../common';

/** How a house was put together: each kind has openings, depth, rhythm and top of its own. */
export const STRUCTURES = ['scatter', 'balconies', 'gallery', 'ribbon', 'frame', 'oriels', 'party', 'fins'] as const;
export type Structure = (typeof STRUCTURES)[number];

export interface Finish {
  mat: MatId;
  color: number;
  wear: number;
}

/** A house, or one of the houses later put on top of it. */
export interface Block extends Tier<Structure> {
  wall: Finish;
  /** Later repairs and tenants' own masonry. */
  patch: Finish;
  slab: number;
  /** Paint on doors, cages and shutters. */
  paint: number;
  eyebrows: boolean;
}

const DUST = 0x8a867c;
/** Limewash and emulsion of whoever built on top. */
export const WASHES = [0xb8a878, 0x78a592, 0xb8806e, 0x7f9fb4, 0xc2a45c, 0xa8a69a, 0x6f8aa6, 0xb0766a, 0xbd9aa0, 0x8fa878] as const;
/** Enamel on steel and tin: what the ironmonger downstairs had. */
export const PAINTS = [0x2f7462, 0x6b4a34, 0x3f6f8c, 0x8a3f2e, 0x7a4a58, 0x4a5a68, 0x94742f, 0x4c4a46, 0x5f8f7c, 0x35507e] as const;

/** What each kind was finished in. */
const WALLS: Record<Structure, readonly MatId[]> = {
  scatter: [Mat.stainedConcrete, Mat.peelingPlaster, Mat.paintedBrick, Mat.glazedMosaic],
  balconies: [Mat.peelingPlaster, Mat.plaster, Mat.glazedMosaic, Mat.stucco],
  gallery: [Mat.plaster, Mat.stainedConcrete, Mat.tile],
  ribbon: [Mat.panel, Mat.castConcrete, Mat.glazedMosaic, Mat.tile],
  frame: [Mat.stainedConcrete, Mat.castConcrete],
  oriels: [Mat.tile, Mat.glazedMosaic, Mat.stucco],
  party: [Mat.stainedConcrete, Mat.peelingPlaster, Mat.plaster],
  fins: [Mat.stucco, Mat.castConcrete, Mat.tile],
};
/** Walls nobody ever painted. */
const BARE: readonly MatId[] = [Mat.stainedConcrete, Mat.castConcrete, Mat.panel];
const PATCHES = [Mat.plaster, Mat.peelingPlaster, Mat.brick, Mat.mosaic, Mat.paintedBrick, Mat.whiteTile] as const;
/** Kinds light and quick enough to build on a roof. */
const ADDED: Choices<Structure> = [['scatter', 3], ['frame', 3], ['balconies', 2.2], ['ribbon', 1.4], ['gallery', 1.4], ['fins', 0.8], ['oriels', 0.8]];
const ADDED_WALLS = [Mat.brick, Mat.plaster, Mat.corrugated, Mat.peelingPlaster, Mat.paintedBrick, Mat.panel] as const;

const pick = <T>(list: readonly T[], r: number): T => list[Math.floor(r * list.length)]!;

/** A slab goes up in one piece. What stands on its roof was never on any plan: a floor or two, now and then a whole house. */
function tier(b: Building, level: number): Tier<Structure> {
  const [tall, r] = [b.to - b.from + 1, b.rnd(91)];
  const more = tall < 6 || r < 0.42 ? 0 : (r < 0.84 ? 1 : 3) + Math.floor(b.rnd(92) * 2);
  return tierOf(b, level, STRUCTURES[b.family(STRUCTURES.length)]!, ADDED, (_, era) => (era ? more : tall - more));
}

export function blockOf(c: RoomCtx): Block {
  const house = tier(c.building, c.level);
  const { kind, era, rnd } = house;
  const wall = era ? pick(ADDED_WALLS, rnd(3)) : pick(WALLS[kind], rnd(3));
  const coat = era ? pick(WASHES, rnd(12)) : vivid(c.swatch.wall, 1.3 + 0.7 * rnd(13));
  const base = shade(mixColor(coat, DUST, BARE.includes(wall) ? 0.3 + 0.3 * rnd(1) : 0.18 * rnd(1)), (rnd(2) - 0.42) * 0.36);
  let patch: MatId = pick(PATCHES, rnd(4));
  if (patch === wall) patch = Mat.stucco;
  return {
    ...house,
    wall: { mat: wall, color: wall === Mat.brick ? mixColor(base, 0xffffff, 0.45) : base, wear: 0.5 + 0.35 * rnd(5) },
    patch: { mat: patch, color: mixColor(shade(base, 0.12), pick(WASHES, rnd(14)), 0.65), wear: 0.8 },
    slab: mixColor(c.swatch.trim, DUST, 0.35 + 0.3 * rnd(6)),
    paint: PAINTS[Math.floor(rnd(7) * PAINTS.length)]!,
    eyebrows: rnd(11) < 0.45,
  };
}

/** Upper floors built out over the pavement, a storey more behind the parapet. */
const MASS: readonly MassingRule[] = [
  { what: 'jetty', chance: 0.36, on: ['front'], by: [0.3, 0.9] },
  { what: 'jetty', chance: 0.2, on: ['side', 'rear'], by: [0.25, 0.6] },
  { what: 'bulge', chance: 0.35, on: ['front', 'rear'], by: [-0.6, 0.5] },
  { what: 'setback', chance: 0.36, by: [-1, -0.5] },
];

/** How far a wall stands out of its lot, or behind it, metres. */
export function standing(town: Town, b: Building, cell: number, edge: number, level: number): number {
  if (level < 2) return 0;
  const { era, rnd } = tier(b, level);
  if (!era) return massOf(MASS, town.grid, b, cell, edge, level);
  // What came later stands out over the old house, or back behind a terrace of its own.
  return rnd(8) < 0.42 ? 0.16 + 0.34 * rnd(9) : rnd(8) < 0.7 ? -0.55 - 0.35 * rnd(9) : 0;
}

const SHEET: readonly MatId[] = [Mat.corrugated, Mat.boxProfile, Mat.galvanised, Mat.chippedPaint];
/** Sheet metal is painted now and then; what rusts is below its fixings. */
export const worn = (f: Finish): SurfaceOptions => ({ wear: SHEET.includes(f.mat) ? f.wear * 0.6 : f.wear });

/** Signs come in every colour here, whatever the building's own. */
const TRADES = [0xff3b5c, 0x36e0d0, 0xffb030, 0x4aa8ff, 0xff3a28, 0x3dffb0, 0xff6a2a, 0xf4f0ff] as const;
export const signColor = (c: RoomCtx, r: number): number => (r < 0.35 ? c.swatch.neon : r < 0.5 ? c.swatch.neon2 : TRADES[Math.floor(((r - 0.5) / 0.5) * TRADES.length) % TRADES.length]!);
