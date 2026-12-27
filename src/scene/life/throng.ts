import { Going, type View, type Walkers } from '../../engine';
import { DECK_Y, nodeCell, Rng } from '../../model';
import { type Cart, inWay } from './carts';
import type { Body } from './footing';
import { Gazes } from './gazes';
import { DOUBLED, Lookalikes } from './lookalikes';
import type { Point } from './motion';
import { GOALS, type Pavement, Pose } from './pavement';
import type { Sight } from './sight';
import { Staging, type Troupe } from './staging';
import { STATION, Step, Strides, TICK, WATCHED } from './strides';
import type { Gaffer } from './tableau';
import type { Walkmesh } from './walkmesh';
import { Ways } from './ways';
import { damp, dist, type World } from './world';

/** On their way, on their way to a place, at it, on their way out through a door, and at the end of a street with no way on. */
const State = { gone: 0, walk: 1, seek: 2, stand: 3, leave: 4, pause: 5 } as const;

/** Steps of whoever walks slowly: how soon they are as short as they get, how much shorter that is, and see Walkers.short. */
const SHORTER = 1.6;
const SHORT = 0.38;
const HALFWAY = 0.42;
/** Nobody comes closer than this. */
export const BODY = 0.64;
/** Hands meet when a couple is no further than this from walking side by side, and reach out from twice as far. */
const REACH = 0.15;
/** Metres of a way that are laid out ahead at least. */
const LAID = 10;
/** Those nearer to the camera than this look around twice as often, those hand in hand from further off. */
const CLOSE = 16;
const HANDS = 30;
/** Those who look straight at the player from nearer than this look away. */
const SHY = 12;
/** Half as wide as the player with the room they need, and how much more is left to them where there is some. */
const PLAYER = 0.62;
const BERTH = 1.15;
/** The same for somebody else, for whom an umbrella needs more, and for whoever pushes something. */
const HIPS = 0.26;
const ELBOWS = 0.36;
const CANOPY = 0.2;
const TROLLEY = 0.42;
/** Whoever stands steps aside for the player from this near, so far, and comes back once they are that far. */
const YIELD = 0.95;
const ASIDE = 0.55;
const BACK = 2.2;
/** Discs of a cart along its middle, metres. */
const WHEELS = [0.6, -0.4] as const;
/** Streets are less crowded this near to the player. */
const CALM = 13;
/** Metres in one frame that make a cut. */
const LEAP = 8;
/** The same for a camera above the roofs, and milliseconds in which the streets fill for it. */
const FLIGHT = 24;
const AT_ONCE = 8;
/** Seconds after a cut within which everybody may still change for the weather. */
const BLINK = 0.5;
/** Strangers looked at, at most, before one of them steps out, or takes the place of somebody who does not fit in, out of sight. */
const TRIES = 60;
const SWAPS = 12;
/** Milliseconds a frame for that: for those out of view, and for those who come into it. */
const BEHIND = 0.12;
const BEFORE = 0.35;
/** Whoever came into view and was not looked at yet may change within so many frames, no nearer than this. */
const OWED = 20;
const UNNOTICED = 22;
/** Further away than this only doubles are replaced. */
const AROUND = 75;
/** Checked for doubles per frame, out of view. */
const SWEEP = 12;
/** Whoever was this near is remembered, for a few seconds after one has looked away. */
const KNOWN = 14;
const MEMORY = 4;
/** Share of the room in a street that is ever taken. */
const FULL = 0.7;
/** Below a camera above the roofs streets are fuller by this, up to about so many metres away. */
const ABOVE = 0.8;
const BELOW = 70;
/** Streets asked at a time whether somebody may come out of a door. */
const DOORBELLS = 12;
/** How much draws somebody on: to a street with too few people, the way to where they are going; and what keeps them from one that ends, and from where the player stands. */
const LACK = 1.2;
const LEADS_ON = 1.2;
const ENDS = 2.5;
const OCCUPIED = 1.5;
/** Metres from whoever they follow at which somebody has lost them. */
const LOST = 6;
/** How much faster people walk in the rain. */
const HURRY = 0.18;
/** Share of people who stand about when there is room: in one place, in a street that leads nowhere, where people only go to be there, and of these in the whole town. */
const RESTING = 0.42;
const STAYING = 0.8;
const STANDING = 0.86;
/** The ground underfoot is felt again after this much of the distance to the camera, at most so many metres. */
const STEP = 0.015;
const PACE = 0.3;
/** Seconds that somebody goes on with what they do with their legs. */
const STEADY = 0.3;
/** Ticks a frame at most: beyond that time stands still. */
const RUSH = 4;
/** Rows for animals, for the player and for carts. */
const BEASTS = 48;
const EXTRA = 1 + 4 * WHEELS.length;

/** The walking player, or a camera at eye level: where they stand, and which way they look. */
export interface Looker extends Point {
  dx: number;
  dz: number;
}

/** Who else is in the streets: the cast, animals, which are walked around, `r` half as wide as they are, and carts. */
export interface Others {
  cast: readonly Point[];
  beasts: readonly Body[];
  carts: readonly Cart[];
}

/** 1 for somebody who does not belong where they are, see Tailor.meet. */
const astray = (homes: number, quarter: number): number => ((homes >> quarter) & 1 ? 0 : 1);

/** The two of a scene, and those who frame it. */
export type Role = 'host' | 'guest' | 'brolly' | 'hood';

/** What a walker needs to know about a body. */
export interface Tailor {
  /** Walker `i` may become person number `who` of those one meets among houses of a style: notes what they look like, and tells where they belong, a bit for each style. */
  meet(i: number, who: number, quarter: number): number;
  /** Walker `i` stays who they are. */
  stay(i: number): void;
  /** Whoever was met last steps out, dressed. */
  enrol(i: number, x: number, z: number): void;
  /** Nobody has looked yet: whoever is dressed for other weather changes. */
  change(): void;
  /** Whether walker `i` would do in the small scene before the player: a face to look at, and nothing in the way of it; or close by, seen from behind, under an umbrella or a hood when it rains. `dresses`: nobody has seen them yet, so they take the one umbrella, or leave theirs at home. */
  plays(i: number, part: Role, dresses: boolean): boolean;
  /** Two who belong together, `b` to the right of `a` or to the left: whether they walk hand in hand. */
  couple(a: number, b: number, right: boolean): boolean;
  /** Walker `i` is gone. */
  leave(i: number): void;
  /** Whether they may stop somewhere: nobody stands about with their arms full. */
  stops(i: number): boolean;
  /** How far before them their shoes reach when they stand. */
  toes(i: number): number;
  /** They will stand somewhere, or walk on (-1): choose how. Neighbours have consecutive turns. */
  pose(i: number, pose: number, turn: number, x: number, z: number): void;
}

