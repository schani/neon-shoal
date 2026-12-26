import { Vector3 } from 'three/webgpu';
import { type Anchor as StreetAnchor, type Engine, G, HELM, linear, type Model, type Vehicle, type Waterline } from '../../engine';
import { hash, Rng, type Town } from '../../model';
import type { Anchor } from '../formations/anchors';
import type { Doing } from './acting';
import { call, type Course, type Passage } from './ferry';
import { attitude, type Point, Spring, wrap } from './motion';
import { Packet } from './packet';
import { type Chart, loop, type Route } from './routes';
import { Saloon } from './saloon';

type Hull = Extract<Model, 'sampan' | 'tug' | 'waterTaxi' | 'ferry' | 'barge'>;

/** Where somebody sits aboard, feet at `y`. */
export interface Helm extends Point {
  yaw: number;
  seat: number;
  /** Hands on a handlebar. */
  rides?: boolean;
  /** Of a passenger: what they do aboard, and how they get off, if they do. */
  doing?: Doing;
  passage?: Passage;
}

interface Boat {
  craft: Vehicle;
  hull: Hull;
  route: Route | null;
  /** The mooring it is tied up at. */
  berth: number | null;
  /** Distance along the route. */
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
  /** Out of sight, or about to be. */
  gone: boolean;
  /** Set when somebody is aboard. */
  helm: Helm | null;
  /** Passengers behind windows. */
  saloon: Saloon | null;
}

/** What the shore offers to boats, and where they had better not lie. */
interface Quays {
  places: readonly Anchor[];
  berths: readonly StreetAnchor[];
  rocks: readonly StreetAnchor[];
}

/** Where a boat is tied up. */
interface Spot {
  x: number;
  z: number;
  yaw: number;
  id: number;
  hull: Hull;
}

/** A boat that brings somebody. */
interface Caller {
  boat: Boat;
  arrive: Course;
  leave: Course;
  ashore: Point[];
  passage: Passage;
  /** Seconds it has been lying at the steps; -1 on the way in. */
  lain: number;
}

/** Metres; `room` is open water needed, in texels of the chart; `quick` how fast the hull follows the sea. */
const HULLS: Record<Hull, { half: number; beam: number; cruise: number; room: number; quick: number; line: Waterline }> = {
  sampan: { half: 3.6, beam: 0.9, cruise: 1.8, room: 1, quick: 4.5, line: { bow: 2.93, stern: 3.28, beam: 1.08, entry: 0.25, tail: 0.6 } },
  tug: { half: 6.8, beam: 2.3, cruise: 3.4, room: 2, quick: 2.6, line: { bow: 6.7, stern: 6.6, beam: 2.57, entry: 0.5, tail: 0.9 } },
  waterTaxi: { half: 4.4, beam: 1.2, cruise: 5.2, room: 1, quick: 3.8, line: { bow: 4.25, stern: 4.44, beam: 1.42, entry: 0.36, tail: 0.8 } },
  ferry: { half: 12.6, beam: 3.6, cruise: 4.2, room: 3, quick: 1.5, line: { bow: 12.87, stern: 12.86, beam: 4.25, entry: 0.27, tail: 0.4 } },
  barge: { half: 14.6, beam: 4.4, cruise: 2.4, room: 3, quick: 1.1, line: { bow: 14.3, stern: 14.7, beam: 4.86, entry: 0.02, tail: 1 } },
};
/** Hull paint and second colour: ship's red, harbour green, company blue, bitumen. */
const PAINTS: readonly (readonly [number, number])[] = [[0x5a1f18, 0x8c8676], [0x1f3a30, 0x9a9078], [0x1c2f40, 0x8a8a80], [0x1b1d1e, 0x6d3a22], [0x4a4438, 0x2f4a48]];
/** What a sampan can be, and the colours of its cloth. */
const SAMPANS: readonly (readonly [Model, readonly number[]])[] = [
  ['sampan', [0x3a4436, 0x5a5648, 0x2c3a44, 0x6a5540]], ['tourSampan', [0xa8301c, 0x1f5f86, 0x2f6b3c]], ['freightSampan', [0x2a4a78, 0x7a4a24, 0x3d5a3a]], ['kitchenSampan', [0x2a7a72, 0x9a5a1c, 0x7a2c28]],
];
const MOORED = 20;
/** Metres from which one makes out who sits in a saloon. */
const FACES = 70;

