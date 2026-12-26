import { FLOOR_H, type Town } from '../../../../model';
import type { WallCtx } from '../../context';
import { did, type EventRule, type Feature, type FeatureRule, lerp, massOf, type MassingRule, type Opening, type OpeningRule, overlaps, plan, type Range, type Rect, type Rules, type Slice, type ZoneRule } from '../../plan';
import { type Building, MURAL, stands as airFor } from '../common';
import { type Kind, KINDS, lookFor } from './look';

/**
 * What the estate was built with. `cell`, `band` and `bay` fill the space between piers, `entry` is a door onto a gallery, `house`
 * and `shaft` go through several storeys.
 */
export type Fill = 'window' | 'pair' | 'bath' | 'wide' | 'cell' | 'band' | 'bay' | 'glass' | 'house' | 'loggia' | 'french' | 'entry' | 'stair' | 'shaft' | 'shutter' | 'store' | 'door';

type R = Rules<Fill>;
type Z = readonly [ZoneRule<Fill>, number];

const OPENINGS: Readonly<Record<Fill, OpeningRule>> = {
  window: { width: [0.8, 1.7], sill: [0.5, 1.3], head: [2, 2.75], reveal: [0.14, 0.26] },
  pair: { width: [0.6, 0.95], count: [2, 3], gap: [0.1, 0.32], sill: [0.55, 1.3], head: [1.95, 2.7], reveal: [0.14, 0.24], least: 0.42 },
  bath: { width: [0.4, 0.65], sill: [1.15, 1.6], head: [1.95, 2.6], reveal: [0.1, 0.2], least: 0.35, use: 'bath' },
  wide: { width: [1.9, 2.9], sill: [0.45, 1.15], head: [2.05, 2.75], reveal: [0.14, 0.24], least: 1.4, instead: 'window' },
  cell: { width: 'bay', sill: [0.14, 0.9], head: [2.65, 2.9], reveal: [0.2, 0.32] },
  band: { width: 'bay', sill: [0.55, 1.3], head: [1.95, 2.75], reveal: [0.14, 0.2] },
  bay: { width: 'bay', sill: [0.03, 0.05], head: [2.8, 3], reveal: [0.25, 0.5] },
  glass: { width: [1.5, 3.2], sill: [0.35, 0.65], head: [2.55, 2.95], reveal: [0.1, 0.18], least: 0.9 },
  house: { width: 'bay', sill: [0.1, 0.1], head: [3, 3], reveal: [0.1, 0.13], use: 'work' },
  loggia: { width: [2.2, 3.8], sill: [0.02, 0.03], head: [2.6, 2.95], reveal: [1.05, 1.2], least: 1.5, instead: 'glass' },
  french: { width: [1, 1.8], sill: [0.02, 0.04], head: [2.1, 2.45], reveal: [0.14, 0.24], reach: [0.5, 1.35], instead: 'window', least: 0.8 },
  entry: { width: [0.86, 0.96], sill: [0.02, 0.02], head: [2.05, 2.2], reveal: [0.1, 0.2], use: 'common' },
  stair: { width: [0.6, 1.1], sill: [0.4, 1.2], head: [2.6, 3], reveal: [0.1, 0.2], use: 'common' },
  shaft: { width: [0.8, 1.5], sill: [0, 0], head: [3, 3], reveal: [0.14, 0.2], use: 'common' },
  shutter: { width: [2, 3.1], sill: [0.02, 0.02], head: [2.4, 2.65], reveal: [0.14, 0.22], least: 1.5, instead: 'store' },
  store: { width: [1.6, 3], sill: [0.3, 0.55], head: [2.5, 2.8], reveal: [0.14, 0.22], least: 0.9 },
  door: { width: [0.94, 1.04], sill: [0.02, 0.02], head: [2.08, 2.16], reveal: [0.18, 0.2] },
};

const SMALL = ['window', 'pair', 'bath', 'wide'] as const;
const LARGE = ['wide', 'band', 'cell', 'bay', 'glass', 'store'] as const;
const PANES = [...SMALL, 'band', 'cell', 'bay', 'glass', 'store'] as const;

