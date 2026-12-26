import { wrap } from './motion';
import type { Walkmesh } from './walkmesh';
import { dist } from './world';

/** Seconds of a step of the simulation: people are drawn between two of them. */
export const TICK = 1 / 20;

/** What somebody is doing: `walk` along their way, `wait` until it is free, `turn` on the spot, `reach` a place a step away, `stand`, `follow` somebody, or be moved by somebody else. */
export const Step = { none: 0, walk: 1, wait: 2, turn: 3, reach: 4, stand: 5, follow: 6, other: 7 } as const;

/** Metres between two stations of a way, and how many are kept of it; some of them lie behind. */
export const STATION = 0.75;
export const KEPT = 32;
const MASK = KEPT - 1;
export const BEHIND = 4;
/** Stations looked ahead, and ticks between two looks. */
const AHEAD = 12;
const EVERY = 3;
/** Lines beside a way that are weighed, metres between two, and how many of them one may cross from station to station. */
const LINES = 17;
const MIDDLE = LINES >> 1;
const LINE = 0.25;
const SLANT = 3;
/** What a line costs: per square metre off the way, to the right of it, per metre from the last choice, next to a wall, and per line crossed. */
const STRAYS = 0.12;
const KEEP_LEFT = 0.08;
const WAVERS = 0.3;
const BRUSHES = 0.8;
const BENDS = 0.22;
/** What it costs to touch somebody, and to come close, and how much of that is left for whoever will only be there in so many seconds. */
const TOUCHES = 12;
/** Room between two that they pass through at worst, metres, and how much less than they like that is still no touch. */
const NARROW = 0.38;
const BRUSH = 0.14;
const CLOSE = 1.6;
const DOUBT = 0.3;
/** Metres from a wall that are comfortable. */
const WALL = 0.35;
/** Share of a new choice that is taken up at once. */
const HEEDS = 0.45;
/** Seconds between two places where somebody will be, and how many are told. */
const GAP = 0.6;
const SPANS = 11;
/** Metres from which others matter, and how many of them. */
const REGARD = 8;
const MOST = 48;
/** Squares of the map of who is where, metres, from the middle to its edge. */
const SQUARE = 4;
const HALF = 40;
const SIDE = HALF * 2;
const square = (v: number): number => Math.max(0, Math.min(SIDE - 1, Math.floor(v / SQUARE) + HALF));
/** Metres per second squared: setting off and slowing down, for a place where one stops, and in an emergency. */
const EASY = 1.4;
const STOPS = 1.1;
const HARD = 3;
/** Radians per second at a walk and slower than that, and per second squared. */
const TURNS = [1.6, 2.5] as const;
const WALKS = 0.8;
const EASES = 9;
/** Share of their speed at which people go sideways, and metres per second at which they come back to where there is room to walk. */
const SIDLES = 0.36;
const BACK_IN = 0.5;
/** Nobody walks slower than the first of these: they stand, until they may go as fast as the second, metres per second. */
const CRAWL = 0.5;
const OFFSET = 0.62;
/** Turning on the spot: from so many radians, seconds that it takes besides, radians per second, and the share of it after which they set off. */
const FACES = 1;
const SHIFTS = 0.35;
const PIVOTS = 2;
const SETS_OFF = 0.85;
/** Whoever stood for so long on their way looks for another moment, seconds, and how long that is. */
const HELD = 0.3;
const WAITS = [0.5, 2] as const;
/** So many waits in one place are enough; that many stations further on all is forgotten. */
const ENOUGH = 2;
const FURTHER = 3;
/** Metres from their place at which those who follow stand while whoever leads does. */
const CLUSTER = 1.1;
/** Metres before the end of a way from which people come to a stop. */
const LAST = 1;
/** Shoulders of two who pass turn in so far, metres, those of friends further; from that much further apart they still lean aside, metres and metres per second. */
const TURN_IN = 0.1;
const FRIENDS = 0.2;
const SHY = 0.35;
const LEANS = 0.3;
/** Seconds before they would touch somebody at which people slow down: for whoever stands, and for whoever walks and gives way as well. */
const HEADWAY = 0.5;
const SHARED = 0.3;
/** Whoever is held up looks in these directions, radians from where they want to go, for so many metres of room, and goes there for as many seconds at that pace. */
const VEERS = [0.5, -0.5, 0.9, -0.9, 1.3, -1.3, 1.7, -1.7] as const;
const GOES_ROUND = 0.6;
const ROUND = 0.6;
const EDGES = 0.8;
/** Metres per second at which two who are too close move apart. */
const PARTS = 0.35;
/** Metres from the room to walk from where somebody finds back. */
const OUTSIDE = 0.8;
/** Metres in which bodies are looked for. */
const NIGH = 1.7;
/** Whoever is nearer to the camera than this, or in a street that it could see and no further than the second, keeps clear of everybody; the last is what that is worth once it has begun. */
const AT_HAND = 16;
export const WATCHED = 44;
const LONGER = 6;
/** Those further away than that move in longer steps. */
const REMOTE = 80;

/**
 * Bodies on their feet: each goes along a way of its own, past others whose ways it knows, gives way to whoever is close, and
 * turns, sets off and stops no faster than a person does. Flat arrays, a row each.
 */
