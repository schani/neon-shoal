import { StorageBufferAttribute } from 'three/webgpu';
import { VOX_MIN, VOXEL } from '../gi/grid';
import { CELL, CELL_COUNT, CELL_SLOTS, CELL_VOXELS, CELLS_X, CELLS_Y, CELLS_Z, COLUMN, COLUMN_BASE, COLUMNS, INDOORS } from './lamps.wgsl';
import { type Light, peakIntensity } from './light';

export type Point = readonly [number, number, number];
/** Lowest and highest corner in world metres. */
export type Box = readonly [number, number, number, number, number, number];

/** Radius of a cell's bounding sphere. */
const BALL = (CELL * Math.sqrt(3)) / 2;
/** Lamps are looked for by blocks of 2 to this many cells along each axis. */
const BLOCK = 3;
/** Changed cells go up in at most this many pieces. */
const RUNS = 256;

/** The cells one lamp shines into: a bit for each cell of a box, x first. */
interface Reach {
  light: Light;
  peak: number;
  origin: Point;
  /** First cell of the box, and its cells along each axis. */
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  bits: Uint32Array;
}

/**
 * Which lamps matter where: a world-space grid of 3 m cells, each with the 23 lamps that matter most, strongest first. World space, unlike
 * view-space clusters, serves every camera, the sea's mirror, the fog and the bounce tracer, and costs nothing while the city stands still.
 */
export class LightGrid {
  readonly buffer = new StorageBufferAttribute(new Uint32Array(COLUMN_BASE + COLUMNS * COLUMNS * 2), 1);
  private readonly slots = new Uint16Array(this.buffer.array.buffer, 0, CELL_COUNT * CELL_SLOTS);
  private readonly dirty = new Set<number>();
  /** Cells that had to turn a lamp away, and those of them that have lost one since. */
  private readonly crowded = new Set<number>();
  private readonly lost = new Set<number>();
  /** By id. */
  private readonly reach = new Map<number, Reach>();

  /** `sees`: whether any light gets from a point to a cell, whose lowest corner is given in voxels. */
  constructor(private readonly sees: (from: Point, x: number, y: number, z: number) => boolean) {}

  /** Bring the cells of a lamp up to date, whose light starts at `origin`. `changed`: where buildings changed since the last time. */
  place(id: number, light: Light, origin: Point, changed: readonly Box[]): void {
    const old = this.reach.get(id);
    if (old?.light === light && old.origin.every((v, i) => v === origin[i])) {
      for (const b of changed) this.look(id, old, b);
      return;
    }
    this.remove(id);
    const r = reachOf(light, origin);
    this.reach.set(id, r);
    this.look(id, r);
  }

