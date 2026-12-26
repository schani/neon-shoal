import type { EventRule, FeatureRule, Rules, ZoneRule } from '../../plan';
import type { Choices } from '../common/variety';
import type { Flank } from './claddings';
import type { Tower } from './house';
import { EVENTS, family, type Light, OPENINGS } from './rules';

type Zones = Choices<ZoneRule<Light>>;
type Features = readonly FeatureRule<Light>[];

/** Walls towards the neighbours, for flanks that do not take after the front. */
const FLANKS: Record<Exclude<Flank, 'wrap'>, Zones> = {
  /** One column of windows, if any. */
  blind: [
    [{ bay: [1.7, 2.6], uneven: 0.9, pier: [0.3, 0.8], order: 'columns', odd: 0.1, align: [0, 1], fill: [[null, 3], ['small', 1.6], ['slot', 1]] }, 2],
    [{ bay: [2.4, 4], uneven: 0.9, pier: [0.3, 0.8], order: 'columns', odd: 0.06, align: [0, 1], fill: [[null, 2.4], ['wide', 1.4], ['landing', 1]] }, 1],
  ],
  pipes: [
    [{ bay: [1.4, 2.4], uneven: 0.9, pier: [0.3, 1], order: 'columns', odd: 0.24, align: [0, 1], fill: [['small', 3], ['wide', 1.6], ['slot', 0.8], [null, 0.6]] }, 2],
    [{ bay: [2, 3.4], uneven: 0.8, pier: [0.3, 0.9], order: 'free', align: [0, 1], fill: [['landing', 1.6], ['small', 1.6], ['strip', 2], ['wide', 1.6]] }, 1.6],
  ],
  sheet: [
    [{ bay: [2.2, 5], uneven: 1, pier: [0.3, 1.4], order: 'free', align: [0, 1], fill: [['strip', 2], ['louvre', 1.6], ['wide', 1.6], ['small', 1.4], ['landing', 0.8], [null, 1]] }, 2],
    [{ bay: [2.2, 3.6], uneven: 0.9, pier: [0.4, 1.4], order: 'free', align: [0, 1], fill: [['wide', 2], ['tall', 2], [null, 1], ['strip', 1]] }, 1],
  ],
};
const REARS: Zones = [
  [{ bay: [1.5, 2.4], uneven: 0.8, pier: [0.3, 0.9], order: 'columns', odd: 0.2, align: [0, 1], fill: [['small', 2], ['landing', 2.4], ['wide', 1.6], [null, 0.6]] }, 1.4],
  [{ bay: [2.2, 3.4], uneven: 0.7, pier: [0.3, 0.8], order: 'free', align: [0, 1], fill: [['strip', 2.4], ['landing', 1.6], ['wide', 1.4], ['small', 1]] }, 1],
];
/** The bar with the view. */
const CROWNS: Zones = [
  [{ bay: [4, 9], uneven: 0.4, pier: [0.2, 0.4], order: 'rows', across: true, fill: [['glass', 2], ['deck', 1.4], ['louvre', 0.8], ['stage', 1]] }, 2],
  [{ bay: [1.8, 3], uneven: 0.6, pier: [0.3, 0.7], order: 'columns', odd: 0.1, fill: [['strip', 2], ['tall', 2], ['wide', 1]] }, 1.4],
];

