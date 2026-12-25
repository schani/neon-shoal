import { Mat, type MatId, type SurfaceOptions } from '../../../../engine';
import type { RoomCtx } from '../../context';
import { type Choices, choose, FRAMES, mixColor, shade } from '../common';

/** How a house was put together: each kind has openings, depth, rhythm and top of its own. */
export const STRUCTURES = ['scatter', 'balconies', 'gallery', 'ribbon', 'frame', 'oriels', 'party', 'fins'] as const;
export type Structure = (typeof STRUCTURES)[number];

export interface Finish {
  mat: MatId;
  color: number;
  wear: number;
}

/** A house, or one of the houses later put on top of it. */
export interface Block {
  structure: Structure;
  /** 0 is the original. */
  era: number;
  from: number;
  to: number;
  wall: Finish;
  /** Later repairs and tenants' own masonry. */
  patch: Finish;
  slab: number;
  /** Paint on doors, cages and shutters. */
  paint: number;
  /** How far it stands out over what is below, or steps back behind it. */
  jut: number;
  eyebrows: boolean;
  /** Stable 0..1 values. */
  rnd(salt: number): number;
}

const DUST = 0x8a867c;
/** Limewash and emulsion of whoever built on top. */
const WASHES = [0xa99f86, 0x8a9f95, 0xa58a7e, 0x93a0a8, 0xb09f74, 0x9c9c94, 0x7f8f9c, 0xa67f72] as const;
const PAINTS = [0x4f6a66, 0x5a4636, 0x3f5f55, 0x6b4234, 0x5d4448, 0x46525e, 0x6a5a34, 0x3c3a38] as const;

/** What each kind was finished in. */
const WALLS: Record<Structure, readonly MatId[]> = {
  scatter: [Mat.stainedConcrete, Mat.peelingPlaster, Mat.paintedBrick, Mat.mosaic],
  balconies: [Mat.peelingPlaster, Mat.plaster, Mat.mosaic, Mat.stucco],
  gallery: [Mat.plaster, Mat.stainedConcrete, Mat.tile],
  ribbon: [Mat.panel, Mat.castConcrete, Mat.mosaic, Mat.tile],
  frame: [Mat.stainedConcrete, Mat.castConcrete],
  oriels: [Mat.tile, Mat.mosaic, Mat.stucco],
  party: [Mat.stainedConcrete, Mat.peelingPlaster, Mat.plaster],
  fins: [Mat.stucco, Mat.castConcrete, Mat.tile],
};
const PATCHES = [Mat.plaster, Mat.peelingPlaster, Mat.brick, Mat.mosaic, Mat.paintedBrick, Mat.whiteTile] as const;
/** Kinds light and quick enough to build on a roof. */
const ADDED: Choices<Structure> = [['scatter', 3], ['frame', 3], ['balconies', 2.2], ['ribbon', 1.4], ['gallery', 1.4], ['fins', 0.8], ['oriels', 0.8]];
const ADDED_WALLS = [Mat.brick, Mat.plaster, Mat.corrugated, Mat.peelingPlaster, Mat.paintedBrick, Mat.panel] as const;

const pick = <T>(list: readonly T[], r: number): T => list[Math.floor(r * list.length)]!;

/** The house a storey belongs to. Tall ones were built upon, once or more. */
export function blockOf(c: RoomCtx): Block {
  const b = c.building;
  let structure: Structure = STRUCTURES[b.family(STRUCTURES.length)]!;
  let [era, from] = [0, b.from];
  let run = 5 + Math.floor(b.rnd(60) * 6);
  // What is left above has to be worth calling a house.
  while (c.level >= from + run && b.to > from + run) {
    from += run;
    run = 2 + Math.floor(b.rnd(61 + era * 3) * 6);
    era++;
    structure = choose(ADDED, b.rnd(62 + era * 3), structure);
  }
  const rnd = (salt: number) => b.rnd(1000 + era * 200 + salt);
  const base = shade(mixColor(era ? pick(WASHES, rnd(12)) : c.swatch.wall, DUST, 0.18 + 0.28 * rnd(1)), (rnd(2) - 0.5) * 0.36);
  const wall = era ? pick(ADDED_WALLS, rnd(3)) : pick(WALLS[structure], rnd(3));
  let patch: MatId = pick(PATCHES, rnd(4));
  if (patch === wall) patch = Mat.stucco;
  return {
    structure,
    era,
    from,
    to: b.to > from + run ? from + run - 1 : b.to,
    wall: { mat: wall, color: wall === Mat.brick ? mixColor(base, 0xffffff, 0.45) : base, wear: 0.5 + 0.35 * rnd(5) },
    patch: { mat: patch, color: mixColor(shade(base, 0.12), 0x9a958a, 0.5), wear: 0.8 },
    slab: mixColor(c.swatch.trim, DUST, 0.35 + 0.3 * rnd(6)),
    paint: PAINTS[Math.floor(rnd(7) * PAINTS.length)]!,
    jut: !era ? 0 : rnd(8) < 0.42 ? 0.16 + 0.28 * rnd(9) : rnd(8) < 0.66 ? -0.6 - 0.5 * rnd(9) : 0,
    eyebrows: rnd(11) < 0.45,
    rnd,
  };
}

export const worn = (f: Finish): SurfaceOptions => ({ wear: f.wear });
export const frameColor = (r: number): number => FRAMES[Math.floor(r * FRAMES.length)]!;

/** Signs come in every colour here, whatever the building's own. */
const TRADES = [0xff3b5c, 0x36e0d0, 0xffb030, 0x4aa8ff, 0xff3a28, 0x3dffb0, 0xff6a2a, 0xf4f0ff] as const;
export const signColor = (c: RoomCtx, r: number): number => (r < 0.35 ? c.swatch.neon : r < 0.5 ? c.swatch.neon2 : TRADES[Math.floor(((r - 0.5) / 0.5) * TRADES.length) % TRADES.length]!);
