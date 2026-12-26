import { type Nav, type NodeId, nodeCell, type Town } from '../../model';

/** People in the streets at the busiest hour by the number of rooms above the decks. */
const OUT = [[0, 3], [10, 12], [40, 60], [100, 200], [300, 700], [600, 1450], [1000, 3100]] as const;
/** Share of them who are still out, by hour. */
const HOURS = [[0, 0.6], [3, 0.12], [5, 0.15], [8, 0.7], [12, 0.8], [16, 0.75], [20, 1], [22, 1], [24, 0.6]] as const;
/** Streets without a house near for each who has work there, and how many of these there are at least and at most. */
const DOCK = 11;
const HANDS = [3, 24] as const;
/** Metres from the nearest house along the decks where it gets lonely, and where hardly anybody comes. */
const NEAR = 5;
const FAR = 25;
/** Rooms within that distance that make a street as busy as any, those next to it counting most. */
const AMONG = 16;

/** Straight from one entry to the next, and on in the same way after the last. */
function read(table: readonly (readonly [number, number])[], x: number): number {
  const k = table.slice(1, -1).filter(([a]) => x > a).length;
  const [[a, va], [b, vb]] = [table[k]!, table[k + 1]!];
  return va + ((vb - va) * (x - a)) / (b - a);
}

export const abroad = (houses: number): number => read(OUT, houses);
export const hourShare = (hour: number): number => read(HOURS, hour);
/** Dockers, anglers and those who mend nets. */
export const hands = (docks: number, houses: number): number => Math.min(HANDS[1], Math.max(houses ? 0 : HANDS[0], Math.round(docks / DOCK)));

/** How much goes on around each node, from 0 on a deck far from any house to 1; 1 above the decks. */
export function bustling(town: Town, { links }: Nav, streets: readonly NodeId[]): Float32Array {
  const { cellCount, centers } = town.grid;
  const out = new Float32Array(town.rooms.length).fill(1);
  const away = new Map<NodeId, number>();
  const queue = streets.filter((n) => [0, 1, 2, 3].some((k) => town.has(town.neighbor(nodeCell(n), k), 1)));
  for (const n of queue) away.set(n, 0);
  const metres = (a: number, b: number): number => Math.hypot(centers[a * 2]! - centers[b * 2]!, centers[a * 2 + 1]! - centers[b * 2 + 1]!);
  for (const n of queue)
    for (let k = 0; k < 4; k++) {
      const m = links[n * 4 + k]!;
      if (m < 0) continue;
      const d = away.get(n)! + metres(nodeCell(n), nodeCell(m));
      if (d >= FAR || d >= (away.get(m) ?? FAR)) continue;
      away.set(m, d);
      queue.push(m);
    }
  const built = [...Array(cellCount).keys()].filter((c) => town.has(c, 1));
  for (const n of streets) {
    const t = Math.max(0, Math.min(1, (FAR - (away.get(n) ?? FAR)) / (FAR - NEAR)));
    const rooms = t && built.reduce((sum, c) => sum + town.top(c) * Math.max(0, 1 - metres(c, nodeCell(n)) / FAR), 0);
    out[n] = t * t * (3 - 2 * t) * Math.min(1, rooms / AMONG);
  }
  return out;
}
