import type { StyleBuilder } from '../context';
import { bridgeTo, gangway } from '../parts/canopy/bridge';
import { storey } from '../parts/canopy/facade';
import { deck, quay, soffit } from '../parts/canopy/ground';
import { concrete, KINDS, lookFor } from '../parts/canopy/look';
import { rooftop } from '../parts/canopy/rooftop';
import { massing, siteOf } from '../parts/canopy/rules';
import { canopyPitch } from '../parts/canopy/tops';
import { buildingOf } from '../parts/common';
import { outline } from '../plan';

/** Concrete estate given up to its gardens: beds on every balcony, rusted glasshouses, creepers on whatever carries water. */
export const canopy: StyleBuilder = {
  wall(w, c) {
    const far = bridgeTo(c.town, c.cell, c.wall.edge, c.level);
    storey(w, c, far >= 0);
    if (far >= 0) gangway(w, c, far);
  },
  families: KINDS.length,
  massing,
  layout: (c) => outline(siteOf(c, bridgeTo(c.town, c.cell, c.wall.edge, c.level) >= 0)),
  ledge: (w, c) => concrete(w, lookFor(c)),
  flank: (w, c) => {
    const k = lookFor(c);
    w.surface(k.infill, k.infillColor, { wear: 0.9 });
  },
  key: (town, cell, level) => [0, 1, 2, 3].reduce((a, k) => a * 2 + (bridgeTo(town, cell, k, level) < 0 ? 0 : 1), 0),
  roof: rooftop,
  pitch: (town, cell, level) => canopyPitch(town, cell, buildingOf(town, cell, level)),
  under: soffit,
  deck,
  quay,
};