/** The crowd in the streets: how many are out, who is where, where they go and stand, and with whom. How they get there is up to Ways and Strides. */
export class Throng implements Troupe {
  /** Comfortable speed, and step cycles per metre. Filled by the tailor. */
  readonly pace: Float32Array;
  readonly cadence: Float32Array;
  /** Metres to the middle of what they push before them, or 0. Filled by the tailor. */
  readonly load: Float32Array;
  /** What everybody looks like: walkers, then the cast. */
  readonly alike: Lookalikes;
  alive = 0;
  /** Broad daylight. */
  day = true;
  street: Pavement | null = null;
  /** Everybody on their feet: walkers, the cast, animals, the player, then carts. */
  readonly strides: Strides;
  readonly ways: Ways;
  readonly post: Int32Array;
  readonly lead: Int32Array;
  taken = new Uint8Array(0);
  private world: World | null = null;
  /** One past the last row of the walkers, and of the cast. */
  private readonly size: number;
  private readonly others: number;
  private readonly rng = new Rng(90210);
  private readonly gazes: Gazes;
  private readonly staging: Staging;
  private readonly state: Uint8Array;
  /** The street they are in, the one that what is laid out of their way leads into, the one before that, and the side by which they will leave it, or -1. */
  private readonly cell: Int32Array;
  private readonly into: Int32Array;
  private readonly came: Int32Array;
  private readonly then: Int32Array;
  private readonly goal: Uint8Array;
  private readonly lane: Float32Array;
  /** Seconds that they stay where they are. */
  private readonly timer: Float32Array;
  /** Holds the hand of whoever leads. */
  private readonly coupled: Uint8Array;
  /** Has others in tow. */
  private readonly guides: Uint8Array;
  /** Their way goes round what stands there. */
  private readonly fine: Uint8Array;
  /** Has made room for the player. */
  private readonly aside: Uint8Array;
  /** Where they belong, see Tailor.meet. */
  private readonly homes: Uint8Array;
  /** Frames left to look at whoever came into view. */
  private readonly owed: Uint8Array;
  /** Seconds since they last did something else with their legs. */
  private readonly steady: Float32Array;
  /** Height of the ground underfoot, and where that was. */
  private readonly ground: Float32Array;
  private readonly feltX: Float32Array;
  private readonly feltZ: Float32Array;
  private here = new Uint16Array(0);
  /** Of those in a cell, how many stand; and how much sooner it feels crowded. */
  private rests = new Uint16Array(0);
  private tight = new Float32Array(0);
  private inView = new Uint8Array(0);
  private wanted = new Float32Array(0);
  private standing = 0;
  /** Share of all who may stand at most. */
  private idlers = 0;
  /** People that all streets together ask for. */
  private total = 1;
  private frame = 0;
  /** Seconds since the last tick. */
  private late = 0;
  private swept = 0;
  private met = 0;
  /** Milliseconds left for looking at strangers in this frame, and when they are over. */
  private left = Infinity;
  private until = Infinity;
  /** Where the camera was. */
  private readonly from = { x: Infinity, z: 0 };
  /** Where the player was and looked, and since when. */
  private readonly was = { x: Infinity, z: Infinity, dx: 0, dz: 0, time: 0 };
  /** The street the player is in, or -1; the player; rain and carts in this frame. */
  private beside = -1;
  private looker: Looker | null = null;
  private rain = 0;
  private carts: readonly Cart[] = [];
  /** Time of the last cut. */
  private opened = -BLINK;
  private readonly spot = { x: 0, z: 0, yaw: 0 };

  constructor(
    readonly walkers: Walkers,
    private readonly sight: Sight,
    private readonly tailor: Tailor,
    mesh: Walkmesh,
    others: number,
    lamp: Gaffer = () => null,
    private readonly clock = (): number => performance.now(),
  ) {
    const n = (this.size = walkers.x.length);
    const floats = (): Float32Array => new Float32Array(n);
    const bytes = (): Uint8Array => new Uint8Array(n);
    const rows = (): Int32Array => new Int32Array(n).fill(-1);
    this.others = n + others;
    this.strides = new Strides(this.others + BEASTS + EXTRA, mesh);
    this.ways = new Ways(this.strides, mesh);
    this.gazes = new Gazes(walkers);
    this.staging = new Staging(this, sight, this.rng, lamp);
    this.pace = this.strides.pace.subarray(0, n);
    this.lead = this.strides.lead;
    [this.cadence, this.load, this.lane, this.timer, this.steady, this.ground, this.feltX, this.feltZ] = [floats(), floats(), floats(), floats(), floats(), floats(), floats(), floats()];
    [this.cell, this.into, this.came, this.then, this.post] = [rows(), rows(), rows(), rows(), rows()];
    [this.state, this.goal, this.coupled, this.guides, this.fine, this.homes, this.owed] = [bytes(), bytes(), bytes(), bytes(), bytes(), bytes(), bytes()];
    this.aside = new Uint8Array(this.others);
    this.alike = new Lookalikes(n + others);
    walkers.ground = (i, x, z) => DECK_Y + this.world!.rise(this.street!.nodes[this.cell[i]!]!, x, z);
  }

  /** How far it is from the last tick to the next one. */
  get part(): number {
    return this.late / TICK;
  }

  /** Whether a row of the walkers is a person. */
  present(i: number): boolean {
    return this.state[i] !== State.gone;
  }

  stands(i: number): boolean {
    return this.state[i] === State.stand;
  }

  /** The town changed. `fresh`: another town altogether, so everybody starts anew; `goal` of them. */
  rebuild(world: World, street: Pavement, goal: number, fresh: boolean): void {
    const { state, cell, walkers: w, street: old } = this;
    this.world = world;
    this.left = Infinity;
    this.street = this.ways.street = street;
    this.feltX.fill(Infinity);
    this.staging.carry(fresh ? null : old, street, world);
    this.taken = new Uint8Array(street.posts.length);
    this.here = new Uint16Array(street.count);
    this.rests = new Uint16Array(street.count);
    this.tight = new Float32Array(street.count).fill(1);
    this.inView = new Uint8Array(street.count);
    this.wanted = street.wish.slice();
    this.total = street.wish.reduce((a, b) => a + b, 0) || 1;
    this.standing = 0;
    this.idlers = (street.wish.reduce((a, b, s) => a + b * this.resting(s), 0) / this.total) * STANDING;
    for (let i = 0; i < w.high; i++) {
      if (!state[i]) continue;
      const now = (s: number): number => (s < 0 || !old ? -1 : street.of[nodeCell(old.nodes[s]!)]!);
      const stood = state[i] === State.stand || state[i] === State.seek;
      const [s, into, came] = [now(cell[i]!), now(this.into[i]!), now(this.came[i]!)];
      this.post[i] = -1;
      if (state[i] !== State.walk) state[i] = State.pause;
      if (fresh || s < 0) {
        this.remove(i);
        continue;
      }
      [cell[i], this.into[i], this.came[i], this.then[i]] = [s, into, came, -1];
      this.here[s]!++;
      if (stood) {
        const [x, z] = [this.strides.x[i]!, this.strides.z[i]!];
        const p = [...this.staging.places, ...street.postsAt[s]!].find((q) => !this.taken[q] && dist(street.posts[q]!.x - x, street.posts[q]!.z - z) < 0.35);
        if (p === undefined) this.stroll(i);
        else this.settle(i, p);
      } else if (state[i] !== State.walk) this.stroll(i);
      else if (this.lead[i]! < 0 && (into < 0 || (this.fine[i] && !this.ways.mend(i)))) this.route(i);
    }
    if (!fresh && old) return;
    this.fill(goal);
    this.from.x = Infinity;
  }

