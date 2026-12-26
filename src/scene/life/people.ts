import { CAST, type ContactShadows, Crowd, type Engine, G, Hold, type Piece, type View, WALKERS } from '../../engine';
import { DECK_Y, doors, hash, homely, LEVELS, levelTop, nodeCell, nodeId, type NodeId, nodeLevel, Rng } from '../../model';
import { abroad, hands, hourShare } from './abroad';
import { type Doing, Performer } from './acting';
import { Aloft } from './aloft';
import type { Helm } from './boats';
import { type Cart, inWay, type Streets } from './carts';
import type { Passage } from './ferry';
import { carriesBrolly, castFor, caught, type Colours, coloursOf, dress, hangs, keysOf, type Look, misplaced, outfit, type Part } from './cast';
import { pastimes, rail } from './leisure';
import type { Actor } from './life';
import type { Folk } from '../voices';
import { type Point, wrap } from './motion';
import { Pavement } from './pavement';
import { Sight } from './sight';
import { BODY, type Looker, type Others, Throng } from './throng';
import { FACE } from './tableau';
import { Treads } from './treads';
import { Wardrobe } from './wardrobe';
import { damp, facing, type Spot, type Step, type World } from './world';

interface Person {
  look: Look;
  colours: Colours;
  body: Performer;
  seed: number;
  /** Walking speed they like, and whether rain makes them run. */
  pace: number;
  flees: boolean;
  /** Which side of the street they keep to, -1..1. */
  lane: number;
  /** Seconds on their way without getting on; below 0, for how long they squeeze through. */
  stuck: number;
  /** Where they last got on. */
  gotX: number;
  gotZ: number;
  node: NodeId;
  /** Surface being walked to, or -1. */
  next: NodeId;
  came: number;
  tx: number;
  tz: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Facing wanted when standing; NaN when it does not matter. */
  face: number;
  speed: number;
  turn: number;
  lookYaw: number;
  lookPitch: number;
  doing: Doing;
  timer: number;
  spot: Spot | null;
  /** Aboard a boat, for good. */
  helm: Helm | null;
  /** On the way here by boat. */
  ride: Passage | null;
  /** Where they still have to walk, whatever else is going on; the last is their own door if they have `keys`. */
  way: Step[];
  keys: boolean;
  /** Seconds they stay indoors. */
  inside: number;
  /** Whom they talk to. */
  mate: Person | null;
  /** Whom they walk beside. */
  lead: Person | null;
  presence: number;
  /** Behind buildings. */
  hidden: boolean;
  fallSpeed: number;
  /** Set for named residents, who stay near home. */
  actor: Actor | null;
  home: NodeId;
  greeted: number;
  /** Arrived where they meant to stand or sit. */
  settled: boolean;
  /** Dressed for rain. */
  rainy: boolean;
  /** Height of the street underfoot over its deck, and where that was. */
  relief: number;
  feltX: number;
  feltZ: number;
  /** How far the umbrella is up. */
  open: number;
  wearing: readonly Piece[];
  /** Whether `wearing` is for the rain, what is in hand and whether they sit; null to dress anew. */
  worn: { wet: boolean; holds: Piece | null; sits: boolean } | null;
}

/** The walking player, or a camera at eye level, which is given room too. */
export function lookerOf({ position: eye, matrixWorld }: Engine['camera'], player: Point | null): Looker | null {
  const { elements: m } = matrixWorld;
  const level = Math.hypot(m[8]!, m[10]!) || 1;
  const at = player ?? (Math.abs(eye.y - DECK_Y - 1.7) < 1.5 ? { x: eye.x, y: DECK_Y, z: eye.z } : null);
  return at && { x: at.x, y: at.y, z: at.z, dx: -m[8]! / level, dz: -m[10]! / level };
}

/** Never leaves their post. */
const stays = (p: Person): boolean => p.doing === 'serve' || p.doing === 'guard';
/** Could as well stand a step further, up to so many metres. */
const STANDING: ReadonlySet<Doing> = new Set(['idle', 'phone', 'talk', 'browse', 'smoke']);
const NEXT = 0.7;
/** Seconds somebody tries to get past others or a stall, before for a while they give them less room. */
const PATIENCE = 1.2;
const SQUEEZE = 3;
const LESS = 0.3;

const TIER_SHARE = [0.85, 0.9, 0.95, 1, 1.15];
/** Metres before a player who appears within which nobody of the cast roams. */
const ELSEWHERE = 9;
/** Height of the eyes as a share of a person's. */
const EYES = 0.93;
/** People keep this far from the walking player. */
const CLEAR = 1.6;
/** Nobody changes clothes closer to the camera than this. */
const PRIVACY = 22;
/** Out of the picture and beyond this no shadow falls into it: moved every fourth frame. */
const ABSENT = 12;
/** In the picture and beyond this: every other frame. */
const DISTANT = 40;

/** Of the cast, how many wander; the others serve, sail and sit. */
const ROAM = 70;
/** Share of all seats taken at the busiest hour. */
const SEATED = 0.75;

/** Share of those who are out that wander about, and that sit at most; and how many of all stay at home in a storm. */
const WANDER = 0.25;
const SIT = 0.2;
const GALE = 0.35;
/** So many came with the first boat; and how many more than there should be make somebody leave. */
const SETTLERS = 10;
const MORE = 3;
/** Less goes on than this where people only come to work, and they stay that much longer at what they do. */
const LONELY = 0.05;
const LONG = 4;
/** Bodies tried on for each of the cast. */
const TRIES = 10;
/** In a place no bigger than this the residents are all there is to see, and stay where they can be seen. */
const VILLAGE = 60;
/** Cells from home at which a newcomer sets out on foot, and seconds after which their windows no longer wait for them. */
const AWAY = 4;
const ON_FOOT = 45;
const BY_BOAT = 120;

/** Pedestrians: a cast with something to do, and the crowd around them. Bodies are the engine's. */
export class People implements Streets {
  private readonly crowd: Crowd;
  private readonly sight: Sight;
  private readonly wardrobe: Wardrobe;
  private readonly throng: Throng;
  private readonly aloft: Aloft;
  private readonly audible: Folk;
  /** Feet near the camera. */
  readonly treads = new Treads();
  /** Where the cast is, for the crowd to walk around. */
  private readonly others: Others = { count: 0, x: new Float32Array(CAST), z: new Float32Array(CAST) };
  private readonly people: Person[] = [];
  private readonly rng = new Rng(4711);
  private actors: readonly Actor[] = [];
  /** Residents on their first way home, and for how many seconds their windows wait for them. */
  private readonly due = new Map<string, number>();
  /** Everybody who has been home. A new list whenever that changes. */
  atHome: readonly Actor[] = [];
  private carts: readonly Cart[] = [];
  /** Who is on each surface, refreshed every few frames. */
  private readonly onNode = new Map<NodeId, Person[]>();
  private tick = 0;
  /** Walkers that should be out. */
  private wanted = 0;
  /** Streets where nobody lives; and of the cast, who is on their feet, who works there, and who sits. */
  private docks: NodeId[] = [];
  private readonly tally = { roam: 0, work: 0, sit: 0 };
  /** The walking player, or null. */
  private looker: Looker | null = null;
  /** A whole town arrived before the bodies did. */
  private waiting = true;

  constructor(
    private readonly engine: Engine,
    private readonly world: World,
    /** Sends a boat for somebody who will live near a place. */
    private readonly ferry: (to: Point) => Passage | null,
  ) {
    this.crowd = new Crowd(engine.renderer, engine.scene, engine.gi, engine.fog);
    this.sight = new Sight(world.town);
    this.wardrobe = new Wardrobe(this.crowd);
    this.throng = this.wardrobe.throng = new Throng(this.crowd.walkers, this.sight, this.wardrobe, CAST, (x, z) => {
      const found = engine.lights.brightest(x, DECK_Y + FACE, z);
      return found && { x: found.lamp.x, y: found.lamp.y, z: found.lamp.z, lux: found.lux };
    });
    this.aloft = new Aloft(world.town, this.crowd.walkers, this.sight, this.wardrobe, this.throng.alike);
    this.audible = { walkers: this.crowd.walkers, present: (i) => this.throng.present(i) };
    engine.await(this.crowd);
  }

