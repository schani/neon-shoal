import type { EventRule, FeatureRule, Opening, OpeningRule, Range, Rules, ZoneRule } from '../../plan';
import { choose } from '../common/variety';
import type { Scheme } from './design';

/**
 * What the front of a tower is divided into. pane: one unit of its window system. slot: glass over many storeys. punch: window cast
 * into a wall. stack: one column of units that became something else on several floors. void: units left out for a terrace. blind:
 * units closed with panels.
 */
export type Kind = 'pane' | 'slot' | 'punch' | 'stack' | 'void' | 'blind' | 'door';

/**
 * What sixty years of tenants have put into an opening. glass: as built. room: let on its own, with curtains. frost: film on
 * the panes. open: a light tilted out. swap: panes replaced with what was in stock. panel: sheet metal with a grille.
 * louvre: a plant room. unit: half a panel and a cooler. solid: concrete. loggia: panes taken out, the room given to the wind.
 * stair: lit all night behind frosted panes. shutter: rolled part of the way down. blocks: glass bricks. panes: a steel window of
 * many lights.
 */
export type Fill = 'glass' | 'room' | 'frost' | 'open' | 'swap' | 'panel' | 'louvre' | 'unit' | 'solid' | 'loggia' | 'stair' | 'shutter' | 'blocks' | 'panes' | 'blind' | 'door';

const GLAZED: readonly Kind[] = ['pane', 'punch'];
const EVENTS: readonly EventRule<Kind>[] = [
  { what: 'room', as: 'alter', weight: 3, on: GLAZED, by: { single: 1.6, old: 1.6, gone: 0.2 } },
  { what: 'frost', as: 'alter', weight: 2, on: GLAZED, by: { bath: 4 } },
  { what: 'open', as: 'alter', weight: 1.5, on: ['pane'], by: { gone: 0 } },
  { what: 'swap', as: 'alter', weight: 1.4, on: GLAZED, by: { gone: 0.4 } },
  { what: 'panel', as: 'alter', blind: true, weight: 1, on: GLAZED, by: { gone: 5 }, leaves: { mark: 'leak', width: [0.3, 0.8], length: [0.8, 3] } },
  { what: 'louvre', as: 'alter', blind: true, weight: 0.8, on: GLAZED, by: { kitchen: 3, trade: 2.4 }, leaves: { mark: 'grime', width: [0.6, 1.2], length: [0.6, 2] } },
  { what: 'unit', as: 'alter', weight: 1, on: GLAZED, by: { gone: 0, trade: 2 }, leaves: { mark: 'leak', width: [0.3, 0.7], length: [1, 4] } },
  { what: 'solid', as: 'alter', blind: true, weight: 0.5, on: GLAZED, by: { gone: 4 } },
];
/** A window cast into a wall is moved or cut larger, too. */
const RECUT: readonly EventRule<Kind>[] = [
  { what: 'widened', as: 'alter', weight: 2, on: ['punch'], grow: { sides: [0.05, 0.6], sill: [-0.4, 0.05], head: [0, 0.25] } },
  { what: 'narrowed', as: 'alter', weight: 2, on: ['punch'], grow: { sides: [-0.35, 0.02], sill: [0, 0.6] } },
  { what: 'cooler', as: 'add', weight: 2, on: ['punch'], by: { gone: 0 }, size: [0.92, 0.72], leaves: { mark: 'leak', width: [0.3, 0.7], length: [1, 4] } },
];
const FILLS = new Set(EVENTS.map((e) => e.what));

/** What one column of openings has become over several floors: a shaft, a stack of loggias, wash rooms. */
const STACKS = [['loggia', 0.3], ['stair', 0.26], ['solid', 0.16], ['louvre', 0.12], ['frost', 0.08], ['panel', 0.08]] as const;

export function fillOf(o: Opening<Kind>, usual: Fill): Fill {
  if (o.kind === 'door' || o.kind === 'blind') return o.kind;
  if (o.kind === 'void') return 'loggia';
  if (o.kind === 'slot') return o.r(102) < 0.6 ? 'stair' : usual;
  if (o.kind === 'stack') return choose(STACKS, o.r(101), usual === 'room' && 'loggia');
  const now = o.acts.find((a) => FILLS.has(a.what))?.what as Fill | undefined;
  return now === usual ? 'glass' : (now ?? usual);
}

const pane = (least: number): OpeningRule => ({ width: 'bay', sill: [0.6, 1], head: [2.7, 2.95], reveal: [0.2, 0.2], least });
const OPENINGS: Record<Kind, OpeningRule> = {
  pane: pane(0.3),
  slot: { width: [0.6, 1.4], sill: [0.02, 0.02], head: [3, 3], reveal: [0.3, 0.5], use: 'common' },
  punch: { width: [0.6, 1.5], sill: [0.55, 1.25], head: [2.1, 2.7], reveal: [0.28, 0.46], least: 0.4 },
  stack: { width: 'bay', sill: [0.02, 0.02], head: [3, 3], reveal: [0.4, 0.4] },
  void: { width: 'bay', sill: [0.02, 0.02], head: [3, 3], reveal: [0.4, 0.4] },
  blind: { width: 'bay', sill: [0.02, 0.02], head: [3, 3], reveal: [0.1, 0.1] },
  door: { width: [1.2, 1.35], sill: [0.02, 0.02], head: [2.5, 2.6], reveal: [0.12, 0.12] },
};

