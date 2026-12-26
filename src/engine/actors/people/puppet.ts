import { type Avatar, type Clip, legOf } from './assets';
import { CHANNELS, Hold, holds } from './poser';
import { type Gait, Going, type Walkers } from './walkers';

/** Seconds a change of clip takes. */
const FADE = 0.35;
/** Further than this in one go nobody walks, metres. */
const LEAP = 0.7;
const none = { right: 0, left: 0, clip: 0 };

interface Track {
  clip: number;
  frame: number;
}
/** What a hand does, and how far it has got there. */
interface Hand {
  hold: number;
  weight: number;
  want: number;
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
  /** Of shoulders and hips; how bent by age; drawn in against the rain. */
  breadth = 1;
  stoop = 0;
  hunch = 0;
  /** How far the umbrella is open. */
  open = 0;
  /** Stands or walks on the ground: what they are about to do (see Going), in how many metres, and which way they want to face. */
  afoot = false;
  going: number = Going.stand;
  remains = -1;
  face = 0;
  private readonly gait: Gait;
  private wasX = NaN;
  private wasZ = NaN;
  private vx = 0;
  private vz = 0;
  private a: Track = { clip: 0, frame: 0 };
  private b: Track = { clip: 0, frame: 0 };
  private mix = 1;
  private arms: Track = { clip: 0, frame: 0 };
  private readonly right: Hand = { hold: 0, weight: 0, want: 0 };
  private readonly left: Hand = { hold: 0, weight: 0, want: 0 };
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
    this.gait = { avatar, size, seed, walk: clip, stand: clip, girth: 0, breadth: 1, stoop: 0, speech: 0, moving: none, resting: none, leans: false, coat: 0, screen: 0, hunch: 0 };
  }

  /** Share of the step cycle done, or -1 when standing. */
  get step(): number {
    const c = this.clips[this.b.clip]!;
    return c.speed > 0 && this.speed > 0.1 ? this.b.frame / c.count : -1;
  }

  set step(share: number) {
    const c = this.clips[this.b.clip]!;
    if (c.speed > 0) this.b.frame = share * c.count;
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
    this.mix = 0;
    this.gait[to.speed > 0 ? 'walk' : 'stand'] = clip;
  }

  /** Tells whoever moves the legs where they are and what they are up to. */
  tell(w: Walkers, i: number): void {
    w.gaits[i] = this.gait;
    w.seen[i] = this.afoot ? 2 : 0;
    w.x[i] = this.x;
    w.y[i] = this.y;
    w.z[i] = this.z;
    w.yaw[i] = this.yaw;
    w.vx[i] = w.wx[i] = this.vx;
    w.vz[i] = w.wz[i] = this.vz;
    w.speed[i] = Math.sqrt(this.vx * this.vx + this.vz * this.vz);
    w.face[i] = this.face;
    w.going[i] = this.going;
    w.left[i] = this.remains;
    w.glance[i] = this.lookYaw;
  }

  /** What the hands do from now on (see Hold), and the clip for those that follow one. */
  hold(right: number, left: number, clip: number): void {
    const stale = this.arms.clip !== clip;
    for (const [hand, hold] of [[this.right, right], [this.left, left]] as const) {
      // Whatever it did comes to an end first.
      if (hand.hold !== hold || (hold === Hold.clip && stale)) hand.want = 0;
      if (hand.weight < 0.05) hand.hold = hold;
      if (hand.hold === hold && !(hold === Hold.clip && stale)) hand.want = hold ? 1 : 0;
    }
    if (stale && [this.right, this.left].every((h) => h.hold !== Hold.clip || h.weight < 0.05)) this.arms = { clip, frame: (this.seed * 331) % this.clips[clip]!.count };
  }

  /** How far a hand has got with something. */
  holding(hold: number): number {
    return Math.max(...[this.right, this.left].map((h) => (h.hold === hold ? h.weight : 0)));
  }

  advance(dt: number): void {
    const { x, z } = this;
    if (dt > 0) {
      const [dx, dz] = [x - this.wasX, z - this.wasZ];
      if (dx * dx + dz * dz < LEAP * LEAP) {
        const k = 1 - Math.exp(-12 * dt);
        this.vx += (dx / dt - this.vx) * k;
        this.vz += (dz / dt - this.vz) * k;
      } else [this.vx, this.vz] = [Math.sin(this.yaw) * this.speed, Math.cos(this.yaw) * this.speed];
      [this.wasX, this.wasZ] = [x, z];
    }
    this.mix = Math.min(1, this.mix + dt / FADE);
    for (const t of [this.a, this.b]) {
      const c = this.clips[t.clip]!;
      // Feet follow the ground; within reason, or slow walkers would moonwalk.
      const rate = c.speed > 0 ? Math.min(1.7, Math.max(this.speed > 0.02 ? 0.35 : 0, this.speed / this.paceOf(t.clip))) : 0.85 + this.seed * 0.3;
      t.frame = (t.frame + dt * c.fps * rate) % c.count;
    }
    const w = this.arms;
    w.frame = (w.frame + dt * this.clips[w.clip]!.fps) % this.clips[w.clip]!.count;
    for (const h of [this.right, this.left]) h.weight += Math.max(-dt * 3, Math.min(dt * 3, h.want - h.weight));
  }

  write(m: Float32Array, i: number): void {
    let k = i * CHANNELS * 4;
    const { a, b, arms: c, right, left } = this;
    const eased = this.mix * this.mix * (3 - 2 * this.mix);
    const reach = ({ weight }: Hand): number => weight * weight * (3 - 2 * weight);
    for (const v of [
      this.x, this.y, this.z, this.yaw,
      this.size, this.girth, this.seed, this.avatar,
      a.clip, a.frame, b.clip, b.frame,
      eased, c.clip, c.frame, reach(right),
      holds(right.hold, left.hold), this.lookYaw, this.lookPitch, this.talk,
      this.speed, Math.max(-0.08, Math.min(0.08, this.turn * this.speed * 0.03)), this.coat, this.seated,
      this.presence, this.soaked, this.screen, this.open,
      this.stoop, this.breadth, this.hunch, reach(left),
    ])
      m[k++] = v;
    m.fill(0, k, (i + 1) * CHANNELS * 4);
  }
}