/** Everything that floats: river boats, tugs, the ferry, and what is tied up at the quays. */
export class Boats {
  /** Everything afloat: on a route, at a berth or calling. */
  private readonly boats: Boat[] = [];
  private readonly callers: Caller[] = [];
  private packet: (Packet & { hull: Boat }) | null = null;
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

  private make(hull: Hull, seed: number, route: Route | null, near: { x: number; z: number }): Boat | null {
    const r = new Rng(Math.floor(seed * 1e9) + 3);
    const [paint, paint2] = r.pick(PAINTS);
    // Of the sampans, the kind whose next is furthest away.
    const apart = (model: Model) => this.boats.reduce((d, b) => (b.craft.model === model ? Math.min(d, Math.hypot(b.x - near.x, b.z - near.z)) : d), Infinity);
    const turn = Math.floor(seed * SAMPANS.length);
    const [kind, cloth] = SAMPANS.map((_, i) => SAMPANS[(i + turn) % SAMPANS.length]!).reduce((a, b) => (apart(b[0]) > apart(a[0]) ? b : a));
    const craft = this.engine.fleet.add(hull === 'sampan' ? kind : hull, {
      paint: linear(hull === 'ferry' ? 0x1f3a30 : hull === 'waterTaxi' ? 0x5a1f18 : paint), paint2: linear(hull === 'sampan' ? r.pick(cloth) : paint2), glow: [0.03, 3, 1.3], seed: r.next() * (hull === 'ferry' ? 0.5 : 1), dirt: r.range(0.55, 1), thrust: 1,
      cabin: hull === 'ferry' ? 1 : hull === 'sampan' ? 0 : 0.7,
    });
    const manned = hull === 'sampan' && (route !== null || hash(Math.floor(seed * 1e6), 21) < 0.3);
    if (!craft) return null;
    const boat: Boat = {
      craft, hull, route, berth: null, s: 0, speed: 0, cruise: HULLS[hull].cruise * r.range(0.9, 1.1), x: 0, z: 0, yaw: 0, dx: 0, dz: 0, heave: new Spring(), pitch: new Spring(), roll: new Spring(), wake: 0, turn: 0, linger: 0, gone: false,
      helm: manned ? { x: 0, y: -9, z: 0, yaw: 0, seat: HELM.seat } : null,
      saloon: hull === 'ferry' ? new Saloon(seed) : null,
    };
    this.boats.push(boat);
    return boat;
  }

  private scrap(b: Boat): void {
    this.engine.fleet.remove(b.craft);
    this.boats.splice(this.boats.indexOf(b), 1);
  }

  /** Settlers wait off an empty sea, behind the cell where the first platform is asked for when seen from `yaw`. Null: nobody does. */
  expect(yaw: number | null): void {
    this.packet?.dismiss();
    if (this.packet) this.scrap(this.packet.hull);
    this.packet = null;
    const boat = yaw === null ? null : this.make('ferry', 0.37, null, { x: 0, z: 0 });
    if (!boat) return;
    const { centers } = this.town.grid;
    const mark = this.town.grid.cellAt(0, 0);
    boat.craft.presence = 1;
    this.packet = new Packet(boat, mark, { x: centers[mark * 2]!, z: centers[mark * 2 + 1]! }, yaw!) as Packet & { hull: Boat };
  }

  /** A large boat lies here, or is about to. */
  taken(x: number, z: number, metres: number): boolean {
    return !!this.packet?.near(x, z, metres);
  }

