import { Mat } from '../../../engine';
import type { StyleBuilder } from '../context';
import { centreFrame, lantern, shade, standardDeck, standardQuay, underside } from '../parts/common';
import { stoneLantern } from '../parts/yokocho/props';
import { RIDGE, tiledRoof } from '../parts/yokocho/roof';
import { TILES, yokochoWall } from '../parts/yokocho/wall';

/** Timber lanes: leaning storeys, tiled eaves that merge from house to house, lanterns and steam. */
export const yokocho: StyleBuilder = {
  pitch: RIDGE,
  wall: yokochoWall,
  roof(w, c) {
    if (c.reserved) w.surface(Mat.wood, 0x6a5442).slab(c.foot, c.y);
    else tiledRoof(w, c, TILES[c.hue]!, shade(TILES[c.hue]!, -0.3));
  },
  under(w, c) {
    underside(w, c, { mat: Mat.wood, color: 0x5a4636, beam: 0x3e3028, light: 0xffb050 });
    if (c.below === 'sea') return;
    const { hx, hz } = centreFrame(w, c.foot, c.y);
    for (const s of [-0.5, 0.5]) lantern(w, s * hx, -0.32, (s * hz) / 2, 0.24, 0.55, 0xff6a34, 4);
  },
  deck: (w, c) => standardDeck(w, c, { color: 0x7d7468, streetColor: 0x57504a, street: Mat.paving, lampPost: stoneLantern, kerb: 0x7c756c, light: 0xffb36b, lamp: 0xffa860, railing: 0x5a4436, leaf: 0x6f9a52 }),
  quay: (w, c) => standardQuay(w, c, { wall: 0x5f5a54, coping: 0x7c756c, light: 0xffb36b }),
};