export class Strides {
  readonly mode: Uint8Array;
  readonly x: Float32Array;
  readonly z: Float32Array;
  readonly yaw: Float32Array;
  readonly vx: Float32Array;
  readonly vz: Float32Array;
  readonly speed: Float32Array;
  /** The same as they would like it. */
  readonly wx: Float32Array;
  readonly wz: Float32Array;
  /** Metres until they stand, or -1. */
  readonly left: Float32Array;
  /** Metres per second they like. */
  readonly pace: Float32Array;
  /** Half as wide as they are, and how much more room others leave them. */
  readonly half: Float32Array;
  readonly room: Float32Array;
  /** Metres to the middle of what they push before them, or 0. */
  readonly nose: Float32Array;
  /** Which way they face once they stand, or NaN. */
  readonly face: Float32Array;
  /** Whom they follow, or -1; how far to the right and behind; and metres from there. */
  readonly lead: Int32Array;
  readonly right: Float32Array;
  readonly back: Float32Array;
  readonly gone: Float32Array;
  /** Hand in hand. */
  readonly coupled: Uint8Array;
  /** Room that whoever follows takes beside whoever leads: to the left and to the right. */
  readonly beside: readonly [Float32Array, Float32Array];
  /** Goes to a place close by without turning. */
  readonly sidles: Uint8Array;
  /** No way on, however long they wait. */
  readonly stuck: Uint8Array;
  /** How much faster than they like everybody walks. */
  haste = 1;
  /** Ways: stations by turns, how far off them their owner goes, and what is free on both sides. */
  readonly bx: Float32Array;
  readonly bz: Float32Array;
  readonly side: Float32Array;
  readonly low: Float32Array;
  readonly high: Float32Array;
  /** Stations passed, the first that is kept, the last, and whether the way ends there. */
  readonly done: Float64Array;
  readonly first: Int32Array;
  readonly last: Int32Array;
  readonly ends: Uint8Array;
  /** Ticks so far. */
  count = 0;
  /** What `locate` found. */
  readonly at = { x: 0, z: 0, tx: 0, tz: 1, long: STATION, side: 0 };
  /** Who is where: the first row in each square, and the next in the same one. */
  readonly head = new Int32Array(SIDE * SIDE).fill(-1);
  readonly next: Int32Array;

  private readonly spin: Float32Array;
  private readonly drift: Float32Array;
  /** Metres to where somebody stands in their way, whichever way they take. */
  private readonly shut: Float32Array;
  private readonly jam: Float32Array;
  private readonly until: Float32Array;
  private readonly tries: Uint8Array;
  private readonly tried: Float64Array;
  private readonly pivot: Float32Array;
  private readonly after: Uint8Array;
  /** The direction in which they go round somebody, and until when. */
  private readonly veer: Float32Array;
  private readonly veers: Float32Array;
  private readonly markX: Float32Array;
  private readonly markZ: Float32Array;
  private readonly fits: Float32Array;
  private readonly cx: Float32Array;
  private readonly cz: Float32Array;
  /** Metres outside of the room to walk. */
  private readonly out: Float32Array;
  private readonly fromX: Float32Array;
  private readonly fromZ: Float32Array;
  private readonly fromYaw: Float32Array;
  /** Ticks between two steps, less one; and when the last one was, and the next one is. */
  private readonly rate: Uint8Array;
  private readonly begun: Int32Array;
  private readonly over: Int32Array;
  private readonly soonX: Float32Array;
  private readonly soonZ: Float32Array;
  private readonly told: Int32Array;
  private readonly cost = new Float32Array(AHEAD * LINES);
  private readonly sums = new Float32Array(AHEAD * LINES);
  private readonly prior = new Int8Array(AHEAD * LINES);
  private readonly whose = new Int32Array(AHEAD * LINES);
  private readonly lines = new Float32Array(AHEAD + 2);
  /** Who is met: what they push reaches to there, whether they move, and what is told of whom. */
  private readonly met = new Int32Array(MOST);
  private readonly metX = new Float32Array(MOST);
  private readonly metZ = new Float32Array(MOST);
  private readonly metBy = new Int32Array(MOST);
  /** What `feel` found: how fast one may go, how far to lean to the left, and where one is pushed. */
  private free = 0;
  private lean = 0;
  private pushX = 0;
  private pushZ = 0;
  /** Whether somebody is moved with everything that this takes, or just goes along their way. */
  private readonly near: Uint8Array;

  constructor(
    readonly rows: number,
    private readonly mesh: Walkmesh,
  ) {
    const floats = (n = rows): Float32Array => new Float32Array(n);
    [this.x, this.z, this.yaw, this.vx, this.vz, this.speed, this.wx, this.wz, this.pace, this.half, this.room, this.right, this.back, this.gone] = Array.from({ length: 14 }, () => floats()) as Fourteen;
    [this.spin, this.drift, this.shut, this.jam, this.until, this.pivot, this.markX, this.markZ, this.fits, this.cx, this.cz, this.out, this.fromX, this.fromZ] = Array.from({ length: 14 }, () => floats()) as Fourteen;
    [this.bx, this.bz, this.side, this.low, this.high] = Array.from({ length: 5 }, () => floats(rows * KEPT)) as [Float32Array, Float32Array, Float32Array, Float32Array, Float32Array];
    [this.fromYaw, this.veer, this.veers] = [floats(), floats(), floats()];
    [this.soonX, this.soonZ] = [floats(rows * SPANS), floats(rows * SPANS)];
    this.beside = [floats(), floats()];
    this.left = floats().fill(-1);
    this.nose = floats();
    this.face = floats().fill(NaN);
    [this.mode, this.coupled, this.stuck, this.rate, this.ends, this.tries, this.after, this.sidles, this.near] = Array.from({ length: 9 }, () => new Uint8Array(rows)) as [Uint8Array, Uint8Array, Uint8Array, Uint8Array, Uint8Array, Uint8Array, Uint8Array, Uint8Array, Uint8Array];
    [this.first, this.last, this.begun, this.over, this.told, this.next] = Array.from({ length: 6 }, () => new Int32Array(rows)) as [Int32Array, Int32Array, Int32Array, Int32Array, Int32Array, Int32Array];
    this.lead = new Int32Array(rows).fill(-1);
    [this.done, this.tried] = [new Float64Array(rows), new Float64Array(rows)];
  }

  /** Somebody appears, and stands. */
  put(i: number, x: number, z: number, yaw: number): void {
    this.mode[i] = Step.stand;
    this.x[i] = this.fromX[i] = x;
    this.z[i] = this.fromZ[i] = z;
    this.yaw[i] = this.fromYaw[i] = this.face[i] = yaw;
    this.half[i] = 0.26;
    this.room[i] = 0.36;
    this.lead[i] = -1;
    this.begun[i] = this.over[i] = this.count;
    for (const a of [this.vx, this.vz, this.speed, this.wx, this.wz, this.spin, this.drift, this.jam, this.veers, this.coupled, this.tries, this.stuck, this.right, this.back, this.rate, this.nose, ...this.beside]) a[i] = 0;
    this.left[i] = -1;
    this.clear(i);
  }

