import { Going, type View, type Walkers } from '../../engine';
import { DECK_Y, nodeCell, Rng } from '../../model';
import { type Cart, inWay } from './carts';
import { type Point, wrap } from './motion';
import { DOUBLED, Lookalikes } from './lookalikes';
import { GOALS, Pavement, Pose } from './pavement';
import type { Sight } from './sight';
import { closeBy, type Gaffer, type Mark, MIDDLE, place, SPAN, type Stand } from './tableau';
import { damp, dist, type World } from './world';

const State = { gone: 0, walk: 1, seek: 2, stand: 3, leave: 4 } as const;

/** Squares of the neighbour map, one metre wide, from the middle to its edge. */
const HALF = 160;
const SIDE = HALF * 2;
/** How far ahead people look for others, and how wide they are when they pass. */
const AHEAD = 1.7;
const WIDTH = 0.72;
/** Closer than this they push apart, and how fast; and how far behind somebody else they walk, a stride. */
const TOUCH = 0.68;
const SHOVE = 5;
/** Nobody comes closer than this, or they are moved apart by so many metres a second. */
export const BODY = 0.64;
const PARTS = 3;
/** Seconds somebody waits behind whoever stands in their way. */
const PRESSED = 2;
const STRIDE = 1;
/** Steps of whoever walks slowly: how soon they are as short as they get, how much shorter that is, and see Walkers.short. */
const SHORTER = 1.6;
const SHORT = 0.38;
const HALFWAY = 0.42;
/** Ways through a street that somebody finds, a frame. */
const EXPLORED = 1;
/** What somebody pushes before them takes the room of two people, so many metres before and behind its middle. */
const LOAD = 0.25;
/** Whoever pushes something turns no faster than this share. */
const HEAVY = 0.4;
/** People keep this far from the walking player, more before their eyes, and make way from further off. */
const CLEAR = 1.4;
const LENS = 1.1;
/** The same for whoever comes towards them and past. */
const PASSING = 0.85;
/** Metres per second by which they step aside for every metre they are too near, and at most when they had stood there. */
const GIVES = 3;
const STEPS = 0.8;
const YIELD = 7;
/** Nearer than this, whoever is stuck before the player turns away. */
const BEFORE_THEM = 5;
/** Whoever is going to lean on a wall comes closer to it from so many metres, and metres per second by which others are moved away from one. */
const NEAR_WALL = 1.4;
const FROM_WALL = 1.5;
/** Metres past where others walk by a wall. */
const BY_WALL = 0.3;
/** Hands meet when a couple is no further than this from walking side by side. */
const REACH = 0.15;
/** So many at most are this near before the player when the picture opens; and the share of those further on who are left out in the rain and on a dry night. */
const FEW = 2;
const LEFT_OUT = [0.3, 0.75] as const;
const NEAR = 3.6;
/** Nobody stops this near to the player, nor comes towards them when the picture opens. */
const QUIET = 3.5;
const BACKS = 8;
const BACKS_DARK = 14;
/** For so many seconds nobody crosses the picture then. */
const CROSSING = 3;
/** Within so many metres of the player people come and go along the way they look, and how much that draws them; so many of them come towards them, so that one sees faces. */
const MEET = 32;
const GREET = 1.8;
const COMING = 0.7;
const COMING_DARK = 0.4;
/** Streets are less crowded this near to the player. */
const CALM = 13;
/** What the player looks along is kept open this far, this wide to each side, and how fast people clear it, metres per second. Those who come towards them do so from this much further off. */
const AISLE = 6.5;
const OPEN = 1.3;
const CLEARS = 1.1;
const EARLY = 5;
/** Metres beside that for others to pass, and those from the player where that is measured. */
const LANE = 1.3;
const GAUGES = [2, 4, 6];
const GAUGE = 0.4;
/** Nobody stands in the middle of the picture up to so many metres; after dark nobody nearer than the second is there at all, nor does their umbrella. */
const VISTA = 14;
const FRAMED = 5.2;
/** Half as wide as somebody. */
const BULK = 0.3;
/** Those who look straight at the player from nearer than this look away. */
const SHY = 12;
/** Whoever overtakes them does so from as far behind. */
const BEHIND_THEM = 2.5;
/** A small scene plays between so many metres before a player who appears or stands there, by day further off, and further on for one who walks; nearer or further than these it is over. */
const SCENE = [5.6, 8.6] as const;
const BY_DAY = [6.5, 9] as const;
const AHEAD_OF = [9, 17] as const;
const OVER = [3, 20] as const;
/** Metres between the two in it: under one umbrella, under two, and in dry weather. */
const SHARED = 0.66;
const APART = 1.1;
const TALK = 0.8;
/** The way past them is kept open to so many metres behind them, and no further than this. */
const PAST = 1.3;
const LONGEST = 9.5;
/** Half as wide as the two of them, metres. */
const FACES = 0.55;
/** Whoever stands close by for the picture walks on when the player is this near. */
const PRIVATE = 1.7;
/** Metres from which passers-by come to play it, people tried for a part when the picture opens, and seconds between two attempts. */
const RECRUITS = 6;
const TRIED = 40;
const CUES = 0.7;
/** Seconds a scene goes on when one looks away. */
const LINGER = 1.5;
/** Metres about each of them where no cart may pass. */
const KEPT = 1.15;
/** Where nobody has a place yet. */
const NOWHERE = { x: Infinity, z: Infinity, yaw: 0, pose: Pose.host, cell: -1, next: -1, mates: [] };
/** How far whoever is looked at in it turns their head to the other. */
const OPENED = 0.35;
/** Fastest turn, radians per second. */
const TURN = 3;
/** Where the player has stood for so many seconds, people take another way. */
const SETTLED = 2;
/** Whoever gets no further near them turns away after as many. */
const HESITANT = 1.5;
/** Metres in one frame that make a cut. */
const LEAP = 8;
/** The same for a camera above the roofs, and milliseconds in which the streets fill for it. */
const FLIGHT = 24;
const AT_ONCE = 8;
/** Seconds after a cut within which everybody may still change for the weather. */
const BLINK = 0.5;
/** Umbrellas stay further away by this. */
const BROLLY = 0.5;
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
/** Canopies need this much more room, and heads beside one. */
const CANOPIES = 0.34;
const CANOPY = 0.14;
/** How much a street with too few people draws others, against 1 for the way to where they are going. */
const LACK = 1.2;
/** Share of people who stand about when there is room, in the whole town and in one place. */
const STANDING = 0.36;
const RESTING = 0.42;
/** Those nearer to the camera than this look around twice as often, those hand in hand from further off; those further away than that half as often, and those beyond the last half as often again, unless a frame takes longer than so many seconds. */
const CLOSE = 16;
const HANDS = 30;
const REMOTE = 40;
const DISTANT = 80;
const LAGGING = 1 / 40;
/** The ground underfoot is felt again after this much of the distance to the camera, at most so many metres. */
const STEP = 0.015;
const PACE = 0.3;

/** What is kept open before the player: which way, from how far to how far, how much wider it gets with every metre, and how wide it is at first to either side. */
interface Aisle {
  dx: number;
  dz: number;
  from: number;
  reach: number;
  spread: number;
  left: number;
  right: number;
}

/** The walking player, or a camera at eye level: where they stand, and which way they look. */
export interface Looker extends Point {
  dx: number;
  dz: number;
}

/** People whom somebody else moves: they are walked around. */
export interface Others {
  count: number;
  x: Float32Array;
  z: Float32Array;
}

/** 1 for somebody who does not belong where they are, see Tailor.meet. */
const astray = (homes: number, quarter: number): number => ((homes >> quarter) & 1 ? 0 : 1);

/** What a walker needs to know about a body. */
/** The two of a scene, and those who frame it. */
export type Role = 'host' | 'guest' | 'brolly' | 'hood';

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

/**
 * The crowd in the streets: thousands who stream from place to place in both directions, alone or in small groups, around each other,
 * around stalls and the player, and who queue, chat and wait. Flat arrays, a fixed cost per person, no allocation while running.
 */
export class Throng {
  /** Comfortable speed, and step cycles per metre. Filled by the tailor. */
  readonly pace: Float32Array;
  readonly cadence: Float32Array;
  /** Metres to the middle of what they push before them, or 0. Filled by the tailor. */
  readonly load: Float32Array;
  /** What everybody looks like: walkers, then the others. */
  readonly alike: Lookalikes;
  alive = 0;
  /** Broad daylight. */
  day = true;
  street: Pavement | null = null;
  private world: World | null = null;
  private readonly size: number;
  private readonly rng = new Rng(90210);
  private readonly state: Uint8Array;
  private readonly cell: Int32Array;
  private readonly came: Int32Array;
  private readonly goal: Uint8Array;
  /** The side of the street by which they leave it, or -1. */
  private readonly via: Int32Array;
  private readonly lane: Float32Array;
  private readonly tx: Float32Array;
  private readonly tz: Float32Array;
  private readonly vx: Float32Array;
  private readonly vz: Float32Array;
  private readonly heading: Float32Array;
  private readonly timer: Float32Array;
  /** Nearest that somebody has come to where they are going, and for how long they have come no nearer. */
  private readonly nearest: Float32Array;
  private readonly held: Float32Array;
  private readonly post: Int32Array;
  private readonly lead: Int32Array;
  /** Where in a group: metres to the right of whoever leads, and behind. */
  private readonly right: Float32Array;
  private readonly back: Float32Array;
  /** Holds the hand of whoever leads. */
  private readonly coupled: Uint8Array;
  /** Rather goes against the way the player looks, and past them. */
  private readonly faces: Uint8Array;
  /** Has others in tow. */
  private readonly guides: Uint8Array;
  /** Where they belong, see Tailor.meet. */
  private readonly homes: Uint8Array;
  /** Frames between looking around, less one, for those in view. */
  private readonly heed: Uint8Array;
  /** Frames left to look at whoever came into view. */
  private readonly owed: Uint8Array;
  /** Height of the ground underfoot, and where that was. */
  private readonly ground: Float32Array;
  private readonly feltX: Float32Array;
  private readonly feltZ: Float32Array;
  private readonly head = new Int16Array(SIDE * SIDE).fill(-1);
  /** First row of the map for what walkers push, two for each. */
  private readonly loads: number;
  private readonly next: Int16Array;
  private readonly px: Float32Array;
  private readonly pz: Float32Array;
  private taken = new Uint8Array(0);
  private here = new Uint16Array(0);
  /** Of those in a cell, how many stand; and how much sooner it feels crowded. */
  private rests = new Uint16Array(0);
  private tight = new Float32Array(0);
  private inView = new Uint8Array(0);
  private wanted = new Float32Array(0);
  private standing = 0;
  /** People that all streets together ask for. */
  private total = 1;
  private frame = 0;
  private slow = false;
  private swept = 0;
  private carts: readonly Cart[] = [];
  private met = 0;
  /** Milliseconds left for looking at strangers in this frame, and when they are over. */
  private left = Infinity;
  private until = Infinity;
  /** Where the camera was. */
  private readonly from = { x: Infinity, z: 0 };
  /** Where the player was and looked, and since when. */
  private readonly was = { x: Infinity, z: Infinity, dx: 0, dz: 0, time: 0 };
  private readonly stood = { x: Infinity, z: Infinity, time: 0 };
  /** The cell right before a player who stands still, or -1. */
  private shut = -1;
  /** Places of the small scene before the player: of who is looked at, and of whom they are with. */
  private marks: readonly [number, number] = [-1, -1];
  /** Places of those who frame it. */
  private close: readonly number[] = [-1, -1, -1];
  /** After dark and in the rain the picture belongs to umbrellas, hoods and backs: it is full up close, and only the faces of a scene are kept in sight. */
  private dark = false;
  /** Who is looked at, whether the scene plays, whether and since when it is out of the picture, and when the next may begin. */
  private host = -1;
  private plays = false;
  private away = false;
  private missed = 0;
  private cue = 0;
  /** The way to the scene, or by day along what they look at. */
  private readonly aisle: Aisle = { dx: 0, dz: 0, from: -BEHIND_THEM, reach: AISLE, spread: 0, left: OPEN, right: OPEN };
  /** After dark, up close: the middle of the picture. */
  private readonly front: Aisle = { dx: 0, dz: 0, from: -BEHIND_THEM, reach: 0, spread: 0, left: 0, right: 0 };
  /** Time of the last cut. */
  private opened = -BLINK;

