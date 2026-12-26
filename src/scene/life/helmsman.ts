import type { SeaChart, Track } from './fairway';
import { type Point, wrap } from './motion';
import { type Pose, Ship } from './ship';

/** Share of the engines' push that is counted on for slowing down in good time. */
const EASY = 0.26;
/** What a turn may push people aside, m/s². */
const PUSH = 0.45;
/** Seconds and steps that a lookout thinks ahead. */
const LOOK = 1.5;
const LOOKS = 34;
/** How many times heavier one has to be not to give way at all. */
const MATCH = 2.5;
/** Steps in which somebody who casts off is in the way. */
const SOON = 14;
/** How one can give way: hull widths to starboard, and share of the speed. The cheapest first. */
const WAYS: readonly (readonly [number, number])[] = [0, 1, -1, 2, -2, 3.5, -3.5].flatMap((side) => [1, 0.55, 0.2, 0].map((share) => [side, share] as const))
  .sort((a, b) => Math.abs(a[0]) + (1 - a[1]) * 3.5 - Math.abs(b[0]) - (1 - b[1]) * 3.5);

const limit = (v: number, most: number): number => Math.max(-most, Math.min(most, v));
/** Metres a second at which a ship moves over beside its way. */
const moves = (ahead: number): number => Math.max(0.12, Math.abs(ahead) * 0.16);

/** Whoever steers: keeps a ship on its way by line-of-sight guidance, slows down for bends and stops, and gives way. */
export class Helmsman {
  track: Track | null = null;
  /** Metres along the way, and on from its length after a time round. */
  s = 0;
  /** Speed at each point of it. */
  private paces = new Float32Array(0);
  /** Metres to starboard of it, now and as wanted. */
  shift = 0;
  private aim = 0;
  /** The engines are left alone. */
  private idle = false;
  /** How it gives way to others now. */
  private way = WAYS[0]!;
  /** Where it will be, and which way it will point: x, z, sine and cosine for every step ahead. */
  private readonly plan = new Float32Array(LOOKS * 4);
  private readonly trial = new Float32Array(LOOKS * 4);

  constructor(
    readonly ship: Ship,
    /** The one with more of it goes first. */
    readonly weight: number,
    public cruise: number,
  ) {}

  /** Take another way, from the place on it that is nearest or from `s`. */
  follow(track: Track, chart: SeaChart, s = track.nearest(this.ship.x, this.ship.z)): void {
    Object.assign(this, { track, s, shift: -track.port(this.ship.x, this.ship.z, s), aim: 0, way: WAYS[0] });
    if (Math.abs(this.shift) > 6) this.shift = 0;
    const { how } = this.ship;
    const paces = (this.paces = new Float32Array(track.count));
    for (let i = 0; i < track.count; i++) {
      const narrow = Math.min(1, 0.45 + Math.max(0, chart.room(track.xs[i]!, track.zs[i]!) - how.beam) / (how.length * 1.1));
      paces[i] = Math.min(this.cruise * narrow, Math.sqrt(PUSH / Math.max(1e-4, Math.abs(track.bends[i]!))));
    }
    // Slow down before it is needed.
    const n = track.count;
    for (let i = (track.closed ? 2 : 1) * n - 2; i >= 0; i--) paces[i % n] = Math.min(paces[i % n]!, Math.sqrt(paces[(i + 1) % n]! ** 2 + 2 * how.thrust * EASY * track.gap));
  }

  private pace(s: number): number {
    const { track, paces } = this;
    const i = Math.max(0, Math.floor(s / track!.gap));
    return paces[track!.closed ? i % paces.length : Math.min(paces.length - 1, i)]!;
  }

