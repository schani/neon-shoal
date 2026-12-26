import type { MeshWriter, NeonName, ScreenProgramme } from '../../engine';
import type { CornerKind, StyleId, Swatch, Town, Wall } from '../../model';
import type { Footing } from './floor';
import type { Lamp } from './streetPlan';
import type { NeonField } from './uniques';
import type { Building, Piece } from './parts/common/variety';

/**
 * What a style may look at. Geometry is cached per room, so it may depend only on this context
 * and on rooms within one level and one shared vertex of it.
 */
export interface RoomCtx {
  town: Town;
  cell: number;
  level: number;
  style: StyleId;
  hue: number;
  swatch: Swatch;
  building: Building;
  /** Inset footprint, world xz × 4, corner k at [2k, 2k+1]. */
  foot: Float32Array;
  /** Per corner, xz: foot + out * d is the outline pushed d metres outwards. Zero where the corner is inside the building. */
  out: Float32Array;
  /** How the outline turns at each corner. */
  corners: readonly [CornerKind, CornerKind, CornerKind, CornerKind];
  /** Centre of the footprint. */
  cx: number;
  cz: number;
  /** Stable 0..1 values: per room, per column, and per facade (one edge of a column). */
  rnd(salt: number): number;
  crnd(salt: number): number;
  frnd(edge: number, salt: number): number;
  /** A formation furnishes the top of this room. */
  isReserved(cell: number, level: number): boolean;
  /** Contiguous floors above this one (0 = top floor). */
  above: number;
  /** Contiguous floors below this one down to level 1 (0 = nothing under it but deck, or it hangs). */
  under: number;
  /** The stack below reaches the deck without a gap. */
  grounded: boolean;
  /** 1 in a hamlet, in thirds down to 0 in a city: how much people do to make a small place bright and lived in. */
  homely: number;
  /** Of a platform: 0 where nobody lives near, in thirds up to 1 on a street among houses. */
  lived: number;
  /** The neon drawing that hangs on a wall of this room, if one is left. */
  neon(edge: number, field: NeonField): NeonName | undefined;
  /** The film this house shows on a wall of LEDs, another one for every `piece`. */
  film(edge: number, piece?: number): ScreenProgramme;
}

/** The wall that continues another one in the next cell, of the same building. */
export interface Beside {
  opposite: number;
  walkOut: boolean;
  offset: number;
  /** Lowest and highest storey of the building there. */
  from: number;
  to: number;
}

/** One exposed wall. The writer's frame is already set to it: x 0..w, y 0..h, z out. */
export interface WallCtx extends RoomCtx {
  wall: Wall;
  w: number;
  h: number;
  /** Clear distance to the wall opposite at this level, in coarse steps up to 16 m. */
  opposite: number;
  /** It rises from the sea: no platform outside. */
  seaside: boolean;
  /** How far this wall stands out of its lot; its frame has moved along. */
  offset: number;
  /** The storey below and the one above stand as far out. */
  flush: { down: boolean; up: boolean };
  /** The same building going on beyond the left and right end, or null. */
  beside: readonly [Beside | null, Beside | null];
  /** Mitre: at depth z the wall runs from x = -ml * z to x = w + mr * z. Positive at convex corners. */
  ml: number;
  mr: number;
  /** The surface outside is flat and walkable: put a door here. */
  door: boolean;
  /** How high a pitched roof climbs against the middle of this wall. Keep openings above it. */
  rise: number;
  /** Which of our four corners is at the left / right of the panel. */
  leftCorner: number;
  rightCorner: number;
}

/** open: free edge, wants a parapet or eave. joined: same-level roof continues. abuts: a taller building rises here. */
export type EdgeKind = 'open' | 'joined' | 'abuts';

/** Exposed top of a room. Writer frame is world axes at (cx, y, cz). */
export interface RoofCtx extends RoomCtx {
  y: number;
  edges: readonly [EdgeKind, EdgeKind, EdgeKind, EdgeKind];
  /** Metres of free height, 100 when open to the sky. */
  headroom: number;
  /** A formation builds here: draw only the bare surface and parapets. */
  reserved: boolean;
}

/** Exposed underside of a hanging room. Writer frame is world axes at (cx, y, cz), y = the floor's base. */
export interface UnderCtx extends RoomCtx {
  y: number;
  below: 'sea' | 'deck' | 'roof';
  /** Metres down to that surface. */
  gap: number;
  /** open: free edge. joined: the neighbour hangs too. abuts: the neighbour stands on something and can carry us. */
  edges: readonly [EdgeKind, EdgeKind, EdgeKind, EdgeKind];
}

/** Walkable platform top with no building on it. Writer frame is world axes at (cx, DECK_Y, cz). */
export interface DeckCtx extends RoomCtx {
  /** open: sea beyond. joined: more deck. abuts: a building at street level. */
  edges: readonly [EdgeKind, EdgeKind, EdgeKind, EdgeKind];
  /** Something hangs above. */
  covered: boolean;
  /** Metres of headroom, 100 when open to the sky. */
  headroom: number;
  reserved: boolean;
  /** The lamp that may stand at each corner. */
  lamps: readonly Lamp[];
  /** What the walls around have standing or hanging over the pavement. */
  standing: Footing;
  /** What their doors need free there. */
  doorsteps: Footing;
}

/** How one district draws itself. Every method writes into the current part. */
export interface StyleBuilder {
  wall(w: MeshWriter, c: WallCtx): void;
  roof(w: MeshWriter, c: RoofCtx): void;
  under(w: MeshWriter, c: UnderCtx): void;
  deck(w: MeshWriter, c: DeckCtx): void;
  /** Platform side facing the sea, in a frame like a wall's: y 0 = KEEL_Y, y h = deck. */
  quay(w: MeshWriter, c: WallCtx): void;
  /** Set the surface of the narrow strip where a storey is set back from the one below. */
  ledge?(w: MeshWriter, c: RoomCtx): void;
  /** Height a roof reaches against a taller neighbour; 0 or absent when flat and walkable. May depend on its building alone. */
  pitch?(town: Town, cell: number, level: number): number;
  /** Whether a roof has room for a cat, a flock or a parcel. Absent: never. */
  flat?(town: Town, cell: number, level: number): boolean;
  /** Where something nobody can live in stands in the place of a room, by cell * LEVELS + level. May go by the whole town: what changes is found and drawn anew. */
  machines?(town: Town): ReadonlyMap<number, unknown>;
  /** Hash of anything else the geometry depends on, within the cells sharing a vertex. Must be cheap. */
  key?(town: Town, cell: number, level: number): number;
  /** How far the wall on an edge should stand out of the lot or, below 0, behind it. See plan/massing. */
  massing?(town: Town, b: Building, cell: number, edge: number, level: number): number;
  /** Set the surface of a wall's flank where the wall beside it lies further back. */
  flank?(w: MeshWriter, c: WallCtx): void;
  /** How many kinds of building it has. */
  families?: number;
  /** What a wall will show, for tests that no two storeys and no two neighbours look alike. */
  layout?(c: WallCtx): readonly Piece[];
  /** `wall` closes the strip down to the storey below by itself. */
  seals?: true;
}
