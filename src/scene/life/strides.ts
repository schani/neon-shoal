import { wrap } from './motion';
import type { Walkmesh } from './walkmesh';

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
const REGARD = 9;
const MOST = 72;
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
/** Share of their speed at which people go sideways, and by which others may push them, metres per second. */
const SIDLES = 0.36;
const PUSHED = 0.5;
/** Corrections smaller than this are not worth a step. */
const TRIFLE = 0.12;
/** Slowest that somebody goes on to let others pass before them, metres per second. */
const CREEPS = 0.5;
/** Turning on the spot: from so many radians, seconds that it takes besides, radians per second, and the share of it after which they set off. */
const FACES = 0.85;
const SHIFTS = 0.35;
const PIVOTS = 2.2;
const SETS_OFF = 0.8;
/** Slower than this for so long, somebody stops; and seconds that they wait. */
const JAMMED = 0.35;
const PATIENCE = 0.9;
const WAITS = [0.7, 2] as const;
/** So many waits in one place are enough; that many stations further on all is forgotten. */
const ENOUGH = 3;
const FURTHER = 5;
/** Metres from their place at which those who follow stand while whoever leads does. */
const CLUSTER = 1.1;
/** Metres before the end of a way from which people come to a stop. */
const LAST = 1;
/** Shoulders of two who pass turn in so far, metres; further than that by so much they still lean aside, metres and metres per second. */
const TURN_IN = 0.1;
const SHY = 0.35;
const LEANS = 0.3;
/** Share of what two are too close that each gives way in a tick. */
const GIVES = 0.25;
/** Metres from the room to walk from where somebody finds back. */
const OUTSIDE = 0.8;
/** Metres in which bodies are looked for. */
const NIGH = 1.6;
/** Whoever is nearer to the camera than this, or in a street that it could see and no further than the second, keeps clear of everybody; the last is what that is worth once it has begun. */
const AT_HAND = 16;
export const WATCHED = 44;
const LONGER = 6;
/** Those further away than that move in longer steps. */
const REMOTE = 80;
export const K: Record<string, number> = (globalThis as unknown as { K: Record<string, number> }).K ??= { tight: 0.14, min: 0.36, faces: 1.6, jam: 1.3, creep: 0.5, stat: 0.45, slow: 1, wait: 1, gives: 0.25, leans: 0.3, shy: 0.35 };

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
  private readonly slow: Float32Array;
  private readonly jam: Float32Array;
  private readonly until: Float32Array;
  private readonly tries: Uint8Array;
  private readonly tried: Float64Array;
  private readonly pivot: Float32Array;
  private readonly after: Uint8Array;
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
  private readonly met = new Int32Array(MOST);
  /** Whether somebody is moved with everything that this takes, or just goes along their way. */
  private readonly near: Uint8Array;

  constructor(
    readonly rows: number,
    private readonly mesh: Walkmesh,
  ) {
    const floats = (n = rows): Float32Array => new Float32Array(n);
    [this.x, this.z, this.yaw, this.vx, this.vz, this.speed, this.wx, this.wz, this.pace, this.half, this.room, this.right, this.back, this.gone] = Array.from({ length: 14 }, () => floats()) as Fourteen;
    [this.spin, this.drift, this.slow, this.jam, this.until, this.pivot, this.markX, this.markZ, this.fits, this.cx, this.cz, this.out, this.fromX, this.fromZ] = Array.from({ length: 14 }, () => floats()) as Fourteen;
    [this.bx, this.bz, this.side, this.low, this.high] = Array.from({ length: 5 }, () => floats(rows * KEPT)) as [Float32Array, Float32Array, Float32Array, Float32Array, Float32Array];
    this.fromYaw = floats();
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
    for (const a of [this.vx, this.vz, this.speed, this.wx, this.wz, this.spin, this.drift, this.jam, this.coupled, this.tries, this.stuck, this.right, this.back, this.rate, this.nose, ...this.beside]) a[i] = 0;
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
    this.slow[i] = Infinity;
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
    if (this.mode[i] !== Step.other || Math.hypot(x - this.x[i]!, z - this.z[i]!) > 2) {
      this.mode[i] = Step.other;
      [this.x[i], this.z[i], vx[i], vz[i], this.lead[i]] = [x, z, 0, 0, -1];
    }
    vx[i] = vx[i]! + ((x - this.x[i]!) / TICK - vx[i]!) * 0.3;
    vz[i] = vz[i]! + ((z - this.z[i]!) / TICK - vz[i]!) * 0.3;
    [this.x[i], this.z[i], this.half[i], this.room[i], this.speed[i]] = [x, z, half, room, Math.hypot(vx[i]!, vz[i]!)];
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
    [this.markX[i], this.markZ[i], this.face[i], this.sidles[i], this.mode[i]] = [x, z, yaw, sidles ? 1 : 0, Step.reach];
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
    if (this.speed[i]! < 0.4 && Math.abs(wrap(to - this.yaw[i]!)) > K.faces!) this.turn(i, to, then);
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
          const d = Math.hypot(this.x[j]! - x, this.z[j]! - z);
          if (d < reach) each(j, d);
        }
  }

  /** Lists who may be in the way of somebody soon. */
  private meet(i: number): number {
    const { head, next, x, z, vx, vz, lead, met, at } = this;
    const own = lead[i]! >= 0 ? lead[i]! : i;
    const [px, pz] = [x[i]!, z[i]!];
    this.locate(i, this.done[i]!);
    const [tx, tz] = [at.tx, at.tz];
    let n = 0;
    for (let b = square(pz - REGARD); b <= square(pz + REGARD); b++)
      for (let a = square(px - REGARD); a <= square(px + REGARD); a++)
        for (let j = head[b * SIDE + a]!; j >= 0 && n < MOST; j = next[j]!) {
          if (j === i || (lead[j]! >= 0 ? lead[j]! : j) === own) continue;
          const [ox, oz] = [x[j]! - px, z[j]! - pz];
          const d = ox * ox + oz * oz;
          if (d > REGARD * REGARD) continue;
          // Whoever comes from behind looks out for themselves.
          const on = ox * tx + oz * tz;
          if (on < -0.5 && (d > 9 || vx[j]! * tx + vz[j]! * tz >= 0)) continue;
          met[n++] = j;
        }
    return n;
  }

  /** The best line for the next stations: past everybody where they will be by then, not far off the way, and not far off the last choice. */
  private plan(i: number): void {
    const { done, last, bx, bz, side, low, high, x, z, vx, vz, half, room, cost, sums, prior, whose, lines, met, at, lead, mode, told, soonX, soonZ, beside, count, tries, speed, yaw, nose: nose_ } = this;
    const from = Math.floor(done[i]!) + 1;
    const n = Math.min(AHEAD, last[i]! - from + 1);
    this.slow[i] = Infinity;
    if (n < 1) return;
    const m = this.meet(i);
    const pace = this.pace[i]! * this.haste;
    const rate = Math.max(0.6, pace) / STATION;
    const [wideL, wideR] = [beside[0][i]!, beside[1][i]!];
    const squeeze = tries[i] ? 0.82 : 1;
    this.locate(i, done[i]!);
    const now = (x[i]! - at.x) * -at.tz + (z[i]! - at.z) * at.tx;
    const [tx0, tz0] = [at.tx, at.tz];
    cost.fill(0);
    for (let a = 0; a < n; a++) {
      const k = from + a;
      const p = i * KEPT + (k & MASK);
      const [p0, p1] = [i * KEPT + ((k - 1) & MASK), k < last[i]! ? i * KEPT + ((k + 1) & MASK) : p];
      const [ex, ez] = [bx[p1]! - bx[p0]!, bz[p1]! - bz[p0]!];
      const l = Math.sqrt(ex * ex + ez * ez) || 1;
      const [tx, tz] = [ex / l, ez / l];
      if (Number.isNaN(high[p]!)) {
        const reach = MIDDLE * LINE + 0.2;
        high[p] = Math.max(0.05, this.mesh.clear(bx[p]!, bz[p]!, bx[p]! - tz * reach, bz[p]! + tx * reach) * reach);
        low[p] = -Math.max(0.05, this.mesh.clear(bx[p]!, bz[p]!, bx[p]! + tz * reach, bz[p]! - tx * reach) * reach);
        side[p] = Math.max(low[p]!, Math.min(high[p]!, side[p0]! * 0.8));
      }
      const strays = STRAYS * (this.ends[i] ? Math.max(1, 6 - (last[i]! - k)) : 1);
      const row = a * LINES;
      const [least, most, was] = [low[p]!, high[p]!, side[p]!];
      for (let j = 0; j < LINES; j++) {
        const y = (j - MIDDLE) * LINE;
        const wall = Math.min(y - wideL - least, most - y - wideR);
        const over = Math.min(y - least, most - y);
        whose[row + j] = -1;
        cost[row + j] = strays * y * y + (y > 0 ? KEEP_LEFT * y : 0) + WAVERS * Math.abs(y - was) + (over < -0.02 ? 1e3 : 0) + (wall < WALL ? BRUSHES * (1 - Math.max(-0.5, wall) / WALL) : 0);
      }
      const t = (k - done[i]!) / rate;
      for (let q = 0; q < m; q++) {
        const j = met[q]!;
        const b = lead[j]! >= 0 ? lead[j]! : j;
        let [jx, jz] = [x[j]!, z[j]!];
        let moves = 0;
        const age = (count - told[b]!) * TICK;
        if (mode[b] === Step.walk && age < 1) {
          const u = Math.min(SPANS - 1.01, (t + age) / GAP);
          const f = Math.floor(u);
          const o = b * SPANS + f;
          jx += soonX[o]! + (soonX[o + 1]! - soonX[o]!) * (u - f) - x[b]!;
          jz += soonZ[o]! + (soonZ[o + 1]! - soonZ[o]!) * (u - f) - z[b]!;
          moves = 1;
        } else if (speed[j]! > 0.1) {
          jx += vx[j]! * Math.min(t, 2.5);
          jz += vz[j]! * Math.min(t, 2.5);
          moves = 1;
        }
        // What they push reaches out before them.
        const nose = nose_[j]! / 2;
        const [ox, oz] = [jx + Math.sin(yaw[j]!) * nose - bx[p]! , jz + Math.cos(yaw[j]!) * nose - bz[p]!];
        // Whoever is closer already may stay that close.
        const near = Math.max(K.min!, Math.min((half[i]! + half[j]!) * squeeze, Math.hypot(x[j]! - x[i]!, z[j]! - z[i]!) - 0.04));
        const tight = Math.max(K.min!, near - K.tight!);
        const far = near + room[j]!;
        const along = Math.max(0, Math.abs(ox * tx + oz * tz) - (moves ? 0.6 : 0.1) - nose - nose_[i]! / 2);
        if (along > far) continue;
        const across = oz * tx - ox * tz;
        if (Math.abs(across) > MIDDLE * LINE + far + Math.max(wideL, wideR)) continue;
        const sure = moves ? 1 / (1 + t * DOUBT) : 1;
        const much = CLOSE * (room[j]! > 0.8 ? 2.5 : 1);
        for (let c = 0; c < LINES; c++) {
          const y = (c - MIDDLE) * LINE;
          const d0 = across < y - wideL ? y - wideL - across : across > y + wideR ? across - y - wideR : 0;
          if (d0 > far) continue;
          const d = along ? Math.sqrt(d0 * d0 + along * along) : d0;
          if (d < tight) {
            cost[row + c]! += (TOUCHES + (tight - d) * 6) * sure;
            whose[row + c] = j;
          } else if (d < near) cost[row + c]! += (much + (4 * (near - d)) / K.tight!) * sure;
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
    for (let a = 1; a < n; a++)
      for (let j = 0; j < LINES; j++) {
        let least = Infinity;
        let best = j;
        for (let c = Math.max(0, j - SLANT); c <= Math.min(LINES - 1, j + SLANT); c++) {
          const v = sums[(a - 1) * LINES + c]! + BENDS * (j - c) * (j - c);
          if (v < least) [least, best] = [v, c];
        }
        sums[a * LINES + j] = least + cost[a * LINES + j]!;
        prior[a * LINES + j] = best;
      }
    let j = 0;
    for (let c = 1; c < LINES; c++) if (sums[(n - 1) * LINES + c]! < sums[(n - 1) * LINES + j]!) j = c;
    let [block, who] = [-1, -1];
    for (let a = n - 1; a >= 0; a--) {
      lines[a + 1] = (j - MIDDLE) * LINE;
      if (whose[a * LINES + j]! >= 0 && cost[a * LINES + j]! >= TOUCHES * 0.5) [block, who] = [a, whose[a * LINES + j]!];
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
    if (K.slow && block >= 0) {
      const d = (from + block - done[i]!) * STATION;
      const t = d / STATION / rate;
      const on = vx[who]! * tx0 + vz[who]! * tz0;
      const [ox, oz] = [x[who]! - x[i]!, z[who]! - z[i]!];
      const gap = ox * tx0 + oz * tz0;
      // Up to whoever stands, behind whoever goes the same way, and after whoever crosses.
      this.slow[i] = speed[who]! < 0.15 && mode[who] !== Step.walk ? Math.sqrt(2 * 0.8 * Math.max(0, d - K.stat!)) : on > 0.2 && gap > 0 ? Math.max(0, on + (gap - 0.9) * 0.8) : gap > 0 && ox * ox + oz * oz < 0.6 ? K.creep! / 2 : Math.max(K.creep!, (d - 0.6) / (t + 0.8));
    }
    // Where they will be.
    const v = Math.min(pace, this.slow[i]!) / STATION;
    for (let k = 0; k < SPANS; k++) {
      this.locate(i, mode[i] === Step.wait ? done[i]! : done[i]! + v * k * GAP);
      soonX[i * SPANS + k] = at.x - at.tz * at.side;
      soonZ[i * SPANS + k] = at.z + at.tx * at.side;
    }
    told[i] = count;
  }

  /** What somebody would do now if nobody were too close. */
  private pursue(i: number): void {
    const { x, z, done, last, at, speed, jam, tries } = this;
    const pace = this.pace[i]! * this.haste;
    this.advance(i);
    if (this.ends[i] && last[i]! - done[i]! < 3) {
      const p = i * KEPT + (last[i]! & MASK);
      const left = Math.hypot(this.bx[p]! - x[i]!, this.bz[p]! - z[i]!);
      // The last place may be where nobody walks: in a door, by a wall.
      if (left < LAST || last[i]! - done[i]! < 1) {
        this.reach(i, this.bx[p]!, this.bz[p]!, this.face[i]!);
        return;
      }
    }
    this.locate(i, done[i]! + (0.75 + 0.55 * speed[i]!) / STATION);
    const [dx, dz] = [at.x - at.tz * at.side - x[i]!, at.z + at.tx * at.side - z[i]!];
    const l = Math.hypot(dx, dz) || 1;
    const left = (last[i]! - done[i]!) * STATION;
    const want = Math.min(pace, this.slow[i]!, Math.sqrt(2 * STOPS * Math.max(0, left - 0.1)));
    this.wx[i] = (dx / l) * pace;
    this.wz[i] = (dz / l) * pace;
    this.cx[i] = (dx / l) * want;
    this.cz[i] = (dz / l) * want;
    if (tries[i] && done[i]! > this.tried[i]! + FURTHER) tries[i] = 0;
    jam[i] = speed[i]! < JAMMED ? jam[i]! + TICK : Math.max(0, jam[i]! - TICK * 2);
    if (jam[i]! < K.jam! || !K.wait) return;
    jam[i] = 0;
    tries[i]!++;
    this.tried[i] = done[i]!;
    this.wait(i);
  }

  private wait(i: number): void {
    this.mode[i] = Step.wait;
    this.until[i] = (this.count + (WAITS[0] + ((i * 0.618 + this.count * 0.37) % 1) * (WAITS[1] - WAITS[0])) / TICK) | 0;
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
    const [ex, ez] = [at.x - x[i]!, at.z - z[i]!];
    const gone = (this.gone[i] = Math.hypot(ex, ez));
    const v = mode[g] === Step.walk ? speed[g]! : 0;
    const k = gone > 0.12 || v > 0.2 ? 1.6 : 0;
    let [dx, dz] = [at.tx * v + ex * k, at.tz * v + ez * k];
    const l = Math.hypot(dx, dz);
    const most = this.pace[i]! * this.haste * 1.35;
    if (l > most) [dx, dz] = [(dx * most) / l, (dz * most) / l];
    if (l < 0.15 || (v < 0.2 && gone < CLUSTER)) dx = dz = 0;
    [cx[i], cz[i], this.wx[i], this.wz[i]] = [dx, dz, dx, dz];
    if (l > 0.3) this.off(i, Math.atan2(dx, dz), Step.follow);
  }

  /** A step of somebody who walks: where they want to go, clear of whoever is close, as their legs allow. */
  private move(i: number): void {
    const { x, z, yaw, vx, vz, cx, cz, speed, spin, drift, lead, half, head, next, out, mesh } = this;
    const [ax, az] = [x[i]!, z[i]!];
    const [gx, gz] = [cx[i]!, cz[i]!];
    const v = speed[i]!;
    const g = lead[i]!;
    const aim = g >= 0 && this.gone[i]! < 0.45 && speed[g]! > 0.3 ? yaw[g]! : gx * gx + gz * gz > 0.0225 ? Math.atan2(gx, gz) : yaw[i]!;
    const most = v > WALKS ? TURNS[0] : TURNS[1] - (v / WALKS) * (TURNS[1] - TURNS[0]);
    const to = Math.max(-most, Math.min(most, wrap(aim - yaw[i]!) * 3));
    spin[i] = spin[i]! + Math.max(-EASES * TICK, Math.min(EASES * TICK, to - spin[i]!));
    yaw[i] = wrap(yaw[i]! + spin[i]! * TICK);
    const [sin, cos] = [Math.sin(yaw[i]!), Math.cos(yaw[i]!)];
    // Leans away from whoever is beside or before them, and is pushed out of whoever is too close.
    let [lean, px, pz] = [0, 0, 0];
    const [a0, a1, b0, b1] = [square(ax - NIGH), square(ax + NIGH), square(az - NIGH), square(az + NIGH)];
    for (let b = b0; b <= b1; b++)
      for (let a = a0; a <= a1; a++)
        for (let j = head[b * SIDE + a]!; j >= 0; j = next[j]!) {
          const [ox, oz] = [x[j]! - ax, z[j]! - az];
          const d2 = ox * ox + oz * oz;
          const least = half[i]! + half[j]! - TURN_IN;
          if (j === i || d2 > (least + K.shy!) ** 2) continue;
          const d = Math.sqrt(d2) + 1e-3;
          if (d < least) {
            px -= (ox / d) * (least - d);
            pz -= (oz / d) * (least - d);
          }
          if ((lead[j]! >= 0 ? lead[j]! : j) === (g >= 0 ? g : i) || ox * sin + oz * cos < -0.1) continue;
          lean -= Math.sign(oz * sin - ox * cos) * Math.min(1, (least + K.shy! - d) / K.shy!);
        }
    const on = Math.max(0, gx * sin + gz * cos);
    const fast = v + Math.max(-(on < v - 0.4 ? HARD : EASY) * TICK, Math.min(EASY * TICK, on - v));
    const aside = gz * sin - gx * cos + Math.max(-1, Math.min(1, lean)) * K.leans!;
    drift[i] = drift[i]! + (Math.max(-SIDLES * fast, Math.min(SIDLES * fast, aside)) - drift[i]!) * 0.3;
    const push = Math.sqrt(px * px + pz * pz) * K.gives!;
    const k = push ? K.gives! * Math.min(1, (PUSHED * TICK) / push) : 0;
    let [tx, tz] = [ax + (sin * fast - cos * drift[i]!) * TICK + px * k, az + (cos * fast + sin * drift[i]!) * TICK + pz * k];
    // Along walls and what stands there. Whoever comes from outside finds in.
    if (mesh.near(tx, tz, OUTSIDE)) {
      const { at } = mesh;
      const d = Math.sqrt((at.x - tx) ** 2 + (at.z - tz) ** 2);
      const free = Math.min(d, Math.max(0, out[i]! - PUSHED * TICK));
      if (d > 1e-4) [tx, tz] = [tx + (at.x - tx) * (1 - free / d), tz + (at.z - tz) * (1 - free / d)];
      out[i] = free;
    }
    [vx[i], vz[i]] = [(tx - ax) / TICK, (tz - az) / TICK];
    speed[i] = Math.min(fast, Math.sqrt(vx[i]! ** 2 + vz[i]! ** 2) + 0.1);
    [x[i], z[i]] = [tx, tz];
    this.left[i] = -1;
  }

  /** A step of somebody who does not walk along a way. */
  private rest(i: number, h: number): void {
    const { mode, x, z, yaw, vx, vz, speed, markX, markZ, face, until, pivot, wx, wz, left } = this;
    const m = mode[i];
    if (m === Step.other) return;
    if (m === Step.reach) {
      const [dx, dz] = [markX[i]! - x[i]!, markZ[i]! - z[i]!];
      const d = Math.hypot(dx, dz);
      const most = this.sidles[i] ? 0.6 : this.pace[i]!;
      const v = Math.min(speed[i]! + EASY * h, most, Math.sqrt(2 * STOPS * d));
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
    if (this.slow[i]! > 0.6) return this.off(i, yaw[i]!, Step.walk);
    if (this.tries[i]! >= ENOUGH) this.stuck[i] = 1;
    this.tries[i]!++;
    this.wait(i);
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