const EVENTS: readonly EventRule<Fill>[] = [
  { what: 'bricked', as: 'alter', blind: true, weight: 1.1, on: [...PANES, 'shutter'], by: { gone: 3, living: 0.4 } },
  { what: 'boarded', as: 'alter', blind: true, weight: 0.9, on: PANES, by: { gone: 5, family: 0.4 } },
  { what: 'sheeted', as: 'alter', blind: true, weight: 0.9, on: LARGE, by: { gone: 3 } },
  { what: 'louvred', as: 'alter', blind: true, weight: 0.9, on: ['window', 'pair', 'bath', 'wide', 'band', 'cell'], by: { kitchen: 3, trade: 2, gone: 0.3 } },
  { what: 'blocked', as: 'alter', weight: 0.7, on: ['window', 'bath', 'band', 'cell'], by: { bath: 4 } },
  { what: 'ruined', as: 'alter', blind: true, weight: 0.7, on: ['cell', 'bay', 'glass', 'wide'], by: { gone: 7, family: 0.3 } },
  { what: 'glazed', as: 'alter', weight: 1.4, on: ['window', 'wide', 'band', 'cell', 'bay', 'shutter'], by: { trade: 3, gone: 0.2 } },
  { what: 'walled', as: 'alter', blind: true, weight: 2, on: ['cell', 'loggia', 'glass', 'shutter'], by: { family: 2 } },
  { what: 'enlarged', as: 'alter', weight: 1.6, on: ['window', 'bath'], grow: { sides: [0.05, 0.55], sill: [-0.35, 0.05], head: [0, 0.2] } },
  { what: 'reduced', as: 'alter', weight: 1.4, on: ['window', 'wide', 'glass'], grow: { sides: [-0.34, 0.02], sill: [0, 0.5] } },
  { what: 'moved', as: 'alter', weight: 1.5, on: ['window', 'bath'], grow: { sides: [-0.45, 0.45], sill: [-0.2, 0.3], head: [-0.1, 0.25] } },
  { what: 'painted', as: 'alter', weight: 1.4, on: SMALL, by: { gone: 0.2, trade: 2 } },
  { what: 'planted', as: 'alter', weight: 3.2, on: ['french', 'loggia'], by: { gone: 0.4 } },
  { what: 'washing', as: 'alter', weight: 1.7, on: ['french', 'loggia'], by: { family: 2, gone: 0 } },
  { what: 'screened', as: 'alter', weight: 1.4, on: ['french'], by: { gone: 2 } },
  { what: 'closed', as: 'alter', weight: 2, on: ['french', 'loggia'], by: { trade: 2 } },
  { what: 'repainted', as: 'alter', weight: 2, on: ['entry', 'shutter'] },
  { what: 'gated', as: 'alter', weight: 1.5, on: ['entry'] },
  { what: 'nailed', as: 'alter', blind: true, weight: 0.8, on: ['entry'], by: { gone: 5 } },
  { what: 'box', as: 'add', weight: 3.4, on: ['window', 'pair', 'wide', 'band'], by: { gone: 0, family: 1.4 }, reach: 0.45, leaves: { mark: 'leak', width: [0.3, 0.8], length: [0.6, 3] } },
  { what: 'shelf', as: 'add', weight: 1.4, on: ['window', 'wide', 'cell'], by: { gone: 0, old: 2 }, reach: 0.42 },
  { what: 'cage', as: 'add', weight: 1.5, on: ['window', 'pair', 'wide'], by: { gone: 0.2 }, reach: 0.6, leaves: { mark: 'rust', width: [0.2, 0.4], length: [0.6, 1.8] } },
  { what: 'hood', as: 'add', weight: 1.5, on: ['window', 'wide', 'bath', 'glass', 'shutter'], reach: 0.62 },
  { what: 'awning', as: 'add', weight: 0.9, on: ['window', 'wide', 'shutter', 'store'], by: { trade: 3, gone: 0 }, reach: 1.1 },
  { what: 'laundry', as: 'add', weight: 1.2, on: ['window', 'wide', 'band'], by: { family: 2, gone: 0 }, reach: 0.7 },
  { what: 'cooler', as: 'add', weight: 2.2, on: ['window', 'pair', 'wide', 'band', 'bath', 'glass', 'store'], by: { bed: 1.6, gone: 0 }, size: [0.92, 0.82], leaves: { mark: 'leak', width: [0.3, 0.75], length: [1, 5] } },
  { what: 'grille', as: 'add', weight: 1.1, on: ['window', 'bath', 'wide', 'store'], by: { old: 2 } },
  { what: 'sprouting', as: 'add', weight: 2.4, on: ['cell', 'bay', 'glass', 'band'], by: { gone: 2 } },
];

