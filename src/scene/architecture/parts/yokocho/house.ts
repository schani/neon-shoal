import { Mat, type MatId, type MeshWriter } from '../../../../engine';
import { hash, type Town } from '../../../../model';
import type { RoomCtx, WallCtx } from '../../context';
import { massOf, type MassingRule } from '../../plan';
import { type Building, type Choices, type Hole, holedWall, mixColor, shade, type Tier, tierOf } from '../common';

export interface Skin {
  mat: MatId;
  color: number;
  wear: number;
}

/**
 * How a house was put together: a row of parcels, an inn with verandas, a plastered storehouse, a shop with a false
 * front, a block of tiny bars, a tin shed, a town house behind lattices, boxes pushed out over the lane.
 */
export const KINDS = ['row', 'inn', 'store', 'front', 'block', 'tin', 'lattice', 'boxes'] as const;
export type Kind = (typeof KINDS)[number];

/** A house, or what was later put on top of it. */
export interface Lot extends Tier<Kind> {
  main: Skin;
  second: Skin;
  /** Posts, beams, lattices. */
  timber: number;
  /** Doors and tin that somebody painted. */
  paint: number;
  /** Posts and beams show. */
  framed: boolean;
}

/** What one owner built between two posts. A front is shared by a few of them, none wider than a lorry. */
export interface House {
  x0: number;
  x1: number;
  skin: Skin;
  /** Depth of the wall: behind the posts, or flush. */
  z: number;
  /** Stable 0..1 values of this house, the same on both storeys of the lane. */
  r(k: number): number;
  /** The same, but different on every storey. */
  s(k: number): number;
}

const skin = (mat: MatId, color: number, wear = 0.7): Skin => ({ mat, color, wear });
type Palette = Pick<Lot, 'main' | 'second' | 'timber' | 'paint'>;
const PALETTES: readonly Palette[] = [
  { main: skin(Mat.timberWall, 0xb39a82), second: skin(Mat.plaster, 0x9a907c, 0.85), timber: 0x5a4636, paint: 0x5a6a5c },
  { main: skin(Mat.plaster, 0x9c7450, 0.85), second: skin(Mat.planks, 0xffffff), timber: 0x54402f, paint: 0x7a4a34 },
  { main: skin(Mat.paintedWood, 0x6a5660, 0.8), second: skin(Mat.plaster, 0x8c8488, 0.9), timber: 0x443a3c, paint: 0x5f4a58 },
  { main: skin(Mat.wood, 0x6d7684, 0.8), second: skin(Mat.boxProfile, 0x59677a, 0.5), timber: 0x3f4048, paint: 0x40526e },
  { main: skin(Mat.paintedWood, 0x66705a, 0.8), second: skin(Mat.peelingPlaster, 0x8f8f78, 0.8), timber: 0x4a4636, paint: 0x4f6048 },
  { main: skin(Mat.peelingPlaster, 0xaea48e, 0.8), second: skin(Mat.timberWall, 0xa08870), timber: 0x4a3c30, paint: 0x6d6250 },
  { main: skin(Mat.paintedWood, 0x7a3f34, 0.8), second: skin(Mat.planks, 0xe0d4c8), timber: 0x4a342c, paint: 0x74392f },
  { main: skin(Mat.planks, 0x8a8480, 0.6), second: skin(Mat.stucco, 0x6e6a66, 0.9), timber: 0x3a3532, paint: 0x4a4d50 },
];
export const LATER: readonly Skin[] = [
  skin(Mat.rustCorrugated, 0xffffff, 0.9),
  skin(Mat.corrugated, 0x6f7f7a, 0.5),
  skin(Mat.boxProfile, 0x8b8272, 0.45),
  skin(Mat.wood, 0xb8a898, 0.9),
  skin(Mat.stainedConcrete, 0xa09a8e, 0.85),
  skin(Mat.corrugated, 0x73808e, 0.42),
];
/** Walls of kinds that were never timber, or no longer look it. */
const WALLS: Partial<Record<Kind, readonly Skin[]>> = {
  inn: [skin(Mat.plaster, 0xa5977c, 0.8), skin(Mat.timberWall, 0x9c8468), skin(Mat.plaster, 0x86604a, 0.85)],
  store: [skin(Mat.plaster, 0xbdb7a8, 0.9), skin(Mat.plaster, 0x4a4846, 0.8), skin(Mat.stucco, 0x8c8474, 0.9)],
  front: [skin(Mat.stucco, 0x9a9284, 0.85), skin(Mat.chippedPaint, 0x5c786c, 0.5), skin(Mat.mosaic, 0x8f7a68), skin(Mat.brick, 0xd8ccc0, 0.8)],
  block: [skin(Mat.tile, 0x8a7a6a), skin(Mat.castConcrete, 0x96928a, 0.85), skin(Mat.mosaic, 0x6f7a7c), skin(Mat.stainedConcrete, 0xa09a90, 0.9)],
  tin: LATER,
  lattice: [skin(Mat.timberWall, 0x7a6450), skin(Mat.wood, 0x5c4a40, 0.8), skin(Mat.plaster, 0x9c8a62, 0.85)],
};
/** What gets put on top of a house. */
const ADDED: Choices<Kind> = [['tin', 3], ['boxes', 2.4], ['row', 2], ['inn', 1.4], ['lattice', 1.2], ['block', 1], ['front', 0.7]];

const pick = <T>(list: readonly T[], r: number): T => list[Math.floor(r * list.length)]!;
const tier = (b: Building, level: number): Tier<Kind> => tierOf(b, level, KINDS[b.family(KINDS.length)]!, ADDED, (kind, _, r) => (kind === 'block' ? 3 + Math.floor(r * 4) : 2 + Math.floor(r * 3)));

