import { type Emitter, type Engine, linear, VOX_MIN, VOX_X, VOX_Y, VOX_Z, VOXEL } from '../engine';
import { LEVELS, levelBase, levelTop, roomSwatch, type Town } from '../model';

/** Sub-samples per voxel edge when measuring how much of a voxel column a cell covers. */
const SUB = 3;
const QUAY = linear(0x5a6066);
const DECK = linear(0x4c5258);

/** Keeps the engine's voxel grid in step with the town. */
export class Voxelizer {
  /** Voxel columns (z * VOX_X + x) overlapping each cell. */
  private readonly columns: number[][];
  /** Up to four cells per voxel column, with their share of its area. */
  private readonly owner = new Int32Array(VOX_X * VOX_Z * 4).fill(-1);
  private readonly share = new Float32Array(VOX_X * VOX_Z * 4);
  /** Rooms as last voxelised. */
  private readonly seen: Uint8Array;
  /** Share of each voxel layer taken by each level: rows of [level, share] pairs. */
  private readonly layers: [number, number][][] = [];

  constructor(
    private readonly engine: Engine,
    private readonly town: Town,
  ) {
    const { grid } = town;
    this.seen = new Uint8Array(town.rooms.length);
    this.columns = Array.from({ length: grid.cellCount }, () => []);
    for (let z = 0; z < VOX_Z; z++)
      for (let x = 0; x < VOX_X; x++) {
        const i = z * VOX_X + x;
        for (let s = 0; s < SUB * SUB; s++) {
          const c = grid.cellAt(VOX_MIN[0] + (x + ((s % SUB) + 0.5) / SUB) * VOXEL, VOX_MIN[2] + (z + (Math.floor(s / SUB) + 0.5) / SUB) * VOXEL);
          if (c < 0) continue;
          for (let k = i * 4; k < i * 4 + 4; k++) {
            if (this.owner[k] === -1) {
              this.owner[k] = c;
              this.columns[c]!.push(i);
            }
            if (this.owner[k] === c) {
              this.share[k]! += 1 / (SUB * SUB);
              break;
            }
          }
        }
      }
    for (let y = 0; y < VOX_Y; y++) {
      const y0 = VOX_MIN[1] + y * VOXEL;
      const row: [number, number][] = [];
      for (let l = 0; l < LEVELS; l++) {
        const h = Math.min(y0 + VOXEL, levelTop(l)) - Math.max(y0, levelBase(l));
        if (h > 0) row.push([l, h / VOXEL]);
      }
      this.layers.push(row);
    }
  }

  /** Bring the grid up to date for these cells and hand all lights to the engine. */
  update(cells: Iterable<number>, emitters: readonly Emitter[]): void {
    const { rooms } = this.town;
    const { gi } = this.engine;
    const dirty = new Set<number>();
    let low = LEVELS;
    let high = -1;
    for (const c of cells)
      for (let l = 0, i = c * LEVELS; l < LEVELS; l++, i++) {
        if (rooms[i] === this.seen[i]) continue;
        this.seen[i] = rooms[i]!;
        low = Math.min(low, l);
        high = Math.max(high, l);
        for (const v of this.columns[c]!) dirty.add(v);
      }
    if (dirty.size) {
      // A roof lies in the level below the one that changed.
      const y0 = Math.max(0, Math.floor((levelBase(Math.max(0, low - 1)) - VOX_MIN[1]) / VOXEL));
      const y1 = Math.min(VOX_Y - 1, Math.floor((levelTop(high) - VOX_MIN[1]) / VOXEL));
      for (const v of dirty) {
        const x = v % VOX_X;
        const z = Math.floor(v / VOX_X);
        this.fill(v, y0, y1);
        gi.touch(x, y0, z, x, y1, z);
      }
    }
    gi.commit(emitters);
  }

  private fill(column: number, y0: number, y1: number): void {
    const { town, owner, share } = this;
    const { voxels } = this.engine.gi;
    const x = column % VOX_X;
    const z = Math.floor(column / VOX_X);
    for (let y = y0; y <= y1; y++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let k = column * 4; k < column * 4 + 4 && owner[k]! >= 0; k++)
        for (const [level, h] of this.layers[y]!) {
          const room = town.rooms[owner[k]! * LEVELS + level]!;
          if (!room) continue;
          const w = h * share[k]!;
          const paint = this.paint(room, level, !town.has(owner[k]!, level + 1) && this.isTop(y, level));
          r += paint[0] * w;
          g += paint[1] * w;
          b += paint[2] * w;
          a += w;
        }
      const i = (x + VOX_X * (y + VOX_Y * z)) * 4;
      const k = a > 0 ? 255 / a : 0;
      voxels[i] = r * k;
      voxels[i + 1] = g * k;
      voxels[i + 2] = b * k;
      voxels[i + 3] = Math.min(255, a * 255 + 0.5);
    }
  }

  private isTop(y: number, level: number): boolean {
    return VOX_MIN[1] + (y + 1.5) * VOXEL > levelTop(level);
  }

  private readonly paints = new Map<number, readonly [number, number, number]>();

  /** Linear colour of a room's walls, or of its roof. */
  private paint(room: number, level: number, roof: boolean): readonly [number, number, number] {
    if (level === 0) return roof ? DECK : QUAY;
    const key = roof ? -room : room;
    let c = this.paints.get(key);
    if (!c) {
      const { wall, trim } = roomSwatch(room);
      const w = linear(wall);
      const t = linear(trim);
      const f = roof ? 0.75 : 0.2;
      c = [w[0] + (t[0] - w[0]) * f, w[1] + (t[1] - w[1]) * f, w[2] + (t[2] - w[2]) * f];
      this.paints.set(key, c);
    }
    return c;
  }
}