  *rebuild(tier: number, fresh: boolean): Generator<void> {
    if (!this.crowd.loaded) {
      this.waiting = true;
      return;
    }
    this.waiting = false;
    const { world } = this;
    const { nav } = world;
    this.docks = world.streets.filter((n) => world.lived[n]! < LONELY);
    // Another town has other people.
    if (fresh) for (const p of [...this.people]) if (!p.helm && !p.actor && !stays(p)) this.remove(p);
    const lost: Person[] = [];
    const open = (n: NodeId) => n < 0 || nav.region[n]! >= 0;
    for (const p of this.people) {
      if (p.helm || p.inside > 0) continue;
      const { spot } = p;
      if (spot) p.spot = world.spots.find((s) => s.id === spot.id) ?? null;
      const stands = nav.region[p.node]! >= 0;
      if (stands && open(p.next) && p.way.every((s) => open(s.node)) && (!spot || p.spot || stays(p))) continue;
      if (!stands) {
        const cell = nodeCell(p.node);
        const level = nodeLevel(p.node);
        if (!world.town.has(cell, level)) {
          // Nobody falls out of a town that another has taken the place of.
          if (fresh) Object.assign(p, { presence: 0, doing: 'leave', lead: null });
          else Object.assign(p, { doing: 'fall', fallSpeed: 0 });
          continue;
        }
        // Someone built here: step aside.
        const free = [0, 1, 2, 3].map((k) => nodeId(world.town.neighbor(cell, k), level)).find((n) => n >= 0 && nav.region[n]! >= 0);
        if (free === undefined) {
          p.presence = 0;
          p.doing = 'leave';
          continue;
        }
        const c = world.center(free);
        Object.assign(p, { node: free, x: (p.x + c.x * 2) / 3, z: (p.z + c.z * 2) / 3, y: c.y });
      }
      lost.push(p);
    }
    this.staff();
    this.settleActors();
    for (const p of lost) {
      if (p.actor) this.goHome(p);
      else if (!stays(p)) this.stroll(p);
    }
    if (fresh) {
      this.count();
      for (let k = this.goal(tier) - this.tally.roam; k > 0 && this.spawn(null); k--);
      for (let k = hands(this.docks.length, world.houses) - this.tally.work; k > 0; k--) this.hire(null);
      for (const s of world.spots) if (this.rng.next() < this.full(tier) * world.lived[s.node]!) this.seat(s);
    }
    yield;
    const street = new Pavement(world, this.solids());
    yield;
    yield* street.furnish(world);
    yield;
    this.sight.survey();
    yield;
    this.sight.rebuild(street);
    this.throng.alike.clear(this.crowd.walkers.low, WALKERS);
    this.people.forEach((p, i) => this.throng.alike.put(WALKERS + i, p.x, p.z));
    this.wanted = this.bustle(tier, street);
    this.throng.rebuild(world, street, this.wanted, fresh);
    yield;
    yield* this.climb(fresh);
  }

  /** There are other places above the streets. */
  climb(fresh = false): Generator<void> {
    return this.aloft.rebuild(this.world.outlooks, homely(this.world.rooms), fresh);
  }

  /** What the crowd has to walk around. */
  private solids(): { x: number; z: number; r: number }[] {
    const { solids, places, ponds } = this.world;
    const out = solids.map(({ x, z, size: r }) => ({ x, z, r }));
    for (const a of ponds) if (Math.abs(a.y - DECK_Y) < 1) out.push({ x: a.x, z: a.z, r: a.radius * 1.22 });
    for (const a of places) if (a.kind === 'stand') for (const t of [-1.4, 0, 1.4]) out.push({ x: a.x + Math.sin(a.yaw) * t, z: a.z + Math.cos(a.yaw) * t, r: 1 });
    return out;
  }

  /** Share of all who are out at the best of times. */
  private share(tier: number): number {
    const gale = Math.max(0, Math.min(1, (G.wind.value.length() - 5) / 4));
    return TIER_SHARE[tier]! * hourShare(G.hour.value) * (1 - 0.1 * G.rain.value - GALE * gale);
  }

  /** Of those who live here, how many are out now. */
  private out(tier: number): number {
    return abroad(this.world.houses) * this.share(tier);
  }

  /** People the streets hold now, besides the cast. */
  private bustle(tier: number, street: Pavement | null): number {
    if (!this.world.houses) return 0;
    const { roam, sit } = this.tally;
    const wish = street?.wish.reduce((a, b) => a + b, 0) ?? 0;
    return Math.round(Math.max(0, Math.min(this.crowd.walkers.low, wish * this.share(tier), this.out(tier) - roam - sit)));
  }

  get street(): Pavement | null {
    return this.throng.street;
  }

  seen(s: number): boolean {
    return this.sight.seen[s] === 1;
  }

  room(cart: Cart, reach: number): number {
    return this.throng.room(cart, reach);
  }

  /** Calls for everybody in the streets within `r`, with half their width. */
  readonly about = (x: number, z: number, r: number, each: (x: number, z: number, r: number) => void): void => {
    const { walkers: w } = this.crowd;
    const { others: o } = this;
    for (let i = 0; i < w.high; i++) if (Math.abs(w.x[i]! - x) < r && Math.abs(w.z[i]! - z) < r) each(w.x[i]!, w.z[i]!, BODY);
    for (let i = 0; i < o.count; i++) if (Math.abs(o.x[i]! - x) < r && Math.abs(o.z[i]! - z) < r) each(o.x[i]!, o.z[i]!, BODY);
  };

  still(x: number, z: number): number {
    return this.throng.kept(x, z) ? Infinity : this.throng.still(x, z);
  }

  /** The crowd, for whoever wants to hear it. */
  get folk(): Folk {
    return this.audible;
  }

  setActors(actors: readonly Actor[]): void {
    this.actors = actors;
    this.settleActors();
  }

  nearestActor(x: number, y: number, z: number, reach: number): Actor | null {
    let best: Actor | null = null;
    let bd = reach;
    for (const p of this.people) {
      if (!p.actor || Math.abs(p.y - y) > 2) continue;
      const d = Math.hypot(p.x - x, p.z - z);
      if (d < bd) [best, bd] = [p.actor, d];
    }
    return best;
  }

  /** How many of the cast wander about, besides those who work. */
  private goal(tier: number): number {
    return this.world.houses ? Math.round(Math.min(ROAM, this.out(tier) * WANDER) * (1 - 0.3 * G.rain.value)) : 0;
  }

  /** Who of the cast does what. */
  private count(): void {
    const about = Object.assign(this.tally, { roam: 0, work: 0, sit: 0 });
    for (const p of this.people) {
      if (p.home >= 0 && !p.actor) about.work++;
      if (p.helm || p.actor || stays(p)) continue;
      if (p.doing === 'sit') about.sit++;
      else about.roam++;
    }
  }

  /** Share of the seats taken at this hour, while there are people for them. */
  private full(tier: number): number {
    return this.tally.sit < this.out(tier) * SIT ? SEATED * hourShare(G.hour.value) : 0;
  }

  /** Somebody already sits here, if it is a free seat. */
  private seat(s: Spot): void {
    if (s.kind !== 'seat' || s.taken || this.people.length >= CAST - 40) return;
    const { rng } = this;
    s.taken = true;
    this.tally.sit++;
    this.enter(Object.assign(this.make(s.node, rng.next(), 'walker'), { x: s.x, y: s.y, z: s.z, tx: s.x, tz: s.z, yaw: s.yaw, face: s.yaw, doing: 'sit', spot: s, timer: rng.range(20, 90), presence: 1, settled: true }));
  }

