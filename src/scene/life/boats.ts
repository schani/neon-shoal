import { Vector3 } from 'three/webgpu';
import { type Anchor as StreetAnchor, type Engine, HELM, linear, type Model, type Ride, type Vehicle } from '../../engine';
import { hash, Rng, type Town } from '../../model';
import type { Anchor } from '../formations/anchors';
import type { Doing } from './acting';
import { SeaChart, type Track } from './fairway';
import { call, DOWN, type Passage } from './ferry';
import { Helmsman, rehearse } from './helmsman';
import { type Build, type Hull, HULLS } from './hulls';
import { attitude, type Point } from './motion';
import { Packet } from './packet';
import { type Chart, loop } from './routes';
import { Saloon } from './saloon';
import { Lines, reached, Rock } from './seaway';
import { circle, type Pose, Ship } from './ship';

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

/** What a boat does next: sail a way, and stop at `stop` metres if that is told; come to lie at a place, or off it; lie there for a while. */
export type Leg = { do: 'sail'; track: Track; from?: number; stop?: number } | { do: 'settle'; at: Pose; ease: number } | { do: 'lie'; at: Pose; seconds: number };

export interface Boat {
  craft: Vehicle;
  hull: Hull;
  build: Build;
  ship: Ship;
  hand: Helmsman;
  /** In order; with none left it stops where it is. */
  legs: Leg[];
  /** Its number among those that go round the town. */
  round: number | null;
  /** The mooring it is tied up at. */
  berth: number | null;
  /** Where it is drawn: the ship, or a little off it on its lines. */
  pose: Pose;
  ride: Ride;
  rock: Rock;
  lines: Lines;
  /** Metres run since it last stirred the water, and seconds since its screw did. */
  wake: number;
  churn: number;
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
  landings: readonly StreetAnchor[];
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
  ashore: Point[];
  passage: Passage;
}

/** A way round the town, and the steps it calls at. */
interface Round {
  track: Track;
  call: { s: number; lie: Pose; off: Pose } | null;
}

/** Hull paint and second colour: ship's red, harbour green, company blue, bitumen. */
const PAINTS: readonly (readonly [number, number])[] = [[0x5a1f18, 0x8c8676], [0x1f3a30, 0x9a9078], [0x1c2f40, 0x8a8a80], [0x1b1d1e, 0x6d3a22], [0x4a4438, 0x2f4a48]];
/** What a sampan can be, and the colours of its cloth. */
const SAMPANS: readonly (readonly [Model, readonly number[]])[] = [
  ['sampan', [0x3a4436, 0x5a5648, 0x2c3a44, 0x6a5540]], ['tourSampan', [0xa8301c, 0x1f5f86, 0x2f6b3c]], ['freightSampan', [0x2a4a78, 0x7a4a24, 0x3d5a3a]], ['kitchenSampan', [0x2a7a72, 0x9a5a1c, 0x7a2c28]],
];
const MOORED = 20;
/** Metres from which one makes out who sits in a saloon. */
const FACES = 70;
/** Seconds between two looks round for others, and between two at whose wake is where. */
const WATCH = 0.7;
const FEEL = 0.1;
/** Metres between a hull that lies at a quay and the way that leads past it, the best first; metres from the top of the steps to its middle; and how fast it is brought in, m/s. */
const OFF = [1.8, 3, 4.2];
const ALONG = [DOWN, DOWN - 1.2, DOWN + 1.2, 0];
const IN = 0.32;
/** Room on a curve that a hull does not need, but its helmsman likes. */
const SPARE = 1.45;

/** Metres from the middle of the bay to where boats turn back. */
const EDGE = 165;

const half = (b: Build): number => b.how.length / 2;
const needs = (b: Build) => ({ room: b.room, berth: b.how.beam / 2 + 1.7, radius: circle(b.how) * SPARE });

