import type { Rig } from '../../engine';
import { DECK_Y } from '../../model';
import type { Body, Footing } from './footing';
import { wrap } from './motion';
import { type Pose, Stride } from './stride';
import { damp, facing } from './world';

/** Metres ahead it looks for whoever is in its way. */
const AHEAD = 0.55;
/** Seconds it waits for them before it goes another way. */
const WAITS = 1.6;

/** A cat or dog on its way through the streets: round what stands there, and not into anybody. */
export class Roamer implements Body {
  readonly stride: Stride;
  /** Half as wide as the body, with a little room. */
  readonly girth: number;
  /** How far it reaches. */
  readonly r: number;
  private way: number[] = [];
  private waited = 0;
  private pace = 0;

  constructor(readonly rig: Rig, readonly footing: Footing, readonly size: number, lithe: number) {
    this.stride = new Stride(rig, footing, lithe);
    this.stride.pose.size = size;
    this.girth = rig.tall[0] * 0.36 * size;
    this.r = rig.tall[0] * 0.75 * size;
  }

  get x(): number {
    return this.stride.pose.x;
  }
  get z(): number {
    return this.stride.pose.z;
  }
  /** Metres per second it really goes. */
  get speed(): number {
    return this.pace;
  }
  get going(): boolean {
    return this.way.length > 0;
  }

  place(x: number, z: number, yaw: number, hold: Pose): void {
    this.stride.place(x, DECK_Y, z, yaw, hold);
    this.halt();
    this.pace = 0;
  }

  halt(): void {
    this.way.length = 0;
    this.waited = 0;
  }

  /** Sets out for a place. False if there is no way. */
  head(x: number, z: number, near?: number): boolean {
    // With room for nose and tail where it bends.
    const way = this.footing.way(this.x, this.z, x, z, this.girth * 1.4, near);
    this.way = way ?? [];
    this.waited = 0;
    return !!way?.length;
  }

  /** Moves on at up to `fast` metres per second, or turns towards `face` on the spot. False once it is there or cannot go on. */
  update(dt: number, fast: number, face: number | null = null): boolean {
    const { way, stride, footing, girth } = this;
    const { pose: p } = stride;
    let [want, off] = [0, 0];
    const up = p.front > 0.8 && p.back > 0.8;
    if (way.length) {
      while (way.length > 2 && Math.hypot(way[0]! - p.x, way[1]! - p.z) < 0.18) way.splice(0, 2);
      const [dx, dz] = [way[0]! - p.x, way[1]! - p.z];
      const left = Math.hypot(dx, dz);
      let rest = left;
      for (let k = 2; k < way.length; k += 2) rest += Math.hypot(way[k]! - way[k - 2]!, way[k + 1]! - way[k - 1]!);
      if (rest < 0.09) way.length = 0;
      else {
        off = wrap(facing(dx, dz) - p.yaw);
        want = Math.min(fast, 0.12 + rest * 1.6) * Math.max(0.12, Math.cos(Math.min(1.5, Math.abs(off))));
        // Slower where the way bends.
        if (Math.abs(off) > 0.5 && left < 0.5) want = Math.min(want, 0.4);
        const s = Math.sin(p.yaw);
        const c = Math.cos(p.yaw);
        const nose = this.rig.ahead[0] * this.size;
        const reach = nose + AHEAD * (0.6 + this.pace);
        const room = Math.min(...[nose, reach].map((o) => footing.gap(p.x + s * o, p.z + c * o, girth, this)));
        if (room < 0.05) {
          want = 0;
          this.waited += dt;
          if (this.waited > WAITS) this.halt();
        } else this.waited = Math.max(0, this.waited - dt);
      }
    } else if (face !== null) {
      const turn = wrap(face - p.yaw);
      if (Math.abs(turn) > 0.3 || Math.abs(stride.turning) > 0.3) off = turn;
    }
    if (!up) [want, off] = [0, 0];
    this.pace += (want - this.pace) * damp(dt, want > this.pace ? 3 : 7);
    if (this.pace < 0.02 && !want) this.pace = 0;
    if (this.pace) {
      // Neither body nor forepaws go where nothing can stand, whatever the bend.
      const step = Math.max(0.05, this.pace * dt);
      const free = (o: number): boolean => footing.passable(p.x + Math.sin(p.yaw) * o, p.z + Math.cos(p.yaw) * o, girth * 0.8);
      const front = this.rig.homes[0]![1] * this.size;
      if (!free(front + step) || (free(0) && !free(step))) {
        this.pace = 0;
        if (Math.abs(off) < 0.4 && (this.waited += dt * 2) > WAITS) this.halt();
      }
    }
    stride.speed = this.pace;
    const most = 1.6 + this.pace * 1.2;
    const turning = Math.max(-most, Math.min(most, off * 4));
    stride.turning += (turning - stride.turning) * damp(dt, 9);
    if (!off && Math.abs(stride.turning) < 0.05) stride.turning = 0;
    stride.update(dt);
    return way.length > 0;
  }
}
