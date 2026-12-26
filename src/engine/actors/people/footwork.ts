import { type Avatar, type Clip, legOf, type PeopleAssets } from './assets';
import { restOf, TOES } from './poser';

/** What a point of the sole does in a frame: bits of the last row of the recording, left foot; two further on for the right one. */
const [HEEL_DOWN, BALL_DOWN] = [1, 2];
/** Bone of the left thigh; the right one, and what follows it. */
const THIGH = 14;
const LEG = 4;
/** In the frame of a foot: the sole below the heel. */
const HEEL = [0.1, -0.045] as const;
/** Metres that count as much as one metre a second when poses are compared. */
const HASTE = 0.1;

/** Where a foot is, seen from the ground under the pelvis, for a body of size 1: ball, way it points, metres from heel to ball on the ground, heights of the heel and of the tip of the shoe. */
export interface Foot {
  x: number;
  y: number;
  z: number;
  yaw: number;
  long: number;
  heel: number;
  tip: number;
}
export const footAt = (): Foot => ({ x: 0, y: 0, z: 0, yaw: 0, long: 0, heel: 0, tip: 0 });

/** What feet do in the recordings, on anybody's legs. */
export class Footwork {
  readonly clips: readonly Clip[];
  readonly avatars: readonly Avatar[];
  private readonly names: ReadonlyMap<string, number>;
  private readonly data: Int16Array;
  private readonly frames: number;
  /** Row after those of the bones: way of the body, its turn, and what stands. */
  private readonly course: number;
  private readonly bones: number;
  private readonly unit: number;
  private readonly rest: Float32Array;
  private readonly legs: readonly number[];
  /** Per frame and foot: frames until it no longer stands, and until it does. */
  private readonly waits: Uint8Array;
  /** Per body and clip, NaN until asked for. */
  private readonly offs: Float32Array;
  /** Ball at rest: its height, and how far it lies before the pelvis and the heel. */
  private readonly balls: readonly { y: number; z: number; long: number }[];
  /** From each ball to the tip of the shoe, in the frame of the toes. */
  private readonly tips: readonly (readonly [number, number, number])[];
  /** Rotations: of the pelvis, and one after the other down a leg. */
  private readonly q = new Float64Array(8);

  constructor({ clips, motion, frames, moved, reach, avatars, parents }: Pick<PeopleAssets, 'clips' | 'motion' | 'frames' | 'moved' | 'reach' | 'avatars' | 'parents'>) {
    this.clips = clips;
    this.avatars = avatars;
    this.names = new Map(clips.map((c, i) => [c.name, i]));
    this.data = new Int16Array(motion.buffer, motion.byteOffset, motion.length * 2);
    this.frames = frames;
    this.course = moved + 1;
    this.bones = parents.length;
    this.unit = reach / 32767;
    this.rest = restOf({ avatars, parents });
    this.legs = avatars.map(legOf);
    this.offs = new Float32Array(avatars.length * clips.length).fill(NaN);
    this.balls = avatars.map(({ bind }) => {
      const [pelvis, ankle, ball] = [bind[0]!, bind[THIGH + 2]!, bind[THIGH + 3]!];
      return { y: ball[1]!, z: ball[2]! - pelvis[2]!, long: Math.hypot(ball[0]! - ankle[0]!, ball[2]! - ankle[2]!) - HEEL[1] };
    });
    this.waits = new Uint8Array(frames * 4);
    clips.forEach(({ first, count, once }, clip) => {
      for (let kind = 0; kind < 4; kind++) {
        let wait = once ? 1 : count;
        // Twice round, for loops.
        for (let k = (once ? 1 : 2) * count - 1; k >= 0; k--) {
          this.waits[(first + (k % count)) * 4 + kind] = Math.min(255, wait);
          wait = this.stands(clip, k % count, kind >> 1) > 0 === (kind & 1) > 0 ? 1 : wait + 1;
        }
      }
    });
    this.tips = avatars.flatMap(({ bind }) =>
      [0, LEG].map((side) => {
        const [ankle, [bx, by, bz, qx, qy, qz, qw]] = [bind[THIGH + side + 2]!, bind[THIGH + side + 3] as [number, number, number, number, number, number, number]];
        const l = Math.hypot(bx - ankle[0]!, bz - ankle[2]!);
        const [x, y, z] = [((bx - ankle[0]!) / l) * TOES, -by, ((bz - ankle[2]!) / l) * TOES];
        const [tx, ty, tz] = [2 * (qz * y - qy * z), 2 * (qx * z - qz * x), 2 * (qy * x - qx * y)];
        return [x + qw * tx - qy * tz + qz * ty, y + qw * ty - qz * tx + qx * tz, z + qw * tz - qx * ty + qy * tx] as const;
      }),
    );
  }