/** Everything that floats: river boats, tugs, the ferry, and what is tied up at the quays. */
export class Boats {
  /** Everything afloat: on a round, at a berth or calling. */
  private readonly boats: Boat[] = [];
  private readonly callers: Caller[] = [];
  private packet: (Packet & { hull: Boat }) | null = null;
  private readonly sea: SeaChart;
  private readonly rounds: (Round | null)[] = [];
  private readonly rng = new Rng(31);
  private planning: Generator<void, void> | null = null;
  private readonly spot = new Vector3();
  private rocks: readonly StreetAnchor[] = [];
  private watch = 0;
  private turn = 0;
  private moving: readonly Helmsman[] = [];
  private feel = 0;
  /** Metres each boat is ahead of the wake of each other one. */
  private readonly crests = new WeakMap<Boat, WeakMap<Boat, number>>();
  /** Seats of everybody afloat. */
  readonly crew: Helm[] = [];

  constructor(
    private readonly engine: Engine,
    private readonly town: Town,
    private readonly chart: Chart,
  ) {
    this.sea = new SeaChart(town);
  }

  private make(hull: Hull, seed: number, at: Pose): Boat | null {
    const r = new Rng(Math.floor(seed * 1e9) + 3);
    const [paint, paint2] = r.pick(PAINTS);
    // Of the sampans, the kind whose next is furthest away.
    const apart = (model: Model) => this.boats.reduce((d, b) => (b.craft.model === model ? Math.min(d, Math.hypot(b.ship.x - at.x, b.ship.z - at.z)) : d), Infinity);
    const turn = Math.floor(seed * SAMPANS.length);
    const [kind, cloth] = SAMPANS.map((_, i) => SAMPANS[(i + turn) % SAMPANS.length]!).reduce((a, b) => (apart(b[0]) > apart(a[0]) ? b : a));
    const craft = this.engine.fleet.add(hull === 'sampan' ? kind : hull, {
      paint: linear(hull === 'ferry' ? 0x1f3a30 : hull === 'waterTaxi' ? 0x5a1f18 : paint), paint2: linear(hull === 'sampan' ? r.pick(cloth) : paint2), glow: [0.03, 3, 1.3], seed: r.next() * (hull === 'ferry' ? 0.5 : 1), dirt: r.range(0.55, 1), thrust: 1,
      cabin: hull === 'ferry' ? 1 : hull === 'sampan' ? 0 : 0.7,
    });
    if (!craft) return null;
    const build = HULLS[hull];
    const ship = new Ship(build.how).place(at);
    const boat: Boat = {
      craft, hull, build, ship, hand: new Helmsman(ship, build.weight, build.cruise * r.range(0.9, 1.1)), legs: [], round: null, berth: null, pose: { x: at.x, z: at.z, yaw: at.yaw },
      ride: this.engine.water.board({ length: build.how.length, beam: build.how.beam, draught: build.draught, roll: build.roll }), rock: new Rock(build, seed), lines: new Lines(build, seed), wake: 0, churn: 0, linger: 0, gone: false,
      helm: null, saloon: hull === 'ferry' ? new Saloon(seed) : null,
    };
    this.boats.push(boat);
    return boat;
  }

  private man(b: Boat): void {
    if (b.hull === 'sampan') b.helm ??= { x: 0, y: -9, z: 0, yaw: 0, seat: HELM.seat };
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
    const boat = yaw === null ? null : this.make('ferry', 0.37, { x: 0, z: 0, yaw: 0 });
    if (!boat) return;
    const { centers } = this.town.grid;
    const mark = this.town.grid.cellAt(0, 0);
    boat.craft.presence = 1;
    this.packet = new Packet(boat, this.sea, mark, { x: centers[mark * 2]!, z: centers[mark * 2 + 1]! }, yaw!) as Packet & { hull: Boat };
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
    this.survey();
    for (const steps of near.slice(0, 3)) {
      if (this.boats.some((b) => b.legs.some((l) => l.do !== 'sail' && Math.hypot(l.at.x - steps.x, l.at.z - steps.z) < 9))) continue;
      const plan = call(this.sea, steps, needs(HULLS.sampan), HULLS.sampan.how, (x, z) => this.taken(x, z, 1.5));
      if (!plan) continue;
      const { x, z } = plan.arrive.at(0, { x: 0, y: 0, z: 0 });
      const yaw = plan.arrive.yaw(0);
      const boat = this.make('sampan', this.rng.next(), { x, z, yaw });
      if (!boat) return null;
      this.man(boat);
      const passage: Passage = { seat: { x, y: 0.1, z, yaw, seat: 0 }, ashore: null };
      boat.hand.cruise = boat.ship.ahead = 2.6;
      boat.legs = [
        { do: 'sail', track: plan.arrive, stop: plan.arrive.length }, { do: 'settle', at: plan.lie, ease: IN }, { do: 'lie', at: plan.lie, seconds: 5 },
        { do: 'settle', at: plan.off, ease: IN }, { do: 'sail', track: plan.leave },
      ];
      this.callers.push({ boat, ashore: plan.ashore, passage });
      return passage;
    }
    return null;
  }