  /** Send for somebody. Null when no boat can reach any of the steps, or enough are under way. */
  bring(landings: readonly StreetAnchor[], to: { x: number; z: number }): Passage | null {
    const aboard = this.packet?.join();
    if (aboard) return aboard;
    if (this.callers.length >= 2) return null;
    const near = [...landings].sort((a, b) => Math.hypot(a.x - to.x, a.z - to.z) - Math.hypot(b.x - to.x, b.z - to.z));
    for (const steps of near.slice(0, 3)) {
      if (this.callers.some((c) => Math.hypot(c.ashore[1]!.x - steps.x, c.ashore[1]!.z - steps.z) < 9)) continue;
      const plan = call(this.town, steps, (x, z) => this.taken(x, z, 1.5));
      const boat = plan && this.make('sampan', this.rng.next(), null, steps);
      if (!boat) continue;
      const { x, z, yaw } = plan.arrive.sample(0);
      boat.helm ??= { x: 0, y: -9, z: 0, yaw: 0, seat: HELM.seat };
      const passage: Passage = { seat: { x, y: 0.1, z, yaw, seat: 0 }, ashore: null };
      this.callers.push({ ...plan, boat: Object.assign(boat, { x, z, yaw, speed: 4 }), passage, lain: -1 });
      return passage;
    }
    return null;
  }

  replan(tier: number, quays: Quays): void {
    this.moor(tier, quays);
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
    const old = this.boats.filter((b) => b.route);
    for (const [i, w] of wanted.entries()) {
      const cost = chart.bar(chart.seaCost(HULLS[w.hull].room), this.packet?.hulls ?? [], 9);
      yield;
      const stops = loop(rng, chart.cx, chart.cz, w.radius, w.stops, w.wobble, i % 2 === 0);
      const route = yield* chart.plan(cost, stops, () => 0);
      if (!route || route.length < 30) continue;
      const k = old.findIndex((b) => b.hull === w.hull);
      const fresh = k < 0;
      const b = fresh ? this.make(w.hull, hash(i, 71), route, { x: chart.cx, z: chart.cz }) : old.splice(k, 1)[0]!;
      if (!b) continue;
      b.route = route;
      b.s = fresh ? rng.next() * route.length : route.nearest(b.x, b.z);
      route.sample(b.s, this.p);
      if (fresh) Object.assign(b, { x: this.p.x, z: this.p.z });
      else Object.assign(b, { dx: b.x - this.p.x, dz: b.z - this.p.z });
      route.sample(b.s + 1, this.q);
      if (fresh) b.yaw = Math.atan2(this.q.x - this.p.x, this.q.z - this.p.z);
      yield;
    }
    for (const b of old) this.scrap(b);
  }

  /** Where a hull can lie near `s`, a little way along if need be: water under all of it, clear of the others and of the rocks. */
  private slip(s: Spot, others: readonly Spot[], rocks: readonly StreetAnchor[]): Spot | null {
    const { grid } = this.town;
    const { half, beam } = HULLS[s.hull];
    const [dx, dz] = [Math.sin(s.yaw), Math.cos(s.yaw)];
    const along = [-1, -0.5, 0, 0.5, 1];
    const wet = (x: number, z: number) => {
      const c = grid.cellAt(x, z);
      return c < 0 || this.town.top(c) < 0;
    };
    for (const shift of [0, 0.8, -0.8, 1.6, -1.6, 2.4, -2.4]) {
      const [x, z] = [s.x + dx * shift, s.z + dz * shift];
      const keel = along.map((k) => [x + dx * half * k, z + dz * half * k] as const);
      if (!keel.every(([a, b]) => [-1, 0, 1].every((i) => wet(a + dz * beam * i, b - dx * beam * i)))) continue;
      if (rocks.some((r) => keel.some(([a, b]) => Math.hypot(r.x - a, r.z - b) < 2.9))) continue;
      if (others.some((o) => along.some((k) => keel.some(([a, b]) => Math.hypot(o.x + Math.sin(o.yaw) * HULLS[o.hull].half * k - a, o.z + Math.cos(o.yaw) * HULLS[o.hull].half * k - b) < 2.5)))) continue;
      return { ...s, x, z };
    }
    return null;
  }

