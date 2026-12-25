import { type ContactShadows, type Engine, linear, type Vehicle } from '../../engine';
import { Rng } from '../../model';
import type { Anchor } from '../formations/anchors';
import { attitude } from './motion';
import { PAINTS } from './traffic';

/** Cars left standing, engine off, where a formation has room for one. */
export class Parked {
  private readonly cars = new Map<string, { craft: Vehicle; at: Anchor }>();

  constructor(private readonly engine: Engine) {}

  replan(places: readonly Anchor[]): void {
    const stands = new Map(places.filter((a) => a.kind === 'stand').map((a) => [a.id, a]));
    for (const [id, { craft }] of this.cars)
      if (!stands.has(id)) {
        this.engine.fleet.remove(craft);
        this.cars.delete(id);
      }
    for (const [id, at] of stands) {
      const rng = new Rng(Math.round(at.x * 31 + at.z * 17));
      const [paint, paint2] = rng.pick(PAINTS);
      const craft = this.cars.get(id)?.craft ?? this.engine.fleet.add('sedan', { paint: linear(paint), paint2: linear(paint2), glow: [1, 0.55, 0.24], seed: rng.next(), dirt: rng.range(0.7, 1), cabin: 0 });
      if (!craft) return;
      craft.presence = craft.gear = 1;
      craft.lamps = craft.thrust = 0;
      attitude(craft.matrix, at.x, at.y, at.z, at.yaw + Math.PI, 0, 0);
      this.cars.set(id, { craft, at });
    }
  }

  update(contact: ContactShadows): void {
    for (const { at } of this.cars.values()) contact.add(at.x, at.y, at.z, at.yaw, 1.7, 2.8, 0.55);
  }
}
