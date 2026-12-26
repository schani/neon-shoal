import { type Engine, G, linear, type Vehicle, type View } from '../../engine';
import { DECK_Y, levelTop, Rng, type Town } from '../../model';
import { type Airspace, CLEAR, HALF_WIDTH, Pilot } from './airspace';
import type { Streets } from './carts';
import { attitude, Spring, wrap } from './motion';
import { BURNS, PAINTS } from './traffic';
import { trailBy } from './trails';

/** Seconds from one to the next. */
const EVERY = [14, 24] as const;
/** Metres in one frame that make a cut, and seconds after it in which something may already be on its way. */
const LEAP = 8;
const FRESH = 2;

/** Cars come down into a street this high above it, over its cables, keep this much more than their distance from roofs, and climb no steeper. */
const LOW = 13;
const SPARE = 0.7;
const STEEP = 0.4;
/** Metres to either side of the closest point, and between samples. */
const RUN = 84;
const STEP = 2;
/** Drones keep under the cables. */
const DRONE = 4.9;

interface Flyer {
  readonly key: number;
  craft: Vehicle;
  /** Drones find their own way under the cables. */
  pilot: Pilot | null;
  /** Where it is `s` metres on its way. */
  at: (s: number) => { x: number; y: number; z: number };
  length: number;
  s: number;
  cruise: number;
  /** How readily it leans, 1 a car. */
  nimble: number;
  yaw: number;
  pitch: Spring;
  roll: Spring;
  x: number;
  y: number;
  z: number;
}

/** What flies low over the street before a camera at eye level: a car that dips in between the houses, or a courier drone. */
export class Flybys {
  private readonly list: Flyer[] = [];
  private readonly rng = new Rng(5150);
  private readonly was = { x: Infinity, z: Infinity };
  private wait = 0;
  private fresh = 0;
  /** Clear of the numbers of the traffic, for the ear. */
  private keys = 1e6;

  constructor(
    private readonly engine: Engine,
    private readonly town: Town,
    private readonly sky: Airspace,
  ) {}

  get flyers(): readonly { key: number; x: number; y: number; z: number }[] {
    return this.list;
  }

  update(dt: number, tier: number, looker: { x: number; z: number; dx: number; dz: number } | null, view: View, streets: Streets): void {
    const eye = this.engine.camera.position;
    const cut = Math.hypot(eye.x - this.was.x, eye.z - this.was.z) > LEAP;
    Object.assign(this.was, { x: eye.x, z: eye.z });
    if (cut) [this.wait, this.fresh] = [0, FRESH];
    this.wait -= dt;
    this.fresh -= dt;
    if (this.wait <= 0 && looker && tier > 0) {
      const now = this.fresh > 0;
      const sent = this.rng.chance(0.5) ? this.car(looker, now) : this.drone(looker, view, streets, now);
      this.wait = sent ? this.rng.range(...EVERY) : now ? 0 : 1;
      if (sent) this.fresh = 0;
    }
    for (const f of [...this.list]) this.fly(f, dt);
  }

  /** Highest room over a place. */
  private top(x: number, z: number): number {
    const c = this.town.grid.cellAt(x, z);
    const t = c < 0 ? -1 : this.town.top(c);
    return t < 0 ? 0 : levelTop(t);
  }

  /** Along the street the camera looks into, or across it, whichever leaves it low for longest. */
  private car(looker: { x: number; z: number; dx: number; dz: number }, now: boolean): boolean {
    const { rng, sky } = this;
    const look = Math.atan2(looker.dx, looker.dz);
    let best: { x: number; z: number; yaw: number; tops: number[]; low: number } | null = null;
    for (let k = 0; k < 14; k++) {
      const away = rng.range(20, 42);
      const [side, yaw] = [rng.range(-6, 6), look + rng.range(-0.35, 0.35) + (rng.chance(0.4) ? Math.PI : 0)];
      const [x, z] = [looker.x + looker.dx * away + looker.dz * side, looker.z + looker.dz * away - looker.dx * side];
      const [dx, dz] = [Math.sin(yaw), Math.cos(yaw)];
      const tops = Array.from({ length: (RUN * 2) / STEP + 1 }, (_, i) => sky.over(x + dx * (i * STEP - RUN), z + dz * (i * STEP - RUN), CLEAR + HALF_WIDTH));
      const low = tops.filter((t, i) => Math.abs(i * STEP - RUN) < 26 && t < DECK_Y + LOW - CLEAR - SPARE).length;
      if (!best || low > best.low) best = { x, z, yaw, tops, low };
    }
    const { x, z, yaw, tops } = best!;
    const [dx, dz] = [Math.sin(yaw), Math.cos(yaw)];
    // Out of the street in time for whatever stands at its end.
    const way = Float32Array.from({ length: tops.length * 3 }, (_, i) => [x + dx * (Math.floor(i / 3) * STEP - RUN), DECK_Y + LOW, z + dz * (Math.floor(i / 3) * STEP - RUN)][i % 3]!);
    sky.clear(way, STEP, CLEAR + HALF_WIDTH, CLEAR + SPARE, STEEP, false);
    const at = (s: number) => {
      const t = Math.min(tops.length - 1.001, s / STEP);
      const i = Math.floor(t);
      return { x: x + dx * (s - RUN), y: way[i * 3 + 1]! + (way[i * 3 + 4]! - way[i * 3 + 1]!) * (t - i), z: z + dz * (s - RUN) };
    };
    const model = rng.pick(['sedan', 'taxi', 'van', 'sedan'] as const);
    const [paint, paint2] = model === 'taxi' ? [0xa8690f, 0x17181a] : rng.pick(PAINTS);
    return this.send(model, at, RUN * 2, now ? RUN * 0.8 : 0, rng.range(8, 10), 1, { paint: linear(paint), paint2: linear(paint2), glow: rng.pick(BURNS), cabin: rng.range(0.3, 0.6), thrust: 0.75 });
  }

