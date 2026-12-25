import type { StyleBuilder } from '../context';
import { cornerLids, storey } from '../parts/vapor/facade';
import { deck, quay, soffit } from '../parts/vapor/ground';
import { lookFor, trim } from '../parts/vapor/look';
import { edgePath, ROUND } from '../parts/vapor/outline';
import { rooftop } from '../parts/vapor/rooftop';
import { groundFloor } from '../parts/vapor/street';

/** Seaside deco gone to seed: rounded corners in cracked pale render, eyebrows, steel windows, and one line of light a building. */
export const vapor: StyleBuilder = {
  wall(w, c) {
    const k = lookFor(c);
    const p = edgePath(c, c.wall.edge, ROUND);
    if (c.level === 1) groundFloor(w, c, k, p);
    else storey(w, c, k, p);
    if (p.first) cornerLids(w, c, k);
  },
  ledge: (w, c) => trim(w, lookFor(c)),
  roof: rooftop,
  under: soffit,
  deck,
  quay,
};
