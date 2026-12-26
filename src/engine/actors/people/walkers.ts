import { type Avatar, type Clip, legOf } from './assets';
import { CHANNELS, Hold, holds } from './poser';

/** Most people in the crowd at once. */
export const WALKERS = 3600;

/** What each hand does (see Hold), and the clip for those that follow one. */
export interface Arms {
  right: number;
  left: number;
  clip: number;
}

/** What somebody is about to do with their legs: `stop` slows down to stand, `turn` turns on the spot, `aside` takes a step or two without turning. */
export const Going = { walk: 0, stop: 1, stand: 2, turn: 3, aside: 4 } as const;

/** Hands that have nothing better to do. */
const idle = (h: number): boolean => h === Hold.free || h === Hold.pocket || h === Hold.crossed || h === Hold.behind || h === Hold.strap;
const linked = (h: number): boolean => h === Hold.lead || h === Hold.led;
const share = (h: number, speech: number, clasp: number): number => (idle(h) ? speech : linked(h) ? clasp : 1);
/** Goes on as before when they stop. */
const same = (a: number, b: number): boolean => a === b && a !== Hold.clip;

/** Where in a clip somebody is who goes round and round in it. */
export const frameOf = ({ fps, count }: Clip, time: number, rate: number, seed: number): number => (((time * fps * rate + seed * 977) % count) + count) % count;

/** How a walker is built and moves; fixed until they change clothes. */
export interface Gait {
  avatar: number;
  size: number;
  girth: number;
  /** Of shoulders and hips, 1 as photographed. */
  breadth: number;
  /** Bent by age, 0 to 1. */
  stoop: number;
  seed: number;
  /** Clip for walking and for standing, and what the arms do meanwhile. */
  walk: number;
  stand: number;
  /** Clip that the hands follow while they speak. */
  speech: number;
  moving: Arms;
  resting: Arms;
  /** Has a wall behind while standing. */
  leans: boolean;
  coat: number;
  /** Light of a screen in the hand. */
  screen: number;
  /** Shoulders up and head down, against the rain. */
  hunch: number;
}

/** So many rows, for the arrays of a class to be as long. */
export class Table {
  constructor(readonly count = WALKERS) {}
}

/** People who walk and stand: one row each, in flat arrays that the scene writes and the crowd reads. */
export class Walkers extends Table {
  /** One past the last row in use of those in the streets, and the first of those who stay where they are, at the end. */
  high = 0;
  low = this.count;
  /** 0 not drawn, 1 only if near, for its shadow, 2 drawn. */
  readonly seen = new Uint8Array(this.count);
  readonly x = new Float32Array(this.count);
  readonly y = new Float32Array(this.count);
  readonly z = new Float32Array(this.count);
  readonly yaw = new Float32Array(this.count);
  /** Metres per second; and by axis: whoever is seen moves by nothing else. */
  readonly speed = new Float32Array(this.count);
  readonly vx = new Float32Array(this.count);
  readonly vz = new Float32Array(this.count);
  /** The same as they would like it, were nobody in their way, and which way they want to face. */
  readonly wx = new Float32Array(this.count);
  readonly wz = new Float32Array(this.count);
  readonly face = new Float32Array(this.count);
  /** See Going. */
  readonly going = new Uint8Array(this.count);
  /** Metres until they stand while they stop, -1 otherwise. */
  readonly left = new Float32Array(this.count).fill(-1);
  /** Seconds until they may set off: their legs are still busy with a turn. Written by whoever moves the legs. */
  readonly hold = new Float32Array(this.count);
  /** Height of the street at a place near somebody. */
  ground: (i: number, x: number, z: number) => number = (i) => this.y[i]!;
  /** Share of a full step cycle done; written by whoever moves the legs, like the next two. */
  readonly step = new Float32Array(this.count);
  /** 0 walking, 1 standing. */
  readonly still = new Float32Array(this.count);
  /** The same for the legs alone, of whoever takes short steps. */
  readonly short = new Float32Array(this.count);
  /** How far the umbrella is up. */
  readonly open = new Float32Array(this.count);
  /** Where the head turns: to the left, and up. */
  readonly glance = new Float32Array(this.count);
  readonly nod = new Float32Array(this.count);
  /** Eyes on what is in their hands: 1 while walking, 2 while standing. */
  readonly rapt = new Uint8Array(this.count);
  readonly talk = new Float32Array(this.count);
  /** How firmly they hold somebody's hand (see Hold.lead). */
  readonly clasp = new Float32Array(this.count);
  readonly gaits = new Array<Gait>(this.count);

