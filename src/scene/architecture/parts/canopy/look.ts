import { Mat, type MatId, type MeshWriter } from '../../../../engine';
import { hash } from '../../../../model';
import type { RoomCtx } from '../../context';
import { mixColor, shade } from '../common';

export type Rail = 'panel' | 'bars' | 'sheet' | 'wired' | 'timber';

/** Structure of a building: open galleries, tall glass, a grid of fins, flat panels, deep loggias, ribbons of windows, a bare frame, boxes stuck on. */
export const KINDS = ['gallery', 'glass', 'grid', 'panels', 'loggia', 'ribbon', 'frame', 'boxes'] as const;
export type Kind = (typeof KINDS)[number];

/** One building of the old estate and what its growers made of it. */
export interface Look {
  kind: Kind;
  /** Columns and slabs. */
  frame: MatId;
  frameColor: number;
  /** Wall between them. */
  infill: MatId;
  infillColor: number;
  /** What the ground floor is faced with, against splashes and handcarts. */
  foot: MatId;
  footColor: number;
  /** Another wall, for storeys that were done differently. */
  other: MatId;
  otherColor: number;
  /** What later storeys and boxes are clad in. */
  cladding: MatId;
  claddingColor: number;
  rail: Rail;
  /** Paint that is left on balcony fronts and doors. */
  paint: number;
  /** Window frames. */
  sash: number;
  /** How far the plants have got, 0..1. */
  grown: number;
  /** Whether there is glass block in it: in one house of eight. */
  blocks: boolean;
  rnd(salt: number): number;
}

const GREY = 0x8b8a80;
const FRAMES: readonly (readonly [MatId, number])[] = [
  [Mat.stainedConcrete, 0x8a887d],
  [Mat.mossConcrete, 0x84867a],
  [Mat.castConcrete, 0x7f7e76],
  [Mat.stainedConcrete, 0x6c6c64],
  [Mat.castConcrete, 0x9a9486],
  [Mat.plaster, 0x8d8a7a],
];
const INFILLS: readonly MatId[] = [Mat.castConcrete, Mat.peelingPlaster, Mat.mosaic, Mat.stainedConcrete, Mat.brick, Mat.paintedBrick, Mat.plaster, Mat.grimyTile];
const FOOTS: readonly (readonly [MatId, number])[] = [[Mat.grimyTile, 0x5e7363], [Mat.brick, 0x7a5646], [Mat.whiteTile, 0x8f9486], [Mat.paintedBrick, 0x6a7d72], [Mat.mosaic, 0x4a5a66], [Mat.grimyTile, 0x85583f], [Mat.stainedConcrete, 0x504f49]];
const CLADDINGS: readonly (readonly [MatId, number])[] = [[Mat.rustCorrugated, 0xffffff], [Mat.boxProfile, 0x7f8a80], [Mat.plywood, 0x8a7d66], [Mat.paintedWood, 0x73816f], [Mat.corrugated, 0x86857a], [Mat.planks, 0x6f6455]];
const RAILS: readonly Rail[] = ['panel', 'bars', 'sheet', 'wired', 'timber'];
const SASHES = [0x7d7a6e, 0x5a5348, 0x4d5a4c, 0x8f8a7c, 0x3c3f3c] as const;

export function lookFor(c: RoomCtx): Look {
  const { rnd, family } = c.building;
  const pick = <T>(a: readonly T[], salt: number): T => a[Math.floor(rnd(salt) * a.length)]!;
  const [frame, frameColor] = pick(FRAMES, 101);
  const infill = pick(INFILLS, 102);
  const other = pick(INFILLS.filter((m) => m !== infill), 103);
  const [cladding, claddingColor] = pick(CLADDINGS, 104);
  const [foot, footColor] = pick(FOOTS, 115);
  const wall = (m: MatId, t: number) => shade(mixColor(c.swatch.wall, m === Mat.peelingPlaster || m === Mat.plaster ? 0xb3ad9d : m === Mat.brick ? 0x8a6a58 : GREY, 0.42 + 0.2 * t), 0.06 - 0.22 * t);
  return {
    kind: KINDS[family(KINDS.length)]!,
    frame,
    frameColor: shade(frameColor, 0.08 - 0.2 * rnd(105)),
    infill,
    infillColor: wall(infill, rnd(106)),
    ...(infill === Mat.brick ? { foot: infill, footColor: wall(infill, 1) } : { foot, footColor: shade(footColor, 0.1 - 0.2 * rnd(116)) }),
    other,
    otherColor: wall(other, rnd(107)),
    cladding,
    claddingColor,
    rail: pick(RAILS, 108),
    paint: mixColor(c.swatch.wall, 0x6f7068, 0.3 + 0.3 * rnd(109)),
    sash: pick(SASHES, 110),
    grown: 0.2 + 0.8 * rnd(111),
    blocks: rnd(112) < 0.12,
    rnd,
  };
}

export const concrete = (w: MeshWriter, k: Look): MeshWriter => w.surface(k.frame, k.frameColor, { wear: 0.9 });
export const rust = (w: MeshWriter): MeshWriter => w.surface(Mat.rust, 0x7a5a45, { wear: 0.9 });

/** Grow lamps seen through wet glass: pinkish LEDs, or a plain warm white. */
export const GROW = 0xf59adf;
export const PLAIN = 0xffeed8;
const SODIUM = 0xffb871;
export const DARK = 0x3c443c;
/** Lamp of a greenhouse; `t` 0..1. Every grower swears by one kind, and LEDs burn in a third of the panes at most. */
export const lampOf = (k: Look, t: number): number => (k.rnd(165) < 0.6 && t < 0.33 ? GROW : k.rnd(169) < 0.35 ? SODIUM : PLAIN);

const DRUMS = [0x5e6f78, 0x857e6e, 0x596356, 0x6b5a4e] as const;
/** What the sun left of a plastic drum's colour. */
export const drumTint = (seed: number): number => DRUMS[Math.floor(seed * 37) % DRUMS.length]!;

/** Stable 0..1 for one wall of a building's storey. */
export const roll = (c: RoomCtx, edge: number, level: number, salt: number): number => hash(c.cell * 4 + edge, level, salt, 61);
