import type { Town } from '../model';

/** Platforms of a street that a town could lay out over the sea, one after the other from its shore: up to `most`, the longest that can be seen whole. `at` is a cell's place on the screen, null out of sight. */
export function lane(town: Town, most: number, at: (cell: number) => { x: number; y: number } | null): number[] {
  const { neighbors, neighborEdges, cellCount } = town.grid;
  let best: number[] = [];
  let top = 0;
  for (let c = 0; c < cellCount; c++) {
    if (town.top(c) !== 0) continue;
    const from = at(c);
    if (!from) continue;
    for (let k = 0; k < 4; k++) {
      const run: number[] = [];
      let score = 0;
      for (let [here, edge] = [c, k]; run.length < most; ) {
        const next = neighbors[here * 4 + edge]!;
        const p = next < 0 || town.top(next) >= 0 ? null : at(next);
        if (!p) break;
        edge = (neighborEdges[here * 4 + edge]! + 2) % 4;
        run.push((here = next));
        score = run.length + Math.hypot(p.x - from.x, p.y - from.y) / 3;
      }
      if (score > top) [top, best] = [score, run];
    }
  }
  return best;
}