  /** From out of sight to out of sight along the street. */
  private drone(looker: { x: number; z: number; dx: number; dz: number }, view: View, streets: Streets, now: boolean): boolean {
    const { rng, town } = this;
    const { street } = streets;
    if (!street) return false;
    const away = rng.range(8, 16);
    const via = street.at(town, looker.x + looker.dx * away, looker.z + looker.dz * away);
    const middle = (s: number): [number, number] => [(street.sx[s * 4]! + street.sx[s * 4 + 2]!) / 2, (street.sz[s * 4]! + street.sz[s * 4 + 2]!) / 2];
    const trail = via < 0 ? null : trailBy(street, via, (s) => !streets.seen(s) || !view.sees(middle(s)[0], DECK_Y + 4, middle(s)[1], 5) || this.top(...middle(s)) > DECK_Y, rng, null, looker);
    if (!trail) return false;
    const y = DECK_Y + DRONE + rng.range(-0.3, 0.5);
    return this.send('courier', (s) => ({ ...trail.at(s), y: y + 0.12 * Math.sin(s * 0.4) }), trail.length, now ? trail.length * 0.35 : 0, rng.range(4, 5.5), 1.6, { paint: linear(rng.pick([0x9a978c, 0xa8690f, 0x3a4248, 0x7a2f22])), paint2: linear(0x202326), spin: 1 });
  }

  private send(model: 'sedan' | 'taxi' | 'van' | 'courier', at: Flyer['at'], length: number, s: number, cruise: number, nimble: number, look: Partial<Omit<Vehicle, 'model' | 'matrix'>>): boolean {
    const craft = this.engine.fleet.add(model, { seed: this.rng.next(), dirt: this.rng.range(0.4, 0.9), ...look });
    if (!craft) return false;
    const [a, b] = [at(s), at(s + 1)];
    this.list.push({ key: this.keys++, craft, pilot: model === 'courier' ? null : new Pilot(), at, length, s, cruise, nimble, yaw: Math.atan2(b.x - a.x, b.z - a.z), pitch: new Spring(), roll: new Spring(), ...a });
    craft.presence = s ? 1 : 0;
    return true;
  }

  private fly(f: Flyer, dt: number): void {
    const { craft, pilot } = f;
    f.s += f.cruise * dt;
    if (f.s >= f.length) {
      this.engine.fleet.remove(craft);
      this.list.splice(this.list.indexOf(f), 1);
      return;
    }
    craft.presence = Math.max(0, Math.min(1, craft.presence + dt * (f.length - f.s < f.cruise ? -1 : 1)));
    const [here, next] = [f.at(f.s), f.at(Math.min(f.length, f.s + f.cruise * 0.35))];
    pilot?.steer((t) => f.at(Math.min(f.length, f.s + f.cruise * t)), (p) => this.sky.over(p.x, p.z, CLEAR + HALF_WIDTH) + CLEAR + SPARE / 2, dt);
    const up = pilot?.up ?? 0;
    const climb = (here.y + up - f.y) / dt;
    Object.assign(f, { x: here.x, y: here.y + up, z: here.z });
    const flat = Math.hypot(next.x - here.x, next.z - here.z) || 1;
    const bend = flat > 0.1 ? wrap(Math.atan2(next.x - here.x, next.z - here.z) - f.yaw) : 0;
    f.yaw = wrap(f.yaw + bend * (1 - Math.exp(-dt * 6)));
    const sway = Math.sin(G.time.value * 0.9 + craft.seed * 40);
    f.pitch.update(Math.atan2(climb, f.cruise) * 0.7 - 0.07 * f.nimble, dt, 4, 0.8);
    f.roll.update(Math.max(-0.4, Math.min(0.4, -bend * 1.3 * f.nimble)), dt, 5, 0.8);
    attitude(craft.matrix, f.x, f.y + sway * 0.06, f.z, f.yaw, f.pitch.value, f.roll.value + sway * 0.015);
  }
}
