import { wrap } from './motion';
import type { Walkmesh } from './walkmesh';
import { dist } from './world';

export const K = { STRAYS: 0.12, KEEP_LEFT: 0.08, WAVERS: 0.25, BENDS: 0.25, TOUCHES: 40, SQUEEZES: 5, TIGHT: 0.1, CLOSE: 1.6, DOUBT: 0.3, SURE: 0.06, OFTEN: 8, SOONER: 3, SLOWER: 0.72, SETS: 2.6, PATIENCE: 2.2, CROWDED: 0.2 };

/** Seconds of a step of the simulation: people are drawn between two of them. */
export const TICK = 1 / 20;

/** What somebody is doing: `walk` along their way, `turn` on the spot, `reach` a place a step away, `stand`, `follow` somebody, or be moved by somebody else. */
export const Step = { none: 0, walk: 1, turn: 2, reach: 3, stand: 4, follow: 5, other: 6 } as const;

/** Metres between two stations of a way, and how many are kept of it; some of them lie behind. */
export const STATION = 0.75;
export const KEPT = 32;
const MASK = KEPT - 1;
export const BEHIND = 6;
/** Stations looked ahead. */
const AHEAD = 12;
/** Lines beside a way that are weighed, metres between two, and how many of them one may cross from station to station, and from where one stands. */
const LINES = 17;
const MIDDLE = LINES >> 1;
const LINE = 0.25;
const SLANT = 2;
const STARTS = 4;
/** What it costs to go next to a wall, and how near that is, metres. */
const BRUSHES = 0.8;
const WALL = 0.35;
/** Costs from here on are of what cannot be. */
const NEVER = 1e3;
/** Seconds between two places where somebody will be, and how many are told. */
const GAP = 0.6;
const SPANS = 13;
/** Metres from which others matter, and how many of them. */
const REGARD = 8;
const MOST = 40;
/** Squares of the map of who is where, metres, from the middle to its edge. */
const SQUARE = 4;
const HALF = 40;
const SIDE = HALF * 2;
const square = (v: number): number => Math.max(0, Math.min(SIDE - 1, Math.floor(v / SQUARE) + HALF));
/** Metres per second squared: setting off and slowing down, for a place where one stops, and in an emergency. */
const EASY = 1.4;
const STOPS = 1.1;
const HARD = 3;
/** Radians per second at most, those in a bend, and per second squared. */
const TURNS = 2.5;
const BENT = 1.7;
const EASES = 12;
/** Nobody walks slower than that, metres per second. */
const SLOWEST = 0.62;
/** Turning on the spot: from so many radians, seconds that it takes besides, and radians per second. */
const FACES = 1;
const SHIFTS = 0.35;
const PIVOTS = 2;
/** Shoulders of two who pass turn in so far, metres. */
const TURN_IN = 0.06;
/** Metres between two who walk one behind the other, and share of the way there per second. */
const FILE = 0.95;
const FALLS = 0.55;
/** Metres from their place at which those who follow stand while whoever leads does, how much faster they may be, and metres per second squared. */
const CLUSTER = 1.1;
const CATCHES = 0.5;
const HASTENS = 3;
/** Metres in which bodies are looked for before a step to a place, and seconds in which they are reached. */
const NIGH = 1.7;
const HEADWAY = 0.5;
/** Whoever is nearer to the camera than this, or in a street that it could see and no further than the second, keeps clear of everybody; the last is what that is worth once it has begun. */
const AT_HAND = 16;
export const WATCHED = 44;
const LONGER = 6;
/** Those further away than that move in longer steps. */
const REMOTE = 80;

/** Seconds to go `s` metres from speed `v` on, for somebody who wants to go at `w`. */
function lasts(s: number, v: number, w: number): number {
  const a = w > v ? EASY : -EASY;
  const eases = (w * w - v * v) / (2 * a);
  return s < eases ? (Math.sqrt(Math.max(0, v * v + 2 * a * s)) - v) / a : (w - v) / a + (s - eases) / w;
}