  private make(node: NodeId, seed: number, part: Part, played?: string, c: Point = this.world.center(node)): Person {
    const r = new Rng(Math.floor(seed * 1e9) + 1);
    const { avatars, clips, early, known } = this.crowd;
    const { alike } = this.throng;
    // Residents look the same however much has arrived.
    const there = avatars.slice(0, part === 'resident' ? early : known);
    // Somebody who does not look like those around.
    const i = WALKERS + this.people.length;
    let look: Look;
    let colours: Colours;
    let own: number;
    let k = 0;
    do {
      own = r.next();
      look = castFor(there, part, k ? r.next() : seed, part === 'resident', own, played);
      colours = coloursOf(avatars[look.avatar]!, look, own, null);
      alike.know(i, keysOf(avatars[look.avatar]!, look, colours, G.rain.value > 0.1));
    } while (++k < TRIES && alike.clash(i, c.x, c.z));
    const body = new Performer(clips, look, avatars[look.avatar]!, own);
    return {
      look,
      colours,
      body,
      seed: own,
      pace: body.pace('walk') * r.range(0.94, 1.1),
      flees: caught(look) && r.chance(0.85),
      lane: (r.chance(0.5) ? 1 : -1) * r.range(0.45, 1),
      node,
      next: -1,
      came: -1,
      tx: c.x,
      tz: c.z,
      x: c.x,
      y: c.y,
      z: c.z,
      yaw: r.range(-3, 3),
      face: NaN,
      speed: 0,
      turn: 0,
      lookYaw: 0,
      lookPitch: 0,
      doing: 'walk',
      timer: 0,
      spot: null,
      helm: null,
      ride: null,
      way: [],
      keys: false,
      inside: 0,
      mate: null,
      lead: null,
      presence: 0,
      hidden: false,
      fallSpeed: 0,
      actor: null,
      home: -1,
      greeted: 0,
      stuck: 0,
      gotX: c.x,
      gotZ: c.z,
      settled: false,
      rainy: G.rain.value > 0.1,
      relief: 0,
      feltX: Infinity,
      feltZ: 0,
      open: 0,
      wearing: [],
      worn: null,
    };
  }

  private dress(i: number, p: Person): void {
    const { crowd, throng } = this;
    const { look } = p;
    const avatar = crowd.avatars[look.avatar]!;
    if (p.actor) p.colours = coloursOf(avatar, look, p.seed, p.actor.color);
    dress(crowd, i, p.colours);
    crowd.wear(i, look.avatar, p.wearing);
    throng.alike.know(WALKERS + i, keysOf(avatar, look, p.colours, p.rainy));
  }

  /** Somebody comes out of a door, or from where they are not seen; into a whole new town (`view` is null) from nowhere. */
  private spawn(view: View | null): boolean {
    const { world, rng } = this;
    const instant = !view;
    if (this.people.length >= CAST || !world.streets.length) return false;
    let node = -1;
    let door: { x: number; y: number; z: number; dx: number; dz: number } | null = null;
    // Best of a few random picks: brighter places fill first.
    let best = -1;
    for (let i = 0, k = 0; i < 4 && k < 40; k++) {
      const from = !instant && world.doors.length ? rng.pick(world.doors) : null;
      const n = from ? world.nodeAt(from.x, from.y, from.z) : rng.pick(world.streets);
      if (n < 0 || !world.lived[n]) continue;
      i++;
      const crowd = this.onNode.get(n)?.length ?? 0;
      const score = (0.4 + world.heat[n]! * 1.4) * world.lived[n]! * rng.next() - crowd * 1.5;
      if (score > best) [best, node, door] = [score, n, from];
    }
    if (node < 0) return false;
    const p = this.make(node, rng.next(), 'walker');
    if (door) Object.assign(p, { x: door.x, z: door.z, yaw: facing(door.dx, door.dz) });
    else {
      const c = nodeCell(node);
      const v = world.town.grid.quads[c * 4 + rng.int(4)]! * 2;
      const t = rng.next() * 0.55;
      p.x += (world.town.grid.verts[v]! - p.x) * t;
      p.z += (world.town.grid.verts[v + 1]! - p.z) * t;
    }
    if (view && !door && view.sees(p.x, p.y + 1, p.z, 2)) return false;
    if (!door) p.presence = 1;
    this.enter(p);
    this.stroll(p);
    if (instant) p.speed = p.pace;
    if (rng.chance(0.24) && this.people.length < CAST) {
      // Two of them, side by side.
      const q = this.make(node, rng.next(), 'walker');
      Object.assign(q, { lead: p, x: p.x + 0.7, z: p.z, yaw: p.yaw, presence: p.presence, speed: p.speed, pace: p.pace, lane: p.lane });
      this.enter(q);
    }
    return true;
  }

  /** Somebody comes to work where nobody lives, by boat if one would see them appear. */
  private hire(view: View | null): void {
    const { world, rng, docks, people } = this;
    if (!docks.length || people.length >= CAST) return;
    let node = docks[0]!;
    let most = -1;
    for (let i = 0; i < 6; i++) {
      const n = rng.pick(docks);
      const { x, z } = world.center(n);
      const alone = people.reduce((d, p) => (p.home < 0 || p.actor ? d : Math.min(d, Math.hypot(p.x - x, p.z - z))), 1e3);
      if (alone > most) [node, most] = [n, alone];
    }
    const c = world.center(node);
    const ride = view?.sees(c.x, c.y + 1, c.z, 4) ? this.ferry(c) : null;
    if (!ride && view?.sees(c.x, c.y + 1, c.z, 4)) return;
    const p = Object.assign(this.make(node, rng.next(), 'sailor'), { home: node, next: node, ride, helm: ride?.seat ?? null });
    this.enter(p);
    if (ride) {
      Object.assign(p, { doing: 'idle', settled: true, yaw: ride.seat.yaw });
      return;
    }
    p.presence = 1;
    for (let k = 0; k < 8 && p.doing === 'walk'; k++) {
      if (p.next < 0) p.next = p.node;
      this.arrive(p);
    }
    Object.assign(p, { x: p.tx, z: p.tz, yaw: Number.isNaN(p.face) ? p.yaw : p.face });
  }

  private enter(p: Person): void {
    this.people.push(p);
    this.dress(this.people.length - 1, p);
    this.throng.alike.put(WALKERS + this.people.length - 1, p.x, p.z);
  }

  private remove(p: Person): void {
    const i = this.people.indexOf(p);
    if (i < 0) return;
    this.release(p);
    // Whoever walks beside them notices.
    p.doing = 'leave';
    const last = this.people.pop()!;
    this.throng.alike.stands(WALKERS + this.people.length, 0);
    if (last !== p) {
      this.people[i] = last;
      this.dress(i, last);
    }
  }

  private release(p: Person): void {
    if (p.spot) p.spot.taken = false;
    p.spot = null;
    if (p.mate) p.mate.mate = null;
    p.mate = null;
  }

  /** Vendors and cooks belong to their stall, guards to their gate. */
  private staff(): void {
    for (const s of this.world.spots) {
      const guards = s.why === 'guard';
      if ((s.kind !== 'stall' && s.kind !== 'counter' && !guards) || s.taken || this.people.length >= CAST - 20) continue;
      const seed = hash(Math.round(s.x * 10), Math.round(s.z * 10), 5);
      const p = this.make(s.node, seed, guards ? 'guard' : s.kind === 'counter' || seed < 0.4 ? 'cook' : 'vendor');
      s.taken = true;
      Object.assign(p, { x: s.x, y: s.y, z: s.z, tx: s.x, tz: s.z, yaw: s.yaw, face: s.yaw, doing: guards ? 'guard' : 'serve', spot: s, timer: 1e9, presence: 1 });
      this.enter(p);
    }
    for (const p of [...this.people]) if (stays(p) && !p.spot) this.remove(p);
  }