  /** Test the cells of a lamp, or only those behind a box. */
  private look(id: number, r: Reach, box?: Box): void {
    const { light, origin, bits } = r;
    // Seen from the lamp, everything behind a box that lies to one side of it is on that side too.
    const first = (axis: 0 | 1 | 2, at: number) => (box && box[axis] - ASIDE > origin[axis] ? Math.max(at, cellAt(box[axis] - ASIDE, axis)) : at);
    const last = (axis: 0 | 1 | 2, at: number) => (box && box[axis + 3]! + ASIDE < origin[axis] ? Math.min(at, cellAt(box[axis + 3]! + ASIDE, axis)) : at);
    const [x0, y0, z0] = [first(0, r.x), first(1, r.y), first(2, r.z)];
    const [x1, y1, z1] = [last(0, r.x + r.nx - 1), last(1, r.y + r.ny - 1), last(2, r.z + r.nz - 1)];
    for (let z = z0; z <= z1; z++)
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const cx = middle(x, 0);
          const cy = middle(y, 1);
          const cz = middle(z, 2);
          if (box && !crosses(box, origin, cx, cy, cz)) continue;
          const i = x - r.x + r.nx * (y - r.y + r.ny * (z - r.z));
          const bit = 1 << (i & 31);
          const lit = reaches(light, cx, cy, cz) && (indoors(light, cx, cy, cz) || this.sees(origin, x * CELL_VOXELS, y * CELL_VOXELS, z * CELL_VOXELS));
          if (lit === ((bits[i >> 5]! & bit) !== 0)) continue;
          bits[i >> 5]! ^= bit;
          const cell = x + CELLS_X * (y + CELLS_Y * z);
          if (lit) this.insert(cell, id, r);
          else this.take(cell, id);
        }
  }

  remove(id: number): void {
    const r = this.reach.get(id);
    if (!r) return;
    this.reach.delete(id);
    r.bits.forEach((word, w) => {
      for (let rest = word; rest; rest &= rest - 1) {
        const i = w * 32 + 31 - Math.clz32(rest & -rest);
        this.take(r.x + (i % r.nx) + CELLS_X * (r.y + (Math.floor(i / r.nx) % r.ny) + CELLS_Y * (r.z + Math.floor(i / (r.nx * r.ny)))), id);
      }
    });
  }

  /** Mark where moving lights reach this frame; ids count from 0. */
  move(moving: readonly Light[]): void {
    const { array } = this.buffer;
    (array as Uint32Array).fill(0, COLUMN_BASE);
    moving.forEach((l, id) => {
      const lo = [l.x, l.z].map((v, i) => Math.max(0, Math.floor((v - l.range - VOX_MIN[i * 2]!) / COLUMN)));
      const hi = [l.x, l.z].map((v, i) => Math.min(COLUMNS - 1, Math.floor((v + l.range - VOX_MIN[i * 2]!) / COLUMN)));
      const beam = beamOf(l);
      for (let z = lo[1]!; z <= hi[1]!; z++)
        for (let x = lo[0]!; x <= hi[0]!; x++) if (!beam || ahead(beam, x, z)) array[COLUMN_BASE + (x + COLUMNS * z) * 2 + (id >> 5)]! |= (1 << (id & 31)) >>> 0;
    });
  }

  /** Queue the upload of whatever changed. */
  flush(): void {
    if (this.lost.size) this.refill();
    const { buffer } = this;
    buffer.clearUpdateRanges();
    const words = CELL_SLOTS / 2;
    const cells = [...this.dirty].sort((a, b) => a - b);
    let runs: [number, number][] = cells.map((c) => [c, c]);
    for (let gap = 4; gap === 4 || runs.length > RUNS; gap *= 2) {
      const joined: [number, number][] = [];
      for (const r of runs) {
        const last = joined.at(-1);
        if (last && r[0] - last[1] <= gap) last[1] = r[1];
        else joined.push(r);
      }
      runs = joined;
    }
    for (const [a, b] of runs) buffer.addUpdateRange(a * words, (b - a + 1) * words);
    buffer.addUpdateRange(COLUMN_BASE, COLUMNS * COLUMNS * 2);
    buffer.needsUpdate = true;
    this.dirty.clear();
  }

  /** Strongest lamps come first, so that a shader may stop early. */
  private insert(cell: number, id: number, r: Reach): void {
    const { slots, reach } = this;
    const at = cell * CELL_SLOTS;
    const n = slots[at]!;
    const [x, y, z] = [middle(cell % CELLS_X, 0), middle(Math.floor(cell / CELLS_X) % CELLS_Y, 1), middle(Math.floor(cell / (CELLS_X * CELLS_Y)), 2)];
    const own = weight(r, x, y, z);
    let i = n;
    while (i > 0 && weight(reach.get(slots[at + i]!)!, x, y, z) < own) i--;
    const full = n === CELL_SLOTS - 1;
    if (full) this.crowded.add(cell);
    if (i === CELL_SLOTS - 1) return;
    slots.copyWithin(at + i + 2, at + i + 1, at + (full ? n : n + 1));
    slots[at + i + 1] = id;
    if (!full) slots[at] = n + 1;
    this.dirty.add(cell);
  }

  private take(cell: number, id: number): void {
    const { slots } = this;
    const at = cell * CELL_SLOTS;
    const n = slots[at]!;
    for (let i = 1; i <= n; i++)
      if (slots[at + i] === id) {
        slots.copyWithin(at + i, at + i + 1, at + n + 1);
        slots[at] = n - 1;
        this.dirty.add(cell);
        if (this.crowded.has(cell)) this.lost.add(cell);
        return;
      }
  }

  /** Lamps have left crowded cells: see who else was waiting. In blocks of cells, as few of all lamps reach any one of them. */
  private refill(): void {
    const blocks = new Map<number, number[]>();
    for (const cell of this.lost) {
      const at = (cell % CELLS_X >> BLOCK) + 64 * ((Math.floor(cell / CELLS_X) % CELLS_Y >> BLOCK) + 64 * (Math.floor(cell / (CELLS_X * CELLS_Y)) >> BLOCK));
      const block = blocks.get(at);
      if (block) block.push(cell);
      else blocks.set(at, [cell]);
      this.slots[cell * CELL_SLOTS] = 0;
      this.crowded.delete(cell);
    }
    for (const [at, cells] of blocks) {
      const [x0, y0, z0] = [(at % 64) << BLOCK, (Math.floor(at / 64) % 64) << BLOCK, Math.floor(at / 4096) << BLOCK];
      const size = 1 << BLOCK;
      for (const [id, r] of this.reach) {
        if (r.x >= x0 + size || r.x + r.nx <= x0 || r.y >= y0 + size || r.y + r.ny <= y0 || r.z >= z0 + size || r.z + r.nz <= z0) continue;
        for (const cell of cells) {
          const h = (cell % CELLS_X) - r.x;
          const j = (Math.floor(cell / CELLS_X) % CELLS_Y) - r.y;
          const k = Math.floor(cell / (CELLS_X * CELLS_Y)) - r.z;
          if (h < 0 || j < 0 || k < 0 || h >= r.nx || j >= r.ny || k >= r.nz) continue;
          const i = h + r.nx * (j + r.ny * k);
          if (r.bits[i >> 5]! & (1 << (i & 31))) this.insert(cell, id, r);
        }
      }
    }
    this.lost.clear();
  }
}

