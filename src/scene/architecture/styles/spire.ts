import { base } from '../parts/spire/base';
import { cap, cradle, crown } from '../parts/spire/crown';
import { tower, towerKey } from '../parts/spire/form';
import { deck, quay } from '../parts/spire/ground';
import { body, dark, lookFor } from '../parts/spire/look';
import { beginRoom, lintel, panelAt, seam } from '../parts/spire/outline';
import { roof, under } from '../parts/spire/roof';
import { plantFloor, skyLobby } from '../parts/spire/floors';
import { front } from '../parts/spire/shaft';
import { shaft } from '../parts/spire/storey';
import type { StyleBuilder } from '../context';

/** Corporate towers of eight makes: a base, zones of floors parted by machine floors and sky lobbies, a cap. */
export const spire: StyleBuilder = {
  key: towerKey,
  seals: true,
  wall(w, c) {
    beginRoom(c.foot);
    const { town, cell, level } = c;
    const t = tower(town, cell, level);
    const k = lookFor(t.design!, cell, level);
    const p = panelAt(town, cell, level, c.wall.edge);
    w.frame(p.lx, c.wall.y0, p.lz, p.rx, p.rz);
    seam(w, town, cell, level, c.wall.edge, c.wall.y0, p, () => body(w, k), () => dark(w));
    lintel(w, town, cell, level, c.wall.edge, c.wall.y1, p, () => dark(w));
    const f = front(c, t, k, p);
    if (t.zone === 'pavilion' || t.zone === 'lobby' || t.zone === 'gallery') base(w, f);
    else if (f.core && t.zone !== 'crown') shaft(w, f);
    else if (t.zone === 'plant') plantFloor(w, f);
    else if (t.zone === 'sky' || t.zone === 'loft') skyLobby(w, f);
    else if (t.zone === 'crown') crown(w, f);
    else shaft(w, f);
    if (t.zone === 'pavilion' && t.above === 0 && !town.has(cell, level + 1)) cap(w, f);
    cradle(w, f);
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