  /** They are gone. */
  drop(i: number): void {
    this.near[i] = 0;
    this.mode[i] = Step.none;
    this.lead[i] = -1;
  }

  /** Forgets the way of somebody: a new one begins where they are. */
  clear(i: number): void {
    this.done[i] = this.first[i] = this.last[i] = this.ends[i] = 0;
    this.tried[i] = 0;
    this.told[i] = -1e6;
    this.shut[i] = Infinity;
    this.station(i, 0, this.x[i]!, this.z[i]!);
  }

  station(i: number, k: number, x: number, z: number): void {
    const p = i * KEPT + (k & MASK);
    this.bx[p] = x;
    this.bz[p] = z;
    this.side[p] = 0;
    this.low[p] = this.high[p] = NaN;
  }

  /** How closely somebody is looked at, `away` metres from the camera; `level`: on the ground that the mesh knows. Tells whether they keep clear of everybody. */
  regard(i: number, away: number, seen: boolean, inView: boolean, level = true): boolean {
    const { near, rate } = this;
    const on = level && (away < AT_HAND || (seen && away < WATCHED + (near[i] ? LONGER : 0)));
    if (on && !near[i]) this.out[i] = OUTSIDE;
    near[i] = on ? 1 : 0;
    rate[i] = on || (inView && away < REMOTE) ? 0 : inView ? 1 : seen ? 3 : 15;
    return on;
  }

  /** Whether somebody takes a step in this tick, and seconds since the last one. */
  due(i: number): boolean {
    return this.count >= this.over[i]!;
  }

  since(i: number): number {
    return (this.count - this.begun[i]!) * TICK;
  }

  /** Whether somebody stays where they are, if they turn there or not. */
  rests(i: number): boolean {
    const m = this.mode[i];
    return m === Step.stand || (m === Step.turn && this.after[i] === Step.stand);
  }

  /** Somebody whom others move is there now. */
  place(i: number, x: number, z: number, half: number, room: number): void {
    const { vx, vz } = this;
    if (this.mode[i] !== Step.other || dist(x - this.x[i]!, z - this.z[i]!) > 2) {
      this.mode[i] = Step.other;
      [this.x[i], this.z[i], vx[i], vz[i], this.lead[i]] = [x, z, 0, 0, -1];
    }
    vx[i] = vx[i]! + ((x - this.x[i]!) / TICK - vx[i]!) * 0.3;
    vz[i] = vz[i]! + ((z - this.z[i]!) / TICK - vz[i]!) * 0.3;
    [this.x[i], this.z[i], this.half[i], this.room[i], this.speed[i]] = [x, z, half, room, dist(vx[i]!, vz[i]!)];
  }

  /** Sets off along the way laid out, and turns to it first if need be. */
  go(i: number): void {
    this.stuck[i] = this.jam[i] = this.tries[i] = 0;
    this.out[i] = OUTSIDE;
    this.face[i] = NaN;
    this.locate(i, this.done[i]! + 1);
    this.off(i, Math.atan2(this.at.x - this.x[i]!, this.at.z - this.z[i]!), Step.walk);
  }

  /** Is under way already. */
  launch(i: number): void {
    const { at, lead, x, z, yaw, vx, vz, speed, pace } = this;
    const g = lead[i]!;
    this.locate(i, 1);
    yaw[i] = this.fromYaw[i] = g >= 0 ? yaw[g]! : Math.atan2(at.x - x[i]!, at.z - z[i]!);
    speed[i] = g >= 0 ? speed[g]! : pace[i]! * this.haste;
    [vx[i], vz[i], this.spin[i], this.face[i]] = [Math.sin(yaw[i]!) * speed[i]!, Math.cos(yaw[i]!) * speed[i]!, 0, NaN];
    this.mode[i] = g >= 0 ? Step.follow : Step.walk;
  }

  /** Walks along with somebody, so far to the right of them and behind. */
  join(i: number, lead: number, right: number, back: number): void {
    [this.lead[i], this.right[i], this.back[i], this.fits[i], this.face[i]] = [lead, right, back, 1, NaN];
    this.off(i, this.yaw[lead]!, Step.follow);
  }

  /** Goes straight to a place close by and stays there, facing `yaw`. `sidles`: without turning. */
  reach(i: number, x: number, z: number, yaw: number, sidles = false): void {
    [this.markX[i], this.markZ[i], this.face[i], this.sidles[i], this.mode[i], this.jam[i]] = [x, z, yaw, sidles ? 1 : 0, Step.reach, 0];
  }

  /** Slows down and stands, wherever that is. */
  halt(i: number): void {
    this.mode[i] = Step.stand;
    this.face[i] = NaN;
  }

  /** Turns on the spot. */
  look(i: number, yaw: number): void {
    this.face[i] = yaw;
    this.turn(i, yaw, Step.stand);
  }

  private off(i: number, to: number, then: number): void {
    if (this.speed[i]! < CRAWL && Math.abs(wrap(to - this.yaw[i]!)) > FACES) this.turn(i, to, then);
    else this.mode[i] = then;
  }

  private turn(i: number, to: number, then: number): void {
    this.mode[i] = Step.turn;
    this.after[i] = then;
    this.pivot[i] = wrap(to - this.yaw[i]!);
    this.until[i] = 0;
    this.vx[i] = this.vz[i] = this.speed[i] = this.drift[i] = 0;
    this.wx[i] = Math.sin(to) * (then === Step.stand ? 0 : this.pace[i]!);
    this.wz[i] = Math.cos(to) * (then === Step.stand ? 0 : this.pace[i]!);
  }

  /** Metres of the way still before somebody. */
  ahead(i: number): number {
    return (this.last[i]! - this.done[i]!) * STATION;
  }

