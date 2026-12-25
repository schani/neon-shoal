import type { StyleBuilder, WallCtx } from '../context';
import { bridgeTo, gangway } from '../parts/canopy/bridge';
import { storey } from '../parts/canopy/facade';
import { deck, quay, soffit } from '../parts/canopy/ground';
import { concrete, KINDS, lookFor } from '../parts/canopy/look';
import { pieces, planStorey } from '../parts/canopy/plan';
import { rooftop } from '../parts/canopy/rooftop';

const withDoor = (c: WallCtx, far: number): WallCtx => (far < 0 ? c : { ...c, door: true });

/** Concrete estate given up to its gardens: beds on every balcony, rusted glasshouses, creepers on whatever carries water. */
export const canopy: StyleBuilder = {
  wall(w, c) {
    const far = bridgeTo(c.town, c.cell, c.wall.edge, c.level);
    storey(w, withDoor(c, far));
    if (far >= 0) gangway(w, c, far);
  },
  families: KINDS.length,
  layout: (c) => pieces(planStorey(withDoor(c, bridgeTo(c.town, c.cell, c.wall.edge, c.level))), c.level),
  ledge: (w, c) => concrete(w, lookFor(c)),
  key: (town, cell, level) => [0, 1, 2, 3].reduce((a, k) => a * 2 + (bridgeTo(town, cell, k, level) < 0 ? 0 : 1), 0),
  roof: rooftop,
  under: soffit,
  deck,
  quay,
};
