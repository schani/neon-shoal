import { FLOOR_H, type Town } from '../../../../model';
import { type EventRule, type FeatureRule, massOf, type MassingRule, type OpeningRule, type Rules, type ZoneRule } from '../../plan';
import { type Building, MURAL } from '../common';
import { type Kind, KINDS, roundOf } from './look';

/** What the architect drew. `high` sits under the ceiling, `tall` goes from the floor to it. `pane` and `glass` fill their bays, `entry` leads onto a deck, `slot`, `slit` and `shaft` run through storeys. */
export type Built = 'sash' | 'twin' | 'wide' | 'slim' | 'high' | 'tall' | 'pane' | 'glass' | 'bath' | 'round' | 'french' | 'cabin' | 'entry' | 'loggia' | 'screen' | 'slot' | 'slit' | 'shaft' | 'door';

type R = Rules<Built>;
type Z = readonly [ZoneRule<Built>, number];

const OPENINGS: Readonly<Record<Built, OpeningRule>> = {
  sash: { width: [0.8, 2], sill: [0.2, 1.35], head: [1.9, 2.95], reveal: [0.2, 0.2] },
  twin: { width: [1.6, 2.7], sill: [0.3, 1.35], head: [1.9, 2.9], reveal: [0.2, 0.2], least: 1.2, instead: 'sash' },
  wide: { width: [2, 3.3], sill: [0.3, 1.4], head: [1.95, 2.9], reveal: [0.2, 0.2], least: 1.3, instead: 'sash' },
  slim: { width: [0.45, 0.8], sill: [0.2, 1], head: [2.1, 2.9], reveal: [0.2, 0.2], least: 0.4 },
  high: { width: [1, 2.6], sill: [1.65, 2.05], head: [2.5, 2.95], reveal: [0.2, 0.2], least: 0.8 },
  tall: { width: [0.8, 1.5], sill: [0.12, 0.3], head: [2.6, 2.95], reveal: [0.2, 0.2], least: 0.7 },
  pane: { width: 'bay', sill: [0.65, 1.15], head: [1.85, 2.65], reveal: [0.2, 0.2] },
  glass: { width: 'bay', sill: [0.35, 0.5], head: [2.45, 2.6], reveal: [0.2, 0.2] },
  bath: { width: [0.42, 0.8], sill: [0.9, 1.9], head: [1.9, 2.8], reveal: [0.2, 0.2], least: 0.36, use: 'bath' },
  round: { width: [0.52, 0.84], sill: [0.9, 1.7], head: [2.4, 2.4], reveal: [0.2, 0.2], least: 0.45 },
  french: { width: [0.9, 1.5], sill: [0.04, 0.04], head: [2.1, 2.45], reveal: [0.2, 0.2], reach: [0.4, 0.8], instead: 'sash' },
  cabin: { width: [1.7, 2.5], sill: [0.04, 0.04], head: [2.1, 2.35], reveal: [0.2, 0.2], reach: [0.85, 1.25], instead: 'wide', least: 1.3 },
  entry: { width: [0.95, 1.8], sill: [0.04, 0.04], head: [2.1, 2.4], reveal: [0.2, 0.2] },
  loggia: { width: [1.7, 3.2], sill: [0.03, 0.03], head: [2.5, 2.9], reveal: [0.2, 0.2], least: 1.2, instead: 'sash' },
  screen: { width: [1.3, 2.4], sill: [0.2, 0.75], head: [2.4, 2.9], reveal: [0.26, 0.26], least: 0.8 },
  slot: { width: [0.6, 1], sill: [0, 0], head: [3, 3], reveal: [0.24, 0.24], use: 'living' },
  slit: { width: [0.5, 0.9], sill: [0, 0], head: [3, 3], reveal: [0.12, 0.12], use: 'common' },
  shaft: { width: [0.9, 1.7], sill: [0, 0], head: [3, 3], reveal: [0.12, 0.26], use: 'common' },
  door: { width: [0.94, 1], sill: [0, 0], head: [2.1, 2.14], reveal: [0.2, 0.2] },
};

