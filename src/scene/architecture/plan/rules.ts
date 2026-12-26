import type { DecalKind } from '../../../engine';
import type { WallCtx } from '../context';
import type { Aspect, Choices, Zone } from '../parts/common/variety';

export type Range = readonly [number, number];
/** Gives a stable 0..1 value for every salt. */
export type Rnd = (salt: number) => number;

export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** What a room behind an opening is for. The same use stands above itself from floor to floor, as the drains do. */
export type Use = 'living' | 'bed' | 'kitchen' | 'bath' | 'work' | 'common';

/** Whoever has the rooms behind a few neighbouring openings of one storey. */
export interface Tenant {
  id: number;
  kind: 'family' | 'single' | 'old' | 'trade' | 'gone';
  /** 0 keeps things in order, 1 lets them go. */
  neglect: number;
  /** Seed for lit glass: higher is lit for more of the night. */
  lit: number;
  /** Paint on their frames and what they put up. */
  taste: number;
  r: Rnd;
}

/** Something a tenant did at an opening. */
export interface Act {
  what: string;
  /** Where it hangs, if it needs a place of its own beside the opening. */
  at: Rect | null;
  reach: number;
  r: Rnd;
}

export interface Opening<K extends string = string> extends Rect {
  kind: K;
  /** What it was before anybody touched it. */
  built: K;
  /** Which bay of the façade, and which opening of that bay. */
  bay: number;
  nth: number;
  use: Use;
  tenant: Tenant;
  /** Plane it lies in, metres out of the wall, and depth of its reveal. */
  z: number;
  reveal: number;
  acts: Act[];
  /** Stands out this far where neighbours have room for it: balconies, bays. */
  reach: number;
  /** Goes on beyond this piece of wall, or into the next storey: no jamb, head or sill on that side. */
  on: { l: boolean; r: boolean; u: boolean; d: boolean };
  /** All of it, in the same metres; differs from the opening itself where `on` is set. */
  whole: Rect;
  r: Rnd;
}

/** Openings as they were built. Every range is drawn once a building, then missed by a centimetre or two each time. */
export interface OpeningRule {
  /** Clear width in metres. Cut to the bay. 'bay' fills it. */
  width: Range | 'bay';
  /** Heights above the floor. */
  sill: Range;
  head: Range;
  reveal: Range;
  /** Several side by side, `gap` metres apart. */
  count?: Range;
  gap?: Range;
  /** Stands out of the wall by this much: gives way where there is no room. */
  reach?: Range;
  /** What to build where it cannot stand out, or has no room. */
  instead?: string;
  /** Narrowest it can be, 0.45 m unless given. */
  least?: number;
  /** What the room behind must be, if it matters. */
  use?: Use;
}

/** One way to divide a stretch of storeys. */
export interface ZoneRule<K extends string> {
  /** Distance between piers, metres. */
  bay: Range;
  /** 0 all alike, 1 anything within the range. */
  uneven: number;
  /** Width of the wall between openings, metres. */
  pier: Range;
  /** What is built into the bays; null leaves a bay of plain wall. */
  fill: Choices<K | null>;
  /** columns: a bay is the same on every storey of the zone. rows: a storey is one thing throughout. free: every opening for itself. */
  order: 'columns' | 'rows' | 'free';
  /** Share of openings that do not follow the order. */
  odd?: number;
  /** Bays may lie across the joint between two cells of a building. For things that are drawn in pieces: ribbons, galleries. */
  across?: true;
  /** Where in its bay an opening lies: 0 left, 0.5 middle, 1 right. */
  align?: Range;
}

/** Something larger than a storey or a bay, or not bound to either. */
export interface FeatureRule<K extends string> {
  what: string;
  /** Chance that a façade has any. */
  chance: number;
  on?: readonly Aspect[];
  /** Whole bays, or a width in metres. */
  bays?: Range;
  width?: Range;
  storeys: Range;
  /** Share of the height it takes: more than one of them above each other, with gaps. */
  share?: number;
  /** ground: starts at the foot. roof: hangs from the top. */
  from?: 'ground' | 'roof';
  /** The bays it covers get one opening of this kind over its full height; otherwise they stay as they are, or are left out. */
  opening?: K;
  clears?: boolean;
  /** Moves this part of the wall out (oriel, stair tower) or in (loggia, shaft), metres. */
  push?: Range;
  /** Metres above its lowest and below its highest floor line where it starts and ends. */
  inset?: Range;
}

/** Where a thing hangs relative to the opening. */
export type Place = 'below' | 'side' | 'above' | 'in' | 'front';

/** What happens over sixty years. */
export interface EventRule<K extends string> {
  what: string;
  weight: number;
  /** alter: changes the opening itself. add: puts something up. An opening gets at most one of each, two of the latter by `Rules.added`. */
  as: 'alter' | 'add';
  /** Lets no light out. */
  blind?: true;
  on?: readonly K[];
  /** How much likelier it is for these uses and people; 0 rules it out. */
  by?: Partial<Record<Use | Tenant['kind'], number>>;
  /** New size: metres added to each side, drawn from the range. */
  grow?: { sides?: Range; sill?: Range; head?: Range };
  /** Needs this much air in front of the wall. */
  reach?: number;
  /** Size of something that needs a place of its own, and the places to try in turn. */
  size?: readonly [number, number];
  places?: readonly Place[];
  /** Mark that grows below it, over the storeys underneath; soot rises above it. Lengths in metres. */
  leaves?: { mark: DecalKind; width: Range; length: Range };
}

/** A family of buildings. `K` names everything that fills an opening. */
export interface Rules<K extends string = string> {
  zones: {
    base?: Choices<ZoneRule<K>>;
    middle: Choices<ZoneRule<K>>;
    top?: Choices<ZoneRule<K>>;
    side?: Choices<ZoneRule<K>>;
    rear?: Choices<ZoneRule<K>>;
  };
  openings: Readonly<Record<K, OpeningRule>>;
  /** What a door out onto a neighbour's roof or a terrace is. */
  door: K;
  features?: readonly FeatureRule<K>[];
  /** Chance that a zone goes on as the one below it was laid out. */
  steady?: number;
  events: readonly EventRule<K>[];
  /** The event that puts a light behind an opening, where no tenant does. */
  night?: string;
  /** Share of openings somebody has altered or added to, 0.5 unless given. */
  altered?: number;
  /** Where much more was put up than altered: shares of openings with something over them, and with something of a `size` beside them. */
  added?: readonly [over: number, beside: number];
  /** Wall at the ends of a façade, metres. */
  corner?: Range;
  /** Which storeys of the building are drawn from these rules, if not all. What runs on towards another ends at the floor line. */
  drawn?(c: WallCtx, level: number): boolean;
}

/** A feature where it passes this storey. */
export interface Feature<K extends string = string> extends Rect {
  what: string;
  rule: FeatureRule<K>;
  /** Its storeys. */
  from: number;
  to: number;
  z: number;
  on: Opening['on'];
  whole: Rect;
  r: Rnd;
}

/** Stain that began at something above. */
export interface Mark {
  kind: DecalKind;
  at: Rect;
  whole: Rect;
  z: number;
  seed: number;
}

export type { Zone };
