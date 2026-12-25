import { Mat } from '../../../engine';
import type { StyleBuilder } from '../context';
import { batten, centreFrame, standardQuay, streetDeck, underside, wire } from '../parts/common';
import { slabColor } from '../parts/stacks/family';
import { stacksRoof } from '../parts/stacks/roof';
import { plinth, street } from '../parts/stacks/street';
import { TENEMENT_MASS, tenement, tenementFlank } from '../parts/stacks/tenement';
import { scaffold, upper } from '../parts/stacks/upper';
import { massOf } from '../plan';

/** Tenements after sixty years of tenants: cages, walled-in balconies, pipes, a sign for every trade. */
export const stacks: StyleBuilder = {
  wall(w, c) {
    if (c.level > 1 && c.building.family(8) === 0) tenement(w, c);
    else if (c.level > 1) upper(w, c);
    else if (c.door) street(w, c);
    else plinth(w, c);
    if (c.level > 1 && c.grounded && c.above + c.under > 2 && c.crnd(30) < 0.045 && c.opposite >= 6 && c.rise === 0) scaffold(w, c);
  },
  massing: (town, b, cell, edge, level) => (b.family(8) === 0 ? massOf(TENEMENT_MASS, town.grid, b, cell, edge, level) : 0),
  flank: tenementFlank,
  roof: stacksRoof,
  under(w, c) {
    const slab = slabColor(c);
    underside(w, c, { mat: Mat.stainedConcrete, color: slab, beam: slab });
    const { hx, hz } = centreFrame(w, c.foot, c.y);
    batten(w, 0, -0.32, 0, 1.2, { glow: 0.55 });
    w.anchor('lamp', 0, -0.4, 0, 1, 0xe6ffe0);
    w.stream('detail').surface(Mat.rubber, 0x15181a);
    for (let i = 0; i < 3; i++) wire(w, [-hx, -0.35, hz * (0.5 - i * 0.05)], [hx, -0.36, hz * (0.3 + i * 0.1)], 0.1 + i * 0.1, 0.012);
  },
  deck: (w, c) => void streetDeck(w, c),
  quay: (w, c) => standardQuay(w, c),
};
