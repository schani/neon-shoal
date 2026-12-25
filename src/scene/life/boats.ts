import { Vector3 } from 'three/webgpu';
import { type Engine, G, HELM, linear, type Model, type Vehicle } from '../../engine';
import { hash, Rng, type Town } from '../../model';
import type { Anchor } from '../formations/anchors';
import { attitude, type Point, Spring, wrap } from './motion';
import { type Chart, loop, type Route } from './routes';

type Hull = Extract<Model, 'sampan' | 'tug' | 'waterTaxi' | 'ferry' | 'barge'>;

/** Where somebody sits aboard, feet at `y`. */
export interface Helm extends Point {
  yaw: number;
  seat: number;
}

interface Boat {
  craft: Vehicle;
  hull: Hull;
  route: Route | null;
  /** Distance along the route, or the mooring it lies at. */
  s: number;
  speed: number;
  cruise: number;
  x: number;
  z: number;
  yaw: number;
  /** Leftover of the last route, fading out. */
  dx: number;
  dz: number;
  heave: Spring;
  pitch: Spring;
  roll: Spring;
  wake: number;
  turn: number;
  /** Seconds of dawdling left. */
  linger: number;
  /** Set when somebody is aboard. */
  helm: Helm | null;
}

/** Metres; `room` is open water needed, in texels of the chart; `quick` how fast the hull follows the sea. */
const HULLS: Record<Hull, { half: number; beam: number; cruise: number; room: number; quick: number }> = {
  sampan: { half: 3.6, beam: 0.9, cruise: 1.8, room: 1, quick: 4.5 },
  tug: { half: 6.8, beam: 2.3, cruise: 3.4, room: 2, quick: 2.6 },
  waterTaxi: { half: 4.4, beam: 1.2, cruise: 5.2, room: 1, quick: 3.8 },
  ferry: { half: 12.6, beam: 3.6, cruise: 4.2, room: 3, quick: 1.5 },
  barge: { half: 14.6, beam: 4.4, cruise: 2.4, room: 3, quick: 1.1 },
};
/** Hull paint and second colour: ship's red, harbour green, company blue, bitumen. */
const PAINTS: readonly (readonly [number, number])[] = [[0x5a1f18, 0x8c8676], [0x1f3a30, 0x9a9078], [0x1c2f40, 0x8a8a80], [0x1b1d1e, 0x6d3a22], [0x4a4438, 0x2f4a48]];
const CANVAS = [0x3a4436, 0x5a5648, 0x2c3a44, 0x6a5540];
const MOORED = 20;

/** Everything that floats: river boats, tugs, the ferry, and what is tied up at the quays. */
export class Boats {
  private readonly moving: Boat[] = [];
  private moored: Boat[] = [];
  private readonly rng = new Rng(31);
  private planning: Generator<void, void> | null = null;
  private readonly p: Point = { x: 0, y: 0, z: 0 };
  private readonly q: Point = { x: 0, y: 0, z: 0 };
  private readonly spot = new Vector3();
  /** Seats of everybody afloat. */
  readonly crew: Helm[] = [];

  constructor(
    private readonly engine: Engine,
    private readonly town: Town,
    private readonly chart: Chart,
  ) {}

  private make(hull: Hull, seed: number, route: Route | null): Boat | null {
    const r = new Rng(Math.floor(seed * 1e9) + 3);
    const [paint, paint2] = r.pick(PAINTS);
    const craft = this.engine.fleet.add(hull, {
      paint: linear(hull === 'ferry' ? 0x1f3a30 : hull === 'waterTaxi' ? 0x5a1f18 : paint), paint2: linear(hull === 'sampan' ? r.pick(CANVAS) : paint2), glow: [0.03, 3, 1.3], seed: r.next(), dirt: r.range(0.55, 1), thrust: 1,
      cabin: hull === 'ferry' ? 1 : hull === 'sampan' ? 0 : 0.7,
    });
    const manned = hull === 'sampan' && (route !== null || hash(Math.floor(seed * 1e6), 21) < 0.3);
    return craft && {
      craft, hull, route, s: 0, speed: 0, cruise: HULLS[hull].cruise * r.range(0.9, 1.1), x: 0, z: 0, yaw: 0, dx: 0, dz: 0, heave: new Spring(), pitch: new Spring(), roll: new Spring(), wake: 0, turn: 0, linger: 0,
      helm: manned ? { x: 0, y: -9, z: 0, yaw: 0, seat: HELM.seat } : null,
    };
  }

  replan(tier: number, places: readonly Anchor[]): void {
    this.moor(tier, places);
    this.planning = this.plan(tier);
  }

