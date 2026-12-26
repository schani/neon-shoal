import { Mat } from '../../../engine';
import type { StyleBuilder } from '../context';
import { centreFrame, lantern, standardQuay, streetDeck, underside } from '../parts/common';
import { faceOf, KINDS, lotOf, standing } from '../parts/yokocho/house';
import { layout } from '../parts/yokocho/plans';
import { coverOf, pitchedRoof, RIDGE, roofKey } from '../parts/yokocho/roof';
import { footing, laneLayout, street } from '../parts/yokocho/street';
import { isFlat, lonePitch, terrace } from '../parts/yokocho/terrace';
import { upper } from '../parts/yokocho/upper';

/** Drinking lanes: narrow timber houses patched with tin, a lantern here and there, steam from every kitchen. */
export const yokocho: StyleBuilder = {
  pitch: (town, cell, level) => (isFlat(town, cell, level) ? lonePitch(town, cell, level) : RIDGE),
  families: KINDS.length,
  layout: (c) => (c.level > 1 ? layout(c) : laneLayout(c)),
  wall(w, c) {
    if (c.level > 1) upper(w, c);
    else if (c.door) street(w, c);
    else footing(w, c);
  },
  massing: standing,
  key: roofKey,
  flank(w, c) {
    const main = faceOf(c, lotOf(c));
    w.surface(main.mat, main.color, { wear: main.wear });
  },
  roof(w, c) {
    if (isFlat(c.town, c.cell, c.level)) terrace(w, c);
    else if (c.reserved) w.surface(coverOf(c).mat, coverOf(c).color, { wear: 0.9 }).slab(c.foot, c.y);
    else pitchedRoof(w, c);
  },
  under(w, c) {
    const { timber } = lotOf(c);
    underside(w, c, { mat: Mat.wood, color: timber, beam: timber });
    if (c.below === 'sea') return;
    const { hx, hz } = centreFrame(w, c.foot, c.y);
    lantern(w, -0.4 * hx, -0.32, 0.2 * hz, 0.16, 0.4, 0xd2452a);
  },
  deck: (w, c) => void streetDeck(w, c),
  quay: (w, c) => standardQuay(w, c, { builds: ['granite', 'timber', 'granite'], wall: 0x6f6a62, coping: 0x7c756c }),
};
