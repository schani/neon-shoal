import type { WallCtx } from '../../context';
import { type EventRule, type FeatureRule, type OpeningRule, outline, overlaps, plan, type Rules, type Slice, type ZoneRule } from '../../plan';
import type { Choices, Piece } from '../common/variety';
import { clearBehind, oneEscape } from '../common/escape';
import { tiered } from '../common/tiers';
import { type Block, blockOf, type Structure } from './building';
import { racked } from './hung';
import { filmed } from './signs';

export type Kind = 'window' | 'wide' | 'pair' | 'bath' | 'tall' | 'balcony' | 'oriel' | 'loggia' | 'gallery' | 'ribbon' | 'dock' | 'fin' | 'stair' | 'door';

const OPENINGS: Rules<Kind>['openings'] = {
  window: { width: [0.95, 1.6], sill: [0.86, 1.3], head: [2.25, 2.85], reveal: [0.14, 0.3] },
  wide: { width: [1.7, 2.9], sill: [0.78, 1.22], head: [2.25, 2.8], reveal: [0.12, 0.24], least: 1.3, instead: 'window' },
  pair: { width: [0.6, 0.9], count: [2, 2], gap: [0.14, 0.34], sill: [0.86, 1.25], head: [2.25, 2.75], reveal: [0.14, 0.28] },
  bath: { width: [0.4, 0.66], sill: [1.3, 1.6], head: [2.1, 2.5], reveal: [0.1, 0.2], least: 0.35, use: 'bath' },
  tall: { width: 'bay', sill: [0.5, 1], head: [2.2, 2.8], reveal: [0.16, 0.3], use: 'common' },
  balcony: { width: [1.3, 2.4], sill: [0.02, 0.05], head: [2.1, 2.35], reveal: [0.14, 0.24], reach: [0.72, 1.08], instead: 'window', least: 1 },
  oriel: { width: [1.3, 2.5], sill: [0.68, 1.02], head: [2.3, 2.7], reveal: [0.02, 0.02], reach: [0.36, 0.64], instead: 'wide', least: 1.1 },
  loggia: { width: 'bay', sill: [0.06, 1.05], head: [2.5, 2.78], reveal: [0.14, 0.26], least: 1.4, instead: 'window' },
  gallery: { width: 'bay', sill: [0.1, 1.05], head: [2.52, 2.78], reveal: [0.16, 0.28], least: 2.2, instead: 'wide' },
  ribbon: { width: 'bay', sill: [0.78, 1.2], head: [2.2, 2.7], reveal: [0.1, 0.2], least: 1.5, instead: 'window', use: 'work' },
  dock: { width: [1.7, 2.1], sill: [0.04, 0.04], head: [2.36, 2.6], reveal: [0.16, 0.24], least: 1.6, instead: 'window', use: 'work' },
  fin: { width: 'bay', sill: [0.6, 1.2], head: [2.46, 2.9], reveal: [0.16, 0.28], least: 0.4 },
  stair: { width: [0.6, 0.95], sill: [0.35, 1.5], head: [2.6, 3], reveal: [0.18, 0.3], use: 'common' },
  door: { width: [0.9, 0.98], sill: [0.02, 0.02], head: [2.05, 2.12], reveal: [0.18, 0.2] },
};