  /** The place on a way so many stations from its start: `at` tells. */
  locate(i: number, u: number): void {
    const { bx, bz, side, at } = this;
    const k = Math.max(this.first[i]!, Math.min(this.last[i]! - 1, Math.floor(u)));
    const f = u - k;
    const a = i * KEPT + (k & MASK);
    const b = i * KEPT + ((k + 1) & MASK);
    const [dx, dz] = [bx[b]! - bx[a]!, bz[b]! - bz[a]!];
    const l = Math.sqrt(dx * dx + dz * dz) || 1e-3;
    const g = Math.max(0, Math.min(1, f));
    at.x = bx[a]! + dx * g;
    at.z = bz[a]! + dz * g;
    at.tx = dx / l;
    at.tz = dz / l;
    at.long = l;
    at.side = side[a]! + (side[b]! - side[a]!) * g;
  }

  /** Where somebody is by now, between the last tick and the next; `part` of the way from one to the other. */
  between(i: number, part: number, out: { x: number; z: number; yaw: number }): void {
    const f = Math.min(1, (this.count - this.begun[i]! - 1 + part) / Math.max(1, this.over[i]! - this.begun[i]!));
    out.x = this.fromX[i]! + (this.x[i]! - this.fromX[i]!) * f;
    out.z = this.fromZ[i]! + (this.z[i]! - this.fromZ[i]!) * f;
    out.yaw = this.fromYaw[i]! + wrap(this.yaw[i]! - this.fromYaw[i]!) * f;
  }

  /** A step of everybody. */
  tick(): void {
    const { mode, near, count, rate, rows, over, begun } = this;
    this.sort();
    for (let i = 0; i < rows; i++) if (near[i] && (i + count) % EVERY === 0 && (mode[i] === Step.walk || mode[i] === Step.wait)) this.plan(i);
    for (let i = 0; i < rows; i++) {
      const m = mode[i];
      if (!m || m === Step.other || count < over[i]!) continue;
      this.fromX[i] = this.x[i]!;
      this.fromZ[i] = this.z[i]!;
      this.fromYaw[i] = this.yaw[i]!;
      begun[i] = count;
      over[i] = count + rate[i]! + 1 - ((i + count) & rate[i]!);
      const h = (over[i]! - count) * TICK;
      if (m !== Step.walk && m !== Step.follow) this.rest(i, h);
      else if (!near[i]) this.glide(i, h);
      else {
        if (m === Step.walk) this.pursue(i);
        else this.accompany(i);
        if (mode[i] === m) this.move(i);
      }
    }
    this.count++;
  }

  /** Sorts everybody into squares. */
  private sort(): void {
    const { head, next, x, z, mode, rows } = this;
    head.fill(-1);
    for (let i = 0; i < rows; i++) {
      if (!mode[i]) continue;
      const [a, b] = [Math.floor(x[i]! / SQUARE) + HALF, Math.floor(z[i]! / SQUARE) + HALF];
      if (a < 0 || b < 0 || a >= SIDE || b >= SIDE) continue;
      next[i] = head[b * SIDE + a]!;
      head[b * SIDE + a] = i;
    }
  }

  /** Calls `each` with everybody no further from a place than `reach`. */
  about(x: number, z: number, reach: number, each: (i: number, d: number) => void): void {
    const { head, next } = this;
    for (let b = square(z - reach); b <= square(z + reach); b++)
      for (let a = square(x - reach); a <= square(x + reach); a++)
        for (let j = head[b * SIDE + a]!; j >= 0; j = next[j]!) {
          const d = dist(this.x[j]! - x, this.z[j]! - z);
          if (d < reach) each(j, d);
        }
  }

  /** Lists who may be in the way of somebody soon. */
  private meet(i: number): number {
    const { head, next, x, z, yaw, vx, vz, lead, mode, nose, speed, told, count, met, metX, metZ, metBy, at } = this;
    const own = lead[i]! >= 0 ? lead[i]! : i;
    const px = x[i]!;
    const pz = z[i]!;
    this.locate(i, this.done[i]!);
    const { tx, tz } = at;
    const a0 = square(px - REGARD);
    const a1 = square(px + REGARD);
    const b1 = square(pz + REGARD);
    let n = 0;
    for (let b = square(pz - REGARD); b <= b1; b++)
      for (let a = a0; a <= a1; a++)
        for (let j = head[b * SIDE + a]!; j >= 0 && n < MOST; j = next[j]!) {
          const g = lead[j]! >= 0 ? lead[j]! : j;
          if (j === i || g === own) continue;
          const ox = x[j]! - px;
          const oz = z[j]! - pz;
          const d = ox * ox + oz * oz;
          if (d > REGARD * REGARD) continue;
          // Whoever comes from behind looks out for themselves.
          if (ox * tx + oz * tz < -0.5 && (d > 9 || vx[j]! * tx + vz[j]! * tz >= 0)) continue;
          const f = nose[j]! / 2;
          met[n] = j;
          metX[n] = x[j]! + (f && Math.sin(yaw[j]!) * f);
          metZ[n] = z[j]! + (f && Math.cos(yaw[j]!) * f);
          metBy[n++] = mode[g] === Step.walk && count - told[g]! < 1 / TICK ? g : speed[j]! > 0.1 ? -2 : -1;
        }
    return n;
  }