  constructor(
    private readonly walkers: Walkers,
    private readonly sight: Sight,
    private readonly tailor: Tailor,
    others: number,
    private readonly lamp: Gaffer = () => null,
    private readonly clock = (): number => performance.now(),
  ) {
    const n = (this.size = walkers.x.length);
    const floats = (): Float32Array => new Float32Array(n);
    [this.pace, this.cadence, this.load, this.lane, this.tx, this.tz, this.timer, this.right, this.back, this.ground, this.feltX, this.feltZ] = Array.from({ length: 12 }, floats) as Float32Array[] as [Float32Array, Float32Array, Float32Array, Float32Array, Float32Array, Float32Array, Float32Array, Float32Array, Float32Array, Float32Array, Float32Array, Float32Array];
    [this.vx, this.vz, this.heading] = [walkers.vx, walkers.vz, walkers.face];
    walkers.ground = (i, x, z) => DECK_Y + this.world!.rise(this.street!.nodes[this.cell[i]!]!, x, z);
    [this.cell, this.came, this.post, this.lead, this.via] = Array.from({ length: 5 }, () => new Int32Array(n).fill(-1)) as [Int32Array, Int32Array, Int32Array, Int32Array, Int32Array];
    this.nearest = floats();
    this.held = floats();
    this.state = new Uint8Array(n);
    this.goal = new Uint8Array(n);
    this.heed = new Uint8Array(n);
    this.owed = new Uint8Array(n);
    this.guides = new Uint8Array(n);
    this.coupled = new Uint8Array(n);
    this.homes = new Uint8Array(n);
    this.faces = new Uint8Array(n);
    this.loads = n + others;
    this.alike = new Lookalikes(n + others);
    this.next = new Int16Array(n * 3 + others);
    this.px = new Float32Array(n * 3 + others);
    this.pz = new Float32Array(n * 3 + others);
  }

  /** Whether a row of the walkers is a person. */
  present(i: number): boolean {
    return this.state[i] !== State.gone;
  }

  /** The town changed. `fresh`: another town altogether, so everybody starts anew; `goal` of them. */
  rebuild(world: World, street: Pavement, goal: number, fresh: boolean): void {
    const { state, cell, walkers: w, street: old } = this;
    this.world = world;
    this.left = Infinity;
    this.street = street;
    this.feltX.fill(Infinity);
    // A scene goes on where there is still room for it.
    const mark = (p: number): number => {
      const at = !fresh && this.taken[p] ? old?.posts[p] : undefined;
      const cell = at ? street.at(world.town, at.x, at.z) : -1;
      return street.posts.push(at && cell >= 0 && street.free(cell, at.x, at.z, 0) ? { ...at, cell, mates: [] } : { ...NOWHERE }) - 1;
    };
    const [host, guest] = this.marks;
    this.marks = [mark(host), mark(guest)];
    this.close = this.close.map(mark);
    if (this.marks.every((p) => street.posts[p]!.cell >= 0)) for (const p of this.marks) street.posts[p]!.mates = this.marks;
    this.plays &&= street.posts[this.marks[0]]!.cell >= 0;
    this.taken = new Uint8Array(street.posts.length);
    this.here = new Uint16Array(street.count);
    this.rests = new Uint16Array(street.count);
    this.tight = new Float32Array(street.count).fill(1);
    this.inView = new Uint8Array(street.count);
    this.wanted = street.wish.slice();
    this.total = street.wish.reduce((a, b) => a + b, 0) || 1;
    this.standing = 0;
    for (let i = 0; i < w.high; i++) {
      if (!state[i]) continue;
      const stood = state[i] !== State.walk;
      state[i] = State.walk;
      this.post[i] = -1;
      const s = fresh || !old ? -1 : street.of[nodeCell(old.nodes[cell[i]])];
      if (s < 0) {
        this.remove(i);
        continue;
      }
      cell[i] = s;
      this.here[s]++;
      if (!stood) this.choose(i, -1);
      else {
        const p = [...this.marks, ...this.close, ...street.postsAt[s]].find((q) => !this.taken[q] && dist(street.posts[q].x - w.x[i], street.posts[q].z - w.z[i]) < 0.35);
        if (p === undefined) this.stroll(i);
        else this.take(i, p);
      }
    }
    if (!fresh && old) return;
    this.fill(goal);
    this.from.x = Infinity;
  }

  /** Put a whole crowd out at once. */
  private fill(goal: number): void {
    const { street, rng } = this;
    if (!street || !street.count) return;
    for (let s = 0; s < street.count; s++) this.people(s, Math.floor((street.wish[s] / this.total) * goal + rng.next()));
  }

  /** So many more in a street: some at places to stand, the others on their way. */
  private people(s: number, n: number): void {
    const { street, rng, rests, here, walkers: w } = this;
    const { posts, postsAt } = street!;
    let rest = (here[s]! + n) * RESTING - rests[s]!;
    // Queues fill from the front, so their places come in order; friends come together.
    for (const p of postsAt[s]!) {
      if (rest <= 0 || n <= 0) break;
      const { mates } = posts[p]!;
      if (this.taken[p] || !this.reachable(p) || (mates.length && mates[0] !== p) || !rng.chance(0.55)) continue;
      for (const q of mates.length ? mates : [p]) {
        if (this.taken[q]) continue;
        const i = this.spawn(s, posts[q]!.x, posts[q]!.z);
        if (i < 0) return;
        this.take(i, q);
        if (this.post[i]! < 0) continue;
        this.arrive(i);
        w.still[i] = 1;
        w.yaw[i] = this.heading[i]!;
        n--;
        rest--;
      }
    }
    while (n > 0) {
      const c = this.somewhere(s);
      n -= this.party(s, c.x, c.z);
    }
  }

  /** A random free point of a cell. */
  private somewhere(s: number): { x: number; z: number } {
    const { street, rng } = this;
    const { sx, sz, footway } = street!;
    let x = 0;
    let z = 0;
    for (let k = 0; k < 6; k++) {
      const [u, v] = [rng.range(0.14, 0.86), rng.range(0.14, 0.86)];
      const e = s * 4;
      x = (sx[e] * (1 - u) + sx[e + 1] * u) * (1 - v) + (sx[e + 3] * (1 - u) + sx[e + 2] * u) * v;
      z = (sz[e] * (1 - u) + sz[e + 1] * u) * (1 - v) + (sz[e + 3] * (1 - u) + sz[e + 2] * u) * v;
      if (footway.from(x, z) < 0) return { x, z };
    }
    const place = footway.from(x, z);
    return { x: footway.x(place), z: footway.z(place) };
  }

  /** One, or two to four who belong together. Returns how many. */
  private party(s: number, x: number, z: number): number {
    const { rng, walkers: w } = this;
    const first = this.spawn(s, x, z);
    if (first < 0) return 1e9;
    w.speed[first] = this.pace[first];
    this.stroll(first);
    const more = rng.chance(0.3) ? (rng.chance(0.68) ? 1 : rng.chance(0.65) ? 2 : 3) : 0;
    this.guides[first] = more;
    for (let k = 0; k < more; k++) {
      const i = this.spawn(s, x + (k === 1 ? -0.6 : 0.6), z + (k > 1 ? -0.8 : 0));
      if (i < 0) return 1e9;
      this.lead[i] = first;
      // Never abreast: the second half a step behind, the others in a second row.
      this.right[i] = (k === 0 ? rng.range(0.7, 0.85) : k === 1 ? rng.range(-0.35, 0) : rng.range(0.7, 0.95)) * (this.lane[first] > 0 ? 1 : -1);
      this.back[i] = k === 0 ? rng.range(-0.1, 0.4) : rng.range(1.2, 1.6);
      if (more === 1 && rng.chance(0.8) && this.tailor.couple(first, i, this.right[i] > 0)) {
        this.coupled[i] = 1;
        this.right[i] = 0.58 * Math.sign(this.right[i]);
        this.back[i] = 0.18;
      }
      this.pace[i] = this.pace[first];
      // Never in step.
      w.step[i] = (w.step[first] + 0.29 * (k + 1)) % 1;
      this.cadence[i] *= 1 + 0.03 * (k + 1);
      this.state[i] = State.walk;
    }
    return more + 1;
  }