const HOMES = ['window', 'wide', 'pair', 'bath'] as const;
/** Sixty years of tenants. What a kind of opening is not named in passes it by. */
const EVENTS: readonly EventRule<Kind>[] = [
  { what: 'bricked', as: 'alter', blind: true, weight: 0.8, on: [...HOMES, 'oriel', 'fin'], by: { gone: 3, living: 0.4 } },
  { what: 'boarded', as: 'alter', blind: true, weight: 0.8, on: [...HOMES, 'oriel', 'fin', 'stair', 'ribbon'], by: { gone: 5, family: 0.4 } },
  { what: 'filled', as: 'alter', weight: 1, on: ['window', 'wide'], by: { bath: 3, kitchen: 2, gone: 0 } },
  { what: 'enlarged', as: 'alter', weight: 2, on: ['window', 'bath'], grow: { sides: [0.05, 0.5], sill: [-0.35, 0.05], head: [0, 0.2] } },
  { what: 'reduced', as: 'alter', weight: 1.6, on: ['window', 'wide', 'pair'], grow: { sides: [-0.32, 0.02], sill: [0, 0.5] } },
  { what: 'moved', as: 'alter', weight: 1.6, on: ['window', 'bath'], grow: { sides: [-0.4, 0.4], sill: [-0.2, 0.3], head: [-0.1, 0.25] } },
  { what: 'painted', as: 'alter', weight: 2.6, on: [...HOMES, 'dock', 'stair'], by: { gone: 0.2, trade: 2 } },
  { what: 'fan', as: 'alter', weight: 1.2, on: ['window', 'wide', 'bath', 'fin', 'ribbon'], by: { kitchen: 5, trade: 2, gone: 0 }, leaves: { mark: 'grime', width: [0.5, 1], length: [0.5, 1.4] } },
  { what: 'film', as: 'alter', weight: 1.2, on: ['window', 'wide', 'fin', 'oriel', 'ribbon'], by: { bed: 1.6, gone: 0.3 } },
  { what: 'refitted', as: 'alter', weight: 2, on: ['balcony', 'oriel', 'loggia', 'fin', 'ribbon', 'gallery'], grow: { sides: [-0.3, 0.2], sill: [0, 0.3], head: [-0.2, 0.18] } },
  { what: 'glazed', as: 'alter', weight: 6, on: ['balcony'] },
  { what: 'tin', as: 'alter', blind: true, weight: 2.4, on: ['balcony'] },
  { what: 'half', as: 'alter', weight: 3, on: ['balcony'] },
  { what: 'mesh', as: 'alter', weight: 2, on: ['balcony'] },
  { what: 'closed', as: 'alter', weight: 3, on: ['loggia'], by: { gone: 0.4 } },
  { what: 'taken', as: 'alter', weight: 2.4, on: ['gallery', 'loggia'] },
  { what: 'barred', as: 'alter', weight: 1.8, on: ['gallery', 'loggia'], by: { old: 2 } },
  { what: 'louvred', as: 'alter', blind: true, weight: 1.2, on: ['ribbon'] },
  { what: 'split', as: 'alter', weight: 1.6, on: ['ribbon'] },
  { what: 'opened', as: 'alter', weight: 1, on: ['dock'] },
  { what: 'chained', as: 'alter', weight: 1.4, on: ['dock'] },
  { what: 'cage', as: 'add', weight: 4, on: ['window', 'wide', 'pair'], by: { family: 1.6, gone: 0.3 }, reach: 0.62, leaves: { mark: 'rust', width: [0.2, 0.7], length: [0.8, 2.8] } },
  { what: 'boxed', as: 'add', weight: 1.6, on: ['window', 'wide'], by: { kitchen: 3, gone: 0.2 }, reach: 0.6, leaves: { mark: 'leak', width: [0.3, 0.6], length: [0.8, 3] } },
  { what: 'grille', as: 'add', weight: 1.7, on: [...HOMES, 'fin', 'oriel'], by: { old: 2 } },
  { what: 'hood', as: 'add', weight: 2.6, on: ['window', 'wide', 'pair', 'bath', 'fin', 'oriel'], reach: 0.62, leaves: { mark: 'rust', width: [0.1, 0.3], length: [0.5, 2.4] } },
  { what: 'shelf', as: 'add', weight: 1.1, on: ['window', 'wide', 'pair'], by: { old: 2.4, gone: 0 }, reach: 0.4 },
  { what: 'poles', as: 'add', weight: 2.2, on: ['window', 'wide', 'pair', 'oriel'], by: { family: 2.4, gone: 0 }, reach: 1.9 },
  { what: 'sheet', as: 'add', weight: 0.6, on: ['window', 'wide'], reach: 0.2 },
  { what: 'washing', as: 'add', weight: 4, on: ['balcony', 'loggia', 'gallery'], by: { family: 1.8, gone: 0 } },
  { what: 'sheeted', as: 'add', weight: 0.8, on: ['gallery', 'loggia'] },
  { what: 'dish', as: 'add', weight: 0.4, on: ['window', 'fin'], reach: 0.6, size: [0.6, 0.62], places: ['side', 'above'] },
  { what: 'unit', as: 'add', weight: 4, on: [...HOMES, 'fin', 'ribbon', 'oriel', 'loggia'], by: { bed: 1.6, gone: 0.3 }, size: [0.72, 0.5], places: ['below', 'side', 'above'], leaves: { mark: 'leak', width: [0.2, 0.5], length: [1, 6] } },
  { what: 'line', as: 'add', weight: 2, on: [...HOMES, 'fin'], by: { family: 2, old: 1.6, gone: 0, trade: 0.3 }, reach: 0.5, size: [1.3, 0.94], places: ['below', 'side'] },
  { what: 'tube', as: 'add', weight: 1.4, on: [...HOMES, 'fin', 'ribbon', 'stair'], by: { family: 1.4, trade: 2, gone: 0 }, reach: 0.2, size: [0.8, 0.2], places: ['above', 'side'] },
  { what: 'plate', as: 'add', weight: 0.5, on: ['window', 'wide', 'ribbon', 'fin', 'pair'], by: { trade: 6, work: 2, family: 0.3, gone: 0.4 }, reach: 0.3, size: [1.5, 0.56], places: ['above', 'below', 'side'] },
  { what: 'cooler', as: 'add', weight: 4, on: [...HOMES, 'fin', 'ribbon'], by: { bed: 1.6, gone: 0.3, bath: 0.4 }, size: [0.92, 0.82], places: ['below', 'side', 'above'], leaves: { mark: 'leak', width: [0.3, 0.75], length: [1, 5] } },
];

