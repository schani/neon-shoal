import { type Edit, levelTop, type Town } from '../../model';
import { type Point, Spring } from './motion';

/** Texels of a metre, over all that can be built on. */
const SIZE = 330;
const HALF = SIZE / 2;
/** What a new room may put on its roof before it is drawn. */
const FURNITURE = 2;
/** Boxes looked at per step of a survey. */
const STRIDE = 4000;
/** Directions in which rooms are looked for. */
const AROUND = 12;
/** Nothing flies this low. */
const LOW = 6;

/** Metres that flying vehicles keep from buildings, and what they keep above them, so that one more storey still leaves as much. */
export const CLEAR = 4;
export const ROOMY = CLEAR + 3.8;
/** Half the width of a car. */
export const HALF_WIDTH = 1.25;

/** Seconds that a pilot looks ahead, and between looks; metres a second at which they plan to climb. */
const AHEAD = 3.2;
const LOOK = 0.32;
const CLIMB = 4;
/** Metres over which a way bends from up to down. */
const CREST = 12;
/** Hardest pull up and drop, m/s². */
const RISE = 11;
const FALL = 6;
/** Every so many frames they do. */
const GLANCE = 4;

/** Who draws the city: boxes of six numbers each, lowest corner and highest, around all it consists of. */
export interface Drawn {
  boxes(each: (boxes: Float32Array) => void): void;
}

/** How high the city stands, metre by metre, with its masts, signs and wires. */
export class Airspace {
  private peak = new Float32Array(SIZE * SIZE);
  private next = new Float32Array(SIZE * SIZE);
  /** Cells that grew during a survey. */
  private grown = new Set<number>();

  constructor(
    private readonly town: Town,
    private readonly drawn: Drawn,
  ) {
    town.onChange((edits: readonly Edit[]) => {
      for (const { cell, to } of edits) if (to) this.grow(cell);
    });
  }

