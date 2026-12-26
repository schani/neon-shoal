import { type ContactShadows, type Engine, G, linear, type Model, type Vehicle } from '../../engine';
import { hash, Rng } from '../../model';
import type { Anchor } from '../formations/anchors';
import { easeInOut } from '../rig/smooth';
import { type Airspace, CLEAR, HALF_WIDTH, Pilot, ROOMY } from './airspace';
import { attitude, hermite, type Point, Spring, wrap } from './motion';
import { type Chart, loop, type Route } from './routes';

const MAX = 20;
/** Metres kept clear around the camera, except by what serves a landing pad. */
const BERTH = 26;

/** Metres that a driver may keep off the middle of the lane. */
const SIDE = 3.4;
/** How steeply lanes climb. */
const STEEP = 0.35;
/** Metres round a pad that belong to it, how high its fittings stand, and how high above it cars come in. */
const APRON = 9;
const FITTINGS = 4;
const HOVER = 6;
/** Metres round the middle of a pad in which no room may stand higher, for a car to keep its distance on it. */
const FREE = CLEAR + 2.7;
/** How fast a car gets from where it is to its lane, 1/s. */
const JOIN = 0.9;
/** Metres above a surface, and from the camera, within which jets are seen to blow dust and wet off it. */
const STIRS = 8.5;
const SEEN = 70;

/** Nose-down angle that turns lift into speed when cruising, radians. */
const LEAN = 0.09;
/** What passengers put up with, m/s²: pressed into their seats in a bend, pulled back, and held by their belts. The heaviest do half of it. */
const BANK = 4.2;
const PULL = 2.4;
const BRAKE = 3.2;
/** Radians a second a car turns at most. */
const SPIN = 0.55;
/** Metres of the lane that a driver has in view. */
const VIEW = 44;
/** How fast its attitude follows its motion, 1/s. */
const QUICK = 10;

/** Factory paints, long past their best. Body, second colour. */
export const PAINTS: readonly (readonly [number, number])[] = [[0x8d8a80, 0x2a2c2e], [0x2b3036, 0x5a5f62], [0x59201f, 0x2a2626], [0x25424a, 0x8a8778], [0x6d6a5c, 0x33352f], [0x1d2127, 0x73303a], [0x4a5038, 0x8c8468], [0xb0aca0, 0x3d4a55]];
/** What the engines burn: tired blue, sodium, pale violet. */
export const BURNS: readonly (readonly [number, number, number])[] = [[0.42, 0.68, 1], [1, 0.55, 0.24], [0.62, 0.6, 1], [1, 0.72, 0.45]];

interface Type {
  model: Model;
  /** Relative frequency. */
  share: number;
  cruise: number;
  paints?: readonly (readonly [number, number])[];
  /** 0 nimble → 1 ponderous. */
  heavy: number;
  /** Berths kept from the camera. */
  room: number;
  /** Half its width, if it is wider than a car. */
  half?: number;
  /** A bus: its floor stays level, and there is one of its kind at a time. */
  bus?: boolean;
}
/** How much a bus tilts, compared with the rest. */
const LEVEL = 0.12;
const TYPES: readonly Type[] = [
  { model: 'sedan', share: 0.36, cruise: 13, heavy: 0.1, room: 1 },
  { model: 'taxi', share: 0.2, cruise: 12, paints: [[0xa8690f, 0x17181a]], heavy: 0.1, room: 1 },
  { model: 'van', share: 0.18, cruise: 10.5, heavy: 0.35, room: 1.3 },
  { model: 'bus', share: 0.05, cruise: 8.5, paints: [[0x2c6068, 0xc0bba8], [0x30488a, 0xc6c3b4]], heavy: 0.8, room: 1.8, bus: true },
  { model: 'shuttle', share: 0.04, cruise: 9.5, paints: [[0x9a2c20, 0xc8bd9e], [0xb07a1c, 0x3c403e]], heavy: 0.6, room: 1.4, bus: true },
  { model: 'tram', share: 0.05, cruise: 7.5, paints: [[0x2a7048, 0xd0bf8c], [0x8a2a32, 0xc4bda8]], heavy: 0.9, room: 1.8, bus: true },
  { model: 'lifter', share: 0.1, cruise: 7.5, paints: [[0xa05212, 0x2c2e30]], heavy: 0.9, room: 1.6, half: 3.2 },
  { model: 'police', share: 0.06, cruise: 14.5, paints: [[0x15181c, 0xb4b2aa]], heavy: 0.1, room: 1 },
];

