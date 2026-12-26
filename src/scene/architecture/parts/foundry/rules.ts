import type { EventRule, FeatureRule, Opening, OpeningRule, Range, Rules, ZoneRule } from '../../plan';
import type { Choices } from '../common/variety';
import type { Works } from './works';

/**
 * What a works is built with. sash: steel window in a sheeted wall. tall, twin: windows in brick. ribbon: band under the eaves,
 * on past the columns. field: all there is between two posts. strip: glass over several storeys. scuttle: round light in plates.
 */
export type Kind = 'sash' | 'tall' | 'twin' | 'ribbon' | 'field' | 'vent' | 'hatch' | 'strip' | 'scuttle' | 'door';

/**
 * What became of an opening. sash: glazed bars, dirt. night: the shift behind it is on. louvre, fan: air. sheet: closed with
 * what was lying about. blocked: bricked up. hatch: steel leaves, goods go in and out. lid: a scuttle's deadlight. slats, tarp,
 * mesh: makeshift.
 */
type Fill = 'sash' | 'night' | 'louvre' | 'fan' | 'sheet' | 'blocked' | 'hatch' | 'scuttle' | 'lid' | 'door' | (typeof LATER)[number] | (typeof DRESSED)[number];
/** What the plan knows nothing of, in the order it turns up from floor to floor. */
export const LATER = ['slats', 'tarp', 'mesh'] as const;
/** What people do to the windows of a house instead. awning: a sheet over it. leaves: shutters folded back. trough: something green below. */
export const DRESSED = ['awning', 'leaves', 'trough'] as const;
/** Ways to look out, or to leave. */
export const OUTLETS: ReadonlySet<string> = new Set(['sash', 'night', 'mesh', ...DRESSED, 'light', 'cabin', 'entry', 'dock', 'sliding', 'furnace', 'door']);

const GLAZED: readonly Kind[] = ['sash', 'tall', 'twin', 'ribbon', 'field'];
const EVENTS: readonly EventRule<Kind>[] = [
  { what: 'night', as: 'alter', weight: 2, on: [...GLAZED, 'scuttle', 'vent'], by: { gone: 0, work: 2 } },
  { what: 'louvre', as: 'alter', weight: 1.2, on: GLAZED, by: { trade: 2 }, leaves: { mark: 'grime', width: [0.6, 1.4], length: [0.8, 2.5] } },
  { what: 'fan', as: 'alter', weight: 0.8, on: [...GLAZED, 'vent'], by: { gone: 0.3 }, leaves: { mark: 'grime', width: [0.5, 1.1], length: [1, 4] } },
  { what: 'sheet', as: 'alter', weight: 2, on: [...GLAZED, 'vent', 'hatch'], by: { gone: 2.5 }, leaves: { mark: 'rust', width: [0.4, 1], length: [0.8, 2.6] } },
  { what: 'blocked', as: 'alter', weight: 1.1, on: [...GLAZED, 'vent', 'hatch'], by: { gone: 2 } },
  { what: 'hatch', as: 'alter', weight: 0.9, on: ['sash', 'tall', 'field'], by: { trade: 2 } },
  { what: 'lid', as: 'alter', weight: 2.4, on: ['scuttle'], leaves: { mark: 'rust', width: [0.15, 0.4], length: [0.5, 3] } },
  { what: 'cut', as: 'alter', weight: 1.2, on: ['sash', 'tall'], grow: { sides: [-0.3, 0.4], sill: [-0.3, 0.5], head: [-0.4, 0.1] } },
  { what: 'lamp', as: 'add', weight: 1, on: [...GLAZED, 'vent', 'hatch'], by: { gone: 0 }, size: [0.2, 0.3], places: ['above', 'side'] },
  { what: 'vent', as: 'add', weight: 1.4, on: [...GLAZED, 'scuttle'], size: [0.6, 0.5], places: ['side', 'below'], leaves: { mark: 'grime', width: [0.3, 0.7], length: [0.8, 3] } },
  { what: 'patch', as: 'add', weight: 1.4, on: [...GLAZED, 'scuttle', 'vent'], size: [1, 0.8], places: ['below', 'side'], leaves: { mark: 'rust', width: [0.3, 0.8], length: [0.8, 3] } },
  { what: 'stage', as: 'add', weight: 5, on: ['hatch'], reach: 0.8, size: [1, 1], places: ['front'] },
];
const FILLS = new Set(['night', 'louvre', 'fan', 'sheet', 'blocked', 'hatch', 'lid']);

