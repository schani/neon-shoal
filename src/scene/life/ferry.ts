import type { Anchor as StreetAnchor } from '../../engine';
import { DECK_Y } from '../../model';
import type { Helm } from './boats';
import { laid, type Needs, type SeaChart, type Track } from './fairway';
import type { Point } from './motion';
import type { Handling, Pose } from './ship';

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

/** Metres from the quay to the middle of a boat that lies at the steps, off them, and along the flight. */
const CLOSE = 2.35;
const OFF = 4;
export const DOWN = 2.3;
/** Metres out where a boat comes into sight. */
const FAR = 62;

interface Call {
  arrive: Track;
  leave: Track;
  /** Alongside, and off the quay before and after. */
  lie: Pose;
  off: Pose;
  ashore: Point[];
}

/** In to the steps and away again, whichever way round is free. */
export function call(sea: SeaChart, steps: StreetAnchor, needs: Needs, { length, beam }: Handling, barred: (x: number, z: number) => boolean): Call | null {
  const [dx, dz] = [steps.dx, steps.dz];
  const [ax, az] = [dz, -dx];
  const at = (out: number, along: number, y = 0): Point => ({ x: steps.x + dx * out + ax * along, y, z: steps.z + dz * out + az * along });
  for (const s of [1, -1]) {
    const yaw = Math.atan2(ax * s, az * s);
    const [lie, off] = [{ ...at(CLOSE, DOWN), yaw }, { ...at(OFF, DOWN), yaw }];
    if (barred(lie.x, lie.z) || !sea.fits(off, length / 2, beam / 2, 0.2) || !sea.fits(lie, length / 2, beam / 2, 0)) continue;
    const [from, to] = [at(FAR, DOWN - s * 34), at(FAR, DOWN + s * 38)];
    const arrive = laid(sea.way([{ ...from, yaw: Math.atan2(off.x - from.x, off.z - from.z) }, { ...off, fixed: true }], needs, false));
    const leave = arrive && laid(sea.way([{ ...off, fixed: true }, { ...to, yaw: 0 }], needs, false));
    if (leave) return { arrive, leave, lie, off, ashore: [at(0.6, 2.1, 0.35), at(0.55, 0.1, DECK_Y), at(-0.7, -0.55, DECK_Y)] };
  }
  return null;
}