  /** One order to rudder and engines. `stop`: metres that are left until it is to lie still. `idle`: the engines are left alone. */
  steer(ship: Ship, stop?: number, idle = false): void {
    const track = this.track!;
    const { length, thrust, lag, answer } = ship.how;
    const now = track.nearest(ship.x, ship.z, this.s, Math.max(8, length * 0.6));
    this.s = track.closed ? now + Math.round((this.s - now) / track.length) * track.length : now;
    // It moves over as gently as it changes course.
    this.shift += limit(this.aim - this.shift, moves(ship.ahead) / 30);
    const off = track.port(ship.x, ship.z, this.s) + this.shift;
    const sight = Math.max(length * 2.8, ship.ahead * 4);
    const early = Math.min(lag * length * 0.6, ship.ahead * 9);
    ship.steer(track.yaw(this.s) - Math.atan(off / sight), track.bend(this.s + early));
    let want = this.pace(this.s) * this.way[1];
    if (stop !== undefined) want = Math.min(want, Math.sqrt(2 * thrust * EASY * Math.max(0, stop - ship.ahead * answer)));
    // Off its way or across it: slowly.
    want *= 1 - 0.5 * Math.min(1, Math.abs(wrap(track.yaw(this.s) - ship.course)) * 0.9);
    this.idle = idle;
    if (idle) ship.orders.power = 0;
    else ship.pace(want);
  }

  /**
   * Choose how to go on: out of a few ways to give way, the one that costs least when it is played through against what the others are about to
   * do. After Johansen, Perez and Cristofaro, "Ship Collision Avoidance and COLREGS Compliance Using Simulation-Based Control Behavior Selection"
   * (2016). `goal`: where it is coming alongside, or lies.
   */
  mind(others: readonly Helmsman[], chart: SeaChart, goal: Pose = this.ship): void {
    const { ship, track, plan, trial } = this;
    const { how } = ship;
    if (!track) {
      for (let i = 0; i < LOOKS; i++) this.put(plan, i, i < LOOKS / 3 ? ship : goal);
      return;
    }
    const near = others.filter((o) => o !== this && Math.hypot(o.ship.x - ship.x, o.ship.z - ship.z) < (how.length + o.ship.how.length) / 2 + (this.cruise + o.cruise) * LOOK * LOOKS).map((o) => [o, this.leads(o)] as const);
    let least = Infinity;
    for (const way of WAYS) {
      const [side, share] = way;
      const price = (side > 0 ? side : -1.4 * side) + (1 - share) * 3.5 + (way === this.way ? 0 : 1);
      if (price >= least) continue;
      const cost = price + this.play(side * (how.beam + 1.5), share, near, chart, least - price);
      if (cost >= least) continue;
      least = cost;
      this.way = way;
      plan.set(trial);
    }
    this.aim = this.way[0] * (how.beam + 1.5);
  }

  /** Whether none of the others is about to pass close to a place. */
  quiet({ x, z, yaw }: Pose, others: readonly Helmsman[]): boolean {
    const { length, beam } = this.ship.how;
    const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
    return others.every((o) => {
      const their = o.ship.how;
      for (let i = 0; o !== this && i < SOON; i++) {
        const [ox, oz, os, oc] = o.plan.subarray(i * 4, i * 4 + 4) as unknown as [number, number, number, number];
        if (apart(ox - x, oz - z, s, c, (length - beam) / 2, os, oc, (their.length - their.beam) / 2) < (beam + their.beam) / 2 + 3) return false;
      }
      return true;
    });
  }