  /** Somebody dressed for the weather takes their place. */
  private recast(p: Person): void {
    const part = p.doing === 'guard' ? 'guard' : p.doing !== 'serve' ? (p.home < 0 ? 'walker' : 'sailor') : p.spot?.kind === 'counter' ? 'cook' : 'vendor';
    const { look, colours, body, seed, pace, flees } = this.make(p.node, this.rng.next(), part);
    Object.assign(p, { look, colours, body, seed, pace, flees, worn: null });
    this.dress(this.people.indexOf(p), p);
  }

  /** One for every manned boat and one for every passenger, one a frame. */
  private man(crew: readonly Helm[]): void {
    const free = new Set(crew);
    for (const p of [...this.people]) if (p.helm && !free.delete(p.helm) && !p.ride) this.remove(p);
    const [helm] = free;
    if (!helm || this.people.length >= CAST) return;
    if (helm.doing) this.enter(Object.assign(this.make(0, this.rng.next(), 'walker', undefined, helm), { helm, ride: helm.passage ?? null, node: -1, yaw: helm.yaw, doing: helm.doing, settled: true, presence: 1 }));
    else this.enter(Object.assign(this.make(0, this.rng.next(), 'sailor'), { helm, node: -1, doing: helm.rides ? 'ride' : 'sit', settled: true, presence: 1 }));
  }

  private settleActors(): void {
    const wanted = new Map(this.actors.map((a) => [a.id, a]));
    for (const p of [...this.people]) {
      if (!p.actor) continue;
      const a = wanted.get(p.actor.id);
      if (!a) this.remove(p);
      else {
        p.actor = a;
        p.home = this.homeNode(a);
        wanted.delete(a.id);
      }
    }
    for (const a of wanted.values()) {
      const home = this.homeNode(a);
      if (home < 0) continue;
      // There is always room for a resident.
      const guest = this.people.length < CAST ? null : this.people.find((p) => !p.actor && !p.helm && !stays(p));
      if (guest) this.remove(guest);
      let h = 7;
      for (let i = 0; i < a.id.length; i++) h = (h * 31 + a.id.charCodeAt(i)) | 0;
      const p = this.make(home, hash(h, 9), 'resident', a.body);
      const c = this.world.center(home);
      // One newcomer is an arrival; many are a town that was here before.
      const ride = wanted.size === 1 && nodeLevel(home) === 0 ? this.ferry(c) : null;
      Object.assign(p, { actor: a, home, presence: 0, ride, helm: ride?.seat ?? null });
      this.enter(p);
      this.stroll(p);
      if (ride) Object.assign(p, { doing: 'idle', settled: true, yaw: ride.seat.yaw });
      if (ride || (wanted.size === 1 && this.approach(p))) this.due.set(a.id, ride ? BY_BOAT : ON_FOOT);
    }
    this.light();
  }

  /** Put a newcomer some way down the street, to be seen walking home. False where no way leads to a door. */
  private approach(p: Person): boolean {
    const { world } = this;
    const off = (n: NodeId) => Math.abs(this.steps(n, p.home) - AWAY);
    for (const n of [...world.streets].sort((a, b) => off(a) - off(b)).slice(0, 8)) {
      const way = this.homeward(p, n);
      if (!p.keys || way.length < 4) continue;
      Object.assign(p, { ...world.center(n), node: n, came: -1, next: -1, way, settled: false });
      return true;
    }
    p.keys = false;
    return false;
  }

  /** Whose windows are lit. */
  private light(): void {
    for (const id of this.due.keys()) if (!this.actors.some((a) => a.id === id)) this.due.delete(id);
    this.atHome = this.actors.filter((a) => !this.due.has(a.id));
  }

  /** The surface outside a resident's door: their own floor if it has one, else the street below. */
  private homeNode(a: Actor): NodeId {
    const { town, nav } = this.world;
    const own = doors(town, a.cell);
    const door = own.find((d) => d.level === a.level) ?? own[0];
    if (door) return door.node;
    const seen = new Set([a.cell]);
    const queue = [a.cell];
    for (let q = 0; q < queue.length && q < 200; q++) {
      const n = queue[q]! * LEVELS;
      if (nav.region[n]! >= 0) return n;
      for (let k = 0; k < 4; k++) {
        const c = town.neighbor(queue[q]!, k);
        if (c >= 0 && !seen.has(c)) {
          seen.add(c);
          queue.push(c);
        }
      }
    }
    return -1;
  }

  /** Pick the next surface and head for the shared edge. */
  private stroll(p: Person): void {
    const { nav, heat, town } = this.world;
    this.release(p);
    p.doing = 'walk';
    p.face = NaN;
    p.way = [];
    let best = -1;
    let edge = -1;
    for (let k = 0; k < 4; k++) {
      const n = nav.links[p.node * 4 + k]!;
      if (n < 0) continue;
      if (p.home >= 0 && this.steps(n, p.home) > 2) continue;
      let w = (LONELY + this.world.lived[n]!) * (1 + heat[n]! * 0.35) * (n === p.came ? 0.06 : 1) * (0.25 + this.rng.next());
      w /= 1 + (this.onNode.get(n)?.length ?? 0) * 0.35;
      if (w > best) [best, edge] = [w, k];
    }
    if (edge < 0) {
      this.pause(p, 'idle', 3 + this.rng.next() * 8);
      return;
    }
    const { quads, verts } = town.grid;
    const c = nodeCell(p.node);
    const a = quads[c * 4 + edge]! * 2;
    const b = quads[c * 4 + ((edge + 1) & 3)]! * 2;
    const t = 0.5 + p.lane * 0.32 + (this.rng.next() - 0.5) * 0.06;
    p.next = nav.links[p.node * 4 + edge]!;
    p.tx = verts[a]! + (verts[b]! - verts[a]!) * t;
    p.tz = verts[a + 1]! + (verts[b + 1]! - verts[a + 1]!) * t;
    const y = levelTop(nodeLevel(p.node));
    [p.tx, p.tz] = this.world.shore(p.tx, y, p.tz) ?? this.vacant(p.tx, y, p.tz) ?? [p.tx, p.tz];
  }

  /** Rough distance between surfaces in cells. */
  private steps(a: NodeId, b: NodeId): number {
    const { centers } = this.world.town.grid;
    const [ca, cb] = [nodeCell(a) * 2, nodeCell(b) * 2];
    return Math.hypot(centers[ca]! - centers[cb]!, centers[ca + 1]! - centers[cb + 1]!) / 6;
  }

  private pause(p: Person, doing: Doing, seconds: number): void {
    p.doing = doing;
    p.timer = seconds;
    p.next = -1;
    if (doing === 'idle') {
      p.tx = p.x;
      p.tz = p.z;
    }
  }

