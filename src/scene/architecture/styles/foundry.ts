import { isTank, tankWall } from '../parts/foundry/tank';
import { deck, quay, under } from '../parts/foundry/ground';
import { roof } from '../parts/foundry/roofs';
import { shed } from '../parts/foundry/shed';
import { beginRoom, panelAt } from '../parts/spire/outline';
import type { StyleBuilder } from '../context';

/** Heavy industry: corrugated halls under one running roof, silos where a column stands alone, fire at street level. */
export const foundry: StyleBuilder = {
  pitch: 1.4,
  wall(w, c) {
    beginRoom(c.foot);
    if (isTank(c, c.level)) tankWall(w, c);
    else shed(w, c, panelAt(c.town, c.cell, c.level, c.wall.edge));
  },
  roof(w, c) {
    beginRoom(c.foot);
    roof(w, c);
  },
  under,
  deck,
  quay,
};