  /** Put a whole crowd out at once. */
  private fill(goal: number): void {
    const { street, rng } = this;
    if (!street || !street.count) return;
    for (let s = 0; s < street.count; s++) this.people(s, Math.floor((street.wish[s]! / this.total) * goal + rng.next()));
  }

  /** So many more in a street: some at places to stand, the others on their way. */
  private people(s: number, n: number): void {
    const { street, rng, rests, here } = this;
    const { posts, postsAt } = street!;
    let rest = (here[s]! + n) * this.resting(s) - rests[s]!;
    // Queues fill from the front, so their places come in order; friends come together.
    for (const p of postsAt[s]!) {
      if (rest <= 0 || n <= 0) break;
      const { mates } = posts[p]!;
      if (this.taken[p] || !this.reachable(p) || (mates.length && (mates[0] !== p || mates.length > n)) || !rng.chance(0.55)) continue;
      for (const q of mates.length ? mates : [p]) {
        if (this.taken[q]) continue;
        const i = this.spawn(s, posts[q]!.x, posts[q]!.z);
        if (i < 0) return;
        if (!this.settle(i, q)) continue;
        n--;
        rest--;
      }
    }
    while (n > 0) {
      const c = this.somewhere(s);
      n -= this.party(s, c.x, c.z, n);
    }
  }

  /** A random free point of a street. */
  private somewhere(s: number): { x: number; z: number } {
    const { street, rng } = this;
    const { sx, sz, solids } = street!;
    const e = s * 4;
    for (let k = 0; ; k++) {
      const [u, v] = [rng.range(0.14, 0.86), rng.range(0.14, 0.86)];
      const x = (sx[e]! * (1 - u) + sx[e + 1]! * u) * (1 - v) + (sx[e + 3]! * (1 - u) + sx[e + 2]! * u) * v;
      const z = (sz[e]! * (1 - u) + sz[e + 1]! * u) * (1 - v) + (sz[e + 3]! * (1 - u) + sz[e + 2]! * u) * v;
      if (k > 8 || solids[s]!.every((o) => dist(o.x - x, o.z - z) > o.r + HIPS)) return { x, z };
    }
  }

  /** One, or two to four who belong together, on their way, `most` at most. Returns how many. */
  private party(s: number, x: number, z: number, most: number): number {
    const { rng, strides, pace, walkers: w } = this;
    const first = this.spawn(s, x, z);
    if (first < 0) return 1e9;
    this.state[first] = State.walk;
    const more = Math.min(most - 1, rng.chance(0.3) ? (rng.chance(0.68) ? 1 : rng.chance(0.65) ? 2 : 3) : 0);
    this.guides[first] = more;
    this.route(first);
    strides.launch(first);
    const { yaw } = strides;
    for (let k = 0; k < more; k++) {
      // Never abreast: the second half a step behind, the others in a second row.
      let right = (k === 0 ? rng.range(0.7, 0.85) : k === 1 ? rng.range(-0.35, 0) : rng.range(0.7, 0.95)) * (this.lane[first]! > 0 ? 1 : -1);
      let back = k === 0 ? rng.range(-0.1, 0.4) : rng.range(1.2, 1.6);
      const [sin, cos] = [Math.sin(yaw[first]!), Math.cos(yaw[first]!)];
      const i = this.spawn(s, strides.x[first]! - cos * right - sin * back, strides.z[first]! + sin * right - cos * back);
      if (i < 0) return 1e9;
      this.state[i] = State.walk;
      if (more === 1 && rng.chance(0.8) && this.tailor.couple(first, i, right > 0)) {
        this.coupled[i] = strides.coupled[i] = 1;
        [right, back] = [0.58 * Math.sign(right), 0.12];
      }
      pace[i] = pace[first]!;
      strides.join(i, first, right, back, k);
      strides.launch(i);
      if (k === 0) strides.beside[right > 0 ? 1 : 0][first] = Math.abs(right);
      // Never in step.
      w.step[i] = (w.step[first]! + 0.29 * (k + 1)) % 1;
    }
    return more + 1;
  }

  /** Somebody who belongs there and does not look like those around, or whoever is there if they fit in as well, which is told. */
  private cast(i: number, x: number, z: number, shown: boolean, least = Infinity, tries = TRIES): boolean {
    const { alike, tailor, walkers: w } = this;
    const quarter = this.street!.quarter[this.cell[i]!]!;
    let best = 0;
    for (let k = 0; k < tries && least && (!k || this.clock() < this.until || (k < SWAPS && least >= DOUBLED)); k++) {
      const homes = tailor.meet(i, ++this.met, quarter);
      const clash = alike.clash(i, x, z, shown ? w.seen : undefined, least) + astray(homes, quarter);
      if (clash < least) [best, least, this.homes[i]] = [this.met, clash, homes];
    }
    if (!best) tailor.stay(i);
    else if (best !== this.met) tailor.meet(i, best, quarter);
    if (best) tailor.enrol(i, x, z);
    return !!best;
  }

  /** Between these, strangers are looked at for as long as there is time in this frame. */
  private begin(): void {
    this.until = this.clock() + this.left;
  }

  private end(): void {
    this.left = this.until - this.clock();
  }

  /** Somebody else walks on in their place. */
  replace(i: number): void {
    const { walkers: w } = this;
    this.begin();
    this.cast(i, w.x[i]!, w.z[i]!, false);
    this.end();
    this.rejoin(i);
    this.assume(i);
  }

  /** Whoever took somebody's place takes the hand they held, if theirs is free. */
  private rejoin(i: number): void {
    const { lead, coupled, strides } = this;
    if (lead[i]! < 0 && !this.guides[i]) return;
    for (let j = 0; j < this.walkers.high; j++) {
      if (!coupled[j] || (j !== i && lead[j] !== i)) continue;
      const led = lead[j]! >= 0 && this.present(lead[j]!);
      coupled[j] = strides.coupled[j] = led && this.tailor.couple(lead[j]!, j, strides.right[j]! > 0) ? 1 : 0;
      if (led) this.pace[j] = this.pace[lead[j]!]!;
    }
  }

