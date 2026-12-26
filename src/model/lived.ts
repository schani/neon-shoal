import { LEVELS } from './dims';
import type { Grid } from './grid';
import type { Town } from './town';

/** Metres from which a house counts, and along the platforms how far its people go. */
const REACH = 28;
const WALK = 39;
/** Storeys of a house that count, and how many next door make a street like any other. */
const STOREYS = 4;
const STREET = 12;
/** A platform of so few cells, and how lively that is: whoever settles here lands on it. */
const STAGE = 6;
const LANDING = 0.34;

const nearCache = new WeakMap<Grid, readonly (readonly [Int32Array, Float32Array])[]>();
/** Per cell those within reach, itself included, and what a house here counts there. */
function reached(grid: Grid): readonly (readonly [Int32Array, Float32Array])[] {
  let near = nearCache.get(grid);
  if (!near) {
    const { centers, cellCount } = grid;
    near = Array.from({ length: cellCount }, (_, a) => {
      const [cells, share]: [number[], number[]] = [[], []];
      for (let b = 0; b < cellCount; b++) {
        const far = Math.hypot(centers[b * 2]! - centers[a * 2]!, centers[b * 2 + 1]! - centers[a * 2 + 1]!) / REACH;
        if (far < 1) cells.push(b), share.push(1 - far);
      }
      return [Int32Array.from(cells), Float32Array.from(share)] as const;
    });
    nearCache.set(grid, near);
  }
  return near;
}

/** How much of a town there is around each platform cell: 0 where nobody lives near on the same platform, 1 on a street among houses. */
export function lived(town: Town): Float32Array {
  const { grid, rooms } = town;
  const { cellCount, centers, neighbors } = grid;
  const out = new Float32Array(cellCount);
  const walk = new Float32Array(cellCount).fill(Infinity);
  const near = reached(grid);
  const queue: number[] = [];
  for (let c = 0; c < cellCount; c++) {
    if (!rooms[c * LEVELS]) continue;
    let storeys = 0;
    for (let l = 1; l < LEVELS && storeys < STOREYS; l++) if (rooms[c * LEVELS + l]) storeys++;
    if (!storeys) continue;
    walk[c] = 0;
    queue.push(c);
    const [cells, share] = near[c]!;
    for (let i = 0; i < cells.length; i++) out[cells[i]!]! += storeys * share[i]!;
  }
  for (const c of queue)
    for (let k = 0; k < 4; k++) {
      const n = neighbors[c * 4 + k]!;
      if (n < 0 || !rooms[n * LEVELS]) continue;
      const far = walk[c]! + Math.hypot(centers[n * 2]! - centers[c * 2]!, centers[n * 2 + 1]! - centers[c * 2 + 1]!);
      if (far > WALK || far >= walk[n]!) continue;
      walk[n] = far;
      queue.push(n);
    }
  const seen = new Uint8Array(cellCount);
  for (let c = 0; c < cellCount; c++) {
    if (!rooms[c * LEVELS] || walk[c]! < Infinity) {
      out[c] = rooms[c * LEVELS] ? Math.sqrt(Math.min(1, out[c]! / STREET)) * Math.min(1, 3 - (3 * walk[c]!) / WALK) : 0;
      continue;
    }
    if (seen[c]) continue;
    const platform = [c];
    seen[c] = 1;
    let bare = true;
    for (const p of platform)
      for (let k = 0; k < 4; k++) {
        const n = neighbors[p * 4 + k]!;
        if (n < 0 || !rooms[n * LEVELS]) continue;
        if (walk[n]! < Infinity) bare = false;
        else if (!seen[n]) seen[n] = 1, platform.push(n);
      }
    for (const p of platform) out[p] = bare && platform.length <= STAGE ? LANDING : 0;
  }
  return out;
}