  replan(tier: number, quays: Quays): void {
    this.moor(tier, quays);
    this.rocks = quays.rocks;
    this.planning = this.plan(tier, quays.landings);
  }

  /** Chart the water as it is now. */
  private survey(): void {
    const lying = this.boats.filter((b) => b.berth !== null).flatMap((b) => [-0.8, -0.3, 0.3, 0.8].map((k) => b.ship.at(half(b.build) * k, 0, { x: 0, y: 0, z: 0 })));
    this.sea.update([...lying, ...this.rocks, ...(this.packet?.hulls ?? [])]);
  }

  private *plan(tier: number, landings: readonly StreetAnchor[]): Generator<void, void> {
    const { chart } = this;
    this.survey();
    // Built upon.
    for (const b of this.boats) if (b.berth === null && b !== this.packet?.hull && !this.sea.fits(b.ship, half(b.build) * 0.8, 0, 0)) b.gone = true;
    yield;
    const near = Math.max(17, chart.radius);
    // The larger, the further out.
    const out = (metres: number) => Math.min(near + metres, EDGE);
    const wanted: { hull: Hull; radius: number; wobble: number; stops: number }[] = [{ hull: 'sampan', radius: out(9), wobble: 0.05, stops: 6 }];
    if (tier >= 1) wanted.push({ hull: 'waterTaxi', radius: out(16), wobble: 0.05, stops: 6 });
    if (tier >= 2) wanted.push({ hull: 'tug', radius: out(23), wobble: 0.04, stops: 6 }, { hull: 'sampan', radius: near * 0.7, wobble: 0.5, stops: 5 });
    if (tier >= 3) wanted.push({ hull: 'ferry', radius: out(32), wobble: 0.03, stops: 6 }, { hull: 'waterTaxi', radius: near * 0.8, wobble: 0.5, stops: 6 });
    if (tier >= 4) wanted.push({ hull: 'barge', radius: out(53), wobble: 0.03, stops: 7 }, { hull: 'tug', radius: out(43), wobble: 0.04, stops: 6 });
    for (const b of [...this.boats]) if (b.round !== null && b.round >= wanted.length) b.gone = true;
    for (const [i, w] of wanted.entries()) {
      const build = HULLS[w.hull];
      const old = this.boats.find((b) => b.round === i && !b.gone);
      const known = this.rounds[i];
      if (old && known && this.holds(known, build)) continue;
      if (old) old.legs = [];
      yield;
      // Those further out go round one way and those closer in the other: whoever meets has the other to port.
      const round = yield* this.lay(new Rng(5 + i * 13), w, build, w.radius < out(14), landings);
      this.rounds[i] = round;
      if (!round) {
        if (old) old.gone = true;
        continue;
      }
      if (old && (yield* this.rejoin(old, round, build))) continue;
      if (old) Object.assign(old, { gone: true, round: null });
      const [s, { x, z }] = this.start(round.track);
      const b = this.make(w.hull, hash(i, 71), { x, z, yaw: round.track.yaw(s) });
      if (!b) continue;
      this.man(b);
      b.round = i;
      b.ship.ahead = b.hand.cruise * 0.7;
      yield;
    }
  }