export function fillOf(o: Opening<Kind>): Fill {
  if (o.kind === 'door') return 'door';
  if (o.kind === 'strip') return o.r(101) < 0.35 ? 'night' : 'sash';
  const now = o.acts.find((a) => FILLS.has(a.what))?.what as Fill | undefined;
  return now ?? (o.kind === 'vent' ? 'louvre' : o.kind === 'hatch' || o.kind === 'scuttle' ? o.kind : 'sash');
}

/** The same for a house, where somebody wants to look out. */
export function homeFill(o: Opening<Kind>): Fill {
  const now = fillOf(o);
  if (now === 'door' || (now === 'hatch' && o.r(102) < 0.3)) return now;
  const t = o.r(103);
  if (o.kind === 'strip' || o.on.l || o.on.r || o.on.u || o.on.d) return t < 0.5 ? 'night' : 'sash';
  return t < 0.6 ? DRESSED[Math.floor(t * 5)]! : t < 0.8 ? 'night' : 'sash';
}

const OPENINGS: Record<Kind, OpeningRule> = {
  sash: { width: [1, 1.9], sill: [0.8, 1.25], head: [2.2, 2.8], reveal: [0.12, 0.12] },
  tall: { width: [1, 1.6], sill: [0.55, 0.9], head: [2.45, 2.7], reveal: [0.24, 0.24] },
  twin: { width: [0.6, 0.85], count: [2, 2], gap: [0.22, 0.4], sill: [0.8, 1.1], head: [2.3, 2.65], reveal: [0.24, 0.24] },
  ribbon: { width: 'bay', sill: [1.5, 2], head: [2.5, 2.8], reveal: [0.12, 0.12] },
  field: { width: 'bay', sill: [0.55, 1.1], head: [2.85, 2.98], reveal: [0.16, 0.16] },
  vent: { width: [0.7, 1.3], sill: [1.2, 1.7], head: [2.1, 2.6], reveal: [0.12, 0.12] },
  hatch: { width: [1.1, 1.7], sill: [0.35, 0.9], head: [2.2, 2.6], reveal: [0.14, 0.14] },
  strip: { width: 'bay', sill: [0.02, 0.02], head: [3, 3], reveal: [0.14, 0.14], use: 'common' },
  scuttle: { width: [0.32, 0.5], sill: [1.4, 1.5], head: [1.9, 2], reveal: [0.1, 0.1], least: 0.3 },
  door: { width: [0.92, 0.92], sill: [0.02, 0.02], head: [2.08, 2.08], reveal: [0.12, 0.12] },
};

type Zone = ZoneRule<Kind>;
const ways = (...all: Choices<Zone>): Rules<Kind>['zones'] => {
  const barer = all.map(([z, n]) => [{ ...z, fill: [...z.fill.filter(([k]) => k), [null, 2 + (z.fill.find(([k]) => !k)?.[1] ?? 0)]] } satisfies Zone, n] as const);
  return { middle: all, side: barer, rear: barer };
};
const zone = (bay: Range, uneven: number, pier: Range, order: Zone['order'], fill: Zone['fill'], more: Partial<Zone> = {}): Zone => ({ bay, uneven, pier, order, odd: 0.14, fill, ...more });

const PAIRS = zone([2, 3.4], 0.8, [0.5, 1.3], 'columns', [['sash', 5], ['vent', 1], ['hatch', 1], [null, 1.5]]);
const EAVES = zone([1.8, 3], 0.3, [0.06, 0.1], 'columns', [['ribbon', 8], [null, 1]], { across: true, odd: 0.06 });
const LOOSE = zone([1.6, 3], 1, [0.5, 1.5], 'free', [['sash', 3], ['vent', 1.5], ['hatch', 1.2], [null, 4]], { align: [0, 1] });
const ROWS = zone([1.6, 2.6], 0.6, [0.4, 0.9], 'rows', [['sash', 3], ['vent', 2], ['hatch', 0.7], [null, 1]]);