  /** Just walked onto a new surface: maybe there is something to do here. */
  private arrive(p: Person): void {
    const { world, rng } = this;
    p.came = p.node;
    p.node = p.next;
    const here = this.onNode.get(p.node);
    const works = p.home >= 0 && !p.actor;
    const slow = works ? 5 : p.actor ? 2.2 : 1;
    const raining = G.rain.value > 0.1;
    if (raining && p.flees && !p.actor && rng.chance(0.75)) return this.stroll(p);
    if (!p.actor && this.looker && this.throng.central(p.x - this.looker.x, p.z - this.looker.z, this.looker)) return this.stroll(p);

    const spots = world.spotsAt.get(p.node);
    if (spots && rng.chance(works ? 0.8 : 0.4)) {
      const s = spots[rng.int(spots.length)]!;
      if (!s.taken && !this.trodden(s.x, s.y, s.z) && s.kind !== 'stall' && s.kind !== 'counter' && s.why !== 'guard') {
        this.pause(p, s.kind === 'seat' ? 'sit' : s.kind === 'angler' ? 'fish' : s.kind === 'browse' ? 'browse' : s.why === 'smokers' ? 'smoke' : rng.chance(0.5) ? 'phone' : 'idle', (14 + rng.next() * 30) * (works ? LONG : 1));
        s.taken = true;
        Object.assign(p, { spot: s, tx: s.x, tz: s.z, face: s.yaw });
        return;
      }
    }
    const friend = here?.find((o) => (o.doing === 'idle' || o.doing === 'phone') && !o.mate && !o.lead && o !== p);
    const beside = friend && rng.chance(0.55) ? this.beside(friend) : null;
    if (friend && beside) {
      const t = 8 + rng.next() * 16;
      this.pause(p, 'talk', t);
      friend.doing = 'talk';
      friend.timer = t;
      p.mate = friend;
      friend.mate = p;
      Object.assign(p, beside);
      return;
    }
    const cell = nodeCell(p.node);
    const level = nodeLevel(p.node);
    if (rng.chance(0.16 * slow)) {
      // An edge with a view.
      for (let i = 0, k = rng.int(4); i < 4; i++, k = (k + 1) & 3) {
        const edge = level === 0 && rail(world, cell, k, rng.range(0.25, 0.75));
        if (!edge) continue;
        const { x, z, face } = edge;
        const sit = G.wet.value < 0.4 && rng.chance(0.4);
        this.pause(p, sit ? 'dangle' : works ? rng.pick(['fish', 'smoke', 'idle']) : 'idle', (12 + rng.next() * 25) * (works ? LONG : 1));
        const on = sit ? 0.63 : 0;
        Object.assign(p, { tx: x + Math.sin(face) * on, tz: z + Math.cos(face) * on, face });
        return;
      }
    }
    const door = world.doorsAt.get(p.node)?.[0];
    if (door && rng.chance((raining ? 0.3 : 0.1) * slow)) {
      // Beside a doorway, back to the wall, out of the rain.
      const side = rng.chance(0.5) ? 1 : -1;
      const [tx, tz] = [door.x + door.dx * 0.55 + door.dz * 1.05 * side, door.z + door.dz * 0.55 - door.dx * 1.05 * side];
      if (this.footing(tx, p.y, tz)) {
        this.pause(p, rng.chance(0.5) ? 'phone' : 'idle', 10 + rng.next() * 30);
        Object.assign(p, { tx, tz, face: facing(door.dx, door.dz) + side * 0.25 });
        return;
      }
    }
    if (rng.chance(0.05 * slow) && !raining) {
      this.pause(p, rng.chance(0.6) ? 'phone' : 'idle', 5 + rng.next() * 12);
      p.tx = p.x;
      p.tz = p.z;
      return;
    }
    this.stroll(p);
  }

  /** Neither in a wall nor in the water, nor in what stands there, nor on somebody's feet. */
  private footing(x: number, y: number, z: number): boolean {
    return this.world.nodeAt(x, y, z) >= 0 && !this.world.shore(x, y, z) && !this.trodden(x, y, z) && !this.vacant(x, y, z);
  }

  /** Where there is room for somebody who would walk into what stands in a street, null for everyone else. */
  private vacant(x: number, y: number, z: number): [number, number] | null {
    const footway = Math.abs(y - DECK_Y) < 1 ? this.street?.footway : undefined;
    const place = footway?.from(x, z) ?? -1;
    return place < 0 ? null : [footway!.x(place), footway!.z(place)];
  }

  private trodden(x: number, y: number, z: number): boolean {
    return Math.abs(y - DECK_Y) < 1 && !!this.throng.still(x, z, BODY);
  }

  /** Where to stand and talk to somebody. */
  private beside({ x, y, z }: Person): { tx: number; tz: number } | null {
    for (let i = 0; i < 5; i++) {
      const a = this.rng.range(0, 6.28);
      const [tx, tz] = [x + Math.sin(a) * 0.95, z + Math.cos(a) * 0.95];
      if (this.footing(tx, y, tz)) return { tx, tz };
    }
    return null;
  }

  update(dt: number, player: Point | null, tier: number, view: View, contact: ContactShadows, crew: readonly Helm[], carts: readonly Cart[]): void {
    const { people } = this;
    if (!this.crowd.loaded) return;
    if (this.waiting) for (const _ of this.rebuild(tier, true));
    this.carts = carts;
    this.man(crew);
    for (const [id, left] of this.due) this.due.set(id, left - dt);
    if ([...this.due.values()].some((left) => left <= 0)) {
      for (const [id, left] of this.due) if (left <= 0) this.due.delete(id);
      this.light();
    }
    this.tick++;
    if (this.tick % 4 === 0) {
      this.onNode.clear();
      for (const p of people) {
        const list = this.onNode.get(p.node);
        if (list) list.push(p);
        else this.onNode.set(p.node, [p]);
      }
    }
    if (this.tick % 12 === 0) {
      this.count();
      const { roam, work } = this.tally;
      const crew = hands(this.docks.length, this.world.houses);
      const goal = this.goal(tier) + crew;
      if (roam < goal && work < crew) this.hire(view);
      else if (roam < goal) this.spawn(view);
      else if (roam > Math.max(goal, SETTLERS) + MORE) {
        const p = people[this.rng.int(people.length)]!;
        if (!p.actor && !p.lead && p.doing === 'walk' && (this.world.doorsAt.has(p.node) || !view.sees(p.x, p.y + 1, p.z, 2))) this.retire(p);
      }
    }
    const { spots } = this.world;
    const spot = this.tick % 3 || !spots.length ? null : this.rng.pick(spots);
    if (spot && this.rng.next() < this.full(tier) * this.world.lived[spot.node]! && !view.sees(spot.x, spot.y + 1, spot.z, 2)) this.seat(spot);
    const rain = G.rain.value > 0.1;
    const eye = this.engine.camera.position;
    for (let i = people.length - 1; i >= 0; i--) {
      const p = people[i]!;
      const turn = i + this.tick;
      const d = Math.sqrt((p.x - eye.x) ** 2 + (p.y - eye.y) ** 2 + (p.z - eye.z) ** 2);
      p.hidden = d > ABSENT && this.behind(p);
      const absent = p.hidden || (!p.helm && !view.sees(p.x, p.y + 1, p.z, 2));
      if (absent && !(turn & 63) && !p.helm && !p.actor && misplaced(this.crowd.avatars[p.look.avatar]!, p.look, rain, 1)) this.recast(p);
      // Whoever sits where nobody looks hardly needs moving.
      if (absent && turn & 15 && p.settled && (p.doing === 'sit' || stays(p))) continue;
      const rare = absent && d > ABSENT ? 3 : d > DISTANT ? 1 : 0;
      if (turn & rare) continue;
      const passed = rare ? Math.min(dt * (rare + 1), 0.1) : dt;
      this.step(p, passed, player, rain);
      if (!(turn & 63) || Math.abs(p.x - p.feltX) + Math.abs(p.z - p.feltZ) > Math.min(0.3, d * 0.015)) {
        p.relief = this.world.ground.relief(p.x, p.y, p.z);
        [p.feltX, p.feltZ] = [p.x, p.z];
      }
      this.show(p, i, d, passed, rain);
      if (p.presence > 0 || (p.doing !== 'leave' && p.y >= -2)) continue;
      this.remove(p);
      // Residents come back.
      if (p.actor) this.settleActors();
    }
    this.draw(dt, player, tier, view, contact);
  }

  /** Whether they are in a street that cannot be seen from the camera. */
  private behind({ helm, way, node, y }: Person): boolean {
    const { street } = this.throng;
    const s = !street || helm || way.length || node < 0 || Math.abs(y - DECK_Y) > 1 ? -1 : street.of[nodeCell(node)]!;
    return s >= 0 && !this.sight.seen[s];
  }