const cellAt = (v: number, axis: 0 | 1 | 2): number => Math.max(0, Math.min((axis === 1 ? CELLS_Y : axis ? CELLS_Z : CELLS_X) - 1, Math.floor((v - VOX_MIN[axis]) / CELL)));
/** Middle of a cell along one axis, world metres. */
const middle = (cell: number, axis: 0 | 1 | 2): number => VOX_MIN[axis] + (cell + 0.5) * CELL;

function reachOf(light: Light, origin: Point): Reach {
  const { range } = light;
  const [x, y, z] = [cellAt(light.x - range, 0), cellAt(light.y - range, 1), cellAt(light.z - range, 2)];
  const [nx, ny, nz] = [cellAt(light.x + range, 0) - x + 1, cellAt(light.y + range, 1) - y + 1, cellAt(light.z + range, 2) - z + 1];
  return { light, peak: peakIntensity(light), origin, x, y, z, nx, ny, nz, bits: new Uint32Array(Math.ceil((nx * ny * nz) / 32)) };
}

/** How much a lamp matters in a cell. */
function weight({ light: l, peak }: Reach, x: number, y: number, z: number): number {
  const d2 = (l.x - x) ** 2 + (l.y - y) ** 2 + (l.z - z) ** 2;
  return (peak * Math.max(0, 1 - d2 / (l.range + BALL) ** 2)) / (d2 + 1);
}

/** From the middle of a cell to the voxels light is traced to, and a little more. */
const ASIDE = VOXEL / 2 + 0.01;

/** Whether light on its way from a point into a cell may cross a box. */
function crosses(b: Box, from: Point, x: number, y: number, z: number): boolean {
  let near = 0;
  let far = 1;
  for (let i = 0; i < 3; i++) {
    const start = from[i]!;
    const way = (i === 0 ? x : i === 1 ? y : z) - start;
    const lo = b[i]! - ASIDE - start;
    const hi = b[i + 3]! + ASIDE - start;
    if (Math.abs(way) < 1e-6) {
      if (lo > 0 || hi < 0) return false;
      continue;
    }
    near = Math.max(near, Math.min(lo / way, hi / way));
    far = Math.min(far, Math.max(lo / way, hi / way));
  }
  return near <= far;
}

/** Whether a cell touches the room a lamp hangs in. */
const indoors = (l: Light, x: number, y: number, z: number): boolean =>
  Math.max(0, Math.abs(l.x - x) - CELL / 2) ** 2 + Math.max(0, Math.abs(l.y - y) - CELL / 2) ** 2 + Math.max(0, Math.abs(l.z - z) - CELL / 2) ** 2 < INDOORS ** 2;

/** A beam seen from above: where it starts, its unit direction, sine and cosine of its spread. Null if it is steep and spreads to every side of the point below it. */
type Beam = readonly [x: number, z: number, dx: number, dz: number, sin: number, cos: number];

function beamOf(l: Light): Beam | null {
  const level = Math.sqrt(l.dir[0] ** 2 + l.dir[2] ** 2);
  if (l.kind !== 'spot' || Math.atan2(level, Math.abs(l.dir[1])) < l.angle + 0.1) return null;
  const spread = Math.min(1.5, Math.atan(Math.tan(Math.min(1.5, l.angle)) / level));
  return [l.x, l.z, l.dir[0] / level, l.dir[2] / level, Math.sin(spread), Math.cos(spread)];
}

/** Whether a beam may cross a column. */
function ahead(b: Beam, x: number, z: number): boolean {
  const dx = VOX_MIN[0] + (x + 0.5) * COLUMN - b[0];
  const dz = VOX_MIN[2] + (z + 0.5) * COLUMN - b[1];
  const along = dx * b[2] + dz * b[3];
  const side = Math.sqrt(Math.max(0, dx * dx + dz * dz - along * along));
  return side * b[5] - along * b[4] < COLUMN * Math.SQRT1_2;
}

/** Whether light may fall on the cell around a point: inside the range, and in front of or within the cone of one-sided lamps. */
function reaches(l: Light, x: number, y: number, z: number): boolean {
  const dx = x - l.x;
  const dy = y - l.y;
  const dz = z - l.z;
  const d2 = dx * dx + dy * dy + dz * dz;
  if (d2 > (l.range + BALL) ** 2) return false;
  if (l.kind === 'point' || l.kind === 'tube') return true;
  const along = dx * l.dir[0] + dy * l.dir[1] + dz * l.dir[2];
  if (l.kind === 'rect') return along > -BALL;
  // Sphere against cone.
  const side = Math.sqrt(Math.max(0, d2 - along * along));
  return side * Math.cos(l.angle) - along * Math.sin(l.angle) < BALL;
}
