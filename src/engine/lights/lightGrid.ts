import { StorageBufferAttribute } from 'three/webgpu';
import { VOX_MIN } from '../gi/grid';
import { CELL, CELL_COUNT, CELL_SLOTS, CELL_VOXELS, CELLS_X, CELLS_Y, CELLS_Z, COLUMN, COLUMN_BASE, COLUMNS, INDOORS, MAX_MOVING } from './lamps.wgsl';
import { type Light, peakIntensity } from './light';

export type Point = readonly [number, number, number];

const SIZE = [CELLS_X, CELLS_Y, CELLS_Z] as const;
/** Radius of a cell's bounding sphere. */
const BALL = (CELL * Math.sqrt(3)) / 2;
/** Dirty runs beyond this many are uploaded in one piece. */
const RUNS = 160;

/**
 * Which lamps matter where: a world-space grid of 3 m cells, each with the 23 lamps that matter most. World space, unlike view-space clusters,
 * serves every camera, the sea's mirror, the fog and the bounce tracer, and costs nothing while the city stands still.
 */
export class LightGrid {
  readonly buffer = new StorageBufferAttribute(new Uint32Array(COLUMN_BASE + COLUMNS * COLUMNS * 2), 1);
  private readonly slots = new Uint16Array(this.buffer.array.buffer, 0, CELL_COUNT * CELL_SLOTS);
  private readonly dirty = new Set<number>();
  /** Cells that had to turn a lamp away. */
  private readonly crowded = new Set<number>();

  constructor(
    private readonly lights: readonly (Light | null)[],
    /** Whether any light gets from a point to a cell, whose lowest corner is given in voxels. */
    private readonly sees: (from: Point, x: number, y: number, z: number) => boolean,
    private readonly origin: (id: number) => Point,
  ) {}

  add(id: number): void {
    const from = this.origin(id);
    const light = this.lights[id]!;
    this.each(light, (cell, x, y, z) => {
      if (indoors(light, cell) || this.sees(from, x * CELL_VOXELS, y * CELL_VOXELS, z * CELL_VOXELS)) this.insert(cell, id);
    });
  }

