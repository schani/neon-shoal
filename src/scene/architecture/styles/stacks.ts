import { Mat } from '../../../engine';
import type { StyleBuilder } from '../context';
import { cable, ceilingLamp, centreFrame, shade, streetDeck, standardQuay, underside } from '../parts/common';
import { stacksRoof } from '../parts/stacks/roof';
import { stacksWall } from '../parts/stacks/wall';

/** Tenement concrete: caged balconies, drip-stained AC units, a sign for every trade. */
export const stacks: StyleBuilder = {
  wall: stacksWall,
  roof: stacksRoof,
  under(w, c) {
    underside(w, c, { mat: Mat.concrete, color: shade(c.swatch.trim, 0.05), beam: c.swatch.trim, light: 0xdff4ff });
    const { hx, hz } = centreFrame(w, c.foot, c.y);
    ceilingLamp(w, 0, -0.34, 0, Math.min(1.6, hx), c.crnd(800) < 0.5 ? 0xdff4ff : 0xffc890, c.below === 'sea' ? 2.5 : 6);
    w.stream('detail').surface(Mat.plastic, 0x15181a);
    cable(w, [-hx, -0.35, hz * 0.5], [hx, -0.35, hz * 0.3], 0.35, 0.035);
  },
  deck: (w, c) => void streetDeck(w, c),
  quay: (w, c) => standardQuay(w, c),
};