  private draw(dt: number, player: Point | null, tier: number, view: View, contact: ContactShadows): void {
    const { people, crowd, others, sight, throng, engine, treads } = this;
    const eye = engine.camera.position;
    const looker = (this.looker = lookerOf(engine.camera, player));
    if (looker && throng.jumps(eye, looker)) this.part(looker);
    treads.clear();
    crowd.begin(engine.camera, view, contact);
    people.forEach((p, i) => {
      const onStreet = !p.helm && Math.abs(p.y - DECK_Y) < 1;
      others.x[i] = onStreet ? p.x : 1e9;
      others.z[i] = p.z;
      // Before their first turn nobody has a place.
      if (p.presence < 0.02 || p.hidden || !p.worn) return;
      const { puppet } = p.body;
      if (!p.helm) treads.add(eye, puppet.x, puppet.y, puppet.z);
      const slot = crowd.show(i, puppet.x, puppet.y, puppet.z, puppet.yaw, puppet.speed, puppet.step, puppet.size);
      if (slot >= 0) puppet.write(crowd.motion, slot);
    });
    others.count = people.length;
    if (this.tick % 30 === 1) this.wanted = this.bustle(tier, throng.street);
    sight.update(eye);
    this.wardrobe.update(eye, dt);
    throng.day = G.night.value < 0.5;
    throng.update(dt, G.time.value, eye, looker, view, this.wanted, G.rain.value, others, this.carts);
    this.aloft.update(dt, G.time.value, eye, view, Math.min(1, hourShare(G.hour.value) * 1.5), G.rain.value);
    crowd.walk(G.time.value);
    const { walkers: w } = crowd;
    for (let i = 0; i < w.high; i++) if (w.seen[i] === 2) treads.add(eye, w.x[i]!, w.y[i]!, w.z[i]!);
    crowd.end();
    engine.tally(crowd.stats);
  }

  /** The player appears in a street: whoever of the cast roams near before them is somewhere else. */
  private part({ x, z, dx, dz }: Looker): void {
    for (const p of [...this.people]) {
      const [ox, oz] = [p.x - x, p.z - z];
      if (p.actor || p.helm || p.spot?.seat || stays(p) || Math.hypot(ox, oz) > ELSEWHERE || ox * dx + oz * dz < 0) continue;
      this.remove(p);
    }
  }

  /** The face the picture is about, in the small scene before the player. */
  get scene(): Point | null {
    const { walkers: w, avatars } = this.crowd;
    const i = this.throng.star;
    if (i < 0) return null;
    const { avatar, size } = w.gaits[i]!;
    return { x: w.x[i]! + Math.sin(w.yaw[i]!) * 0.08, y: w.y[i]! + avatars[avatar]!.height * size * EYES, z: w.z[i]! + Math.cos(w.yaw[i]!) * 0.08 };
  }

  /** Head indoors through the nearest door, or slip away if there is none. */
  private retire(p: Person): void {
    const door = this.world.doorsAt.get(p.node)?.[0];
    this.pause(p, 'leave', door ? 6 : 0);
    if (door) Object.assign(p, { tx: door.x - door.dx * 0.4, tz: door.z - door.dz * 0.4 });
  }