  /** Somebody who belongs there and does not look like those around, or whoever is there if they fit in as well, which is told. */
  private cast(i: number, x: number, z: number, shown: boolean, least = Infinity, tries = TRIES): boolean {
    const { alike, tailor, walkers: w } = this;
    const quarter = this.street!.quarter[this.cell[i]];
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
    this.cast(i, w.x[i], w.z[i], false);
    this.end();
    this.rejoin(i);
    this.assume(i);
  }

  /** Whoever took somebody's place takes the hand they held, if theirs is free. */
  private rejoin(i: number): void {
    const { lead, coupled } = this;
    if (lead[i] < 0 && !this.guides[i]) return;
    for (let j = 0; j < this.walkers.high; j++) {
      if (!coupled[j] || (j !== i && lead[j] !== i)) continue;
      const led = lead[j] >= 0 && this.present(lead[j]);
      coupled[j] = led && this.tailor.couple(lead[j], j, this.right[j] > 0) ? 1 : 0;
      if (led) this.pace[j] = this.pace[lead[j]];
    }
  }

  /** Lets somebody else take the place of a double, or of whoever fits in no better than `from` (see Lookalikes.clash). */
  private recast(i: number, shown: boolean, from = 1): void {
    const { walkers: w, alike, lead } = this;
    if (this.poses(i)) return;
    this.begin();
    const ill = alike.clash(i, w.x[i], w.z[i], shown ? w.seen : undefined) + (shown && this.until < Infinity ? 0 : astray(this.homes[i], this.street!.quarter[this.cell[i]]));
    const changed = ill >= from && this.cast(i, w.x[i], w.z[i], shown, ill, shown ? TRIES : SWAPS);
    this.end();
    if (!changed) return;
    this.rejoin(i);
    this.assume(i);
    if (lead[i] >= 0) this.pace[i] = this.pace[lead[i]];
  }

  private spawn(s: number, x: number, z: number): number {
    const { walkers: w, state, rng } = this;
    let i = rng.int(w.low);
    for (let k = 0; state[i]; k++, i = (i + 1) % w.low) if (k >= w.low) return -1;
    this.cell[i] = s;
    this.begin();
    this.cast(i, x, z, this.inView[s] === 1, Infinity, this.left < Infinity ? SWAPS : TRIES);
    this.end();
    this.alike.put(i, x, z);
    this.alive++;
    w.high = Math.max(w.high, i + 1);
    w.x[i] = x;
    w.y[i] = DECK_Y;
    w.z[i] = z;
    w.yaw[i] = this.heading[i] = rng.range(-3.14, 3.14);
    w.step[i] = rng.next();
    w.still[i] = w.speed[i] = w.glance[i] = w.nod[i] = w.talk[i] = w.seen[i] = 0;
    this.vx[i] = this.vz[i] = this.timer[i] = this.guides[i] = this.coupled[i] = w.clasp[i] = 0;
    this.owed[i] = 0;
    this.feltX[i] = Infinity;
    this.came[i] = this.post[i] = this.lead[i] = -1;
    // Left, mostly, as in any harbour city that drives there.
    this.lane[i] = (rng.chance(0.88) ? 1 : -1) * rng.range(0.12, 1);
    this.goal[i] = rng.int(GOALS);
    this.faces[i] = (i * 0.618) % 1 < (this.dark ? COMING_DARK : COMING) ? 1 : 0;
    this.state[i] = State.walk;
    this.here[s]++;
    return i;
  }

  private remove(i: number): void {
    const { state, walkers: w } = this;
    this.quit(i);
    if (this.street && this.cell[i] < this.here.length && this.here[this.cell[i]]) this.here[this.cell[i]]--;
    state[i] = State.gone;
    this.tailor.leave(i);
    this.coupled[i] = w.seen[i] = 0;
    this.alive--;
    while (w.high && !state[w.high - 1]) w.high--;
  }

  /** Give up a place to stand. */
  private quit(i: number): void {
    const p = this.post[i];
    if (p >= 0 && p < this.taken.length) this.taken[p] = 0;
    if (this.state[i] === State.stand) this.standing--;
    this.post[i] = -1;
  }

  private stroll(i: number): void {
    if (this.post[i]! >= 0) this.tailor.pose(i, -1, 0, 0, 0);
    this.quit(i);
    this.state[i] = State.walk;
    this.lead[i] = -1;
    this.choose(i, -1);
  }

  /** Nobody joins a queue in the middle. */
  private reachable(p: number): boolean {
    const { next } = this.street!.posts[p];
    return next < 0 || this.taken[next] === 1;
  }

  private take(i: number, p: number): void {
    const { x, z } = this.street!.posts[p];
    this.taken[p] = 1;
    this.post[i] = p;
    this.state[i] = State.seek;
    this.tx[i] = x;
    this.tz[i] = z;
    this.assume(i);
  }

  /** The manner of the place somebody has. */
  private assume(i: number): void {
    const p = this.post[i];
    if (p < 0) return;
    if (!this.tailor.stops(i)) return this.stroll(i);
    const { pose, x, z } = this.street!.posts[p];
    this.tailor.pose(i, pose, p, x, z);
  }

  private arrive(i: number): void {
    const { yaw, pose } = this.street!.posts[this.post[i]];
    this.state[i] = State.stand;
    this.standing++;
    this.heading[i] = yaw;
    this.timer[i] = (pose === Pose.queue ? 12 : 15) + this.rng.next() * 45;
  }

  /** Onwards from a cell: towards a goal, seldom back, rather where people are lacking than into a crush. `from` is the cell they left; `shy`: not past the player. */
  private choose(i: number, from: number, shy = false): void {
    const { street, rng, goal, here, wanted } = this;
    const { link, far, room, keep, length, footway } = street!;
    const s = this.cell[i];
    let g = goal[i];
    if (far[s * GOALS + g] <= 0) for (let k = 0; k < 4 && far[s * GOALS + g] <= 0; k++) g = goal[i] = rng.int(GOALS);
    const left = far[s * GOALS + g];
    const { was } = this;
    const [x, z] = [this.walkers.x[i], this.walkers.z[i]];
    const met = dist(was.x - x, was.z - z) < MEET;
    const comes = this.comes(i);
    let best = -1;
    let most = -1e9;
    for (let k = 0; k < 4; k++) {
      const n = link[s * 4 + k];
      if (n < 0) continue;
      const crush = (here[n] / room[n]) * (met && comes ? 1 : this.tight[n]);
      let v = rng.next() * 1.3 - crush * 1.6 - Math.max(0, crush - 0.6) * 2;
      if (far[n * GOALS + g] < left) v += 1;
      v += LACK * Math.max(-1, (wanted[n] - here[n]) / (wanted[n] + 0.5));
      if (n === from) v -= 3;
      if (n === this.shut) v -= met && comes ? 0.5 : 5;
      if (met) {
        const [ox, oz] = [was.x - x, was.z - z];
        const e = s * 4 + k;
        const [ex, ez] = [street!.sx[e] + street!.dx[e] / 2 - x, street!.sz[e] + street!.dz[e] / 2 - z];
        if (shy && ox * ex + oz * ez > 0.3 * dist(ox, oz) * dist(ex, ez)) v -= 5;
        v -= ((ex * was.dx + ez * was.dz) / (dist(ex, ez) * dist(was.dx, was.dz) + 1e-3)) * (comes ? GREET : -GREET);
      }
      if (v > most) [best, most] = [k, v];
    }
    this.came[i] = from;
    this.nearest[i] = Infinity;
    this.via[i] = best < 0 ? -1 : s * 4 + best;
    if (best < 0) {
      const p = this.somewhere(s);
      this.tx[i] = p.x;
      this.tz[i] = p.z;
      return;
    }
    const e = s * 4 + best;
    const l = length[e];
    const margin = (side: number): number => Math.min(0.46, ((link[s * 4 + side] < 0 ? keep[s * 4 + side] + 0.5 : 0.35) / l));
    const [a, b] = [margin((best + 3) & 3), 1 - margin((best + 1) & 3)];
    const to = (t: number): void => {
      this.tx[i] = street!.sx[e] + street!.dx[e] * t + street!.nx[e] * 0.4;
      this.tz[i] = street!.sz[e] + street!.dz[e] * t + street!.nz[e] * 0.4;
    };
    const along = a + (b - a) * (this.lane[i] * 0.5 + 0.5);
    to(along);
    // Not where the player stands, but past them on the wider side.
    const off = (t: number): number => dist(street!.sx[e] + street!.dx[e] * t - was.x, street!.sz[e] + street!.dz[e] * t - was.z);
    if (this.shut >= 0 && dist(this.tx[i] - was.x, this.tz[i] - was.z) < CLEAR + LENS + 0.6) to(off(a) > off(b) ? a : b);
    // Something stands there: beside it.
    else for (let k = 1; k < 12 && footway.from(this.tx[i], this.tz[i]) >= 0; k++) to(Math.max(a, Math.min(b, along + ((k & 1 ? 1 : -1) * (k + 1) * 0.2) / l)));
  }