  /** Lets somebody else take the place of a double, or of whoever fits in no better than `from` (see Lookalikes.clash). */
  private recast(i: number, shown: boolean, from = 1): void {
    const { walkers: w, alike, lead } = this;
    if (this.staging.poses(i)) return;
    this.begin();
    const [x, z] = [w.x[i]!, w.z[i]!];
    const ill = alike.clash(i, x, z, shown ? w.seen : undefined) + (shown && this.until < Infinity ? 0 : astray(this.homes[i]!, this.street!.quarter[this.cell[i]!]!));
    const changed = ill >= from && this.cast(i, x, z, shown, ill, shown ? TRIES : SWAPS);
    this.end();
    if (!changed) return;
    this.rejoin(i);
    this.assume(i);
    if (lead[i]! >= 0) this.pace[i] = this.pace[lead[i]!]!;
  }

  /** Somebody new, who stands where they are. */
  spawn(s: number, x: number, z: number): number {
    const { walkers: w, state, rng, strides } = this;
    let i = rng.int(w.low);
    for (let k = 0; state[i]; k++, i = (i + 1) % w.low) if (k >= w.low) return -1;
    this.cell[i] = this.into[i] = s;
    this.begin();
    this.cast(i, x, z, this.inView[s] === 1, Infinity, this.left < Infinity ? SWAPS : TRIES);
    this.end();
    this.alike.put(i, x, z);
    this.alive++;
    w.high = Math.max(w.high, i + 1);
    strides.put(i, x, z, rng.range(-3.14, 3.14));
    [w.x[i], w.y[i], w.z[i], w.yaw[i]] = [x, DECK_Y, z, strides.yaw[i]!];
    w.step[i] = rng.next();
    for (const a of [w.speed, w.vx, w.vz, w.glance, w.nod, w.talk, w.seen, w.still, w.short, w.clasp, this.timer, this.guides, this.coupled, this.owed, this.aside, this.steady]) a[i] = 0;
    this.feltX[i] = Infinity;
    this.came[i] = this.then[i] = this.post[i] = -1;
    // Left, mostly, as in any harbour city that drives there.
    this.lane[i] = (rng.chance(0.88) ? 1 : -1) * rng.range(0.12, 1);
    this.goal[i] = rng.int(GOALS);
    this.state[i] = State.pause;
    this.fine[i] = this.sight.seen[s]!;
    this.here[s]!++;
    return i;
  }

  remove(i: number): void {
    const { state, walkers: w } = this;
    this.quit(i);
    if (this.street && this.cell[i]! < this.here.length && this.here[this.cell[i]!]) this.here[this.cell[i]!]!--;
    state[i] = State.gone;
    this.strides.drop(i);
    this.tailor.leave(i);
    this.coupled[i] = w.seen[i] = 0;
    this.alive--;
    if (this.guides[i]) this.scatter(i);
    while (w.high && !state[w.high - 1]) w.high--;
  }

  /** Those who followed somebody go on by themselves. */
  private scatter(i: number): void {
    this.guides[i] = 0;
    for (let j = 0; j < this.walkers.high; j++) if (this.lead[j] === i && this.state[j]) this.alone(j);
  }

  private alone(j: number): void {
    const { strides } = this;
    const g = this.lead[j]!;
    if (g >= 0 && this.guides[g]) this.guides[g]!--;
    this.lead[j] = -1;
    this.coupled[j] = strides.coupled[j] = 0;
    if (g >= 0) strides.beside[0][g] = strides.beside[1][g] = 0;
    if (this.state[j] === State.walk) this.route(j);
  }

  /** Give up a place to stand. */
  private quit(i: number): void {
    const p = this.post[i]!;
    if (p >= 0 && p < this.taken.length) this.taken[p] = 0;
    if (this.state[i] === State.stand) this.standing--;
    this.post[i] = -1;
  }

  /** On their way again. */
  stroll(i: number): void {
    if (this.post[i]! >= 0) this.tailor.pose(i, -1, 0, 0, 0);
    this.quit(i);
    this.state[i] = State.walk;
    this.lead[i] = this.came[i] = -1;
    this.route(i);
  }

  /** Share of the people in a street who stand about at most. */
  private resting(s: number): number {
    return this.street!.blind[s] ? STAYING : RESTING;
  }

  /** Nobody joins a queue in the middle. */
  private reachable(p: number): boolean {
    const { next } = this.street!.posts[p]!;
    return next < 0 || this.taken[next] === 1;
  }

  /** Whoever stands at a place has been there for a while. False if they would not stop anywhere. */
  settle(i: number, p: number): boolean {
    const { x, z, yaw } = this.street!.posts[p]!;
    const { strides, walkers: w } = this;
    strides.put(i, x, z, yaw);
    this.claim(i, p);
    if (this.post[i]! < 0) return false;
    this.arrive(i);
    w.still[i] = 1;
    w.yaw[i] = yaw;
    return true;
  }

  private claim(i: number, p: number): void {
    this.taken[p] = 1;
    this.post[i] = p;
    this.state[i] = State.seek;
    this.lead[i] = -1;
    this.assume(i);
  }

  /** The manner of the place somebody has. */
  private assume(i: number): void {
    const p = this.post[i]!;
    if (p < 0) return;
    if (!this.tailor.stops(i)) return this.stroll(i);
    const { pose, x, z } = this.street!.posts[p]!;
    this.tailor.pose(i, pose, p, x, z);
  }

  private arrive(i: number): void {
    this.state[i] = State.stand;
    this.standing++;
    this.timer[i] = (this.street!.posts[this.post[i]!]!.pose === Pose.queue ? 12 : 15) + this.rng.next() * 45;
  }

  /** A new way from where somebody is, as far on as they plan. */
  private route(i: number): void {
    const { strides } = this;
    this.ways.begin(i);
    this.into[i] = this.cell[i]!;
    this.then[i] = -1;
    this.lay(i);
    strides.go(i);
  }

  private lay(i: number): void {
    const { strides } = this;
    for (let k = 0; k < 4 && !strides.ends[i] && strides.ahead(i) < LAID; k++) this.extend(i);
  }

  send(i: number, dx: number, dz: number): void {
    const { strides, street } = this;
    const s = (this.into[i] = this.cell[i]!);
    this.came[i] = -1;
    this.ways.begin(i);
    // By the side that lies most in that direction.
    const sides = [0, 1, 2, 3].map((k) => s * 4 + k).filter((e) => street!.link[e]! >= 0 && !street!.shut[e]);
    this.then[i] = sides.sort((a, b) => street!.nx[b]! * dx + street!.nz[b]! * dz - street!.nx[a]! * dx - street!.nz[a]! * dz)[0] ?? -1;
    this.lay(i);
    strides.launch(i);
  }