  /** Where on a way there is most room between the others. */
  private start(track: Track): [number, Point] {
    const free = (p: Point) => this.boats.reduce((d, b) => Math.min(d, Math.hypot(b.ship.x - p.x, b.ship.z - p.z)), Infinity);
    const some = Array.from({ length: 12 }, (_, i): [number, Point] => {
      const s = ((i + this.rng.next()) / 12) * track.length;
      return [s, track.at(s, { x: 0, y: 0, z: 0 })];
    });
    return some.reduce((a, b) => (free(b[1]) > free(a[1]) ? b : a));
  }

  /** Whether nothing has come into the way of a round. */
  private holds({ track, call }: Round, build: Build): boolean {
    const least = build.how.beam / 2 + 0.5;
    for (let i = 0; i < track.count; i++) if (this.sea.room(track.xs[i]!, track.zs[i]!) < least) return false;
    return !call || this.sea.fits(call.lie, half(build), build.how.beam / 2, 0);
  }

  /** A way round the town for a hull, with a call at some steps if it carries passengers. */
  private *lay(rng: Rng, w: { hull: Hull; radius: number; wobble: number; stops: number }, build: Build, clockwise: boolean, landings: readonly StreetAnchor[]): Generator<void, Round | null> {
    const { chart, sea } = this;
    const calls = w.hull === 'waterTaxi' || w.hull === 'sampan' ? this.steps(landings, build, clockwise, w.radius) : [];
    for (const [berth, more] of [...calls.map((c) => [c, 0] as const), [null, 0] as const, [null, 7] as const, [null, 14] as const]) {
      const marks: (Pose & { fixed?: boolean })[] = loop(rng, chart.cx, chart.cz, w.radius + more, w.stops, w.wobble, clockwise, EDGE).map(([x, z]) => ({ x, z, yaw: 0 }));
      const around = (p: { x: number; z: number }) => Math.atan2(p.z - chart.cz, p.x - chart.cx);
      if (berth) {
        // In the place of the mark that is nearest to it.
        const turn = (m: Pose) => Math.abs(Math.atan2(Math.sin(around(m) - around(berth.off)), Math.cos(around(m) - around(berth.off))));
        const k = marks.reduce((best, m, i) => (turn(m) < turn(marks[best]!) ? i : best), 0);
        marks[k] = { ...berth.off, fixed: true };
      }
      const track = yield* sea.way(marks, needs(build), true);
      if (!track || track.length <= 60) continue;
      if (!berth) return { track, call: null };
      const s = track.nearest(berth.off.x, berth.off.z);
      if (this.reaches({ ...track.at(s, { x: 0, y: 0, z: 0 }), yaw: track.yaw(s) }, berth, build)) return { track, call: { ...berth, s } };
    }
    return null;
  }

  /** Whether a hull that stops on its way gets alongside and off again without turning about or touching anything. */
  private reaches(from: Pose, { lie, off }: { lie: Pose; off: Pose }, build: Build): boolean {
    if (Math.cos(from.yaw - lie.yaw) < 0.8) return false;
    const clear = (at: Pose) => this.sea.fits(at, half(build), build.how.beam / 2, 0.1);
    return [[from, lie], [lie, off]].every(([a, b]) => {
      const ship = new Ship(build.how);
      ship.place(a!);
      return rehearse(ship, b!, IN, clear);
    });
  }

  /** Places at steps where a hull can call on its way round, and where nobody else calls; the best first. */
  private steps(landings: readonly StreetAnchor[], build: Build, clockwise: boolean, radius: number): { lie: Pose; off: Pose }[] {
    const { chart, sea, rounds } = this;
    const found: { far: number; lie: Pose; off: Pose }[] = [];
    const out = build.how.beam / 2 + 1.3;
    for (const a of landings) {
      const far = Math.abs(Math.hypot(a.x - chart.cx, a.z - chart.cz) - radius) + hash(Math.round(a.x * 9), Math.round(a.z * 9), 7) * 25;
      if (far > 60 || rounds.some((r) => r?.call && Math.hypot(r.call.lie.x - a.x, r.call.lie.z - a.z) < 18)) continue;
      const ahead = Math.atan2(a.z - chart.cz, a.x - chart.cx) + (clockwise ? Math.PI / 2 : -Math.PI / 2);
      const side = a.dz * Math.cos(ahead) - a.dx * Math.sin(ahead) > 0 ? 1 : -1;
      const yaw = Math.atan2(a.dz * side, -a.dx * side);
      const at = (from: number, along: number): Pose => ({ x: a.x + a.dx * from + a.dz * along, z: a.z + a.dz * from - a.dx * along, yaw });
      const along = ALONG.find((k) => sea.fits(at(out, k), half(build), build.how.beam / 2, 0.2));
      if (along === undefined) continue;
      for (const [i, o] of OFF.entries()) {
        const off = at(out + o, along);
        if (sea.room(off.x, off.z) >= needs(build).berth && sea.fits(off, half(build) * 1.5, build.how.beam / 2, 0.3)) found.push({ far: far + i * 8, lie: at(out, along), off });
      }
    }
    return found.sort((a, b) => a.far - b.far).slice(0, 8);
  }