/** Where nobody was meant to look: bathrooms, kitchens, whatever wall is left. */
const SIDES: Choices<ZoneRule<Kind>> = [
  [{ bay: [1.35, 2.1], uneven: 0.9, pier: [0.25, 0.8], order: 'columns', odd: 0.2, align: [0, 1], fill: [['bath', 2.4], ['window', 4], [null, 0.35], ['wide', 1.2]] }, 1],
  [{ bay: [1.3, 1.9], uneven: 0.6, pier: [0.25, 0.7], order: 'free', align: [0, 1], fill: [['window', 4], ['bath', 1.6], [null, 0.35], ['pair', 1.2]] }, 1],
  [{ bay: [2.2, 3.2], uneven: 0.7, pier: [0.4, 1.1], order: 'columns', odd: 0.25, align: [0, 1], fill: [['pair', 2], ['wide', 1.8], ['bath', 1.2], [null, 0.4], ['balcony', 1.4]] }, 0.8],
];
const BACKS: Choices<ZoneRule<Kind>> = [
  [{ bay: [1.4, 2.2], uneven: 0.7, pier: [0.3, 0.9], order: 'columns', odd: 0.24, align: [0.1, 0.9], fill: [['bath', 4], ['window', 3.4], [null, 0.6], ['pair', 0.8]] }, 1],
  [{ bay: [1.9, 2.7], uneven: 0.5, pier: [0.3, 0.8], order: 'free', align: [0.2, 0.8], fill: [['window', 3], ['bath', 2], ['balcony', 1.4], [null, 0.4]] }, 1],
  [{ bay: [2.4, 3.4], uneven: 0.6, pier: [0.4, 1.1], order: 'columns', odd: 0.2, align: [0, 1], fill: [['balcony', 2.2], ['wide', 1.2], ['bath', 2], ['window', 2]] }, 0.8],
];
/** Fronts of the last storeys, whatever is below them. */
const TOPS: Choices<ZoneRule<Kind>> = [
  [{ bay: [2.2, 3], uneven: 0.4, pier: [0.2, 0.5], order: 'free', fill: [['wide', 4], ['window', 2], ['balcony', 1.4]] }, 2],
  [{ bay: [1.5, 2.3], uneven: 0.8, pier: [0.3, 0.8], order: 'free', align: [0, 1], fill: [['window', 3], ['bath', 1], [null, 0.5], ['pair', 1]] }, 2],
  [{ bay: [2.3, 3.4], uneven: 0.4, pier: [0.24, 0.5], order: 'rows', odd: 0.2, fill: [['loggia', 5], ['wide', 1]] }, 2],
  [{ bay: [3.5, 7], uneven: 0.6, pier: [0.24, 0.5], order: 'rows', odd: 0.2, fill: [['ribbon', 5], ['gallery', 1.6]] }, 1.4],
];