const PANES = ['sash', 'twin', 'wide', 'high', 'tall', 'slim', 'pane', 'glass', 'bath', 'screen'] as const;
const FLAT = ['sash', 'wide', 'high', 'tall', 'pane', 'slim'] as const;

const EVENTS: readonly EventRule<Built>[] = [
  { what: 'bricked', as: 'alter', blind: true, weight: 1.7, on: PANES, by: { gone: 3, living: 0.5 } },
  { what: 'boarded', as: 'alter', blind: true, weight: 1.1, on: PANES, by: { gone: 5, family: 0.4 } },
  { what: 'louvred', as: 'alter', blind: true, weight: 1.3, on: PANES, by: { kitchen: 3, trade: 2 } },
  { what: 'blocked', as: 'alter', weight: 1.4, on: PANES, by: { bath: 3 } },
  { what: 'frosted', as: 'alter', weight: 1.1, on: FLAT, by: { bath: 4 } },
  { what: 'sheeted', as: 'alter', blind: true, weight: 0.6, on: FLAT, by: { gone: 3 } },
  { what: 'enlarged', as: 'alter', weight: 1.3, on: ['sash', 'bath', 'slim'], grow: { sides: [0.05, 0.45], sill: [-0.4, 0.05], head: [0, 0.2] } },
  { what: 'reduced', as: 'alter', weight: 1.5, on: ['sash', 'wide', 'pane', 'glass'], grow: { sides: [-0.3, 0.02], sill: [0, 0.5] } },
  { what: 'moved', as: 'alter', weight: 1.2, on: ['sash', 'bath', 'round'], grow: { sides: [-0.25, 0.3], sill: [-0.15, 0.25] } },
  { what: 'halved', as: 'alter', weight: 2, on: ['twin', 'loggia'] },
  { what: 'planted', as: 'alter', weight: 2, on: ['french', 'cabin'], by: { gone: 0.4 } },
  { what: 'glazed', as: 'alter', weight: 1.8, on: ['cabin'], by: { trade: 2, gone: 0.3 } },
  { what: 'washing', as: 'alter', weight: 1.8, on: ['french', 'cabin', 'loggia'], by: { family: 2, gone: 0 } },
  { what: 'boxed', as: 'alter', blind: true, weight: 1.1, on: ['cabin'], by: { gone: 2 } },
  { what: 'narrowed', as: 'alter', weight: 1.4, on: ['entry'], grow: { sides: [-0.35, 0.1] } },
  { what: 'cooler', as: 'add', weight: 2.4, on: [...FLAT, 'bath', 'twin', 'glass'], by: { bed: 1.6, gone: 0 }, size: [0.92, 0.82], leaves: { mark: 'leak', width: [0.3, 0.7], length: [1, 5] } },
  { what: 'awning', as: 'add', weight: 2, on: ['sash', 'twin', 'wide'], by: { trade: 2, gone: 0.3 }, reach: 1.1 },
  { what: 'blind', as: 'add', weight: 1.6, on: ['sash', 'wide', 'pane', 'slim'], by: { gone: 0 } },
  { what: 'cage', as: 'add', weight: 1.4, on: ['sash', 'wide'], by: { gone: 0.2 }, reach: 0.6, leaves: { mark: 'rust', width: [0.2, 0.4], length: [0.6, 1.8] } },
  { what: 'hood', as: 'add', weight: 1.2, on: ['sash', 'wide', 'bath', 'slim'], reach: 0.62 },
  { what: 'grille', as: 'add', weight: 1.3, on: ['sash', 'bath', 'wide', 'pane'], by: { old: 2 } },
  { what: 'laundry', as: 'add', weight: 1.4, on: ['sash', 'wide', 'twin'], by: { family: 2, gone: 0 }, reach: 0.7 },
  { what: 'box', as: 'add', weight: 1.5, on: ['sash', 'wide', 'twin'], by: { gone: 0, old: 1.6 }, reach: 0.4, leaves: { mark: 'leak', width: [0.3, 0.7], length: [0.5, 2] } },
  { what: 'paint', as: 'add', weight: 1.4, on: ['sash', 'bath', 'slim', 'twin'], by: { gone: 0.2, trade: 2 } },
];

