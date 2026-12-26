import { type ContactShadows, type Engine, G, linear, RIDER, type Vehicle, type View } from '../../engine';
import { DECK_Y, Rng, type Town } from '../../model';
import type { Ground } from '../architecture/streetPlan';
import type { Helm } from './boats';
import { attitude, Spring, wrap } from './motion';
import type { Pavement } from './pavement';
import { type Trail, trailBy } from './trails';

/** Something on wheels in a street: its middle, the unit vector ahead, metres per second, and half its width. People make way for it. */
export interface Cart {
  x: number;
  z: number;
  dx: number;
  dz: number;
  speed: number;
  half: number;
  /** Whether it has yet to come past a place. */
  passes?(x: number, z: number): boolean;
}

/** People clear the way of a cart from this many metres off, and leave this much to its sides. */
const MAKE_WAY = 8;
const ELBOW = 0.65;
/** Metres that somebody at a place has to step aside for a cart to pass. */
export function inWay({ x: cx, z: cz, dx, dz, half }: Cart, x: number, z: number): number {
  const [ox, oz] = [x - cx, z - cz];
  const along = ox * dx + oz * dz;
  return along < -0.8 || along > MAKE_WAY ? 0 : Math.max(0, half + ELBOW - Math.abs(ox * dz - oz * dx));
}

/** What the crowd knows about the streets. */
export interface Streets {
  readonly street: Pavement | null;
  /** Whether the camera could see into street `s`. */
  seen(s: number): boolean;
  /** Metres free before a cart, `reach` at most. */
  room(cart: Cart, reach: number): number;
  /** How many people stay where they are about a place; no end of them where nothing may pass. */
  still(x: number, z: number): number;
}

const MOST = 3;
/** Seconds from one to the next. */
const EVERY = [13, 22] as const;
/** Metres per second in a crowded street, and from the camera beyond which one may appear and vanish. */
const PACE = 2.7;
const FAR = 75;
/** Metres in one frame that make a cut, and seconds after it in which somebody may already be on the way. */
const LEAP = 8;
const FRESH = 2;
/** Streets tried for a way through. */
const TRIES = 10;
/** Seconds until somebody who will not move is squeezed past. */
const PATIENCE = 2;
const LACQUERS = [0x8c2c24, 0xd6cbb0, 0x2f5a48, 0x2f4866, 0x17181a, 0xb07a1c].map(linear);
const BOXES = [0x23605c, 0xb8881c, 0xa83c22, 0xc9c5b8].map(linear);

interface Ride extends Cart {
  craft: Vehicle;
  trail: Trail;
  s: number;
  cruise: number;
  /** Seconds that somebody has been in the way. */
  stuck: number;
  lean: Spring;
  helm: Helm;
}

/** Couriers on scooters who pick their way through the crowd, one every now and then through the street before the camera. */
export class Carts {
  readonly list: Ride[] = [];
  private readonly rng = new Rng(612);
  private street: Pavement | null = null;
  private wait = 0;
  private fresh = 0;
  private readonly was = { x: Infinity, z: Infinity };

  constructor(
    private readonly engine: Engine,
    private readonly town: Town,
    private readonly ground: Ground,
  ) {}

  get riders(): readonly Helm[] {
    return this.list.map((r) => r.helm);
  }

  /** `looker`: a camera or player at eye level, and which way they look. */
  update(dt: number, tier: number, looker: { x: number; z: number; dx: number; dz: number } | null, view: View, contact: ContactShadows, streets: Streets): void {
    const { street } = streets;
    const eye = this.engine.camera.position;
    const cut = Math.hypot(eye.x - this.was.x, eye.z - this.was.z) > LEAP;
    Object.assign(this.was, { x: eye.x, z: eye.z });
    if (!street) return;
    const visible = (s: number): boolean => {
      const [x, z] = [(street.sx[s * 4]! + street.sx[s * 4 + 2]!) / 2, (street.sz[s * 4]! + street.sz[s * 4 + 2]!) / 2];
      return streets.seen(s) && Math.hypot(x - eye.x, z - eye.z) < FAR && view.sees(x, DECK_Y + 1, z, 5);
    };
    if (street !== this.street) for (const r of [...this.list]) if (r.trail.x.some((x, i) => street.at(this.town, x, r.trail.z[i]!) < 0)) this.drop(r);
    this.street = street;
    if (cut) {
      for (const r of [...this.list]) if (!visible(street.at(this.town, r.x, r.z))) this.drop(r);
      this.wait = 0;
      this.fresh = FRESH;
    }
    this.wait -= dt;
    this.fresh -= dt;
    // Whoever poses for the picture takes their places first.
    if (this.wait <= 0 && !cut && this.list.length < MOST && tier > 0) {
      const sent = this.launch(street, streets, visible, looker, this.fresh > 0);
      this.wait = sent ? this.rng.range(...EVERY) : this.fresh > 0 ? 0 : 0.5;
      if (sent) this.fresh = 0;
    }
    for (const r of [...this.list]) this.ride(r, dt, looker, contact, streets);
  }

