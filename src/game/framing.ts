import { footing, lowest, restPitch, shown } from '../scene/rig/orbitRig';
import { CELL, edgeNormal, levelBase, levelTop, type Town } from '../model';

/** A view for the orbit camera; `distance` as if through its usual lens. */
export interface Shot {
  x: number;
  y: number;
  z: number;
  distance: number;
  pitch: number;
}

/** Metres from the middle to the edge of the largest town that is shown whole. */
const BLOCK = 24;
/** Up to here it fills the width. */
const NEAR = 14;
/** Of a town shown whole, from -1 below to 1 above: the quay in front, over the palette and its line of text, and the highest roof. */
const FOOT = -0.58;
const HEAD = 0.88;
/** Metres that tanks, signs and huts add to a roof. */
const CLUTTER = 4;
/** Headings tried, in this order: the present one, then further and further to either side. */
const TURNS = [0, 0.35, -0.35, 0.7, -0.7, 1.1, -1.1, 1.6, -1.6, 2.3, -2.3, 3.1];
const PITCHES = [0.24, 0.36, 0.5, 0.65, 0.8, 0.95];

/** Middle, size and height of nearly all rooms; a lone platform out at sea does not count. */
function extent(town: Town, planned: readonly number[] = []): { x: number; z: number; reach: number; height: number; mean: number } {
  const { centers, cellCount } = town.grid;
  const built = [...Array.from({ length: cellCount }, (_, c) => c).filter((c) => town.top(c) >= 0), ...planned];
  const top = (c: number): number => Math.max(0, town.top(c));
  const rooms = built.reduce((sum, c) => sum + top(c) + 1, 0);
  /** How far one has to go for this share of the rooms. */
  const within = (share: number, far: (c: number) => number): number => {
    let left = rooms * share;
    const last = built.toSorted((a, b) => far(a) - far(b)).find((c) => (left -= top(c) + 1) <= 0);
    return last === undefined ? 0 : far(last);
  };
  const [x, z] = [0, 1].map((i) => within(0.5, (c) => centers[c * 2 + i]!)) as [number, number];
  return {
    x,
    z,
    reach: Math.max(6.8, within(0.85, (c) => Math.hypot(centers[c * 2]! - x, centers[c * 2 + 1]! - z)) + 3.5),
    height: Math.max(5, ...built.map((c) => levelTop(top(c)))),
    mean: built.reduce((sum, c) => sum + levelTop(top(c)), 0) / (built.length || 1),
  };
}

/** How to film the town: a few houses whole, close and low; of anything larger than a block only a part. `planned`: cells that are to be seen as well. */
export function framing(town: Town, aspect: number, yaw: number, planned: readonly number[] = []): Shot {
  const { x, z, reach, height, mean } = extent(town, planned);
  const { centers, cellCount } = town.grid;
  let front = 0;
  for (let c = 0; c < cellCount; c++) {
    const [dx, dz] = [centers[c * 2]! - x, centers[c * 2 + 1]! - z];
    if (town.top(c) >= 0 && Math.hypot(dx, dz) < reach + CELL) front = Math.max(front, dx * Math.sin(yaw) + dz * Math.cos(yaw) + CELL * 0.6);
  }
  const beyond = Math.max(0, reach - BLOCK);
  const city = Math.min(1, beyond / 48) ** 2;
  const wide = Math.min(reach, BLOCK) * (2 + 0.7 * Math.min(1, Math.max(0, reach - NEAR) / (BLOCK - NEAR))) * Math.max(1, 1.5 / aspect) + beyond * 0.2;
  const low = (distance: number): number => Math.min(height * 0.08, footing(distance, front, FOOT));
  let whole = wide;
  while (whole < 200 && shown(whole, height + CLUTTER - low(whole)) > HEAD) whole *= 1.03;
  const distance = wide + (whole - wide) * (1 - city);
  return { x, y: low(distance) * (1 - city) + (10 + mean * 0.7) * city, z, distance, pitch: restPitch(distance) };
}

/** Metres from the left to the right of the town, seen from a heading. */
export function across(town: Town, yaw: number): number {
  const { centers, cellCount } = town.grid;
  let [left, right] = [Infinity, -Infinity];
  for (let c = 0; c < cellCount; c++) {
    if (town.top(c) < 0) continue;
    const u = centers[c * 2]! * Math.cos(yaw) - centers[c * 2 + 1]! * Math.sin(yaw);
    [left, right] = [Math.min(left, u - CELL / 2), Math.max(right, u + CELL / 2)];
  }
  return Math.max(CELL, right - left);
}

/** Behind the title, from a boat: about half the width of the picture, the waterline low in it and room for reflections. */
export function portrait(town: Town, aspect: number): Shot & { yaw: number } {
  const { x, z, height } = extent(town);
  const yaw = front(town);
  const share = across(town, yaw) / (0.63 * aspect);
  const distance = Math.min(80, Math.max(share / 0.58, Math.min((height + 2) * 1.95, share / 0.46)));
  return { x, y: Math.max(distance * 0.2, Math.min(distance * 0.25, height + 2 - distance * 0.3)), z, distance, yaw, pitch: 0.05 };
}

/** Heading that shows a wide town with most storeys straight over open water. */
function front(town: Town): number {
  const { grid } = town;
  const faces: { x: number; z: number; storeys: number }[] = [];
  for (let c = 0; c < grid.cellCount; c++)
    for (let k = 0; k < 4 && town.top(c) > 0; k++) {
      const next = grid.neighbors[c * 4 + k]!;
      if (next < 0 || town.top(next) < 0) faces.push({ ...edgeNormal(grid, c, k), storeys: Math.min(4, town.top(c)) });
    }
  let [most, best] = [-1, 0];
  for (let i = 0; i < 24; i++) {
    const yaw = (i / 24) * Math.PI * 2;
    const over = faces.reduce((n, f) => n + f.storeys * Math.max(0, f.x * Math.sin(yaw) + f.z * Math.cos(yaw)) ** 2, 0);
    if (over * across(town, yaw) > most) [most, best] = [over * across(town, yaw), yaw];
  }
  return best;
}

/** The lowest view of a room that no other building stands in, with as little turning as possible; over the roofs at one walled in on all sides. */
export function glimpse(town: Town, cell: number, level: number, yaw: number, reach: number): { yaw: number; pitch: number; clear: boolean } {
  const { grid } = town;
  const [x, z, y] = [grid.centers[cell * 2]!, grid.centers[cell * 2 + 1]!, Math.max(2, levelTop(level) - 1.5)];
  const free = (heading: number, pitch: number): boolean => {
    for (let t = 1; t < reach; t += 1.5) {
      const h = y + Math.sin(pitch) * t;
      const c = grid.cellAt(x + Math.sin(heading) * Math.cos(pitch) * t, z + Math.cos(heading) * Math.cos(pitch) * t);
      if (c < 0 || c === cell) continue;
      if (h < levelTop(town.top(c))) for (let l = town.top(c); l >= 0; l--) if (levelTop(l) > h && levelBase(l) <= h && town.has(c, l)) return false;
    }
    // Where the camera would have to rise out of the way of a house, it sees something else.
    const [far, high] = [Math.cos(pitch) * reach, y + Math.sin(pitch) * reach];
    return lowest(town, x + Math.sin(heading) * far, z + Math.cos(heading) * far) <= high + 1;
  };
  for (const pitch of PITCHES) for (const turn of TURNS) if (free(yaw + turn, pitch)) return { yaw: yaw + turn, pitch, clear: true };
  return { yaw, pitch: 0.65, clear: false };
}
