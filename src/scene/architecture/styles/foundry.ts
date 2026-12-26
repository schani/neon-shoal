import { deck, quay, under } from '../parts/foundry/ground';
import { hallPitch, roof } from '../parts/foundry/roofs';
import { layout, wall } from '../parts/foundry/storey';
import { machinesOf, WORKS, worksKey } from '../parts/foundry/works';
import { beginRoom } from '../parts/spire/outline';
import type { StyleBuilder } from '../context';

/** Heavy industry at night: halls of eight makes under saw-tooth roofs, open floors of machinery, vessels where a column stands alone. */
export const foundry: StyleBuilder = {
  pitch: hallPitch,
  key: worksKey,
  machines: machinesOf,
  families: WORKS.length,
  layout(c) {
    beginRoom(c.foot);
    return layout(c);
  },
  wall(w, c) {
    beginRoom(c.foot);
    wall(w, c);
  },
  roof(w, c) {
    beginRoom(c.foot);
    roof(w, c);
  },
  under,
  deck,
  quay,
};