  /** How many rows are in use at most, and which is the `k`th of them. */
  get rows(): number {
    return this.high + this.count - this.low;
  }

  row(k: number): number {
    return k < this.high ? k : this.low + k - this.high;
  }

  /** Holds out a hand to whoever walks beside them. */
  reaches(i: number): boolean {
    const { right, left } = this.gaits[i].moving;
    return linked(right) || linked(left);
  }

  /** Fill the channels a slot is posed from with where somebody is by now, and leave the rest as it was. */
  carry(i: number, m: Float32Array, slot: number, clips: readonly Clip[], time: number): void {
    const { walk, stand, seed } = this.gaits[i];
    const k = slot * CHANNELS * 4;
    m[k] = this.x[i];
    m[k + 1] = this.y[i];
    m[k + 2] = this.z[i];
    m[k + 3] = this.yaw[i];
    m[k + 9] = this.step[i] * clips[walk].count;
    m[k + 11] = frameOf(clips[stand], time, 0.85 + seed * 0.3, seed);
    m[k + 14] = frameOf(clips[m[k + 13]!], time, 1, seed);
  }

  /** Fill all of them. */
  write(i: number, m: Float32Array, slot: number, clips: readonly Clip[], time: number): void {
    const g = this.gaits[i];
    const k = slot * CHANNELS * 4;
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
    m[k + 11] = frameOf(clips[g.stand], time, 0.85 + g.seed * 0.3, g.seed);
    m[k + 12] = Math.max(still * still * (3 - 2 * still), this.short[i]);
    // From one pair of arms to the other by way of none.
    const pair = still > 0.5 ? g.resting : g.moving;
    // Whoever speaks lets go of pockets and folded arms.
    const says = still > 0.5 ? this.talk[i] : 0;
    const clip = says > 0.5 ? g.speech : pair.clip;
    const right = says > 0.5 && idle(pair.right) ? Hold.clip : pair.right;
    const left = says > 0.5 && idle(pair.left) ? Hold.clip : pair.left;
    const turn = Math.abs(1 - 2 * still);
    const speech = Math.abs(1 - 2 * says);
    m[k + 13] = clip;
    m[k + 14] = frameOf(clips[clip], time, 1, g.seed);
    m[k + 15] = right ? share(pair.right, speech, this.clasp[i]) * (same(g.moving.right, g.resting.right) ? 1 : turn) : 0;
    m[k + 16] = holds(right, left);
    m[k + 17] = this.glance[i];
    m[k + 18] = this.nod[i];
    m[k + 19] = this.talk[i] * still;
    m[k + 20] = this.speed[i];
    m[k + 21] = 0;
    m[k + 22] = g.coat;
    m[k + 23] = g.leans ? -still : 0;
    m[k + 24] = 1;
    m[k + 25] = this.open[i] > 0.5 ? 0.35 : 1;
    m[k + 26] = g.screen;
    m[k + 27] = this.open[i];
    m[k + 28] = g.stoop;
    m[k + 29] = g.breadth;
    m[k + 30] = g.hunch;
    m[k + 31] = left ? share(pair.left, speech, this.clasp[i]) * (same(g.moving.left, g.resting.left) ? 1 : turn) : 0;
    m.fill(0, k + 32, k + CHANNELS * 4);
  }
}

/** Metres per second at which a clip's feet stay put on a body. */
export const paceOf = (clip: Clip, body: Avatar, size: number): number => (clip.speed * legOf(body) * size) / clip.leg;