  private launch(street: Pavement, streets: Streets, visible: (s: number) => boolean, looker: { x: number; z: number; dx: number; dz: number } | null, now: boolean): boolean {
    const { rng, engine } = this;
    const focus = G.focus.value as { x: number; z: number };
    const ahead = rng.range(7, 15);
    const at = looker ? { x: looker.x + looker.dx * ahead, z: looker.z + looker.dz * ahead } : { x: focus.x + rng.range(-12, 12), z: focus.z + rng.range(-12, 12) };
    const near: [number, number][] = [];
    for (let s = 0; s < street.count; s++) if (visible(s)) near.push([Math.hypot(street.sx[s * 4]! + street.sx[s * 4 + 2]! - 2 * at.x, street.sz[s * 4]! + street.sz[s * 4 + 2]! - 2 * at.z), s]);
    near.sort((a, b) => a[0] - b[0]);
    let trail: Trail | null = null;
    for (const [, via] of near.slice(0, TRIES)) if ((trail = trailBy(street, via, (s) => !visible(s), rng, { gap: 0.45, still: (x, z) => streets.still(x, z) }, looker)) && !this.meets(trail)) break;
      else trail = null;
    if (!trail) return false;
    const seed = rng.next();
    const craft = engine.fleet.add('scooter', { paint: rng.pick(LACQUERS), paint2: rng.pick(BOXES), seed, dirt: rng.range(0.45, 0.9), lamps: 0.8, gear: 1 });
    if (!craft) return false;
    // Whoever has just opened their eyes finds it on its way.
    let s = 0;
    if (now) for (let t = 0, near = Infinity; t < trail.length; t += 0.5) {
      const p = trail.at(t);
      const d = Math.hypot(p.x - at.x, p.z - at.z);
      if (d < near) [near, s] = [d, t];
    }
    const passes = (x: number, z: number): boolean => {
      for (let t = r.s; t < trail.length; t += 0.5) if (Math.hypot(trail.at(t).x - x, trail.at(t).z - z) < r.half + ELBOW) return true;
      return false;
    };
    const r: Ride = { passes, craft, trail, s, cruise: PACE * rng.range(0.85, 1.15), speed: now ? PACE : 0, stuck: 0, lean: new Spring(), half: 0.35, x: 0, z: 0, dx: 0, dz: 0, helm: { x: 0, y: 0, z: 0, yaw: 0, seat: RIDER.seat, rides: true } };
    craft.presence = 1;
    this.list.push(r);
    return true;
  }

  /** Comes towards somebody, or across their way: nobody would give way there. */
  private meets(trail: Trail): boolean {
    const along = (t: Trail, from: number) => Array.from({ length: Math.ceil((t.length - from) / 0.8) }, (_, k) => t.at(from + k * 0.8));
    const points = along(trail, 0);
    return this.list.some((r) => along(r.trail, r.s).some((a) => points.some((b) => Math.hypot(a.x - b.x, a.z - b.z) < 1 && Math.cos(a.yaw - b.yaw) < 0.5)));
  }

  private drop(r: Ride): void {
    this.engine.fleet.remove(r.craft);
    this.list.splice(this.list.indexOf(r), 1);
  }

  private ride(r: Ride, dt: number, looker: { x: number; z: number } | null, contact: ContactShadows, streets: Streets): void {
    const { craft, trail, helm } = r;
    let free = streets.room(r, 5);
    r.stuck = Math.max(0, r.stuck + (free < 1 ? dt : -dt * 0.5));
    free = Math.max(free, Math.min(1, r.stuck / PATIENCE) * 1.7);
    for (const o of [...(looker ? [{ ...looker, half: 0.5 }] : []), ...this.list]) {
      if (o === r) continue;
      const [ox, oz] = [o.x - r.x, o.z - r.z];
      const along = ox * r.dx + oz * r.dz;
      if (along > 0 && Math.abs(ox * r.dz - oz * r.dx) < r.half + o.half) free = Math.min(free, along - 1.4);
    }
    const here = trail.at(r.s);
    const bend = wrap(trail.at(r.s + 1.6).yaw - here.yaw);
    const want = Math.min(r.cruise * (1 - 0.5 * Math.min(1, Math.abs(bend))), Math.max(0, free - 0.7) * 1.1);
    const pull = Math.max(-4, Math.min(1.3, (want - r.speed) * 4));
    r.speed = Math.max(0, r.speed + pull * dt);
    r.s += r.speed * dt;
    if (r.s >= trail.length) return this.drop(r);
    const { x, z, yaw } = trail.at(r.s);
    const [dx, dz] = [Math.sin(yaw), Math.cos(yaw)];
    Object.assign(r, { x, z, dx, dz });
    const [front, rear] = [0.6, -0.6].map((o) => this.ground.relief(x + dx * o, DECK_Y, z + dz * o)) as [number, number];
    const y = DECK_Y + (front + rear) / 2;
    const roll = r.lean.update(-((r.speed * r.speed * bend) / 1.6 / 9.8) * 1.4, dt, 7, 0.9);
    attitude(craft.matrix, x, y, z, yaw, Math.atan2(front - rear, 1.2) - Math.max(-0.03, Math.min(0.03, pull * -0.01)), roll);
    craft.brake += ((pull < -0.8 || r.speed < 0.2 ? 1 : 0) - craft.brake) * (1 - Math.exp(-dt * 10));
    contact.add(x, y, z, yaw, 0.32, 0.9, 0.6);
    Object.assign(helm, { x: x + dx * RIDER.z - dz * roll * -0.4, y: y + RIDER.y, z: z + dz * RIDER.z, yaw });
  }
}
