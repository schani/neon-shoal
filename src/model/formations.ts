import { CELL, LEVELS, levelTop } from './dims';
import type { Grid } from './grid';
import { roomStyle } from './styles';
import type { Town } from './town';

/** Spatial patterns that emerge from how rooms are arranged. */
export const FORMATION_KINDS = [
  'courtyard',
  'commons',
  'lagoon',
  'arch',
  'skybridge',
  'canyon',
  'crown',
  'relay',
  'nightmarket',
  'terrace',
  'skyport',
  'stair',
  'pier',
  'stilt',
  'monolith',
  'orbital',
] as const;
export type FormationKind = (typeof FORMATION_KINDS)[number];

export interface Formation {
  kind: FormationKind;
  /** Stable while its cells and level stay the same. */
  id: string;
  /** stair: from the lowest step up. orbital: the inner island. skyport: the pad. Otherwise unordered. */
  cells: readonly number[];
  /** Floor whose top surface the formation occupies (0 = deck, -1 = sea). stair: the lowest step. */
  level: number;
  x: number;
  y: number;
  z: number;
  /** Rough radius in metres. */
  radius: number;
}

const GARDEN_MAX = 4;
const LAGOON_MAX = 60;
/** Rooms on levels 1..4 of a deck cell: a building, or a roof low enough to make the cell a passage. */
const LOW = 0b11110;

/** Occupied levels of every cell, one bit each. */
export function occupancy(town: Town): Int32Array {
  const { rooms, grid } = town;
  const out = new Int32Array(grid.cellCount);
  for (let c = 0, i = 0; c < out.length; c++) {
    let m = 0;
    for (let l = 0; l < LEVELS; l++) if (rooms[i++]) m |= 1 << l;
    out[c] = m;
  }
  return out;
}

const topOf = (occ: number): number => 31 - Math.clz32(occ);
/** Floors standing on the platform without a gap; 0 when there is no platform. */
const floorsOf = (occ: number): number => {
  if (!(occ & 1)) return 0;
  const gap = ~(occ >> 1);
  return 31 - Math.clz32(gap & -gap);
};

const nearCache = new WeakMap<Grid, readonly Int32Array[]>();
/** Every other cell within two steps of each cell. */
export function cellsNear(grid: Grid): readonly Int32Array[] {
  let near = nearCache.get(grid);
  if (!near) {
    near = Array.from({ length: grid.cellCount }, (_, c) => {
      const out = new Set<number>();
      for (let k = 0; k < 4; k++) {
        const n = grid.neighbors[c * 4 + k]!;
        if (n < 0) continue;
        out.add(n);
        for (let j = 0; j < 4; j++) if (grid.neighbors[n * 4 + j]! >= 0) out.add(grid.neighbors[n * 4 + j]!);
      }
      out.delete(c);
      return Int32Array.from(out);
    });
    nearCache.set(grid, near);
  }
  return near;
}

/** Edge-connected groups of cells that carry the same non-zero key. */
function groups(grid: Grid, key: ArrayLike<number>): number[][] {
  const { neighbors, cellCount } = grid;
  const seen = new Uint8Array(cellCount);
  const out: number[][] = [];
  for (let s = 0; s < cellCount; s++) {
    const id = key[s]!;
    if (!id || seen[s]) continue;
    const g = [s];
    seen[s] = 1;
    for (let i = 0; i < g.length; i++)
      for (let k = 0; k < 4; k++) {
        const n = neighbors[g[i]! * 4 + k]!;
        if (n >= 0 && !seen[n] && key[n] === id) {
          seen[n] = 1;
          g.push(n);
        }
      }
    out.push(g);
  }
  return out;
}

const bits = (m: number): number => {
  let n = 0;
  for (; m; m &= m - 1) n++;
  return n;
};