  private step(p: Person, dt: number, player: Point | null, rain: boolean): void {
    if (p.helm) {
      Object.assign(p, { x: p.helm.x, y: p.helm.y, z: p.helm.z, yaw: p.helm.yaw });
      if (p.ride) this.disembark(p, dt);
      return;
    }
    if (p.inside > 0) {
      p.inside -= dt;
      p.presence = Math.max(0, p.presence - dt * 3);
      if (p.inside <= 0) this.onward(p);
      return;
    }
    if (p.doing === 'fall') {
      p.fallSpeed += 12 * dt;
      p.y -= p.fallSpeed * dt;
      if (p.y < 0 && p.presence > 0) {
        this.engine.water.splash(p.x, p.z, 0.4);
        this.engine.weather.burst('spray', p.x, 0.2, p.z, 0xbfe8ff);
        p.presence = 0;
        p.y = -5;
      }
      return;
    }

    if (p.way.length) return this.follow(p, dt);
    if (p.lead) this.accompany(p);
    const [fromX, fromZ] = [p.x, p.z];
    // Goal: where to, how fast, facing where.
    let dx = p.tx - p.x;
    let dz = p.tz - p.z;
    let left = Math.sqrt(dx * dx + dz * dz);
    const walking = p.doing === 'walk';
    if (walking && !p.lead && (left < 0.45 || (left < 2 && p.next >= 0 && this.world.nodeAt(p.x, p.y, p.z) === p.next))) {
      this.arrive(p);
      dx = p.tx - p.x;
      dz = p.tz - p.z;
      left = Math.hypot(dx, dz);
    }
    const settled = p.doing !== 'walk' && left < 0.12;
    const hurry = rain && p.flees && walking ? p.body.pace('jog') / p.pace : 1;
    let want = settled ? 0 : p.pace * hurry * (walking ? 1 : Math.min(1, 0.25 + left));
    if (p.lead) want = Math.min(p.pace * 1.35, p.lead.speed + (left - 0.35) * 1.4);
    if (p.actor && !p.actor.happy) want *= 0.8;
    let heading = settled || left < 1e-3 ? p.yaw : facing(dx, dz);
    if (settled && !Number.isNaN(p.face)) heading = p.face;
    // Things in the way.
    let [wayX, wayZ] = [0, 0];
    const street = walking && Math.abs(p.y - DECK_Y) < 1 ? this.street : null;
    const s = street?.at(this.world.town, p.x, p.z) ?? -1;
    if (street && s >= 0) {
      street.pass(s, p.x, p.z, dx / (left + 1e-3), dz / (left + 1e-3), p.pace);
      [wayX, wayZ] = [street.way.x, street.way.z];
      const { next } = p.lead ?? p;
      const side = (wayX || wayZ) && next >= 0 ? [0, 1, 2, 3].find((k) => street.link[s * 4 + k] === street.of[nodeCell(next)]) : undefined;
      if (side !== undefined && street.footway.round(s * 4 + side, p.x, p.z)) heading = facing(street.footway.to.x, street.footway.to.z);
    }
    if (settled && p.mate) heading = facing(p.mate.x - p.x, p.mate.z - p.z);

    let lookYaw = 0;
    let lookPitch = p.doing === 'phone' ? -0.1 : 0;
    p.body.waving = false;
    p.body.talking = p.doing === 'talk' && settled ? 1 : 0;
    if (player && Math.abs(player.y - p.y) < 2) {
      const px = player.x - p.x;
      const pz = player.z - p.z;
      const pd = Math.sqrt(px * px + pz * pz);
      if (p.actor && pd < 4.5 && p.doing !== 'leave') {
        want = 0;
        heading = facing(px, pz);
        if (pd < 2.4) p.body.talking = 1;
      }
      if (p.actor && pd < 9) p.greeted += dt;
      else if (pd > 14) p.greeted = 0;
      if (p.actor?.happy && p.greeted > 0.2 && p.greeted < 2.6) p.body.waving = true;
      // Residents look at whom they know.
      const off = wrap(facing(px, pz) - p.yaw);
      if (p.actor && pd < 5.5 && Math.abs(off) < 1.6) lookYaw = off;
      if (walking && !p.actor) {
        const [ox, oz] = this.throng.aside(-px, -pz, Math.sin(p.yaw), Math.cos(p.yaw));
        p.x += ox * dt;
        p.z += oz * dt;
      }
      if (pd < 3.2 && pd > 1e-3 && p.doing !== 'sit' && !stays(p)) {
        // Step aside in good time, on whichever side they already are.
        const side = px * Math.cos(p.yaw) - pz * Math.sin(p.yaw) > 0 ? -1 : 1;
        const ahead = (px * Math.sin(p.yaw) + pz * Math.cos(p.yaw)) / pd;
        const aside = Math.abs(px * Math.cos(p.yaw) - pz * Math.sin(p.yaw));
        if (p.speed > 0.2 && ahead > 0.3 && aside < CLEAR) {
          p.x += Math.cos(p.yaw) * side * 0.9 * dt;
          p.z -= Math.sin(p.yaw) * side * 0.9 * dt;
        }
        if (pd < CLEAR) {
          const k = ((CLEAR - pd) * 4 * dt) / pd;
          p.x -= px * k;
          p.z -= pz * k;
        }
      }
    }

    if (!p.spot?.seat && !stays(p))
      for (const c of this.carts) {
        const k = inWay(c, p.x, p.z) * 2.5 * dt * ((p.x - c.x) * c.dz < (p.z - c.z) * c.dx ? -1 : 1);
        p.x += c.dz * k;
        p.z -= c.dx * k;
      }

    const room = p.stuck < 0 ? LESS : 1;
    if (walking || !settled) {
      for (const o of this.onNode.get(p.node) ?? []) {
        if (o === p) continue;
        const ox = o.x - p.x;
        const oz = o.z - p.z;
        const od = Math.sqrt(ox * ox + oz * oz);
        const gap = o === p.mate || o === p.lead || o.lead === p ? 0.6 : 0.8;
        if (od > gap || od < 1e-3) continue;
        const ahead = (ox * Math.sin(p.yaw) + oz * Math.cos(p.yaw)) / od;
        // Keep right of whoever is in the way, and never bunch up behind.
        const k = ((gap - od) * 2 * dt * room) / od;
        p.x += (-ox + (ahead > 0.3 ? -oz : 0)) * k;
        p.z += (-oz + (ahead > 0.3 ? ox : 0)) * k;
        if (ahead > 0.6) want *= 0.75;
      }
      if (Math.abs(p.y - DECK_Y) < 1) {
        const [ox, oz] = this.throng.crowding(p.x, p.z, p.yaw);
        p.x += ox * dt * 4 * room;
        p.z += oz * dt * 4 * room;
        // Somebody has the place: the one beside it will do.
        if (STANDING.has(p.doing) && !p.lead && !p.spot?.seat && left < NEXT && (ox || oz) && this.footing(p.x + ox, p.y, p.z + oz)) [p.tx, p.tz] = [p.x + ox, p.z + oz];
      }
    }

    if (walking) {
      if (s >= 0) {
        p.x += wayX * dt * room;
        p.z += wayZ * dt * room;
      } else {
        const [ax, az] = this.world.ground.aside(p.x, p.y, p.z);
        // Whoever comes straight at it goes round on the right.
        const on = ax * Math.sin(p.yaw) + az * Math.cos(p.yaw) < -0.3 * Math.hypot(ax, az) ? 1 : 0;
        p.x += (ax + az * on) * damp(dt, 5);
        p.z += (az - ax * on) * damp(dt, 5);
      }
    }

    // Around what stands there, not through it, unless there is no other way.
    const free = !stays(p) && p.stuck >= 0 && (walking || left > 1) ? this.vacant(p.x, p.y, p.z) : null;
    if (free) {
      const [ox, oz] = [free[0] - p.x, free[1] - p.z];
      const far = Math.hypot(ox, oz) + 1e-3;
      const k = this.street!.footway.out(far, dt * 1.5) / far;
      p.x += ox * k;
      p.z += oz * k;
    }

    // Jetties lie a little off deck height.
    p.y += ((p.spot?.kind === 'angler' ? p.spot.y : levelTop(nodeLevel(p.node))) - p.y) * damp(dt, 5);

    const off = wrap(heading - p.yaw);
    const rate = Math.max(-4.2, Math.min(4.2, off * 5));
    p.turn += (rate - p.turn) * damp(dt, 9);
    p.yaw = wrap(p.yaw + p.turn * dt);
    if (Math.abs(off) > 1) want *= Math.abs(off) > 2 ? 0.05 : 0.4;
    p.speed += (want - p.speed) * damp(dt, want > p.speed ? 3.5 : 7);
    if (p.speed < 0.01) p.speed = 0;
    const go = Math.min(p.speed * dt, walking ? 1 : left + 0.02);
    p.x += Math.sin(p.yaw) * go;
    p.z += Math.cos(p.yaw) * go;
    if (!walking && left < 0.5) {
      // Ease onto the mark.
      const k = damp(dt, 4);
      p.x += (p.tx - p.x) * k;
      p.z += (p.tz - p.z) * k;
    }
    // Some seats are in the water.
    const dry = p.spot && left < 1 ? null : this.world.shore(p.x, p.y, p.z);
    if (dry) [p.x, p.z] = dry;
    // Nobody is pushed over the edge.
    if (walking && this.world.nodeAt(p.x, p.y, p.z) < 0 && this.world.nodeAt(fromX, p.y, fromZ) >= 0) {
      const c = this.world.center(p.node);
      const k = (p.pace * dt) / (Math.hypot(c.x - fromX, c.z - fromZ) + 1);
      [p.x, p.z] = [fromX + (c.x - fromX) * k, fromZ + (c.z - fromZ) * k];
    }
    if (walking) {
      if (p.stuck < 0) p.stuck = Math.min(0, p.stuck + dt);
      else if (Math.hypot(p.x - p.gotX, p.z - p.gotZ) > 0.3) Object.assign(p, { stuck: 0, gotX: p.x, gotZ: p.z });
      else if (p.speed > 0.3) p.stuck += dt;
      if (p.stuck > PATIENCE) {
        p.stuck = -SQUEEZE;
        // Something they cannot get round: on along the other side of the street.
        if (!p.lead) {
          Object.assign(p, { lane: -p.lane, node: s < 0 ? p.node : street!.nodes[s] });
          this.stroll(p);
        }
      }
    }
    if (p.doing !== 'walk' && settled) {
      p.timer -= dt;
      if (p.timer <= 0) {
        if (p.doing === 'leave') p.presence -= dt * 3;
        else if (!stays(p)) this.onward(p);
      }
    }
    if (p.doing !== 'leave') p.presence = Math.min(1, p.presence + dt * 3);

    p.settled = settled;
    if (p.mate && settled) {
      lookYaw = wrap(facing(p.mate.x - p.x, p.mate.z - p.z) - p.yaw);
      if (Math.sin(G.time.value * 0.45 + (p.seed + p.mate.seed) * 6) * (p.seed > p.mate.seed ? 1 : -1) < 0) p.body.talking = 0;
    }
    p.lookYaw += (Math.max(-1.1, Math.min(1.1, lookYaw)) - p.lookYaw) * damp(dt, 4);
    p.lookPitch += (lookPitch - p.lookPitch) * damp(dt, 4);
  }

  /** Done with something, on to the next. */
  private onward(p: Person): void {
    const { world, rng } = this;
    const stays = p.inside < 0;
    Object.assign(p, { inside: 0, keys: false });
    // In at any door of the house, out at their own.
    if (stays && p.home >= 0) Object.assign(p, this.door(p, p.home)[1] ?? world.center(p.home), { node: p.home });
    if (!p.actor || world.rooms > VILLAGE) return this.stroll(p);
    this.release(p);
    const reach = world.nav.region[p.node] === world.nav.region[p.home];
    const all = pastimes(world, p.home).filter((o) => Math.hypot(o.x - p.x, o.z - p.z) > 1.5);
    const kinds = [...new Set(all.map((o) => o.doing))];
    if (!kinds.length || !reach || (!stays && rng.chance(0.25))) return this.goHome(p);
    const kind = rng.pick(kinds);
    // Where the light is.
    const o = rng.pick(all.filter((q) => q.doing === kind).sort((a, b) => a.dark - b.dark).slice(0, 3));
    this.pause(p, kind, 30 + rng.next() * 40);
    if (o.spot) o.spot.taken = true;
    Object.assign(p, { way: [...(stays ? this.door(p, p.home).slice(0, 1) : []), ...world.route(p.node, o.node)], tx: o.x, tz: o.z, face: o.face, spot: o.spot, settled: false });
  }

