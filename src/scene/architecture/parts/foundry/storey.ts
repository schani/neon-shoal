import type { MeshWriter } from '../../../../engine';
import type { WallCtx } from '../../context';
import { FITTING, fitting } from './fittings';
import { type Bay, bay, hall, type Make, type Part } from './halls';
import { floor, spacious } from './plant';
import { entire } from '../spire/planned';
import { OUTLETS } from './rules';
import { clear, CLIMBS, fixture, fixtures } from './services';
import { grid, plate, silo } from './shells';
import { frame, tankWall } from './tanks';
import { isTank, openStorey, type Works } from './works';
import { pane } from './yard';

const MAKES: Partial<Record<Works, Make>> = { silo, grid, plate };

/** All that will be built: openings or machines, and what is fixed before them. */
interface Elevation {
  make: Make;
  parts: readonly Part[];
  fixed: readonly Part[];
}

function elevation(f: Bay): Elevation {
  const { c, s, shop } = f;
  // Between two walls that come forward there is no room for a floor of machines.
  if (openStorey(c.town, c.cell, c.level) && spacious(f)) return { make: floor, parts: floor.plan(f), fixed: fixtures(f).filter((o) => CLIMBS.includes(o.what)) };
  const make = (s.clad === 'own' && MAKES[shop.works]) || hall;
  const parts = make.plan(f);
  const fixed = fixtures(f);
  if ((shop.low || f.longest) && ![...parts, ...fixed].some(({ what, o }) => OUTLETS.has(what) && o?.kind !== 'scuttle')) open(f, parts);
  if (!f.street && !parts.some((o) => o.i >= 0) && !fixed.some((o) => o.what === 'cabin')) parts.push(...fitting(f, ...clear(f)));
  return { make, parts, fixed };
}

/** Give a blind wall a window: nobody lives in a box. */
function open(f: Bay, parts: Part[]): void {
  const holes = parts.filter((o) => o.i >= 0 && o.i < FITTING);
  const [q] = [...holes].sort((a, b) => b.x1 - b.x0 - a.x1 + a.x0);
  if (q && q.x1 - q.x0 >= 0.7) {
    q.what = f.own(191) < 0.5 ? 'night' : 'sash';
    return;
  }
  if (q) {
    // A round light makes room for one to look out of.
    const m = Math.max(0.6, Math.min(f.p.w - 0.6, (q.x0 + q.x1) / 2));
    parts[parts.indexOf(q)] = { what: 'sash', i: q.i, x0: m - 0.45, x1: m + 0.45, y0: 1, y1: 2.1 };
    return;
  }
  // Beside what stands out of the wall or lies back.
  let [x0, x1] = clear(f);
  for (const o of parts) if (o.part && o.x0 < x1 && o.x1 > x0) [x0, x1] = o.x0 - x0 > x1 - o.x1 ? [x0, o.x0] : [o.x1, x1];
  parts.push(...pane(f, [x0, x1], 0, f.own));
}

export function layout(c: WallCtx): readonly Part[] {
  if (isTank(c.town, c.cell, c.level)) return frame(c);
  const { parts, fixed } = elevation(bay(c));
  return [...parts.map(entire), ...fixed];
}

export function wall(w: MeshWriter, c: WallCtx): void {
  if (isTank(c.town, c.cell, c.level)) {
    tankWall(w, c);
    return;
  }
  const f = bay(c);
  const { make, parts, fixed } = elevation(f);
  w.frame(f.p.lx, c.wall.y0, f.p.lz, f.p.rx, f.p.rz);
  make.draw(w, f, parts);
  for (const o of fixed) fixture(w, f, o);
}