const F = {
  /** Greenhouses that stand out of the wall over several floors, one a slender shaft, the other as wide as a flat. */
  tallHouse: { what: 'house', chance: 0.9, on: ['front'], width: [1.5, 2.6], storeys: [3, 7], share: 0.62, push: [0.25, 0.7], opening: 'house', clears: true, inset: [0.2, 1.1] },
  wideHouse: { what: 'house', chance: 0.8, on: ['front', 'side'], width: [2.8, 5.2], storeys: [2, 4], share: 0.5, push: [0.45, 1.05], opening: 'house', clears: true, inset: [0.15, 0.9] },
  flushHouse: { what: 'house', chance: 0.6, on: ['front', 'side'], width: [1.8, 3.6], storeys: [2, 5], share: 0.4, opening: 'house', clears: true, inset: [0.3, 0.6] },
  roofHouse: { what: 'house', chance: 0.55, on: ['front', 'side'], width: [2.6, 6], storeys: [1, 3], from: 'roof', push: [0.4, 1], opening: 'house', clears: true, inset: [0.1, 0.5] },
  tower: { what: 'tower', chance: 0.5, on: ['front', 'side'], width: [1.7, 2.6], storeys: [4, 16], from: 'ground', push: [0.5, 1.1], opening: 'stair', clears: true },
  slit: { what: 'slit', chance: 0.6, on: ['front', 'side'], width: [0.7, 1.2], storeys: [3, 14], from: 'ground', opening: 'stair', clears: true, inset: [0.4, 1] },
  recess: { what: 'recess', chance: 0.55, on: ['front', 'rear'], bays: [1, 2], storeys: [2, 5], share: 0.4, push: [-0.95, -0.5], inset: [0.02, 0.4] },
  box: { what: 'box', chance: 0.6, on: ['front', 'side'], bays: [1, 1], storeys: [1, 2], share: 0.4, push: [0.5, 1.15], inset: [0.12, 0.6] },
  shaft: { what: 'shaft', chance: 0.35, on: ['side', 'rear'], width: [0.9, 1.5], storeys: [3, 9], share: 0.7, opening: 'shaft', clears: true, inset: [0, 0.8] },
  riser: { what: 'riser', chance: 0.7, width: [0.42, 0.58], storeys: [3, 12], share: 0.7, clears: true },
  escape: { what: 'escape', chance: 0.4, on: ['side', 'rear'], width: [4.1, 4.1], storeys: [3, 9], share: 0.7 },
  scaffold: { what: 'scaffold', chance: 0.25, width: [3.4, 7], storeys: [2, 4], share: 0.3 },
  mural: { what: 'mural', chance: 0.18, on: ['side'], width: [3 * FLOOR_H * MURAL, 4 * FLOOR_H * MURAL], storeys: [3, 4], clears: true },
  number: { what: 'number', chance: 0.3, on: ['side'], width: [1.5, 2.4], storeys: [2, 3], clears: true },
  bed: { what: 'bed', chance: 0.6, on: ['front', 'rear'], bays: [2, 5], storeys: [1, 1], share: 0.4 },
} as const satisfies Record<string, FeatureRule<Fill>>;

