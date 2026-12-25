import { Mat } from '../../../engine';
import type { StyleBuilder } from '../context';
import { centreFrame, lantern, shade, streetDeck, standardQuay, underside } from '../parts/common';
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
    underside(w, c, { mat: Mat.wood, color: 0x5a4636, beam: 0x3e3028 });
    if (c.below === 'sea') return;
    const { hx, hz } = centreFrame(w, c.foot, c.y);
    for (const s of [-0.5, 0.5]) lantern(w, s * hx, -0.32, (s * hz) / 2, 0.24, 0.55, 0xff6a34, 4);
  },
  deck: (w, c) => void streetDeck(w, c),
  quay: (w, c) => standardQuay(w, c, { builds: ['granite', 'timber', 'granite'], wall: 0x6f6a62, coping: 0x7c756c }),
};
