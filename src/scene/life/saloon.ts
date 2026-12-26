import { BENCHES } from '../../engine';
import { Rng } from '../../model';
import type { Doing } from './acting';
import type { Helm } from './boats';
import type { Point } from './motion';

/** Metres between two on a bench, and from the middle of a bench to where they sit. */
const ELBOW = 0.82;
const BACK = -0.02;
/** Share of the places taken by the window and by the aisle. */
const TAKEN = [0.48, 0.16] as const;
/** Those who stand: which deck, to port, ahead, turned to port, and what with. */
const STANDING: readonly (readonly [0 | 1, number, number, number, Doing])[] = [
  [1, 1.05, 6.25, 1.3, 'browse'], [1, -1.05, 4.25, -1.8, 'phone'], [1, 1.5, 8.7, 0.7, 'browse'], [1, -1.9, -8.6, 3.6, 'phone'], [0, 1.05, -4.3, 1.9, 'browse'], [0, -1.05, 6.9, -1.1, 'phone'],
];

/** Who travels in the saloons of a ferry. */
export class Saloon {
  readonly seats: Helm[] = [];
  /** Of each: to port, up, ahead, and turned to port. */
  private readonly places: (readonly [number, number, number, number])[] = [];

  constructor(seed: number) {
    const r = new Rng(Math.floor(seed * 1e6) + 5);
    for (const floor of BENCHES.floors)
      for (const [ahead, way] of BENCHES.rows)
        for (const side of [-1, 1])
          for (const [k, share] of TAKEN.entries()) if (r.chance(share)) this.put([side * (BENCHES.across + (0.5 - k) * ELBOW), floor, ahead + way * BACK, (way < 0 ? Math.PI : 0) + r.range(-0.12, 0.12)], BENCHES.seat, 'sit');
    for (const [deck, across, ahead, turn, doing] of STANDING) this.put([across, BENCHES.floors[deck], ahead, turn], 0, doing);
  }

  private put(place: readonly [number, number, number, number], seat: number, doing: Doing): void {
    this.places.push(place);
    this.seats.push({ x: 0, y: -9, z: 0, yaw: 0, seat, doing });
  }

  /** Where everybody is now that the hull has moved; `on` puts a point of the ship into the world. */
  carry(on: (across: number, up: number, ahead: number) => Point, yaw: number): void {
    this.places.forEach(([across, up, ahead, turn], i) => {
      const { x, y, z } = on(across, up, ahead);
      Object.assign(this.seats[i]!, { x, y, z, yaw: yaw + turn });
    });
  }
}