const F = {
  shaft: { what: 'shaft', chance: 0.5, width: [0.9, 2.5], storeys: [4, 16], from: 'ground', opening: 'shaft', clears: true, inset: [0.4, 0.7] },
  slot: { what: 'slot', chance: 0.9, on: ['front'], width: [0.6, 1.3], storeys: [2, 6], share: 0.85, opening: 'slot', clears: true, inset: [0.45, 0.8] },
  slit: { what: 'slit', chance: 0.85, on: ['front'], width: [0.5, 1.5], storeys: [3, 8], share: 0.8, opening: 'slit', clears: true, inset: [0.5, 0.9] },
  deck: { what: 'deck', chance: 1, on: ['front'], bays: [3, 9], storeys: [1, 4], share: 0.84 },
  bow: { what: 'bow', chance: 1, on: ['front'], width: [1.9, 3.1], storeys: [2, 6], share: 0.82, clears: true },
  brow: { what: 'brow', chance: 0.8, on: ['front', 'side'], bays: [2, 9], storeys: [1, 1], share: 0.55 },
  ribs: { what: 'ribs', chance: 0.8, on: ['front'], bays: [3, 9], storeys: [3, 12], share: 0.9 },
  field: { what: 'field', chance: 0.8, on: ['front'], width: [1.4, 4.4], storeys: [2, 7], share: 0.7, clears: true, inset: [0.2, 0.7] },
  /** Windows of a row, or one above the other, drawn together by a field of the second colour. */
  stripe: { what: 'stripe', chance: 0.75, on: ['front', 'side'], bays: [2, 6], storeys: [1, 3], share: 0.6 },
  strip: { what: 'strip', chance: 0.6, on: ['front', 'side'], width: [1.7, 2.7], storeys: [3, 9], share: 0.75 },
  riser: { what: 'riser', chance: 0.5, on: ['side', 'rear'], width: [0.6, 0.75], storeys: [3, 14], share: 0.8, clears: true },
  escape: { what: 'escape', chance: 0.36, on: ['side', 'rear'], width: [4.1, 4.1], storeys: [3, 9], share: 0.7 },
  scaffold: { what: 'scaffold', chance: 0.16, width: [3.2, 6], storeys: [2, 4], share: 0.3 },
  mural: { what: 'mural', chance: 0.16, on: ['side'], width: [3 * FLOOR_H * MURAL, 4 * FLOOR_H * MURAL], storeys: [3, 4], clears: true },
} as const satisfies Record<string, FeatureRule<Built>>;

const SIDE: R['zones']['side'] = [
  [{ bay: [2, 3.2], uneven: 0.9, pier: [0.5, 1.3], order: 'columns', odd: 0.24, align: [0, 1], fill: [['sash', 3], ['twin', 1.4], ['bath', 1.6], [null, 0.5], ['high', 1.4], ['tall', 1], ['round', 0.6], ['slim', 0.8]] }, 2],
  [{ bay: [2, 3.1], uneven: 0.7, pier: [0.5, 1.2], order: 'free', align: [0, 1], fill: [['sash', 2], ['high', 1.6], ['bath', 1.4], [null, 0.5], ['wide', 1.6]] }, 1],
];
const REAR: R['zones']['rear'] = [
  [{ bay: [1.5, 2.4], uneven: 0.7, pier: [0.3, 0.9], order: 'columns', odd: 0.24, align: [0.1, 0.9], fill: [['bath', 3], ['sash', 3], ['high', 2], [null, 0.6], ['screen', 0.6]] }, 1],
  [{ bay: [2, 3], uneven: 0.5, pier: [0.4, 1], order: 'free', align: [0.2, 0.8], fill: [['sash', 3], ['twin', 1.4], ['bath', 1.6], [null, 0.5]] }, 1],
];
/** Set on top later: a room of glass. */
const TOP: Z[] = [
  [{ bay: [1.3, 2.4], uneven: 0.5, pier: [0.07, 0.2], order: 'free', across: true, fill: [['glass', 6], [null, 0.6]] }, 2],
  [{ bay: [1.7, 2.8], uneven: 0.6, pier: [0.3, 0.9], order: 'free', align: [0.1, 0.9], fill: [['sash', 3], ['round', 1.4], ['twin', 1.4], [null, 1.2]] }, 1.4],
];