  /** The best line for the next stations: past everybody where they will be by then, not far off the way, and not far off the last choice. */
  private plan(i: number): void {
    const { done, last, bx, bz, side, low, high, x, z, vx, vz, half, room, cost, sums, prior, whose, lines, met, metX, metZ, metBy, at, mode, told, soonX, soonZ, beside, count, tries, nose, shut } = this;
    const from = Math.floor(done[i]!) + 1;
    const n = Math.min(AHEAD, last[i]! - from + 1);
    shut[i] = Infinity;
    if (n < 1) return;
    const m = this.meet(i);
    const pace = this.pace[i]! * this.haste;
    const rate = Math.max(0.6, pace) / STATION;
    const wideL = beside[0][i]!;
    const wideR = beside[1][i]!;
    const wide = Math.max(wideL, wideR);
    const squeeze = tries[i] ? 0.85 : 1;
    const px = x[i]!;
    const pz = z[i]!;
    this.locate(i, done[i]!);
    const now = (px - at.x) * -at.tz + (pz - at.z) * at.tx;
    cost.fill(0);
    whose.fill(-1);
    for (let a = 0; a < n; a++) {
      const k = from + a;
      const p = i * KEPT + (k & MASK);
      const p0 = i * KEPT + ((k - 1) & MASK);
      const p1 = k < last[i]! ? i * KEPT + ((k + 1) & MASK) : p;
      const ex = bx[p1]! - bx[p0]!;
      const ez = bz[p1]! - bz[p0]!;
      const l = Math.sqrt(ex * ex + ez * ez) || 1;
      const tx = ex / l;
      const tz = ez / l;
      const qx = bx[p]!;
      const qz = bz[p]!;
      if (Number.isNaN(high[p]!)) {
        const reach = MIDDLE * LINE + 0.2;
        high[p] = Math.max(0.05, this.mesh.clear(qx, qz, qx - tz * reach, qz + tx * reach) * reach);
        low[p] = -Math.max(0.05, this.mesh.clear(qx, qz, qx + tz * reach, qz - tx * reach) * reach);
        side[p] = Math.max(low[p]!, Math.min(high[p]!, side[p0]! * 0.8));
      }
      const strays = STRAYS * (this.ends[i] ? Math.max(1, 6 - (last[i]! - k)) : 1);
      const row = a * LINES;
      const least = low[p]!;
      const most = high[p]!;
      const was = side[p]!;
      for (let j = 0; j < LINES; j++) {
        const y = (j - MIDDLE) * LINE;
        const wall = Math.min(y - wideL - least, most - y - wideR);
        const over = Math.min(y - least, most - y);
        cost[row + j] = strays * y * y + (y > 0 ? KEEP_LEFT * y : 0) + WAVERS * Math.abs(y - was) + (over < -0.02 ? 1e3 : 0) + (wall < WALL ? BRUSHES * (1 - Math.max(-0.5, wall) / WALL) : 0);
      }
      const t = (k - done[i]!) / rate;
      const v = Math.min(t, 2.5);
      for (let q = 0; q < m; q++) {
        const j = met[q]!;
        const by = metBy[q]!;
        let ox = metX[q]! - qx;
        let oz = metZ[q]! - qz;
        if (by >= 0) {
          const u = Math.min(SPANS - 1.01, (t + (count - told[by]!) * TICK) / GAP);
          const f = Math.floor(u);
          const o = by * SPANS + f;
          ox += soonX[o]! + (soonX[o + 1]! - soonX[o]!) * (u - f) - x[by]!;
          oz += soonZ[o]! + (soonZ[o + 1]! - soonZ[o]!) * (u - f) - z[by]!;
        } else if (by === -2) {
          ox += vx[j]! * v;
          oz += vz[j]! * v;
        }
        const both = half[i]! + half[j]!;
        const along = Math.max(0, Math.abs(ox * tx + oz * tz) - (by === -1 ? 0.1 : 0.6) - (nose[j]! + nose[i]!) / 2);
        const across = oz * tx - ox * tz;
        const reach = both + room[j]!;
        if (along > reach || Math.abs(across) > MIDDLE * LINE + reach + wide) continue;
        // Whoever is closer already may stay that close.
        const near = Math.max(NARROW, Math.min(both * squeeze, dist(x[j]! - px, z[j]! - pz) - 0.04));
        const tight = Math.max(NARROW, near - BRUSH);
        const far = near + room[j]!;
        const sure = by === -1 ? 1 : 1 / (1 + t * DOUBT);
        const much = room[j]! > 0.8 ? CLOSE * 2.5 : CLOSE;
        const c0 = Math.max(0, Math.ceil((across - far - wideR) / LINE) + MIDDLE);
        const c1 = Math.min(LINES - 1, Math.floor((across + far + wideL) / LINE) + MIDDLE);
        for (let c = c0; c <= c1; c++) {
          const y = (c - MIDDLE) * LINE;
          const d0 = across < y - wideL ? y - wideL - across : across > y + wideR ? across - y - wideR : 0;
          const d = along ? Math.sqrt(d0 * d0 + along * along) : d0;
          if (d < tight) {
            cost[row + c]! += (TOUCHES + (tight - d) * 6) * sure;
            whose[row + c] = q;
          } else if (d < near) cost[row + c]! += (much + (4 * (near - d)) / BRUSH) * sure;
          else if (d < far) cost[row + c]! += much * ((far - d) / (far - near)) ** 2 * sure;
        }
      }
    }
    // Cheapest from the first station to the last.
    const lead0 = Math.max(0.3, (from - done[i]!) * STATION);
    for (let j = 0; j < LINES; j++) {
      const off = ((j - MIDDLE) * LINE - now) / LINE;
      sums[j] = cost[j]! + BENDS * off * off * (STATION / lead0) + (Math.abs(off) * LINE > lead0 + 0.25 ? 60 * Math.abs(off) : 0);
    }
    for (let a = 1; a < n; a++) {
      const row = a * LINES;
      for (let j = 0; j < LINES; j++) {
        let least = Infinity;
        let best = j;
        const c1 = Math.min(LINES - 1, j + SLANT);
        for (let c = Math.max(0, j - SLANT); c <= c1; c++) {
          const v = sums[row - LINES + c]! + BENDS * (j - c) * (j - c);
          if (v < least) {
            least = v;
            best = c;
          }
        }
        sums[row + j] = least + cost[row + j]!;
        prior[row + j] = best;
      }
    }
    let j = 0;
    const end = (n - 1) * LINES;
    for (let c = 1; c < LINES; c++) if (sums[end + c]! < sums[end + j]!) j = c;
    for (let a = n - 1; a >= 0; a--) {
      lines[a + 1] = (j - MIDDLE) * LINE;
      const q = whose[a * LINES + j]!;
      // Whoever moves will have gone by then.
      if (q >= 0 && metBy[q] === -1) shut[i] = (from + a - done[i]!) * STATION;
      if (a) j = prior[a * LINES + j]!;
    }
    lines[0] = now;
    lines[n + 1] = lines[n]!;
    for (let a = 0; a < n; a++) {
      const p = i * KEPT + ((from + a) & MASK);
      const to = (lines[a]! + 2 * lines[a + 1]! + lines[a + 2]!) / 4;
      side[p] = side[p]! + (Math.max(low[p]!, Math.min(high[p]!, to)) - side[p]!) * HEEDS;
    }
    const dawn = i * KEPT + ((from - 1) & MASK);
    side[dawn] = side[dawn]! + (now - side[dawn]!) * HEEDS;
    // Where they will be.
    const v = mode[i] === Step.wait ? 0 : pace / STATION;
    for (let k = 0; k < SPANS; k++) {
      this.locate(i, done[i]! + v * k * GAP);
      soonX[i * SPANS + k] = at.x - at.tz * at.side;
      soonZ[i * SPANS + k] = at.z + at.tx * at.side;
    }
    told[i] = count;
  }

