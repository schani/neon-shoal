import { Mat } from '../../../engine';
import type { StyleBuilder } from '../context';
import { centreFrame, standardQuay, streetDeck, TUNGSTEN, underside } from '../parts/common';
import { lampion } from '../parts/yokocho/eaves';
import { timberOf } from '../parts/yokocho/house';
import { coverOf, pitchedRoof, RIDGE } from '../parts/yokocho/roof';
import { footing, street } from '../parts/yokocho/street';
import { upper } from '../parts/yokocho/upper';

/** Drinking lanes: narrow timber houses patched with tin, a lantern here and there, steam from every kitchen. */
export const yokocho: StyleBuilder = {
  pitch: RIDGE,
  wall(w, c) {
    if (c.level > 1) upper(w, c);
    else if (c.door) street(w, c);
    else footing(w, c);
  },
  roof(w, c) {
    if (c.reserved) w.surface(coverOf(c.hue).mat, coverOf(c.hue).color, { wear: 0.9 }).slab(c.foot, c.y);
    else pitchedRoof(w, c);
  },
  under(w, c) {
    const timber = timberOf(c);
    underside(w, c, { mat: Mat.wood, color: timber, beam: timber, light: TUNGSTEN });
    if (c.below === 'sea') return;
    const { hx, hz } = centreFrame(w, c.foot, c.y);
    lampion(w, -0.4 * hx, -0.32, 0.2 * hz, 0xd2452a, c.crnd(850));
  },
  deck: (w, c) => void streetDeck(w, c),
  quay: (w, c) => standardQuay(w, c, { wall: 0x5f5a54, coping: 0x7c756c, light: 0xffb36b }),
};