  soon(i: number, stations: number): { x: number; z: number } {
    this.strides.locate(i, this.strides.done[i]! + stations);
    return this.strides.at;
  }

  plays(i: number, part: Role): boolean {
    return this.tailor.plays(i, part, true);
  }

  /** The next stretch of a way: to a place to stand, through the next street, or to where there is none. */
  private extend(i: number): void {
    const { into, came, then, street, ways } = this;
    const s = into[i]!;
    const fine = this.fine[i] === 1;
    if (this.guides[i] ? this.gather(i, s) : this.stop(i, s)) return;
    let e = then[i]! >= 0 ? then[i]! : this.choose(i, s, came[i]!);
    // At the end of a street they stop, go indoors, or turn back.
    if (e < 0) {
      if ((!this.guides[i] && this.stop(i, s, 1)) || this.exit(i, s)) return;
      e = this.choose(i, s, -1);
    }
    if (e >= 0) {
      const n = street!.link[e]!;
      const on = this.choose(i, n, s);
      if (ways.through(i, e, on, this.lane[i]!, fine)) {
        [came[i], into[i], then[i]] = [s, n, on];
        return;
      }
    }
    const { x, z } = this.somewhere(s);
    if (!ways.finish(i, x, z, NaN, fine)) ways.finish(i, this.strides.x[i]!, this.strides.z[i]!, NaN, false);
    this.state[i] = State.pause;
    this.timer[i] = this.rng.range(1.5, 6);
  }

  /** Onwards from a street: towards a goal, never back to `from`, rather where people are lacking than into a crush. The side by which to leave, or -1. */
  private choose(i: number, s: number, from: number): number {
    const { street, rng, goal, here, wanted, tight } = this;
    const { link, far, room, shut, blind } = street!;
    const leads = (g: number): boolean => far[s * GOALS + g]! > 0 && [0, 1, 2, 3].some((k) => link[s * 4 + k]! >= 0 && link[s * 4 + k] !== from && !shut[s * 4 + k] && far[link[s * 4 + k]! * GOALS + g]! < far[s * GOALS + g]!);
    for (let k = 0; k < 6 && !leads(goal[i]!); k++) goal[i] = rng.int(GOALS);
    const g = goal[i]!;
    let best = -1;
    let most = -1e9;
    for (let e = s * 4; e < s * 4 + 4; e++) {
      const n = link[e]!;
      if (n < 0 || n === from || shut[e]) continue;
      const crush = (here[n]! / room[n]!) * tight[n]!;
      const v = rng.next() * 1.3 - crush * 1.6 - Math.max(0, crush - 0.6) * 2 + (far[n * GOALS + g]! < far[s * GOALS + g]! ? LEADS_ON : 0) + LACK * Math.max(-1, (wanted[n]! - here[n]!) / (wanted[n]! + 0.5)) - (blind[n]! > blind[s]! ? ENDS : 0) - (n === this.beside ? OCCUPIED : 0);
      if (v > most) [best, most] = [e, v];
    }
    return best;
  }

  /** `goal`: how many should be out. `rain` makes them hurry. */
  update(dt: number, time: number, eye: Point, player: Looker | null, view: View, goal: number, rain: number, others: Others): void {
    const { street, walkers: w, inView, from, was, strides, staging } = this;
    if (!street || !street.count) return;
    this.frame++;
    const { seen } = this.sight;
    const cut = this.jumps(eye, player);
    [from.x, from.z] = [eye.x, eye.z];
    for (let s = 0; s < street.count; s++) inView[s] = seen[s] && view.sees((street.sx[s * 4]! + street.sx[s * 4 + 2]!) / 2, DECK_Y + 1, (street.sz[s * 4]! + street.sz[s * 4 + 2]!) / 2, 6) ? 1 : 0;
    this.left = cut ? (player ? Infinity : AT_ONCE) : BEHIND;
    if (player && (cut || player.dx * was.dx + player.dz * was.dz < 0.97 * dist(player.dx, player.dz) * dist(was.dx, was.dz))) Object.assign(was, { dx: player.dx, dz: player.dz, time: cut ? -MEMORY : time });
    [was.x, was.z] = player ? [player.x, player.z] : [Infinity, Infinity];
    this.beside = player ? street.at(this.world!.town, player.x, player.z) : -1;
    this.looker = player;
    this.rain = rain;
    const carts = (this.carts = others.carts);
    strides.haste = 1 + rain * HURRY;
    if (cut) {
      this.census(others.cast);
      this.fillIn(goal, eye);
      if (player) staging.open(player, this.world!, this.day, rain, carts);
      this.opened = time;
    }
    staging.watch(player);
    if (time - this.opened < BLINK) this.tailor.change();
    if (this.frame & 1) this.census(others.cast);
    this.balance(goal, eye);
    this.late = Math.min(this.late + dt, TICK * RUSH);
    for (; this.late >= TICK; this.late -= TICK) this.tick(eye, others.beasts);
    this.left += BEFORE;
    const known = time - was.time > MEMORY ? 0 : KNOWN;
    for (let i = 0; i < w.high; i++) if (this.state[i]) this.show(i, dt, time, eye, cut, known);
  }

  /** Everybody goes on by one tick. */
  private tick(eye: Point, beasts: Others['beasts']): void {
    const { strides, looker, carts, walkers: w } = this;
    let i = this.others;
    for (let j = 0; j < BEASTS; j++, i++) {
      const o = beasts[j];
      if (o) strides.place(i, o.x, o.z, o.r, ELBOWS);
      else strides.drop(i);
    }
    if (looker) strides.place(i, looker.x, looker.z, PLAYER, BERTH);
    else strides.drop(i);
    i++;
    for (let j = 0; i < strides.rows; j++)
      for (const o of WHEELS) {
        const c = carts[j];
        if (c) strides.place(i++, c.x + c.dx * o, c.z + c.dz * o, c.half + 0.1, BERTH / 2);
        else strides.drop(i++);
      }
    for (let k = 0; k < w.high; k++) if (this.state[k] && strides.due(k)) this.live(k, eye);
    strides.tick();
  }