  /** `goal`: how many should be out. `rain` makes them hurry. */
  update(dt: number, time: number, eye: Point, player: Looker | null, view: View, goal: number, rain: number, others: Others, carts: readonly Cart[] = []): void {
    const { street, walkers: w, state, cell, heed, owed, heading, inView, vx, vz } = this;
    if (!street || !street.count) return;
    const frame = ++this.frame;
    this.slow = dt > LAGGING;
    street.footway.spare = EXPLORED;
    this.carts = carts;
    const { seen } = this.sight;
    const { from } = this;
    const cut = this.jumps(eye, player);
    this.dark = !this.day || rain > 0.1;
    [from.x, from.z] = [eye.x, eye.z];
    for (let s = 0; s < street.count; s++) inView[s] = seen[s] && view.sees((street.sx[s * 4] + street.sx[s * 4 + 2]) / 2, DECK_Y + 1, (street.sz[s * 4] + street.sz[s * 4 + 2]) / 2, 6) ? 1 : 0;
    this.left = cut ? (player ? Infinity : AT_ONCE) : BEHIND;
    const { was } = this;
    if (player && (cut || player.dx * was.dx + player.dz * was.dz < 0.97 * dist(player.dx, player.dz) * dist(was.dx, was.dz))) Object.assign(was, { dx: player.dx, dz: player.dz, time: cut ? -MEMORY : time });
    [was.x, was.z] = player ? [player.x, player.z] : [Infinity, Infinity];
    if (cut) {
      this.open(goal, eye);
      if (player) {
        this.map(others);
        this.direct(player, time, rain, true);
        this.part(player, rain);
      }
      heed.fill(1);
      this.opened = time;
    } else if (player) this.direct(player, time, rain, false);
    if (!player) this.plays = false;
    if (time - this.opened < BLINK) this.tailor.change();
    const { stood } = this;
    if (!player || dist(player.x - stood.x, player.z - stood.z) > 0.7) Object.assign(stood, player ? { x: player.x, z: player.z, time: cut ? -SETTLED : time } : { x: Infinity, z: Infinity, time });
    this.shut = player && time - stood.time > SETTLED ? street.at(this.world!.town, player.x + player.dx * 1.2, player.z + player.dz * 1.2) : -1;
    const known = time - was.time > MEMORY ? 0 : KNOWN;
    if (frame & 1) this.map(others);
    this.balance(goal, eye);
    const turn = damp(dt, 7);
    const settle = damp(dt, 6);
    const late = Math.min(0.4, dt * 16);
    const most = dt * TURN;
    this.left += BEFORE;
    for (let i = 0; i < w.high; i++) {
      if (!state[i]) continue;
      const s = cell[i];
      const rate = inView[s] ? heed[i] : seen[s] ? 7 : 15;
      const due = ((i + frame) & rate) === 0;
      if (due) {
        this.steer(i, Math.min(0.4, dt * (rate + 1)), time, eye, player, rain);
        if (!state[i]) continue;
      }
      const shown = inView[s] ? 2 : seen[s] ? 1 : 0;
      const enters = shown === 2 && w.seen[i] < 2;
      if (enters || owed[i]) {
        const away = dist(w.x[i] - eye.x, w.z[i] - eye.z);
        if (enters) owed[i] = cut || away > known ? OWED : 0;
        if (shown < 2) owed[i] = 0;
        else if (owed[i] && (enters || away > UNNOTICED)) {
          // Up close it is now or never: without time, for doubles only.
          const near = away < UNNOTICED;
          if (near || this.left > 0) this.recast(i, true, this.left > 0 ? 1 : DOUBLED);
          owed[i] = near || this.left > 0 ? 0 : owed[i] - 1;
        }
      }
      w.seen[i] = shown;
      if (!shown && !due) continue;
      const h = shown ? dt : late;
      w.x[i] += vx[i] * h;
      w.z[i] += vz[i] * h;
      const off = wrap(heading[i] - w.yaw[i]);
      w.yaw[i] = wrap(w.yaw[i] + (shown ? Math.max(-1, Math.min(1, (off * turn) / most)) * (this.load[i] ? most * HEAVY : most) : off));
      const v = w.speed[i];
      // Slow walkers take shorter steps, but not as few as if they were long.
      const slow = Math.max(0, Math.min(1, (1 - v / this.pace[i]) * SHORTER));
      w.step[i] = (w.step[i] + (v * this.cadence[i] * h) / (1 - slow * SHORT)) % 1;
      w.short[i] += (slow * HALFWAY - w.short[i]) * (shown ? settle : 1);
      w.still[i] += ((v < 0.22 ? 1 : 0) - w.still[i]) * (shown ? settle : 1);
      w.going[i] = v < 0.22 ? (Math.abs(off) > 0.5 ? Going.turn : Going.stand) : state[i] === State.seek && w.left[i]! >= 0 ? Going.stop : Going.walk;
    }
  }

  /** Whether the picture jumps in this frame. */
  jumps(eye: Point, player: Looker | null): boolean {
    return player ? dist(player.x - this.was.x, player.z - this.was.z) > LEAP : dist(eye.x - this.from.x, eye.z - this.from.z) > FLIGHT;
  }

  /** Who is looked at in the small scene before the player, or -1. */
  get star(): number {
    const { host, marks, state, post, plays, away } = this;
    return plays && !away && host >= 0 && state[host] === State.stand && post[host] === marks[0] ? host : -1;
  }

  /** Has a small scene play before the player where a lamp lights it, and another once that is over: with people of its own when the picture opens, later with passers-by. */
  private direct(player: Looker, time: number, rain: number, cut: boolean): void {
    const { marks, taken, aisle, front } = this;
    const { posts } = this.street!;
    const at = posts[marks[0]]!;
    const [ox, oz] = [at.x - player.x, at.z - player.z];
    const d = dist(ox, oz);
    const level = dist(player.dx, player.dz) + 1e-6;
    Object.assign(aisle, { dx: player.dx / level, dz: player.dz / level, from: -BEHIND_THEM, reach: this.dark ? 0 : AISLE, spread: 0 });
    Object.assign(front, aisle, { reach: this.dark ? FRAMED : 0, spread: MIDDLE, left: 0, right: 0 });
    for (const side of [-1, 1]) aisle[side < 0 ? 'left' : 'right'] = this.dark ? 0 : Math.max(0, Math.min(OPEN, ...GAUGES.map((on) => this.beside(player, on, side) - LANE)));
    if (cut) {
      this.plays = false;
      for (let i = 0; i < this.walkers.high; i++) if (this.state[i] && this.poses(i)) this.stroll(i);
    } else if (this.plays) {
      const before = (ox * aisle.dx + oz * aisle.dz) / d;
      if (d > OVER[0] && d < OVER[1] && before > 0.6 && taken[marks[0]]) {
        this.missed = time;
        this.away = false;
        if (this.star < 0) return;
        if (this.dark) {
          // The faces of the scene and the middle of the picture, and all between.
          const { dx, dz } = front;
          const slope = (ox * dz - oz * dx) / (ox * dx + oz * dz);
          const [low, high] = [Math.min(-MIDDLE, slope - FACES / d), Math.max(MIDDLE, slope + FACES / d)];
          const [bend, m] = [(low + high) / 2, dist(1, (low + high) / 2)];
          Object.assign(front, { dx: (dx + dz * bend) / m, dz: (dz - dx * bend) / m, reach: Math.min(d, FRAMED), spread: (high - low) / 2 });
          Object.assign(aisle, { dx: ox / d, dz: oz / d, from: FRAMED, reach: Math.min(d, LONGEST), spread: FACES / d });
          return;
        }
        // Between the way the player looks and the scene.
        const [mx, mz] = [aisle.dx + ox / d, aisle.dz + oz / d];
        const m = dist(mx, mz);
        Object.assign(aisle, { dx: mx / m, dz: mz / m, reach: Math.min(d + PAST, LONGEST), spread: Math.sqrt(Math.max(0, (1 - before) / (1 + before))) });
        return;
      }
      this.away = true;
      if (taken[marks[0]] && time - this.missed < LINGER) return;
      this.plays = false;
    }
    if (!cut && (time < this.cue || taken[marks[0]] || taken[marks[1]])) return;
    this.cue = time + CUES;
    const walks = !cut && time - this.stood.time < SETTLED;
    const mark = place(this.street!, this.world!.town, player, walks ? AHEAD_OF : this.day ? BY_DAY : SCENE, rain <= 0.1 ? TALK : cut ? SHARED : APART, this.lamp, (x, z) => !this.still(x, z, 1.1) && !this.carts.some((c) => c.passes?.(x, z)) && this.sight.clear(x, z));
    if (!mark) return;
    const two = cut ? this.engage(mark) : this.recruit(mark, player);
    if (!two) return;
    marks.forEach((p, k) => Object.assign(posts[p]!, k ? mark.guest : mark.host, { cell: mark.cell, pose: k ? Pose.guest : Pose.host, mates: two[1] < 0 ? [] : marks }));
    two.forEach((i, k) => {
      if (i < 0) return;
      this.lead[i] = -1;
      this.guides[i] = 0;
      this.take(i, marks[k]!);
      if (!cut || this.post[i] < 0) return;
      this.arrive(i);
      // Whoever comes into the picture must not look like them.
      this.walkers.seen[i] = 2;
      this.walkers.still[i] = 1;
      this.walkers.yaw[i] = this.heading[i];
    });
    this.host = two[0];
    this.plays = true;
    this.away = false;
    this.missed = time;
    if (!cut) return;
    this.direct(player, time, rain, false);
    if (this.dark) this.frames(player, mark, rain);
  }

  /** Has people stand close to the player, seen from behind, who frame a scene. */
  private frames(player: Looker, mark: Mark, rain: number): void {
    const { posts } = this.street!;
    const open = (x: number, z: number): boolean => !this.still(x, z, BODY) && !this.carts.some((c) => c.passes?.(x, z));
    closeBy(this.street!, this.world!.town, player, mark, rain > 0.1, () => this.rng.next(), open).forEach(({ covered, ...at }, k) => {
      const i = this.find(covered ? 'brolly' : 'hood', at);
      if (i < 0) return;
      Object.assign(posts[this.close[k]!]!, at, { pose: Pose.wait });
      this.take(i, this.close[k]!);
      if (this.post[i] < 0) return;
      this.arrive(i);
      this.walkers.seen[i] = 2;
      this.walkers.still[i] = 1;
      this.walkers.yaw[i] = this.heading[i];
    });
  }

  /** Whether a place is kept for whoever stands there for the picture. */
  kept(x: number, z: number): boolean {
    const near = (p: number): boolean => this.taken[p] === 1 && dist(this.street!.posts[p]!.x - x, this.street!.posts[p]!.z - z) < KEPT;
    return this.marks.some(near) || this.close.some(near);
  }

  /** Whether somebody stands there for the picture. */
  private poses(i: number): boolean {
    const p = this.post[i]!;
    return p >= 0 && (this.marks.includes(p) || this.close.includes(p));
  }

  /** Metres from the line that the player looks along to the edge of the street, or a little more than one needs to know. */
  private beside({ x, z }: Point, on: number, side: number): number {
    const { dx, dz } = this.aisle;
    const { town } = this.world!;
    let room = 0;
    while (room < OPEN + LANE && this.street!.at(town, x + dx * on + dz * side * (room + GAUGE), z + dz * on - dx * side * (room + GAUGE)) >= 0) room += GAUGE;
    return room;
  }

  /** Two for the scene, who were not there before. */
  private engage({ cell, host, guest }: Mark): readonly [number, number] | null {
    const first = this.find('host', { ...host, cell });
    return first < 0 ? null : [first, this.find('guest', { ...guest, cell })];
  }

  /** Somebody new who would do for a part. */
  private find(part: Role, { cell, x, z }: Pick<Stand, 'cell' | 'x' | 'z'>): number {
    for (let k = 0; k < TRIED; k++) {
      const i = this.spawn(cell, x, z);
      if (i < 0) return -1;
      if (this.tailor.plays(i, part, true)) return i;
      this.remove(i);
    }
    return -1;
  }

