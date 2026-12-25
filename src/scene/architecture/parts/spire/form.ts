import { roomStyle, type Town } from '../../../../model';

const SPIRE = 2;

/** What a floor is for. Decided by absolute level so neighbouring towers line up. */
export type Zone = 'pavilion' | 'lobby' | 'gallery' | 'shaft' | 'sky' | 'crown';
const ZONES: readonly Zone[] = ['pavilion', 'lobby', 'gallery', 'shaft', 'sky', 'crown'];

/** Everything a floor derives from the height of its tower. */
export interface Tower {
  zone: Zone;
  /** Contiguous spire floors above and below this one. */
  above: number;
  under: number;
  floors: number;
  /** Extra inset of the outline, metres. */
  inset: number;
  /** Chamfer run at convex corners, metres. */
  cut: number;
}

const NONE: Tower = { zone: 'shaft', above: 0, under: 0, floors: 0, inset: 0, cut: 0 };

export const isSpire = (town: Town, cell: number, level: number): boolean => {
  const r = town.get(cell, level);
  return level > 0 && r !== 0 && roomStyle(r) === SPIRE;
};

/** Tall towers step in towards the top, over a recessed lobby and sky-lobbies. */
export function tower(town: Town, cell: number, level: number): Tower {
  if (!isSpire(town, cell, level)) return NONE;
  let above = 0;
  while (isSpire(town, cell, level + above + 1)) above++;
  let under = 0;
  while (isSpire(town, cell, level - under - 1)) under++;
  const floors = above + under + 1;
  const grounded = level - under === 1 && town.has(cell, 0);
  const loaded = town.has(cell, level + above + 1);
  let zone: Zone = 'shaft';
  if (floors === 1) zone = 'pavilion';
  else if (above === 0) zone = 'crown';
  else if (grounded && under === 0) zone = 'lobby';
  else if (grounded && under === 1 && floors >= 5) zone = 'gallery';
  else if (level % 6 === 0 && under >= 3 && above >= 3) zone = 'sky';

  let inset = 0;
  if (!loaded) for (const s of floors >= 15 ? [2, 5, 9] : floors >= 9 ? [2, 5] : floors >= 6 ? [1] : []) if (above < s) inset += 0.45;
  if (zone === 'sky') inset += 0.7;
  else if (floors >= 4 && (zone === 'lobby' || zone === 'gallery')) inset += 0.5;
  // A room of another style on top expects the plain outline.
  const cut = loaded && above === 0 ? 0 : floors >= 4 ? 0.85 : 0.5;
  return { zone, above, under, floors, inset, cut };
}

/** Digest of all neighbouring towers that shape this room, for the geometry cache. */
export function towerKey(town: Town, cell: number, level: number): number {
  const { quads, vertCells } = town.grid;
  let h = 7;
  for (let k = 0; k < 4; k++)
    for (const c of vertCells[quads[cell * 4 + k]!]!)
      for (let l = level - 1; l <= level + 1; l++) {
        const t = tower(town, c, l);
        h = Math.imul(h ^ (ZONES.indexOf(t.zone) + Math.round(t.inset * 20) * 8 + Math.round(t.cut * 20) * 1024), 0x01000193);
      }
  return h;
}