type Zone = ZoneRule<Kind>;
const rhythms = new Map<Zone, number>();
/** Which of its family's three ways of dividing a zone this is. */
export const rhythmOf = (rule: Zone): number => rhythms.get(rule)!;

/** The same three ways on every side of a building, so that bands meet at its corners; flanks and backs have more bare wall in them. */
function ways(three: readonly [Zone, Zone, Zone]): Rules<Kind>['zones'] {
  const side = (as: (z: Zone) => Zone) =>
    three.map((z, i) => {
      const rule = as(z);
      rhythms.set(rule, i);
      return [rule, 1] as const;
    });
  const plainer = (wide: number, bare: number) => (z: Zone): Zone => ({ ...z, bay: [z.bay[0] * wide, z.bay[1] * wide], fill: [...z.fill.filter(([k]) => k), [null, bare]] });
  return { middle: side((z) => z), side: side(plainer(1.25, 2)), rear: side(plainer(1.05, 1.4)) };
}

/** Curtain wall: units side by side with nothing but a mullion between them. */
const units = (bay: Range, uneven: number, bare = 0.25, across = false): Zone => ({ bay, uneven, pier: [0.06, 0.06], order: 'columns', odd: 0.02, fill: [['pane', 6], [null, bare]], ...(across && { across: true as const }) });

const STACK: FeatureRule<Kind> = { what: 'stack', chance: 0.7, bays: [1, 1], storeys: [2, 7], share: 0.45, opening: 'stack', clears: true };
const VOID: FeatureRule<Kind> = { what: 'void', chance: 0.55, bays: [2, 4], storeys: [1, 2], share: 0.22, opening: 'void', clears: true };
const BLIND: FeatureRule<Kind> = { what: 'blind', chance: 0.5, bays: [1, 3], storeys: [1, 3], share: 0.3, opening: 'blind', clears: true };

const rules = (three: readonly [Zone, Zone, Zone], features: readonly FeatureRule<Kind>[], altered = 0.42, least = 0.3): Rules<Kind> => ({
  openings: { ...OPENINGS, pane: pane(least) },
  door: 'door',
  zones: ways(three),
  corner: [0.02, 0.3],
  features,
  events: EVENTS,
  altered,
});

const cast = (bay: Range, uneven: number, bare: number, order: Zone['order']): Zone => ({ bay, uneven, pier: [0.35, 1.1], order, odd: 0.2, align: [0, 1], fill: [['punch', 5], [null, bare]] });

/** How each family divides its fronts. The three ways of a family are the rhythms its drawing knows. */
export const RULES: Record<Scheme, Rules<Kind>> = {
  glass: rules([units([1.1, 1.8], 0.15, 0.2, true), units([1.3, 2], 0.2), units([0.9, 2], 0.9)], [VOID, STACK, { ...BLIND, chance: 0.7, share: 0.4 }], 0.7),
  crate: rules([units([1.6, 2.3], 0.3), units([1.05, 1.5], 0.25), units([1.4, 2], 0.3)], [STACK, BLIND], 0.5, 0.9),
  fins: rules([units([1.15, 1.75], 0.15), units([1, 2], 1), units([1.9, 2.9], 0.3)], [VOID, STACK, BLIND], 0.5),
  brace: rules([units([1.1, 1.7], 0.15), units([1, 2], 0.9), units([1.3, 2], 0.25)], [VOID, STACK, { ...BLIND, chance: 0.35 }], 0.5),
  blank: {
    ...rules([cast([2.6, 4.2], 0.8, 2.2, 'columns'), cast([1.4, 2.4], 0.9, 1.6, 'free'), cast([1.8, 3], 0.6, 1.4, 'rows')], [
      { what: 'slot', chance: 0.6, width: [0.6, 1.4], storeys: [3, 9], opening: 'slot', clears: true },
      { what: 'oriel', chance: 0.6, bays: [1, 2], storeys: [1, 3], share: 0.35, push: [0.45, 0.85], inset: [0.25, 0.5] },
      { what: 'recess', chance: 0.4, bays: [1, 2], storeys: [1, 4], share: 0.3, push: [-0.8, -0.45], inset: [0.1, 0.3] },
    ], 0.5),
    events: [...EVENTS.filter((e) => e.what !== 'open'), ...RECUT],
  },
  terrace: rules([units([1.35, 2], 0.3), units([1, 2.1], 0.9), units([1.5, 2.3], 0.4)], [{ ...STACK, chance: 0.35 }], 0.5),
  capsule: rules([
    { ...units([2, 2.9], 0.7, 0.8), pier: [0.14, 0.4] },
    { ...units([1.8, 2.8], 0.9, 1.2), pier: [0.14, 0.6], order: 'free' },
    { ...units([2.6, 3.6], 0.6, 0.6), pier: [0.14, 0.3] },
  ], [{ ...STACK, chance: 0.4 }], 0.55, 1),
  bands: rules([units([1.1, 2], 0.8, 0.2, true), units([1.4, 2], 0.2, 0.2, true), units([1.3, 2], 0.3, 0.2, true)], [{ ...VOID, chance: 0.4 }, STACK, { ...BLIND, chance: 0.75, share: 0.4 }], 0.65),
};