const BASE: R['zones']['base'] = [
  [{ bay: [2.3, 3.6], uneven: 0.5, pier: [0.3, 0.7], order: 'free', align: [0.2, 0.8], fill: [['shutter', 3], ['store', 4], ['wide', 0.8], [null, 0.6]] }, 3],
  [{ bay: [1.7, 2.6], uneven: 0.7, pier: [0.3, 0.9], order: 'free', align: [0.1, 0.9], fill: [['store', 4], ['shutter', 3], ['window', 1], ['bath', 0.6], [null, 1]] }, 2],
];
const SIDE: R['zones']['side'] = [
  [{ bay: [2, 3.2], uneven: 0.9, pier: [0.6, 1.4], order: 'columns', odd: 0.26, align: [0, 1], fill: [['window', 3], ['pair', 1.4], ['bath', 2], [null, 2], ['french', 1.4]] }, 2],
  [{ bay: [1.7, 2.8], uneven: 0.7, pier: [0.5, 1.2], order: 'free', align: [0, 1], fill: [['window', 3], ['bath', 1.4], ['wide', 1.2], ['pair', 1.4], [null, 1.8]] }, 1],
];
const REAR: R['zones']['rear'] = [
  [{ bay: [1.5, 2.4], uneven: 0.7, pier: [0.3, 0.9], order: 'columns', odd: 0.24, align: [0.1, 0.9], fill: [['bath', 3], ['window', 4], ['pair', 1.4], ['french', 1.4], [null, 1]] }, 1],
  [{ bay: [2, 3], uneven: 0.5, pier: [0.4, 1], order: 'free', align: [0.2, 0.8], fill: [['window', 3], ['wide', 1.4], ['bath', 1.6], [null, 1]] }, 1],
];
const TOP: Z[] = [
  [{ bay: [2.2, 3.4], uneven: 0.5, pier: [0.2, 0.5], order: 'free', fill: [['glass', 4], ['wide', 2], ['window', 1.4], [null, 0.6]] }, 2],
  [{ bay: [0.95, 1.5], uneven: 0.4, pier: [0.08, 0.14], order: 'columns', across: true, fill: [['band', 6], [null, 0.8]] }, 1],
];

/** Rooms along a wall, each window where its room wanted it. */
const PLAIN: ZoneRule<Fill> = { bay: [1.4, 2.4], uneven: 0.7, pier: [0.3, 0.9], order: 'columns', odd: 0.24, align: [0.1, 0.9], fill: [['window', 4], ['pair', 2.4], ['bath', 1], ['french', 2.2], ['wide', 1.6], [null, 0.6]] };

const family = (middle: readonly Z[], features: readonly FeatureRule<Fill>[], more: { altered?: number; corner?: Range } = {}): R => ({
  openings: OPENINGS,
  door: 'door',
  zones: { base: BASE, middle, top: TOP, side: SIDE, rear: REAR },
  events: EVENTS,
  features: [...features, F.shaft, F.riser, F.mural, F.number, F.escape, F.scaffold],
  altered: more.altered ?? 0.5,
  corner: more.corner ?? [0.05, 0.6],
});