  /** From where a boat is on to its new round. False when it cannot get there. */
  private *rejoin(b: Boat, { track }: Round, build: Build): Generator<void, boolean> {
    const { ship } = b;
    if (!this.sea.fits(ship, half(build), build.how.beam / 2, 0)) return false;
    const s = track.nearest(ship.x, ship.z) + build.how.length * 5;
    const p = track.at(s, { x: 0, y: 0, z: 0 });
    const way = yield* this.sea.way([{ x: ship.x, z: ship.z, yaw: ship.yaw, fixed: true }, { x: p.x, z: p.z, yaw: track.yaw(s), fixed: true }], needs(build), false);
    if (!way || way.length > 260) return false;
    b.legs = [{ do: 'sail', track: way }];
    return true;
  }

  /** Where a hull can lie near `s`, a little way along if need be: water under all of it, clear of the others and of the rocks. */
  private slip(s: Spot, others: readonly Spot[], rocks: readonly StreetAnchor[]): Spot | null {
    const { grid } = this.town;
    const { length, beam: wide } = HULLS[s.hull].how;
    const [reach, beam] = [length / 2, wide / 2];
    const [dx, dz] = [Math.sin(s.yaw), Math.cos(s.yaw)];
    const along = [-1, -0.5, 0, 0.5, 1];
    const wet = (x: number, z: number) => {
      const c = grid.cellAt(x, z);
      return c < 0 || this.town.top(c) < 0;
    };
    for (const shift of [0, 0.8, -0.8, 1.6, -1.6, 2.4, -2.4]) {
      const [x, z] = [s.x + dx * shift, s.z + dz * shift];
      const keel = along.map((k) => [x + dx * reach * k, z + dz * reach * k] as const);
      if (!keel.every(([a, b]) => [-1, 0, 1].every((i) => wet(a + dz * beam * i, b - dx * beam * i)))) continue;
      if (rocks.some((r) => keel.some(([a, b]) => Math.hypot(r.x - a, r.z - b) < 2.9))) continue;
      if (others.some((o) => along.some((k) => keel.some(([a, b]) => Math.hypot(o.x + Math.sin(o.yaw) * (HULLS[o.hull].how.length / 2) * k - a, o.z + Math.cos(o.yaw) * (HULLS[o.hull].how.length / 2) * k - b) < 2.5)))) continue;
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
      const b = k < 0 ? this.make(s.hull, hash(s.id, 4), s) : old.splice(k, 1)[0]!;
      if (!b) break;
      // Somebody left a lamp burning on every other one, and kitchens are open.
      b.craft.lamps = berths.length || b.craft.model === 'kitchenSampan' || hash(s.id, 6) < 0.55 ? 0.8 : 0;
      b.craft.cabin = b.hull === 'waterTaxi' && b.craft.lamps ? 0.5 : 0;
      if (k < 0 && hash(s.id, 21) < 0.3) this.man(b);
      b.ship.place(s);
      b.berth = s.id;
    }
    for (const b of old) this.scrap(b);
  }

