import type { Town } from '../../../../model';
import { platformsBy, towersOver } from '../common/variety';
import { screenHeight } from './crown';
import { tower, ZONES } from './form';
import { outlineKey } from './outline';

/** Digest of the towers around that shape this room, for the geometry cache. */
export function towerKey(town: Town, cell: number, level: number): number {
  const t = tower(town, cell, level);
  const capped = t.zone === 'crown' || t.zone === 'pavilion';
  // The entrance hall of two storeys asks for streets.
  let h = outlineKey(town, cell, level) + towersOver(town, cell, level) + (level === 2 ? platformsBy(town, cell) * 16 : 0);
  const mix = (v: number) => (h = Math.imul(h ^ (h >>> 15) ^ v, 0x01000193));
  // Bays run on from storey to storey, and shells close against rooms above and below.
  for (const l of [level - 1, level + 1]) {
    const o = tower(town, cell, l);
    mix(ZONES.indexOf(o.zone) * 2 + (o.floors > 0 && o.inset === t.inset ? 1 : 0));
    for (let k = 0; k < 4; k++) mix(town.has(town.neighbor(cell, k), l) ? 1 : 0);
  }
  for (let k = 0; k < 4; k++)
    for (const n of town.grid.vertCells[town.grid.quads[cell * 4 + k]!]!) {
      const o = tower(town, n, level);
      mix(o.design === t.design && o.zone === t.zone ? 1 : 0);
      // Caps go by the height of those beside them, and one of them carries the mark.
      if (capped) mix((o.design?.b.id === t.design?.b.id ? 1 : 0) + ZONES.indexOf(o.zone) * 2 + Math.round(screenHeight({ level, isReserved: () => false }, n, o) * 100) * 16);
    }
  return h;
}