  /** Tie boats up along piers, then along quays with room; low ones at the first quays. Same spot, same boat. */
  private moor(tier: number, { places, berths, rocks }: Quays): void {
    const { town } = this;
    const { quads, verts, neighbors, cellCount } = town.grid;
    const spots: Spot[] = [];
    const at = (a: { x: number; z: number }) => Math.round(a.x * 7) * 1000 + Math.round(a.z * 7);
    const tie = (x: number, z: number, yaw: number, id: number, low = false) => {
      const spot = this.slip({ x, z, yaw, id, hull: low || hash(id, 8) < 0.72 ? 'sampan' : 'waterTaxi' }, spots, rocks);
      if (spot) spots.push(spot);
    };
    for (const a of places) if (a.kind === 'berth') tie(a.x, a.z, a.yaw + Math.PI, at(a));
    for (const a of berths.slice(0, 8)) if (!this.taken(a.x, a.z, 4)) tie(a.x, a.z, Math.atan2(a.dz, -a.dx), at(a), true);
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
        if (this.taken(x, z, 4) || spots.some((s) => Math.hypot(s.x - x, s.z - z) < 10)) continue;
        tie(x, z, Math.atan2(ex, ez) + (hash(c, 3) < 0.5 ? 0 : Math.PI), c * 4 + k);
      }
    }
    const old = this.boats.filter((b) => b.berth !== null);
    for (const s of spots.slice(0, MOORED)) {
      const k = old.findIndex((b) => b.berth === s.id);
      const b = k < 0 ? this.make(s.hull, hash(s.id, 4), null, s) : old.splice(k, 1)[0]!;
      if (!b) break;
      // Somebody left a lamp burning on every other one, and kitchens are open.
      b.craft.lamps = berths.length || b.craft.model === 'kitchenSampan' || hash(s.id, 6) < 0.55 ? 0.8 : 0;
      b.craft.cabin = b.hull === 'waterTaxi' && b.craft.lamps ? 0.5 : 0;
      Object.assign(b, { x: s.x, z: s.z, yaw: s.yaw, berth: s.id });
    }
    for (const b of old) this.scrap(b);
  }

  update(dt: number): void {
    if (this.planning?.next().done) this.planning = null;
    const { water } = this.engine;
    for (const b of this.boats) if (b.route) this.sail(b, dt);
    for (const c of [...this.callers]) this.serve(c, dt);
    const eye = this.engine.camera.position;
    this.packet?.update(dt, this.town, eye);
    if (this.packet) this.wash(this.packet.hull, dt);
    this.crew.length = 0;
    for (const b of this.boats) {
      const { half, beam, quick, line } = HULLS[b.hull];
      b.craft.presence = Math.max(0, Math.min(1, b.craft.presence + dt * (b.gone ? -0.7 : 0.7)));
      const [s, c] = [Math.sin(b.yaw), Math.cos(b.yaw)];
      const at = (along: number, across: number) => water.heightAt(b.x + s * along + c * across, b.z + c * along - s * across);
      const [bow, stern, left, right] = [at(half * 0.8, 0), at(-half * 0.8, 0), at(0, beam), at(0, -beam)];
      // A hull is a damped spring on the water: small boats bob, freight barely stirs.
      const y = b.heave.update((bow + stern + left + right) / 4, dt, quick, 0.5);
      const pitch = b.pitch.update(Math.atan2(bow - stern, half * 1.6) * 0.9 + (b.speed / b.cruise) * 0.012, dt, quick, 0.4);
      const roll = b.roll.update(Math.atan2(left - right, beam * 2) * 0.7 + b.turn * 0.12, dt, quick, 0.3);
      // Tied up, it sways on its lines.
      const sway = b.route || b.speed > 0.1 ? 0 : Math.sin(G.time.value * 0.45 + b.craft.seed * 30) * 0.12;
      water.plough(line, b.x, y, b.z, b.yaw, b.speed, b.s, b.craft.presence);
      attitude(b.craft.matrix, b.x + c * sway, y, b.z - s * sway, b.yaw + sway * 0.18, pitch, roll);
      if (b.helm) {
        const { x, y: at, z } = this.spot.set(0, HELM.y, HELM.z).applyMatrix4(b.craft.matrix);
        this.crew.push(Object.assign(b.helm, { x, y: at, z, yaw: b.yaw + sway * 0.18 }));
      }
      if (b.saloon && Math.hypot(b.x - eye.x, b.z - eye.z) < FACES) {
        b.saloon.carry((x, y, z) => this.spot.set(x, y, z).applyMatrix4(b.craft.matrix), b.yaw);
        this.crew.push(...b.saloon.seats);
      }
    }
    if (this.packet) {
      const { hull } = this.packet;
      this.packet.carry((x, y, z) => this.spot.set(x, y, z).applyMatrix4(hull.craft.matrix), hull.yaw);
      this.crew.push(...this.packet.seats);
      if (hull.gone && !hull.craft.presence) this.expect(null);
    }
    for (const { boat, passage } of this.callers) {
      if (passage.ashore) continue;
      const { x, y, z } = this.spot.set(0, HELM.y, 1.7).applyMatrix4(boat.craft.matrix);
      Object.assign(passage.seat, { x, y, z, yaw: boat.yaw });
    }
  }

  /** In to the steps, a word with whoever gets off, and away. */
  private serve(c: Caller, dt: number): void {
    const { boat: b, arrive, leave } = c;
    const away = c.lain > 4;
    const course = away ? leave : arrive;
    const left = course.length - b.s;
    const want = away ? 4 : Math.min(4.6, left * 0.45);
    b.speed += (want - b.speed) * (1 - Math.exp(-dt * (away ? 0.6 : 3)));
    b.s = Math.min(course.length, b.s + b.speed * dt);
    const { x, z, yaw } = course.sample(b.s);
    b.turn += (wrap(yaw - b.yaw) / Math.max(dt, 1e-3) - b.turn) * (1 - Math.exp(-dt * 2));
    Object.assign(b, { x, z, yaw });
    this.wash(b, dt);
    if (c.lain < 0 ? left < 0.25 : !away) {
      if (c.lain < 0) c.lain = 0;
      c.lain += dt;
      if (c.lain > 0.8) c.passage.ashore ??= c.ashore;
      if (c.lain > 4) b.s = 0;
    }
    b.gone = away && left < 6;
    if (!b.gone || b.craft.presence > 0) return;
    this.scrap(b);
    this.callers.splice(this.callers.indexOf(c), 1);
  }

  private sail(b: Boat, dt: number): void {
    const { p, q } = this;
    const route = b.route!;
    if (b.hull === 'sampan' && b.linger <= 0 && this.rng.chance(dt * 0.02)) b.linger = 5 + this.rng.next() * 12;
    b.linger -= dt;
    const { half } = HULLS[b.hull];
    route.sample(b.s + 4 + half, q);
    route.sample(b.s, p);
    const off = wrap(Math.atan2(q.x - p.x, q.z - p.z) - b.yaw);
    let want = b.linger > 0 ? 0 : b.cruise * (1 - 0.5 * Math.min(1, Math.abs(off) * 1.4));
    // Give way to a boat ahead.
    for (const o of this.boats) {
      if (o === b || !o.route) continue;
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
    this.wash(b, dt);
  }

  private wash(b: Boat, dt: number): void {
    const { half, beam } = HULLS[b.hull];
    b.wake += b.speed * dt;
    if (b.wake < Math.max(0.9, beam * 0.7) || b.speed < 0.4) return;
    b.wake = 0;
    const power = Math.min(0.6, 0.05 + b.speed * 0.045 + beam * 0.05);
    const [s, c] = [Math.sin(b.yaw), Math.cos(b.yaw)];
    const { water } = this.engine;
    // Bow wave to both sides, and the screw's wash.
    for (const side of [-1, 1]) water.splash(b.x + s * half * 0.75 + c * beam * side * 0.85, b.z + c * half * 0.75 - s * beam * side * 0.85, power * 0.6);
    water.splash(b.x - s * half * 1.05, b.z - c * half * 1.05, power);
  }
}
