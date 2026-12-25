import type { Model } from './assets';

/** What flies through exhaust and rain, in the order of its place on the page of dirt. */
export const GRIMY: readonly Model[] = ['sedan', 'taxi', 'police', 'van', 'bus', 'lifter'];
/** Pixels a side. */
export const PAGE = 2048;
/** Of one vehicle: its side over the whole width, below it the top and the tail. */
export const BLOCK = { width: 1024, height: 680, side: 340, top: 684 } as const;

type Cell = readonly [x: number, y: number, width: number, height: number];
export function cellsOf(name: Model): { side: Cell; top: Cell; tail: Cell } {
  const at = GRIMY.indexOf(name);
  const [x, y] = [(at % 2) * BLOCK.width, Math.floor(at / 2) * BLOCK.height];
  const low = BLOCK.height - BLOCK.side;
  return { side: [x, y, BLOCK.width, BLOCK.side], top: [x, y + BLOCK.side, BLOCK.top, low], tail: [x + BLOCK.top, y + BLOCK.side, BLOCK.width - BLOCK.top, low] };
}