/** Things of a size of their own on the front of a house. */
const HUNG: readonly FeatureRule<Kind>[] = [
  { what: 'tower', chance: 0.5, on: ['side', 'rear'], width: [1.5, 2.3], storeys: [6, 24], from: 'ground', push: [0.25, 0.7], clears: true, opening: 'stair' },
  { what: 'rack', chance: 0.62, on: ['front', 'rear'], width: [2.2, 5], storeys: [1, 4], share: 0.4, inset: [0.02, 0.5] },
  { what: 'rack', chance: 0.4, on: ['side'], width: [1.8, 3.4], storeys: [1, 3], share: 0.3, inset: [0.02, 0.5] },
  { what: 'shaft', chance: 0.36, on: ['front'], width: [0.75, 1.15], storeys: [4, 12], share: 0.6, clears: true },
  { what: 'shaft', chance: 0.75, on: ['side', 'rear'], width: [0.8, 1.2], storeys: [4, 14], share: 0.7, clears: true },
  { what: 'escape', chance: 0.5, on: ['side', 'rear'], width: [2.5, 3.3], storeys: [4, 14] },
  { what: 'escape', chance: 0.16, on: ['front'], width: [2.5, 3.3], storeys: [3, 8] },
  { what: 'box', chance: 0.42, on: ['front', 'rear'], width: [1.5, 3], storeys: [2, 5], share: 0.35, push: [0.4, 0.95], inset: [0.1, 0.9] },
  { what: 'well', chance: 0.24, width: [1.2, 2.2], storeys: [2, 7], share: 0.4, push: [-1, -0.5], inset: [0.02, 0.25] },
  { what: 'tall', chance: 0.3, bays: [1, 1], storeys: [2, 3], share: 0.3, opening: 'tall' },
  { what: 'riser', chance: 0.85, width: [0.24, 0.3], storeys: [2, 9], share: 0.7, clears: true },
  { what: 'riser', chance: 0.6, width: [0.24, 0.3], storeys: [3, 14], share: 0.8, clears: true },
  { what: 'riser', chance: 0.4, on: ['side', 'rear'], width: [0.24, 0.3], storeys: [3, 14], from: 'roof', clears: true },
  { what: 'mural', chance: 0.4, on: ['side'], width: [2, 3.4], storeys: [2, 4], clears: true },
  { what: 'awning', chance: 0.8, width: [1.8, 5], storeys: [1, 1], share: 0.4 },
  { what: 'render', chance: 0.6, width: [1.6, 6], storeys: [1, 4], share: 0.35, inset: [0.1, 1.6] },
];

type More = Partial<Omit<Rules<Kind>, 'zones'>> & { zones?: Partial<Rules<Kind>['zones']> };
const family = (middle: Choices<ZoneRule<Kind>>, { zones, ...more }: More = {}, own: Partial<Record<Kind, Partial<OpeningRule>>> = {}): Rules<Kind> => ({
  zones: { middle, top: TOPS, side: SIDES, rear: BACKS, ...zones },
  openings: Object.fromEntries(Object.entries(OPENINGS).map(([k, v]) => [k, { ...v, ...own[k as Kind] }])) as unknown as Rules<Kind>['openings'],
  door: 'door',
  events: EVENTS,
  steady: 0.74,
  altered: 0.44,
  added: [0.62, 0.8],
  corner: [0.02, 0.24],
  features: HUNG,
  ...more,
});

const PASSAGES: Choices<ZoneRule<Kind>> = [
  [{ bay: [6, 9], uneven: 0.4, pier: [0.24, 0.5], order: 'rows', odd: 0.08, fill: [['gallery', 1]] }, 4],
  [{ bay: [3.2, 4.4], uneven: 0.7, pier: [0.24, 0.6], order: 'columns', odd: 0.1, fill: [['gallery', 4], ['loggia', 1], ['window', 1.4]] }, 2.6],
];