const RULES: Readonly<Record<Kind, R>> = {
  gallery: family(
    [
      [{ bay: [1.3, 2.1], uneven: 0.6, pier: [0.25, 0.7], order: 'columns', odd: 0.14, align: [0.15, 0.85], fill: [['window', 5], ['entry', 3.6], ['bath', 1.2]] }, 5],
      [{ bay: [2.2, 3.3], uneven: 0.6, pier: [0.3, 0.8], order: 'free', align: [0.2, 0.8], fill: [['wide', 3], ['french', 2.4], ['window', 2], ['glass', 1.2]] }, 2],
    ],
    [{ what: 'gallery', chance: 1, on: ['front', 'rear'], bays: [3, 9], storeys: [2, 6], share: 0.8 }, { ...F.tower, chance: 0.7 }, { ...F.roofHouse, chance: 0.4 }, F.recess, F.flushHouse],
  ),
  glass: family(
    [
      [PLAIN, 4],
      [{ bay: [2.4, 3.6], uneven: 0.6, pier: [0.25, 0.7], order: 'free', align: [0, 1], fill: [['glass', 3], ['wide', 2], ['pair', 1.6], ['french', 1.4], [null, 0.4]] }, 2.4],
      [{ bay: [1.2, 1.7], uneven: 0.4, pier: [0.25, 0.5], order: 'free', align: [0.2, 0.8], fill: [['window', 4], ['bath', 1.6], [null, 0.7]] }, 1.6],
    ],
    [F.tallHouse, F.wideHouse, F.roofHouse, F.bed, F.box],
  ),
  grid: family(
    [
      [{ bay: [1.35, 2.2], uneven: 0.4, pier: [0.16, 0.26], order: 'free', fill: [['cell', 6], ['bath', 0.7], [null, 0.3]] }, 4],
      [{ bay: [2.6, 3.9], uneven: 0.5, pier: [0.2, 0.32], order: 'free', fill: [['cell', 3], ['loggia', 2.4], ['glass', 1]] }, 2.4],
      [PLAIN, 1],
    ],
    [{ what: 'fins', chance: 1, on: ['front'], bays: [3, 9], storeys: [2, 5], share: 0.72 }, F.recess, { ...F.tallHouse, chance: 0.4 }, { ...F.tower, chance: 0.3 }],
    { altered: 0.6, corner: [0.05, 0.2] },
  ),
  panels: family(
    [
      [{ bay: [1.9, 3], uneven: 0.5, pier: [0.4, 0.8], order: 'columns', odd: 0.26, align: [0.1, 0.9], fill: [['window', 3], ['pair', 3], ['wide', 2], ['french', 2.4], [null, 0.4]] }, 4],
      [{ bay: [1.4, 2.1], uneven: 0.5, pier: [0.3, 0.7], order: 'columns', odd: 0.28, align: [0.1, 0.9], fill: [['window', 5], ['bath', 1.6], ['french', 1.6]] }, 2],
      [{ bay: [1, 1.7], uneven: 0.4, pier: [0.08, 0.16], order: 'columns', across: true, fill: [['band', 8], [null, 1]] }, 1.4],
      [{ bay: [2.4, 3.4], uneven: 0.4, pier: [0.4, 0.8], order: 'rows', odd: 0.2, fill: [['wide', 3], ['french', 2], ['window', 2]] }, 1.6],
    ],
    [F.slit, F.box, F.recess, F.bed, { ...F.flushHouse, chance: 0.4 }, { what: 'blank', chance: 0.5, bays: [1, 2], storeys: [2, 4], share: 0.3, clears: true }],
  ),
  loggia: family(
    [
      [{ bay: [2.7, 4], uneven: 0.45, pier: [0.3, 0.6], order: 'free', fill: [['loggia', 5], ['glass', 1.4], ['wide', 1.6], ['bay', 0.8], [null, 0.4]] }, 5],
      [PLAIN, 1.6],
    ],
    [F.slit, { ...F.roofHouse, chance: 0.4 }, { ...F.tallHouse, chance: 0.35 }],
    { altered: 0.62 },
  ),
  ribbon: family(
    [
      [{ bay: [0.95, 1.6], uneven: 0.4, pier: [0.07, 0.12], order: 'columns', across: true, fill: [['band', 14], [null, 1]] }, 5],
      [PLAIN, 1.4],
    ],
    [{ ...F.bed, chance: 1, share: 0.5 }, { what: 'ledge', chance: 0.7, on: ['front', 'side'], bays: [4, 12], storeys: [1, 1], share: 0.5 }, F.tower, F.box, { ...F.wideHouse, chance: 0.4 }],
    { altered: 0.46 },
  ),
  frame: family(
    [
      [{ bay: [2.6, 4], uneven: 0.5, pier: [0.3, 0.5], order: 'free', fill: [['bay', 6], ['loggia', 1.4], ['glass', 0.6]] }, 5],
      [{ bay: [1.7, 2.6], uneven: 0.5, pier: [0.3, 0.45], order: 'free', fill: [['bay', 4], ['cell', 2], [null, 0.4]] }, 2],
    ],
    [{ ...F.scaffold, chance: 0.6 }, { ...F.wideHouse, chance: 0.6 }, { ...F.escape, chance: 0.4, on: ['front', 'side', 'rear'] }],
    { altered: 0.72, corner: [0.02, 0.1] },
  ),
  boxes: family(
    [
      [{ bay: [1.6, 2.6], uneven: 0.8, pier: [0.4, 1.1], order: 'columns', odd: 0.26, align: [0, 1], fill: [['window', 5], ['pair', 2], ['bath', 1.4], ['wide', 1.4], [null, 0.9]] }, 3],
      [{ bay: [1.6, 2.4], uneven: 0.5, pier: [0.4, 0.8], order: 'free', align: [0.1, 0.9], fill: [['window', 4], ['pair', 1.6], ['bath', 1.6], ['french', 1.6], [null, 0.5]] }, 2],
    ],
    [{ ...F.box, chance: 1, storeys: [1, 1], share: 0.55 }, { ...F.box, chance: 0.9, bays: [2, 2], share: 0.4 }, { ...F.box, chance: 0.6, width: [1.6, 2.4], bays: undefined, storeys: [2, 4], share: 0.4 } as FeatureRule<Fill>, { ...F.roofHouse, chance: 0.4 }],
  ),
};