/**
 * Bodies on their feet. Each goes along a way of its own, exactly where and when it said it would, so that others can plan past it:
 * whoever plans keeps clear of what everybody else has said. Flat arrays, a row each.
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
  /** Ways: stations by turns, how far beside them their owner goes, and what is free on both sides. */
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
  /** What `locate` found: a place on a way, the direction there, metres to the next station, and how much it bends, per metre. */
  readonly at = { x: 0, z: 0, tx: 0, tz: 1, long: STATION, bend: 0 };
  /** Who is where: the first row in each square, and the next in the same one. */
  readonly head = new Int32Array(SIDE * SIDE).fill(-1);
  readonly next: Int32Array;

  /** Where their owner goes instead of the stations. */
  private readonly gx: Float32Array;
  private readonly gz: Float32Array;
  private readonly spin: Float32Array;
  /** Metres per second at which they mean to walk on, or 0 while somebody is in the way; since when that is, and until when they turn. */
  private readonly gait: Float32Array;
  private readonly held: Int32Array;
  private readonly until: Float32Array;
  private readonly pivot: Float32Array;
  private readonly after: Uint8Array;
  private readonly markX: Float32Array;
  private readonly markZ: Float32Array;
  /** One behind the other, for lack of room; how much of that whoever follows has done, and how far they fall back for it. */
  private readonly narrow: Uint8Array;
  private readonly filed: Float32Array;
  private readonly falls: Float32Array;
  private readonly fromX: Float32Array;
  private readonly fromZ: Float32Array;
  private readonly fromYaw: Float32Array;
  /** Ticks between two steps, less one; when the last one was, and the next one is; and when they plan again. */
  private readonly rate: Uint8Array;
  private readonly begun: Int32Array;
  private readonly over: Int32Array;
  private readonly plans: Int32Array;
  /** Where they will be, how far along their way, and when that was told. */
  private readonly soonX: Float32Array;
  private readonly soonZ: Float32Array;
  private readonly soonU: Float64Array;
  private readonly told: Int32Array;
  /** Whether others go round them, and they round others. */
  private readonly near: Uint8Array;
  /** Of the plan at hand: what each line costs at each station by itself, and with everybody; the way there; who is touched; and the best line. */
  private readonly bare = new Float32Array(AHEAD * LINES);
  private readonly cost = new Float32Array(AHEAD * LINES);
  private readonly sums = new Float32Array(AHEAD * LINES);
  private readonly prior = new Int8Array(AHEAD * LINES);
  private readonly touched = new Uint8Array(AHEAD * LINES);
  private readonly line = new Int8Array(AHEAD);
  private readonly best = new Int8Array(AHEAD);
  /** Stations at hand: where, which way, how far from the last one, and when. */
  private readonly qx = new Float32Array(AHEAD);
  private readonly qz = new Float32Array(AHEAD);
  private readonly tx = new Float32Array(AHEAD);
  private readonly tz = new Float32Array(AHEAD);
  private readonly along = new Float32Array(AHEAD);
  private readonly time = new Float32Array(AHEAD + 1);
  /** Who is met: where they are, or what they push, and how much is known of where they will be: all, their speed, or that they stand. */
  private readonly met = new Int32Array(MOST);
  private readonly metX = new Float32Array(MOST);
  private readonly metZ = new Float32Array(MOST);
  private readonly metBy = new Int8Array(MOST);

  constructor(
    readonly rows: number,
    private readonly mesh: Walkmesh,
  ) {
    const floats = (n = rows): Float32Array => new Float32Array(n);
    const ints = (): Int32Array => new Int32Array(rows);
    const bytes = (): Uint8Array => new Uint8Array(rows);
    [this.x, this.z, this.yaw, this.vx, this.vz, this.speed, this.wx, this.wz] = [floats(), floats(), floats(), floats(), floats(), floats(), floats(), floats()];
    [this.pace, this.half, this.room, this.nose, this.right, this.back, this.gone] = [floats(), floats(), floats(), floats(), floats(), floats(), floats()];
    [this.left, this.face, this.beside] = [floats().fill(-1), floats().fill(NaN), [floats(), floats()]];
    [this.spin, this.gait, this.until, this.pivot, this.markX, this.markZ, this.filed, this.falls] = [floats(), floats(), floats(), floats(), floats(), floats(), floats(), floats()];
    [this.fromX, this.fromZ, this.fromYaw] = [floats(), floats(), floats()];
    const ways = rows * KEPT;
    [this.bx, this.bz, this.gx, this.gz, this.side, this.low, this.high] = [floats(ways), floats(ways), floats(ways), floats(ways), floats(ways), floats(ways), floats(ways)];
    [this.soonX, this.soonZ, this.soonU] = [floats(rows * SPANS), floats(rows * SPANS), new Float64Array(rows * SPANS)];
    [this.mode, this.coupled, this.sidles, this.stuck, this.ends, this.after, this.narrow, this.rate, this.near] = [bytes(), bytes(), bytes(), bytes(), bytes(), bytes(), bytes(), bytes(), bytes()];
    [this.first, this.last, this.held, this.begun, this.over, this.plans, this.told, this.next] = [ints(), ints(), ints(), ints(), ints(), ints(), ints(), ints()];
    this.lead = ints().fill(-1);
    this.done = new Float64Array(rows);
  }

  /** Somebody appears, and stands. */
  put(i: number, x: number, z: number, yaw: number): void {
    this.mode[i] = Step.stand;
    this.x[i] = this.fromX[i] = x;
    this.z[i] = this.fromZ[i] = z;
    this.yaw[i] = this.fromYaw[i] = this.face[i] = yaw;
    this.half[i] = 0.26;
    this.room[i] = 0.36;
    this.lead[i] = this.left[i] = -1;
    this.begun[i] = this.over[i] = this.count;
    for (const a of [this.vx, this.vz, this.speed, this.wx, this.wz, this.spin, this.gait, this.coupled, this.stuck, this.right, this.back, this.rate, this.nose, this.narrow, this.filed, this.beside[0], this.beside[1]]) a[i] = 0;
    this.clear(i);
  }

  /** They are gone. */
  drop(i: number): void {
    this.near[i] = 0;
    this.mode[i] = Step.none;
    this.lead[i] = -1;
  }

  /** Forgets the way of somebody: a new one begins where they are, and goes on as they are going. */
  clear(i: number): void {
    const { x, z, yaw, speed } = this;
    this.done[i] = this.first[i] = this.last[i] = this.ends[i] = 0;
    this.told[i] = -1e6;
    this.plans[i] = this.count;
    this.held[i] = this.count;
    this.station(i, 0, x[i]!, z[i]!);
    if (speed[i]! < SLOWEST / 2) return;
    const [dx, dz] = [Math.sin(yaw[i]!) * STATION, Math.cos(yaw[i]!) * STATION];
    this.station(i, -1, x[i]! - dx, z[i]! - dz);
    this.station(i, 1, x[i]! + dx, z[i]! + dz);
    this.first[i] = -1;
    this.last[i] = 1;
  }

  station(i: number, k: number, x: number, z: number): void {
    const p = i * KEPT + (k & MASK);
    this.bx[p] = this.gx[p] = x;
    this.bz[p] = this.gz[p] = z;
    this.side[p] = 0;
    this.low[p] = this.high[p] = NaN;
  }

  /** How closely somebody is looked at, `away` metres from the camera; `level`: on the ground that the mesh knows. Tells whether they keep clear of everybody. */
  regard(i: number, away: number, seen: boolean, inView: boolean, level = true): boolean {
    const { near, rate } = this;
    const on = level && (away < AT_HAND || (seen && away < WATCHED + (near[i] ? LONGER : 0)));
    if (on && !near[i]) this.plans[i] = this.count;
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
    this.stuck[i] = 0;
    this.held[i] = this.count;
    this.face[i] = NaN;
    this.gait[i] = this.pace[i]! * this.haste;
    this.mode[i] = Step.walk;
    this.faces(i);
  }

  /** Is under way already. */
  launch(i: number): void {
    const { at, lead, yaw, vx, vz, speed } = this;
    const g = lead[i]!;
    this.go(i);
    this.locate(i, 0);
    yaw[i] = this.fromYaw[i] = g >= 0 ? yaw[g]! : Math.atan2(at.tx, at.tz);
    speed[i] = g >= 0 ? speed[g]! : this.gait[i]!;
    vx[i] = Math.sin(yaw[i]!) * speed[i]!;
    vz[i] = Math.cos(yaw[i]!) * speed[i]!;
    this.mode[i] = g >= 0 ? Step.follow : Step.walk;
  }

  /** Walks along with somebody, so far to the right of them and behind, number `nth` of those who do. */
  join(i: number, lead: number, right: number, back: number, nth = 0): void {
    this.lead[i] = lead;
    this.right[i] = right;
    this.back[i] = back;
    this.falls[i] = FILE * (nth + 1) - back;
    this.filed[i] = 0;
    this.face[i] = NaN;
    this.mode[i] = Step.follow;
  }

  /** Goes straight to a place close by and stays there, facing `yaw`. `sidles`: without turning. */
  reach(i: number, x: number, z: number, yaw: number, sidles = false): void {
    this.markX[i] = x;
    this.markZ[i] = z;
    this.face[i] = yaw;
    this.sidles[i] = sidles ? 1 : 0;
    this.mode[i] = Step.reach;
    this.held[i] = this.count;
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

  private turn(i: number, to: number, then: number): void {
    this.mode[i] = Step.turn;
    this.after[i] = then;
    this.pivot[i] = wrap(to - this.yaw[i]!);
    this.until[i] = 0;
    this.vx[i] = this.vz[i] = this.speed[i] = 0;
    this.wx[i] = Math.sin(to) * (then === Step.stand ? 0 : this.pace[i]!);
    this.wz[i] = Math.cos(to) * (then === Step.stand ? 0 : this.pace[i]!);
  }

  /** Whoever stands turns before they walk away to the side or back. */
  private faces(i: number): void {
    if (this.speed[i]! > 0.05) return;
    this.locate(i, this.done[i]! + 0.3);
    const to = Math.atan2(this.at.x - this.x[i]!, this.at.z - this.z[i]!);
    if (Math.abs(wrap(to - this.yaw[i]!)) > FACES) this.turn(i, to, Step.walk);
  }

  /** Metres of the way still before somebody. */
  ahead(i: number): number {
    return (this.last[i]! - this.done[i]!) * STATION;
  }

  /** The place on a way so many stations from its start: `at` tells. */
  locate(i: number, u: number): void {
    const { gx, gz, at } = this;
    const last = this.last[i]!;
    const first = this.first[i]!;
    const k = Math.max(first, Math.min(last, Math.floor(u + 0.5)));
    const f = Math.max(-0.5, Math.min(0.5, u - k));
    const more = u - k - f;
    const o = i * KEPT;
    const b = o + (k & MASK);
    // Beyond either end it goes on straight.
    const c = k < last ? o + ((k + 1) & MASK) : -1;
    const a = k > first ? o + ((k - 1) & MASK) : -1;
    const x = gx[b]!;
    const z = gz[b]!;
    const cx = c >= 0 ? gx[c]! - x : a >= 0 ? x - gx[a]! : 0;
    const cz = c >= 0 ? gz[c]! - z : a >= 0 ? z - gz[a]! : 0;
    const ax = a >= 0 ? x - gx[a]! : cx;
    const az = a >= 0 ? z - gz[a]! : cz;
    const wa = ((0.5 - f) * (0.5 - f)) / 2;
    const wc = ((0.5 + f) * (0.5 + f)) / 2;
    at.x = x - ax * wa + cx * wc;
    at.z = z - az * wa + cz * wc;
    const dx = (0.5 - f) * ax + (0.5 + f) * cx;
    const dz = (0.5 - f) * az + (0.5 + f) * cz;
    at.x += dx * more;
    at.z += dz * more;
    const l = Math.sqrt(dx * dx + dz * dz);
    if (l < 0.05) {
      at.long = STATION;
      at.bend = 0;
      return;
    }
    at.tx = dx / l;
    at.tz = dz / l;
    at.long = l;
    at.bend = Math.abs((cx - ax) * at.tz - (cz - az) * at.tx) / (l * l);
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
    const { mode, near, count, rate, rows, over, begun, plans } = this;
    this.sort();
    for (let i = 0; i < rows; i++) if (near[i] && mode[i] === Step.walk && count >= plans[i]!) this.plan(i);
    for (let i = 0; i < rows; i++) {
      const m = mode[i];
      if (!m || m === Step.other || count < over[i]!) continue;
      this.fromX[i] = this.x[i]!;
      this.fromZ[i] = this.z[i]!;
      this.fromYaw[i] = this.yaw[i]!;
      begun[i] = count;
      over[i] = count + rate[i]! + 1 - ((i + count) & rate[i]!);
      const h = (over[i]! - count) * TICK;
      if (m === Step.walk) this.walk(i, h);
      else if (m === Step.follow) this.follow(i, h);
      else this.rest(i, h);
    }
    this.count++;
  }

  /** Sorts everybody into squares. */
  private sort(): void {
    const { head, next, x, z, mode, rows } = this;
    head.fill(-1);
    for (let i = 0; i < rows; i++) {
      if (!mode[i]) continue;
      const a = Math.floor(x[i]! / SQUARE) + HALF;
      const b = Math.floor(z[i]! / SQUARE) + HALF;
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
    const { head, next, x, z, yaw, vx, vz, lead, nose, speed, told, count, met, metX, metZ, metBy, at } = this;
    const px = x[i]!;
    const pz = z[i]!;
    const { tx, tz } = at;
    const a0 = square(px - REGARD);
    const a1 = square(px + REGARD);
    const b1 = square(pz + REGARD);
    let n = 0;
    for (let b = square(pz - REGARD); b <= b1; b++)
      for (let a = a0; a <= a1; a++)
        for (let j = head[b * SIDE + a]!; j >= 0 && n < MOST; j = next[j]!) {
          if (j === i || lead[j] === i) continue;
          const ox = x[j]! - px;
          const oz = z[j]! - pz;
          const d = ox * ox + oz * oz;
          if (d > REGARD * REGARD) continue;
          // Whoever comes from behind looks out for themselves.
          if (ox * tx + oz * tz < -0.3 && (d > 9 || vx[j]! * tx + vz[j]! * tz >= 0)) continue;
          const f = nose[j]! / 2;
          met[n] = j;
          metX[n] = x[j]! + (f && Math.sin(yaw[j]!) * f);
          metZ[n] = z[j]! + (f && Math.cos(yaw[j]!) * f);
          metBy[n++] = count - told[j]! < 2 / TICK ? 2 : speed[j]! > 0.1 ? 1 : 0;
        }
    return n;
  }

  /** The best line and pace for the next stations: past everybody where they will be by then, not far off the way, and not far off the last choice. */
  private plan(i: number): void {
    const { done, last, bx, bz, side, low, high, x, z, speed, gait, at, bare, line, best, qx, qz, tx, tz, along, beside, held, count, narrow, plans } = this;
    const o = i * KEPT;
    const v = speed[i]!;
    const stands = v < 0.05;
    let k0 = Math.floor(done[i]! + 0.5);
    if (stands) {
      // Whoever stands may go anywhere from there.
      if (k0 >= last[i]!) k0 = last[i]! - 1;
      if (k0 < this.first[i]!) return;
      this.locate(i, done[i]!);
      this.moor(i, k0);
    } else {
      this.locate(i, done[i]!);
      k0++;
    }
    plans[i] = count + K.OFTEN - ((count + i) % K.OFTEN);
    const from = k0 + 1;
    const n = Math.min(AHEAD, last[i]! - k0);
    if (n < 1) return;
    const m = this.meet(i);
    const wideL = beside[0][i]!;
    const wideR = beside[1][i]!;
    const wide = wideL + wideR > 0;
    let whole = (from - done[i]!) * at.long;
    for (let a = 0; a < n; a++) {
      const k = from + a;
      const p = o + (k & MASK);
      const p0 = o + ((k - 1) & MASK);
      const p1 = k < last[i]! ? o + ((k + 1) & MASK) : p;
      const ex = bx[p1]! - bx[p0]!;
      const ez = bz[p1]! - bz[p0]!;
      const l = Math.sqrt(ex * ex + ez * ez) || 1;
      tx[a] = ex / l;
      tz[a] = ez / l;
      qx[a] = bx[p]!;
      qz[a] = bz[p]!;
      if (a) whole += dist(bx[p]! - bx[p0]!, bz[p]! - bz[p0]!);
      along[a] = whole;
      if (Number.isNaN(high[p]!)) {
        const reach = MIDDLE * LINE + 0.2;
        high[p] = Math.max(0.05, this.mesh.clear(qx[a]!, qz[a]!, qx[a]! - tz[a]! * reach, qz[a]! + tx[a]! * reach) * reach);
        low[p] = -Math.max(0.05, this.mesh.clear(qx[a]!, qz[a]!, qx[a]! + tz[a]! * reach, qz[a]! - tx[a]! * reach) * reach);
        side[p] = Math.max(low[p]!, Math.min(high[p]!, side[p0]! * 0.8));
      }
      const left = this.ends[i] ? last[i]! - k : 6;
      const strays = K.STRAYS * Math.max(1, 6 - left);
      const least = low[p]!;
      const most = high[p]!;
      const was = side[p]!;
      for (let j = 0; j < LINES; j++) {
        const y = (j - MIDDLE) * LINE;
        const wall = Math.min(y - least, most - y);
        bare[a * LINES + j] = strays * y * y + (y > 0 ? K.KEEP_LEFT * y : 0) + K.WAVERS * Math.abs(y - was) + (wall < -0.02 || (!left && y) ? NEVER : wall < WALL ? BRUSHES * (1 - Math.max(0, wall) / WALL) : 0);
      }
    }
    const like = this.pace[i]! * this.haste * (1 - K.CROWDED * Math.min(1, m / MOST));
    const slow = Math.max(SLOWEST, like * K.SLOWER);
    // As they like it; one behind the other; slower. Whatever leads furthest.
    let far = -1;
    let go = like;
    let file = 0;
    for (let c = 0; c < 4 && far < Infinity; c++) {
      if ((c & 1) === 0 && !wide) continue;
      const w = c < 2 ? like : slow;
      const free = this.search(i, from, n, m, w, c & 1 ? 0 : wideL, c & 1 ? 0 : wideR, stands);
      if (free <= far + (far < 0 ? 0 : 0.8)) continue;
      far = free;
      go = w;
      file = c & 1;
      for (let a = 0; a < n; a++) best[a] = line[a]!;
    }
    // Whoever stands sets off for some way at least; whoever walks stops in time.
    if (far < (stands ? K.SETS : (v * v) / (2 * EASY) + 0.35)) {
      gait[i] = 0;
      plans[i] = count + K.SOONER;
      if (stands && (count - held[i]!) * TICK > K.PATIENCE * (1 + ((i * 0.618) % 1))) this.stuck[i] = 1;
      this.tell(i);
      return;
    }
    held[i] = count;
    if (far < 3) plans[i] = count + K.SOONER;
    gait[i] = go;
    narrow[i] = wide ? file : 0;
    for (let a = 0; a < n; a++) this.shift(i, from + a, (best[a]! - MIDDLE) * LINE);
    for (let k = from + n; k <= last[i]!; k++) this.shift(i, k, this.ends[i] && k === last[i] ? 0 : side[o + ((k - 1) & MASK)]! * 0.85);
    if (stands) {
      this.faces(i);
      if (this.mode[i] !== Step.walk) return;
    }
    this.tell(i);
  }

  /** Somebody stands at station `k` from now on. */
  private moor(i: number, k: number): void {
    const { x, z, gx, gz, bx, bz, side } = this;
    const p = i * KEPT + (k & MASK);
    const p1 = i * KEPT + ((k + 1) & MASK);
    gx[p] = x[i]!;
    gz[p] = z[i]!;
    const ex = bx[p1]! - bx[p]!;
    const ez = bz[p1]! - bz[p]!;
    side[p] = ((x[i]! - bx[p]!) * -ez + (z[i]! - bz[p]!) * ex) / (Math.sqrt(ex * ex + ez * ez) || 1);
    this.done[i] = this.first[i] = k;
  }

  /** Moves the way of somebody to a line beside station `k`. */
  private shift(i: number, k: number, to: number): void {
    const { bx, bz, gx, gz, side, last } = this;
    const o = i * KEPT;
    const p = o + (k & MASK);
    const p0 = o + ((k - 1) & MASK);
    const p1 = k < last[i]! ? o + ((k + 1) & MASK) : p;
    const ex = bx[p1]! - bx[p0]!;
    const ez = bz[p1]! - bz[p0]!;
    const l = Math.sqrt(ex * ex + ez * ez) || 1;
    side[p] = to;
    gx[p] = bx[p]! - (ez / l) * to;
    gz[p] = bz[p]! + (ex / l) * to;
  }

  /** Whoever walks changed their way beyond station `k`. */
  settle(i: number, k: number): void {
    this.shift(i, k, this.side[i * KEPT + (k & MASK)]!);
  }

  /** The cheapest line at a pace, for somebody with others to their left and right: `line` tells. Returns the metres until they touch somebody all the same. */
  private search(i: number, from: number, n: number, m: number, pace: number, wideL: number, wideR: number, stands: boolean): number {
    const { x, z, vx, vz, half, room, speed, cost, bare, sums, prior, touched, line, qx, qz, tx, tz, along, time, met, metX, metZ, metBy, told, count, soonX, soonZ, side, low, high, nose, left } = this;
    const px = x[i]!;
    const pz = z[i]!;
    const v = speed[i]!;
    const o = i * KEPT;
    const cells = n * LINES;
    for (let c = 0; c < cells; c++) {
      cost[c] = bare[c]!;
      touched[c] = 0;
    }
    if (wideL || wideR)
      for (let a = 0; a < n; a++) {
        const p = o + ((from + a) & MASK);
        for (let j = 0; j < LINES; j++) {
          const y = (j - MIDDLE) * LINE;
          if (Math.min(y - wideL - low[p]!, high[p]! - y - wideR) < -0.02) {
            cost[a * LINES + j]! += K.TOUCHES;
            touched[a * LINES + j] = 1;
          }
        }
      }
    // Half-way between two stations somebody stops being at one, and is at the next.
    let was = 0;
    for (let a = 0; a < n; a++) {
      const t = lasts(along[a]!, v, pace);
      time[a] = (was + t) / 2;
      was = t;
    }
    time[n] = was + (was - time[n - 1]!);
    const reach = (MIDDLE + 1) * LINE + Math.max(wideL, wideR);
    for (let q = 0; q < m; q++) {
      const j = met[q]!;
      const by = metBy[q]!;
      const both = half[i]! + half[j]! - TURN_IN + (nose[i]! + nose[j]!) * 0.3;
      const now = dist(x[j]! - px, z[j]! - pz);
      const fromX = metX[q]!;
      const fromZ = metZ[q]!;
      const ago = (count - told[j]!) * TICK;
      const s0 = j * SPANS;
      const stops = by === 1 && left[j]! >= 0 ? left[j]! / speed[j]! : 2.5;
      const doubt = by === 2 ? K.SURE : by ? K.DOUBT : 0;
      let ux = 0;
      let uz = 0;
      for (let a = 0; a <= n; a++) {
        const t = time[a]!;
        let wx = fromX;
        let wz = fromZ;
        if (by === 2) {
          const g = (t + ago) / GAP;
          const k = Math.min(SPANS - 2, Math.floor(g));
          const f = Math.min(1, g - k);
          wx += soonX[s0 + k]! + (soonX[s0 + k + 1]! - soonX[s0 + k]!) * f - x[j]!;
          wz += soonZ[s0 + k]! + (soonZ[s0 + k + 1]! - soonZ[s0 + k]!) * f - z[j]!;
        } else if (by) {
          const s = Math.min(t, stops);
          wx += vx[j]! * s;
          wz += vz[j]! * s;
        }
        const lx = ux;
        const lz = uz;
        ux = wx;
        uz = wz;
        if (!a) continue;
        // From half-way to station `s` to half-way from it.
        const s = a - 1;
        const cx = tx[s]!;
        const cz = tz[s]!;
        const l0 = (lx - qx[s]!) * cx + (lz - qz[s]!) * cz + STATION / 2;
        const l1 = (wx - qx[s]!) * cx + (wz - qz[s]!) * cz - STATION / 2;
        const near = now < both ? Math.min(both, Math.max(0.1, now - 0.03) + t * 0.25) : both;
        const far = near + room[j]!;
        if ((l0 > far && l1 > far) || (l0 < -far && l1 < -far)) continue;
        const c0 = (lz - qz[s]!) * cx - (lx - qx[s]!) * cz;
        const c1 = (wz - qz[s]!) * cx - (wx - qx[s]!) * cz;
        if ((c0 > reach + far && c1 > reach + far) || (c0 < -reach - far && c1 < -reach - far)) continue;
        const dl = l1 - l0;
        const dc = c1 - c0;
        const per = 1 / (dl * dl + dc * dc + 1e-6);
        const tight = near - K.TIGHT;
        const sure = 1 / (1 + t * doubt);
        const much = (room[j]! > 0.8 ? K.CLOSE * 2.5 : K.CLOSE) * sure;
        const first = Math.max(0, Math.ceil((Math.min(c0, c1) - far - wideR) / LINE) + MIDDLE);
        const final = Math.min(LINES - 1, Math.floor((Math.max(c0, c1) + far + wideL) / LINE) + MIDDLE);
        for (let c = first; c <= final; c++) {
          const y = (c - MIDDLE) * LINE;
          const f = Math.max(0, Math.min(1, ((y - c0) * dc - l0 * dl) * per));
          const el = l0 + dl * f;
          let ec = c0 + dc * f - y;
          ec = ec > wideR ? ec - wideR : ec < -wideL ? ec + wideL : 0;
          const d2 = el * el + ec * ec;
          if (d2 >= far * far) continue;
          const d = Math.sqrt(d2);
          const p = s * LINES + c;
          if (d < tight) {
            cost[p]! += (K.TOUCHES + (tight - d) * 20) * sure;
            touched[p] = 1;
          } else if (d < near) cost[p]! += (K.SQUEEZES * (near - d)) / K.TIGHT * sure + much;
          else cost[p]! += much * ((far - d) / (far - near)) ** 2;
        }
      }
    }
    // Cheapest from the first station to the last.
    const p0 = o + ((from - 1) & MASK);
    const p1 = o + ((from - 2) & MASK);
    const y0 = side[p0]! / LINE + MIDDLE;
    const most = stands ? STARTS : SLANT;
    const on = stands || from - 2 < this.first[i]! ? y0 : y0 + Math.max(-1, Math.min(1, side[p0]! / LINE + MIDDLE - (side[p1]! / LINE + MIDDLE))) * 0.7;
    for (let j = 0; j < LINES; j++) {
      const off = Math.abs(j - y0);
      sums[j] = cost[j]! + K.BENDS * ((j - y0) * (j - y0) + (j - on) * (j - on)) / (stands ? 4 : 2) + (off > most + 0.5 ? NEVER * off : 0);
    }
    for (let a = 1; a < n; a++) {
      const row = a * LINES;
      for (let j = 0; j < LINES; j++) {
        let least = Infinity;
        let to = j;
        const c1 = Math.min(LINES - 1, j + SLANT);
        for (let c = Math.max(0, j - SLANT); c <= c1; c++) {
          const s = sums[row - LINES + c]! + K.BENDS * (j - c) * (j - c);
          if (s < least) {
            least = s;
            to = c;
          }
        }
        sums[row + j] = least + cost[row + j]!;
        prior[row + j] = to;
      }
    }
    let j = 0;
    const end = (n - 1) * LINES;
    for (let c = 1; c < LINES; c++) if (sums[end + c]! < sums[end + j]!) j = c;
    let free = Infinity;
    for (let a = n - 1; a >= 0; a--) {
      line[a] = j;
      if (touched[a * LINES + j] || bare[a * LINES + j]! >= NEVER) free = along[a]! - 0.6;
      j = prior[a * LINES + j]!;
    }
    return free;
  }

  /** Tells where somebody will be. */
  private tell(i: number): void {
    const { at, soonX, soonZ, soonU, last } = this;
    const s = i * SPANS;
    let u = this.done[i]!;
    let v = this.speed[i]!;
    const w = this.gait[i]!;
    for (let k = 0; k < SPANS; k++) {
      this.locate(i, u);
      soonX[s + k] = at.x;
      soonZ[s + k] = at.z;
      soonU[s + k] = u;
      for (let half = 0; half < 2; half++) {
        const on = w > v ? Math.min(w, v + (EASY * GAP) / 2) : Math.max(w, v - (EASY * GAP) / 2);
        u = Math.min(last[i]!, u + (((v + on) / 2) * GAP) / 2 / at.long);
        v = on;
      }
    }
    this.told[i] = this.count;
  }

  /** The same for whoever follows. */
  private echo(i: number, g: number): void {
    const { at, soonX, soonZ, soonU, right, back, falls } = this;
    const s = i * SPANS;
    for (let k = 0; k < SPANS; k++) {
      const filed = this.files(this.filed[i]!, this.narrow[g]!, k * GAP);
      this.locate(g, soonU[g * SPANS + k]! - (back[i]! + filed * falls[i]!) / STATION);
      soonX[s + k] = at.x - at.tz * right[i]! * (1 - filed);
      soonZ[s + k] = at.z + at.tx * right[i]! * (1 - filed);
    }
    this.told[i] = this.told[g]!;
  }

  private files(now: number, to: number, h: number): number {
    return now + Math.max(-FALLS * h, Math.min(FALLS * h, to - now));
  }

  /** A step along the way. */
  private walk(i: number, h: number): void {
    const { x, z, at, done, last, speed, gait, ends, wx, wz, left } = this;
    if (!this.near[i]) gait[i] = this.pace[i]! * this.haste;
    const v0 = speed[i]!;
    const rest = (last[i]! - done[i]!) * STATION;
    this.locate(i, done[i]!);
    let want = gait[i]!;
    // Slower round a bend, and to a place where they stop, or where nothing more is laid out.
    if (at.bend * want > BENT) want = Math.max(SLOWEST, BENT / at.bend);
    const stops = Math.sqrt(2 * STOPS * Math.max(0, rest - (ends[i] ? 0 : 0.4))) + (ends[i] ? 0.05 : 0);
    if (stops < want) want = stops;
    left[i] = ends[i] && rest < 1.5 ? rest : want ? -1 : v0 > 0 ? (v0 * v0) / 2 / EASY : -1;
    const v = v0 + Math.max(-(want < v0 - 0.5 && !gait[i] ? HARD : EASY) * h, Math.min(EASY * h, want - v0));
    done[i] = Math.min(last[i]!, done[i]! + (v * h) / at.long);
    this.first[i] = Math.max(this.first[i]!, Math.floor(done[i]!) - BEHIND);
    this.locate(i, done[i]!);
    this.step(i, at.x, at.z, h);
    speed[i] = v;
    wx[i] = at.tx * want;
    wz[i] = at.tz * want;
    if (v > 0.1) this.steer(i, Math.atan2(at.tx, at.tz), h);
    else this.spin[i] = 0;
    if (!ends[i] || done[i]! < last[i]! - 0.01) return;
    speed[i] = 0;
    left[i] = -1;
    const off = Number.isNaN(this.face[i]!) ? 0 : wrap(this.face[i]! - this.yaw[i]!);
    if (Math.abs(off) > 0.12) this.turn(i, this.face[i]!, Step.stand);
    else this.mode[i] = Step.stand;
  }

  private step(i: number, x: number, z: number, h: number): void {
    this.vx[i] = (x - this.x[i]!) / h;
    this.vz[i] = (z - this.z[i]!) / h;
    this.x[i] = x;
    this.z[i] = z;
  }

  /** Turns to where they walk, no faster than a body does. */
  private steer(i: number, to: number, h: number): void {
    const { yaw, spin } = this;
    const off = wrap(to - yaw[i]!);
    const want = Math.max(-TURNS, Math.min(TURNS, off * 5));
    spin[i] = h > TICK * 1.5 ? want : spin[i]! + Math.max(-EASES * h, Math.min(EASES * h, want - spin[i]!));
    const by = spin[i]! * h;
    yaw[i] = wrap(yaw[i]! + (Math.abs(by) > Math.abs(off) && by * off > 0 ? off : by));
  }

  /** Beside whoever leads or, where it is narrow, behind them. */
  private follow(i: number, h: number): void {
    const { at, x, z, vx, vz, speed, mode, filed, narrow, done, told, wx, wz } = this;
    const g = this.lead[i]!;
    if (this.near[i] && told[i]! < told[g]!) this.echo(i, g);
    filed[i] = this.files(filed[i]!, narrow[g]!, h);
    const u = done[g]! - (this.back[i]! + filed[i]! * this.falls[i]!) / STATION;
    this.locate(g, u);
    const right = this.right[i]! * (1 - filed[i]!);
    const ex = at.x - at.tz * right - x[i]!;
    const ez = at.z + at.tx * right - z[i]!;
    const gone = (this.gone[i] = dist(ex, ez));
    const v = mode[g] === Step.walk ? speed[g]! : 0;
    this.left[i] = -1;
    if (!this.near[i]) {
      this.step(i, x[i]! + ex, z[i]! + ez, h);
      speed[i] = v;
      if (v) this.steer(i, Math.atan2(at.tx, at.tz), h);
      return;
    }
    // Whoever leads stands: close to them is good enough.
    let dx = 0;
    let dz = 0;
    if (v > 0.1 || gone > (speed[i] ? 0.4 : CLUSTER)) {
      const most = Math.max(v + CATCHES, SLOWEST);
      // Where they are to be by the end of the step.
      dx = ex / h;
      dz = ez / h;
      const l = dist(dx, dz);
      if (l > most) {
        dx *= most / l;
        dz *= most / l;
      }
    }
    wx[i] = dx;
    wz[i] = dz;
    const ax = dx - vx[i]!;
    const az = dz - vz[i]!;
    const a = dist(ax, az);
    const k = a > HASTENS * h ? (HASTENS * h) / a : 1;
    const ux = vx[i]! + ax * k;
    const uz = vz[i]! + az * k;
    speed[i] = dist(ux, uz);
    if (speed[i]! < 0.05 && !dx && !dz) speed[i] = 0;
    this.step(i, x[i]! + (speed[i] ? ux * h : 0), z[i]! + (speed[i] ? uz * h : 0), h);
    if (speed[i]! > 0.3) this.steer(i, Math.atan2(ux, uz), h);
    else this.spin[i] = 0;
  }

  /** How far somebody may go in the direction (sin, cos) until they touch whoever is there, metres. */
  private open(i: number, sin: number, cos: number): number {
    const { x, z, half, head, next } = this;
    const ax = x[i]!;
    const az = z[i]!;
    const a1 = square(ax + NIGH);
    const b1 = square(az + NIGH);
    let free = NIGH;
    for (let b = square(az - NIGH); b <= b1; b++)
      for (let a = square(ax - NIGH); a <= a1; a++)
        for (let j = head[b * SIDE + a]!; j >= 0; j = next[j]!) {
          if (j === i) continue;
          const ox = x[j]! - ax;
          const oz = z[j]! - az;
          const on = ox * sin + oz * cos;
          const aside = oz * sin - ox * cos;
          const least = half[i]! + half[j]! - TURN_IN;
          if (on > 0 && Math.abs(aside) < least) free = Math.min(free, on - Math.sqrt(least * least - aside * aside));
        }
    return free;
  }

  /** A step of somebody who does not walk along a way. */
  private rest(i: number, h: number): void {
    const { mode, x, z, yaw, vx, vz, speed, markX, markZ, face, until, pivot, wx, wz, left } = this;
    const m = mode[i];
    if (m === Step.reach) {
      const dx = markX[i]! - x[i]!;
      const dz = markZ[i]! - z[i]!;
      const d = dist(dx, dz) || 1e-3;
      let v = Math.min(speed[i]! + EASY * h, this.sidles[i] ? 0.6 : this.pace[i]!, Math.sqrt(2 * STOPS * d));
      // Somebody has the place.
      if (this.near[i] && this.open(i, dx / d, dz / d) < Math.min(v, 0.5) * HEADWAY) v = 0;
      if (v) this.held[i] = this.count;
      else if ((this.count - this.held[i]!) * TICK > K.PATIENCE) this.stuck[i] = 1;
      left[i] = d;
      if (d < 0.015 || v * h >= d) {
        [x[i], z[i]] = [markX[i]!, markZ[i]!];
        vx[i] = vz[i] = speed[i] = wx[i] = wz[i] = this.spin[i] = 0;
        left[i] = -1;
        const off = Number.isNaN(face[i]!) ? 0 : wrap(face[i]! - yaw[i]!);
        if (Math.abs(off) > 0.12) this.turn(i, face[i]!, Step.stand);
        else mode[i] = Step.stand;
        return;
      }
      speed[i] = v;
      wx[i] = (dx / d) * v;
      wz[i] = (dz / d) * v;
      this.step(i, x[i]! + wx[i]! * h, z[i]! + wz[i]! * h, h);
      if (!this.sidles[i] && d > 0.2) this.steer(i, Math.atan2(dx, dz), h);
      return;
    }
    if (m === Step.turn) {
      const long = SHIFTS + Math.abs(pivot[i]!) / PIVOTS;
      const ease = (t: number): number => t * t * (3 - 2 * t);
      const b = Math.min(1, (until[i]! + h) / long);
      yaw[i] = wrap(yaw[i]! + pivot[i]! * (ease(b) - ease(until[i]! / long)));
      until[i] = until[i]! + h;
      if (b < 1) return;
      mode[i] = this.after[i]!;
      this.spin[i] = 0;
      return;
    }
    // Slows down, and stands.
    const v = Math.max(0, speed[i]! - 2 * h);
    left[i] = v > 0 ? (v * v) / 4 : -1;
    const k = speed[i]! > 0 ? v / speed[i]! : 0;
    speed[i] = v;
    this.step(i, x[i]! + vx[i]! * k * h, z[i]! + vz[i]! * k * h, h);
  }
}