  /** Where somebody is, and what comes next. */
  private live(i: number, eye: Point): void {
    const { strides, state, cell, timer, lead } = this;
    const { link, nx, nz, off } = this.street!;
    const [x, z] = [strides.x[i]!, strides.z[i]!];
    const h = strides.since(i);
    for (let e = cell[i]! * 4, last = e + 4; e < last; e++)
      if (link[e]! >= 0 && x * nx[e]! + z * nz[e]! > off[e]!) {
        cell[i] = link[e]!;
        break;
      }
    if (h > TICK || !((i + strides.count) & 7)) this.regard(i, eye);
    const there = strides.mode[i] === Step.stand;
    if (state[i] === State.stand) return this.idle(i, h);
    if (lead[i]! >= 0) {
      const g = lead[i]!;
      if ((state[g] !== State.walk && state[g] !== State.pause) || strides.gone[i]! > LOST) this.alone(i);
    } else if (strides.stuck[i]) this.back(i);
    else if (state[i] === State.walk) this.lay(i);
    else if (there && state[i] === State.seek) this.arrive(i);
    else if (there && state[i] === State.leave) this.remove(i);
    else if (there && (timer[i] = timer[i]! - h) < 0) this.stroll(i);
  }

  /** How closely somebody is watched. */
  private regard(i: number, eye: Point): void {
    const { strides, cell, inView, state } = this;
    const s = cell[i]!;
    const seen = this.sight.seen[s] === 1;
    const away = Math.sqrt((strides.x[i]! - eye.x) ** 2 + (strides.z[i]! - eye.z) ** 2 + (eye.y - DECK_Y - 1.7) ** 2);
    const on = strides.regard(i, away, seen, inView[s] === 1);
    if (!this.fine[i] && (seen || on)) {
      this.fine[i] = 1;
      if (state[i] !== State.stand && this.lead[i]! < 0 && !this.ways.mend(i)) this.stroll(i);
    }
    strides.nose[i] = this.load[i]!;
    strides.half[i] = this.load[i] ? TROLLEY : HIPS;
    strides.room[i] = ELBOWS + (this.walkers.open[i]! > 0.5 ? CANOPY : 0);
  }

  /** The way is shut: back, and somewhere else. */
  private back(i: number): void {
    const { into, came, cell, rng } = this;
    if (this.state[i] !== State.walk) {
      this.stroll(i);
      return;
    }
    came[i] = into[i] === cell[i] ? -1 : this.next(i);
    this.goal[i] = rng.int(GOALS);
    this.route(i);
  }

  /** The street after the one somebody is in, or -1. */
  private next(i: number): number {
    const { strides, cell, world, street } = this;
    for (let k = 1; k < strides.ahead(i) / STATION; k++) {
      const { x, z } = this.soon(i, k);
      const s = street!.at(world!.town, x, z);
      if (s >= 0 && s !== cell[i]) return s;
    }
    return -1;
  }

  /** Draws somebody where they are by now. */
  private show(i: number, dt: number, time: number, eye: Point, cut: boolean, known: number): void {
    const { walkers: w, strides, spot, owed, cell, coupled, guides, lead, steady, looker, gazes } = this;
    const s = cell[i]!;
    const shown = this.inView[s] ? 2 : this.sight.seen[s] ? 1 : 0;
    strides.between(i, this.part, spot);
    [w.x[i], w.z[i], w.yaw[i]] = [spot.x, spot.z, spot.yaw];
    const away = dist(spot.x - eye.x, spot.z - eye.z);
    const enters = shown === 2 && w.seen[i]! < 2;
    if (enters || owed[i]) {
      if (enters) owed[i] = cut || away > known ? OWED : 0;
      if (shown < 2) owed[i] = 0;
      else if (owed[i] && (enters || away > UNNOTICED)) {
        // Up close it is now or never: without time, for doubles only.
        const near = away < UNNOTICED;
        if (near || this.left > 0) this.recast(i, true, this.left > 0 ? 1 : DOUBLED);
        owed[i] = near || this.left > 0 ? 0 : owed[i]! - 1;
      }
    }
    w.seen[i] = shown;
    if (!shown) return;
    const v = (w.speed[i] = strides.speed[i]!);
    [w.vx[i], w.vz[i], w.wx[i], w.wz[i], w.left[i]] = [strides.vx[i]!, strides.vz[i]!, strides.wx[i]!, strides.wz[i]!, strides.left[i]!];
    w.face[i] = !Number.isNaN(strides.face[i]!) ? strides.face[i]! : w.wx[i] || w.wz[i] ? Math.atan2(w.wx[i]!, w.wz[i]!) : spot.yaw;
    const mode = strides.mode[i]!;
    const going = mode === Step.turn ? Going.turn : v < 0.05 ? Going.stand : w.left[i]! >= 0 ? (strides.sidles[i] && mode === Step.reach ? Going.aside : Going.stop) : Going.walk;
    steady[i] = steady[i]! + dt;
    if (going !== w.going[i] && (steady[i]! > STEADY || cut)) [w.going[i], steady[i]] = [going, 0];
    // Slow walkers take shorter steps, but not as few as if they were long.
    const slow = Math.max(0, Math.min(1, (1 - v / this.pace[i]!) * SHORTER));
    const settles = damp(dt, 6);
    w.step[i] = (w.step[i]! + (v * this.cadence[i]! * dt) / (1 - slow * SHORT)) % 1;
    w.short[i] = w.short[i]! + (slow * HALFWAY - w.short[i]!) * settles;
    w.still[i] = w.still[i]! + ((v < 0.22 ? 1 : 0) - w.still[i]!) * settles;
    // Kerbs and camber, where one can tell.
    if (away < 60) {
      if (dist(spot.x - this.feltX[i]!, spot.z - this.feltZ[i]!) > Math.min(PACE, away * STEP)) [this.ground[i], this.feltX[i], this.feltZ[i]] = [w.ground(i, spot.x, spot.z), spot.x, spot.z];
      w.y[i] = w.y[i]! + (this.ground[i]! - w.y[i]!) * damp(dt, 14);
    }
    const guide = lead[i]!;
    if (coupled[i] && guide >= 0) {
      const held = strides.gone[i]! < (w.clasp[i]! > 0.5 ? REACH * 2 : REACH) && w.reaches(i) && w.reaches(guide);
      w.clasp[guide] = w.clasp[i] = Math.max(0, Math.min(1, w.clasp[i]! + (held ? dt * 6 : -dt * 4)));
    } else if (!guides[i] && w.clasp[i]) w.clasp[i] = Math.max(0, w.clasp[i]! - dt * 4);
    const heed = away < (coupled[i] || guides[i] ? HANDS : CLOSE) ? 1 : away < WATCHED ? 3 : 15;
    if ((i + this.frame) & heed) return;
    const h = Math.min(0.4, dt * (heed + 1));
    if (this.state[i] === State.stand) gazes.rest(i, this.post[i]!, this.street!.posts, (p) => this.taken[p] === 1, time, h);
    else if (guide >= 0) gazes.chat(i, guide, strides.right[i]!, strides.back[i]! < 0.5, time, h);
    else if (looker && Math.abs(looker.y - w.y[i]!) < 2 && dist(looker.x - spot.x, looker.z - spot.z) < SHY) gazes.avert(i, Math.atan2(looker.x - spot.x, looker.z - spot.z), h);
    else if (!guides[i]) gazes.wander(i, time, h);
  }

