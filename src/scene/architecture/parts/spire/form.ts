import { hash, roomHue, roomStyle, type Town } from '../../../../model';
import { type Building, buildingOf } from '../common/variety';
import { type Design, designFor } from './design';

const SPIRE = 2;

/**
 * What a floor is for. pavilion: a building of one storey. lobby, gallery: lower and upper half of the base. plant: louvred
 * machine floor. sky, loft: the two halves of a lobby in mid-air. crown: the heavy cap under the roof.
 */
export type Zone = 'pavilion' | 'lobby' | 'gallery' | 'shaft' | 'plant' | 'sky' | 'loft' | 'crown';
const ZONES: readonly Zone[] = ['pavilion', 'lobby', 'gallery', 'shaft', 'plant', 'sky', 'loft', 'crown'];

/** Everything a floor derives from the height of its tower. */
export interface Tower {
  zone: Zone;
  /** Contiguous spire floors above and below this one. */
  above: number;
  under: number;
  floors: number;
  /** Extra inset of the outline, metres; negative where the top juts out. */
  inset: number;
  /** Chamfer run at convex corners, metres. */
  cut: number;
  /** Street front, flank or back, for each edge of this cell. */
  aspects: Building['aspects'];
  design: Design | null;
}

const NONE: Tower = { zone: 'shaft', above: 0, under: 0, floors: 0, inset: 0, cut: 0, aspects: ['side', 'side', 'side', 'side'], design: null };

export const isSpire = (town: Town, cell: number, level: number): boolean => {
  const r = town.get(cell, level);
  return level > 0 && r !== 0 && roomStyle(r) === SPIRE;
};

/** Tall towers stand on a two-storey base, are parted by machine floors and sky lobbies, and end in a cap. */
export function tower(town: Town, cell: number, level: number): Tower {
  if (!isSpire(town, cell, level)) return NONE;
  const b = buildingOf(town, cell, level);
  const design = designFor(b, roomHue(town.get(cell, level)));
  const { from, to } = b;
  const [above, under, floors] = [to - level, level - from, to - from + 1];
  const grounded = from === 1 && town.has(cell, 0);
  const loaded = town.has(cell, to + 1);
  const { floor, inset } = design.storeys[under]!;
  let zone: Zone = 'shaft';
  if (floors === 1) zone = 'pavilion';
  else if (above === 0 && !loaded) zone = 'crown';
  else if (grounded && under === 0) zone = 'lobby';
  else if (grounded && under === 1 && floors >= 5) zone = 'gallery';
  else if (above > (floor === 'sky' ? 1 : 0)) zone = floor;
  // Whatever stands on top expects the plain outline.
  return { zone, above, under, floors, inset: loaded ? 0 : inset, cut: loaded && above === 0 ? 0 : design.cut, aspects: b.aspects, design };
}

/** Digest of all neighbouring towers that shape this room, for the geometry cache. */
export function towerKey(town: Town, cell: number, level: number): number {
  const { quads, vertCells } = town.grid;
  let h = 7;
  for (let k = 0; k < 4; k++)
    for (const c of vertCells[quads[cell * 4 + k]!]!)
      for (let l = level - 1; l <= level + 1; l++) {
        const t = tower(town, c, l);
        if (t.design) h = Math.imul(h ^ (t.design.b.id + t.design.b.from * 5 + t.design.b.to * 131), 0x5bd1e995);
        h = Math.imul(h ^ (ZONES.indexOf(t.zone) + (Math.round(t.inset * 20) + 8) * 8 + Math.round(t.cut * 20) * 1024), 0x01000193);
      }
  return h;
}

/** Is this wall the back of a stair core? One edge of about half the cells of a tall building, the same on every floor: a flank, unless it is meant to be seen. */
export function isCore(cell: number, t: Tower, edge: number): boolean {
  const seen = t.design?.gesture === 'stairs';
  if (!t.design?.spine || t.floors < 5 || t.zone === 'lobby' || t.zone === 'gallery' || t.zone === 'pavilion' || hash(cell, 403) > (seen ? 0.8 : 0.45)) return false;
  const wish = (k: number) => hash(cell, k, 404) + ((t.aspects[k] === 'front') === seen ? 0.7 : 0);
  return [0, 1, 2, 3].every((k) => k === edge || wish(k) < wish(edge));
}

/** Edge of this cell with the entrance hall, −1 for none. The upper half of a hall two storeys high asks the same question. */
export function entrance(town: Town, cell: number, tall: boolean): number {
  if (hash(cell, 401) > 0.72) return -1;
  let best = -1;
  let most = -1;
  for (let k = 0; k < 4; k++) {
    const n = town.neighbor(cell, k);
    if (!town.has(n, 0) || town.has(n, 1) || (tall && town.has(n, 2))) continue;
    const s = hash(cell, k, 402);
    if (s > most) [most, best] = [s, k];
  }
  return best;
}