interface Car extends Point {
  readonly craft: Vehicle;
  readonly type: Type;
  readonly key: number;
  lane: number;
  /** Distance along the lane. */
  s: number;
  speed: number;
  cruise: number;
  side: number;
  lift: number;
  readonly pilot: Pilot;
  /** Leftover of the last lane, fading out, so replanning never snaps, and how fast it changes. */
  drift: Point;
  drifting: Point;
  /** Where it has moved aside for the camera. */
  dodge: Point;
  /** Velocity. */
  v: Point;
  yaw: number;
  roll: Spring;
  pitch: Spring;
  /** Set for those that serve a landing pad. */
  pad: Anchor | null;
  phase: 'cruise' | 'approach' | 'parked' | 'depart';
  t: number;
  from: Point;
  fv: Point;
  leaving: boolean;
}

interface Lane {
  route: Route;
  altitude: number;
}

const zero = (): Point => ({ x: 0, y: 0, z: 0 });

/** Flying cars, vans, buses and lifters on lanes threaded between the towers. */
export class Traffic {
  private readonly cars: Car[] = [];
  private lanes: Lane[] = [];
  private planning: Generator<void, void> | null = null;
  private readonly rng = new Rng(99);
  private pads: Anchor[] = [];
  private keys = 0;
  private readonly p = zero();
  private readonly q = zero();

  constructor(
    private readonly engine: Engine,
    private readonly chart: Chart,
    private readonly sky: Airspace,
  ) {}

  /** Everything in the air here, for the ear. */
  get flyers(): readonly { key: number; x: number; y: number; z: number }[] {
    return this.cars;
  }

  /** Draw new lanes for the city as it is now, a little each frame. */
  replan(tier: number, places: readonly Anchor[]): void {
    this.planning = this.plan(tier, places);
  }

  private *plan(tier: number, places: readonly Anchor[]): Generator<void, void> {
    const { chart, sky } = this;
    yield* sky.survey();
    // A pad that is hemmed in stays empty.
    this.open(places.filter((a) => a.kind === 'pad' && !sky.inside(a, FREE) && sky.over(a.x, a.z, CLEAR + HALF_WIDTH) < a.y + FITTINGS));
    const reach = CLEAR + HALF_WIDTH + 1;
    yield* chart.lookUp(sky, reach);
    const count = [0, 1, 1, 2, 3][tier]!;
    const next: Lane[] = [];
    const rng = new Rng(17);
    const tall = Math.max(16, chart.height);
    for (let i = 0; i < count; i++) {
      // Between the towers, round the shore, and high above everything.
      const altitude = [tall * 0.62 + 6, tall * 0.4 + 10, tall + 16][i]!;
      const radius = Math.max(26, chart.radius) * [0.62, 1.22, 0.95][i]!;
      const roll = rng.next() * 6.28;
      for (let attempt = 0; attempt < 2; attempt++) {
        const stops = loop(rng, chart.cx, chart.cz, radius + attempt * 14, 5, i ? 0.12 : 0.35, i % 4 < 2);
        const cost = chart.skyCost(altitude);
        yield;
        const route = yield* chart.plan(cost, stops, (_x, _z, t) => altitude + 1.6 * Math.sin(t * Math.PI * 4 + roll));
        if (route && route.length > 60) {
          sky.clear(route.points, route.gap, reach, ROOMY, STEEP, true);
          next.push({ route, altitude });
          break;
        }
      }
    }
    this.adopt(next);
  }