const SHY = ['side', 'rear'] as const;
const STAIRWELL: Features = [{ what: 'shaft', chance: 0.55, on: SHY, width: [1, 1.7], storeys: [4, 14], opening: 'shaft', inset: [0.2, 1.8] }];
const PLUMBING: Features = [
  { what: 'duct', chance: 0.4, on: SHY, width: [0.4, 0.6], storeys: [3, 14], clears: true, inset: [0.2, 1.4] },
  { what: 'duct', chance: 0.3, on: SHY, width: [0.3, 0.4], storeys: [2, 8], share: 0.5, clears: true, inset: [0.2, 1.4] },
  { what: 'riser', chance: 0.8, on: SHY, width: [0.24, 0.3], storeys: [3, 24], share: 0.8, clears: true },
];
const BESIDE: Record<Flank, Features> = {
  wrap: [{ what: 'riser', chance: 0.6, on: SHY, width: [0.24, 0.3], storeys: [6, 24], clears: true }],
  blind: [
    { what: 'bill', chance: 0.85, on: ['side'], width: [2.4, 5.4], storeys: [2, 5], share: 0.5, clears: true, inset: [0.1, 0.9] },
    { what: 'battery', chance: 0.5, on: SHY, width: [0.95, 1.05], storeys: [3, 12], share: 0.8, clears: true },
    ...STAIRWELL,
    ...PLUMBING,
  ],
  pipes: [
    ...STAIRWELL,
    { what: 'battery', chance: 0.75, on: SHY, width: [0.95, 1.05], storeys: [3, 14], share: 0.7, clears: true },
    { what: 'mural', chance: 0.3, on: ['side'], width: [2, 3.6], storeys: [2, 5], clears: true },
    ...PLUMBING,
    { what: 'box', chance: 0.5, on: SHY, width: [1.4, 2.8], storeys: [1, 4], share: 0.36, push: [0.3, 0.8], inset: [0.1, 0.8] },
    { what: 'sheet', chance: 0.6, on: SHY, width: [0.8, 3.4], storeys: [1, 3], share: 0.4, inset: [0.3, 1.5] },
  ],
  sheet: [
    ...PLUMBING,
    { what: 'box', chance: 0.5, on: SHY, width: [1.6, 3], storeys: [1, 3], share: 0.4, push: [0.3, 0.9], inset: [0.1, 0.8] },
    { what: 'mantle', chance: 0.7, on: SHY, width: [3, 9], storeys: [2, 6], share: 0.6, inset: [0.2, 1.2] },
    { what: 'sheet', chance: 0.9, on: SHY, width: [1, 4], storeys: [1, 4], share: 0.7, inset: [0.3, 1.5] },
  ],
};
const EVERYWHERE: Features = [
  { what: 'riser', chance: 0.4, on: ['front'], width: [0.24, 0.3], storeys: [3, 24], share: 0.8, clears: true },
  { what: 'lanterns', chance: 0.4, on: ['front'], width: [1.6, 4.5], storeys: [1, 1], share: 0.24 },
];
const HOMELY = ['futon', 'tin', 'pots', 'blind', 'rail', 'painted', 'meters'];
const FRONTS = ['strip', 'glass', 'stage', 'curtain', 'arch', 'shaft'] as const;
/** Nobody airs a bed above a bar. Behind the big windows every floor is another tenant's. */
const TENANTS: readonly EventRule<Light>[] = [
  ...EVENTS.filter((e) => !HOMELY.includes(e.what)).map((e): EventRule<Light> => (e.what === 'lamp' ? { ...e, weight: 0.7 } : e.what === 'posters' || e.what === 'film' || e.what === 'split' || e.what === 'fan' ? { ...e, on: [...(e.on ?? []), 'stage', 'curtain', 'arch'] } : e)),
  { what: 'dyed', as: 'alter', weight: 5, on: FRONTS, by: { gone: 0.2 } },
  { what: 'dyed', as: 'alter', weight: 1.4, on: ['wide', 'small', 'tall', 'slot'], by: { gone: 0 } },
  { what: 'sealed', as: 'alter', blind: true, weight: 1.4, on: ['slot'], by: { gone: 4 } },
  { what: 'recut', as: 'alter', weight: 4.5, on: ['strip', 'glass', 'arch', 'slot'], grow: { sides: [-0.7, 0], sill: [-0.6, 0.35], head: [-0.3, 0.4] } },
  { what: 'tolet', as: 'alter', blind: true, weight: 1.2, on: FRONTS, by: { gone: 8, trade: 0.2 } },
  { what: 'gutted', as: 'alter', blind: true, weight: 0.6, on: ['strip', 'glass', 'stage', 'curtain'], by: { gone: 8, trade: 0 } },
  { what: 'named', as: 'alter', weight: 3, on: ['strip', 'glass', 'stage', 'curtain'], by: { gone: 0, trade: 2 } },
  { what: 'refaced', as: 'alter', weight: 11, on: ['curtain'], grow: { sides: [0, 0], sill: [0, 1], head: [-0.36, 0] } },
  { what: 'screened', as: 'alter', weight: 3, on: ['curtain'] },
  { what: 'boarded', as: 'alter', blind: true, weight: 2.4, on: ['cage'], by: { gone: 3 } },
  { what: 'paned', as: 'alter', weight: 2.4, on: ['cage'] },
  { what: 'grown', as: 'alter', weight: 1.6, on: ['cage'], by: { old: 3 } },
  { what: 'hung', as: 'alter', weight: 2.4, on: ['cage'], by: { family: 2, gone: 0 } },
  { what: 'bare', as: 'alter', weight: 1.6, on: ['cage'] },
];

