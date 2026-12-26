import type { EventRule, FeatureRule, Rules, ZoneRule } from '../../plan';
import type { Choices } from '../common/variety';
import type { House } from './house';

export type Light = 'wide' | 'lattice' | 'small' | 'vault' | 'tall' | 'strip' | 'band' | 'veranda' | 'landing' | 'door' | 'glass' | 'slot' | 'louvre' | 'deck' | 'stage' | 'curtain' | 'arch' | 'cage' | 'shaft';

export const OPENINGS: Rules<Light>['openings'] = {
  wide: { width: [1.15, 2.1], sill: [0.58, 0.96], head: [1.85, 2.35], reveal: [0.07, 0.12], least: 0.95, instead: 'small' },
  lattice: { width: [0.95, 1.9], sill: [0.6, 1.05], head: [1.9, 2.42], reveal: [0.07, 0.11], least: 0.85, instead: 'small' },
  small: { width: [0.48, 0.98], sill: [0.98, 1.5], head: [1.68, 2.25], reveal: [0.07, 0.11], least: 0.42 },
  vault: { width: [0.56, 0.86], sill: [0.95, 1.35], head: [1.82, 2.3], reveal: [0.12, 0.2] },
  tall: { width: [0.72, 1.5], sill: [0.46, 0.92], head: [2.25, 2.82], reveal: [0.1, 0.18], least: 0.6, instead: 'small' },
  strip: { width: 'bay', sill: [0.8, 1.15], head: [2.02, 2.6], reveal: [0.1, 0.16], least: 1.3, instead: 'small', use: 'work' },
  band: { width: 'bay', sill: [1.15, 1.6], head: [2.15, 2.62], reveal: [0.08, 0.12], least: 1.2, instead: 'small' },
  veranda: { width: 'bay', sill: [0.06, 0.06], head: [2.28, 2.68], reveal: [0.08, 0.14], least: 1.8, instead: 'wide' },
  landing: { width: [1.02, 1.5], sill: [0.02, 0.02], head: [2.36, 2.76], reveal: [0.1, 0.16], least: 1, instead: 'small', use: 'common' },
  glass: { width: 'bay', sill: [0.24, 0.8], head: [2.5, 2.8], reveal: [0.1, 0.18], least: 1.3, instead: 'small', use: 'work' },
  slot: { width: [0.5, 0.8], sill: [0.3, 0.7], head: [2.7, 3], reveal: [0.1, 0.18], least: 0.45, use: 'common' },
  louvre: { width: 'bay', sill: [0.3, 0.7], head: [2.5, 2.9], reveal: [0.14, 0.2], least: 1.1, instead: 'small', use: 'work' },
  deck: { width: 'bay', sill: [0.03, 0.03], head: [2.5, 2.75], reveal: [0.08, 0.14], least: 1.8, instead: 'strip', use: 'work' },
  stage: { width: 'bay', sill: [0.1, 0.42], head: [2.72, 2.98], reveal: [0.1, 0.3], least: 1.3, instead: 'tall', use: 'work' },
  curtain: { width: 'bay', sill: [0.03, 0.03], head: [3.08, 3.12], reveal: [0.03, 0.06], least: 0.6, use: 'work' },
  arch: { width: [1, 2], sill: [0.24, 0.8], head: [2.72, 3], reveal: [0.2, 0.34], least: 0.8, instead: 'small', use: 'work' },
  cage: { width: [1.3, 2.9], sill: [0.03, 0.03], head: [2.2, 2.5], reveal: [0.1, 0.16], reach: [0.6, 0.95], least: 1.2, instead: 'wide', use: 'living' },
  shaft: { width: 'bay', sill: [0.03, 0.03], head: [3, 3], reveal: [0.08, 0.14], use: 'common' },
  door: { width: [0.82, 0.9], sill: [0.02, 0.02], head: [2.02, 2.08], reveal: [0.1, 0.12] },
};

