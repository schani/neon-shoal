import { Mat, type MatId, type MeshWriter } from '../../../../engine';
import { hash, type Town } from '../../../../model';
import type { RoomCtx, WallCtx } from '../../context';
import { massOf, type MassingRule } from '../../plan';
import { apart, type Building, type Choices, choose, type Hole, holedWall, mixColor, shade, type Tier, tierOf } from '../common';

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
/**
 * What stands on a lot too narrow for it, once timber will not carry: concrete with a bar on each floor. Landings on the
 * street, a name across every floor, rows of sashes, iron shutters, flights of steel, louvres, metal rooms hung on a frame,
 * floors open to the air.
 */
export const TOWERS = ['stairs', 'boards', 'sashes', 'vaults', 'flights', 'louvres', 'pods', 'decks'] as const;
export type House = (typeof KINDS)[number];
export type Tower = (typeof TOWERS)[number];
export type Kind = House | Tower;
/** The storey from which a house is one of those. */
export const TALL = 5;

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
  tower: boolean;
  /** What doors, casings and lattices are made of. */
  joinery: MatId;
}

/** What one owner built between two posts. A front is shared by a few of them, none wider than a lorry. */
export interface Parcel {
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
  stairs: [skin(Mat.tile, 0x8a6a56), skin(Mat.castConcrete, 0x96928a, 0.85), skin(Mat.mosaic, 0x5f6c72), skin(Mat.stainedConcrete, 0xa09a90, 0.9)],
  boards: [skin(Mat.panel, 0x8f8f88), skin(Mat.tile, 0xb0a78f), skin(Mat.castConcrete, 0x8d8a84, 0.8)],
  sashes: [skin(Mat.mosaic, 0x7a4c3c), skin(Mat.tile, 0x54585a), skin(Mat.mosaic, 0xa9a290), skin(Mat.stucco, 0x9a8f7c, 0.85)],
  vaults: [skin(Mat.brick, 0xd0b8a8, 0.8), skin(Mat.stucco, 0x6e6a64, 0.85), skin(Mat.tile, 0x6e3f36)],
  flights: [skin(Mat.castConcrete, 0x8f8c86, 0.85), skin(Mat.stainedConcrete, 0x9a948a, 0.85), skin(Mat.paintedBrick, 0x8d8474, 0.8)],
  louvres: [skin(Mat.castConcrete, 0x7c7c78, 0.75), skin(Mat.mosaic, 0x4c4e50), skin(Mat.tile, 0x9c7a5c)],
  pods: [skin(Mat.stainedConcrete, 0x8f8b84, 0.85), skin(Mat.castConcrete, 0x9a958a, 0.8)],
  decks: [skin(Mat.castConcrete, 0xa09c94, 0.85), skin(Mat.stucco, 0xaaa08c, 0.85), skin(Mat.tile, 0x66706a)],
};
/** Render and board on the walls nobody was meant to see. */
const FLANKS: readonly Skin[] = [
  skin(Mat.stainedConcrete, 0xa09a8e, 0.85), skin(Mat.stucco, 0xb5a58a, 0.9), skin(Mat.boxProfile, 0x8f918c, 0.42), skin(Mat.peelingPlaster, 0xb4a78e, 0.8), skin(Mat.stucco, 0x8a6f5e, 0.9),
  skin(Mat.paintedBrick, 0xa79c88, 0.8), skin(Mat.castConcrete, 0xa39d92, 0.85), skin(Mat.stucco, 0x7f8a78, 0.9), skin(Mat.peelingPlaster, 0xa88674, 0.85),
];
/** What gets put on top of a house. */
const ADDED: Choices<Kind> = [['tin', 3], ['boxes', 2.4], ['row', 2], ['inn', 1.4], ['lattice', 1.2], ['block', 1], ['front', 0.7]];

const TIMBER: Choices<Kind> = [['row', 3], ['boxes', 2], ['inn', 2], ['tin', 1.6], ['lattice', 1.4]];

export const pick = <T>(list: readonly T[], r: number): T => list[Math.min(list.length - 1, Math.floor(r * list.length))]!;
/** Whether the last two floors of a tall house are of timber, under a roof of tiles. */
export const crowned = (b: Pick<Building, 'rnd'>): boolean => b.rnd(90) < 0.34;

