import { blocked, type Formation, type FormationKind, groundAt, levelBase, levelTop, type Town } from '../model';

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

/** Metres of free view that are worth having, and how far to look at all. */
const CLEAR = 12;
const FAR = 60;
const EYE = 1.68;
const YAWS = 24;
/** Half the picture, sideways. */
const HALF = 0.6;

/** A deck near (x, z) with an open view of the city, and which way to face; the lowest roof if every deck is built over. Null in open sea. `stalls` are kept out of the way. */
export function vantage(town: Town, formations: readonly Formation[], x: number, z: number, stalls: readonly Stall[] = []): Spot | null {
  const { grid } = town;
  const charm = new Float32Array(grid.cellCount);
  for (const f of formations) if (f.level === 0) for (const c of f.cells) charm[c]! += CHARM[f.kind] ?? 0;
  const planted = new Set(formations.filter((f) => f.kind === 'courtyard' || f.kind === 'commons').flatMap((f) => Array.from(f.cells)));
  const tops = Array.from({ length: grid.cellCount }, (_, c) => town.top(c));
  const floor = Math.min(...tops.filter((l) => l >= 0));
  const y = levelTop(floor);
  const decks: { cell: number; score: number }[] = [];
  for (let c = 0; c < grid.cellCount; c++) {
    if (tops[c] !== floor) continue;
    let room = 0;
    for (let k = 0; k < 4; k++) if (tops[town.neighbor(c, k)] === floor) room++;
    const away = Math.hypot(grid.centers[c * 2]! - x, grid.centers[c * 2 + 1]! - z);
    // A tree grows in the middle of a garden: better to look at it than to stand in it.
    decks.push({ cell: c, score: charm[c]! * (planted.has(c) ? 0.4 : 1) + room * 0.7 - away / 12 });
  }
  decks.sort((a, b) => b.score - a.score);
  // Cheap questions first; only the most promising views are looked at closely.
  const views: { at: Point; yaw: number; reach: number; score: number }[] = [];
  for (const d of decks.slice(0, 24)) {
    const cx = grid.centers[d.cell * 2]!;
    const cz = grid.centers[d.cell * 2 + 1]!;
    const near = stalls.filter((s) => Math.hypot(s.x - cx, s.z - cz) < 12);
    const middle = stepAway(town, near, cx, y, cz);
    const reach = Array.from({ length: YAWS }, (_, i) => sight(town, middle.x, y + EYE, middle.z, (i / YAWS) * Math.PI * 2, 0));
    for (let i = 0; i < YAWS; i++) {
      const yaw = (i / YAWS) * Math.PI * 2;
      const at = planted.has(d.cell) ? backUp(town, middle.x, y, middle.z, yaw) : middle;
      const side = Math.min(reach[(i + 1) % YAWS]!, reach[(i + YAWS - 1) % YAWS]!);
      views.push({ at, yaw, reach: reach[i]!, score: d.score + openness(reach[i]!, side) - railing(town, at, y, yaw) - crowding(near, at, yaw) });
    }
  }
  views.sort((a, b) => b.score - a.score);
  let best: Spot | null = null;
  let top = -Infinity;
  for (const v of views.slice(0, 48)) {
    const score = v.score + outlook(town, formations, v.at, y, v.yaw, v.reach);
    if (score <= top) continue;
    top = score;
    best = { ...v.at, y, yaw: v.yaw };
  }
  return best;
}

/** Metres from an eye to the first wall along yaw and pitch. */
export function sight(town: Town, x: number, eye: number, z: number, yaw: number, pitch: number): number {
  const dx = -Math.sin(yaw) * Math.cos(pitch);
  const dz = -Math.cos(yaw) * Math.cos(pitch);
  for (let t = 0.75; t < FAR; t += 1.25) {
    const cell = town.grid.cellAt(x + dx * t, z + dz * t);
    if (cell < 0) return FAR;
    const y = eye + Math.sin(pitch) * t;
    for (let l = town.top(cell); l >= 0; l--) if (levelTop(l) > y && levelBase(l) <= y && town.has(cell, l)) return t;
  }
  return FAR;
}

/** A wall in the face spoils any place; beyond the clear distance more is only a little better. */
const openness = (ahead: number, side: number): number => (ahead < CLEAR ? (ahead - CLEAR) * 2.2 : Math.min(ahead - CLEAR, 18) / 9) + Math.min(0, side - 6) * 0.9;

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

/** The edge of the deck right ahead means a railing across the picture. */
function railing(town: Town, at: Point, y: number, yaw: number): number {
  for (let t = 0.5; t < 6; t += 0.5) {
    const x = at.x - Math.sin(yaw) * t;
    const z = at.z - Math.cos(yaw) * t;
    if (groundAt(town, x, z, y) !== y) return blocked(town, x, z, y) ? 0 : (6 - t) * 1.6;
  }
  return 0;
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

/** How good a direction looks from the street: sky between the roofs, lit buildings left and right, sights along the way. */
function outlook(town: Town, formations: readonly Formation[], at: Point, y: number, yaw: number, free: number): number {
  const { x, z } = at;
  let sky = 0;
  let built = 0;
  for (const turn of [-HALF, -HALF / 2, 0, HALF / 2, HALF]) {
    // Sky at the very edge of the picture does not open it up.
    if (Math.abs(turn) < HALF && sight(town, x, y + EYE, z, yaw + turn, 0.33) >= FAR) sky++;
    const wall = turn ? sight(town, x, y + EYE + 2, z, yaw + turn, 0.04) : free;
    if (wall < FAR) built += wall > 5 ? 1 : 0.4;
  }
  let score = (sky ? 1.2 + Math.min(sky, 3) * 0.5 : -12) + built * 1.1 - (built < 1 ? 4 : 0);
  const dx = -Math.sin(yaw);
  const dz = -Math.cos(yaw);
  for (const f of formations) {
    const fx = f.x - x;
    const fz = f.z - z;
    const d = Math.hypot(fx, fz);
    if (d < 5 || d > 70 || (fx * dx + fz * dz) / d < 0.9) continue;
    if (f.level <= 0 && d > free + f.radius) continue;
    score += ((CHARM[f.kind] ?? 1) * 6) / (d + 8);
  }
  return score;
}