const ROOMS = ['wide', 'lattice', 'small', 'tall'] as const;
export const EVENTS: readonly EventRule<Light>[] = [
  { what: 'planked', as: 'alter', blind: true, weight: 1.2, on: [...ROOMS, 'strip', 'glass'], by: { gone: 5, family: 0.4 } },
  { what: 'sheeted', as: 'alter', blind: true, weight: 0.8, on: ['wide', 'small', 'vault'], by: { gone: 4 }, leaves: { mark: 'rust', width: [0.2, 0.5], length: [0.6, 1.8] } },
  { what: 'enlarged', as: 'alter', weight: 2, on: ['small', 'lattice', 'tall'], grow: { sides: [0.05, 0.4], sill: [-0.3, 0.05], head: [0, 0.16] } },
  { what: 'reduced', as: 'alter', weight: 1.8, on: ['wide', 'lattice', 'tall', 'strip', 'band', 'louvre'], grow: { sides: [-0.35, 0], sill: [0, 0.4], head: [-0.15, 0] } },
  { what: 'moved', as: 'alter', weight: 2, on: ['wide', 'lattice', 'small', 'vault', 'tall'], grow: { sides: [-0.35, 0.35], sill: [-0.22, 0.28], head: [-0.12, 0.2] } },
  { what: 'film', as: 'alter', weight: 1.4, on: [...ROOMS, 'strip', 'glass'], by: { bed: 1.6, bath: 2 } },
  { what: 'fan', as: 'alter', weight: 1.1, on: ['small', 'strip', 'tall', 'glass'], by: { kitchen: 5, trade: 2, gone: 0 }, leaves: { mark: 'grime', width: [0.5, 1], length: [0.6, 1.8] } },
  { what: 'shuttered', as: 'alter', weight: 2, on: ['wide', 'lattice'], by: { gone: 2 } },
  { what: 'painted', as: 'alter', weight: 1, on: [...ROOMS, 'vault'], by: { trade: 2, gone: 0 } },
  { what: 'glazed', as: 'alter', weight: 3, on: ['veranda'] },
  { what: 'blinds', as: 'alter', weight: 2.4, on: ['veranda'], by: { gone: 0.3 } },
  { what: 'part', as: 'alter', weight: 2, on: ['veranda'] },
  { what: 'posters', as: 'alter', weight: 1.8, on: ['strip', 'glass'], by: { trade: 2 } },
  { what: 'split', as: 'alter', weight: 1.6, on: ['strip', 'band', 'glass', 'louvre'] },
  { what: 'walled', as: 'alter', weight: 2, on: ['deck', 'glass', 'louvre'], grow: { sides: [-1.1, 0], sill: [0, 0], head: [-0.2, 0] } },
  { what: 'glassed', as: 'alter', weight: 2, on: ['deck'] },
  { what: 'rolled', as: 'alter', weight: 2, on: ['deck'], by: { gone: 0.4 } },
  { what: 'shut', as: 'alter', blind: true, weight: 1.2, on: ['deck', 'glass'], by: { gone: 5 } },
  { what: 'dark', as: 'alter', blind: true, weight: 1.2, on: ['landing'], by: { gone: 3 } },
  { what: 'caged', as: 'alter', weight: 1.6, on: ['landing'] },
  { what: 'crates', as: 'alter', weight: 1.4, on: ['landing'] },
  { what: 'shut', as: 'alter', blind: true, weight: 1.8, on: ['vault'], by: { gone: 3 } },
  { what: 'half', as: 'alter', weight: 1.4, on: ['vault', 'band', 'lattice'] },
  { what: 'unbarred', as: 'alter', weight: 1.4, on: ['band'] },
  { what: 'rail', as: 'add', weight: 2.2, on: ['wide'], reach: 0.34 },
  { what: 'futon', as: 'add', weight: 1.6, on: ['wide'], by: { bed: 2.6, gone: 0, trade: 0 }, reach: 0.36 },
  { what: 'blind', as: 'add', weight: 1.8, on: ['wide', 'lattice', 'tall', 'small'], by: { old: 1.8, gone: 0.3 } },
  { what: 'pole', as: 'add', weight: 1.8, on: ['wide', 'small', 'tall'], by: { family: 2, gone: 0 }, reach: 0.62 },
  { what: 'tin', as: 'add', weight: 2.4, on: [...ROOMS, 'vault'], reach: 0.55 },
  { what: 'bars', as: 'add', weight: 1.4, on: ['wide', 'small', 'tall', 'vault'], by: { old: 2 } },
  { what: 'awning', as: 'add', weight: 1.5, on: ['tall', 'strip', 'wide'], by: { trade: 3, gone: 0 }, reach: 0.85 },
  { what: 'pots', as: 'add', weight: 1.4, on: ['wide', 'tall', 'small'], by: { old: 2, gone: 0 }, reach: 0.3 },
  { what: 'washing', as: 'add', weight: 4, on: ['veranda'], by: { family: 1.8, gone: 0 } },
  { what: 'cooler', as: 'add', weight: 2, on: ['wide', 'lattice', 'small', 'tall', 'strip', 'band', 'vault', 'glass', 'slot', 'louvre'], by: { bed: 1.6, gone: 0 }, size: [0.92, 0.82], places: ['below', 'side', 'above'], leaves: { mark: 'leak', width: [0.3, 0.7], length: [0.8, 3] } },
  { what: 'lamp', as: 'add', weight: 1.4, on: [...ROOMS, 'strip', 'landing', 'band', 'glass', 'slot', 'deck'], by: { trade: 3, gone: 0, old: 0.5 }, reach: 0.6, size: [0.5, 1], places: ['side'] },
  { what: 'vent', as: 'add', weight: 1.2, on: ['small', 'wide', 'strip', 'tall', 'glass', 'louvre'], by: { kitchen: 3, trade: 2, gone: 0.4 }, size: [0.5, 0.5], places: ['above', 'side'], leaves: { mark: 'grime', width: [0.3, 0.7], length: [0.6, 2.6] } },
  { what: 'meters', as: 'add', weight: 0.3, on: [...ROOMS, 'strip', 'landing'], size: [1.04, 0.8], places: ['side', 'below'], leaves: { mark: 'rust', width: [0.2, 0.6], length: [0.5, 1.6] } },
];