  /** These pads can be used, and no others: who stands on one of those leaves, and nobody lands there. */
  private open(pads: Anchor[]): void {
    this.pads = pads;
    for (const c of this.cars) {
      const pad = pads.find((p) => p.id === c.pad?.id);
      if (pad) c.pad = pad;
      else if (c.phase === 'parked') this.begin(c, 'depart');
      else if (c.phase !== 'depart') c.pad = null;
    }
  }

  private adopt(lanes: Lane[]): void {
    this.lanes = lanes;
    const { p } = this;
    for (const c of this.cars) {
      if (!lanes.length) continue;
      c.lane %= lanes.length;
      const { route } = lanes[c.lane]!;
      c.s = route.nearest(c.x, c.z);
      this.onLane(c, c.s, p);
      if (c.phase === 'cruise') this.join(c, p);
    }
  }

  private add(lane: number, pad: Anchor | null): void {
    const { rng, engine } = this;
    const { route } = this.lanes[lane]!;
    // Pads are small: only cars land there.
    const types = pad ? TYPES.slice(0, 2) : TYPES.filter((t) => !(t.bus && this.cars.some((c) => c.type === t)));
    let pick = rng.next() * types.reduce((s, t) => s + t.share, 0);
    const type = types.find((t) => (pick -= t.share) < 0) ?? TYPES[0]!;
    const [paint, paint2] = rng.pick(type.paints ?? PAINTS);
    const seed = rng.next();
    const craft = engine.fleet.add(type.model, { paint: linear(paint), paint2: linear(paint2), glow: rng.pick(BURNS), seed: type.bus ? seed * 0.5 : seed, dirt: rng.range(0.35, 0.95), cabin: type.bus ? 1 : rng.range(0.25, 0.6) });
    if (!craft) return;
    // Come in where nobody is looking: the furthest of a few places with room.
    let [s, best] = [0, -1];
    for (let i = 0; i < 8; i++) {
      const at = rng.next() * route.length;
      if (this.cars.some((c) => c.lane === lane && Math.abs(wrap(((c.s - at) / route.length) * Math.PI * 2)) * route.length < 180)) continue;
      route.sample(at, this.p);
      const d = this.distance(this.p);
      if (d > best) [best, s] = [d, at];
    }
    const c: Car = {
      craft, type, key: this.keys++, lane, s, speed: 0, cruise: type.cruise * rng.range(0.9, 1.12), side: rng.range(1, SIDE) * (rng.chance(0.5) ? 1 : -1), lift: rng.range(0, 2.4), pilot: new Pilot(), ...zero(), drift: zero(), drifting: zero(), dodge: zero(), v: zero(),
      yaw: 0, roll: new Spring(), pitch: new Spring(-LEAN), pad, phase: 'cruise', t: rng.range(5, 25), from: zero(), fv: zero(), leaving: false,
    };
    c.speed = c.cruise;
    this.onLane(c, s, this.p);
    this.onLane(c, s + 1, this.q);
    c.yaw = Math.atan2(this.q.x - this.p.x, this.q.z - this.p.z);
    c.v = { x: Math.sin(c.yaw) * c.speed, y: 0, z: Math.cos(c.yaw) * c.speed };
    Object.assign(c, this.p);
    this.cars.push(c);
  }