  /** What somebody would do now if nobody were before them. */
  private pursue(i: number): void {
    const { x, z, yaw, done, last, at, speed, jam, tries, cx, cz } = this;
    this.advance(i);
    if (this.ends[i] && last[i]! - done[i]! < 3) {
      const p = i * KEPT + (last[i]! & MASK);
      // The last place may be where nobody walks: in a door, by a wall.
      if (dist(this.bx[p]! - x[i]!, this.bz[p]! - z[i]!) < LAST || last[i]! - done[i]! < 1) {
        this.reach(i, this.bx[p]!, this.bz[p]!, this.face[i]!);
        return;
      }
    }
    if (tries[i] && done[i]! > this.tried[i]! + FURTHER) tries[i] = 0;
    // Held up for a while: they wait, and look for another way.
    if (speed[i]! < 0.05 && jam[i]! > HELD) {
      if (!tries[i]!) this.tried[i] = done[i]!;
      this.wait(i);
      return;
    }
    const pace = this.pace[i]! * this.haste;
    this.locate(i, done[i]! + (0.75 + 0.55 * speed[i]!) / STATION);
    const dx = at.x - at.tz * at.side - x[i]!;
    const dz = at.z + at.tx * at.side - z[i]!;
    const l = dist(dx, dz) || 1;
    // Where nothing more is laid out they stand.
    const left = (last[i]! - done[i]!) * STATION;
    const want = left > 0.3 ? pace : 0;
    this.wx[i] = (dx / l) * pace;
    this.wz[i] = (dz / l) * pace;
    cx[i] = (dx / l) * want;
    cz[i] = (dz / l) * want;
    if (speed[i]! < 0.05 && Math.abs(wrap(Math.atan2(dx, dz) - yaw[i]!)) > FACES) this.off(i, Math.atan2(dx, dz), Step.walk);
  }

  private wait(i: number): void {
    this.mode[i] = Step.wait;
    this.jam[i] = 0;
    // Free as it looked, they do not get on.
    if (++this.tries[i]! > ENOUGH + 1) this.stuck[i] = 1;
    this.until[i] = this.count + (WAITS[0] + ((i * 0.618 + this.count * 0.37) % 1) * (WAITS[1] - WAITS[0]) * Math.min(1, this.tries[i]! / ENOUGH)) / TICK;
  }

  /** How far along their way somebody is. */
  private advance(i: number): void {
    const { at, done } = this;
    this.locate(i, done[i]!);
    const on = ((this.x[i]! - at.x) * at.tx + (this.z[i]! - at.z) * at.tz) / at.long;
    done[i] = Math.min(this.last[i]!, done[i]! + Math.max(0, Math.min(1, on)));
    this.first[i] = Math.max(this.first[i]!, Math.floor(done[i]!) - BEHIND, this.last[i]! - KEPT + 1);
  }

  /** Where whoever follows should be, beside or, where it is narrow, behind whoever leads: `at` tells. */
  private slot(i: number, h: number): void {
    const { lead, right, back, fits, done, low, high, at } = this;
    const g = lead[i]!;
    const narrow = 1 - fits[i]!;
    const u = Math.max(this.first[g]!, done[g]! - (back[i]! + narrow * 0.95) / STATION);
    const p = g * KEPT + (Math.min(this.last[g]!, Math.ceil(u) + 1) & MASK);
    this.locate(g, u);
    const y = at.side + right[i]!;
    const to = Number.isNaN(high[p]!) ? y : Math.max(low[p]! + 0.02, Math.min(high[p]! - 0.02, y));
    const fit = Math.abs(to - at.side) > Math.abs(right[i]!) * 0.86 ? 1 : 0;
    fits[i] = fits[i]! + Math.max(-h * 1.2, Math.min(h * 0.8, fit - fits[i]!));
    const off = at.side + (to - at.side) * fits[i]!;
    at.x += -at.tz * off;
    at.z += at.tx * off;
  }

  private accompany(i: number): void {
    const { at, x, z, cx, cz, speed, mode } = this;
    const g = this.lead[i]!;
    this.slot(i, TICK);
    const ex = at.x - x[i]!;
    const ez = at.z - z[i]!;
    const gone = (this.gone[i] = dist(ex, ez));
    const v = mode[g] === Step.walk ? speed[g]! : 0;
    const k = gone > 0.12 || v > 0.2 ? 1.6 : 0;
    let dx = at.tx * v + ex * k;
    let dz = at.tz * v + ez * k;
    const l = dist(dx, dz);
    const most = this.pace[i]! * this.haste * 1.35;
    if (v < 0.2 && gone < CLUSTER) dx = dz = 0;
    else if (l > most) {
      dx *= most / l;
      dz *= most / l;
    }
    cx[i] = this.wx[i] = dx;
    cz[i] = this.wz[i] = dz;
    if (l > CRAWL && (dx || dz)) this.off(i, Math.atan2(dx, dz), Step.follow);
  }