const SIDES: Choices<ZoneRule<Light>> = [
  [{ bay: [1.4, 2.2], uneven: 0.9, pier: [0.3, 0.9], order: 'columns', odd: 0.24, align: [0, 1], fill: [['small', 4], [null, 0.6], ['wide', 1.8], ['lattice', 0.8]] }, 1],
  [{ bay: [1.8, 2.8], uneven: 0.8, pier: [0.4, 1.1], order: 'free', align: [0, 1], fill: [[null, 0.5], ['small', 3], ['lattice', 1.2], ['strip', 1.2], ['wide', 1.6]] }, 1],
];
const BACKS: Choices<ZoneRule<Light>> = [
  [{ bay: [1.3, 2], uneven: 0.8, pier: [0.3, 0.8], order: 'columns', odd: 0.24, align: [0, 1], fill: [['small', 4], [null, 0.7], ['wide', 1.4]] }, 1],
  [{ bay: [1.7, 2.6], uneven: 0.7, pier: [0.4, 1], order: 'free', align: [0, 1], fill: [['small', 3], ['wide', 2], [null, 0.6], ['landing', 1.2]] }, 1],
];
/** Rooms under the roof. */
const TOPS: Choices<ZoneRule<Light>> = [
  [{ bay: [1.8, 3], uneven: 0.8, pier: [0.4, 1.2], order: 'free', align: [0, 1], fill: [['small', 3], ['wide', 2.6], [null, 0.4]] }, 2],
  [{ bay: [3, 6], uneven: 0.6, pier: [0.24, 0.5], order: 'rows', odd: 0.2, fill: [['band', 3], ['strip', 2], ['veranda', 1.4]] }, 2],
  [{ bay: [2.2, 3.4], uneven: 0.5, pier: [0.3, 0.8], order: 'columns', odd: 0.2, align: [0.1, 0.9], fill: [['wide', 3], ['lattice', 2], ['small', 1]] }, 2],
];