  remove(id: number, light: Light): void {
    this.each(light, (cell) => {
      const { slots } = this;
      const at = cell * CELL_SLOTS;
      const n = slots[at]!;
      for (let i = 1; i <= n; i++)
        if (slots[at + i] === id) {
          slots[at + i] = slots[at + n]!;
          slots[at] = n - 1;
          this.dirty.add(cell);
          break;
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
      for (let z = lo[1]!; z <= hi[1]!; z++)
        for (let x = lo[0]!; x <= hi[0]!; x++) if (ahead(l, x, z)) array[COLUMN_BASE + (x + COLUMNS * z) * 2 + (id >> 5)]! |= (1 << (id & 31)) >>> 0;
    });
  }

  /** Queue the upload of whatever changed. */
  flush(): void {
    for (const cell of this.crowded) if (this.slots[cell * CELL_SLOTS]! < CELL_SLOTS - 1) this.refill(cell);
    const { buffer } = this;
    buffer.clearUpdateRanges();
    const words = CELL_SLOTS / 2;
    const cells = [...this.dirty].sort((a, b) => a - b);
    for (const c of cells) this.rank(c);
    const runs: [number, number][] = [];
    for (const c of cells) {
      const last = runs.at(-1);
      if (last && c - last[1] <= 4) last[1] = c;
      else runs.push([c, c]);
    }
    if (runs.length > RUNS) buffer.addUpdateRange(cells[0]! * words, (cells.at(-1)! - cells[0]! + 1) * words);
    else for (const [a, b] of runs) buffer.addUpdateRange(a * words, (b - a + 1) * words);
    buffer.addUpdateRange(COLUMN_BASE, COLUMNS * COLUMNS * 2);
    buffer.needsUpdate = true;
    this.dirty.clear();
  }

  private insert(cell: number, id: number): void {
    const { slots, lights } = this;
    const at = cell * CELL_SLOTS;
    const n = slots[at]!;
    // A lamp still waiting for its veil may have come in with a refill.
    if (slots.subarray(at + 1, at + 1 + n).includes(id)) return;
    this.dirty.add(cell);
    if (n < CELL_SLOTS - 1) {
      slots[at + n + 1] = id;
      slots[at] = n + 1;
      return;
    }
    // Full: the faintest lamp gives way.
    this.crowded.add(cell);
    let least = this.weight(cell, lights[id]!);
    let worst = 0;
    for (let i = 1; i <= n; i++) {
      const w = this.weight(cell, lights[slots[at + i]!]!);
      if (w < least) [least, worst] = [w, i];
    }
    if (worst) slots[at + worst] = id;
  }

  /** A lamp has left a crowded cell: see who else was waiting. */
  private refill(cell: number): void {
    const [x, y, z] = centre(cell);
    this.slots[cell * CELL_SLOTS] = 0;
    this.crowded.delete(cell);
    const corner = place(cell).map((v) => v * CELL_VOXELS) as [number, number, number];
    this.lights.forEach((l, id) => {
      if (l && id >= MAX_MOVING && reaches(l, x, y, z) && within(place(cell), box(l)) && (indoors(l, cell) || this.sees(this.origin(id), ...corner))) this.insert(cell, id);
    });
  }

  /** Strongest lamps first, so that a shader may stop early. */
  private rank(cell: number): void {
    const { slots, lights } = this;
    const at = cell * CELL_SLOTS + 1;
    const n = slots[at - 1]!;
    if (n < 2) return;
    const ids = slots.slice(at, at + n);
    const weights = new Map(Array.from(ids, (id) => [id, this.weight(cell, lights[id]!)]));
    slots.set(ids.sort((a, b) => weights.get(b)! - weights.get(a)!), at);
  }

  private weight(cell: number, l: Light): number {
    const [x, y, z] = centre(cell);
    const d2 = (l.x - x) ** 2 + (l.y - y) ** 2 + (l.z - z) ** 2;
    return (peakIntensity(l) * Math.max(0, 1 - d2 / (l.range + BALL) ** 2)) / (d2 + 1);
  }

  /** Every cell the light may touch. */
  private each(l: Light, fn: (cell: number, x: number, y: number, z: number) => void): void {
    const [lo, hi] = box(l);
    for (let z = lo[2]!; z <= hi[2]!; z++)
      for (let y = lo[1]!; y <= hi[1]!; y++)
        for (let x = lo[0]!; x <= hi[0]!; x++) {
          const at = (v: number, i: number) => VOX_MIN[i]! + (v + 0.5) * CELL;
          if (reaches(l, at(x, 0), at(y, 1), at(z, 2))) fn(x + CELLS_X * (y + CELLS_Y * z), x, y, z);
        }
  }
}

/** First and last cell along each axis within range of a light. */
const box = (l: Light): [Point, Point] => {
  const p = [l.x, l.y, l.z];
  const at = (v: number, i: number) => Math.max(0, Math.min(SIZE[i]! - 1, Math.floor((v - VOX_MIN[i]!) / CELL)));
  return [p.map((v, i) => at(v - l.range, i)), p.map((v, i) => at(v + l.range, i))] as unknown as [Point, Point];
};
const within = (p: Point, [lo, hi]: readonly [Point, Point]): boolean => p.every((v, i) => v >= lo[i]! && v <= hi[i]!);
const place = (cell: number): Point => [cell % CELLS_X, Math.floor(cell / CELLS_X) % CELLS_Y, Math.floor(cell / (CELLS_X * CELLS_Y))];
const centre = (cell: number): Point => place(cell).map((v, i) => VOX_MIN[i]! + (v + 0.5) * CELL) as [number, number, number];

/** Whether a beam may cross a column, seen from above. */
function ahead(l: Light, x: number, z: number): boolean {
  const level = Math.hypot(l.dir[0], l.dir[2]);
  // Steep beams spread to every side of the point below them.
  if (l.kind !== 'spot' || Math.atan2(level, Math.abs(l.dir[1])) < l.angle + 0.1) return true;
  const dx = VOX_MIN[0] + (x + 0.5) * COLUMN - l.x;
  const dz = VOX_MIN[2] + (z + 0.5) * COLUMN - l.z;
  const along = (dx * l.dir[0] + dz * l.dir[2]) / level;
  const side = Math.sqrt(Math.max(0, dx * dx + dz * dz - along * along));
  const spread = Math.min(1.5, Math.atan(Math.tan(Math.min(1.5, l.angle)) / level));
  return side * Math.cos(spread) - along * Math.sin(spread) < COLUMN * Math.SQRT1_2;
}

/** Whether a cell touches the room a lamp hangs in. */
const indoors = (l: Light, cell: number): boolean => {
  const c = centre(cell);
  return [l.x, l.y, l.z].reduce((sum, v, i) => sum + Math.max(0, Math.abs(v - c[i]!) - CELL / 2) ** 2, 0) < INDOORS ** 2;
};

/** Whether light may fall on the cell around a point: inside the range, and in front of or within the cone of one-sided lamps. */
function reaches(l: Light, x: number, y: number, z: number): boolean {
  const [dx, dy, dz] = [x - l.x, y - l.y, z - l.z];
  const d2 = dx * dx + dy * dy + dz * dz;
  if (d2 > (l.range + BALL) ** 2) return false;
  if (l.kind === 'point' || l.kind === 'tube') return true;
  const along = dx * l.dir[0] + dy * l.dir[1] + dz * l.dir[2];
  if (l.kind === 'rect') return along > -BALL;
  // Sphere against cone.
  const side = Math.sqrt(Math.max(0, d2 - along * along));
  return side * Math.cos(l.angle) - along * Math.sin(l.angle) < BALL;
}