  /** Two who walk together past the place, or somebody alone. */
  private recruit({ host: { x, z } }: Mark, player: Looker): readonly [number, number] | null {
    const { walkers: w, state, lead, guides, load } = this;
    let best: readonly [number, number] | null = null;
    let least = RECRUITS;
    for (let i = 0; i < w.high; i++) {
      if (state[i] !== State.walk || lead[i] >= 0 || guides[i] > 1 || load[i] || w.seen[i] < 2) continue;
      const d = dist(w.x[i] - x, w.z[i] - z) + (guides[i] ? 0 : RECRUITS / 2);
      if (d > least || dist(w.x[i] - player.x, w.z[i] - player.z) < SCENE[0] || !this.tailor.plays(i, 'host', false)) continue;
      let j = -1;
      if (guides[i]) for (let k = 0; k < w.high && j < 0; k++) if (state[k] === State.walk && lead[k] === i) j = k;
      if (j >= 0 && !this.tailor.plays(j, 'guest', false)) continue;
      [least, best] = [d, [i, j]];
    }
    return best;
  }

  /** The player appears in the middle of the street: nobody stands where they do, or right before their eyes, and whoever is near has their back to them. */
  private part(player: Looker, rain: number): void {
    const { walkers: w, state, street, world, marks, post, lead } = this;
    const scene = this.star < 0 ? null : street!.posts[marks[0]]!;
    const close = this.close.filter((p) => this.taken[p]).map((p) => street!.posts[p]!);
    const backs = this.dark ? BACKS_DARK : BACKS;
    let few = 0;
    for (let i = 0; i < w.high; i++) {
      let [ox, oz] = [w.x[i]! - player.x, w.z[i]! - player.z];
      if (!state[i] || dist(ox, oz) > VISTA || this.poses(i)) continue;
      const half = w.open[i]! > 0.5 ? SPAN : BULK;
      // Beside the middle of the picture rather than in it.
      const { dx, dz, reach, spread } = this.front;
      const [on, across] = [ox * dx + oz * dz, ox * dz - oz * dx];
      const over = half + 0.05 + on * spread - Math.abs(across);
      if (state[i] === State.walk && on > 0 && on < reach && over > 0) {
        const k = Math.sign(across || 1) * over;
        const s = street!.at(world!.town, w.x[i] + dz * k, w.z[i] - dx * k);
        if (s >= 0 && street!.free(s, w.x[i] + dz * k, w.z[i] - dx * k, 0.2)) {
          this.cell[i] = s;
          [w.x[i], w.z[i]] = [w.x[i] + dz * k, w.z[i] - dx * k];
          [ox, oz] = [ox + dz * k, oz - dx * k];
        }
      }
      const d = dist(ox, oz) + 1e-3;
      const along = ox * player.dx + oz * player.dz;
      if (state[i] === State.stand && along > 0 && !this.welcome(post[i]!, player)) {
        this.remove(i);
        continue;
      }
      if (d > Math.max(CALM, backs)) continue;
      const clear = this.berth(i, along / d);
      const gone =
        // Few up close, and more the further one looks.
        (along > 0.5 * d && d > clear && d < CALM && (d < NEAR ? ++few > FEW : this.rng.chance((0.75 - (d / CALM) * 0.65) * (!this.dark ? 1 : LEFT_OUT[rain > 0.1 ? 0 : 1])))) ||
        (d < QUIET && along > 0 && state[i] === State.stand) ||
        this.within(ox, oz, this.dark ? half : OPEN) ||
        (scene && dist(w.x[i] - scene.x, w.z[i] - scene.z) < 2) ||
        close.some(({ x, z }) => dist(w.x[i] - x, w.z[i] - z) < BODY);
      if (gone) {
        this.remove(i);
        continue;
      }
      if (along > (this.dark ? -0.6 : 0.3) * d && d < backs && state[i] === State.walk && lead[i] < 0 && !this.leaves(i, player)) {
        this.remove(i);
        continue;
      }
      if (d > clear) continue;
      const [x, z] = [player.x + (ox / d) * (clear + 0.4), player.z + (oz / d) * (clear + 0.4)];
      const s = street!.at(world!.town, x, z);
      if (s < 0 || !street!.free(s, x, z, 0.2)) {
        this.remove(i);
        continue;
      }
      this.cell[i] = s;
      this.stroll(i);
      w.x[i] = x;
      w.z[i] = z;
    }
    // Whoever walks with somebody has turned round with them.
    for (let i = 0; i < w.high; i++) {
      const j = lead[i];
      if (!state[i] || j < 0 || dist(w.x[i] - player.x, w.z[i] - player.z) > backs) continue;
      const [sin, cos] = [Math.sin(w.yaw[j]), Math.cos(w.yaw[j])];
      [w.x[i], w.z[i]] = [w.x[j] - cos * this.right[i] - sin * this.back[i], w.z[j] + sin * this.right[i] - cos * this.back[i]];
      w.yaw[i] = this.heading[i] = w.yaw[j];
      [this.vx[i], this.vz[i], w.speed[i]] = [this.vx[j], this.vz[j], w.speed[j]];
      if (this.within(w.x[i] - player.x, w.z[i] - player.z, this.dark ? (w.open[i]! > 0.5 ? SPAN : BULK) : OPEN)) this.remove(i);
    }
  }

  /** Metres per second by which somebody so far from the player steps aside, so that nobody is between them and what they look at. (ux, uz): which way they go. Whoever comes towards the player does so in good time, and whoever crosses goes round behind. */
  aside(ox: number, oz: number, ux = 0, uz = 0, half = BULK): readonly [number, number] {
    const [ax, az] = this.clear(this.aisle, ox, oz, ux, uz, half);
    const [bx, bz] = this.clear(this.front, ox, oz, ux, uz, half);
    return [ax + bx, az + bz];
  }

  private clear({ dx, dz, from, reach, spread, left, right }: Aisle, ox: number, oz: number, ux: number, uz: number, half: number): readonly [number, number] {
    const on = ox * dx + oz * dz;
    const across = ox * dz - oz * dx;
    const wide = (across < 0 ? left : right) + Math.max(0, Math.min(reach, on)) * spread + half - Math.abs(across);
    if (!reach || on < from || wide < 0) return [0, 0];
    const comes = -(ux * dx + uz * dz);
    const fade = on < reach ? 1 : comes > 0.3 ? 1 - (on - reach) / EARLY : 0;
    if (fade <= 0) return [0, 0];
    const side = Math.sign(across || 1);
    const k = side * Math.min(CLEARS, wide * (this.dark ? 5 : 2)) * fade;
    const into = -side * (ux * dz - uz * dx);
    const past = on > 0 && on < reach && into > 0.3 ? CLEARS * into : 0;
    return [dz * k + dx * past, dz * past - dx * k];
  }

  /** So many metres from the player, in the middle of the picture. */
  central(ox: number, oz: number, { dx, dz }: Looker): boolean {
    const on = ox * dx + oz * dz;
    return on > 0 && on < VISTA && Math.abs(ox * dz - oz * dx) < Math.max(OPEN, on * MIDDLE);
  }

  /** So many metres from the player, where nothing should be between them and what they look at. */
  private within(ox: number, oz: number, wide: number): boolean {
    return [this.aisle, this.front].some(({ dx, dz, from, reach, spread }) => {
      const on = ox * dx + oz * dz;
      return on > Math.max(0, from) && on < reach && Math.abs(oz * dx - ox * dz) < wide + on * spread;
    });
  }

  /** Whether somebody can go the way the player looks, and not across the picture: they do. */
  private leaves(i: number, player: Looker): boolean {
    const { walkers: w, tx, tz, vx, vz, pace } = this;
    this.faces[i] = 0;
    this.choose(i, -1);
    const [ux, uz] = [tx[i] - w.x[i], tz[i] - w.z[i]];
    const l = dist(ux, uz) + 1e-3;
    [vx[i], vz[i], w.speed[i]] = [(ux / l) * pace[i], (uz / l) * pace[i], pace[i]];
    w.yaw[i] = this.heading[i] = Math.atan2(ux, uz);
    if (ux * player.dx + uz * player.dz < -0.1 * l) return false;
    for (let t = 0; t <= CROSSING; t += 0.5) if (this.within(w.x[i] + vx[i] * t - player.x, w.z[i] + vz[i] * t - player.z, this.dark ? 0.1 : OPEN * 0.7)) return false;
    return true;
  }

  /** Whether somebody goes against the way the player looks, and past them. */
  private comes(i: number): boolean {
    return this.state[i] === State.walk && this.faces[i] === 1;
  }

  /** How far somebody keeps from the player; `ahead`: 1 right before their eyes, -1 behind. Whoever is stuck squeezes past. */
  private berth(i: number, ahead: number): number {
    const squeeze = this.state[i] === State.walk ? Math.max(0.4, 1 - this.timer[i]! * 0.3) : 1;
    return CLEAR + (this.walkers.open[i]! > 0.5 ? BROLLY : 0) + (this.comes(i) ? PASSING : LENS) * squeeze * Math.max(0, Math.min(1, (ahead - 0.3) * 2.5));
  }

  /** Which way somebody of the others, who faces that way, has to step to be clear of those who walk and stand here and of what they push, and how far. Whoever is in the way is passed on the right. */
  crowding(x: number, z: number, yaw: number): readonly [number, number] {
    const { head, next, px, pz, size, loads } = this;
    let [dx, dz] = [0, 0];
    if (Math.max(Math.abs(x), Math.abs(z)) > HALF - 2) return [0, 0];
    for (let b = -1; b <= 1; b++)
      for (let a = -1; a <= 1; a++)
        for (let j = head[(Math.floor(z) + HALF + b) * SIDE + Math.floor(x) + HALF + a]!; j >= 0; j = next[j]!) {
          const [ox, oz] = [x - px[j]!, z - pz[j]!];
          const d = dist(ox, oz) + 1e-3;
          if ((j >= size && j < loads) || d > TOUCH) continue;
          const aside = ox * Math.sin(yaw) + oz * Math.cos(yaw) < -0.3 * d ? 1 : 0;
          dx += ((ox + oz * aside) / d) * (TOUCH - d);
          dz += ((oz - ox * aside) / d) * (TOUCH - d);
        }
    return [dx, dz];
  }