function tier(b: Building, level: number): Tier<Kind> {
  if (b.to < TALL) return tierOf<Kind>(b, level, KINDS[b.family(KINDS.length)]!, ADDED, (kind, _, r) => (kind === 'block' ? 3 : 2 + Math.floor(r * 3)));
  const below = b.to - b.from - 1;
  if (crowned(b) && below < 1) return tierOf<Kind>(b, level, choose(TIMBER, b.rnd(62)), TIMBER, () => 2);
  return tierOf<Kind>(b, level, TOWERS[b.family(TOWERS.length)]!, TIMBER, (_, era) => (era ? 2 : crowned(b) ? below : below + 2));
}

/** The house a storey belongs to. */
export function lotOf(c: RoomCtx): Lot {
  const house = tier(c.building, c.level);
  const { kind, era, rnd } = house;
  const tower = (TOWERS as readonly Kind[]).includes(kind);
  const base = PALETTES[era ? Math.floor(rnd(1) * PALETTES.length) : c.hue]!;
  const own = WALLS[kind];
  const draw = (k: number) => (era ? rnd(k) : apart(c.town.grid, c.cell, k));
  const main = own ? pick(own, draw(2)) : base.main;
  return {
    ...base,
    ...house,
    ...(tower ? { second: pick(FLANKS, draw(6)) } : {}),
    main: own && kind !== 'tin' ? { ...main, color: mixColor(main.color, base.main.color === 0xffffff ? 0x8a8278 : base.main.color, 0.12 + 0.2 * rnd(3)) } : main,
    timber: shade(base.timber, (rnd(4) - 0.5) * 0.2),
    framed: kind === 'row' || kind === 'inn' || kind === 'lattice' || kind === 'boxes',
    tower,
    joinery: tower ? Mat.chippedPaint : Mat.wood,
  };
}

/** Tiles were paid for where they are seen; the rest of a tower is whatever keeps the rain out. */
export const faceOf = (c: WallCtx, lot: Lot): Skin => (lot.tower && c.building.aspects[c.wall.edge] !== 'front' ? lot.second : lot.main);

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
export function houses(c: WallCtx, lot: Lot): Parcel[] {
  const e = c.wall.edge;
  const n = Math.max(1, Math.round(c.w / (2.6 * (0.92 + 0.3 * c.frnd(e, 1)))));
  const share = Array.from({ length: n }, (_, i) => 0.75 + 0.5 * c.frnd(e, 2 + i));
  const total = share.reduce((a, b) => a + b, 0);
  const motley = lot.kind === 'row' || lot.kind === 'boxes' || lot.kind === 'tin';
  let x = 0;
  const main = faceOf(c, lot);
  return share.map((part, i): Parcel => {
    const r = (k: number) => hash(c.cell * 4 + e, i * 16 + lot.era, 700 + k);
    const s = (k: number) => hash(c.cell * 4 + e, i * 16 + c.level, 900 + k);
    const x0 = x;
    x += (c.w * part) / total;
    const q = r(0);
    const own = lot.kind === 'tin' ? 0.25 : lot.era === 0 ? 0.6 : 0.4;
    const base = !motley || q < own ? main : q < own + 0.24 ? lot.second : LATER[Math.floor(r(1) * LATER.length)]!;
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
export function shell(w: MeshWriter, c: WallCtx, { x0, x1, z, skin: k }: Parcel, holes: readonly Hole[]): void {
  w.stream('core').surface(k.mat, k.color, { wear: k.wear });
  holedWall(w, x0, 0, x1, c.h, holes, REVEAL, z);
}

/** Posts between the houses and the beams on which the storeys sit. */
export function timbers(w: MeshWriter, c: WallCtx, list: readonly Parcel[], { timber, framed }: Lot): void {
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
export function casing(w: MeshWriter, h: Hole, z: number, color: number, t = 0.055, out = 0.03, mat: MatId = Mat.wood): void {
  w.stream('core').surface(mat, color, { wear: 0.7 });
  w.box(h.x0 - t, h.y0, z - 0.02, h.x0, h.y1 + t, z + out, 'kb').box(h.x1, h.y0, z - 0.02, h.x1 + t, h.y1 + t, z + out, 'kb');
  w.box(h.x0, h.y1, z - 0.02, h.x1, h.y1 + t, z + out, 'klr');
  if (h.y0 > 0.1) w.box(h.x0 - t - 0.03, h.y0 - t, z - 0.02, h.x1 + t + 0.03, h.y0, z + out + 0.03, 'k');
}
