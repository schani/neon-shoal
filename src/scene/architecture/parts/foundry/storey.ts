import type { MeshWriter } from '../../../../engine';
import type { WallCtx } from '../../context';
import { fitting } from './fittings';
import { type Bay, bay, hall, type Make, type Part } from './halls';
import { floor, spacious } from './plant';
import { entire } from '../spire/planned';
import { clear, CLIMBS, fixture, fixtures } from './services';
import { grid, plate, silo } from './shells';
import { frame, tankWall } from './tanks';
import { isTank, openStorey, type Works } from './works';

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
  if (!f.street && !parts.some((o) => o.i >= 0) && !fixed.some((o) => o.what === 'cabin')) parts.push(...fitting(f, ...clear(f)));
  return { make, parts, fixed };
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