  private *plan(tier: number): Generator<void, void> {
    const { chart } = this;
    const rng = new Rng(5);
    const near = Math.max(17, chart.radius);
    const wanted: { hull: Hull; radius: number; wobble: number; stops: number }[] = [{ hull: 'sampan', radius: near + 9, wobble: 0.08, stops: 6 }];
    if (tier >= 1) wanted.push({ hull: 'waterTaxi', radius: near + 15, wobble: 0.12, stops: 6 });
    if (tier >= 2) wanted.push({ hull: 'tug', radius: near + 24, wobble: 0.1, stops: 6 }, { hull: 'sampan', radius: near * 0.7, wobble: 0.5, stops: 5 });
    if (tier >= 3) wanted.push({ hull: 'ferry', radius: near + 30, wobble: 0.06, stops: 6 }, { hull: 'waterTaxi', radius: near * 0.8, wobble: 0.5, stops: 6 });
    if (tier >= 4) wanted.push({ hull: 'barge', radius: near + 44, wobble: 0.05, stops: 7 }, { hull: 'tug', radius: near + 36, wobble: 0.12, stops: 6 });
    const old = [...this.moving];
    const next: Boat[] = [];
    for (const [i, w] of wanted.entries()) {
      const cost = chart.seaCost(HULLS[w.hull].room);
      yield;
      const stops = loop(rng, chart.cx, chart.cz, w.radius, w.stops, w.wobble, i % 2 === 0);
      const route = yield* chart.plan(cost, stops, () => 0);
      if (!route || route.length < 30) continue;
      const k = old.findIndex((b) => b.hull === w.hull);
      const fresh = k < 0;
      const b = fresh ? this.make(w.hull, hash(i, 71), route) : old.splice(k, 1)[0]!;
      if (!b) continue;
      b.route = route;
      b.s = fresh ? rng.next() * route.length : route.nearest(b.x, b.z);
      route.sample(b.s, this.p);
      if (fresh) Object.assign(b, { x: this.p.x, z: this.p.z });
      else Object.assign(b, { dx: b.x - this.p.x, dz: b.z - this.p.z });
      route.sample(b.s + 1, this.q);
      if (fresh) b.yaw = Math.atan2(this.q.x - this.p.x, this.q.z - this.p.z);
      next.push(b);
      yield;
    }
    for (const b of old) this.engine.fleet.remove(b.craft);
    this.moving.splice(0, this.moving.length, ...next);
  }

  /** Tie boats up along piers, then along quays with room. Same spot, same boat. */
  private moor(tier: number, places: readonly Anchor[]): void {
    const { town } = this;
    const { quads, verts, neighbors, cellCount } = town.grid;
    const spots: { x: number; z: number; yaw: number; id: number }[] = [];
    for (const a of places) if (a.kind === 'berth') spots.push({ x: a.x, z: a.z, yaw: a.yaw + Math.PI, id: Math.round(a.x * 7) * 1000 + Math.round(a.z * 7) });
    const share = [0.02, 0.04, 0.05, 0.06, 0.07][tier]!;
    for (let c = 0; c < cellCount && spots.length < MOORED; c++) {
      if (!town.has(c, 0) || town.has(c, 1)) continue;
      for (let k = 0; k < 4; k++) {
        const n = neighbors[c * 4 + k]!;
        if (n < 0 || town.top(n) >= 0 || hash(c, k, 13) > share) continue;
        const a = quads[c * 4 + k]! * 2;
        const b = quads[c * 4 + ((k + 1) & 3)]! * 2;
        const ex = verts[b]! - verts[a]!;
        const ez = verts[b + 1]! - verts[a + 1]!;
        const l = Math.hypot(ex, ez) || 1;
        const x = (verts[a]! + verts[b]!) / 2 + (ez / l) * 1.7;
        const z = (verts[a + 1]! + verts[b + 1]!) / 2 - (ex / l) * 1.7;
        if (spots.some((s) => Math.hypot(s.x - x, s.z - z) < 10)) continue;
        spots.push({ x, z, yaw: Math.atan2(ex, ez) + (hash(c, 3) < 0.5 ? 0 : Math.PI), id: c * 4 + k });
      }
    }
    const before = new Map(this.moored.map((b) => [b.s, b]));
    const next: Boat[] = [];
    for (const s of spots.slice(0, MOORED)) {
      const b = before.get(s.id) ?? this.make(hash(s.id, 8) < 0.72 ? 'sampan' : 'waterTaxi', hash(s.id, 4), null);
      if (!b) break;
      before.delete(s.id);
      // Somebody left a lamp burning on every other one.
      b.craft.lamps = hash(s.id, 6) < 0.55 ? 0.8 : 0;
      b.craft.cabin = b.hull === 'waterTaxi' && b.craft.lamps ? 0.5 : 0;
      next.push(Object.assign(b, { x: s.x, z: s.z, yaw: s.yaw, s: s.id }));
    }
    for (const b of before.values()) this.engine.fleet.remove(b.craft);
    this.moored = next;
  }

