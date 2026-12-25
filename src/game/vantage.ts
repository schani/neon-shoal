import { blocked, CELL, type Formation, type FormationKind, groundAt, levelTop, type Town } from '../model';

export interface Spot {
  x: number;
  y: number;
  z: number;
  /** 0 looks along -z. */
  yaw: number;
}

type Point = { x: number; z: number };
/** A trader and the way they face. */
type Stall = Point & { yaw: number };

/** How much a formation is worth standing in, and looking at. */
const CHARM: Partial<Record<FormationKind, number>> = {
  nightmarket: 5,
  canyon: 4,
  arch: 3.5,
  commons: 4,
  courtyard: 1.5,
  pier: 1.5,
  lagoon: 3,
  crown: 2.5,
  orbital: 4,
  skybridge: 2,
  monolith: 2,
};

/** A deck near (x, z) from which there is something to see, and which way to face; the lowest roof if every deck is built over. Null in open sea. `stalls` are kept out of the way. */
export function vantage(town: Town, formations: readonly Formation[], x: number, z: number, stalls: readonly Stall[] = []): Spot | null {
  const { grid } = town;
  const charm = new Float32Array(grid.cellCount);
  for (const f of formations) if (f.level === 0) for (const c of f.cells) charm[c]! += CHARM[f.kind] ?? 0;
  const tops = Array.from({ length: grid.cellCount }, (_, c) => town.top(c));
  const floor = Math.min(...tops.filter((l) => l >= 0));
  const decks: { cell: number; score: number }[] = [];
  for (let c = 0; c < grid.cellCount; c++) {
    if (tops[c] !== floor) continue;
    let room = 0;
    for (let k = 0; k < 4; k++) if (tops[town.neighbor(c, k)] === floor) room++;
    const away = Math.hypot(grid.centers[c * 2]! - x, grid.centers[c * 2 + 1]! - z);
    decks.push({ cell: c, score: charm[c]! + room * 0.7 - away / 12 });
  }
  decks.sort((a, b) => b.score - a.score);
  const y = levelTop(floor);
  const planted = new Set(formations.filter((f) => f.kind === 'courtyard' || f.kind === 'commons').flatMap((f) => Array.from(f.cells)));
  let best: Spot | null = null;
  let top = -Infinity;
  for (const d of decks.slice(0, 14)) {
    const cx = grid.centers[d.cell * 2]!;
    const cz = grid.centers[d.cell * 2 + 1]!;
    const near = stalls.filter((s) => Math.hypot(s.x - cx, s.z - cz) < 10);
    const middle = stepAway(town, near, cx, y, cz);
    for (let i = 0; i < 24; i++) {
      const yaw = (i / 24) * Math.PI * 2;
      const at = planted.has(d.cell) ? backUp(town, middle.x, y, middle.z, yaw) : middle;
      const score = d.score + outlook(town, formations, at.x, at.z, -Math.sin(yaw), -Math.cos(yaw)) - crowding(near, at, yaw);
      if (score > top) {
        top = score;
        best = { ...at, y, yaw };
      }
    }
  }
  return best;
}

/** Out from behind the counters. */
function stepAway(town: Town, stalls: readonly Stall[], x: number, y: number, z: number): Point {
  for (const s of stalls) {
    const d = Math.hypot(x - s.x, z - s.z);
    if (d >= 3 || d < 0.1) continue;
    const nx = s.x + ((x - s.x) / d) * 3;
    const nz = s.z + ((z - s.z) / d) * 3;
    if (groundAt(town, nx, nz, y) === y && !blocked(town, nx, nz, y)) [x, z] = [nx, nz];
  }
  return { x, z };
}

/** How much stalls close by fill the view, or have us on the wrong side of the counter. */
function crowding(stalls: readonly Stall[], at: Point, yaw: number): number {
  let sum = 0;
  for (const s of stalls) {
    const d = Math.hypot(s.x - at.x, s.z - at.z);
    const ahead = ((s.x - at.x) * -Math.sin(yaw) + (s.z - at.z) * -Math.cos(yaw)) / Math.max(d, 0.1);
    const behind = (at.x - s.x) * -Math.sin(s.yaw) + (at.z - s.z) * -Math.cos(s.yaw) < 0;
    if (d < 2.6 || (behind && d < 5)) sum += 8;
    else if (d < 8 && ahead > 0.75) sum += (8 - d) * 1.5;
  }
  return sum;
}

/** Step back from the middle of a deck, where a tree may stand, as far as there is floor. */
function backUp(town: Town, x: number, y: number, z: number, yaw: number): Point {
  let d = 0;
  while (d < 2.4) {
    const nx = x + Math.sin(yaw) * (d + 1);
    const nz = z + Math.cos(yaw) * (d + 1);
    if (groundAt(town, nx, nz, y) !== y || blocked(town, nx, nz, y)) break;
    d += 0.3;
  }
  return { x: x + Math.sin(yaw) * d, z: z + Math.cos(yaw) * d };
}

/** How good a direction looks from the street: some depth, something tall at the end, sights along the way. */
function outlook(town: Town, formations: readonly Formation[], x: number, z: number, dx: number, dz: number): number {
  let free = 60;
  let height = 0;
  for (let t = CELL / 2; t < 60; t += CELL / 2) {
    const c = town.grid.cellAt(x + dx * t, z + dz * t);
    if (c >= 0 && town.has(c, 1)) {
      free = t;
      height = town.top(c);
      break;
    }
  }
  let score = free < 7 ? -4 : Math.min(free, 30) / 10 + (free < 60 ? Math.min(height, 14) / 6 : 0);
  for (const f of formations) {
    const fx = f.x - x;
    const fz = f.z - z;
    const d = Math.hypot(fx, fz);
    if (d < 5 || d > 70 || (fx * dx + fz * dz) / d < 0.94) continue;
    if (f.level <= 0 && d > free + f.radius) continue;
    score += ((CHARM[f.kind] ?? 1) * 6) / (d + 8);
  }
  return score;
}
