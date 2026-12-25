import { FLOOR_H, LEVELS, levelBase, levelTop } from './dims';
import { cellsNear, type Formation, occupancy } from './formations';
import type { Grid } from './grid';
import { roomStyle } from './styles';
import type { Town } from './town';

/** Emergent qualities of a place, each roughly 0..10. */
export const FIELD_KINDS = ['glow', 'hush', 'green', 'signal', 'view'] as const;
export type FieldKind = (typeof FIELD_KINDS)[number];

/**
 * Field values for every part (cell * LEVELS + level). Read a room's own value, or a deck's at level 0.
 * Empty parts hold what a room there would roughly get.
 */
export type Fields = Record<FieldKind, Float32Array>;

const DIRS = 16;
const RAY_STEPS = 11;
const STEP = 6;
const RASTER = 160;
const TEXEL = 2;

interface Sight {
  /** Cell under each 2 m texel, -1 outside. */
  raster: Int16Array;
  /** Cells passed when looking from each cell in 16 directions, RAY_STEPS each, -1 outside. */
  rays: Int16Array;
}

const sightCache = new WeakMap<Grid, Sight>();

function sight(grid: Grid): Sight {
  let s = sightCache.get(grid);
  if (s) return s;
  const raster = new Int16Array(RASTER * RASTER);
  for (let j = 0; j < RASTER; j++)
    for (let i = 0; i < RASTER; i++) raster[j * RASTER + i] = grid.cellAt((i + 0.5 - RASTER / 2) * TEXEL, (j + 0.5 - RASTER / 2) * TEXEL);
  const rays = new Int16Array(grid.cellCount * DIRS * RAY_STEPS);
  for (let c = 0, i = 0; c < grid.cellCount; c++)
    for (let d = 0; d < DIRS; d++) {
      const dx = Math.cos((d / DIRS) * Math.PI * 2) * STEP;
      const dz = Math.sin((d / DIRS) * Math.PI * 2) * STEP;
      for (let k = 1; k <= RAY_STEPS; k++, i++) {
        const x = Math.floor((grid.centers[c * 2]! + dx * k) / TEXEL + RASTER / 2);
        const z = Math.floor((grid.centers[c * 2 + 1]! + dz * k) / TEXEL + RASTER / 2);
        const hit = x < 0 || z < 0 || x >= RASTER || z >= RASTER ? -1 : raster[z * RASTER + x]!;
        rays[i] = hit === c ? -1 : hit;
      }
    }
  s = { raster, rays };
  sightCache.set(grid, s);
  return s;
}

const FINE = 16;
/** Lost per step through open air, in sixteenths. */
const ACROSS = 19;
const UP_DOWN = 16;
const heads = new Int32Array(10 * FINE + 1);
let links = new Int32Array(1 << 16);
let nodes = new Int32Array(1 << 16);

/** Let `level` (sixteenths, 0..160) leak through open air, losing a fixed amount per step. Buildings stop it. */
function spread(grid: Grid, occ: Int32Array, ceiling: number, level: Int16Array, across: number, upDown: number): void {
  heads.fill(-1);
  let used = 0;
  const push = (node: number, v: number) => {
    if (used === links.length) {
      const grow = (a: Int32Array) => {
        const b = new Int32Array(a.length * 2);
        b.set(a);
        return b;
      };
      links = grow(links);
      nodes = grow(nodes);
    }
    level[node] = v;
    nodes[used] = node;
    links[used] = heads[v]!;
    heads[v] = used++;
  };
  for (let i = 0; i < level.length; i++) if (level[i]) push(i, level[i]!);
  const low = Math.min(across, upDown);
  for (let v = 10 * FINE; v > low; v--)
    for (let e = heads[v]!; e >= 0; e = links[e]!) {
      const node = nodes[e]!;
      if (level[node] !== v) continue;
      const c = Math.floor(node / LEVELS);
      const l = node - c * LEVELS;
      if (v > across)
        for (let k = 0; k < 4; k++) {
          const n = grid.neighbors[c * 4 + k]!;
          if (n >= 0 && !((occ[n]! >> l) & 1) && level[n * LEVELS + l]! < v - across) push(n * LEVELS + l, v - across);
        }
      if (v > upDown) {
        if (l > 1 && !((occ[c]! >> (l - 1)) & 1) && level[node - 1]! < v - upDown) push(node - 1, v - upDown);
        if (l < ceiling && !((occ[c]! >> (l + 1)) & 1) && level[node + 1]! < v - upDown) push(node + 1, v - upDown);
      }
    }
}

