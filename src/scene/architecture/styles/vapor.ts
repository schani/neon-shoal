import { Mat } from '../../../engine';
import type { StyleBuilder } from '../context';
import { buildingOf } from '../parts/common';
import { cornerLids, FLASHING, pathOf, planOf, storey } from '../parts/vapor/facade';
import { deck, quay, soffit } from '../parts/vapor/ground';
import { body, KINDS, lookFor } from '../parts/vapor/look';
import { pieces } from '../parts/vapor/plan';
import { rooftop, vaporFlat, vaporPitch } from '../parts/vapor/rooftop';
import { massing } from '../parts/vapor/rules';
import { groundFloor } from '../parts/vapor/street';

/** Seaside deco gone to seed: cracked pale render, eyebrows, steel windows, and one line of light a building. */
export const vapor: StyleBuilder = {
  families: KINDS.length,
  massing,
  layout: (c) => pieces(planOf(c), c.level),
  wall(w, c) {
    const k = lookFor(c);
    const p = pathOf(c);
    if (c.level === 1) groundFloor(w, c, k, p);
    else storey(w, c, p);
    if (p.first) cornerLids(w, c, k);
  },
  ledge: (w) => w.surface(Mat.bitumen, FLASHING),
  flank: (w, c) => void body(w, lookFor(c)),
  roof: rooftop,
  pitch: (town, cell, level) => vaporPitch(buildingOf(town, cell, level)),
  flat: (town, cell, level) => vaporFlat(buildingOf(town, cell, level)),
  under: soffit,
  deck,
  quay,
};
