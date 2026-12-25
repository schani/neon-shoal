import type { StyleBuilder } from '../context';
import { bridgeTo, gangway } from '../parts/canopy/bridge';
import { storey } from '../parts/canopy/facade';
import { deck, quay, soffit } from '../parts/canopy/ground';
import { concrete, lookFor } from '../parts/canopy/look';
import { rooftop } from '../parts/canopy/rooftop';

/** Concrete estate given up to its gardens: beds on every balcony, rusted glasshouses, creepers on whatever carries water. */
export const canopy: StyleBuilder = {
  wall(w, c) {
    const far = bridgeTo(c.town, c.cell, c.wall.edge, c.level);
    storey(w, far < 0 ? c : { ...c, door: true }, lookFor(c));
    if (far >= 0) gangway(w, c, far);
  },
  ledge: (w, c) => concrete(w, lookFor(c)),
  key: (town, cell, level) => [0, 1, 2, 3].reduce((a, k) => a * 2 + (bridgeTo(town, cell, k, level) < 0 ? 0 : 1), 0),
  roof: rooftop,
  under: soffit,
  deck,
  quay,
};
