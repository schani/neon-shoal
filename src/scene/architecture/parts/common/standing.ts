import type { WallCtx } from '../../context';
import type { Feature } from '../../plan';
import { clearSpan } from './shapes';

/**
 * Whether something `reach` metres in front of the wall has air to stand in. What `runs` on from cell to cell is cut to what is
 * free, everything else is there whole or not at all.
 */
export function stands(c: WallCtx, f: Feature, reach: number, runs: boolean): boolean {
  const air = Math.min(c.opposite, f.on.l ? c.beside[0]!.opposite : 99, f.on.r ? c.beside[1]!.opposite : 99);
  if (c.rise > 0 || c.level < 2 || c.wall.walkOut || air < reach + 2.6) return false;
  const [lo, hi] = clearSpan(c, reach, 0.08);
  if (!runs) return f.x0 >= lo && f.x1 <= hi;
  if (!f.on.l) f.x0 = Math.max(lo, f.x0);
  if (!f.on.r) f.x1 = Math.min(hi, f.x1);
  return f.x1 - f.x0 > (f.on.l || f.on.r ? 0.3 : 1.2);
}
