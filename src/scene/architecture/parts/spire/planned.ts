import type { WallCtx } from '../../context';
import { type Feature, type Opening, plan, type Rect, type Rules, type Slice } from '../../plan';
import type { Piece } from '../common/variety';
import type { Panel } from './outline';

/** Something on a wall, counted from the left. Where it comes straight from the façade plan: the opening, or the part of the wall that stands out or lies back. */
export interface Planned<K extends string> extends Piece {
  i: number;
  o?: Opening<K>;
  part?: Feature<K>;
}

/**
 * The part of a building's façade plan that this wall shows, in the metres of its panel: they begin elsewhere where a storey lies
 * back. `up` and `down`: the storey above or below is drawn from the same plan, so that openings may run on into it.
 */
export function planned<K extends string>(c: WallCtx, p: Panel, rules: Rules<K>, up: boolean, down: boolean): Slice<K> {
  const s = plan(c, rules);
  for (const o of [...s.openings, ...s.features]) Object.assign(o.on, { u: o.on.u && up, d: o.on.d && down });
  const dx = (p.lx - c.wall.lx) * p.rx + (p.lz - c.wall.lz) * p.rz;
  if (Math.abs(dx) < 1e-3) return s;
  const at = <T extends Pick<Rect, 'x0' | 'x1'>>(r: T): T => ({ ...r, x0: r.x0 - dx, x1: r.x1 - dx });
  return {
    ...s,
    u: s.u + dx,
    openings: s.openings.map((o): Opening<K> => ({ ...at(o), whole: at(o.whole), acts: o.acts.map((a) => ({ ...a, at: a.at && at(a.at) })) })),
    features: s.features.map((f) => ({ ...at(f), whole: at(f.whole) })),
    marks: s.marks.map((m) => ({ ...m, at: at(m.at), whole: at(m.whole) })),
  };
}

export const rect = ({ x0, y0, x1, y1 }: Rect): Rect => ({ x0, y0, x1, y1 });

/** One thing over several storeys is not a repetition: each shows another part of it. */
export function entire<T extends Planned<string>>(q: T): T {
  const all = q.o ?? q.part;
  return all && (all.on.u || all.on.d) ? { ...q, y0: all.whole.y0, y1: all.whole.y1 } : q;
}

/** One of a few things that take turns from floor to floor. */
export const turn = <T>(c: WallCtx, all: readonly T[]): T => all[(c.level + Math.floor(c.frnd(c.wall.edge, 702) * all.length)) % all.length]!;

/**
 * The openings that show between x0 and x1 with what `name` says has become of them. Where all that sets this storey apart from
 * its neighbours lies beyond, something happened here as well: one of `later`, which the plan does not know, in turn from floor to floor.
 */
export function shown<K extends string>({ c, openings }: Slice<K>, x0: number, x1: number, least: number, name: (o: Opening<K>) => string, later: readonly string[]): Planned<K>[] {
  const out = openings.flatMap((o): Planned<K>[] => {
    const [a, b] = [Math.max(o.x0, x0), Math.min(o.x1, x1)];
    return b - a < (o.on.l || o.on.r ? 0.04 : Math.min(least, o.x1 - o.x0)) ? [] : [{ what: name(o), i: 0, o, x0: a, x1: b, y0: o.y0, y1: o.y1 }];
  });
  out.forEach((q, i) => (q.i = i));
  const plain = ({ what, o }: Planned<K>) => !o!.on.u && !o!.on.d && !o!.acts.some((a) => a.at) && what === name({ ...o!, acts: [] });
  if (out.length && out.every(plain)) {
    const widest = out.reduce((p, q) => (q.x1 - q.x0 > (p.x1 - p.x0) * (0.6 + c.frnd(c.wall.edge, 703 + c.level)) ? q : p));
    widest.what = turn(c, later);
  }
  return out;
}