/** What owners added to their piece of the front, on no two houses over the same storeys. */
const pieces = (box: number, parcel: number): readonly FeatureRule<Light>[] => [
  { what: 'lanterns', chance: 0.62, on: ['front'], width: [1.5, 4.5], storeys: [1, 1], share: 0.36 },
  { what: 'lanterns', chance: 0.24, on: ['side', 'rear'], width: [1.4, 3], storeys: [1, 1], share: 0.3 },
  { what: 'box', chance: box, on: ['front', 'side'], bays: [1, 1], storeys: [1, 3], share: box * 0.75, push: [0.16, 0.55], inset: [0, 0.5] },
  { what: 'box', chance: box * 0.6, on: ['front', 'rear'], width: [1.4, 2.8], storeys: [1, 2], share: 0.4, push: [0.2, 0.6], inset: [0.05, 0.9] },
  { what: 'duct', chance: 0.5, width: [0.3, 0.36], storeys: [2, 5], share: 0.4, clears: true, inset: [0.2, 1.4] },
  { what: 'riser', chance: 0.6, width: [0.24, 0.3], storeys: [2, 8], share: 0.6, clears: true },
  { what: 'parcel', chance: parcel, bays: [1, 2], storeys: [1, 5], share: 0.75, inset: [0, 0.35] },
  { what: 'sheet', chance: 0.65, width: [0.6, 2.2], storeys: [1, 2], share: 0.45, inset: [0.3, 1.5] },
  { what: 'eave', chance: 0.35 + parcel * 0.5, width: [1.8, 6], storeys: [1, 1], share: 0.45 },
];

export const family = (middle: Choices<ZoneRule<Light>>, features: readonly FeatureRule<Light>[], more: Partial<Rules<Light>> = {}): Rules<Light> => ({
  zones: { middle, top: TOPS, side: SIDES, rear: BACKS },
  openings: OPENINGS,
  door: 'door',
  events: EVENTS,
  altered: 0.56,
  added: [0.6, 0.72],
  corner: [0.02, 0.24],
  features,
  ...more,
});