const SASHES: Rules<Light>['openings'] = {
  ...OPENINGS,
  small: { ...OPENINGS.small, width: [0.4, 1.35], sill: [0.5, 1.6], head: [1.8, 2.8] },
  wide: { ...OPENINGS.wide, width: [1.1, 2.6], sill: [0.35, 1.1], head: [1.85, 2.75] },
};

interface More {
  /** Flat to the front only. */
  features?: Features;
  rules?: Partial<Rules<Light>>;
}
const tower = (middle: Zones, { features = [], rules = {} }: More = {}): Record<Flank, Rules<Light>> => {
  const of = (flank: Flank) => {
    const side = flank === 'wrap' ? middle : FLANKS[flank];
    return family(middle, [...features, ...BESIDE[flank], ...EVERYWHERE], { zones: { middle, top: CROWNS, side, rear: REARS }, openings: SASHES, events: TENANTS, steady: 0.36, altered: 0.86, added: [0.36, 0.44], drawn: (_, level) => level > 1, ...rules });
  };
  return { wrap: of('wrap'), blind: of('blind'), pipes: of('pipes'), sheet: of('sheet') };
};
const bands = (fill: ZoneRule<Light>['fill'], bay: ZoneRule<Light>['bay'] = [5, 9], pier: ZoneRule<Light>['pier'] = [0.16, 0.36]): ZoneRule<Light> => ({ bay, uneven: 0.6, pier, order: 'rows', across: true, fill });

const SPIRALS: Zones = [[bands([['glass', 2], ['strip', 2], ['tall', 1], ['louvre', 0.8]], [2.6, 5]), 2], [{ bay: [1.4, 2.4], uneven: 0.7, pier: [0.3, 0.7], order: 'columns', odd: 0.3, align: [0, 1], fill: [['tall', 2], ['wide', 1.6], ['strip', 1], ['slot', 0.6]] }, 1.4]];
export const SPIRAL_ON = ['front', 'side'] as const;
/** The walls of a house with spiral stairs that the stairs do not climb. */
export const NO_STAIRS = tower(SPIRALS);