  /** Sorts everybody and what they push into squares, so that neighbours are found quickly. */
  private map(others: Others): void {
    const { head, next, px, pz, walkers: w, state, size, here, rests, cell, alike, load, loads } = this;
    head.fill(-1);
    here.fill(0);
    rests.fill(0);
    alike.clear(w.low, size);
    const put = (j: number, x: number, z: number): void => {
      px[j] = x;
      pz[j] = z;
      const at = (Math.floor(z) + HALF) * SIDE + Math.floor(x) + HALF;
      next[j] = head[at]!;
      head[at] = j;
    };
    for (let i = 0; i < w.high; i++)
      if (state[i]) {
        put(i, w.x[i], w.z[i]);
        alike.put(i, w.x[i], w.z[i]);
        if (load[i]) for (let k = 0; k < 2; k++) put(loads + i * 2 + k, w.x[i] + Math.sin(w.yaw[i]) * (load[i] + (k ? LOAD : -LOAD)), w.z[i] + Math.cos(w.yaw[i]) * (load[i] + (k ? LOAD : -LOAD)));
        here[cell[i]]++;
        if (state[i] === State.stand) rests[cell[i]]++;
      }
    for (let j = 0; j < others.count; j++) {
      if (Math.abs(others.x[j]) >= HALF || Math.abs(others.z[j]) >= HALF) continue;
      put(size + j, others.x[j], others.z[j]);
      alike.put(size + j, others.x[j], others.z[j]);
    }
  }

  /** How many a street should hold. */
  private share(s: number, goal: number, eye: Point): void {
    const { wish, room, sx, sz } = this.street!;
    const low = eye.y < DECK_Y + 14;
    const d = dist(sx[s * 4] - eye.x, sz[s * 4] - eye.z);
    const calm = low ? Math.exp(-((d / CALM) ** 2)) : 0;
    const pull = low ? 0.6 + 1.25 * Math.exp(-((d / 50) ** 2)) - (this.dark ? 0.8 : 1.2) * calm : 1 + ABOVE * Math.exp(-((d / BELOW) ** 2));
    this.wanted[s] = Math.min(room[s] * FULL, (wish[s] * pull * goal) / this.total);
    this.tight[s] = 1 + 1.5 * calm;
  }

  /** The same in whole people: of ten streets that ask for a tenth of somebody one has them. */
  private whole(s: number): number {
    return Math.floor(this.wanted[s]! + ((s * 0.618) % 1));
  }

  /** The player appears in a street, which is as full as it should be; those who come were where nobody looks. */
  private open(goal: number, eye: Point): void {
    const { street, here, wanted, sight, cell, state } = this;
    for (let s = 0; s < street!.count; s++) this.share(s, goal, eye);
    for (let i = 0; i < this.walkers.high; i++) if (state[i] && !sight.seen[cell[i]] && here[cell[i]] > wanted[cell[i]]) this.remove(i);
    for (let s = 0; s < street!.count; s++) if (sight.seen[s]) this.people(s, this.whole(s) - here[s]!);
  }

  /** People come and go out of sight, through doors otherwise, until every street has its share: more around somebody on foot. */
  private balance(goal: number, eye: Point): void {
    const { street, rng, here, inView, wanted, state, cell, walkers: w, world } = this;
    const { count } = street!;
    for (let k = 0; k < 8; k++) this.share((this.frame * 8 + k) % count, goal, eye);
    const lack = goal - this.alive;
    for (let k = Math.min(10, 2 + Math.floor(lack / 60)); k > 0 && this.alive < goal && this.left > 0; k--) {
      const s = rng.int(count);
      if (!inView[s] && here[s] < this.whole(s)) {
        const c = this.somewhere(s);
        this.party(s, c.x, c.z);
        here[s]++;
      }
    }
    for (let k = this.frame % 8 ? 0 : DOORBELLS; k > 0; k--) {
      const s = rng.int(count);
      const doors = here[s] < this.whole(s) ? world!.doorsAt.get(street!.nodes[s]) : undefined;
      const door = doors && rng.pick(doors);
      if (!door || dist(door.x - eye.x, door.z - eye.z) < CALM) continue;
      const i = this.spawn(s, door.x + door.dx * 0.3, door.z + door.dz * 0.3);
      if (i < 0) break;
      w.yaw[i] = this.heading[i] = Math.atan2(door.dx, door.dz);
      this.stroll(i);
      if (this.alike.clash(i, w.x[i], w.z[i], w.seen) >= DOUBLED) this.remove(i);
      break;
    }
    for (let k = 0; k < SWEEP && w.high && this.left > 0; k++) {
      const i = (this.swept = (this.swept + 1) % w.high);
      const away = dist(w.x[i] - eye.x, w.z[i] - eye.z);
      if (state[i] && w.seen[i] < 2 && away > KNOWN) this.recast(i, false, away > AROUND ? DOUBLED : 1);
    }
    const many = this.alive > goal * 1.02;
    for (let k = 0; k < (many ? 12 : 5) && w.high; k++) {
      const i = rng.int(w.high);
      if (!state[i]) continue;
      const s = cell[i];
      if (!inView[s] || (state[i] === State.leave && !w.seen[i])) {
        if (many || state[i] === State.leave || here[s] > wanted[s] * 1.5 + 1) this.remove(i);
      } else if (many && state[i] === State.walk) {
        const door = world!.doorsAt.get(street!.nodes[s]!)?.[0];
        if (!door || dist(door.x - eye.x, door.z - eye.z) < CALM) continue;
        state[i] = State.leave;
        this.timer[i] = 0;
        this.lead[i] = -1;
        this.tx[i] = door.x - door.dx * 0.1;
        this.tz[i] = door.z - door.dz * 0.1;
      }
    }
  }

