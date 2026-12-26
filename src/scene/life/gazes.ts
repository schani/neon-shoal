import type { Walkers } from '../../engine';
import { wrap } from './motion';
import { Pose, type Post } from './pavement';
import { damp } from './world';

/** How far whoever is looked at in a scene turns their head to the other. */
const OPENED = 0.35;

/** Where people look, nod and speak on their way and while they stand. */
export class Gazes {
  private glance = 0;
  private nod = 0;

  constructor(private readonly walkers: Walkers) {}

  /** Looks about on the way. */
  wander(i: number, time: number, dt: number): void {
    this.look(i, time, false);
    this.ease(i, dt);
  }

  /** Face turned from the player, to the shops on their own side, or down. */
  avert(i: number, towards: number, dt: number): void {
    const off = wrap(towards - this.walkers.yaw[i]!);
    this.glance = Math.abs(off) > 1.9 ? 0 : -(Math.sign(off) || 1) * (0.35 + (i % 4) * 0.12);
    this.nod = -0.12 - (i % 4) * 0.07;
    this.ease(i, dt);
  }

  /** Those who walk together look at each other now and then; `beside`: whoever leads sees them. */
  chat(i: number, guide: number, right: number, beside: boolean, time: number, dt: number): void {
    const { walkers: w } = this;
    const chat = Math.sin(time * 0.4 + guide * 2.1);
    const off = wrap(Math.atan2(w.x[guide]! - w.x[i]!, w.z[guide]! - w.z[i]!) - w.yaw[i]!);
    w.glance[i] = w.glance[i]! + ((chat > 0.2 && Math.abs(off) < 2.2 ? Math.max(-0.9, Math.min(0.9, off)) : 0) - w.glance[i]!) * damp(dt, 4);
    w.nod[i] = w.nod[i]! + ((chat > 0.2 ? 0 : -0.2) - w.nod[i]!) * damp(dt, 3);
    if (beside) w.glance[guide] = w.glance[guide]! + ((chat < 0.1 ? -Math.sign(right) * 0.75 : 0) - w.glance[guide]!) * damp(dt, 4);
  }

  /** Whoever stands at a place: alone, or with `mates` who are there. */
  rest(i: number, own: number, posts: readonly Post[], there: (post: number) => boolean, time: number, dt: number): void {
    const { walkers: w } = this;
    const at = posts[own]!;
    this.look(i, time, true);
    let talk = 0;
    if (at.mates.length > 1) {
      // One speaks at a time, and the others look at them.
      const { mates } = at;
      const round = Math.floor(time / 4.3 + mates[0]! * 0.37);
      const who = mates[(round * 7 + (round >> 2)) % mates.length]!;
      // Listeners nod.
      this.nod = 0.05 * Math.sin(time * 6 + i) * (Math.sin(time * 0.9 + i * 2.4) > 0.6 ? 1 : 0);
      talk = who === own && there(mates[(mates.indexOf(who) + 1) % mates.length]!) ? 1 : 0;
      const to = posts[talk ? mates[(mates.indexOf(who) + 1 + (round % 2)) % mates.length]! : who]!;
      // Whoever is looked at keeps their face to the light.
      if (to !== at) this.glance = wrap(Math.atan2(to.x - w.x[i]!, to.z - w.z[i]!) - w.yaw[i]!) * (at.pose === Pose.host ? OPENED : 1);
    }
    w.talk[i] = w.talk[i]! + (talk - w.talk[i]!) * damp(dt, 3);
    this.ease(i, dt);
  }

  private ease(i: number, dt: number): void {
    const { walkers: w } = this;
    w.glance[i] = w.glance[i]! + (Math.max(-1, Math.min(1, this.glance)) - w.glance[i]!) * damp(dt, 3);
    w.nod[i] = w.nod[i]! + (this.nod - w.nod[i]!) * damp(dt, 3);
  }

  /** Where somebody by themselves looks for the next few seconds. */
  private look(i: number, time: number, rests: boolean): void {
    const { walkers: w } = this;
    const t = time * (0.16 + (i % 7) * 0.012) + i * 0.618;
    const [turn, f] = [Math.floor(t), t % 1];
    const pick = (Math.sin(turn * 127.1 + i * 311.7) * 43758.5) % 1;
    const chance = Math.abs(pick);
    const side = pick < 0 ? -1 : 1;
    const much = (chance * 97) % 1;
    const up = w.open[i]! > 0.5 ? 0.12 : 0.24 + much * 0.24;
    const to = (glance: number, nod: number): void => void ([this.glance, this.nod] = [glance, nod]);
    // Up from the phone or the noodles now and then.
    if (w.rapt[i]! & (rests ? 2 : 1)) chance < 0.22 ? to(side * much * 0.7, 0.3) : to(0, 0);
    else if (rests) {
      // Down; at a sign or a screen; after somebody who walks past; ahead.
      if (chance < 0.28) to(side * much * 0.35, -0.3 - much * 0.2);
      else if (chance < 0.5) to(side * (0.2 + much * 0.6), up);
      else if (chance < 0.85) to(side * (f * 1.7 - 0.85), -0.05);
      else to(side * 0.15, 0);
      // The way one's feet point; at the street before them; at a sign; at the shops to either side.
    } else if (chance < 0.3) to(0, -0.06);
    else if (chance < 0.58) to(side * much * 0.2, -0.24 - much * 0.16);
    else if (chance < 0.74) to(side * (0.15 + much * 0.5), up);
    else to(side * (0.5 + much * 0.55), -0.04);
  }
}
