import type { WallCtx } from '../../context';
import { outline, plan, type Rules, type Slice } from '../../plan';
import { clearBehind, oneEscape } from '../common/escape';
import { tiered } from '../common/tiers';
import type { Piece } from '../common/variety';
import { type Kind, type Lot, lotOf } from './house';
import { HOUSE_RULES, type Light } from './rules';
import { TOWER_RULES } from './towers';

const RULES: Record<Kind, Rules<Light>> = { ...HOUSE_RULES, ...TOWER_RULES };

export function storey(c: WallCtx, lot: Lot): Slice<Light> {
  const s = plan(tiered(c, lot), RULES[lot.kind]);
  oneEscape(c, s);
  for (const g of s.features) if (g.what === 'escape') clearBehind(s, g);
  // Meters stay within reach of whoever reads them.
  if (c.level > 3) for (const o of s.openings) o.acts = o.acts.filter((a) => a.what !== 'meters');
  return s;
}

export const layout = (c: WallCtx): readonly Piece[] => outline(storey(c, lotOf(c)));