export const HOUSE_RULES: Record<House, Rules<Light>> = {
  /** A room to a parcel. */
  row: family(
    [
      [{ bay: [1.9, 3], uneven: 0.6, pier: [0.3, 0.8], order: 'columns', odd: 0.3, align: [0.1, 0.9], fill: [['wide', 4], ['small', 2.4], ['lattice', 1.7], [null, 0.3]] }, 3],
      [{ bay: [1.5, 2.4], uneven: 0.8, pier: [0.3, 1], order: 'free', align: [0, 1], fill: [['small', 3], ['wide', 2.4], ['lattice', 1.6], [null, 0.5]] }, 2],
      [{ bay: [2.6, 4], uneven: 0.5, pier: [0.24, 0.5], order: 'columns', odd: 0.2, fill: [['strip', 2], ['band', 2], ['wide', 2], ['veranda', 1]] }, 1.6],
    ],
    pieces(0.35, 0.95),
  ),
  /** Verandas along the rooms, a closed end with the bath in it. */
  inn: family(
    [
      [{ bay: [5, 9], uneven: 0.6, pier: [0.24, 0.5], order: 'rows', odd: 0.12, fill: [['veranda', 1]] }, 3],
      [{ bay: [2.5, 4], uneven: 0.8, pier: [0.24, 0.5], order: 'columns', odd: 0.14, fill: [['veranda', 4], ['small', 1.2], ['lattice', 1.4]] }, 3],
      [{ bay: [1.8, 2.7], uneven: 0.4, pier: [0.3, 0.6], order: 'columns', odd: 0.2, fill: [['wide', 3], ['lattice', 2]] }, 1.6],
    ],
    pieces(0.12, 0.3),
    { altered: 0.62 },
  ),
  /** Thick walls, few openings, each with iron shutters. */
  store: family(
    [
      [{ bay: [1.7, 2.7], uneven: 0.5, pier: [0.8, 1.5], order: 'columns', odd: 0.2, align: [0.2, 0.8], fill: [['vault', 4], [null, 1]] }, 3],
      [{ bay: [2.6, 4], uneven: 0.8, pier: [0.9, 2], order: 'free', align: [0, 1], fill: [['vault', 3], [null, 0.8], ['small', 1.2]] }, 2],
      [{ bay: [2, 3], uneven: 0.4, pier: [0.6, 1.2], order: 'columns', odd: 0.2, fill: [['vault', 2], ['lattice', 1.4], ['wide', 1]] }, 1],
    ],
    pieces(0.1, 0.12),
  ),
  /** Tall windows in a rendered front put up before a timber house. */
  front: family(
    [
      [{ bay: [1.15, 1.7], uneven: 0.2, pier: [0.3, 0.5], order: 'columns', odd: 0.14, fill: [['tall', 7], [null, 0.4]] }, 3],
      [{ bay: [1.6, 2.7], uneven: 0.8, pier: [0.3, 0.9], order: 'columns', odd: 0.16, align: [0.2, 0.8], fill: [['tall', 4], ['wide', 1.4], ['small', 1]] }, 2.4],
      [{ bay: [2.8, 5], uneven: 0.6, pier: [0.3, 0.6], order: 'rows', odd: 0.2, fill: [['strip', 3], ['band', 1]] }, 1.2],
    ],
    pieces(0.16, 0.25),
  ),
  /** One bar to a floor: its landing on the open stairs, and a strip of glass. */
  block: family(
    [
      [{ bay: [2, 4.4], uneven: 1, pier: [0.24, 0.5], order: 'columns', odd: 0.26, fill: [['strip', 4], ['landing', 2], ['small', 0.8]] }, 3],
      [{ bay: [1.5, 2.2], uneven: 0.6, pier: [0.24, 0.6], order: 'columns', odd: 0.18, fill: [['landing', 1.6], ['small', 2.4], ['strip', 1.6], [null, 0.6]] }, 2],
      [{ bay: [4, 8], uneven: 0.4, pier: [0.24, 0.4], order: 'rows', odd: 0.1, across: true, fill: [['strip', 1]] }, 1.4],
    ],
    pieces(0.18, 0.12),
    { altered: 0.6 },
  ),
  /** Holes cut where somebody needed one. */
  tin: family(
    [
      [{ bay: [1.3, 2.4], uneven: 1, pier: [0.3, 1], order: 'free', align: [0, 1], fill: [['small', 3], [null, 0.4], ['wide', 2.4], ['strip', 1.2]] }, 3],
      [{ bay: [2.4, 4], uneven: 1, pier: [0.4, 1.4], order: 'free', align: [0, 1], fill: [['wide', 2.4], ['strip', 1.6], ['small', 1.6], [null, 0.3]] }, 2],
    ],
    pieces(0.42, 0.85),
  ),
  /** Bars before everything. */
  lattice: family(
    [
      [{ bay: [3, 6], uneven: 0.6, pier: [0.24, 0.4], order: 'rows', odd: 0.12, fill: [['band', 3], ['lattice', 1]] }, 2.6],
      [{ bay: [1.8, 2.6], uneven: 0.3, pier: [0.3, 0.6], order: 'columns', odd: 0.14, fill: [['lattice', 6], ['wide', 1]] }, 3],
      [{ bay: [2.3, 3.8], uneven: 0.8, pier: [0.24, 0.6], order: 'columns', odd: 0.16, fill: [['band', 2.4], ['lattice', 2.4], ['wide', 1]] }, 2.4],
    ],
    pieces(0.2, 0.3),
    { altered: 0.56 },
  ),
  /** Rooms pushed out over the lane, one owner after another. */
  boxes: family(
    [
      [{ bay: [1.9, 2.8], uneven: 0.6, pier: [0.24, 0.5], order: 'free', align: [0, 1], fill: [['wide', 3], ['small', 2], ['strip', 1.4], [null, 0.3]] }, 3],
      [{ bay: [1.6, 2.3], uneven: 0.6, pier: [0.24, 0.6], order: 'columns', odd: 0.3, align: [0, 1], fill: [['small', 3], ['wide', 2], ['lattice', 1.4], [null, 0.4]] }, 2],
    ],
    pieces(0.95, 0.6),
  ),
};
