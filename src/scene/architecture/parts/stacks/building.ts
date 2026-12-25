import { Mat, type MatId, type SurfaceOptions } from '../../../../engine';
import type { Town } from '../../../../model';
import type { RoomCtx } from '../../context';
import { massOf, type MassingRule } from '../../plan';
import { type Building, type Choices, mixColor, shade, type Tier, tierOf } from '../common';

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
const WASHES = [0xa99f86, 0x8a9f95, 0xa58a7e, 0x93a0a8, 0xb09f74, 0x9c9c94, 0x7f8f9c, 0xa67f72] as const;
const PAINTS = [0x4f6a66, 0x5a4636, 0x3f5f55, 0x6b4234, 0x5d4448, 0x46525e, 0x6a5a34, 0x3c3a38] as const;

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
  const base = shade(mixColor(era ? pick(WASHES, rnd(12)) : c.swatch.wall, DUST, 0.1 + 0.26 * rnd(1)), (rnd(2) - 0.42) * 0.36);
  const wall = era ? pick(ADDED_WALLS, rnd(3)) : pick(WALLS[kind], rnd(3));
  let patch: MatId = pick(PATCHES, rnd(4));
  if (patch === wall) patch = Mat.stucco;
  return {
    ...house,
    wall: { mat: wall, color: wall === Mat.brick ? mixColor(base, 0xffffff, 0.45) : base, wear: 0.5 + 0.35 * rnd(5) },
    patch: { mat: patch, color: mixColor(shade(base, 0.12), 0x9a958a, 0.5), wear: 0.8 },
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
