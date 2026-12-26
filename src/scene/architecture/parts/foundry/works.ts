import { hash, LEVELS, roomHue, roomStyle, type Town } from '../../../../model';
import { type Building, buildingOf, inDistrict, stir, towersOver, zoneOf } from '../common/variety';
import { besides, outlineKey } from '../spire/outline';

export const isFoundry = inDistrict(3);

/**
 * mill: corrugated iron in a steel frame. box: profiled sheet, few openings. brick: tall windows between pilasters.
 * plant: open steel floors of machinery among sheeted ones. silo: a row of cells for bulk goods under a head house.
 * grid: concrete frame filled with steel sashes. plate: welded plates and stiffeners, a ship's side. still: tall vessels in an open frame.
 */
export type Works = 'mill' | 'box' | 'brick' | 'plant' | 'silo' | 'grid' | 'plate' | 'still';
export const WORKS: readonly Works[] = ['mill', 'box', 'brick', 'plant', 'silo', 'grid', 'plate', 'still'];

/** How a storey is closed: by its own make, or by sheets or bricks that came with a change of plan. */
type Clad = 'own' | 'sheet' | 'patch' | 'brick';

/** What an open floor does. Goods are lifted to the top and fall from one to the next. */
export type Stage = 'pumps' | 'drum' | 'vessels' | 'mill' | 'hopper' | 'belt' | 'switchgear';
const STAGES: readonly Stage[] = ['pumps', 'drum', 'vessels', 'mill', 'hopper', 'belt'];

export interface Storey {
  clad: Clad;
  /** It would do without cladding, if machinery has a place here. */
  bare: boolean;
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
  /** Three storeys at most: somebody's house. Its openings are windows, its roof is pitched. */
  low: boolean;
  /** From the lowest floor up. */
  storeys: readonly Storey[];
}

/** Odds of a zone's cladding above the ground floor zone, and of doing without. */
const CLADS: Record<Works, readonly (readonly [Clad, number])[]> = {
  mill: [['own', 0.72], ['patch', 0.28]],
  box: [['own', 0.82], ['patch', 0.18]],
  brick: [['own', 0.7], ['sheet', 0.3]],
  plant: [['own', 0.68], ['patch', 0.32]],
  silo: [['own', 1]],
  grid: [['own', 0.8], ['sheet', 0.2]],
  plate: [['own', 1]],
  still: [['own', 0.6], ['patch', 0.4]],
};
const BARE: Record<Works, number> = { mill: 0.2, box: 0.12, brick: 0.16, plant: 0.62, silo: 0, grid: 0, plate: 0.2, still: 1 };
const TOPS: Partial<Record<Works, Clad>> = { silo: 'sheet', brick: 'sheet', grid: 'patch', plate: 'sheet' };

/** What cannot be made into a house, and what is built instead. */
const HOUSED: Partial<Record<Works, Works>> = { silo: 'brick', plate: 'mill' };

const made = new Map<number, Shop>();

export function shopOf(town: Town, cell: number, level: number): Shop {
  const b = buildingOf(town, cell, level);
  const key = (b.id * 32 + b.from) * 32 + b.to;
  let shop = made.get(key);
  if (!shop) {
    if (made.size > 4000) made.clear();
    const low = b.to - b.from < 3;
    const kind = WORKS[b.family(WORKS.length)]!;
    const works = (low && HOUSED[kind]) || kind;
    made.set(key, (shop = { b, works, low, hue: roomHue(town.get(cell, level)), care: b.rnd(300), storeys: storeys(b, works) }));
  }
  return shop;
}

function storeys(b: Building, works: Works): Storey[] {
  const out: Storey[] = [];
  const floors = b.to - b.from + 1;
  let zone = -1;
  let clad: Clad = 'own';
  let bare = false;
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
      bare = zone > 0 && b.rnd(620 + zone) < BARE[works];
      if (z.kind === 'top' && floors > 4 && r(7) < 0.55) clad = TOPS[works] ?? clad;
      // Two zones over each other are told apart by more than their windows.
      else if (zone > 1 && clad === before && works !== 'silo' && r(8) < 0.5) clad = clad === 'own' ? 'patch' : 'own';
    }
    const next = Math.round(((level - b.from) / Math.max(1, floors - 1)) * 5 + (b.rnd(340 + level) - 0.5) * 1.6);
    stage = Math.max(0, Math.min(5, next === stage ? next + (b.rnd(370 + level) < 0.5 && next > 0 ? -1 : next < 5 ? 1 : -1) : next));
    out.push({ clad, bare, stage: b.rnd(400 + level) < 0.12 ? 'switchgear' : STAGES[stage]!, zone, at: level - z.from, of: z.to - z.from + 1, v });
  }
  return out;
}

export const storeyOf = (town: Town, cell: number, level: number): Storey => {
  const { b, storeys } = shopOf(town, cell, level);
  return storeys[level - b.from]!;
};

/** What nobody can live in: a vessel that stands where a room would, or a floor without cladding, full of machinery. */
type Machine = 'tank' | 'floor';
/** Halls that hang together need some machinery from so many rooms and houses on, and one room in so many may be given to it. */
const [ROOMS, HOUSES, ONE_IN] = [8, 3, 5];
/** Storeys of a vessel at most, and how far above the roofs around it one may stand. */
const [VESSEL, ABOVE] = [3, 2];

const chosen = new WeakMap<Town, { version: number; machines: ReadonlyMap<number, Machine> }>();

