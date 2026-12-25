import { facade, lookFor, shaft } from '../parts/spire/facade';
import { tower, towerKey } from '../parts/spire/form';
import { deck, quay } from '../parts/spire/ground';
import { dark, stone } from '../parts/spire/look';
import { beginRoom, lintel, panelAt, seam } from '../parts/spire/outline';
import { cradle, crown, gallery, lobby, pavilion, sky } from '../parts/spire/storeys';
import { roof, under } from '../parts/spire/tops';
import type { StyleBuilder } from '../context';

const STOREYS = { pavilion, lobby, gallery, shaft, sky, crown };

/** Corporate arcology: curtain walls that step in with height, garden storeys, a crown of light. */
export const spire: StyleBuilder = {
  key: towerKey,
  seals: true,
  wall(w, c) {
    beginRoom(c.foot);
    const { town, cell, level } = c;
    const t = tower(town, cell, level);
    const k = lookFor(c);
    const p = panelAt(town, cell, level, c.wall.edge);
    w.frame(p.lx, c.wall.y0, p.lz, p.rx, p.rz);
    seam(w, town, cell, level, c.wall.edge, c.wall.y0, p, () => stone(w, k), () => dark(w));
    lintel(w, town, cell, level, c.wall.edge, c.wall.y1, p, () => dark(w));
    const f = facade(c, t, k, p);
    STOREYS[t.zone](w, f);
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