  /** New rooms stand in the way at once. */
  private grow(cell: number): void {
    this.grown.add(cell);
    const { quads, verts } = this.town.grid;
    const corners = [0, 1, 2, 3].map((k) => quads[cell * 4 + k]! * 2);
    const [xs, zs] = [corners.map((v) => verts[v]!), corners.map((v) => verts[v + 1]!)];
    stamp(this.peak, Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs), levelTop(this.town.top(cell)) + FURNITURE);
  }

  /** Take in what has been drawn, a little per step. */
  *survey(): Generator<void> {
    const { next, grown } = this;
    grown.clear();
    next.fill(0);
    const all: Float32Array[] = [];
    this.drawn.boxes((boxes) => all.push(boxes));
    let n = 0;
    for (const b of all) {
      for (let i = 0; i < b.length; i += 6, n++) if (b[i + 4]! > LOW) stamp(next, b[i]!, b[i + 2]!, b[i + 3]!, b[i + 5]!, b[i + 4]!);
      if (n < STRIDE) continue;
      n = 0;
      yield;
    }
    [this.peak, this.next] = [next, this.peak];
    for (const cell of [...grown]) this.grow(cell);
  }

  /** The highest thing within `reach` metres of a place. */
  over(x: number, z: number, reach: number): number {
    const { peak } = this;
    const [u, v] = [x + HALF, z + HALF];
    let top = 0;
    for (let j = Math.max(0, Math.floor(v - reach)); j <= Math.min(SIZE - 1, Math.floor(v + reach)); j++) {
      const dz = Math.max(0, j - v, v - j - 1);
      const half = Math.sqrt(Math.max(0, reach * reach - dz * dz));
      const to = Math.min(SIZE - 1, Math.floor(u + half));
      for (let i = Math.max(0, Math.floor(u - half)); i <= to; i++) if (peak[j * SIZE + i]! > top) top = peak[j * SIZE + i]!;
    }
    return top;
  }

  /** Top of the rooms at a place. */
  roof({ x, z }: Point): number {
    const cell = this.town.grid.cellAt(x, z);
    return cell < 0 ? 0 : levelTop(this.town.top(cell));
  }

  /** Whether a room reaches higher than a place, there or within `reach` metres. */
  inside({ x, y, z }: Point, reach: number): boolean {
    for (let i = 0; i <= 2 * AROUND; i++) {
      const r = i ? (i > AROUND ? reach : reach / 2) : 0;
      const a = (i / AROUND) * Math.PI * 2;
      if (this.roof({ x: x + Math.cos(a) * r, y, z: z + Math.sin(a) * r }) > y) return true;
    }
    return false;
  }

  /** Heights along a way, `gap` metres apart, raised until they clear the city, and climbing no steeper than `steep`. */
  clear(points: Float32Array, gap: number, reach: number, margin: number, steep: number, closed: boolean): void {
    const n = points.length / 3;
    const least = Float32Array.from({ length: n }, (_, i) => Math.max(points[i * 3 + 1]!, this.over(points[i * 3]!, points[i * 3 + 2]!, reach) + margin));
    const at = (i: number): number => (closed ? (i + n) % n : Math.max(0, Math.min(n - 1, i)));
    for (let lap = 0; lap < 2; lap++) {
      for (let i = 0; i < n; i++) least[i] = Math.max(least[i]!, least[at(i - 1)]! - steep * gap);
      for (let i = n - 1; i >= 0; i--) least[i] = Math.max(least[i]!, least[at(i + 1)]! - steep * gap);
    }
    // Round over the top: as high as anything within CREST, evened out over as much.
    const reaching = Math.round(CREST / gap);
    const around = Array.from({ length: reaching * 2 + 1 }, (_, i) => i - reaching);
    const high = least.map((_, i) => Math.max(...around.map((e) => least[at(i + e)]!)));
    const ys = high.map((_, i) => around.reduce((sum, e) => sum + high[at(i + e)]! * (reaching + 1 - Math.abs(e)), 0) / (reaching + 1) ** 2);
    for (let i = 0; i < n; i++) points[i * 3 + 1] = ys[i]!;
  }
}

function stamp(peak: Float32Array, x0: number, z0: number, x1: number, z1: number, top: number): void {
  const [i0, i1] = [Math.max(0, Math.floor(x0 + HALF)), Math.min(SIZE - 1, Math.floor(x1 + HALF))];
  const [j0, j1] = [Math.max(0, Math.floor(z0 + HALF)), Math.min(SIZE - 1, Math.floor(z1 + HALF))];
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (peak[j * SIZE + i]! < top) peak[j * SIZE + i] = top;
}

/** A pilot who climbs before anything comes too close, and comes down again where there is room. */
export class Pilot {
  /** Metres above the way that is meant. */
  up = 0;
  private readonly rise = new Spring();
  private started = false;
  /** As high as seen in the last look ahead, and frames since. */
  private seen = 0;
  private since = 0;

  /** `way` says where that will be in `t` seconds, `least` how high to be at a place. */
  steer(way: (t: number) => Point, least: (p: Point) => number, dt: number): void {
    if (this.since++ % GLANCE === 0) {
      this.seen = 0;
      for (let t = 0; t <= AHEAD; t += LOOK) {
        const p = way(t);
        this.seen = Math.max(this.seen, least(p) - p.y - CLIMB * Math.max(0, t - LOOK));
      }
    }
    const up = this.seen;
    if (!this.started) this.rise.value = up;
    this.started = true;
    const was = this.rise.velocity;
    const higher = up > this.rise.value;
    this.rise.update(up, dt, higher ? 5 : 1.4);
    // As hard as belts allow.
    const change = Math.max(-FALL * dt, Math.min(RISE * dt, this.rise.velocity - was));
    this.rise.value += (was + change - this.rise.velocity) * dt;
    this.rise.velocity = was + change;
    this.up = Math.max(0, this.rise.value);
  }
}