  /** What it costs to go on `aside` metres to starboard of the way, at a share of the speed. It is told where that leads; `most` is as far as it looks. */
  private play(aside: number, share: number, near: readonly (readonly [Helmsman, boolean | null])[], chart: SeaChart, most: number): number {
    const { ship, trial, weight } = this;
    const track = this.track!;
    const { how } = ship;
    // Seconds it takes to get out of the way.
    const slow = this.cruise / (how.thrust * 0.6);
    let [s, v, off, cost] = [this.s, Math.max(0, ship.ahead), -track.port(ship.x, ship.z, this.s), 0];
    for (let i = 0; i < LOOKS; i++) {
      const yaw = track.yaw(s);
      const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
      const { x, z } = track.at(s, spare);
      const [ax, az] = [x - cos * off, z + sin * off];
      this.put(trial, i, { x: ax, z: az, yaw });
      if (aside && chart.room(ax, az) < how.beam / 2 + 1.2) cost += 6;
      for (const [o, lead] of near) {
        const [ox, oz, os, oc] = [o.plan[i * 4]!, o.plan[i * 4 + 1]!, o.plan[i * 4 + 2]!, o.plan[i * 4 + 3]!];
        const theirs = o.ship.how;
        const clear = 2.6 + 0.1 * (how.length + theirs.length);
        const [dx, dz] = [ox - ax, oz - az];
        const reach = (how.length + theirs.length) / 2 + clear * 2;
        if (dx * dx + dz * dz > reach * reach) continue;
        const gap = apart(dx, dz, sin, cos, (how.length - how.beam) / 2, os, oc, (theirs.length - theirs.beam) / 2) - (how.beam + theirs.beam) / 2;
        // Those who meet have each other to port.
        const wrong = sin * os + cos * oc < -0.5 && dx * cos - dz * sin < 0 && gap < clear * 2 ? 1.2 : 0;
        const risk = wrong + (gap > clear ? 0 : 3 * (1 - gap / clear) ** 2 + (gap < 1 ? 7 : 0));
        // Whoever overtakes keeps clear. Else the heavier one counts on the lighter one as long as there is time, and a ship holds its course for a boat.
        const first = lead ?? (weight === o.weight ? dx * cos - dz * sin > 0 : weight > o.weight);
        const mine = o.track && first && i * LOOK > (lead === null && weight > o.weight * MATCH ? 5 : slow) ? 0.25 : 1;
        cost += (risk * mine) / (1 + i * 0.06);
      }
      if (cost >= most) return Infinity;
      const want = this.idle ? 0 : this.pace(s) * share;
      const drag = (v / how.top) ** 2;
      v += limit((want - v) * 0.6, how.thrust * (want < v ? (this.idle ? 0 : 0.6) + drag : 1 - drag) * LOOK);
      off += limit(aside - off, moves(v) * LOOK);
      s += v * LOOK;
    }
    return cost;
  }

  /** Whether another one follows it, or it the other one; null on other courses. */
  private leads({ ship: { x, z, yaw } }: Helmsman): boolean | null {
    const { ship } = this;
    return Math.cos(yaw - ship.yaw) < 0.6 ? null : (x - ship.x) * Math.sin(ship.yaw) + (z - ship.z) * Math.cos(ship.yaw) < 0;
  }

  private put(plan: Float32Array, i: number, { x, z, yaw }: Pose): void {
    plan[i * 4] = x;
    plan[i * 4 + 1] = z;
    plan[i * 4 + 2] = Math.sin(yaw);
    plan[i * 4 + 3] = Math.cos(yaw);
  }
}

const spare: Point = { x: 0, y: 0, z: 0 };

/** Metres between two lines: one round the origin along `as`, `ac`, one round `x`, `z` along `bs`, `bc`; `a` and `b` are half their lengths. */
function apart(x: number, z: number, as: number, ac: number, a: number, bs: number, bc: number, b: number): number {
  const off = (px: number, pz: number, s: number, c: number, half: number) => {
    const t = limit(px * s + pz * c, half);
    return Math.hypot(px - s * t, pz - c * t);
  };
  const cross = as * bc - ac * bs;
  if (Math.abs(cross) > 1e-3) {
    const [u, v] = [(x * bc - z * bs) / cross, (x * ac - z * as) / cross];
    if (Math.abs(u) <= a && Math.abs(v) <= b) return 0;
  }
  return Math.min(off(x + bs * b, z + bc * b, as, ac, a), off(x - bs * b, z - bc * b, as, ac, a), off(as * a - x, ac * a - z, bs, bc, b), off(-as * a - x, -ac * a - z, bs, bc, b));
}

/** Whether a ship gets from where it is to where it is to lie, given `ease`, without passing where `clear` says no. */
export function rehearse(ship: Ship, to: Pose, ease: number, clear: (at: Pose) => boolean): boolean {
  const twin = new Ship(ship.how).copy(ship);
  for (let i = 0; i < 30 * 150; i++) {
    twin.settle(to, ease);
    twin.step(1 / 30);
    if (i % 20 === 0 && !clear(twin)) return false;
    if (i % 20 === 0 && twin.rests(to)) return true;
  }
  return false;
}
