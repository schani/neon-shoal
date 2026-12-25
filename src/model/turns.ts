import type { Grid } from './grid';

export const TURNS = 256;
/** Metres. */
const APART = 80;
const known = new WeakMap<Grid, Uint8Array>();

/** A number below `TURNS` for every cell that no other cell within 80 m has. What is chosen by it never meets its like. */
export function turnsOf(grid: Grid): Uint8Array {
  const done = known.get(grid);
  if (done) return done;
  const { cellCount, centers } = grid;
  const turns = new Uint8Array(cellCount);
  // From west to east, so that only the last 80 m need looking at.
  const order = Array.from({ length: cellCount }, (_, c) => c).sort((a, b) => centers[a * 2]! - centers[b * 2]! || centers[a * 2 + 1]! - centers[b * 2 + 1]!);
  const taken = new Int32Array(TURNS).fill(-1);
  for (let i = 0; i < cellCount; i++) {
    const [x, z] = [centers[order[i]! * 2]!, centers[order[i]! * 2 + 1]!];
    for (let j = i - 1; j >= 0 && x - centers[order[j]! * 2]! < APART; j--) {
      const o = order[j]!;
      if ((x - centers[o * 2]!) ** 2 + (z - centers[o * 2 + 1]!) ** 2 < APART ** 2) taken[turns[o]!] = i;
    }
    turns[order[i]!] = Math.max(0, taken.findIndex((t) => t !== i));
  }
  known.set(grid, turns);
  return turns;
}
