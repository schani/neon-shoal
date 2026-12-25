import type { MeshWriter } from '../../../../engine';
import type { WallCtx } from '../../context';
import { fitting } from './fittings';
import { type Bay, bay, hall, type Make, type Part } from './halls';
import { floor, spacious } from './plant';
import { cabin, clear, fixture, fixtures } from './services';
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
  if (openStorey(c.town, c.cell, c.level) && spacious(f)) return { make: floor, parts: floor.plan(f), fixed: fixtures(f).filter((o) => o.what === 'duct' || o.what === 'risers') };
  const make = (s.clad === 'own' && MAKES[shop.works]) || hall;
  const box = cabin(f);
  const parts = make.plan(f).filter((o) => o.i < 0 || !box || o.x1 < box.x0 - 0.1 || o.x0 > box.x1 + 0.1);
  if (!f.street && !box && !parts.some((o) => o.i >= 0)) parts.push(...fitting(f, ...clear(f)));
  return { make, parts, fixed: fixtures(f) };
}

export function layout(c: WallCtx): readonly Part[] {
  if (isTank(c.town, c.cell, c.level)) return frame(c);
  const { parts, fixed } = elevation(bay(c));
  return [...parts, ...fixed];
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
