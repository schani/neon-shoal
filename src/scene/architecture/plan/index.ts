/**
 * Buildings planned as a whole. A façade is designed once from its building's seed, over its full height and across every cell the
 * building covers, then lived in for sixty years; a room draws only its slice. Nothing in a plan depends on what is built later:
 * another storey on top moves the top zone, a house next door only cuts what it touches.
 *
 * 1. Write the rules of a family. `K` names what may fill an opening. All numbers are ranges in metres; each building draws its own.
 *
 *   type Kind = 'window' | 'bath' | 'french' | 'door';
 *   const TENEMENT: Rules<Kind> = {
 *     openings: {
 *       window: { width: [0.9, 1.5], sill: [0.75, 1.05], head: [2.1, 2.5], reveal: [0.15, 0.28] },
 *       bath: { width: [0.4, 0.6], sill: [1.35, 1.6], head: [2.05, 2.3], reveal: [0.12, 0.2], use: 'bath' },
 *       french: { width: [1.2, 2], sill: [0.02, 0.05], head: [2.15, 2.4], reveal: [0.15, 0.25], reach: [0.7, 1.1], instead: 'window' },
 *       door: { width: [0.9, 1], sill: [0.02, 0.02], head: [2.05, 2.15], reveal: [0.15, 0.2] },
 *     },
 *     door: 'door',
 *     zones: { middle: [
 *       [{ bay: [1.8, 2.8], uneven: 0.5, pier: [0.3, 1.1], order: 'columns', odd: 0.12, fill: [['window', 5], ['french', 3], ['bath', 1], [null, 1]] }, 1],
 *     ] },
 *     features: [{ what: 'riser', chance: 0.7, width: [0.2, 0.3], storeys: [3, 12], share: 0.8, clears: true }],
 *     events: [
 *       { what: 'bricked', as: 'alter', weight: 1, on: ['window', 'bath'] },
 *       { what: 'cooler', as: 'add', weight: 3, on: ['window'], by: { gone: 0 }, size: [0.9, 0.78], leaves: { mark: 'leak', width: [0.3, 0.7], length: [1, 4] } },
 *     ],
 *   };
 *
 * 2. Draw a wall. `build` makes the walls, holes, reveals, everything that stands out or lies back, and the stains; the rest is yours.
 *    Elements in ./elements take an opening and read their proportions from it; `o.r(salt)` gives further stable values. Salts from
 *    100 up belong to you, for openings, acts, tenants and features alike.
 *
 *   const s = plan(c, TENEMENT);
 *   build(w, s, {
 *     skin: (part) => w.surface(part === 'slab' ? Mat.stainedConcrete : Mat.plaster, color),
 *     fill: { window: (o) => (did(o, 'bricked') ? closed(w, o, BRICK) : window(w, c, o, { frame })), … },
 *     acts: { cooler: (a, o) => coolerAt(w, o, a) },
 *     features: { riser: (f) => riser(w, c, f, s.openings, TONE) },
 *   });
 *
 *    parts/stacks/rules.ts and upper.ts are a district done this way.
 *
 *    Whole storeys stand out or lie back through the style's `massing()`, which `massOf` answers from a few rules.
 *
 *    `roofscape` composes what stands on the roof, `furnishRoof` draws it.
 *
 * 3. Give every kind of opening at least two events with `as: 'alter'` and no `reach`: they are what tells two storeys apart.
 *    Return `outline(plan(c, TENEMENT))` from the style's `layout()`; tests/variety.test.ts then looks after repetition.
 */
export { build, cheeks, type Dress, jambs, lids, pierced, stain } from './build';
export { lerp, overlaps } from './facade';
export { massOf, type MassingRule } from './massing';
export type * from './rules';
export { furnishRoof, type RoofItem, type RoofLook, type RoofRules, roofscape, type RoofThing } from './roofscape';
export { type Run, runOf } from './run';
export { outline, plan, type Slice } from './slice';
export * from './elements';

import type { Act, Opening } from './rules';

/** What a tenant did here, if they did. */
export const did = (o: Opening, what: string): Act | undefined => o.acts.find((a) => a.what === what);