  update(dt: number): void {
    if (this.planning?.next().done) this.planning = null;
    const { water, camera } = this.engine;
    const eye = camera.position;
    this.packet?.update(dt, this.town, eye);
    this.lookOut(dt);
    for (const b of [...this.boats]) this.sail(b, dt);
    this.rockEachOther(dt);
    this.crew.length = 0;
    for (const b of this.boats) {
      const { ship, pose, ride, rock, build, craft } = b;
      craft.presence = Math.max(0, Math.min(1, craft.presence + dt * (b.gone ? -0.7 : 0.7)));
      const lying = b.legs[0]?.do === 'lie' ? b.legs[0].at : b.berth !== null ? ship : null;
      if (lying) b.lines.update(dt, lying, rock, pose);
      else Object.assign(pose, { x: ship.x, z: ship.z, yaw: ship.yaw });
      water.carry(ride, dt, pose.x, pose.z, pose.yaw, ship.ahead);
      rock.update(dt, ship);
      const y = ride.heave + rock.heave.value;
      water.plough(build.line, pose.x, y, pose.z, pose.yaw, Math.max(0, ship.ahead), ship.run, craft.presence);
      attitude(craft.matrix, pose.x, y, pose.z, pose.yaw, ride.pitch + rock.pitch.value, ride.roll + rock.roll.value);
      this.wash(b, dt);
      if (b.helm) this.crew.push(Object.assign(b.helm, this.on(b, 0, HELM.y, HELM.z), { yaw: pose.yaw }));
      if (b.saloon && Math.hypot(pose.x - eye.x, pose.z - eye.z) < FACES) {
        b.saloon.carry((x, y, z) => this.on(b, x, y, z), pose.yaw);
        this.crew.push(...b.saloon.seats);
      }
    }
    if (this.packet) {
      const { hull } = this.packet;
      this.packet.carry((x, y, z) => this.on(hull, x, y, z), hull.pose.yaw);
      this.crew.push(...this.packet.seats);
      if (hull.gone && !hull.craft.presence) this.expect(null);
    }
    for (const c of [...this.callers]) this.serve(c);
    for (const b of [...this.boats]) if (b.gone && !b.craft.presence && b !== this.packet?.hull) this.scrap(b);
  }

  /** A point of a hull in the world. */
  private on(b: Boat, port: number, up: number, ahead: number): Point {
    const { x, y, z } = this.spot.set(port, up, ahead).applyMatrix4(b.craft.matrix);
    return { x, y, z };
  }

  /** Whoever is brought steps out while the boat lies at the steps. */
  private serve(c: Caller): void {
    const { boat, passage, ashore } = c;
    if (boat.legs[0]?.do === 'lie') passage.ashore ??= ashore;
    if (!passage.ashore) Object.assign(passage.seat, this.on(boat, 0, HELM.y, 1.7), { yaw: boat.pose.yaw });
    if (!boat.legs.length) boat.gone = true;
    if (!boat.gone) return;
    passage.lost = !passage.ashore;
    this.callers.splice(this.callers.indexOf(c), 1);
  }

  private sail(b: Boat, dt: number): void {
    const { ship, hand } = b;
    if (b.berth !== null) return;
    let leg = b.legs[0];
    if (!leg && b.round !== null && !b.gone) {
      this.goRound(b);
      leg = b.legs[0];
    }
    if (!leg) {
      ship.update(dt, () => ship.settle(ship, 0));
      return;
    }
    if (leg.do === 'sail') {
      const { track, from, stop } = leg;
      if (hand.track !== track) hand.follow(track, this.sea, from);
      if (b.hull === 'sampan' && b.round !== null && b.linger < -20 && this.rng.chance(dt * 0.02)) b.linger = 5 + this.rng.next() * 12;
      b.linger -= dt;
      ship.update(dt, () => hand.steer(ship, stop === undefined ? undefined : stop - hand.s, b.linger > 0));
      if (stop === undefined ? !track.closed && track.length - hand.s < ship.how.length : stop - hand.s < 1.5 && ship.ahead < 0.25) b.legs.shift();
    } else if (leg.do === 'settle') {
      hand.track = null;
      ship.update(dt, () => ship.settle(leg.at, leg.ease));
      const next = b.legs[1];
      if (!ship.rests(leg.at, next?.do === 'lie' ? 0.12 : 0.5)) return;
      if (next?.do === 'lie') b.lines.tie(next.at, ship);
      b.legs.shift();
    } else {
      Object.assign(ship.orders, { power: 0, rudder: 0, haul: 0, shove: 0, twist: 0 });
      ship.ahead = ship.aside = ship.turn = 0;
      ship.update(dt, () => {});
      if ((leg.seconds -= dt) <= 0 && hand.quiet(b.legs[1]?.do === 'settle' ? b.legs[1].at : leg.at, this.moving)) {
        ship.place(b.pose);
        b.legs.shift();
      }
    }
  }