  /** The first direction with room for somebody whose way to `aim` is taken. False if there is none. */
  private round(i: number, aim: number): boolean {
    const { x, z, half, lead, head, next, mesh, yaw } = this;
    const ax = x[i]!;
    const az = z[i]!;
    const own = lead[i]! >= 0 ? lead[i]! : i;
    const a1 = square(ax + NIGH);
    const b1 = square(az + NIGH);
    let best = 9;
    for (const by of VEERS) {
      const to = aim + by;
      const worth = Math.abs(by) + Math.abs(wrap(to - yaw[i]!)) * 0.3;
      if (worth >= best) continue;
      const sin = Math.sin(to);
      const cos = Math.cos(to);
      let free = true;
      for (let b = square(az - NIGH); b <= b1 && free; b++)
        for (let a = square(ax - NIGH); a <= a1 && free; a++)
          for (let j = head[b * SIDE + a]!; j >= 0 && free; j = next[j]!) {
            if (j === i) continue;
            const ox = x[j]! - ax;
            const oz = z[j]! - az;
            const least = half[i]! + half[j]! - ((lead[j]! >= 0 ? lead[j]! : j) === own ? FRIENDS : TURN_IN);
            const on = ox * sin + oz * cos;
            const beside = Math.abs(oz * sin - ox * cos);
            free = on <= 0 || beside >= least * 0.95 || on - Math.sqrt(least * least - beside * beside) > GOES_ROUND;
          }
      if (!free || mesh.clear(ax, az, ax + sin * GOES_ROUND, az + cos * GOES_ROUND) < 0.99) continue;
      best = worth;
      this.veer[i] = to;
    }
    return best < 9;
  }

  /** Who is close to somebody facing (sin, cos): `free`, `lean` and `push` tell. */
  private feel(i: number, sin: number, cos: number, v: number): void {
    const { x, z, vx, vz, half, lead, head, next, speed } = this;
    const ax = x[i]!;
    const az = z[i]!;
    const own = lead[i]! >= 0 ? lead[i]! : i;
    const a0 = square(ax - NIGH);
    const a1 = square(ax + NIGH);
    const b1 = square(az + NIGH);
    let free = 9;
    let lean = 0;
    let px = 0;
    let pz = 0;
    for (let b = square(az - NIGH); b <= b1; b++)
      for (let a = a0; a <= a1; a++)
        for (let j = head[b * SIDE + a]!; j >= 0; j = next[j]!) {
          const ox = x[j]! - ax;
          const oz = z[j]! - az;
          const d2 = ox * ox + oz * oz;
          if (j === i || d2 > NIGH * NIGH) continue;
          const friends = (lead[j]! >= 0 ? lead[j]! : j) === own;
          const least = half[i]! + half[j]! - (friends ? FRIENDS : TURN_IN);
          const on = ox * sin + oz * cos;
          const aside = oz * sin - ox * cos;
          if (on > 0) {
            // When they would touch if both went on like this.
            const rx = sin * v - vx[j]!;
            const rz = cos * v - vz[j]!;
            const nears = ox * rx + oz * rz;
            const gap = d2 - least * least;
            const speeds = rx * rx + rz * rz;
            const hits = nears * nears - speeds * gap;
            if (gap <= 0) free = nears > 0 && on > Math.abs(aside) ? 0 : free;
            else if (nears > 0 && hits > 0) free = Math.min(free, (v * (nears - Math.sqrt(hits))) / speeds / (speed[j]! > 0.1 ? SHARED : HEADWAY));
          }
          if (d2 > (least + SHY) * (least + SHY)) continue;
          const d = Math.sqrt(d2) + 1e-3;
          if (d < least) {
            // Whoever stands stays where they are.
            const share = speed[j]! > 0.05 ? 0.5 : 1;
            px -= (ox / d) * (least - d) * share;
            pz -= (oz / d) * (least - d) * share;
          }
          if (!friends && on > -0.1) lean -= Math.sign(aside) * Math.min(1, (least + SHY - d) / SHY);
        }
    this.free = free;
    this.lean = Math.max(-1, Math.min(1, lean));
    this.pushX = px;
    this.pushZ = pz;
  }

  /** A step of somebody who walks: where they want to go, clear of whoever is close, as their legs allow. */
  private move(i: number): void {
    const { x, z, yaw, vx, vz, cx, cz, speed, spin, drift, lead, out, mesh, jam } = this;
    const ax = x[i]!;
    const az = z[i]!;
    let gx = cx[i]!;
    let gz = cz[i]!;
    if (this.count < this.veers[i]!) {
      gx = Math.sin(this.veer[i]!) * EDGES;
      gz = Math.cos(this.veer[i]!) * EDGES;
    }
    const v = speed[i]!;
    const g = lead[i]!;
    const wants = gx * gx + gz * gz > CRAWL * CRAWL;
    const aim = g >= 0 && this.gone[i]! < 0.45 && speed[g]! > CRAWL ? yaw[g]! : wants ? Math.atan2(gx, gz) : yaw[i]!;
    const most = v > WALKS ? TURNS[0] : TURNS[1] - (v / WALKS) * (TURNS[1] - TURNS[0]);
    const to = Math.max(-most, Math.min(most, wrap(aim - yaw[i]!) * 3));
    spin[i] = spin[i]! + Math.max(-EASES * TICK, Math.min(EASES * TICK, to - spin[i]!));
    yaw[i] = wrap(yaw[i]! + spin[i]! * TICK);
    const sin = Math.sin(yaw[i]!);
    const cos = Math.cos(yaw[i]!);
    this.feel(i, sin, cos, Math.max(v, OFFSET));
    // Nobody creeps: they walk or stand.
    let on = Math.min(gx * sin + gz * cos, this.free);
    if (on < (v > 0.1 ? CRAWL : OFFSET)) on = 0;
    const fast = Math.max(0, v + Math.max(-(on < v - 0.4 ? HARD : EASY) * TICK, Math.min(EASY * TICK, on - v)));
    jam[i] = wants && !on && fast < 0.05 ? jam[i]! + TICK : 0;
    if (wants && !on && v < CRAWL && this.free < OFFSET && this.count >= this.veers[i]! && (i + this.count) % EVERY === 0 && this.round(i, aim)) this.veers[i] = this.count + ROUND / TICK;
    const aside = gz * sin - gx * cos + this.lean * LEANS;
    drift[i] = drift[i]! + (Math.max(-SIDLES * fast, Math.min(SIDLES * fast, aside)) - drift[i]!) * 0.3;
    const push = dist(this.pushX, this.pushZ);
    const k = fast && push ? Math.min(1, (PARTS * TICK) / push) : 0;
    let tx = ax + (sin * fast - cos * drift[i]!) * TICK + this.pushX * k;
    let tz = az + (cos * fast + sin * drift[i]!) * TICK + this.pushZ * k;
    // Along walls and what stands there. Whoever comes from outside finds in.
    if (mesh.near(tx, tz, OUTSIDE)) {
      const { at } = mesh;
      const d = dist(at.x - tx, at.z - tz);
      const free = Math.min(d, Math.max(0, out[i]! - BACK_IN * TICK));
      if (d > 1e-4) {
        tx += (at.x - tx) * (1 - free / d);
        tz += (at.z - tz) * (1 - free / d);
      }
      out[i] = free;
    }
    vx[i] = (tx - ax) / TICK;
    vz[i] = (tz - az) / TICK;
    speed[i] = Math.min(fast, dist(vx[i]!, vz[i]!) + 0.1);
    x[i] = tx;
    z[i] = tz;
    this.left[i] = -1;
  }