const MASS: Readonly<Record<Kind, readonly MassingRule[]>> = {
  gallery: [{ what: 'jetty', chance: 0.3, on: ['front'], by: [0.3, 0.6] }, { what: 'setback', chance: 0.45, by: [-1.2, -0.5] }],
  glass: [{ what: 'setback', chance: 0.5, by: [0.28, 0.5] }, { what: 'bulge', chance: 0.4, on: ['front'], by: [-0.6, 0.5] }],
  grid: [{ what: 'bulge', chance: 0.4, on: ['front'], by: [0.3, 0.6] }, { what: 'setback', chance: 0.4, by: [-1, -0.5] }],
  panels: [{ what: 'jetty', chance: 0.25, by: [0.3, 0.6] }, { what: 'setback', chance: 0.35, by: [-1.1, -0.5] }],
  loggia: [{ what: 'steps', chance: 0.35, on: ['front'], by: [0.2, 0.4] }, { what: 'setback', chance: 0.4, by: [-1.2, 0.4] }],
  ribbon: [{ what: 'jetty', chance: 0.5, on: ['front', 'side'], by: [0.4, 1] }, { what: 'bulge', chance: 0.4, by: [-0.6, 0.5] }],
  frame: [{ what: 'setback', chance: 0.5, by: [-1.2, -0.5] }, { what: 'bulge', chance: 0.35, on: ['front'], by: [-0.6, -0.3] }],
  boxes: [{ what: 'bulge', chance: 0.4, by: [-0.5, 0.6] }, { what: 'setback', chance: 0.4, by: [-1.1, 0.5] }],
};
export const massing = (town: Town, b: Building, cell: number, edge: number, level: number): number => massOf(MASS[KINDS[b.family(KINDS.length)]!], town.grid, b, cell, edge, level);

export type Site = Slice<Fill>;
export type Hole = Opening<Fill>;
export type Tall = Feature<Fill>;

/** How far things stand out of the wall that are not part of it. */
export function reachOf(f: Tall): number {
  switch (f.what) {
    case 'gallery':
      return lerp([1.15, 1.5], f.r(100));
    case 'fins':
      return lerp([0.34, 0.68], f.r(100));
    case 'ledge':
      return lerp([0.4, 0.7], f.r(100));
    case 'escape':
      return 1.25;
    case 'scaffold':
      return 1.35;
    case 'bed':
      return 0.42;
    default:
      return 0;
  }
}
/** Runs on from cell to cell; what does not is there whole or not at all. */
const RUNNING = ['gallery', 'fins', 'ledge', 'bed'];

function stands(c: WallCtx, f: Tall): boolean {
  const reach = reachOf(f);
  const whole = f.whole.x1 - f.whole.x0;
  if (['escape', 'scaffold', 'mural', 'number'].includes(f.what) && f.x1 - f.x0 < whole - 0.05) return false;
  return !reach || airFor(c, f, reach, RUNNING.includes(f.what));
}

/** Windows where a door was broken through later: moved to one side of it if there is room, and made no larger than that. */
function aside(openings: readonly Hole[], door: Rect, w: number): Hole[] {
  const kept = openings.filter((o) => !overlaps(o, door, 0.12));
  for (const o of openings) {
    if (kept.includes(o) || o.bay < 0) continue;
    const left = (o.x0 + o.x1) / 2 < w / 2;
    const [lo, hi] = left ? [0.35, door.x0 - 0.3] : [door.x1 + 0.3, w - 0.35];
    const wide = Math.min(o.x1 - o.x0, hi - lo, 1.8);
    const x0 = left ? hi - wide : lo;
    const at = { x0, x1: x0 + wide, y0: Math.max(0.8, o.y0), y1: Math.min(2.6, Math.max(2, o.y1)) };
    if (wide < 0.45 || kept.some((k) => overlaps(k, at, 0.12))) continue;
    kept.push({ ...o, ...at, kind: PLAINLY.includes(o.kind) ? o.kind : 'window', reach: 0, whole: at, on: { l: false, r: false, u: false, d: false }, acts: o.acts.filter((a) => !a.at) });
  }
  return kept;
}
const PLAINLY: readonly Fill[] = [...SMALL, 'glass'];