/** Rooms along a wall, each with the window it asked for. */
const ROOMS: ZoneRule<Built> = { bay: [1.7, 2.8], uneven: 0.6, pier: [0.3, 0.8], order: 'columns', odd: 0.24, align: [0.1, 0.9], fill: [['sash', 3], ['twin', 2.4], ['french', 2.4], ['wide', 1.6], ['tall', 1.6], ['high', 1.4], ['round', 0.5], [null, 0.6]] };

/** What the front has, a side that faces a street now and then has too. */
const family = (middle: readonly Z[], features: readonly FeatureRule<Built>[], altered = 0.62): R => ({
  openings: OPENINGS,
  door: 'door',
  zones: { middle, top: TOP, side: [...SIDE!, [middle[0]![0], 2.4]], rear: REAR },
  events: EVENTS,
  features: [...features.flatMap((f) => (f.on?.length === 1 ? [f, { ...f, on: ['side' as const], chance: f.chance * 0.55 }] : [f])), F.riser, F.mural, F.escape, F.scaffold],
  altered,
  corner: [0.1, 0.5],
});

const RULES: Readonly<Record<Kind, R>> = {
  ribbon: family(
    [
      [{ bay: [1.1, 2.3], uneven: 0.6, pier: [0.06, 0.24], order: 'columns', across: true, fill: [['pane', 12], [null, 0.8]] }, 7],
      [ROOMS, 1.2],
    ],
    [F.stripe, F.brow, { ...F.shaft, on: ['front', 'side'] }, { ...F.bow, chance: 0.3 }, { ...F.field, chance: 0.4 }],
    0.5,
  ),
  slots: family(
    [
      [{ bay: [1.2, 1.9], uneven: 0.45, pier: [0.4, 0.8], order: 'columns', odd: 0.2, align: [0.3, 0.7], fill: [['slim', 5], ['round', 1.6], ['bath', 1.4], [null, 0.4]] }, 4],
      [{ bay: [1.5, 2.5], uneven: 0.6, pier: [0.4, 0.9], order: 'free', align: [0.2, 0.8], fill: [['slim', 3], ['sash', 2], ['tall', 2], ['high', 1], ['round', 1], [null, 0.4]] }, 2],
    ],
    [F.slot, { ...F.slot, share: 0.7 }, { ...F.slot, chance: 0.8, storeys: [3, 8] }, F.ribs, { ...F.strip, chance: 0.5 }],
  ),
  pairs: family([[ROOMS, 4], [{ ...ROOMS, bay: [1.6, 2.4], order: 'free', fill: [['sash', 3], ['slim', 2], ['french', 2], ['high', 1.4], ['tall', 1.4], ['round', 1], [null, 1]] }, 2]], [{ ...F.field, chance: 0.6, storeys: [4, 12], width: [1, 2.4] }, { ...F.shaft, on: ['front', 'side'] }, F.strip, F.stripe, { ...F.brow, chance: 0.5 }]),
  decks: family(
    [
      [{ bay: [2.1, 3.3], uneven: 0.6, pier: [0.4, 1.1], order: 'columns', odd: 0.24, align: [0.1, 0.9], fill: [['entry', 5], ['sash', 2.4], ['wide', 1.6], ['high', 1.2], ['bath', 0.8]] }, 4],
      [{ bay: [1.7, 2.6], uneven: 0.6, pier: [0.4, 0.9], order: 'free', align: [0.1, 0.9], fill: [['entry', 3], ['sash', 3], ['slim', 1], [null, 0.6]] }, 2],
    ],
    [F.deck, { ...F.deck, bays: [1, 4], share: 0.6 }, { ...F.deck, chance: 0.8, bays: [2, 5], storeys: [1, 2], share: 0.5 }, F.strip, { ...F.shaft, on: ['front', 'side'] }, { ...F.field, chance: 0.4 }],
  ),
  bows: family([[{ bay: [1.6, 2.8], uneven: 0.8, pier: [0.5, 1.2], order: 'columns', odd: 0.2, align: [0, 1], fill: [['bath', 2.4], ['round', 1.6], ['sash', 2], ['high', 1.6], ['tall', 1], [null, 0.6]] }, 1]], [F.bow, { ...F.bow, chance: 0.75, storeys: [2, 4], share: 0.7 }, F.stripe, { ...F.shaft, chance: 0.4 }, { ...F.field, chance: 0.5 }]),
  blind: family([[{ bay: [1.4, 2.6], uneven: 0.8, pier: [0.5, 1.4], order: 'free', align: [0, 1], fill: [['round', 2], ['bath', 1.4], [null, 1], ['high', 2.2], ['sash', 2], ['wide', 1.6]] }, 1]], [F.slit, F.field, { ...F.field, chance: 0.7, storeys: [1, 3] }, { ...F.brow, chance: 0.4 }], 0.5),
  screens: family(
    [
      [{ bay: [1.9, 3], uneven: 0.6, pier: [0.25, 0.7], order: 'free', align: [0.1, 0.9], fill: [['screen', 3], ['loggia', 3], ['sash', 1.8], ['tall', 1.2], ['high', 1], ['wide', 1], ['bath', 0.7]] }, 4],
      [{ bay: [2.4, 3.6], uneven: 0.5, pier: [0.3, 0.6], order: 'columns', odd: 0.3, align: [0.2, 0.8], fill: [['loggia', 4], ['screen', 2], ['wide', 2]] }, 2],
    ],
    [{ ...F.shaft, chance: 0.9, on: ['front', 'side'], width: [1.6, 3.2] }, { ...F.field, chance: 0.4 }, { ...F.strip, chance: 0.5 }],
  ),
  cabins: family(
    [
      [{ bay: [2.6, 3.6], uneven: 0.4, pier: [0.5, 1], order: 'columns', odd: 0.25, align: [0.1, 0.9], fill: [['cabin', 5], ['wide', 1.4], ['high', 1.2], ['sash', 1]] }, 3],
      [{ bay: [2.3, 3.2], uneven: 0.5, pier: [0.4, 0.8], order: 'free', align: [0, 1], fill: [['cabin', 4], ['twin', 1.6], ['french', 1.6], [null, 0.5]] }, 3],
    ],
    [F.stripe, { ...F.brow, chance: 0.5 }, { ...F.shaft, on: ['front', 'side'] }, F.strip, { ...F.field, chance: 0.4 }],
    0.62,
  ),
};

const MASS: readonly MassingRule[] = [
  { what: 'setback', chance: 0.45, by: [-1.2, -0.5] },
  { what: 'jetty', chance: 0.35, on: ['front'], by: [0.3, 0.7] },
  { what: 'steps', chance: 0.25, on: ['front'], by: [0.2, 0.4] },
];
/** Only sharp corners can step back: a round one is swept from the ground up. */
export const massing = (town: Town, b: Building, cell: number, edge: number, level: number): number => (roundOf(b) ? 0 : massOf(MASS, town.grid, b, cell, edge, level));

export const siteRules = (b: Building): R => RULES[KINDS[b.family(KINDS.length)]!];