  find(name: string): number {
    return this.names.get(name)!;
  }

  ball(avatar: number): { y: number; z: number; long: number } {
    return this.balls[avatar]!;
  }

  /** Metres of a body of size 1 for each of the recorded one. */
  scale(avatar: number, clip: number): number {
    return this.legs[avatar]! / this.clips[clip]!.leg;
  }

  /** Metres per second at which a clip's feet stay put on a body of size 1. */
  pace(avatar: number, clip: number): number {
    return this.clips[clip]!.speed * this.scale(avatar, clip);
  }

  private at(clip: number, frame: number, k: number): number {
    const { first, count } = this.clips[clip]!;
    return this.data[(this.course * this.frames + first + Math.max(0, Math.min(count - 1, frame))) * 4 + k]!;
  }

  /** Metres that the recorded body has gone by a frame, and radians it has turned. */
  gone(clip: number, frame: number): number {
    const i = Math.floor(frame);
    const a = this.at(clip, i, 1);
    return (a + (this.at(clip, i + 1, 1) - a) * (frame - i)) * this.unit;
  }

  turned(clip: number, frame: number): number {
    const i = Math.floor(frame);
    const a = this.at(clip, i, 2);
    return ((a + (this.at(clip, i + 1, 2) - a) * (frame - i)) * 4) / 32767;
  }

  /** The first frame from one on by which the body has gone so far, or turned. */
  reaches(clip: number, from: number, value: number, of: 'gone' | 'turned'): number {
    const last = this.clips[clip]!.count - 1;
    const s = Math.sign(this[of](clip, last)) || 1;
    let i = Math.floor(from);
    if (s * this[of](clip, from) >= s * value) return from;
    while (i < last && s * this[of](clip, i + 1) < s * value) i++;
    if (i >= last) return last;
    const [a, b] = [this[of](clip, i), this[of](clip, i + 1)];
    return Math.max(from, i + (value - a) / (b - a || 1));
  }

  /** Whether a foot stands: 1 on the heel, 2 on the ball, 3 on both. */
  stands(clip: number, frame: number, side: number): number {
    return (this.at(clip, Math.floor(frame), 3) >> (side * 2)) & (HEEL_DOWN | BALL_DOWN);
  }

  /** Frames until a foot stands again, or no longer. */
  until(clip: number, frame: number, side: number, down: boolean): number {
    const { first, count } = this.clips[clip]!;
    const i = Math.floor(frame);
    return this.waits[(first + Math.min(count - 1, i)) * 4 + side * 2 + (down ? 1 : 0)]! - (frame - i);
  }

  /** How far above the ground a clip carries the balls of somebody's feet when they stand. */
  off(avatar: number, clip: number): number {
    const k = avatar * this.clips.length + clip;
    if (!Number.isNaN(this.offs[k])) return this.offs[k]!;
    const foot = footAt();
    let [sum, n] = [0, 0];
    for (let f = 0; f < this.clips[clip]!.count; f += 3)
      for (let side = 0; side < 2; side++)
        if (this.stands(clip, f, side) === 3) {
          sum += this.foot(avatar, clip, f, side, foot).y;
          n++;
        }
    return (this.offs[k] = n ? sum / n - this.balls[avatar]!.y : 0);
  }

  /** Rotation of a row between two frames, after the one at `o`. */
  private turn(row: number, i: number, j: number, t: number, first: boolean): void {
    const { data, q } = this;
    const a = (row * this.frames + i) * 4;
    const b = (row * this.frames + j) * 4;
    const ax = data[a]!;
    const ay = data[a + 1]!;
    const az = data[a + 2]!;
    const aw = data[a + 3]!;
    const s = ax * data[b]! + ay * data[b + 1]! + az * data[b + 2]! + aw * data[b + 3]! < 0 ? -t : t;
    const r = 1 - t;
    const x = ax * r + data[b]! * s;
    const y = ay * r + data[b + 1]! * s;
    const z = az * r + data[b + 2]! * s;
    const w = aw * r + data[b + 3]! * s;
    const l = 1 / Math.sqrt(x * x + y * y + z * z + w * w);
    if (first) {
      q[0] = x * l;
      q[1] = y * l;
      q[2] = z * l;
      q[3] = w * l;
      return;
    }
    const px = q[0]!;
    const py = q[1]!;
    const pz = q[2]!;
    const pw = q[3]!;
    q[0] = (pw * x + px * w + py * z - pz * y) * l;
    q[1] = (pw * y + py * w + pz * x - px * z) * l;
    q[2] = (pw * z + pz * w + px * y - py * x) * l;
    q[3] = (pw * w - px * x - py * y - pz * z) * l;
  }