/** A wall's part of the façade, once it is known what has room in front of it. `gangway`: a bridge leads here. */
export function siteOf(c: WallCtx, gangway = false): Site {
  const s = plan(c, RULES[lookFor(c).kind]);
  s.features = s.features.filter((f) => stands(c, f));
  if (gangway) {
    const m = c.w / 2;
    const at = { x0: m - 0.48, x1: m + 0.48, y0: 0.02, y1: 2.12 };
    const like = s.openings[0];
    s.openings = aside(s.openings, at, c.w);
    s.features = s.features.filter((f) => !overlaps(f, at, 0.1));
    const r = (n: number) => c.frnd(c.wall.edge, 960 + n);
    s.openings.push({ ...at, kind: 'door', built: 'door', bay: -1, nth: 0, use: 'common', z: 0, reveal: 0.18, acts: [], reach: 0, on: { l: false, r: false, u: false, d: false }, whole: at, r, tenant: like?.tenant ?? { id: 0, kind: 'trade', neglect: 0.5, lit: 0.5, taste: 0.5, r } });
    if (s.openings.length < 2 && c.w > 3.4 && !s.features.some((f) => f.rule.clears || f.z)) {
      // Nobody walks past a wall without a window beside the door.
      const [t, half] = [c.rnd(960), 0.24 + 0.4 * c.rnd(961)];
      const x = t < 0.5 ? 0.4 + half : c.w - 0.4 - half;
      const beside = { x0: x - half, x1: x + half, y0: 0.9 + 0.5 * c.rnd(962), y1: 2.1 + 0.3 * c.rnd(963) };
      s.openings.push({ ...s.openings[0]!, ...beside, whole: beside, kind: half < 0.36 ? 'bath' : 'window', r: (n) => c.rnd(1000 + n) });
    }
    s.openings.sort((a, b) => a.x0 - b.x0);
  }
  // Growers keep late hours.
  for (const o of s.openings) o.tenant = { ...o.tenant, lit: 0.5 + 0.5 * o.tenant.lit };
  const walks = s.features.filter((f) => f.what === 'gallery');
  const under = s.features.filter((f) => reachOf(f) > 0);
  s.openings = s.openings.flatMap((o): Hole[] => {
    const walk = walks.some((f) => o.x0 > f.x0 + 0.05 && o.x1 < f.x1 - 0.05);
    if (under.some((f) => overlaps(f, o))) o.acts = o.acts.filter((a) => !a.reach);
    if (walk && o.kind === 'french') Object.assign(o, { kind: 'entry', reach: 0 });
    // A door onto nothing was walled up long ago, all but a window.
    if (!walk && o.kind === 'entry') Object.assign(o, { kind: 'window', y0: 0.86 + 0.2 * o.r(101), y1: Math.max(o.y1, 2.15) });
    if (c.level > 1 && o.kind === 'shutter') Object.assign(o, { kind: 'glass', y0: 0.45 });
    if (o.kind === 'loggia') {
      // Two of them must not meet inside a corner.
      const [x0, x1] = [o.on.l || c.wall.left !== 'convex' ? o.x0 : Math.max(o.x0, 1.35), o.on.r || c.wall.right !== 'convex' ? o.x1 : Math.min(o.x1, c.w - 0.5)];
      if (c.level > 1 && x1 - x0 > (o.on.l || o.on.r ? 0.02 : 1.3)) Object.assign(o, { x0, x1 });
      else Object.assign(o, { kind: 'glass', y0: 0.5, reveal: 0.16 });
    }
    if (o.kind === 'loggia' && (did(o, 'closed') || did(o, 'walled'))) o.reveal = 0.16;
    if (did(o, 'ruined')) o.reveal = 0.6;
    if (did(o, 'bricked')) o.reveal = 0.03 + 0.08 * o.r(102);
    return [o];
  });
  const [only] = s.openings;
  if (only && s.openings.length === 1 && !only.z && !only.reach && only.bay >= 0 && !only.on.l && !only.on.r && !s.features.length) {
    // The one window of a wall is never quite where it is on the next floor.
    const by = (c.level % 2 ? 1 : -1) * (0.16 + 0.34 * c.rnd(970));
    const x0 = Math.max(0.35, Math.min(c.w - 0.35 - only.x1 + only.x0, only.x0 + by));
    Object.assign(only, { x1: x0 + only.x1 - only.x0, x0, acts: only.acts.filter((a) => !a.at) });
    only.whole = { ...only.whole, x0, x1: only.x1 };
  }
  return s;
}