export function computeFields(town: Town, formations: readonly Formation[]): Fields {
  const { grid, rooms } = town;
  const { neighbors, centers, cellCount } = grid;
  const n = rooms.length;
  const occ = occupancy(town);
  const out: Fields = { glow: new Float32Array(n), hush: new Float32Array(n).fill(10), green: new Float32Array(n), signal: new Float32Array(n), view: new Float32Array(n) };
  let all = 0;
  for (let c = 0; c < cellCount; c++) all |= occ[c]!;
  if (!all) {
    out.view.fill(10);
    return out;
  }
  const ceiling = Math.min(LEVELS - 1, 31 - Math.clz32(all) + 2);
  const near = cellsNear(grid);

  // Sources. A room lights and shakes the air outside its walls; more of the same around one spot add up.
  const neon = new Int16Array(n);
  const noise = new Int16Array(n);
  const leaf = new Float32Array(n);
  let planted = false;
  const radiate = (field: Int16Array, c: number, l: number, first: number, more: number, most: number) => {
    const at = (cell: number, lev: number) => {
      if (cell < 0 || lev < 1 || lev > ceiling || (occ[cell]! >> lev) & 1) return;
      const i = cell * LEVELS + lev;
      field[i] = Math.min(most, field[i] ? field[i]! + more : first);
    };
    for (let k = 0; k < 4; k++) at(neighbors[c * 4 + k]!, l);
    at(c, l + 1);
    at(c, l - 1);
  };
  for (let c = 0; c < cellCount; c++) {
    if (occ[c]! < 2) continue;
    for (let l = 1; l <= ceiling; l++) {
      const room = rooms[c * LEVELS + l]!;
      if (!room) continue;
      const style = roomStyle(room);
      if (style === 1 || style === 5) radiate(neon, c, l, 5 * FINE, FINE, 8 * FINE);
      else if (style === 3) radiate(noise, c, l, 6 * FINE, FINE, 9 * FINE);
      else if (style === 4) {
        leaf[c * LEVELS + l] = 1;
        planted = true;
      }
    }
  }
  const yard = new Uint8Array(cellCount);
  for (const f of formations) {
    const garden = f.kind === 'courtyard' || f.kind === 'commons';
    for (const c of f.cells) {
      const i = c * LEVELS + f.level + 1;
      if (garden) {
        yard[c] = 1;
        leaf[i] = 3;
      } else if (f.kind === 'stair') leaf[c * LEVELS + 31 - Math.clz32(occ[c]!)]! += 1.5;
      else if (f.kind === 'nightmarket') {
        neon[i] = 9 * FINE;
        noise[i] = 9 * FINE;
      } else if (f.kind === 'skyport') noise[i] = Math.max(noise[i]!, 8 * FINE);
      planted ||= garden || f.kind === 'stair';
    }
  }
  // Crowds follow density, and keep to the streets.
  const count = new Uint8Array(cellCount);
  for (let c = 0; c < cellCount; c++) for (let m = occ[c]! >> 1; m; m &= m - 1) count[c]!++;
  for (let c = 0; c < cellCount; c++) {
    if ((occ[c]! & 3) !== 1 || yard[c]) continue;
    let around = 0;
    for (const m of near[c]!) around += count[m]!;
    const i = c * LEVELS + 1;
    noise[i] = Math.max(noise[i]!, Math.round(Math.min(5, around * 0.07) * FINE));
  }
  spread(grid, occ, ceiling, neon, ACROSS, UP_DOWN);
  spread(grid, occ, ceiling, noise, ACROSS, UP_DOWN);

  // A room takes in what its open sides give it, the strongest side counting most.
  const heard = (field: Int16Array, c: number, l: number): number => {
    let sides = 0;
    let sum = 0;
    let max = 0;
    const side = (cell: number, lev: number) => {
      if (cell < 0 || lev < 1 || lev > ceiling || (occ[cell]! >> lev) & 1) return;
      const v = field[cell * LEVELS + lev]!;
      sides++;
      sum += v;
      max = Math.max(max, v);
    };
    for (let k = 0; k < 4; k++) side(neighbors[c * 4 + k]!, l);
    side(c, l + 1);
    side(c, l - 1);
    return sides ? (max * 0.6 + (sum / sides) * 0.4) / FINE : 0;
  };
  for (let c = 0; c < cellCount; c++) {
    for (let l = 1; l <= ceiling; l++) {
      const i = c * LEVELS + l;
      const solid = (occ[c]! >> l) & 1;
      out.glow[i] = solid ? heard(neon, c, l) : neon[i]! / FINE;
      out.hush[i] = 10 - (solid ? heard(noise, c, l) : noise[i]! / FINE);
      if (solid && roomStyle(rooms[i]!) === 3) out.hush[i] = Math.min(4, out.hush[i]!);
    }
  }

  // Plants reach a few cells and floors in every direction, thinning as they go.
  if (planted) {
    const src = new Float32Array(n);
    const alive = new Uint8Array(cellCount);
    for (let c = 0; c < cellCount; c++) {
      const i = c * LEVELS;
      for (let l = 1; l <= ceiling; l++) {
        const v = leaf[i + l]!;
        if (!v) continue;
        alive[c] = 1;
        for (let d = -2; d <= 2; d++) if (l + d >= 1 && l + d < LEVELS) src[i + l + d]! += v / (1 + Math.abs(d));
      }
    }
    let now = src.slice();
    for (let pass = 0; pass < 3; pass++) {
      const next = src.slice();
      const reach = alive.slice();
      for (let c = 0; c < cellCount; c++)
        for (let k = 0; k < 4; k++) {
          const m = neighbors[c * 4 + k]!;
          if (m < 0 || !alive[m]) continue;
          reach[c] = 1;
          const a = c * LEVELS;
          const b = m * LEVELS;
          for (let l = 1; l <= ceiling; l++) next[a + l]! += now[b + l]! * 0.18;
        }
      now = next;
      alive.set(reach);
    }
    for (let i = 0; i < n; i++) if (now[i]) out.green[i] = 10 * (1 - Math.exp(-now[i]! / 3));
  }

  const { raster, rays } = sight(grid);

  // Masts: full strength close by, fading with distance; a taller building in the way halves it.
  for (const f of formations) {
    if (f.kind !== 'crown' && f.kind !== 'relay') continue;
    const range = f.kind === 'crown' ? 95 : 70;
    const sy = f.y + 8;
    for (let c = 0; c < cellCount; c++) {
      if (!occ[c]) continue;
      const dx = centers[c * 2]! - f.x;
      const dz = centers[c * 2 + 1]! - f.z;
      const d = Math.hypot(dx, dz);
      if (d >= range) continue;
      let clear = -100;
      const steps = Math.floor(d / 4);
      for (let k = 2; k < steps; k++) {
        const t = k / steps;
        const x = Math.floor((f.x + dx * t) / TEXEL + RASTER / 2);
        const z = Math.floor((f.z + dz * t) / TEXEL + RASTER / 2);
        const m = x < 0 || z < 0 || x >= RASTER || z >= RASTER ? -1 : raster[z * RASTER + x]!;
        if (m < 0 || m === c || !occ[m]) continue;
        clear = Math.max(clear, sy + (levelTop(31 - Math.clz32(occ[m]!)) - sy) / t);
      }
      const near01 = 1 - (d / range) ** 2;
      for (let l = 1; l <= ceiling; l++) {
        const y = levelBase(l) + FLOOR_H / 2;
        const seen = 0.5 + 0.5 * Math.max(0, Math.min(1, (y - clear) / FLOOR_H + 0.5));
        const dy = Math.max(0, Math.abs(y - sy) - 20) / 90;
        const s = near01 * seen * Math.max(0.3, 1 - dy);
        const i = c * LEVELS + l;
        out.signal[i] = 10 - (10 - out.signal[i]!) * (1 - s);
      }
    }
  }

  // Horizon: every direction blocks some set of levels; five bit planes count them for all levels at once.
  for (let c = 0, r = 0; c < cellCount; c++) {
    let [p0, p1, p2, p3, p4] = [0, 0, 0, 0, 0];
    for (let d = 0; d < DIRS; d++) {
      let m = 0;
      for (const end = r + RAY_STEPS; r < end; r++) if (rays[r]! >= 0) m |= occ[rays[r]!]!;
      let carry = p0 & m;
      p0 ^= m;
      m = p1 & carry;
      p1 ^= carry;
      carry = p2 & m;
      p2 ^= m;
      m = p3 & carry;
      p3 ^= carry;
      p4 |= m;
    }
    const i = c * LEVELS;
    for (let l = 1; l < LEVELS; l++) {
      const blocked = ((p0 >> l) & 1) + ((p1 >> l) & 1) * 2 + ((p2 >> l) & 1) * 4 + ((p3 >> l) & 1) * 8 + ((p4 >> l) & 1) * 16;
      out.view[i + l] = 10 - (blocked * 10) / DIRS;
    }
  }

  for (let i = 0; i < n; i += LEVELS) for (const k of FIELD_KINDS) out[k][i] = out[k][i + 1]!;
  return out;
}
