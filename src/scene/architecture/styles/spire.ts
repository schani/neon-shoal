import type { StyleBuilder } from '../context';
import { SCHEMES } from '../parts/spire/design';
import { towerKey } from '../parts/spire/form';
import { deck, quay } from '../parts/spire/ground';
import { body, dark } from '../parts/spire/look';
import { beginRoom, lintel, seam } from '../parts/spire/outline';
import { roof, under } from '../parts/spire/roof';
import { front } from '../parts/spire/shaft';
import { elevation, storey } from '../parts/spire/storey';

/** Corporate towers of eight makes: a base, zones of floors parted by machine floors and sky lobbies, a cap. */
export const spire: StyleBuilder = {
  key: towerKey,
  seals: true,
  families: SCHEMES.length,
  layout(c) {
    beginRoom(c.foot);
    const { bays, added } = elevation(front(c));
    // One thing over several storeys is not a repetition: each shows another part of it.
    return [...bays.map((q) => (q.o?.on.u || q.o?.on.d ? { ...q, y0: q.o.whole.y0, y1: q.o.whole.y1 } : q)), ...added];
  },
  wall(w, c) {
    beginRoom(c.foot);
    const { town, cell, level } = c;
    const f = front(c);
    const { p, k } = f;
    w.frame(p.lx, c.wall.y0, p.lz, p.rx, p.rz);
    seam(w, town, cell, level, c.wall.edge, c.wall.y0, p, () => body(w, k), () => dark(w));
    lintel(w, town, cell, level, c.wall.edge, c.wall.y1, p, () => dark(w));
    storey(w, f);
  },
  roof(w, c) {
    beginRoom(c.foot);
    roof(w, c);
  },
  under(w, c) {
    beginRoom(c.foot);
    under(w, c);
  },
  deck,
  quay,
};