export const TOWER_RULES: Record<Tower, Record<Flank, Rules<Light>>> = {
  /** Glass and tiles in turn, from wall to wall. */
  ribbons: tower([[bands([['strip', 1]]), 3], [bands([['strip', 3], ['glass', 1]], [2.6, 4.6]), 1.4]], { features: [{ what: 'board', chance: 0.5, on: ['front'], width: [3, 9], storeys: [1, 1], share: 0.5 }] }),
  /** One window as wide as the house, each in its own frame. */
  stages: tower([[bands([['stage', 1]], [6, 12]), 3], [bands([['stage', 1]], [3, 5]), 1]]),
  /** Flats, whatever may go on behind them. */
  cages: tower(
    [
      [{ bay: [2, 3.6], uneven: 0.9, pier: [0.24, 0.6], order: 'columns', odd: 0.3, align: [0.1, 0.9], fill: [['cage', 4], ['small', 1], ['tall', 1]] }, 3],
      [{ bay: [1.5, 2.8], uneven: 0.9, pier: [0.3, 0.7], order: 'columns', odd: 0.26, align: [0, 1], fill: [['cage', 3], ['wide', 1.4], ['small', 1]] }, 2],
    ],
    { rules: { events: [...TENANTS, ...EVENTS.filter((e) => e.what === 'blind' || e.what === 'pots')] } },
  ),
  mirrors: tower([[bands([['curtain', 1]], [6, 12], [0.06, 0.12]), 1]], { rules: { corner: [0, 0.1], zones: { middle: [[bands([['curtain', 1]], [6, 12], [0.06, 0.12]), 1]] } } }),
  arches: tower([
    [{ bay: [1.7, 2.6], uneven: 0.2, pier: [0.4, 0.8], order: 'columns', odd: 0.04, fill: [['arch', 1]] }, 3],
    [{ bay: [2.4, 3.8], uneven: 0.6, pier: [0.5, 1], order: 'columns', odd: 0.06, fill: [['arch', 3], ['slot', 1]] }, 2],
  ]),
  /** Each corner towards the street is a round bay; between them there is not much. */
  drums: tower([[bands([['strip', 2], ['tall', 1]], [2.2, 4]), 2], [{ bay: [1.5, 2.4], uneven: 0.5, pier: [0.3, 0.6], order: 'columns', odd: 0.08, fill: [['tall', 3], ['slot', 1]] }, 2]]),
  /** Rooms that want no daylight. */
  louvres: tower([[bands([['louvre', 4], ['glass', 1]]), 3], [bands([['louvre', 1]], [2.4, 4]), 1]]),
  /** Stairs behind lit glass, all the way up. */
  shafts: tower([[bands([['strip', 3], ['glass', 1]], [3, 6]), 2], [{ bay: [1.4, 2.2], uneven: 0.6, pier: [0.3, 0.7], order: 'columns', odd: 0.1, fill: [['tall', 3], ['small', 1]] }, 1]], {
    features: [{ what: 'shaft', chance: 1, on: ['front'], width: [1.5, 2.5], storeys: [26, 26], from: 'ground', push: [0.24, 0.9], opening: 'shaft' }],
  }),
  /** The only stairs climb the front. */
  flights: tower([[{ bay: [1.8, 2.8], uneven: 0.5, pier: [0.3, 0.7], order: 'columns', odd: 0.14, align: [0.2, 0.8], fill: [['wide', 3], ['strip', 2], ['landing', 1]] }, 3]], { features: [{ what: 'escape', chance: 1, on: ['front'], width: [2.6, 3.3], storeys: [4, 14] }] }),
  spirals: tower(SPIRALS, {
    features: [{ what: 'spiral', chance: 1, on: SPIRAL_ON, width: [2, 2.4], storeys: [26, 26], from: 'ground', clears: true }],
  }),
  /** Every floor open to the air behind a parapet. */
  decks: tower([[bands([['deck', 1]], [4, 9]), 3], [bands([['deck', 4], ['strip', 1]], [2.4, 4.4]), 2]]),
  /** A frame, and metal rooms hung on it by whoever rented the floor. */
  pods: tower([[{ bay: [1.9, 2.8], uneven: 0.5, pier: [0.2, 0.4], order: 'free', align: [0, 1], fill: [['wide', 3], ['small', 1], ['strip', 2.4], ['glass', 1.4]] }, 3]], {
    features: [
      { what: 'box', chance: 1, on: ['front', 'side'], width: [2.2, 4.4], storeys: [1, 1], share: 0.9, push: [0.35, 1.1], inset: [0.12, 0.3] },
      { what: 'box', chance: 0.8, on: ['front', 'side', 'rear'], width: [1.6, 2.6], storeys: [1, 2], share: 0.6, push: [0.3, 0.8], inset: [0.12, 0.3] },
    ],
  }),
};