/** Climbs from the yard to the roof: the main duct, ladders, rain pipes. */
const CLIMBS: readonly FeatureRule<Kind>[] = [
  { what: 'duct', chance: 0.14, width: [1, 1], storeys: [3, 99], from: 'ground', clears: true },
  { what: 'ladder', chance: 0.3, width: [0.56, 0.56], storeys: [3, 99], from: 'ground', clears: true },
  { what: 'rain', chance: 0.55, width: [0.16, 0.16], storeys: [2, 99], from: 'ground', clears: true },
  { what: 'risers', chance: 0.75, width: [0.95, 0.95], storeys: [2, 7], share: 0.3, clears: true },
  { what: 'cabin', chance: 0.2, width: [1.7, 3], storeys: [1, 1], inset: [0.35, 0.6], clears: true },
];
/** Larger than a storey: stair windows, hoist shafts hung on the wall, loading bays cut into it, a year's new sheets. */
const STRIP: FeatureRule<Kind> = { what: 'strip', chance: 0.55, width: [0.9, 1.7], storeys: [2, 5], share: 0.3, opening: 'strip', clears: true };
const BOX: FeatureRule<Kind> = { what: 'box', chance: 0.55, bays: [1, 2], storeys: [1, 4], share: 0.3, push: [0.4, 0.85], inset: [0.1, 0.4] };
const BAY: FeatureRule<Kind> = { what: 'recess', chance: 0.35, bays: [1, 2], storeys: [1, 2], share: 0.25, push: [-0.9, -0.5], inset: [0.02, 0.3] };
const SHEETS: FeatureRule<Kind> = { what: 'sheets', chance: 0.75, width: [1.1, 3.4], storeys: [1, 3], share: 0.45, inset: [0, 0.9] };

const rules = (zones: Choices<Zone>, features: readonly FeatureRule<Kind>[], altered = 0.55): Rules<Kind> => ({ openings: OPENINGS, door: 'door', zones: ways(...zones), corner: [0.02, 0.4], features: [...CLIMBS, ...features], events: EVENTS, night: 'night', altered });

/** How each works divides its walls. */
export const RULES: Record<Works, Rules<Kind>> = {
  mill: rules([[PAIRS, 3], [EAVES, 2], [LOOSE, 2], [ROWS, 1]], [STRIP, BOX, BAY, SHEETS]),
  box: rules([[LOOSE, 3], [EAVES, 2], [zone([2.6, 4], 0.6, [0.9, 1.8], 'columns', [['hatch', 2], ['vent', 2], [null, 3]]), 2]], [{ ...STRIP, chance: 0.75 }, { ...BOX, chance: 0.7 }, BAY]),
  brick: rules([
    [zone([1.7, 2.7], 0.2, [0.6, 1.1], 'columns', [['tall', 8], ['vent', 0.6], [null, 0.8]]), 3],
    [zone([2.3, 3.4], 0.3, [0.6, 1], 'columns', [['twin', 6], ['hatch', 0.7], [null, 1]]), 2],
    [zone([1.6, 2.4], 0.5, [0.5, 0.9], 'rows', [['tall', 3], ['twin', 2], ['vent', 1]]), 2],
  ], [{ ...STRIP, chance: 0.7 }, { ...BOX, chance: 0.35 }]),
  plant: rules([[PAIRS, 2], [LOOSE, 2], [EAVES, 1]], [BOX, SHEETS]),
  silo: rules([[LOOSE, 1], [ROWS, 1]], []),
  grid: rules([
    [zone([1.7, 2.6], 0.12, [0.24, 0.4], 'columns', [['field', 9], [null, 0.5]], { odd: 0.05 }), 2],
    [zone([2.5, 3.6], 0.15, [0.28, 0.44], 'columns', [['field', 9], [null, 0.5]], { odd: 0.05 }), 2],
    [zone([1.4, 3], 1, [0.24, 0.4], 'columns', [['field', 8], ['vent', 0.7], [null, 0.6]]), 2],
  ], [{ ...BOX, chance: 0.4 }], 0.7),
  plate: rules([
    [zone([0.9, 1.5], 0.3, [0.4, 0.6], 'columns', [['scuttle', 6], [null, 1.6]]), 2],
    [zone([1.8, 3], 0.9, [0.5, 1.2], 'free', [['hatch', 2], ['vent', 1.6], ['scuttle', 2], [null, 3]], { align: [0, 1] }), 2],
    [zone([1.2, 2.2], 0.6, [0.4, 0.8], 'rows', [['scuttle', 4], ['vent', 1.4], [null, 1]]), 1],
  ], [{ ...BOX, chance: 0.6 }, { ...BAY, chance: 0.45 }]),
  still: rules([[PAIRS, 1], [LOOSE, 1]], []),
};
