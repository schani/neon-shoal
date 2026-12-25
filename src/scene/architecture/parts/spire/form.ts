import { hash, roomStyle, type Town } from '../../../../model';
import type { WallCtx } from '../../context';
import { type Design, designOf } from './design';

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
  design: Design | null;
}

const NONE: Tower = { zone: 'shaft', above: 0, under: 0, floors: 0, inset: 0, cut: 0, design: null };

export const isSpire = (town: Town, cell: number, level: number): boolean => {
  const r = town.get(cell, level);
  return level > 0 && r !== 0 && roomStyle(r) === SPIRE;
};

/** Tall towers stand on a two-storey base, are parted by machine floors and sky lobbies, and step in or jut out near the top. */
export function tower(town: Town, cell: number, level: number): Tower {
  if (!isSpire(town, cell, level)) return NONE;
  let above = 0;
  while (isSpire(town, cell, level + above + 1)) above++;
  let under = 0;
  while (isSpire(town, cell, level - under - 1)) under++;
  const floors = above + under + 1;
  const grounded = level - under === 1 && town.has(cell, 0);
  const loaded = town.has(cell, level + above + 1);
  const design = designOf(town, cell, level);
  let zone: Zone = 'shaft';
  if (floors === 1) zone = 'pavilion';
  else if (above === 0 && !loaded) zone = 'crown';
  else if (grounded && under === 0) zone = 'lobby';
  else if (grounded && under === 1 && floors >= 5) zone = 'gallery';
  else if (floors >= 6) {
    const { floor } = design.storeys[level]!;
    // A lobby needs both of its storeys between the base and the crown.
    if (floor === 'plant' && under >= 3 && above >= 2) zone = 'plant';
    else if (floor === 'sky' && under >= 3 && above >= 3) zone = 'sky';
    else if (floor === 'loft' && under >= 4 && above >= 2) zone = 'loft';
  }

  let inset = 0;
  if (!loaded && floors >= 6) {
    if (design.jut) inset = above < design.jut ? -0.27 : 0;
    else for (const s of design.steps) if (above < s && floors > s * 1.7 + 3) inset += 0.6;
  }
  // A room of another style on top expects the plain outline.
  const cut = loaded && above === 0 ? 0 : design.cut;
  return { zone, above, under, floors, inset, cut, design };
}

/** Digest of all neighbouring towers that shape this room, for the geometry cache. */
export function towerKey(town: Town, cell: number, level: number): number {
  const { quads, vertCells } = town.grid;
  let h = 7;
  for (let k = 0; k < 4; k++)
    for (const c of vertCells[quads[cell * 4 + k]!]!)
      for (let l = level - 1; l <= level + 1; l++) {
        const t = tower(town, c, l);
        h = Math.imul(h ^ (ZONES.indexOf(t.zone) + (Math.round(t.inset * 20) + 8) * 8 + Math.round(t.cut * 20) * 1024 + (hasCore(t) ? 1 << 20 : 0)), 0x01000193);
      }
  return h;
}

/** Tall enough for a stair core worth showing. */
export const hasCore = (t: Tower): boolean => t.floors >= 5;

/** Is this wall the back of a stair core? One edge of about half the cells of a tall building, the same on every floor. */
export function isCore(town: Town, cell: number, t: Tower, edge: number): boolean {
  if (!hasCore(t) || t.zone === 'lobby' || t.zone === 'gallery' || t.zone === 'pavilion' || hash(cell, 403) > 0.45) return false;
  return Math.floor(hash(cell, 404) * 4) === edge;
}

/** Edge of this cell with the entrance hall, −1 for none. The upper half of a hall two storeys high asks the same question. */
export function entrance(town: Town, cell: number, tall: boolean): number {
  if (hash(cell, 401) > 0.62) return -1;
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

/** Same design, same owner: the wall round the corner carries on. */
export const sameTower = (c: Pick<WallCtx, 'town' | 'cell' | 'level'>, cell: number): boolean => c.town.get(cell, c.level) === c.town.get(c.cell, c.level);