export function findFormations(town: Town): Formation[] {
  const { grid } = town;
  const { neighbors, neighborEdges, cellCount, centers } = grid;
  const occ = occupancy(town);
  const top = new Int8Array(cellCount);
  const floors = new Int8Array(cellCount);
  const key = new Int32Array(cellCount);
  const out: Formation[] = [];

  const add = (kind: FormationKind, cells: readonly number[], level: number) => {
    let x = 0;
    let z = 0;
    let h = 0;
    let first = cellCount;
    for (const c of cells) {
      x += centers[c * 2]! / cells.length;
      z += centers[c * 2 + 1]! / cells.length;
      h = (h + Math.imul(c + 1, 0x9e3779b1) + Math.imul((c + 7) * (c + 13), 0x85ebca6b)) >>> 0;
      first = Math.min(first, c);
    }
    let r = 0;
    for (const c of cells) r = Math.max(r, Math.hypot(centers[c * 2]! - x, centers[c * 2 + 1]! - z));
    out.push({ kind, id: `${kind}:${first}.${level}.${h.toString(36)}`, cells, level, x, y: level < 0 ? 0 : levelTop(level), z, radius: r + CELL / 2 });
  };

  /** Deck without a building, or anything low, above it. */
  const open = new Uint8Array(cellCount);
  let tallest = 0;
  for (let c = 0; c < cellCount; c++) {
    const o = occ[c]!;
    top[c] = topOf(o);
    floors[c] = floorsOf(o);
    open[c] = o & 1 && !(o & LOW) ? 1 : 0;
    tallest = Math.max(tallest, top[c]!);
  }

  // Gardens. A gateway under a low room still counts as a wall, so a yard may have an arch leading in.
  const garden = new Uint8Array(cellCount);
  for (const g of groups(grid, open)) {
    const enclosed = g.every((c) => {
      for (let k = 0; k < 4; k++) {
        const n = neighbors[c * 4 + k]!;
        const o = n < 0 ? 0 : occ[n]!;
        if (!(o & 3)) return false;
      }
      return true;
    });
    if (!enclosed) continue;
    for (const c of g) garden[c] = 1;
    add(g.length <= GARDEN_MAX ? 'courtyard' : 'commons', g, 0);
  }

  // Lagoons, and islands that touch nothing but one.
  for (let c = 0; c < cellCount; c++) key[c] = occ[c]! & 1 ? 0 : 1;
  const lagoon = new Uint8Array(cellCount);
  for (const g of groups(grid, key)) {
    if (g.length > LAGOON_MAX) continue;
    if (g.some((c) => neighbors[c * 4]! < 0 || neighbors[c * 4 + 1]! < 0 || neighbors[c * 4 + 2]! < 0 || neighbors[c * 4 + 3]! < 0)) continue;
    for (const c of g) lagoon[c] = 1;
    add('lagoon', g, -1);
  }
  for (let c = 0; c < cellCount; c++) key[c] = occ[c]! & 1;
  for (const g of groups(grid, key)) {
    let inner = true;
    for (const c of g) for (let k = 0; k < 4 && inner; k++) {
      const n = neighbors[c * 4 + k]!;
      inner = n >= 0 && (lagoon[n] === 1 || (occ[n]! & 1) === 1);
    }
    if (inner) add('orbital', g, -1);
    if (g.length <= 4) {
      let best = g[0]!;
      for (const c of g) if (floors[c]! > floors[best]! || (floors[c] === floors[best] && c < best)) best = c;
      if (floors[best]! >= 5) add('relay', [best], floors[best]!);
    }
  }

  /** Whether contact cells fall into two groups that do not even touch at a corner. */
  const apart = (cells: number[]): boolean => {
    const seen = new Set([cells[0]!]);
    const queue = [cells[0]!];
    for (const c of queue)
      for (let k = 0; k < 4; k++)
        for (const n of grid.vertCells[grid.quads[c * 4 + k]!]!)
          if (!seen.has(n) && cells.includes(n)) {
            seen.add(n);
            queue.push(n);
          }
    return cells.some((c) => !seen.has(c));
  };

  // Passages under low rooms. Neighbouring covered cells are one passage, so wide arches count too.
  for (let c = 0; c < cellCount; c++) key[c] = occ[c]! & 1 && !(occ[c]! & 2) && occ[c]! & LOW ? 1 : 0;
  for (const g of groups(grid, key)) {
    const stacks: number[] = [];
    let spanned = false;
    for (const c of g) {
      let sides = 0;
      for (let k = 0; k < 4; k++) {
        const n = neighbors[c * 4 + k]!;
        if (n < 0 || !floors[n]) continue;
        sides++;
        if (!stacks.includes(n)) stacks.push(n);
      }
      spanned ||= sides >= 2;
    }
    if (spanned || (stacks.length > 1 && apart(stacks))) add('arch', g, 0);
  }

  // Hanging rooms: a bridge when stacks hold both ends, a stilt house when it reaches over the sea from one side.
  const hanging = (c: number, l: number) => ((occ[c]! >> l) & 1) === 1 && !((occ[c]! >> (l - 1)) & 1);
  for (let l = 1; l <= tallest; l++) {
    let any = 0;
    for (let c = 0; c < cellCount; c++) any |= key[c] = hanging(c, l) ? 1 : 0;
    if (!any) continue;
    for (const g of groups(grid, key)) {
      const stacks: number[] = [];
      const normals: [number, number][] = [];
      for (const c of g)
        for (let k = 0; k < 4; k++) {
          const n = neighbors[c * 4 + k]!;
          if (n < 0 || !((occ[n]! >> l) & 1) || hanging(n, l)) continue;
          const dx = centers[n * 2]! - centers[c * 2]!;
          const dz = centers[n * 2 + 1]! - centers[c * 2 + 1]!;
          const d = Math.hypot(dx, dz) || 1;
          normals.push([dx / d, dz / d]);
          if (floors[n]! >= l && !stacks.includes(n)) stacks.push(n);
        }
      if (stacks.length > 1 && apart(stacks)) add('skybridge', g, l);
      else if (normals.length && normals.every((a) => normals.every((b) => a[0] * b[0] + a[1] * b[1] > 0.4))) {
        const overSea = g.filter((c) => !(occ[c]! & ((1 << l) - 1)));
        if (overSea.length) add('stilt', overSea, l);
      }
    }
  }

  // Street canyons, up to two cells wide.
  const facing = (c: number, k: number): number => {
    let e = k;
    for (let d = 1; d <= 2; d++) {
      const n = neighbors[c * 4 + e]!;
      if (n < 0) return 9;
      if (floors[n]! >= 4) return d;
      if (!open[n]) return 9;
      e = (neighborEdges[c * 4 + e]! + 2) % 4;
      c = n;
    }
    return 9;
  };
  for (let c = 0; c < cellCount; c++)
    key[c] = open[c] && !garden[c] && (facing(c, 0) + facing(c, 2) <= 3 || facing(c, 1) + facing(c, 3) <= 3) ? 1 : 0;
  for (const g of groups(grid, key)) add('canyon', g, 0);

  // Piers.
  for (let c = 0; c < cellCount; c++) {
    if (!open[c]) continue;
    let decks = 0;
    for (let k = 0; k < 4; k++) if (neighbors[c * 4 + k]! >= 0) decks += occ[neighbors[c * 4 + k]!]! & 1;
    if (decks === 1) add('pier', [c], 0);
  }

  // Night markets: three styles within two steps of the same spot. Walled yards stay gardens.
  const street = (c: number) => c >= 0 && open[c] === 1 && !garden[c];
  let styles = new Uint8Array(cellCount);
  for (let c = 0; c < cellCount; c++) {
    if (!street(c)) continue;
    for (let k = 0; k < 4; k++) {
      const n = neighbors[c * 4 + k]!;
      if (n >= 0 && floors[n]) styles[c]! |= 1 << roomStyle(town.rooms[n * LEVELS + 1]!);
    }
  }
  for (let pass = 0; pass < 2; pass++) {
    const wider = styles.slice();
    for (let c = 0; c < cellCount; c++)
      if (street(c)) for (let k = 0; k < 4; k++) if (street(neighbors[c * 4 + k]!)) wider[c]! |= styles[neighbors[c * 4 + k]!]!;
    styles = wider;
  }
  key.fill(0);
  for (let c = 0; c < cellCount; c++) {
    if (bits(styles[c]!) < 3) continue;
    key[c] = 1;
    for (let k = 0; k < 4; k++) if (street(neighbors[c * 4 + k]!)) key[neighbors[c * 4 + k]!] = 1;
  }
  for (const g of groups(grid, key)) if (g.length >= 2) add('nightmarket', g, 0);

  // Flat roofs: terraces when walled in, skyports when wide, high and open. Tall ones may crown the city.
  const near = cellsNear(grid);
  for (let c = 0; c < cellCount; c++) key[c] = top[c]! > 0 ? top[c]! : 0;
  for (const g of groups(grid, key)) {
    const l = top[g[0]!]!;
    let openSides = 0;
    for (const c of g)
      for (let k = 0; k < 4; k++) {
        const n = neighbors[c * 4 + k]!;
        if (n >= 0 && top[n] === l) continue;
        if (n < 0 || !((occ[n]! >> (l + 1)) & 1)) openSides++;
      }
    if (!openSides && g.length <= 4) add('terrace', g, l);
    if (openSides && l >= 5 && g.length >= 4) {
      let pad = -1;
      for (const c of g)
        for (let k = 0; k < 4; k++) {
          const v = grid.quads[c * 4 + k]!;
          const around = grid.vertCells[v]!;
          if (around.length >= 4 && (pad < 0 || v < pad) && around.every((n) => top[n] === l)) pad = v;
        }
      if (pad >= 0) add('skyport', grid.vertCells[pad]!, l);
    }
    if (l >= 10) {
      const cells = g.filter((c) => floors[c] === l);
      const inside = new Set(g);
      if (cells.length && g.every((c) => near[c]!.every((n) => inside.has(n) || top[n]! <= l - 4))) add('crown', cells, l);
    }
  }

  // Stairs: longest runs first, each stack in one run only.
  const whole = (c: number) => floors[c]! > 0 && floors[c] === top[c];
  const run = new Uint8Array(cellCount);
  const order: number[] = [];
  for (let c = 0; c < cellCount; c++) if (whole(c)) order.push(c);
  order.sort((a, b) => top[b]! - top[a]! || a - b);
  for (const c of order) {
    let best = 0;
    for (let k = 0; k < 4; k++) {
      const n = neighbors[c * 4 + k]!;
      if (n >= 0 && whole(n) && top[n] === top[c]! + 1) best = Math.max(best, run[n]!);
    }
    run[c] = best + 1;
  }
  const taken = new Uint8Array(cellCount);
  for (const s of order.filter((c) => run[c]! >= 4).sort((a, b) => run[b]! - run[a]! || a - b)) {
    if (taken[s]) continue;
    const steps = [s];
    for (;;) {
      const c = steps[steps.length - 1]!;
      let next = -1;
      for (let k = 0; k < 4; k++) {
        const n = neighbors[c * 4 + k]!;
        if (n < 0 || taken[n] || !whole(n) || top[n] !== top[c]! + 1) continue;
        if (next < 0 || run[n]! > run[next]! || (run[n] === run[next] && n < next)) next = n;
      }
      if (next < 0) break;
      steps.push(next);
    }
    if (steps.length < 4) continue;
    for (const c of steps) taken[c] = 1;
    add('stair', steps, top[s]!);
  }

  // Monoliths.
  for (let c = 0; c < cellCount; c++) {
    key[c] = 0;
    if (!whole(c) || top[c]! < 8) continue;
    const room = town.rooms[c * LEVELS + 1]!;
    let same = true;
    for (let l = 2; l <= top[c]! && same; l++) same = town.rooms[c * LEVELS + l] === room;
    if (same) key[c] = top[c]! * 64 + room;
  }
  for (const g of groups(grid, key)) if (g.length >= 4) add('monolith', g, top[g[0]!]!);

  return out;
}
