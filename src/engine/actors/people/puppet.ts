import { type Avatar, type Clip, legOf } from './assets';
import { CARRY, CHANNELS, Take } from './poser';

/** Seconds a change of clip takes. */
const FADE = 0.35;

interface Track {
  clip: number;
  frame: number;
}

/** Plays clips on one body: cross-fades, feet that match the ground, arms taken over for things in hand. */
export class Puppet {
  x = 0;
  y = 0;
  z = 0;
  yaw = 0;
  turn = 0;
  speed = 0;
  lookYaw = 0;
  lookPitch = 0;
  talk = 0;
  seated = 0;
  /** Something long, whose hem follows the legs: 0 none, 0.5 clear, 1 opaque. */
  coat = 0;
  girth = 0;
  presence = 1;
  /** 0 dry, 1 out in the rain. */
  soaked = 1;
  /** Light of a screen in the hand. */
  screen = 0;
  /** Something hangs from the right hand. */
  carries = false;
  /** How far the umbrella is open. */
  open = 0;
  private a: Track = { clip: 0, frame: 0 };
  private b: Track = { clip: 0, frame: 0 };
  private mix = 1;
  private arms: Track & { take: number; weight: number; want: number } = { clip: 0, frame: 0, take: Take.right, weight: 0, want: 0 };
  private readonly leg: number;

  constructor(
    private readonly clips: readonly Clip[],
    readonly avatar: number,
    body: Avatar,
    readonly size: number,
    readonly seed: number,
    clip: number,
  ) {
    this.leg = legOf(body) * size;
    const c = clips[clip]!;
    this.a = { clip, frame: seed * 977 % c.count };
    this.b = { ...this.a };
  }

  get playing(): number {
    return this.b.clip;
  }

  /** Share of the step cycle done, or -1 when standing. */
  get step(): number {
    const c = this.clips[this.b.clip]!;
    return c.speed > 0 && this.speed > 0.1 ? this.b.frame / c.count : -1;
  }

  /** Metres per second at which a clip's feet stay put on this body. */
  paceOf(clip: number): number {
    const c = this.clips[clip]!;
    return (c.speed * this.leg) / c.leg;
  }

  play(clip: number): void {
    if (this.b.clip === clip) return;
    const from = this.clips[this.b.clip]!;
    const to = this.clips[clip]!;
    // A fade cut short continues from whichever pose weighs more.
    if (this.mix > 0.5) this.a = { ...this.b };
    // Gaits meet in step.
    const inStep = from.speed > 0 && to.speed > 0;
    this.b = { clip, frame: inStep ? (this.b.frame / from.count) * to.count : (this.seed * 541) % to.count };
    this.mix = this.mix > 0.5 ? 0 : 1 - this.mix;
  }

  /** Hand some bones to another clip, or give them back with weight 0. */
  hold(take: number, clip: number, weight = 1): void {
    if (weight > 0) {
      if (this.arms.clip !== clip || this.arms.take !== take) {
        if (this.arms.weight > 0.05) {
          // Lower the arms first.
          this.arms.want = 0;
          return;
        }
        this.arms = { clip, frame: (this.seed * 331) % this.clips[clip]!.count, take, weight: this.arms.weight, want: weight };
      }
    }
    this.arms.want = weight;
  }

  get holding(): number {
    return this.arms.weight;
  }

  advance(dt: number): void {
    this.mix = Math.min(1, this.mix + dt / FADE);
    for (const t of [this.a, this.b]) {
      const c = this.clips[t.clip]!;
      // Feet follow the ground; within reason, or slow walkers would moonwalk.
      const rate = c.speed > 0 ? Math.min(1.7, Math.max(this.speed > 0.02 ? 0.35 : 0, this.speed / this.paceOf(t.clip))) : 0.9 + this.seed * 0.2;
      t.frame = (t.frame + dt * c.fps * rate) % c.count;
    }
    const w = this.arms;
    w.frame = (w.frame + dt * this.clips[w.clip]!.fps) % this.clips[w.clip]!.count;
    w.weight += Math.max(-dt * 3, Math.min(dt * 3, w.want - w.weight));
  }

  write(m: Float32Array, i: number): void {
    let k = i * CHANNELS * 4;
    const { a, b, arms: c } = this;
    const eased = this.mix * this.mix * (3 - 2 * this.mix);
    const reach = c.weight * c.weight * (3 - 2 * c.weight);
    for (const v of [
      this.x, this.y, this.z, this.yaw,
      this.size, this.girth, this.seed, this.avatar,
      a.clip, a.frame, b.clip, b.frame,
      eased, c.clip, c.frame, reach,
      c.take + (this.carries ? CARRY : 0), this.lookYaw, this.lookPitch, this.talk,
      this.speed, Math.max(-0.08, Math.min(0.08, this.turn * this.speed * 0.03)), this.coat, this.seated,
      this.presence, this.soaked, this.screen, this.open,
    ])
      m[k++] = v;
  }
}