  /** A step of somebody who does not walk along a way. */
  private rest(i: number, h: number): void {
    const { mode, x, z, yaw, vx, vz, speed, markX, markZ, face, until, pivot, wx, wz, left } = this;
    const m = mode[i];
    if (m === Step.other) return;
    if (m === Step.reach) {
      const [dx, dz] = [markX[i]! - x[i]!, markZ[i]! - z[i]!];
      const d = dist(dx, dz) || 1e-3;
      this.feel(i, dx / d, dz / d, Math.max(speed[i]!, OFFSET));
      let v = Math.min(speed[i]! + EASY * h, this.sidles[i] ? 0.6 : this.pace[i]!, Math.sqrt(2 * STOPS * d));
      // Somebody has the place.
      if (this.near[i] && this.free < Math.min(v, CRAWL)) v = 0;
      this.jam[i] = v ? 0 : this.jam[i]! + h;
      if (this.jam[i]! > WAITS[1]) this.stuck[i] = 1;
      left[i] = d;
      if (d < 0.015 || v * h >= d) {
        [x[i], z[i]] = [markX[i]!, markZ[i]!];
        vx[i] = vz[i] = speed[i] = wx[i] = wz[i] = this.spin[i] = this.drift[i] = 0;
        left[i] = -1;
        const off = Number.isNaN(face[i]!) ? 0 : wrap(face[i]! - yaw[i]!);
        if (Math.abs(off) > 0.12) this.turn(i, face[i]!, Step.stand);
        else mode[i] = Step.stand;
        return;
      }
      speed[i] = v;
      [vx[i], vz[i]] = [(dx / d) * v, (dz / d) * v];
      [wx[i], wz[i]] = [vx[i]!, vz[i]!];
      x[i] = x[i]! + vx[i]! * h;
      z[i] = z[i]! + vz[i]! * h;
      if (!this.sidles[i] && d > 0.2) yaw[i] = wrap(yaw[i]! + Math.max(-2 * h, Math.min(2 * h, wrap(Math.atan2(dx, dz) - yaw[i]!) * 0.3)));
      return;
    }
    if (m === Step.turn) {
      const long = SHIFTS + Math.abs(pivot[i]!) / PIVOTS;
      const ease = (t: number): number => t * t * (3 - 2 * t);
      const [a, b] = [until[i]! / long, Math.min(1, (until[i]! + h) / long)];
      yaw[i] = wrap(yaw[i]! + pivot[i]! * (ease(b) - ease(a)));
      until[i] = until[i]! + h;
      const then = this.after[i]!;
      if (b < (then === Step.stand ? 1 : SETS_OFF)) return;
      mode[i] = then;
      this.spin[i] = 0;
      return;
    }
    // Slows down, and stands.
    const v = Math.max(0, speed[i]! - 2 * h);
    left[i] = v > 0 ? (v * v) / 4 : -1;
    const k = speed[i]! > 0 ? v / speed[i]! : 0;
    [vx[i], vz[i], speed[i]] = [vx[i]! * k, vz[i]! * k, v];
    x[i] = x[i]! + vx[i]! * h;
    z[i] = z[i]! + vz[i]! * h;
    if (m !== Step.wait || this.count < until[i]!) return;
    if (this.shut[i]! > 1) mode[i] = Step.walk;
    else if (this.tries[i]! >= ENOUGH) this.stuck[i] = 1;
    else this.wait(i);
  }

  /** A longer step along the way of somebody at a distance. */
  private glide(i: number, h: number): void {
    const { x, z, yaw, vx, vz, at, lead, mode, done, last, pace, speed } = this;
    const [ax, az] = [x[i]!, z[i]!];
    const g = lead[i]!;
    if (mode[i] === Step.follow) {
      this.slot(i, h);
      this.gone[i] = 0;
      [x[i], z[i]] = [at.x, at.z];
      speed[i] = speed[g]!;
      yaw[i] = yaw[g]!;
    } else {
      const most = pace[i]! * this.haste;
      const want = this.ends[i] ? Math.min(most, Math.sqrt(2 * STOPS * (last[i]! - done[i]!) * STATION) + 0.05) : most;
      const v = speed[i]! + Math.max(-HARD * h, Math.min(EASY * h, want - speed[i]!));
      done[i] = Math.min(last[i]!, done[i]! + (v * h) / STATION);
      this.first[i] = Math.max(this.first[i]!, Math.floor(done[i]!) - BEHIND, last[i]! - KEPT + 1);
      this.locate(i, done[i]!);
      [x[i], z[i]] = [at.x - at.tz * at.side, at.z + at.tx * at.side];
      speed[i] = v;
      yaw[i] = wrap(yaw[i]! + Math.max(-TURNS[1] * h, Math.min(TURNS[1] * h, wrap(Math.atan2(at.tx, at.tz) - yaw[i]!))));
      if (done[i]! >= last[i]!) {
        speed[i] = 0;
        if (this.ends[i]) {
          mode[i] = Step.stand;
          if (!Number.isNaN(this.face[i]!)) this.look(i, this.face[i]!);
        }
      }
    }
    vx[i] = this.wx[i] = (x[i]! - ax) / h;
    vz[i] = this.wz[i] = (z[i]! - az) / h;
  }
}

type Fourteen = [Float32Array, Float32Array, Float32Array, Float32Array, Float32Array, Float32Array, Float32Array, Float32Array, Float32Array, Float32Array, Float32Array, Float32Array, Float32Array, Float32Array];