  /** Whether the picture jumps in this frame. */
  jumps(eye: Point, player: Looker | null): boolean {
    return player ? dist(player.x - this.was.x, player.z - this.was.z) > LEAP : dist(eye.x - this.from.x, eye.z - this.from.z) > FLIGHT;
  }

  /** Who is looked at in the small scene before the player, or -1. */
  get star(): number {
    return this.staging.star;
  }

  /** Whether a place is kept for whoever stands there for the picture. */
  kept(x: number, z: number): boolean {
    return this.staging.kept(x, z);
  }

  /** So many metres from the player, in the middle of the picture. */
  central(ox: number, oz: number, player: Looker): boolean {
    return this.staging.central(ox, oz, player);
  }

  /** Counts who is where. */
  private census(cast: Others['cast']): void {
    const { here, rests, cell, state, alike, walkers: w, size } = this;
    here.fill(0);
    rests.fill(0);
    alike.clear(w.low, size);
    for (let i = 0; i < w.high; i++) {
      if (!state[i]) continue;
      alike.put(i, w.x[i]!, w.z[i]!);
      here[cell[i]!]!++;
      if (state[i] === State.stand || state[i] === State.seek) rests[cell[i]!]!++;
    }
    cast.forEach((p, j) => alike.put(size + j, p.x, p.z));
  }

  /** How many a street should hold. */
  private share(s: number, goal: number, eye: Point): void {
    const { wish, room, sx, sz } = this.street!;
    const low = eye.y < DECK_Y + 14;
    const d = dist(sx[s * 4]! - eye.x, sz[s * 4]! - eye.z);
    const calm = low ? Math.exp(-((d / CALM) ** 2)) : 0;
    const pull = low ? 0.6 + 1.25 * Math.exp(-((d / 50) ** 2)) - (!this.day || this.rain > 0.1 ? 0.8 : 1.2) * calm : 1 + ABOVE * Math.exp(-((d / BELOW) ** 2));
    this.wanted[s] = Math.min(room[s]! * FULL, (wish[s]! * pull * goal) / this.total);
    this.tight[s] = 1 + 1.5 * calm;
  }

  /** The same in whole people: of ten streets that ask for a tenth of somebody one has them. */
  private whole(s: number): number {
    return Math.floor(this.wanted[s]! + ((s * 0.618) % 1));
  }

  /** The player appears in a street, which is as full as it should be; those who come were where nobody looks. */
  private fillIn(goal: number, eye: Point): void {
    const { street, here, wanted, sight, cell, state } = this;
    for (let s = 0; s < street!.count; s++) this.share(s, goal, eye);
    for (let i = 0; i < this.walkers.high; i++) if (state[i] && !sight.seen[cell[i]!] && here[cell[i]!]! > wanted[cell[i]!]!) this.remove(i);
    for (let s = 0; s < street!.count; s++) if (sight.seen[s]) this.people(s, this.whole(s) - here[s]!);
  }

  /** People come and go out of sight, through doors otherwise, until every street has its share: more around somebody on foot. */
  private balance(goal: number, eye: Point): void {
    const { street, rng, here, inView, wanted, state, cell, walkers: w, world, strides } = this;
    const { count } = street!;
    for (let k = 0; k < 8; k++) this.share((this.frame * 8 + k) % count, goal, eye);
    const lack = goal - this.alive;
    for (let k = Math.min(10, 2 + Math.floor(lack / 60)); k > 0 && this.alive < goal && this.left > 0; k--) {
      const s = rng.int(count);
      if (!inView[s] && here[s]! < this.whole(s)) {
        const c = this.somewhere(s);
        this.party(s, c.x, c.z, goal - this.alive);
        here[s]!++;
      }
    }
    for (let k = this.frame % 8 ? 0 : DOORBELLS; k > 0; k--) {
      const s = rng.int(count);
      const doors = here[s]! < this.whole(s) ? world!.doorsAt.get(street!.nodes[s]!) : undefined;
      const door = doors && rng.pick(doors);
      if (!door || dist(door.x - eye.x, door.z - eye.z) < CALM) continue;
      const i = this.spawn(s, door.x + door.dx * 0.3, door.z + door.dz * 0.3);
      if (i < 0) break;
      strides.yaw[i] = Math.atan2(door.dx, door.dz);
      this.stroll(i);
      if (this.alike.clash(i, strides.x[i]!, strides.z[i]!, w.seen) >= DOUBLED) this.remove(i);
      break;
    }
    for (let k = 0; k < SWEEP && w.high && this.left > 0; k++) {
      const i = (this.swept = (this.swept + 1) % w.high);
      const away = dist(w.x[i]! - eye.x, w.z[i]! - eye.z);
      if (state[i] && w.seen[i]! < 2 && away > KNOWN) this.recast(i, false, away > AROUND ? DOUBLED : 1);
    }
    const many = this.alive > goal * 1.02;
    for (let k = 0; k < (many ? 12 : 5) && w.high; k++) {
      const i = rng.int(w.high);
      if (!state[i]) continue;
      const s = cell[i]!;
      if (!inView[s] || (state[i] === State.leave && !w.seen[i])) {
        if (many || state[i] === State.leave || here[s]! > wanted[s]! * 1.5 + 1) this.remove(i);
      } else if (many && state[i] === State.walk && this.lead[i]! < 0 && !this.guides[i]) this.retire(i);
    }
  }

  /** In through a door that they are walking towards. */
  private retire(i: number): void {
    const { strides, world, street, cell, ways } = this;
    const door = world!.doorsAt.get(street!.nodes[cell[i]!]!)?.[0];
    if (!door) return;
    const [ox, oz] = [door.x - strides.x[i]!, door.z - strides.z[i]!];
    const d = dist(ox, oz);
    if (d < 2 || ox * Math.sin(strides.yaw[i]!) + oz * Math.cos(strides.yaw[i]!) < 0.6 * d) return;
    ways.begin(i);
    if (!this.exit(i, cell[i]!)) this.route(i);
  }

  /** On into a house in a street, not beside the camera. */
  private exit(i: number, s: number): boolean {
    const { x, z } = this.from;
    const doors = this.world!.doorsAt.get(this.street!.nodes[s]!)?.filter((o) => dist(o.x - x, o.z - z) > CALM);
    const door = doors?.length ? this.rng.pick(doors) : null;
    if (!door || !this.ways.finish(i, door.x - door.dx * 0.1, door.z - door.dz * 0.1, NaN, this.fine[i] === 1)) return false;
    this.state[i] = State.leave;
    return true;
  }