  private goHome(p: Person): void {
    this.release(p);
    const way = this.homeward(p, p.node);
    if (way.length) Object.assign(p, { way, next: -1, doing: 'walk', settled: false });
    else this.stroll(p);
  }

  /** To the front of their door on a surface and in. Empty where there is none. */
  private door(p: Person, node: NodeId): Step[] {
    const doors = this.world.doorsAt.get(node) ?? [];
    const d = doors.find((d) => Math.floor(d.part / LEVELS) === p.actor?.cell) ?? doors[0];
    return d ? [{ x: d.x, y: d.y, z: d.z, node }, { x: d.x - d.dx * 0.7, y: d.y, z: d.z - d.dz * 0.7, node: -1 }] : [];
  }

  /** In at their own door, or at another of the house where theirs is up on a roof; without one, home is a place outside. */
  private homeward(p: Person, from: NodeId): Step[] {
    const { world } = this;
    const { region } = world.nav;
    const near = (n: NodeId) => from < 0 || region[n] === region[from];
    const other = () => world.doors.filter((d) => Math.floor(d.part / LEVELS) === p.actor?.cell).map((d) => world.nodeAt(d.x, d.y, d.z)).find(near) ?? -1;
    const to = near(p.home) ? p.home : other();
    const door = this.door(p, to);
    p.keys = door.length > 0;
    return [...(from < 0 ? [] : world.route(from, to)), ...door];
  }

  /** Off the boat and home. */
  private disembark(p: Person, dt: number): void {
    p.presence = Math.min(1, p.presence + dt);
    const { ashore, lost } = p.ride!;
    if (lost) Object.assign(p, { presence: 0, doing: 'leave' });
    if (!ashore || lost) return;
    const { world } = this;
    const last = ashore.at(-1)!;
    const [x, z] = this.vacant(last.x, last.y, last.z) ?? [last.x, last.z];
    const from = world.nodeAt(x, last.y, z);
    Object.assign(p, { ride: null, helm: null, way: [...[...ashore.slice(0, -1), { x, y: last.y, z }].map((s) => ({ ...s, node: -1 })), ...(p.actor ? this.homeward(p, from) : [])], node: from < 0 ? p.home : from, home: p.actor || p.home < 0 || from < 0 ? p.home : from, doing: 'walk', settled: false });
  }

  /** One point after the other. */
  private follow(p: Person, dt: number): void {
    const to = p.way[0]!;
    const [dx, dz] = [to.x - p.x, to.z - p.z];
    const left = Math.hypot(dx, dz);
    const off = wrap(facing(dx, dz) - p.yaw);
    p.turn += (Math.max(-4, Math.min(4, off * 5)) - p.turn) * damp(dt, 9);
    p.yaw = wrap(p.yaw + p.turn * dt);
    const climbing = Math.abs(to.y - p.y) > 0.1;
    const want = Math.abs(off) > 1 ? 0.15 : climbing ? 0.7 : p.pace;
    p.speed += (want - p.speed) * damp(dt, 4);
    const go = Math.min(left, p.speed * dt);
    if (left > 1e-3) Object.assign(p, { x: p.x + (dx / left) * go, z: p.z + (dz / left) * go, y: p.y + (to.y - p.y) * (go / left) });
    if (left - go > (p.way.length === 1 ? 0.1 : 0.25)) return;
    p.way.shift();
    if (to.node >= 0) p.node = to.node;
    if (p.way.length) return;
    if (p.keys) {
      Object.assign(p, { inside: 5 + p.seed * 8, speed: 0 });
      if (p.actor && this.due.delete(p.actor.id)) this.light();
    }
    else if (p.doing === 'walk') this.stroll(p);
  }

  /** Keep to the side of whoever they walk with. */
  private accompany(p: Person): void {
    const { lead } = p;
    if (!lead || lead.doing === 'leave' || lead.doing === 'fall' || lead.spot || Math.abs(lead.y - p.y) > 1) {
      p.lead = null;
      this.stroll(p);
      return;
    }
    const side = lead.lane > 0 ? -0.72 : 0.72;
    p.node = lead.node;
    p.tx = lead.x + Math.cos(lead.yaw) * side + Math.sin(lead.yaw) * 0.25;
    p.tz = lead.z - Math.sin(lead.yaw) * side + Math.cos(lead.yaw) * 0.25;
    [p.tx, p.tz] = this.vacant(p.tx, p.y, p.tz) ?? [p.tx, p.tz];
    p.doing = lead.speed > 0.15 ? 'walk' : 'idle';
    p.timer = 1e6;
    p.face = facing(lead.x - p.x, lead.z - p.z);
  }

  /** Hand this frame's state to the body. */
  private show(p: Person, i: number, d: number, dt: number, rain: boolean): void {
    const { puppet } = p.body;
    const { alike } = this.throng;
    // Seats stand at their own height.
    const y = p.y + (p.settled && p.spot?.seat ? 0 : p.relief);
    [puppet.x, puppet.y, puppet.z, puppet.yaw, puppet.turn] = [p.x, y, p.z, p.yaw, p.turn];
    [puppet.speed, puppet.lookYaw, puppet.lookPitch, puppet.presence] = [p.speed, p.lookYaw, p.lookPitch, p.presence];
    const busy = p.doing === 'fall' || (p.settled && ['sit', 'ride', 'dangle', 'browse', 'serve', 'guard'].includes(p.doing));
    const brolly = rain && carriesBrolly(p.look) && (!busy || (p.doing === 'sit' && !!p.actor));
    if (p.rainy !== rain && (p.presence < 0.5 || d > PRIVACY || (!rain && p.look.rain.includes('raincoat')))) p.rainy = rain;
    p.body.act({ doing: p.doing, settled: p.settled, brolly: brolly || p.open > 0.05, seat: p.helm?.seat ?? p.spot?.seat ?? 0, counter: (p.spot?.seat ?? 0) > 0.55, hunch: rain && caught(p.look) && !busy ? 1 : 0, alone: (stance) => alike.alone(WALKERS + i, stance, p.x, p.z) });
    alike.stands(WALKERS + i, p.body.stance, p.x, p.z);
    p.open += Math.max(-dt * 2.5, Math.min(dt * 2.5, (brolly && puppet.holding(Hold.umbrella) > 0.7 ? 1 : 0) - p.open));
    const wet = carriesBrolly(p.look) ? puppet.holding(Hold.umbrella) > 0.35 : p.rainy;
    const { holds, sits } = p.body;
    if (!p.worn || p.worn.wet !== wet || p.worn.holds !== holds || p.worn.sits !== sits) {
      p.worn = { wet, holds, sits };
      p.wearing = [...outfit(p.look, wet).filter((w) => !sits || !hangs(w)), ...(holds ? [holds] : [])];
      this.crowd.wear(i, p.look.avatar, p.wearing);
      puppet.coat = p.wearing.includes('raincoat') ? 1 : 0;
    }
    puppet.open = p.open;
    puppet.soaked = p.open > 0.5 ? 0.35 : 1;
    puppet.advance(dt);
    if (p.body.exhales) {
      const [to, tall] = [p.yaw + p.lookYaw, this.crowd.avatars[p.look.avatar]!.height * p.look.size];
      this.engine.weather.burst('smoke', p.x + Math.sin(to) * 0.15, puppet.y + tall * (puppet.seated ? 0.69 : 0.905), p.z + Math.cos(to) * 0.15, 0, 0, to);
    }
  }
}
