import type { Town } from '../../model';

const ASKED = ['get', 'has', 'top', 'below'] as const;
/** More than levels asked for, those just beyond the ends included. */
const SPAN = 64;

/** The town as one set-piece sees it: `changed` tells whether it would now be told anything else than when it was drawn. */
export interface Sight {
  town: Town;
  changed(): boolean;
}

export function sightOf(town: Town): Sight {
  const told = new Map<number, number>();
  const ask = (i: number, cell: number, level: number): number => Number(town[ASKED[i]!](cell, level));
  const noted = (i: number, cell: number, level = 0): number => {
    const answer = ask(i, cell, level);
    told.set(((cell + 1) * SPAN + level + 1) * ASKED.length + i, answer);
    return answer;
  };
  const view = Object.create(town) as Town;
  view.get = (c, l) => noted(0, c, l);
  view.has = (c, l) => noted(1, c, l) > 0;
  view.top = (c) => noted(2, c);
  view.below = (c, l) => noted(3, c, l);
  return {
    town: view,
    changed: () => [...told].some(([q, answer]) => {
      const at = Math.floor(q / ASKED.length);
      return ask(q % ASKED.length, Math.floor(at / SPAN) - 1, (at % SPAN) - 1) !== answer;
    }),
  };
}