  private steer(i: number, dt: number, time: number, eye: Point, player: Looker | null, rain: number): void {
    const { state, cell, walkers: w, lead, tx, tz, vx, vz, heading, timer, post, rng, head, next, px, pz, size, loads, ground, feltX, feltZ, marks } = this;
    const street = this.street!;
    const { link, nx, nz, off, keep, footway, way } = street;
    let x = w.x[i];
    let z = w.z[i];
    let s = cell[i];
    for (let e = s * 4; e < s * 4 + 4; e++) {
      if (link[e] < 0 || x * nx[e] + z * nz[e] <= off[e]) continue;
      const from = s;
      s = cell[i] = link[e];
      if (state[i] === State.walk && lead[i] < 0 && !(this.guides[i] ? this.gather(i, s, player) : this.stop(i, s, rain, player))) this.choose(i, from);
      break;
    }
    const away = dist(x - eye.x, z - eye.z);
    this.heed[i] = away < (this.coupled[i] || this.guides[i] ? HANDS : CLOSE) ? 1 : away < REMOTE ? 3 : away < DISTANT || this.slow ? 7 : 15;
    // Kerbs and camber, where one can tell.
    if (away < 60) {
      if (dist(x - feltX[i], z - feltZ[i]) > Math.min(PACE, away * STEP)) {
        ground[i] = DECK_Y + this.world!.rise(street.nodes[s], x, z);
        feltX[i] = x;
        feltZ[i] = z;
      }
      w.y[i] += (ground[i] - w.y[i]) * 0.5;
    }

    const load = this.load[i];
    if (state[i] === State.stand) {
      this.idle(i, dt, time, player, rain);
      if (state[i] === State.stand && this.carts.some((c) => inWay(c, x, z) && c.passes?.(x, z) !== false)) this.stroll(i);
      if (state[i] === State.stand) return;
    }

    let want = this.pace[i] * (1 + rain * 0.18);
    w.clasp[i] = Math.max(0, w.clasp[i] - Math.min(dt, 0.04) * 1.5);
    const guide = lead[i];
    let [pullX, pullZ, gone] = [0, 0, Infinity];
    const alone = guide < 0 && !this.guides[i];
    if (guide >= 0) {
      if (state[guide] !== State.walk || lead[guide] >= 0) {
        lead[i] = -1;
        this.choose(i, -1);
      } else {
        const [sin, cos] = [Math.sin(w.yaw[guide]), Math.cos(w.yaw[guide])];
        // They drift about their place, and look at each other now and then.
        const roams = this.coupled[i] ? 0.1 : 1;
        const back = this.back[i] + 0.22 * roams * Math.sin(time * 0.31 + i * 1.9);
        const right = this.right[i] + 0.1 * roams * Math.sin(time * 0.23 + i * 2.7);
        tx[i] = w.x[guide] - cos * right - sin * back + sin * 0.6;
        tz[i] = w.z[guide] + sin * right - cos * back + cos * 0.6;
        if (this.coupled[i]) {
          pullX = tx[i] - sin * 0.6 - x;
          pullZ = tz[i] - cos * 0.6 - z;
          gone = dist(pullX, pullZ);
          const held = gone < (w.clasp[i] > 0.5 ? REACH * 1.6 : REACH) && w.reaches(i) && w.reaches(guide);
          w.clasp[guide] = w.clasp[i] = held ? Math.min(1, w.clasp[i] + dt * 6) : Math.max(0, w.clasp[i] - dt * 4);
        }
        const chat = Math.sin(time * 0.4 + guide * 2.1);
        const off = wrap(Math.atan2(w.x[guide] - x, w.z[guide] - z) - w.yaw[i]);
        w.glance[i] += ((chat > 0.2 && Math.abs(off) < 2.2 ? Math.max(-0.9, Math.min(0.9, off)) : 0) - w.glance[i]) * damp(dt, 4);
        w.nod[i] += ((chat > 0.2 ? 0 : -0.2) - w.nod[i]) * damp(dt, 3);
        if (this.back[i] < 0.5) w.glance[guide] += ((chat < 0.1 ? -Math.sign(right) * 0.75 : 0) - w.glance[guide]) * damp(dt, 4);
      }
    }
    let ux = tx[i] - x;
    let uz = tz[i] - z;
    const left = dist(ux, uz);
    // Lost them.
    if (lead[i] >= 0 && (left > 5 || load)) lead[i] = -1;
    if (lead[i] >= 0) want = Math.min(want * 1.35, w.speed[guide] + (ux * Math.sin(w.yaw[guide]) + uz * Math.cos(w.yaw[guide]) - 0.6) * 1.2);
    else if (state[i] === State.walk) {
      if (left < 0.45) this.choose(i, this.came[i]);
    } else {
      want = Math.min(want, 0.25 + left);
      if (left < 0.14) {
        if (state[i] === State.leave) return this.remove(i);
        this.arrive(i);
        vx[i] = vz[i] = w.speed[i] = 0;
        return;
      }
    }
    if (left > 1e-3) {
      ux /= left;
      uz /= left;
    }
    // Round what stands there.
    const via = this.via[lead[i] >= 0 ? guide : i];
    if (w.seen[i] && state[i] === State.walk && via >> 2 === s) {
      street.pass(s, x, z, ux, uz, 1);
      if (way.x || way.z) {
        const round = footway.round(via, x, z);
        if (round) [ux, uz] = [footway.to.x, footway.to.z];
        else if (round === false && lead[i] < 0) this.choose(i, link[via]);
      }
    }
    // Turn first, then go.
    if (ux * Math.sin(w.yaw[i]) + uz * Math.cos(w.yaw[i]) < 0.3) want *= 0.4;

    // Others: aside in good time, slower behind somebody slow, apart when too close. What somebody pushes has to get past them.
    const [lx, lz] = [Math.sin(w.yaw[i]) * load, Math.cos(w.yaw[i]) * load];
    const covered = w.open[i]! > 0.5;
    let aside = 0;
    let push = 0;
    let shove = 0;
    const [cx, cz] = [Math.floor(x + lx + ux * 0.6) + HALF, Math.floor(z + lz + uz * 0.6) + HALF];
    for (let b = cz - 1; b <= cz + 1; b++)
      for (let a = cx - 1; a <= cx + 1; a++)
        for (let j = head[b * SIDE + a]!; j >= 0; j = next[j]!) {
          const who = j < loads ? j : (j - loads) >> 1;
          if (who === i) continue;
          const ox = px[j]! - x - lx;
          const oz = pz[j]! - z - lz;
          const d2 = ox * ox + oz * oz;
          if (d2 > AHEAD * AHEAD) continue;
          const near = who < size && lead[who] !== i && who !== guide && (covered || w.open[who]! > 0.5) ? TOUCH + (covered && w.open[who]! > 0.5 ? CANOPIES : CANOPY) : TOUCH;
          if (d2 < near * near) {
            const d = Math.sqrt(d2) + 1e-3;
            push -= (ox / d) * (near - d) * SHOVE;
            shove -= (oz / d) * (near - d) * SHOVE;
            if (d < BODY) {
              // Who stands there or pushes something does not give way, until somebody gets no further because of them.
              const stands = who < size && state[who] === State.stand;
              if (stands && this.held[i] > PRESSED && !this.poses(who)) timer[who] = 0;
              const k = (Math.min(BODY - d, dt * PARTS) / d) * (stands || (who < size && this.load[who]) ? 1 : 0.5);
              x -= ox * k;
              z -= oz * k;
            }
          }
          const ahead = ox * ux + oz * uz;
          if (ahead < 0.05) continue;
          const beside = oz * ux - ox * uz;
          const gap = WIDTH - Math.abs(beside);
          if (gap <= 0 || (who < size && (lead[who] === i || who === guide))) continue;
          const urgent = 1 - ahead / AHEAD;
          // Not between the two of a scene.
          const pair = who < size && post[who]! >= 0 && marks.includes(post[who]!);
          const side = pair ? ((street.posts[marks[0]]!.z + street.posts[marks[1]]!.z) / 2 - z - lz) * ux - ((street.posts[marks[0]]!.x + street.posts[marks[1]]!.x) / 2 - x - lx) * uz : beside;
          aside += (side > 0.06 ? -1 : side < -0.06 ? 1 : -1) * urgent * gap * 3;
          if (ahead < STRIDE + 0.4 && gap > 0.3) want = Math.min(want, Math.max(0.12, (who < size ? (vx[who]! * ux + vz[who]! * uz) * 0.95 : 0.3) + (ahead - STRIDE) * 0.9));
        }
    if (player && Math.abs(player.y - w.y[i]) < 2) {
      const ox = player.x - x;
      const oz = player.z - z;
      const d = dist(ox, oz) + 1e-3;
      if (d < YIELD) {
        const ahead = (ox * ux + oz * uz) / d;
        const beside = oz * ux - ox * uz;
        const along = -(ox * player.dx + oz * player.dz);
        const clear = this.berth(i, along / d);
        if (ahead > 0 && Math.abs(beside) < clear + 0.2) aside += (beside > 0 ? -1 : 1) * (1.1 - d / YIELD) * 1.5;
        if (d < clear) {
          push -= (ox / d) * (clear - d) * GIVES;
          shove -= (oz / d) * (clear - d) * GIVES;
          want *= 0.7;
        }
      }
      if (d < LONGEST + EARLY) {
        const [sx, sz] = this.aside(-ox, -oz, ux, uz, covered ? SPAN : BULK);
        // Whoever gets no further goes through after all.
        const k = Math.max(0, 1 - timer[i] * 0.3);
        push += sx * k;
        shove += sz * k;
      }
      if (d < SHY) this.avert(i, Math.atan2(ox, oz), dt);
      else if (alone) this.wander(i, time, dt);
    } else if (alone) this.wander(i, time, dt);
    aside = Math.max(-0.75, Math.min(0.75, aside));
    w.wx[i] = ux * want;
    w.wz[i] = uz * want;
    w.left[i] = state[i] === State.seek && left < 1 ? left : -1;
    let gx = ux * want - uz * aside + push;
    let gz = uz * want + ux * aside + shove;
    // Couples go round others as one.
    if (gone < 1.2) {
      gx = vx[guide] + pullX * 3 + push;
      gz = vz[guide] + pullZ * 3 + shove;
    }

    // Out of the way of whatever comes on wheels, a couple to the same side.
    for (const c of this.carts) {
      const deep = inWay(c, x, z);
      if (!deep) continue;
      const j = this.coupled[i] ? guide : i;
      const k = deep * 5 * ((w.x[j]! - c.x) * c.dz < (w.z[j]! - c.z) * c.dx ? -1 : 1);
      gx += c.dz * k;
      gz -= c.dx * k;
    }

    // Things in the way, then walls and the water's edge, before what somebody pushes, and before them, but for a wall they are about to lean on.
    const leans = state[i] === State.seek && left < NEAR_WALL && street.posts[post[i]]!.pose === Pose.lean;
    for (let k = load ? 0 : 1; k < 2; k++) {
      let far = 0;
      const [ax, az] = k ? [0, 0] : [lx, lz];
      let c = s;
      if (!k) for (let e = s * 4; e < s * 4 + 4; e++) if (link[e] >= 0 && street.beyond(e, x + ax, z + az) > 0) c = link[e];
      street.pass(c, x + ax, z + az, ux, uz, want);
      gx += way.x;
      gz += way.z;
      if (state[i] !== State.leave && !leans)
        for (let e = c * 4; e < c * 4 + 4; e++) {
          if (link[e] >= 0) continue;
          const deep = street.beyond(e, x + ax, z + az) + keep[e]! + 0.24;
          if (deep <= 0) continue;
          far = Math.max(far, deep);
          const into = Math.max(0, gx * nx[e]! + gz * nz[e]!);
          gx -= nx[e]! * (into + deep * 3);
          gz -= nz[e]! * (into + deep * 3);
          if (deep > 0.14) {
            const out = Math.min(deep - 0.14, Math.min(dt, 0.04) * FROM_WALL);
            x -= nx[e]! * out;
            z -= nz[e]! * out;
          }
        }
      // Whoever leant on the wall just walks off.
      const place = state[i] === State.leave || leans || far > BY_WALL ? -1 : footway.from(x + ax, z + az);
      if (place < 0) continue;
      const ox = footway.x(place) - x - ax;
      const oz = footway.z(place) - z - az;
      const d = dist(ox, oz);
      const into = Math.max(0, -gx * ox - gz * oz) / d;
      const out = footway.out(d, Math.min(dt, 0.1));
      gx += (ox / d) * into;
      gz += (oz / d) * into;
      x += (ox / d) * out;
      z += (oz / d) * out;
    }
    w.x[i] = x;
    w.z[i] = z;
    const fastest = this.pace[i] * 1.5 + 0.2;
    const v = dist(gx, gz);
    if (v > fastest) {
      gx *= fastest / v;
      gz *= fastest / v;
    }
    const ease = 1 - Math.exp(-dt * 5);
    vx[i] += (gx - vx[i]) * ease;
    vz[i] += (gz - vz[i]) * ease;
    const speed = dist(vx[i], vz[i]);
    w.speed[i] = speed;
    // Faces where they want to go more than where they are pushed.
    if (gone < 0.5) heading[i] = heading[guide];
    else if (speed > 0.25) heading[i] = Math.atan2(vx[i] + ux * 0.8, vz[i] + uz * 0.8);
    // Whoever squeezes past takes a moment to do so.
    timer[i] = speed > 0.3 && state[i] !== State.leave ? Math.max(0, timer[i] - dt * 0.6) : timer[i] + dt;
    // Stuck in a corner, or before the player: go somewhere else.
    const shy = !!player && away < BEFORE_THEM;
    this.held[i] += dt;
    if (left < this.nearest[i] - 0.4) {
      this.nearest[i] = left;
      this.held[i] = 0;
    }
    if ((timer[i] > (shy && !this.comes(i) ? HESITANT : 4) || this.held[i] > 8) && state[i] === State.walk && lead[i] < 0) {
      timer[i] = 0;
      this.goal[i] = rng.int(GOALS);
      this.choose(i, shy || this.via[i] < 0 ? -1 : link[this.via[i]], shy);
    } else if (timer[i] > 6 && state[i] === State.seek && post[i] >= 0) this.stroll(i);
    // Others are in the doorway: through between them, or on down the street.
    else if (timer[i] > 8 && state[i] === State.leave) {
      if (left < 1.5) this.remove(i);
      else this.stroll(i);
    }
  }

  /** Metres before a cart to the first who is still in its way, `reach` at most. */
  room(cart: Cart, reach: number): number {
    const { head, next, px, pz } = this;
    const { x, z, dx, dz, half } = cart;
    let free = reach;
    const [ax, az, bx, bz] = [Math.min(x, x + dx * reach), Math.min(z, z + dz * reach), Math.max(x, x + dx * reach), Math.max(z, z + dz * reach)].map((v) => Math.max(1, Math.min(SIDE - 2, Math.floor(v) + HALF)));
    for (let b = az - 1; b <= bz + 1; b++)
      for (let a = ax - 1; a <= bx + 1; a++)
        for (let j = head[b * SIDE + a]!; j >= 0; j = next[j]!) {
          const [ox, oz] = [px[j]! - x, pz[j]! - z];
          const along = ox * dx + oz * dz;
          if (along > 0.3 && along < free + 0.8 && Math.abs(ox * dz - oz * dx) < half + 0.28) free = Math.max(0, along - 0.8);
        }
    return free;
  }

