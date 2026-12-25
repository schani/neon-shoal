import { hash, roomHue, type Town } from '../../../../model';
import { type Building, buildingOf, inDistrict, towersOver, zoneOf } from '../common/variety';
import { besides, outlineKey } from '../spire/outline';

export const isFoundry = inDistrict(3);

/**
 * mill: corrugated iron in a steel frame. box: profiled sheet, few openings. brick: tall windows between pilasters.
 * plant: open steel floors of machinery among sheeted ones. silo: a row of cells for bulk goods under a head house.
 * grid: concrete frame filled with steel sashes. plate: welded plates and stiffeners, a ship's side. still: tall vessels in an open frame.
 */
export type Works = 'mill' | 'box' | 'brick' | 'plant' | 'silo' | 'grid' | 'plate' | 'still';
export const WORKS: readonly Works[] = ['mill', 'box', 'brick', 'plant', 'silo', 'grid', 'plate', 'still'];

/** How a storey is closed: by its own make, by sheets or bricks that came with a change of plan, or not at all. */
type Clad = 'own' | 'sheet' | 'patch' | 'brick' | 'open';

/** What an open floor does. Goods are lifted to the top and fall from one to the next. */
export type Stage = 'pumps' | 'drum' | 'vessels' | 'mill' | 'hopper' | 'belt' | 'switchgear';
const STAGES: readonly Stage[] = ['pumps', 'drum', 'vessels', 'mill', 'hopper', 'belt'];

export interface Storey {
  clad: Clad;
  stage: Stage;
  /** Zone it lies in, its place there and the zone's height; values 0..1 that set the measures of the zone. */
  zone: number;
  at: number;
  of: number;
  v: readonly number[];
}

/** Everything a building decides once. */
export interface Shop {
  b: Building;
  works: Works;
  hue: number;
  /** 1 well kept, 0 let go. */
  care: number;
  /** From the lowest floor up. */
  storeys: readonly Storey[];
}

/** Odds of a zone's cladding above the ground floor zone. */
const CLADS: Record<Works, readonly (readonly [Clad, number])[]> = {
  mill: [['own', 0.58], ['patch', 0.22], ['open', 0.2]],
  box: [['own', 0.72], ['patch', 0.16], ['open', 0.12]],
  brick: [['own', 0.58], ['sheet', 0.26], ['open', 0.16]],
  plant: [['open', 0.62], ['own', 0.26], ['patch', 0.12]],
  silo: [['own', 1]],
  grid: [['own', 0.8], ['sheet', 0.2]],
  plate: [['own', 0.8], ['open', 0.2]],
  still: [['open', 1]],
};
const TOPS: Partial<Record<Works, Clad>> = { silo: 'sheet', brick: 'sheet', grid: 'patch', plate: 'sheet' };

const made = new Map<number, Shop>();

export function shopOf(town: Town, cell: number, level: number): Shop {
  const b = buildingOf(town, cell, level);
  const key = (b.id * 32 + b.from) * 32 + b.to;
  let shop = made.get(key);
  if (!shop) {
    if (made.size > 4000) made.clear();
    const works = WORKS[b.family(WORKS.length)]!;
    made.set(key, (shop = { b, works, hue: roomHue(town.get(cell, level)), care: b.rnd(300), storeys: storeys(b, works) }));
  }
  return shop;
}

function storeys(b: Building, works: Works): Storey[] {
  const out: Storey[] = [];
  const floors = b.to - b.from + 1;
  let zone = -1;
  let clad: Clad = 'own';
  let v: number[] = [];
  let stage = -1;
  for (let level = b.from; level <= b.to; level++) {
    const z = zoneOf(b, level);
    if (z.index !== zone) {
      zone = z.index;
      const r = (i: number) => b.rnd(320 + zone * 12 + i);
      v = [0, 1, 2, 3, 4, 5].map(r);
      const before: Clad = clad;
      let t = r(6);
      clad = zone === 0 ? (works === 'mill' && r(6) < 0.4 ? 'brick' : 'own') : (CLADS[works].find(([, p]) => (t -= p) < 0)?.[0] ?? 'own');
      if (z.kind === 'top' && floors > 4 && r(7) < 0.55) clad = TOPS[works] ?? clad;
      // Two zones over each other are told apart by more than their windows.
      else if (zone > 1 && clad === before && works !== 'still' && works !== 'silo' && r(8) < 0.5) clad = clad === 'own' ? 'patch' : 'own';
    }
    const next = Math.round(((level - b.from) / Math.max(1, floors - 1)) * 5 + (b.rnd(340 + level) - 0.5) * 1.6);
    stage = Math.max(0, Math.min(5, next === stage ? next + (b.rnd(370 + level) < 0.5 && next > 0 ? -1 : next < 5 ? 1 : -1) : next));
    out.push({ clad: level < 2 && clad === 'open' ? 'own' : clad, stage: b.rnd(400 + level) < 0.12 ? 'switchgear' : STAGES[stage]!, zone, at: level - z.from, of: z.to - z.from + 1, v });
  }
  return out;
}

export const storeyOf = (town: Town, cell: number, level: number): Storey => {
  const { b, storeys } = shopOf(town, cell, level);
  return storeys[level - b.from]!;
};

/** Floors without cladding, full of machinery. What spans a street is a pipe bridge. */
export const openStorey = (town: Town, cell: number, level: number): boolean =>
  level > 1 && isFoundry(town, cell, level) && (!town.has(cell, level - 1) || storeyOf(town, cell, level).clad === 'open');

/** Digest of the neighbouring buildings that shape this room, for the geometry cache. */
export function worksKey(town: Town, cell: number, level: number): number {
  const own = buildingOf(town, cell, level).id;
  const kin = (n: number): number => (isFoundry(town, n, level) && buildingOf(town, n, level).id === own ? 1 : 0);
  let h = outlineKey(town, cell, level) + towersOver(town, cell, level);
  const mix = (v: number) => (h = Math.imul(h ^ (h >>> 15) ^ v, 0x01000193));
  for (const n of besides(town, cell, level)) mix(kin(n) + (openStorey(town, n, level) ? 2 : 0));
  if (!town.has(cell, level + 1)) for (let k = 0; k < 4; k++) mix(kin(town.neighbor(cell, k)));
  return h;
}

/** A column that stands alone carries a vessel instead of a hall. A single floor is somebody's workshop. */
export function isTank(town: Town, cell: number, level: number): boolean {
  if (level === 1 && !town.has(cell, 2)) return false;
  if (!isFoundry(town, cell, level) || hash(cell, 80, 77) > 0.62) return false;
  for (let k = 0; k < 4; k++) if (town.has(town.neighbor(cell, k), level)) return false;
  return true;
}