  /** Adds a vector, turned by where the chain has got to. */
  private go(p: Foot, vx: number, vy: number, vz: number): void {
    const { q } = this;
    const x = q[0]!;
    const y = q[1]!;
    const z = q[2]!;
    const w = q[3]!;
    const tx = 2 * (y * vz - z * vy);
    const ty = 2 * (z * vx - x * vz);
    const tz = 2 * (x * vy - y * vx);
    p.x += vx + w * tx + y * tz - z * ty;
    p.y += vy + w * ty + z * tx - x * tz;
    p.z += vz + w * tz + x * ty - y * tx;
  }

  /** Where a clip has a foot; the same as poser.ts makes of it. */
  foot(avatar: number, clip: number, frame: number, side: number, out: Foot): Foot {
    const { data, rest, q } = this;
    const { first, count, once } = this.clips[clip]!;
    const at = once ? Math.max(0, Math.min(count - 1, frame)) : ((frame % count) + count) % count;
    const f = Math.min(count - 1, Math.floor(at));
    const t = at - f;
    const i = first + f;
    const j = first + (f + 1 < count ? f + 1 : once ? f : 0);
    const scale = this.scale(avatar, clip) * this.unit;
    out.x = (data[i * 4]! + (data[j * 4]! - data[i * 4]!) * t) * scale;
    out.y = (data[i * 4 + 1]! + (data[j * 4 + 1]! - data[i * 4 + 1]!) * t) * scale;
    out.z = (data[i * 4 + 2]! + (data[j * 4 + 2]! - data[i * 4 + 2]!) * t) * scale;
    this.turn(1, i, j, t, true);
    const b0 = avatar * this.bones;
    for (let k = 0; k < 3; k++) {
      const bone = THIGH + side * LEG + k;
      const r = (b0 + bone) * 12;
      this.go(out, rest[r]!, rest[r + 1]!, rest[r + 2]!);
      this.turn(bone + 1, i, j, t, false);
    }
    const ax = out.x;
    const ay = out.y;
    const az = out.z;
    this.go(out, HEEL[0], HEEL[1], 0);
    const hx = out.x;
    const hz = out.z;
    out.heel = out.y;
    out.x = ax;
    out.y = ay;
    out.z = az;
    const r = (b0 + THIGH + side * LEG + 3) * 12;
    this.go(out, rest[r]!, rest[r + 1]!, rest[r + 2]!);
    out.long = Math.sqrt((out.x - hx) ** 2 + (out.z - hz) ** 2);
    const x = q[0]!;
    const y = q[1]!;
    const z = q[2]!;
    const w = q[3]!;
    // The way ahead is their second axis.
    out.yaw = Math.atan2(2 * (x * y - w * z), 2 * (y * z + w * x));
    const bx = out.x;
    const by = out.y;
    const bz = out.z;
    this.turn(THIGH + side * LEG + 4, i, j, t, false);
    const tip = this.tips[avatar * 2 + side]!;
    this.go(out, tip[0], tip[1], tip[2]);
    out.tip = out.y;
    out.x = bx;
    out.y = by;
    out.z = bz;
    return out;
  }

  private readonly pair = [footAt(), footAt()] as const;
  /** How unlike a frame of a clip is to feet at `now`, moving by `speed`: x, y, z of the left one, then of the right one. */
  private unlike(avatar: number, clip: number, frame: number, now: ArrayLike<number>, speed: ArrayLike<number>): number {
    const { fps } = this.clips[clip]!;
    const [a, b] = this.pair;
    let sum = 0;
    for (let side = 0; side < 2; side++) {
      this.foot(avatar, clip, frame, side, a);
      this.foot(avatar, clip, frame + 1, side, b);
      const o = side * 3;
      sum += (a.x - now[o]!) ** 2 + (a.y - now[o + 1]!) ** 2 + (a.z - now[o + 2]!) ** 2;
      sum += (((b.x - a.x) * fps - speed[o]!) ** 2 + ((b.y - a.y) * fps - speed[o + 1]!) ** 2 + ((b.z - a.z) * fps - speed[o + 2]!) ** 2) * HASTE * HASTE;
    }
    return sum;
  }

  /** The frame between two at which a clip goes on best from there, and what it costs; `more` adds to the cost of each. */
  match(avatar: number, clip: number, from: number, to: number, now: ArrayLike<number>, speed: ArrayLike<number>, more: (frame: number) => number = () => 0): { frame: number; cost: number } {
    let [frame, cost] = [from, Infinity];
    for (let f = from; f <= to; f++) {
      const c = this.unlike(avatar, clip, f, now, speed) + more(f);
      if (c < cost) [frame, cost] = [f, c];
    }
    return { frame, cost };
  }
}