  /** How many stay where they are about a place, from somebody on. */
  still(x: number, z: number, reach = 0.9, from = 0): number {
    const { head, next, px, pz, state, size, loads } = this;
    let n = 0;
    const [a0, b0] = [Math.floor(x) + HALF, Math.floor(z) + HALF];
    if (Math.min(a0, b0) < 1 || Math.max(a0, b0) > SIDE - 2) return 0;
    for (let b = b0 - 1; b <= b0 + 1; b++)
      for (let a = a0 - 1; a <= a0 + 1; a++)
        for (let j = head[b * SIDE + a]!; j >= 0; j = next[j]!) if (j >= from && (j < size ? state[j] === State.stand : j < loads) && dist(px[j]! - x, pz[j]! - z) < reach) n++;
    return n;
  }

  /** Just came into a cell: stay a while if there is a place, though never in front of the player. */
  private stop(i: number, s: number, rain: number, player: Looker | null): boolean {
    const { street, rng, taken } = this;
    if (this.standing > this.alive * STANDING || this.rests[s]! >= this.here[s]! * RESTING || !rng.chance(0.3 - rain * 0.12) || !this.tailor.stops(i)) return false;
    const places = street!.postsAt[s]!;
    if (!places.length) return false;
    const p = places[rng.int(places.length)]!;
    const at = street!.posts[p]!;
    // Friends wait for each other; nobody chats alone.
    if (taken[p] || this.wet(i, p, rain) || !this.reachable(p) || (at.mates.length && !at.mates.some((q) => taken[q])) || (player && !this.welcome(p, player)) || this.still(at.x, at.z, BODY, this.size)) return false;
    this.take(i, p);
    return true;
  }

  /** Whether somebody may stop there without being in the picture's way or staring into it. */
  private welcome(p: number, player: Looker): boolean {
    const { x, z, yaw } = this.street!.posts[p]!;
    const [ox, oz] = [x - player.x, z - player.z];
    const d = dist(ox, oz);
    const stares = -(Math.sin(yaw) * ox + Math.cos(yaw) * oz) / d;
    if (this.dark && stares < -0.2) return d > 2.2 && !this.within(ox, oz, SPAN);
    return d > 4 && !this.central(ox, oz, player) && (d > SHY || stares < 0.85);
  }

  /** Those who walk together stop for a chat where there is a ring for them. */
  private gather(i: number, s: number, player: Looker | null): boolean {
    const { street, taken, lead, rng, walkers: w } = this;
    if (this.rests[s]! >= this.here[s]! * RESTING || !rng.chance(0.45)) return false;
    const { posts, postsAt } = street!;
    const first = postsAt[s]!.find((p) => posts[p]!.mates[0] === p && posts[p]!.mates.length > this.guides[i]! && !posts[p]!.mates.some((q) => taken[q]));
    if (first === undefined || (player && !posts[first]!.mates.every((p) => this.welcome(p, player)))) return false;
    const { mates } = posts[first]!;
    let k = 0;
    for (let j = 0; j < w.high && k < mates.length - 1; j++) if (lead[j] === i && this.state[j] === State.walk) this.join(j, mates[++k]!);
    if (!k) return false;
    this.join(i, first);
    return true;
  }

  private join(i: number, p: number): void {
    this.lead[i] = -1;
    this.guides[i] = 0;
    this.take(i, p);
  }

  /** Whether somebody would rather not stand there in this rain. */
  private wet(i: number, p: number, rain: number): boolean {
    return rain > 0.1 && this.walkers.open[i]! < 0.5 && !this.walkers.gaits[i]!.coat && this.street!.posts[p]!.pose !== Pose.lean;
  }

  private idle(i: number, dt: number, time: number, player: Looker | null, rain: number): void {
    const { walkers: w, street, timer, heading, rng, taken } = this;
    const at = street!.posts[this.post[i]]!;
    this.vx[i] = this.vz[i] = w.speed[i] = w.wx[i] = w.wz[i] = 0;
    // A scene goes on for as long as it is looked at.
    const scene = this.poses(i);
    timer[i] -= scene ? (this.plays ? 0 : dt * 12) : this.wet(i, this.post[i]!, rain) ? dt * 12 : dt;
    // The queue moves up.
    if (at.pose === Pose.queue && at.next >= 0 && !taken[at.next] && rng.chance(0.4)) {
      this.quit(i);
      this.take(i, at.next);
      return;
    }
    if (player && this.close.includes(this.post[i]!) && dist(player.x - w.x[i]!, player.z - w.z[i]!) < PRIVATE) return this.stroll(i);
    // Settle on the mark: some have a wall behind them.
    w.x[i] += (at.x - w.x[i]!) * damp(dt, 2);
    w.z[i] += (at.z - w.z[i]!) * damp(dt, 2);
    this.look(i, time, true);
    let { glance, nod } = this.gaze;
    let talk = 0;
    if (at.mates.length > 1) {
      // One speaks at a time, and the others look at them.
      const { mates } = at;
      const round = Math.floor(time / 4.3 + mates[0]! * 0.37);
      const who = mates[(round * 7 + (round >> 2)) % mates.length]!;
      // Listeners nod.
      nod = 0.05 * Math.sin(time * 6 + i) * (Math.sin(time * 0.9 + i * 2.4) > 0.6 ? 1 : 0);
      talk = who === this.post[i] && taken[mates[(mates.indexOf(who) + 1) % mates.length]!] ? 1 : 0;
      const to = street!.posts[talk ? mates[(mates.indexOf(who) + 1 + (round % 2)) % mates.length]! : who]!;
      // Whoever is looked at keeps their face to the light.
      if (to !== at) glance = wrap(Math.atan2(to.x - w.x[i]!, to.z - w.z[i]!) - w.yaw[i]!) * (at.pose === Pose.host ? OPENED : 1);
    }
    w.talk[i] += (talk - w.talk[i]!) * damp(dt, 3);
    if (player && Math.abs(player.y - w.y[i]) < 2) {
      const ox = player.x - w.x[i];
      const oz = player.z - w.z[i];
      const d = dist(ox, oz) + 1e-3;
      const along = -(ox * player.dx + oz * player.dz);
      if (d < CLEAR) {
        // Make room, and stay there.
        const k = Math.min(STEPS, (CLEAR - d) * GIVES) * dt;
        w.x[i] -= (ox / d) * k;
        w.z[i] -= (oz / d) * k;
      }
      // In the way of the view: soon gone.
      if (!scene && d < NEAR && along > 0 && Math.abs(oz * player.dx - ox * player.dz) < OPEN) timer[i] -= dt * 12;
    }
    w.glance[i] += (Math.max(-1, Math.min(1, glance)) - w.glance[i]) * damp(dt, 3);
    w.nod[i] += (nod - w.nod[i]) * damp(dt, 3);
    heading[i] = at.yaw;
    // Left alone by the others.
    if (at.mates.length && !at.mates.some((q) => q !== this.post[i] && taken[q])) timer[i] -= dt * 6;
    if (timer[i] <= 0 && (at.pose !== Pose.queue || at.next < 0 || timer[i] < -30)) this.stroll(i);
  }

  /** Where somebody by themselves looks for the next few seconds. */
  private readonly gaze = { glance: 0, nod: 0 };
  private look(i: number, time: number, rests: boolean): void {
    const { walkers: w, gaze } = this;
    const t = time * (0.16 + (i % 7) * 0.012) + i * 0.618;
    const [turn, f] = [Math.floor(t), t % 1];
    const pick = (Math.sin(turn * 127.1 + i * 311.7) * 43758.5) % 1;
    const chance = Math.abs(pick);
    const side = pick < 0 ? -1 : 1;
    const much = (chance * 97) % 1;
    const up = w.open[i]! > 0.5 ? 0.12 : 0.24 + much * 0.24;
    if (w.rapt[i]! & (rests ? 2 : 1)) {
      // Up from the phone or the noodles now and then.
      [gaze.glance, gaze.nod] = chance < 0.22 ? [side * much * 0.7, 0.3] : [0, 0];
    } else if (rests) {
      // Down; at a sign or a screen; after somebody who walks past; ahead.
      if (chance < 0.28) [gaze.glance, gaze.nod] = [side * much * 0.35, -0.3 - much * 0.2];
      else if (chance < 0.5) [gaze.glance, gaze.nod] = [side * (0.2 + much * 0.6), up];
      else if (chance < 0.85) [gaze.glance, gaze.nod] = [side * (f * 1.7 - 0.85), -0.05];
      else [gaze.glance, gaze.nod] = [side * 0.15, 0];
      // The way one's feet point; at the street before them; at a sign; at the shops to either side.
    } else if (chance < 0.3) [gaze.glance, gaze.nod] = [0, -0.06];
    else if (chance < 0.58) [gaze.glance, gaze.nod] = [side * much * 0.2, -0.24 - much * 0.16];
    else if (chance < 0.74) [gaze.glance, gaze.nod] = [side * (0.15 + much * 0.5), up];
    else [gaze.glance, gaze.nod] = [side * (0.5 + much * 0.55), -0.04];
  }

  /** Looks about on the way. */
  private wander(i: number, time: number, dt: number): void {
    const { walkers: w, gaze } = this;
    this.look(i, time, false);
    w.glance[i] += (gaze.glance - w.glance[i]) * damp(dt, 3);
    w.nod[i] += (gaze.nod - w.nod[i]) * damp(dt, 3);
  }

  /** Face turned from the player, to the shops on their own side, or down. */
  private avert(i: number, towards: number, dt: number): void {
    const { walkers: w } = this;
    const off = wrap(towards - w.yaw[i]);
    const look = Math.abs(off) > 1.9 ? 0 : -(Math.sign(off) || 1) * (0.35 + (i % 4) * 0.12);
    w.glance[i] += (look - w.glance[i]) * damp(dt, 3);
    w.nod[i] += (-0.12 - (i % 4) * 0.07 - w.nod[i]) * damp(dt, 3);
  }
}