  private distance(p: Point): number {
    const eye = this.engine.camera.position;
    return Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z);
  }

  /** Lane position with this driver's own offset. */
  private onLane(c: Car, s: number, out: Point): void {
    const { route } = this.lanes[c.lane]!;
    route.sample(s + 1.5, out);
    const [ax, az] = [out.x, out.z];
    route.sample(s, out);
    const l = Math.hypot(ax - out.x, az - out.z) || 1;
    out.x += ((az - out.z) / l) * c.side;
    out.z -= ((ax - out.x) / l) * c.side;
    out.y += c.lift;
  }

  update(dt: number, tier: number, contact: ContactShadows): void {
    // One planning step per frame.
    if (this.planning?.next().done) this.planning = null;
    const { cars, lanes, rng, engine } = this;
    const share = G.hour.value > 1.5 && G.hour.value < 5.5 ? 0.5 : 1;
    const goal = Math.min(MAX - 3, Math.round(lanes.length * [0, 1, 3, 4, 5][tier]! * share));
    const free = this.pads.filter((p) => !this.sky.inside(p, FREE));
    if (free.length < this.pads.length) this.open(free);
    const pads = this.pads.slice(0, 3);
    if (lanes.length) {
      if (cars.length < goal + pads.length && rng.chance(dt * 1.5)) this.add(rng.int(lanes.length), null);
      for (const pad of pads) if (!cars.some((c) => c.pad?.id === pad.id)) this.add(this.closest(pad), pad);
    }
    let surplus = cars.length - goal - pads.length;
    for (let i = cars.length - 1; i >= 0; i--) {
      const c = cars[i]!;
      const { craft, type } = c;
      c.leaving = !lanes.length || (surplus > 0 && !c.pad && c.phase === 'cruise');
      if (c.leaving) surplus--;
      if (lanes.length) this.steer(c, dt);
      // Anything that still ends up in front of the lens is gone before it fills it.
      const crowding = c.phase === 'cruise' && this.distance(c) < BERTH * type.room * 0.6;
      // Built in, however fast it climbed.
      const lost = this.sky.inside(c, 1.8);
      c.leaving ||= lost;
      craft.presence = lost ? 0 : Math.max(0, Math.min(1, craft.presence + (c.leaving || crowding ? -dt * 1.6 : dt * 0.7)));
      if (c.leaving && craft.presence === 0) {
        engine.fleet.remove(craft);
        cars.splice(i, 1);
        continue;
      }
      const flying = c.phase === 'parked' ? 0 : 1;
      // Gusts, which the driver corrects a little late.
      const gust = (rate: number, phase: number) => (Math.sin(G.time.value * rate + craft.seed * phase) + 0.6 * Math.sin(G.time.value * rate * 2.7 + craft.seed * phase * 1.7)) * flying * (1 - type.heavy * 0.65);
      const tilt = type.bus ? LEVEL : 1;
      attitude(craft.matrix, c.x, c.y + gust(0.9, 40) * 0.08, c.z, c.yaw, (c.pitch.value + gust(0.7, 55) * 0.012) * tilt, (c.roll.value + gust(0.53, 70) * 0.026) * tilt);
      const height = c.pad && Math.hypot(c.x - c.pad.x, c.z - c.pad.z) < 3 ? Math.max(0, c.y - c.pad.y) : 99;
      if (flying) this.stir(c, dt);
      if (height < 9) contact.add(c.pad!.x, c.pad!.y, c.pad!.z, c.yaw, 1.7, 2.8, 0.55 * (1 - height / 9));
    }
  }

  /** Dust, or spray where it is wet, driven outwards by the jets. */
  private stir(c: Car, dt: number): void {
    const { pad } = c;
    const ground = pad && Math.hypot(c.x - pad.x, c.z - pad.z) < 3 ? pad.y : this.sky.over(c.x, c.z, 0.5);
    const near = 1 - (c.y - ground) / STIRS;
    if (near > 0 && this.distance(c) < SEEN && this.rng.chance(dt * 5)) this.engine.weather.burst('dust', c.x, ground, c.z, 0, 0, 0, 0.15 * c.craft.thrust * near);
  }

  private closest(pad: Anchor): number {
    let best = 0;
    let bd = 1e9;
    this.lanes.forEach((l, i) => {
      l.route.sample(l.route.nearest(pad.x, pad.z), this.p);
      const d = Math.hypot(this.p.x - pad.x, this.p.z - pad.z) + Math.abs(l.altitude - pad.y - 8) * 0.8;
      if (d < bd) [bd, best] = [d, i];
    });
    return best;
  }

  /** Step out of the camera's way: up, and to the side it is already on. */
  private avoid(c: Car, at: Point, dt: number): void {
    const eye = this.engine.camera.position;
    const berth = BERTH * c.type.room;
    const reach = berth * 2;
    const [dx, dy, dz] = [at.x - eye.x, at.y - eye.y + 9, at.z - eye.z];
    const d = Math.hypot(dx, dy, dz) || 1;
    // Where the space within twice the berth is squeezed into the shell outside it.
    const push = d < reach ? (berth + (d * d) / (4 * berth) - d) / d : 0;
    const k = 1 - Math.exp(-dt * 2.2);
    c.dodge.x += (dx * push - c.dodge.x) * k;
    c.dodge.y += (Math.abs(dy) * push - c.dodge.y) * k;
    c.dodge.z += (dz * push - c.dodge.z) * k;
  }

  private steer(c: Car, dt: number): void {
    const { p } = this;
    const { craft, type } = c;
    const old = { x: c.x, y: c.y, z: c.z };
    const { route } = this.lanes[c.lane]!;
    if (c.phase === 'cruise') {
      let want = c.cruise * (0.9 + 0.1 * Math.sin(G.time.value * 0.11 + craft.seed * 50));
      // Hold back from whoever is in front.
      for (const o of this.cars) {
        if (o === c || o.lane !== c.lane || o.phase !== 'cruise') continue;
        const gap = (o.s - c.s + route.length) % route.length;
        if (gap < 26 && Math.abs(o.side - c.side) < 3.4) want = Math.min(want, o.speed * Math.max(0.2, (gap - 12) / 14));
      }
      const calm = 1 - 0.5 * type.heavy;
      want = Math.min(want, this.pace(c, c.s));
      c.speed += Math.max(-BRAKE * calm, Math.min(PULL * calm, (want - c.speed) * 1.6)) * dt;
      c.s = (c.s + c.speed * dt) % route.length;
      this.onLane(c, c.s, p);
      this.avoid(c, p, dt);
      const left = Math.exp(-dt * JOIN);
      for (const a of ['x', 'y', 'z'] as const) {
        const push = c.drifting[a] + JOIN * c.drift[a];
        c.drift[a] = (c.drift[a] + push * dt) * left;
        c.drifting[a] = push * left - JOIN * c.drift[a];
        c[a] = p[a] + c.drift[a] + c.dodge[a];
      }
      this.clear(c, (t) => {
        this.onLane(c, c.s + c.speed * t, p);
        const left = Math.exp(-t * JOIN);
        for (const a of ['x', 'y', 'z'] as const) p[a] += (c.drift[a] + (c.drifting[a] + JOIN * c.drift[a]) * t) * left + c.dodge[a];
        return p;
      }, dt);
      if (c.pad) {
        c.t -= dt;
        const [dx, dz] = [c.pad.x - c.x, c.pad.z - c.z];
        const near = Math.hypot(dx, dz);
        const ahead = (dx * c.v.x + dz * c.v.z) / (near * Math.hypot(c.v.x, c.v.z) || 1);
        if (c.t <= 0 && near > 20 && near < 34 - c.t * 0.6 && ahead > 0.6) this.begin(c, 'approach');
      }
    } else if (c.pad) this.serve(c, c.pad, dt);
    else {
      // The pad is gone: back into the lane from wherever it is.
      this.onLane(c, c.s, p);
      Object.assign(c, { phase: 'cruise', dodge: zero(), speed: Math.hypot(c.v.x, c.v.z) });
      this.join(c, p);
    }

    // Attitude follows from the motion itself: nose along the path, roll from lateral pull, pitch from thrust.
    const now = { x: (c.x - old.x) / dt, y: (c.y - old.y) / dt, z: (c.z - old.z) / dt };
    const [ax, az] = [(now.x - c.v.x) * QUICK, (now.z - c.v.z) * QUICK];
    const k = 1 - Math.exp(-dt * QUICK);
    for (const a of ['x', 'y', 'z'] as const) c.v[a] += (now[a] - c.v[a]) * k;
    const flat = Math.hypot(c.v.x, c.v.z);
    const nimble = 1 - 0.55 * type.heavy;
    const pull = ax * Math.cos(c.yaw) - az * Math.sin(c.yaw);
    // The nose goes first into a bend.
    const ahead = Math.max(-0.3, Math.min(0.3, ((pull / Math.max(4, flat)) * (1 + 1 / nimble)) / QUICK));
    if (flat > 0.8) c.yaw = wrap(c.yaw + wrap(Math.atan2(c.v.x, c.v.z) + ahead - c.yaw) * (1 - Math.exp(-dt * Math.min(QUICK, flat) * nimble)));
    const push = ax * Math.sin(c.yaw) + az * Math.cos(c.yaw);
    c.roll.update(Math.max(-0.5, Math.min(0.5, -Math.atan(pull / 9.81))), dt, 4 * nimble, 0.85);
    c.pitch.update(Math.max(-0.25, Math.min(0.25, Math.atan2(c.v.y, Math.max(6, flat)) * 0.6 - LEAN * Math.min(1, flat / type.cruise) ** 2 * nimble - push * 0.03)), dt, 4 * nimble, 0.8);

    // Lift jets work hardest at walking pace; brake lamps and blinkers go with what the driver does.
    const ease = (was: number, to: number, rate: number) => was + (to - was) * (1 - Math.exp(-dt * rate));
    const hover = 1 - Math.min(1, flat / 9);
    craft.thrust = ease(craft.thrust, c.phase === 'parked' ? 0.02 : 0.45 + 0.5 * hover + Math.max(0, c.v.y) * 0.08, 2);
    craft.gear = ease(craft.gear, c.pad && c.phase !== 'cruise' && Math.hypot(c.x - c.pad.x, c.z - c.pad.z) < 3 && c.y - c.pad.y < 5.5 ? 1 : 0, 2.5);
    craft.brake = ease(craft.brake, c.phase !== 'parked' && push < -1.2 ? 1 : 0, 9);
    craft.lamps = ease(craft.lamps, c.phase === 'parked' ? 0.3 : 1, 1.5);
    craft.signal = c.phase === 'approach' || (c.phase === 'depart' && c.t < 4) ? (G.time.value * 1.5 + craft.seed) % 1 < 0.5 ? 1 : 0 : ease(craft.signal, 0, 14);
    if (type.model === 'police') craft.alarm = ease(craft.alarm, hash(Math.floor(G.time.value / 40), c.key, 5) < 0.4 ? 1 : 0, 6);
  }

  /** Slow enough for every bend by the time it is there. */
  private pace(c: Car, s: number): number {
    const { route } = this.lanes[c.lane]!;
    const calm = 1 - 0.5 * c.type.heavy;
    const bend = (at: number) => Math.max(1e-3, route.bend(at));
    let most = Infinity;
    for (let d = 0; d < VIEW; d += 4) most = Math.min(most, Math.sqrt(Math.min((BANK * calm) / bend(s + d), (SPIN / bend(s + d)) ** 2) + 1.4 * BRAKE * calm * d));
    return most;
  }

  /** On to the lane, which is at `p`, from wherever it is and however it moves. */
  private join(c: Car, p: Point): void {
    const { q } = this;
    this.onLane(c, c.s + 0.5, q);
    c.drift = { x: c.x - p.x, y: c.y - c.pilot.up - p.y, z: c.z - p.z };
    c.drifting = { x: c.v.x - (q.x - p.x) * 2 * c.speed, y: 0, z: c.v.z - (q.z - p.z) * 2 * c.speed };
  }

  /** Fly as meant, or higher where the city comes too close. */
  private clear(c: Car, way: (t: number) => Point, dt: number): void {
    const { pad } = c;
    c.pilot.steer(way, (p) => {
      const top = this.sky.over(p.x, p.z, CLEAR + (c.type.half ?? HALF_WIDTH));
      const off = pad ? Math.hypot(p.x - pad.x, p.z - pad.z) : Infinity;
      if (off < APRON && top < pad!.y + FITTINGS) return off < 1 ? 0 : pad!.y + HOVER - 1;
      return top + ROOMY;
    }, dt);
    c.y += c.pilot.up;
  }

  private serve(c: Car, pad: Anchor, dt: number): void {
    c.t += dt;
    if (c.phase === 'approach' && c.t > this.inbound(c, pad) + 4.5) {
      c.phase = 'parked';
      c.t = -9 - c.craft.seed * 14;
    } else if (c.phase === 'parked' && c.t > 0) this.begin(c, 'depart');
    Object.assign(c, this.serving(c, pad, c.t));
    if (c.phase !== 'parked') this.clear(c, (t) => this.serving(c, pad, c.t + t), dt);
    const over = c.phase === 'depart' ? c.t - 3.2 - this.outbound(c, pad) : -1;
    if (over < 0) return;
    const speed = this.out(c, pad);
    Object.assign(c, { pad: this.pads.includes(pad) ? pad : null, phase: 'cruise', s: this.exit(c, pad) + speed * over, drift: zero(), drifting: zero(), dodge: zero(), speed, t: 26 + c.craft.seed * 40 });
    this.onLane(c, c.s, this.p);
    Object.assign(c, { x: this.p.x, y: this.p.y + c.pilot.up, z: this.p.z });
  }

  /** Seconds until it hovers over its pad, if it slows down evenly. */
  private inbound(c: Car, pad: Anchor): number {
    return Math.max(5, (2 * Math.hypot(c.from.x - pad.x, c.from.z - pad.z)) / Math.max(4, Math.hypot(c.fv.x, c.fv.z)));
  }

  /** How fast it joins the others, and the seconds it takes to get there. */
  private out(c: Car, pad: Anchor): number {
    return Math.min(c.cruise, this.pace(c, this.exit(c, pad)));
  }

  private outbound(c: Car, pad: Anchor): number {
    this.onLane(c, this.exit(c, pad), this.p);
    return Math.max(5, (2 * Math.hypot(this.p.x - pad.x, this.p.z - pad.z)) / this.out(c, pad));
  }

  /** Where on its lane it joins the others again. */
  private exit(c: Car, pad: Anchor): number {
    return this.lanes[c.lane]!.route.nearest(pad.x, pad.z) + 34;
  }

  /** Where it means to be `t` seconds into its landing or its start. */
  private serving(c: Car, pad: Anchor, t: number): Point {
    const { p, q } = this;
    const over = (y: number): Point => Object.assign(q, { x: pad.x, y: pad.y + y, z: pad.z });
    if (c.phase === 'parked') return over(0);
    if (c.phase === 'approach') {
      const time = this.inbound(c, pad);
      if (t >= time) return over(HOVER * (1 - easeInOut((t - time) / 4.5)));
      // Slows to a hover: the curve's end speed is zero.
      return hermite(c.from, { x: c.fv.x * time, y: c.fv.y * time, z: c.fv.z * time }, { x: pad.x, y: pad.y + HOVER, z: pad.z }, { x: 0, y: -1, z: 0 }, t / time, q);
    }
    if (t < 3.2) return over(7 * easeInOut(t / 3.2));
    const time = this.outbound(c, pad);
    const speed = this.out(c, pad);
    const s = this.exit(c, pad);
    this.onLane(c, s, p);
    this.onLane(c, s + 1, q);
    return hermite({ x: pad.x, y: pad.y + 7, z: pad.z }, { x: 0, y: 3, z: 0 }, p, { x: (q.x - p.x) * speed * time, y: 0, z: (q.z - p.z) * speed * time }, Math.min(1, (t - 3.2) / time), q);
  }

  private begin(c: Car, phase: 'approach' | 'depart'): void {
    c.phase = phase;
    c.t = 0;
    c.from = { x: c.x, y: c.y - c.pilot.up, z: c.z };
    c.fv = { ...c.v };
  }
}
