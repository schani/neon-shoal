import { type Avatar, type Clip, legOf } from './assets';
import { CHANNELS, Take } from './poser';

/** Most people in the crowd at once. */
export const WALKERS = 3600;

/** How a walker is built and moves; fixed until they change clothes. */
export interface Gait {
  avatar: number;
  size: number;
  girth: number;
  seed: number;
  /** Clip for walking, for standing, and for the arms while `take` is not 0. */
  walk: number;
  stand: number;
  arms: number;
  take: number;
  coat: number;
  /** Light of a screen in the hand. */
  screen: number;
}

/** People who walk and stand: one row each, in flat arrays that the scene writes and the crowd reads. */
export class Walkers {
  /** One past the last row in use. */
  high = 0;
  /** 0 not drawn, 1 only if near, for its shadow, 2 drawn. */
  readonly seen = new Uint8Array(WALKERS);
  readonly x = new Float32Array(WALKERS);
  readonly y = new Float32Array(WALKERS);
  readonly z = new Float32Array(WALKERS);
  readonly yaw = new Float32Array(WALKERS);
  /** Metres per second. */
  readonly speed = new Float32Array(WALKERS);
  /** Share of a full step cycle done. */
  readonly step = new Float32Array(WALKERS);
  /** 0 walking, 1 standing. */
  readonly still = new Float32Array(WALKERS);
  /** How far the umbrella is up. */
  readonly open = new Float32Array(WALKERS);
  readonly glance = new Float32Array(WALKERS);
  readonly talk = new Float32Array(WALKERS);
  readonly gaits: Gait[] = [];

  /** Fill the channels a slot is posed from. */
  write(i: number, m: Float32Array, slot: number, clips: readonly Clip[], time: number): void {
    const g = this.gaits[i];
    const k = slot * CHANNELS * 4;
    const frames = (c: number, rate: number): number => ((time * clips[c].fps * rate + g.seed * 977) % clips[c].count + clips[c].count) % clips[c].count;
    const still = this.still[i];
    m[k] = this.x[i];
    m[k + 1] = this.y[i];
    m[k + 2] = this.z[i];
    m[k + 3] = this.yaw[i];
    m[k + 4] = g.size;
    m[k + 5] = g.girth;
    m[k + 6] = g.seed;
    m[k + 7] = g.avatar;
    m[k + 8] = g.walk;
    m[k + 9] = this.step[i] * clips[g.walk].count;
    m[k + 10] = g.stand;
    m[k + 11] = frames(g.stand, 0.9 + g.seed * 0.2);
    m[k + 12] = still * still * (3 - 2 * still);
    m[k + 13] = g.arms;
    m[k + 14] = frames(g.arms, 1);
    // Arms at work for the standing clip come with it.
    m[k + 15] = g.take === Take.none ? 0 : g.take === Take.left ? 1 : 1 - still;
    m[k + 16] = g.take;
    m[k + 17] = this.glance[i];
    m[k + 18] = g.screen > 0.5 ? -0.1 : 0;
    m[k + 19] = this.talk[i] * still;
    m[k + 20] = this.speed[i];
    m[k + 21] = 0;
    m[k + 22] = g.coat;
    m[k + 23] = 0;
    m[k + 24] = 1;
    m[k + 25] = this.open[i] > 0.5 ? 0.35 : 1;
    m[k + 26] = g.screen;
    m[k + 27] = this.open[i];
  }
}

/** Metres per second at which a clip's feet stay put on a body. */
export const paceOf = (clip: Clip, body: Avatar, size: number): number => (clip.speed * legOf(body) * size) / clip.leg;
/** Step cycles per metre walked. */
export const cadenceOf = (clip: Clip, body: Avatar, size: number): number => clip.fps / clip.count / Math.max(0.1, paceOf(clip, body, size));
