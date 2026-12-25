import type { WallCtx } from '../../context';
import { type Opening, plan, type Rules, type Slice } from '../../plan';
import type { Panel } from './outline';

interface Span {
  x0: number;
  x1: number;
}

/** The part of a building's façade plan that this wall shows, in the metres of its panel: they begin elsewhere where a storey lies back. */
export function planned<K extends string>(c: WallCtx, p: Panel, rules: Rules<K>): Slice<K> {
  const s = plan(c, rules);
  const dx = (p.lx - c.wall.lx) * p.rx + (p.lz - c.wall.lz) * p.rz;
  if (Math.abs(dx) < 1e-3) return s;
  const at = <T extends Span>(r: T): T => ({ ...r, x0: r.x0 - dx, x1: r.x1 - dx });
  return {
    ...s,
    u: s.u + dx,
    openings: s.openings.map((o): Opening<K> => ({ ...at(o), whole: at(o.whole), acts: o.acts.map((a) => ({ ...a, at: a.at && at(a.at) })) })),
    features: s.features.map((f) => ({ ...at(f), whole: at(f.whole) })),
    marks: s.marks.map((m) => ({ ...m, at: at(m.at), whole: at(m.whole) })),
  };
}