/** Where machinery takes the place of rooms, by cell * LEVELS + level: never where somebody lives. */
export function machinesOf(town: Town): ReadonlyMap<number, Machine> {
  const old = chosen.get(town);
  if (old?.version === town.version && ![...old.machines.keys()].some((id) => town.homes.has(id))) return old.machines;
  const machines = new Map<number, Machine>();
  const seen = new Set<number>();
  const { rooms } = town;
  for (let id = 0; id < rooms.length; id++) {
    if (!rooms[id] || roomStyle(rooms[id]) !== 3 || !(id % LEVELS) || seen.has(id)) continue;
    const cluster = [id];
    seen.add(id);
    for (const p of cluster) {
      const [cell, level] = [Math.floor(p / LEVELS), p % LEVELS];
      for (const [c, l] of [[cell, level + 1], [cell, level - 1], ...[0, 1, 2, 3].map((k) => [town.neighbor(cell, k), level] as const)] as const) {
        const q = c * LEVELS + l;
        if (!isFoundry(town, c, l) || seen.has(q)) continue;
        seen.add(q);
        cluster.push(q);
      }
    }
    if (cluster.length >= ROOMS && new Set(cluster.map((p) => Math.floor(p / LEVELS))).size >= HOUSES) equip(town, cluster, machines);
  }
  chosen.set(town, { version: town.version, machines });
  return machines;
}

/** Give some of the rooms that hang together to machinery. */
function equip(town: Town, cluster: readonly number[], machines: Map<number, Machine>): void {
  const wanted: { what: Machine; rooms: number[]; order: number }[] = [];
  const floors = new Map<number, number[]>();
  const tops: number[] = [];
  for (const id of cluster) {
    const [cell, level] = [Math.floor(id / LEVELS), id % LEVELS];
    if (!town.has(cell, level + 1)) tops.push(id);
    // A house at a time, from its lowest storey, which is never given away.
    if (level > 1 && town.get(cell, level - 1) === town.rooms[id]) continue;
    const { b, storeys } = shopOf(town, cell, level);
    if (b.to === town.top(cell) && hash(cell, 80, 77) < 0.62) {
      const rooms = vesselOn(town, cell, b.to, b.from);
      if (rooms.length) wanted.push({ what: 'tank', rooms, order: hash(cell, 81, 77) * 0.5 });
    }
    storeys.forEach(({ bare }, i) => {
      const key = b.id * LEVELS + level + i;
      if (i && bare) floors.set(key, [...(floors.get(key) ?? []), id + i]);
    });
  }
  for (const [key, rooms] of floors) wanted.push({ what: 'floor', rooms, order: hash(key, 82, 77) });
  let left = Math.floor(cluster.length / ONE_IN);
  for (const { what, rooms } of wanted.sort((p, q) => p.order - q.order)) {
    if (rooms.length > left || rooms.some((id) => town.homes.has(id) || machines.has(id))) continue;
    // Somebody can live as high up as the highest of them.
    const high = Math.max(0, ...rooms.filter((id) => tops.includes(id)).map((id) => id % LEVELS));
    if (high && !tops.some((id) => id % LEVELS >= high && !rooms.includes(id) && !machines.has(id))) continue;
    // Whoever works there has a room no further than the next floor.
    if (what === 'floor' && rooms.some((id) => [-2, -1, 0].some((d) => [0, 1, 2].every((i) => i + d === 0 || machines.has(id + i + d))))) continue;
    if (what === 'tank' && machines.has(rooms[0]! - 1)) continue;
    for (const id of rooms) machines.set(id, what);
    left -= rooms.length;
  }
}

/** Rooms at the top of a column that a vessel could take: clear of everything around, on a storey of their own house, just above a neighbour's roof. */
function vesselOn(town: Town, cell: number, top: number, from: number): number[] {
  const around = [0, 1, 2, 3].map((k) => town.neighbor(cell, k)).filter((n) => isFoundry(town, n, town.top(n)));
  const roof = Math.max(0, ...[0, 1, 2, 3].map((k) => town.top(town.neighbor(cell, k))));
  const foot = Math.max(roof + 1, from + 1, top - Math.floor(hash(cell, 83, 77) * VESSEL));
  if (!around.length || foot > roof + ABOVE) return [];
  return Array.from({ length: Math.max(0, top - foot + 1) }, (_, i) => cell * LEVELS + foot + i);
}

const machineAt = (town: Town, cell: number, level: number): Machine | undefined => (isFoundry(town, cell, level) ? machinesOf(town).get(cell * LEVELS + level) : undefined);
/** A floor without cladding, full of machinery. */
export const openStorey = (town: Town, cell: number, level: number): boolean => machineAt(town, cell, level) === 'floor';
/** A vessel that stands where a room would. */
export const isTank = (town: Town, cell: number, level: number): boolean => machineAt(town, cell, level) === 'tank';

/** Digest of the neighbouring buildings that shape this room, for the geometry cache. */
export function worksKey(town: Town, cell: number, level: number): number {
  const own = buildingOf(town, cell, level).id;
  const kin = (n: number): number => (isFoundry(town, n, level) && buildingOf(town, n, level).id === own ? 1 : 0);
  let h = outlineKey(town, cell, level) + towersOver(town, cell, level);
  const mix = (v: number) => (h = stir(h, v));
  const what = (c: number, l: number): number => (isTank(town, c, l) ? 1 : openStorey(town, c, l) ? 2 : 0);
  // A vessel is drawn by its lowest storey, with a main to the hall next door.
  for (let l = level - VESSEL + 1; l < level + VESSEL; l++) mix(what(cell, l));
  if (isTank(town, cell, level)) for (let k = 0; k < 4; k++) mix(isFoundry(town, town.neighbor(cell, k), town.top(town.neighbor(cell, k))) ? town.top(town.neighbor(cell, k)) : 0);
  for (const n of besides(town, cell, level)) mix(kin(n) + 2 * what(n, level));
  if (!town.has(cell, level + 1)) for (let k = 0; k < 4; k++) mix(kin(town.neighbor(cell, k)));
  return h;
}