  /** Once round the town, with a call on the way. */
  private goRound(b: Boat): void {
    const round = this.rounds[b.round!];
    if (!round) return;
    const { track, call } = round;
    if (!call) b.legs = [{ do: 'sail', track }];
    else {
      const from = track.nearest(b.ship.x, b.ship.z);
      b.legs = [{ do: 'sail', track, from, stop: call.s > from + b.ship.how.length * 3 ? call.s : call.s + track.length }, { do: 'settle', at: call.lie, ease: IN }, { do: 'lie', at: call.lie, seconds: 30 + this.rng.next() * 40 }, { do: 'settle', at: call.off, ease: IN }];
    }
  }

  /** One after the other, those under way see where the others are bound for. */
  private lookOut(dt: number): void {
    const moving = this.boats.filter((b) => b.berth === null && !b.gone);
    this.moving = moving.map((b) => b.hand);
    if ((this.watch += (dt * moving.length) / WATCH) < 1) return;
    this.watch = Math.min(1, this.watch - 1);
    const b = moving[(this.turn = (this.turn + 1) % moving.length)]!;
    const leg = b.legs[0];
    b.hand.mind(this.moving, this.sea, leg && leg.do !== 'sail' ? leg.at : undefined);
  }

  /** Wakes run out from whoever passes and rock the others. */
  private rockEachOther(dt: number): void {
    if ((this.feel -= dt) > 0) return;
    this.feel = FEEL;
    for (const m of this.boats) {
      if (m.ship.ahead < 1.2) continue;
      let known = this.crests.get(m);
      if (!known) this.crests.set(m, (known = new WeakMap()));
      for (const b of this.boats) {
        if (b === m) continue;
        const { ahead, side, hit } = reached(m.ship, b.pose.x, b.pose.z, known.get(b) ?? -1);
        known.set(b, ahead);
        if (hit) b.rock.wake(m.build, m.ship.ahead, m.ship.yaw, side);
      }
    }
  }

  /** Bow wave to both sides, and what the screw leaves behind; engines astern drive theirs forward along the hull. */
  private wash(b: Boat, dt: number): void {
    const { ship, build } = b;
    const { beam, thrust } = build.how;
    const { water } = this.engine;
    const [x, z] = [ship.x, ship.z];
    const [s, c] = [Math.sin(ship.yaw), Math.cos(ship.yaw)];
    const stir = (ahead: number, port: number, power: number) => power > 0.015 && water.splash(x + s * ahead + c * port, z + c * ahead - s * port, power);
    b.wake += Math.abs(ship.ahead) * dt;
    if (b.wake > 1.4) {
      b.wake = this.rng.next() * 0.5;
      const power = build.wash * Math.min(1.3, Math.abs(ship.ahead) / build.cruise) ** 2;
      for (const side of [-1, 1]) stir(half(build) * 0.75, beam * 0.43 * side, power * 0.45);
      const rows = Math.ceil(beam / 3);
      for (let i = 0; i < rows; i++) stir(-half(build) * 1.05, beam * 0.6 * ((i + 0.3 + this.rng.next() * 0.4) / rows - 0.5), power);
    }
    b.churn += dt;
    const slow = 1 - Math.min(1, Math.abs(ship.ahead) / build.cruise);
    if (b.churn < 0.3 || b.berth !== null) return;
    b.churn = 0;
    stir(half(build) * (ship.power < 0 ? -0.7 : -1.1), 0, Math.max(0, Math.abs(ship.power) - 0.12) * slow * build.wash * (0.4 + thrust * 0.2));
  }
}