  update(dt: number): void {
    if (this.planning?.next().done) this.planning = null;
    const { water } = this.engine;
    for (const b of this.moving) this.sail(b, dt);
    this.crew.length = 0;
    for (const list of [this.moving, this.moored])
      for (const b of list) {
        const { half, beam, quick } = HULLS[b.hull];
        b.craft.presence = Math.min(1, b.craft.presence + dt * 0.7);
        const [s, c] = [Math.sin(b.yaw), Math.cos(b.yaw)];
        const at = (along: number, across: number) => water.heightAt(b.x + s * along + c * across, b.z + c * along - s * across);
        const [bow, stern, left, right] = [at(half * 0.8, 0), at(-half * 0.8, 0), at(0, beam), at(0, -beam)];
        // A hull is a damped spring on the water: small boats bob, freight barely stirs.
        const y = b.heave.update((bow + stern + left + right) / 4, dt, quick, 0.5);
        const pitch = b.pitch.update(Math.atan2(bow - stern, half * 1.6) * 0.9 + (b.speed / b.cruise) * 0.012, dt, quick, 0.4);
        const roll = b.roll.update(Math.atan2(left - right, beam * 2) * 0.7 + b.turn * 0.12, dt, quick, 0.3);
        // Tied up, it sways on its lines.
        const sway = b.route ? 0 : Math.sin(G.time.value * 0.45 + b.craft.seed * 30) * 0.12;
        attitude(b.craft.matrix, b.x + c * sway, y, b.z - s * sway, b.yaw + sway * 0.18, pitch, roll);
        if (b.helm) {
          const { x, y: at, z } = this.spot.set(0, HELM.y, HELM.z).applyMatrix4(b.craft.matrix);
          this.crew.push(Object.assign(b.helm, { x, y: at, z, yaw: b.yaw + sway * 0.18 }));
        }
      }
  }

  private sail(b: Boat, dt: number): void {
    const { p, q } = this;
    const route = b.route!;
    if (b.hull === 'sampan' && b.linger <= 0 && this.rng.chance(dt * 0.02)) b.linger = 5 + this.rng.next() * 12;
    b.linger -= dt;
    const { half, beam } = HULLS[b.hull];
    route.sample(b.s + 4 + half, q);
    route.sample(b.s, p);
    const off = wrap(Math.atan2(q.x - p.x, q.z - p.z) - b.yaw);
    let want = b.linger > 0 ? 0 : b.cruise * (1 - 0.5 * Math.min(1, Math.abs(off) * 1.4));
    // Give way to a boat ahead.
    for (const o of this.moving) {
      if (o === b) continue;
      const ox = o.x - b.x;
      const oz = o.z - b.z;
      const d = Math.hypot(ox, oz);
      const reach = half + HULLS[o.hull].half + 5;
      if (d < reach && ox * Math.sin(b.yaw) + oz * Math.cos(b.yaw) > 0.6 * d && b.craft.seed > o.craft.seed) want *= Math.max(0, (d - reach * 0.6) / (reach * 0.4));
    }
    const heavy = half > 10;
    b.speed += (want - b.speed) * (1 - Math.exp(-dt * (heavy ? 0.2 : 0.5)));
    b.s = (b.s + b.speed * dt) % route.length;
    const rate = heavy ? 0.22 : 0.7;
    const turn = Math.max(-rate, Math.min(rate, off * 1.1)) * Math.min(1, 0.15 + b.speed / b.cruise);
    b.turn += (turn - b.turn) * (1 - Math.exp(-dt * 1.6));
    b.yaw = wrap(b.yaw + b.turn * dt);
    const k = Math.exp(-dt * 0.35);
    b.dx *= k;
    b.dz *= k;
    route.sample(b.s, p);
    b.x = p.x + b.dx;
    b.z = p.z + b.dz;
    b.wake += b.speed * dt;
    if (b.wake < Math.max(0.9, beam * 0.7) || b.speed < 0.4) return;
    b.wake = 0;
    const power = Math.min(0.6, 0.05 + b.speed * 0.045 + beam * 0.05);
    const [s, c] = [Math.sin(b.yaw), Math.cos(b.yaw)];
    const { water, weather } = this.engine;
    // Bow wave to both sides, and the screw's wash.
    for (const side of [-1, 1]) water.splash(b.x + s * half * 0.75 + c * beam * side * 0.85, b.z + c * half * 0.75 - s * beam * side * 0.85, power * 0.6);
    water.splash(b.x - s * half * 1.05, b.z - c * half * 1.05, power);
    if (b.hull === 'waterTaxi' && b.speed > 4 && this.rng.chance(0.25)) weather.burst('spray', b.x + s * half * 0.7, 0.25, b.z + c * half * 0.7, 0xcfe8ff);
  }
}
