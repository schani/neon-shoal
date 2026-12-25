import type { Beside, WallCtx } from '../../context';
import { type Building, type Choices, choose } from './variety';

/** One of the houses that were built on top of each other in a building. */
export interface Tier<K> {
  kind: K;
  /** 0 is the original. */
  era: number;
  from: number;
  to: number;
  /** Stable 0..1 values. */
  rnd(salt: number): number;
}

/** The house a storey belongs to: the first is of `kind`, later ones are `added`, each as many storeys high as `height` says. */
export function tierOf<K>(b: Building, level: number, kind: K, added: Choices<K>, height: (kind: K, era: number, r: number) => number): Tier<K> {
  let [era, from] = [0, b.from];
  let run = height(kind, 0, b.rnd(60));
  // What is left above has to be worth calling a house.
  while (level >= from + run && b.to > from + run) {
    from += run;
    era++;
    kind = choose(added, b.rnd(60 + era * 2), kind);
    run = height(kind, era, b.rnd(61 + era * 2));
  }
  return { kind, era, from, to: b.to > from + run ? from + run - 1 : b.to, rnd: (salt) => b.rnd(1000 + era * 1000 + salt) };
}

/** A wall as if its house stood alone, for planning it by itself. */
export function tiered(c: WallCtx, { era, from, to, rnd }: Tier<unknown>): WallCtx {
  const { building: b } = c;
  const own = (n: Beside | null) => (n && n.from === b.from && n.to === b.to ? { ...n, from, to } : null);
  return { ...c, building: { ...b, id: b.id * 8 + Math.min(era, 7), from, to, rnd }, beside: [own(c.beside[0]), own(c.beside[1])] };
}
