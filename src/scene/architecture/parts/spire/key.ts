import type { Town } from '../../../../model';
import { platformsBy, towersOver } from '../common/variety';
import { screenHeight } from './crown';
import { tower, ZONES } from './form';
import { besides, outlineKey } from './outline';

/** Digest of the towers around that shape this room, for the geometry cache. */
export function towerKey(town: Town, cell: number, level: number): number {
  const t = tower(town, cell, level);
  const capped = t.zone === 'crown' || t.zone === 'pavilion';
  // The entrance hall of two storeys asks for streets.
  let h = outlineKey(town, cell, level) + towersOver(town, cell, level) + (level === 2 ? platformsBy(town, cell) * 16 : 0);
  const mix = (v: number) => (h = Math.imul(h ^ (h >>> 15) ^ v, 0x01000193));
  // Bays run on from storey to storey.
  for (const l of [level - 1, level + 1]) {
    const o = tower(town, cell, l);
    mix(ZONES.indexOf(o.zone) * 2 + (o.floors > 0 && o.inset === t.inset ? 1 : 0));
  }
  for (const n of besides(town, cell, level)) {
    const o = tower(town, n, level);
    mix(o.design === t.design && o.zone === t.zone ? 1 : 0);
    if (capped) mix(ZONES.indexOf(o.zone) + Math.round(screenHeight({ level, isReserved: () => false }, n, o) * 100) * 16);
  }
  // One cell of a building carries its mark.
  if (capped) for (let k = 0; k < 4; k++) mix(tower(town, town.neighbor(cell, k), level).design?.b.id === t.design?.b.id ? 1 : 0);
  return h;
}