/** Each kind of house as somebody drew it once. */
export const RULES: Record<Structure, Rules<Kind>> = {
  /** Rooms wherever they were needed, a window for each. */
  scatter: family(
    [
      [{ bay: [1.35, 2.1], uneven: 0.7, pier: [0.2, 0.7], order: 'columns', odd: 0.16, align: [0.1, 0.9], fill: [['window', 6], ['pair', 1.6], ['bath', 1.4], ['wide', 1.2], [null, 0.3]] }, 4],
      [{ bay: [1.9, 2.9], uneven: 0.6, pier: [0.25, 0.7], order: 'columns', odd: 0.14, align: [0.2, 0.8], fill: [['balcony', 3], ['window', 3.6], ['bath', 0.8], ['pair', 1]] }, 2.4],
      [{ bay: [1.35, 1.8], uneven: 0.25, pier: [0.25, 0.55], order: 'free', align: [0.3, 0.7], fill: [['window', 5], ['bath', 2], [null, 0.4], ['pair', 0.6]] }, 2],
      [{ bay: [2.2, 3.2], uneven: 0.4, pier: [0.3, 0.8], order: 'rows', odd: 0.25, align: [0.1, 0.9], fill: [['wide', 3], ['window', 2], ['pair', 2]] }, 1.6],
    ],
    { features: [{ what: 'tower', chance: 0.4, on: ['front', 'side'], width: [1.5, 2.3], storeys: [4, 14], from: 'ground', push: [0.35, 0.8], clears: true, opening: 'stair' }, ...HUNG] },
  ),
  /** Cantilevered balconies, over the whole front or a part of it. */
  balconies: family(
    [
      [{ bay: [2.5, 3.7], uneven: 0.5, pier: [0.15, 0.4], order: 'columns', odd: 0.1, fill: [['balcony', 6], ['window', 1]] }, 3],
      [{ bay: [1.9, 3], uneven: 0.9, pier: [0.2, 0.7], order: 'columns', odd: 0.12, align: [0.2, 0.8], fill: [['balcony', 3.4], ['window', 2], ['bath', 1]] }, 3.4],
      [{ bay: [3.2, 4.6], uneven: 0.3, pier: [0.2, 0.5], order: 'rows', odd: 0.12, fill: [['balcony', 5], ['wide', 1.6]] }, 1.8],
      [{ bay: [1.6, 2.4], uneven: 0.6, pier: [0.3, 0.8], order: 'free', align: [0.1, 0.9], fill: [['window', 4], ['bath', 1], ['wide', 1]] }, 1],
    ],
    { altered: 0.6 },
    { balcony: { width: [1.3, 3] } },
  ),
  /** Flats off an open passage, a stair at one end. */
  gallery: family(
    [
      ...PASSAGES,
      [{ bay: [1.7, 2.6], uneven: 0.5, pier: [0.3, 0.8], order: 'columns', odd: 0.2, align: [0.2, 0.8], fill: [['window', 3], ['bath', 1], ['balcony', 1]] }, 1],
    ],
    { features: [{ what: 'tower', chance: 0.7, on: ['front', 'rear'], width: [1.3, 2.1], storeys: [5, 24], from: 'ground', push: [-0.5, 0.7], clears: true, opening: 'stair' }, ...HUNG.filter((f) => f.what !== 'box')], altered: 0.6, zones: { rear: [...PASSAGES, ...BACKS] } },
  ),
  /** Workshops behind strips of steel windows, a bay for the hoist. */
  ribbon: family(
    [
      [{ bay: [4, 9], uneven: 0.6, pier: [0.14, 0.4], order: 'rows', odd: 0.06, across: true, fill: [['ribbon', 1]] }, 3.4],
      [{ bay: [2.4, 4], uneven: 0.8, pier: [0.2, 0.5], order: 'columns', odd: 0.1, fill: [['ribbon', 4], ['dock', 1.4], ['window', 0.6]] }, 3],
      [{ bay: [1.4, 2.1], uneven: 0.2, pier: [0.2, 0.4], order: 'columns', odd: 0.12, fill: [['window', 5], [null, 0.4]] }, 1.2],
    ],
    { altered: 0.66 },
  ),
  /** Bare columns and beams, every field filled in by somebody else. */
  frame: family(
    [
      [{ bay: [2.3, 3.1], uneven: 0.12, pier: [0.24, 0.34], order: 'free', align: [0, 1], fill: [['window', 4], ['loggia', 2.6], ['pair', 1.6], [null, 0.4], ['bath', 0.8], ['ribbon', 0.9], ['wide', 1.4]] }, 3],
      [{ bay: [2.8, 3.8], uneven: 0.3, pier: [0.26, 0.4], order: 'free', align: [0.1, 0.9], fill: [['wide', 3], ['loggia', 3], ['ribbon', 1.6], ['pair', 1]] }, 2],
      [{ bay: [2.2, 3.4], uneven: 0.3, pier: [0.24, 0.34], order: 'columns', odd: 0.3, align: [0.1, 0.9], fill: [['loggia', 3], ['window', 3], ['balcony', 1.2]] }, 1.4],
    ],
    {
      corner: [0.02, 0.06],
      zones: {
        side: [[{ bay: [1.8, 2.8], uneven: 0.2, pier: [0.24, 0.34], order: 'free', align: [0, 1], fill: [[null, 1], ['bath', 2.4], ['window', 3], ['pair', 1.2], ['ribbon', 0.8]] }, 1]],
        rear: [[{ bay: [2.1, 3], uneven: 0.2, pier: [0.24, 0.34], order: 'free', align: [0, 1], fill: [['bath', 3], ['window', 3], ['loggia', 1.6], [null, 0.5], ['balcony', 0.8]] }, 1]],
      },
    },
  ),
  /** Bay windows one above another. */
  oriels: family(
    [
      [{ bay: [2.2, 3.2], uneven: 0.4, pier: [0.4, 1], order: 'columns', odd: 0.12, fill: [['oriel', 5], ['window', 1.6], ['pair', 0.8]] }, 3.4],
      [{ bay: [1.9, 3.4], uneven: 1, pier: [0.4, 1.2], order: 'columns', odd: 0.12, align: [0.2, 0.8], fill: [['oriel', 3], ['bath', 1.4], ['window', 2]] }, 3],
      [{ bay: [1.8, 2.6], uneven: 0.4, pier: [0.3, 0.8], order: 'free', fill: [['window', 3], ['pair', 2], ['oriel', 1.4], ['bath', 0.8]] }, 1.2],
    ],
    { features: [{ what: 'well', chance: 0.6, on: ['front', 'side'], width: [0.95, 1.4], storeys: [5, 20], from: 'ground', push: [-1, -0.7] }, ...HUNG.filter((f) => f.what !== 'box' && f.what !== 'well')] },
  ),
  /** The wall towards a neighbour that was never built. */
  party: family(
    [
      [{ bay: [1.8, 3], uneven: 0.8, pier: [0.4, 1.1], order: 'columns', odd: 0.25, align: [0, 1], fill: [['bath', 3], ['window', 3], [null, 1.2], ['pair', 1]] }, 3],
      [{ bay: [1.3, 1.8], uneven: 0.6, pier: [0.3, 0.6], order: 'free', align: [0, 1], fill: [['bath', 3], ['window', 2], [null, 1.2]] }, 2],
      [{ bay: [2.4, 3.6], uneven: 0.5, pier: [0.5, 1.3], order: 'columns', odd: 0.15, align: [0, 1], fill: [['balcony', 2], ['wide', 1.4], ['bath', 2], [null, 0.5]] }, 1.6],
    ],
    { features: [{ what: 'mural', chance: 0.55, on: ['front', 'side'], width: [2, 3.6], storeys: [2, 5], clears: true }, ...HUNG], altered: 0.5 },
  ),
  /** Deep upright fins from storey to storey, narrow lights between them. */
  fins: family(
    [
      [{ bay: [1.05, 1.45], uneven: 0.06, pier: [0.24, 0.36], order: 'columns', odd: 0.12, fill: [['fin', 8], [null, 0.5]] }, 4],
      [{ bay: [1.5, 2.1], uneven: 0.5, pier: [0.26, 0.5], order: 'columns', odd: 0.1, fill: [['fin', 5], ['window', 1.6], [null, 0.4]] }, 2.4],
      [{ bay: [1.8, 2.8], uneven: 0.5, pier: [0.3, 0.8], order: 'free', fill: [['window', 3], ['wide', 1.6], ['pair', 1]] }, 0.9],
    ],
    { corner: [0.02, 0.2] },
  ),
};

export function storey(c: WallCtx, f: Block): Slice<Kind> {
  const s = plan(tiered(c, f), RULES[f.kind]);
  oneEscape(c, s);
  // Nothing else hangs where a fire escape or a rack does.
  for (const g of s.features)
    if (g.what === 'escape' || racked(c, g)) {
      clearBehind(s, g);
      for (const o of s.openings) if (o.reach && overlaps(o, g, 0.3)) Object.assign(o, { kind: 'window', reach: 0, y0: Math.max(o.y0, 0.8) });
    }
  // Nobody advertises where nobody looks up.
  if (c.level > 8 || c.opposite < 4) for (const o of s.openings) o.acts = o.acts.filter((a) => a.what !== 'plate');
  return s;
}

/** What a storey is built of. */
export function layout(c: WallCtx): readonly Piece[] {
  const half = filmed(c);
  return half < 0 ? outline(storey(c, blockOf(c))) : [{ what: half ? 'screen above' : 'screen below', x0: 0.4, y0: 0, x1: c.w - 0.4, y1: c.h }];
}