  /** Metres before a cart to the first who is still in its way, `reach` at most. */
  room({ x, z, dx, dz, half }: Cart, reach: number): number {
    const { strides } = this;
    let free = reach;
    strides.about(x + (dx * reach) / 2, z + (dz * reach) / 2, reach / 2 + 1.5, (j) => {
      if (j >= this.others) return;
      const [ox, oz] = [strides.x[j]! - x, strides.z[j]! - z];
      const along = ox * dx + oz * dz;
      if (along > 0.3 && along < free + 0.8 && Math.abs(ox * dz - oz * dx) < half + 0.28) free = Math.max(0, along - 0.8);
    });
    return free;
  }

  /** How many stay where they are about a place, from somebody on. */
  still(x: number, z: number, reach = 0.9, from = 0): number {
    const { strides, state, size, others } = this;
    let n = 0;
    strides.about(x, z, reach, (j) => {
      if (j >= from && (j < size ? state[j] === State.stand : j < others && strides.mode[j] !== Step.walk && strides.mode[j] !== Step.follow)) n++;
    });
    return n;
  }

  /** Comes into a street: stays a while if there is a place, though never in front of the player. */
  private stop(i: number, s: number, often = 0.3 - this.rain * 0.12): boolean {
    const { street, rng, taken } = this;
    if (this.standing > this.alive * this.idlers || this.rests[s]! >= this.here[s]! * this.resting(s) || !rng.chance(often) || !this.tailor.stops(i)) return false;
    const places = street!.postsAt[s]!;
    if (!places.length) return false;
    const p = places[rng.int(places.length)]!;
    const at = street!.posts[p]!;
    // Friends wait for each other; nobody chats alone.
    if (taken[p] || this.wet(i, p) || !this.reachable(p) || (at.mates.length && !at.mates.some((q) => taken[q])) || !this.welcome(p) || this.still(at.x, at.z, BODY, this.size)) return false;
    return this.take(i, p);
  }

  private welcome(p: number): boolean {
    const { looker } = this;
    return !looker || this.staging.welcome(this.street!.posts[p], looker, !this.day || this.rain > 0.1);
  }

  /** On to a place to stand. */
  private take(i: number, p: number): boolean {
    const { x, z, yaw } = this.street!.posts[p]!;
    if (!this.ways.finish(i, x, z, yaw, this.fine[i] === 1)) return false;
    this.claim(i, p);
    return true;
  }

  /** Those who walk together stop for a chat where there is a ring for them. */
  private gather(i: number, s: number): boolean {
    const { street, taken, lead, rng, walkers: w, strides } = this;
    if (this.rests[s]! >= this.here[s]! * this.resting(s) || !rng.chance(0.45) || !this.tailor.stops(i)) return false;
    const { posts, postsAt } = street!;
    const first = postsAt[s]!.find((p) => posts[p]!.mates[0] === p && posts[p]!.mates.length > this.guides[i]! && !posts[p]!.mates.some((q) => taken[q]));
    if (first === undefined || !posts[first]!.mates.every((p) => this.welcome(p)) || !this.take(i, first)) return false;
    const { mates } = posts[first]!;
    this.guides[i] = 0;
    strides.beside[0][i] = strides.beside[1][i] = 0;
    let k = 0;
    for (let j = 0; j < w.high; j++) {
      if (lead[j] !== i || !this.state[j]) continue;
      lead[j] = -1;
      this.coupled[j] = strides.coupled[j] = 0;
      this.ways.begin(j);
      if (k < mates.length - 1 && this.take(j, mates[++k]!)) strides.go(j);
      else this.stroll(j);
    }
    return true;
  }

  /** Whether somebody would rather not stand there in this rain. */
  private wet(i: number, p: number): boolean {
    return this.rain > 0.1 && this.walkers.open[i]! < 0.5 && !this.walkers.gaits[i]!.coat && this.street!.posts[p]!.pose !== Pose.lean;
  }

  private idle(i: number, dt: number): void {
    const { street, timer, rng, taken, strides, post } = this;
    const at = street!.posts[post[i]!]!;
    // A scene goes on until the player joins it.
    const scene = this.staging.poses(i);
    if (!scene) timer[i] = timer[i]! - dt * (this.wet(i, post[i]!) ? 12 : 1);
    // The queue moves up.
    if (at.pose === Pose.queue && at.next >= 0 && !taken[at.next] && strides.mode[i] === Step.stand && rng.chance(dt * 2)) {
      const p = at.next;
      const { x, z, yaw } = street!.posts[p]!;
      this.quit(i);
      this.claim(i, p);
      if (post[i] === p) strides.reach(i, x, z, yaw);
      return;
    }
    this.yields(i, at);
    // Left alone by the others.
    if (at.mates.length && !at.mates.some((q) => q !== post[i] && taken[q])) timer[i] = timer[i]! - dt * 6;
    if (!scene && timer[i]! <= 0 && strides.mode[i] === Step.stand && (at.pose !== Pose.queue || at.next < 0 || timer[i]! < -30)) this.stroll(i);
  }

  /** Whoever stands takes a step aside for the player and for carts, and back later. */
  yields(i: number, at: { x: number; z: number; yaw: number }): void {
    const { strides, looker, aside, carts, street, world } = this;
    if (strides.mode[i] !== Step.stand) return;
    const [x, z] = [strides.x[i]!, strides.z[i]!];
    const cart = carts.find((c) => inWay(c, at.x, at.z) && c.passes?.(at.x, at.z) !== false);
    const away = looker ? dist(looker.x - at.x, looker.z - at.z) : Infinity;
    if (aside[i]) {
      if (cart || away < BACK) return;
      aside[i] = 0;
      return strides.reach(i, at.x, at.z, at.yaw, true);
    }
    if (!cart && away > YIELD) return;
    // Away from them, and across the way they go.
    const [ox, oz] = cart ? [x - cart.x, z - cart.z] : [x - looker!.x, z - looker!.z];
    const [dx, dz] = cart ? [cart.dx, cart.dz] : [ox / (away + 1e-3), oz / (away + 1e-3)];
    const side = ox * dz - oz * dx < 0 ? -1 : 1;
    for (const [ux, uz] of cart ? [[dz * side, -dx * side]] : [[dx, dz], [dz * side, -dx * side], [-dz * side, dx * side]]) {
      const [tx, tz] = [x + ux! * ASIDE, z + uz! * ASIDE];
      const s = street!.at(world!.town, tx, tz);
      if (s < 0 || !street!.free(s, tx, tz, HIPS) || this.still(tx, tz, BODY) > 1) continue;
      aside[i] = 1;
      return strides.reach(i, tx, tz, at.yaw, true);
    }
  }
}
