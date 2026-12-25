import { deck, quay, under } from '../parts/foundry/ground';
import { bay, hall } from '../parts/foundry/halls';
import { isTank, openBay, openStorey, tankWall } from '../parts/foundry/plant';
import { RIDGE, roof } from '../parts/foundry/roofs';
import { beginRoom, panelAt } from '../parts/spire/outline';
import type { StyleBuilder } from '../context';

/** Heavy industry at night: sheeted halls under one running saw-tooth, open floors of machinery, vessels where a column stands alone. */
export const foundry: StyleBuilder = {
  pitch: RIDGE,
  wall(w, c) {
    beginRoom(c.foot);
    const { town, cell, level } = c;
    if (isTank(town, cell, level)) {
      tankWall(w, c);
      return;
    }
    const f = bay(c, panelAt(town, cell, level, c.wall.edge));
    if (openStorey(town, cell, level)) openBay(w, f);
    else hall(w, f);
  },
  roof(w, c) {
    beginRoom(c.foot);
    roof(w, c);
  },
  under,
  deck,
  quay,
};