/** The house a storey belongs to. */
export function lotOf(c: RoomCtx): Lot {
  const house = tier(c.building, c.level);
  const { kind, era, rnd } = house;
  const base = PALETTES[era ? Math.floor(rnd(1) * PALETTES.length) : c.hue]!;
  const own = WALLS[kind];
  const main = own ? pick(own, rnd(2)) : base.main;
  return {
    ...base,
    ...house,
    main: own && kind !== 'tin' ? { ...main, color: mixColor(main.color, base.main.color === 0xffffff ? 0x8a8278 : base.main.color, 0.12 + 0.2 * rnd(3)) } : main,
    timber: shade(base.timber, (rnd(4) - 0.5) * 0.2),
    framed: kind === 'row' || kind === 'inn' || kind === 'lattice' || kind === 'boxes',
  };
}

/** Upper floors carried out over the lane on their beams. */
const MASS: readonly MassingRule[] = [
  { what: 'jetty', chance: 0.4, on: ['front'], by: [0.18, 0.55], from: [0, 1.99] },
  { what: 'jetty', chance: 0.2, on: ['side', 'rear'], by: [0.15, 0.4] },
];

/** How far a wall stands out of its lot, or behind it, metres. */
export function standing(town: Town, b: Building, cell: number, edge: number, level: number): number {
  if (level < 2) return 0;
  const { era, rnd } = tier(b, level);
  if (!era) return massOf(MASS, town.grid, b, cell, edge, level);
  // No later owner built quite above the one before.
  const side = b.aspects[edge] === 'front' ? 0 : 1;
  const [r, by] = [rnd(8 + side), rnd(10 + side)];
  return r < 0.4 ? 0.12 + 0.36 * by : r < 0.7 ? -0.2 - 0.6 * by : 0;
}

export const REVEAL = 0.1;
const RECESS = -0.09;

/** Who owns which stretch of this wall down in the lane, where every house is let door by door. */
export function houses(c: WallCtx, lot: Lot): House[] {
  const e = c.wall.edge;
  const n = Math.max(1, Math.round(c.w / (2.6 * (0.92 + 0.3 * c.frnd(e, 1)))));
  const share = Array.from({ length: n }, (_, i) => 0.75 + 0.5 * c.frnd(e, 2 + i));
  const total = share.reduce((a, b) => a + b, 0);
  const motley = lot.kind === 'row' || lot.kind === 'boxes' || lot.kind === 'tin';
  let x = 0;
  return share.map((part, i): House => {
    const r = (k: number) => hash(c.cell * 4 + e, i * 16 + lot.era, 700 + k);
    const s = (k: number) => hash(c.cell * 4 + e, i * 16 + c.level, 900 + k);
    const x0 = x;
    x += (c.w * part) / total;
    const q = r(0);
    const own = lot.kind === 'tin' ? 0.25 : lot.era === 0 ? 0.6 : 0.4;
    const base = !motley || q < own ? lot.main : q < own + 0.24 ? lot.second : LATER[Math.floor(r(1) * LATER.length)]!;
    const tone = motley ? r(4) : lot.rnd(5);
    return {
      x0,
      x1: x,
      skin: { ...base, color: base.color === 0xffffff ? shade(base.color, -0.12 * tone) : shade(mixColor(base.color, 0x807a70, 0.12), (tone - 0.55) * 0.22) },
      z: lot.framed && (lot.kind !== 'boxes' || r(2) < 0.75) ? RECESS : 0,
      r,
      s,
    };
  });
}

/** Wall of one house with its openings. */
export function shell(w: MeshWriter, c: WallCtx, { x0, x1, z, skin: k }: House, holes: readonly Hole[]): void {
  w.stream('core').surface(k.mat, k.color, { wear: k.wear });
  holedWall(w, x0, 0, x1, c.h, holes, REVEAL, z);
}

/** Posts between the houses and the beams on which the storeys sit. */
export function timbers(w: MeshWriter, c: WallCtx, list: readonly House[], { timber, framed }: Lot): void {
  if (!framed) return;
  w.stream('core').surface(Mat.wood, timber, { wear: 0.8 });
  const z1 = 0.022;
  const t = 0.06;
  const edge = (kind: string, m: number) => (kind === 'convex' ? m * z1 : 0);
  for (let i = 0; i <= list.length; i++) {
    const [first, last] = [i === 0, i === list.length];
    const x = first ? 0 : list[i - 1]!.x1;
    const a = first ? -edge(c.wall.left, c.ml) : last ? c.w - t * 2 : x - t;
    const b = last ? c.w + edge(c.wall.right, c.mr) : first ? t * 2 : x + t;
    w.box(a, 0, RECESS, b, c.h, z1, first ? 'ktbl' : last ? 'ktbr' : 'ktb');
  }
  for (const h of list) w.box(h.x0, c.h - 0.17, RECESS, h.x1, c.h, z1 - 0.004, 'klrt');
}

/** Frame of planed boards around an opening, standing a little proud of the wall. */
export function casing(w: MeshWriter, h: Hole, z: number, color: number, t = 0.055, out = 0.03): void {
  w.stream('core').surface(Mat.wood, color, { wear: 0.7 });
  w.box(h.x0 - t, h.y0, z - 0.02, h.x0, h.y1 + t, z + out, 'kb').box(h.x1, h.y0, z - 0.02, h.x1 + t, h.y1 + t, z + out, 'kb');
  w.box(h.x0, h.y1, z - 0.02, h.x1, h.y1 + t, z + out, 'klr');
  if (h.y0 > 0.1) w.box(h.x0 - t - 0.03, h.y0 - t, z - 0.02, h.x1 + t + 0.03, h.y0, z + out + 0.03, 'k');
}
