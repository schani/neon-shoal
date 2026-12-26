import type { Stride } from './stride';
import { damp } from './world';

/** What an animal does with its head, eyes, ears and tail. Angles in radians, up and left positive. */
export interface Manner {
  look: number;
  nod: number;
  neck: number;
  /** Eyes closed, ears back, 0..1. */
  closed: number;
  ears: number;
  /** Tail: how much of a wag, and raised by. */
  wag: number;
  lift: number;
  /** Breaths a second. */
  breath: number;
  /** Licks a forepaw, shakes itself, 0..1. */
  lick: number;
  shake: number;
}
export const CALM: Manner = { look: 0, nod: 0, neck: 0, closed: 0, ears: 0, wag: 0, lift: 0, breath: 0.45, lick: 0, shake: 0 };

const RATE: Readonly<Record<keyof Manner, number>> = { look: 4.5, nod: 4.5, neck: 3, closed: 5, ears: 8, wag: 2.5, lift: 2.5, breath: 1, lick: 4, shake: 9 };
const KEYS = Object.keys(RATE) as (keyof Manner)[];
const { sin, cos, max, min } = Math;

/** Turns a manner into movement, one after the other. */
export class Bearing {
  /** As it is now, on the way to what is asked for. */
  readonly now: Manner = { ...CALM };
  /** With blinking, 0..1. */
  closed = 0;
  private time: number;
  private blink: number;
  private air = 0;

  /** `cat`: its tail moves slowly, its ears often. */
  constructor(private readonly seed: number, private readonly cat: boolean) {
    this.time = seed * 100;
    this.blink = 1 + seed * 4;
  }

  /** Settle at once. */
  set(manner: Partial<Manner>): void {
    Object.assign(this.now, CALM, manner);
  }

  /** After the stride has moved. */
  update(dt: number, stride: Stride, wanted: Partial<Manner>): void {
    const { now, cat, seed } = this;
    for (const k of KEYS) now[k] += ((wanted[k] ?? CALM[k]) - now[k]) * damp(dt, RATE[k]);
    const t = (this.time += dt);
    this.air += dt * now.breath;
    const p = stride.pose;
    const { tail } = stride;
    const going = min(1, stride.speed * 2);
    p.breath = sin(this.air * 6.2832);
    p.look = now.look + now.shake * 0.5 * sin(t * 34 + 1.4);
    p.nod = now.nod + now.lick * 0.16 * sin(t * 9) - 0.04 * going * cos(stride.phase * 12.566);
    p.neck = stride.neck + now.neck + now.lick * 0.03 * sin(t * 9);
    p.tilt = 0.06 * sin(t * 0.5 + seed * 9) * (1 - now.closed) + now.lick * 0.25 + now.shake * 0.7 * sin(t * 34);
    p.roll += now.shake * 0.24 * sin(t * 34 - 1.2);
    p.ears = min(1, now.ears + 0.35 * now.shake);
    p.twitch = max(0, sin(t * 0.7 + seed * 9) - 0.93) * 14 * sin(t * 30);
    p.lift = tail.lift + now.lift + (cat ? 0.12 : 0.05);
    p.curl = tail.curl + (cat ? 0.16 + 0.1 * sin(t * 0.9) : 0.05);
    p.wrap = tail.wrap;
    p.swing = cat ? (0.1 + now.wag) * sin(t * 1.1 + seed * 5) + 0.1 * going * sin(stride.phase * 6.2832) : now.wag * 0.75 * sin(t * 15) + 0.08 * going * sin(stride.phase * 6.2832);
    this.blink -= dt;
    if (this.blink < 0) this.blink = 2 + 5 * ((t * 0.618) % 1);
    this.closed = max(now.closed, this.blink < 0.16 ? sin((this.blink / 0.16) * Math.PI) : 0);
    if (now.lick > 0.01) this.lift(stride, now.lick);
  }

  /** The left forepaw goes up to the mouth. */
  private lift({ pose: p, rig }: Stride, share: number): void {
    const [tall] = rig.tall;
    const [side, high, far] = [0.04 * tall, (0.66 + 0.04 * sin(this.time * 9)) * tall, rig.ahead[0] + 0.38 * tall].map((v) => v * p.size) as [number, number, number];
    const [s, c] = [sin(p.yaw), cos(p.yaw)];
    const up = [p.x + s * far + c * side, p.fore + high, p.z + c * far - s * side];
    for (let k = 0; k < 3; k++) p.paws[k] = p.paws[k]! + (up[k]! - p.paws[k]!) * share;
    p.fold[0] = max(p.fold[0]!, 0.75 * share);
    p.flat[0] = p.flat[0]! * (1 - share);
  }
}
