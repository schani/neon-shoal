import type { Grid } from '../../../model';
import { type Aspect, type Building, zoneOf } from '../parts/common/variety';
import { lerp } from './facade';
import type { Range } from './rules';
import { runOf } from './run';

/** One way in which the storeys of a building do not stand above each other. */
export interface MassingRule {
  /**
   * jetty: everything from a storey up stands out, over the pavement. steps: it stands out further with every zone.
   * bulge: one zone stands out or lies back. setback: the top lies back.
   */
  what: 'jetty' | 'steps' | 'bulge' | 'setback';
  chance: number;
  on?: readonly Aspect[];
  /** Metres outwards, for steps each time. */
  by: Range;
  /** Storeys above the ground floor where it begins, for a jetty. */
  from?: Range;
}

/** Furthest back and out a wall can stand. */
const LIMITS: Range = [-0.9, 1.2];

/**
 * How far the walls of a building stand out of its lot, in metres, for `StyleBuilder.massing`. The same over the whole width of a
 * façade and from the bottom up whatever is added on top; `Architecture` closes undersides, tops and flanks, and leaves a wall in
 * its place where there is a roof to step out on or no room.
 */
export function massOf(rules: readonly MassingRule[], grid: Grid, b: Building, cell: number, edge: number, level: number): number {
  const run = runOf(grid, cell, edge);
  const aspect = b.aspects[edge]!;
  let sum = 0;
  rules.forEach((m, i) => {
    const r = (salt: number) => b.rnd(700 + (run.id % 61) * 40 + i * 4 + salt);
    if ((m.on && !m.on.includes(aspect)) || r(0) >= m.chance) return;
    const by = lerp(m.by, r(1));
    const zone = zoneOf(b, level);
    if (m.what === 'jetty') sum += level > b.from + Math.floor(lerp(m.from ?? [0, 2.99], r(2))) ? by : 0;
    else if (m.what === 'setback') sum += zone.kind === 'top' ? by : 0;
    else if (m.what === 'steps') sum += zone.kind === 'base' ? 0 : by * Math.min(zone.index, 4);
    else sum += zone.kind === 'middle' && zone.index === 1 + Math.floor(r(2) * 3) ? by : 0;
  });
  return Math.max(LIMITS[0], Math.min(LIMITS[1], sum));
}
