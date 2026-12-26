import type { Anchor as StreetAnchor } from '../../engine';
import { DECK_Y, type Town } from '../../model';
import type { Helm } from './boats';
import { hermite, type Point } from './motion';

/** Somebody on the way here by boat. */
export interface Passage {
  /** Where they stand while aboard. */
  readonly seat: Helm;
  /** From the gunwale to the top of the steps, once the boat lies still. */
  ashore: Point[] | null;
  /** On the deck of a large boat: to port, ahead of its middle, and turned to port. */
  readonly stand?: readonly [number, number, number];
  /** The boat has gone without having put them ashore. */
  lost?: boolean;
}

/** Path of a boat across open water, measured in metres. */
export class Course {
  readonly length: number;
  /** x, z and distance so far. */
  private readonly at: [number, number, number][] = [];

  constructor(from: Point, away: Point, to: Point, into: Point) {
    const p: Point = { x: 0, y: 0, z: 0 };
    let s = 0;
    for (let i = 0; i <= 48; i++) {
      hermite(from, away, to, into, i / 48, p);
      const last = this.at.at(-1);
      if (last) s += Math.hypot(p.x - last[0], p.z - last[1]);
      this.at.push([p.x, p.z, s]);
    }
    this.length = s;
  }

  /** Position and heading after s metres. */
  sample(s: number): { x: number; z: number; yaw: number } {
    const j = Math.max(1, this.at.findIndex((p) => p[2] >= s) + 1 || this.at.length) - 1 || 1;
    const [a, b] = [this.at[j - 1]!, this.at[j]!];
    const t = Math.max(0, Math.min(1, (s - a[2]) / (b[2] - a[2] || 1)));
    return { x: a[0] + (b[0] - a[0]) * t, z: a[1] + (b[1] - a[1]) * t, yaw: Math.atan2(b[0] - a[0], b[1] - a[1]) };
  }

  /** Nothing has been built within `beam` metres of it, and nothing else is `barred`. */
  clear(town: Town, beam: number, barred: (x: number, z: number) => boolean): boolean {
    return this.at.every(([x, z]) => !barred(x, z) && [[0, 0], [beam, 0], [-beam, 0], [0, beam], [0, -beam]].every(([i, j]) => town.top(town.grid.cellAt(x + i!, z + j!)) < 0));
  }
}

/** Metres from the quay to the middle of a boat that lies at the steps, and along the flight. */
const OFF = 2.35;
const DOWN = 2.3;
/** Metres out where a boat comes into sight. */
const FAR = 42;

/** In to the steps and away again, whichever way round is free. */
export function call(town: Town, steps: StreetAnchor, barred: (x: number, z: number) => boolean): { arrive: Course; leave: Course; ashore: Point[] } | null {
  const [dx, dz] = [steps.dx, steps.dz];
  const [ax, az] = [dz, -dx];
  const at = (out: number, along: number, y = 0): Point => ({ x: steps.x + dx * out + ax * along, y, z: steps.z + dz * out + az * along });
  const way = (out: number, along: number): Point => ({ x: dx * out + ax * along, y: 0, z: dz * out + az * along });
  for (const s of [1, -1]) {
    const lies = at(OFF, DOWN);
    const arrive = new Course(at(FAR, DOWN - s * 26), way(-FAR * 1.1, s * 6), lies, way(0, s * 26));
    const leave = new Course(lies, way(0, s * 22), at(FAR, DOWN + s * 30), way(FAR * 1.1, s * 8));
    if (arrive.clear(town, 1.1, barred) && leave.clear(town, 1.1, barred)) return { arrive, leave, ashore: [at(0.6, 2.1, 0.35), at(0.55, 0.1, DECK_Y), at(-0.7, -0.55, DECK_Y)] };
  }
  return null;
}
