import { Posture, type Rig } from '../../engine';

const TAU = Math.PI * 2;

/** Where everything is when an animal keeps still: see `Posture`. Homes of the paws: to the outside and ahead of where they stand. */
interface Hold {
  front: number;
  back: number;
  lean: number;
  /** The back rounded, the neck raised. */
  arch: number;
  neck: number;
  foreOut: number;
  foreAhead: number;
  hindOut: number;
  hindAhead: number;
  /** Forelegs and hind feet on the ground, forepaws tucked in. */
  arms: number;
  hocks: number;
  tuck: number;
  lift: number;
  curl: number;
  wrap: number;
}
export type Pose = 'stand' | 'sit' | 'lie' | 'loaf' | 'crouch' | 'bow';

const STAND: Hold = { front: 1, back: 1, lean: 0, arch: 0, neck: 0, foreOut: 0, foreAhead: 0, hindOut: 0, hindAhead: 0, arms: 0, hocks: 0, tuck: 0, lift: 0, curl: 0, wrap: 0 };

const KEYS = Object.keys(STAND) as (keyof Hold)[];

/** The poses of a body with these legs. `lithe` 0..1: how round its back gets. */
export function holdsOf(rig: Rig, lithe: number): Record<Pose, Hold> {
  const round = 0.42 + 0.35 * lithe;
  const [shoulder] = rig.tall;
  const [shoulderZ] = rig.ahead;
  const [upper, lower, hand] = rig.limbs[0] as [number, number, number];
  const foot = rig.limbs[1]![2]!;
  const [foreZ, hindZ] = [rig.homes[0]![1], rig.homes[2]![1]];
  const down = 0.42 * shoulder;
  const elbow = Math.sqrt(Math.max(0, upper ** 2 - (down - 0.12 * shoulder) ** 2));
  /** Hind feet flat under hips that low, seen from where they stand. */
  const hocks = (front: number, back: number, arch: number): number => shoulderZ - rig.behind(front, back, arch) + foot - hindZ;
  return {
    stand: STAND,
    sit: { ...STAND, front: 1.05, back: 0.38, arch: round, neck: -0.05, hindOut: 0.03, hindAhead: hocks(1.05, 0.38, round), hocks: 1, lift: -0.2, wrap: 0.85 },
    lie: { ...STAND, front: 0.42, back: 0.36, arch: 0.1, neck: 0.1, foreOut: 0.02, foreAhead: shoulderZ - elbow + lower + hand * 0.9 - foreZ, arms: 1, hindOut: 0.12, hindAhead: hocks(0.42, 0.36, 0.1), hocks: 1, wrap: 0.5 },
    loaf: { ...STAND, front: 0.42, back: 0.39, arch: 0.25, neck: 0.15, foreOut: -0.05, foreAhead: shoulderZ - elbow + lower * 0.5 - foreZ, tuck: 1, hindOut: 0.05, hindAhead: hocks(0.42, 0.39, 0.25), hocks: 1, wrap: 1 },
    crouch: { ...STAND, front: 0.8, back: 0.86, neck: -0.25 },
    bow: { ...STAND, front: 0.46, lean: -0.1 * shoulder, neck: 0.35, foreOut: 0, foreAhead: 0.75 * lower, arms: 0.9, lift: 0.5 },
  };
}

/** The ground. */
export interface Surface {
  /** At a point near a height. */
  height(x: number, y: number, z: number): number;
  /** Where a paw had better come down for a point, or null if there is no ground near it. */
  foothold(x: number, z: number): readonly [number, number] | null;
}

interface Paw {
  /** Where it left the ground, where it comes down as far as one sees, and where it ought to. */
  from: [number, number, number];
  to: [number, number, number];
  goal: readonly [number, number];
  /** Of the way between, 1 on the ground. */
  t: number;
  /** Seconds in the air. */
  time: number;
}

const { sin, cos, min, max, hypot } = Math;
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const ease = (a: number, b: number, v: number): number => {
  const t = min(1, max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** Walks a body over the ground: every paw stays where it was put until it is lifted for the next step. */
export class Stride {
  readonly pose = new Posture();
  /** Metres and radians per second it goes and turns. */
  speed = 0;
  turning = 0;
  hold: Pose = 'stand';
  /** Of a step, 0..1. */
  phase = 0;
  private readonly held: Hold;
  private readonly holds: Record<Pose, Hold>;
  private readonly paws: Paw[];

  /** `lithe`: 1 for a cat, with its long strides and round back, 0 for a dog. */
  constructor(readonly rig: Rig, private readonly surface: Surface, private readonly lithe = 0) {
    this.holds = holdsOf(rig, lithe);
    this.held = { ...STAND };
    this.paws = rig.homes.map(() => ({ from: [0, 0, 0], to: [0, 0, 0], goal: [0, 0], t: 1, time: 1 }));
  }

  /** Stand somewhere at once, holding still in a pose. */
  place(x: number, y: number, z: number, yaw: number, hold: Pose = 'stand'): void {
    const { pose: p } = this;
    Object.assign(p, { x, y, z, yaw });
    this.hold = hold;
    this.speed = this.turning = 0;
    Object.assign(this.held, this.holds[hold]);
    for (let i = 0; i < 4; i++) {
      const paw = this.paws[i]!;
      const [hx, hz] = this.home(i, x, z, yaw);
      const [px, pz] = this.surface.foothold(hx, hz) ?? [hx, hz];
      paw.to = [px, this.surface.height(px, y, pz), pz];
      paw.t = 1;
    }
    p.fore = (this.paws[0]!.to[1] + this.paws[1]!.to[1]) / 2;
    p.rear = (this.paws[2]!.to[1] + this.paws[3]!.to[1]) / 2;
    this.settle(0);
  }

  /** Where a paw belongs if the body is there. */
  private home(i: number, x: number, z: number, yaw: number): [number, number] {
    const { held, pose: { size }, rig } = this;
    const [out, ahead] = i < 2 ? [held.foreOut, held.foreAhead] : [held.hindOut, held.hindAhead];
    const side = i % 2 ? -1 : 1;
    const u = (rig.homes[i]![0] + side * out * rig.tall[0]) * size;
    // On the move they come down around the point below shoulder or hip.
    const v = (rig.homes[i]![1] + ahead + (rig.ahead[+(i > 1)]! - rig.homes[i]![1]) * 0.7 * this.swayed) * size;
    const [s, c] = [sin(yaw), cos(yaw)];
    return [x + u * c + v * s, z - u * s + v * c];
  }

  /** The ground lies differently now. */
  land(): void {
    for (const { to } of this.paws) to[1] = this.surface.height(to[0], to[1], to[2]);
    this.settle(0);
  }

  /** Metres a paw is from where it belongs. */
  private off(i: number): number {
    const { pose: p } = this;
    const [x, z] = this.home(i, p.x, p.z, p.yaw);
    return hypot(x - this.paws[i]!.to[0], z - this.paws[i]!.to[2]);
  }

  /** Whether a paw stands on the ground. */
  down(i: number): boolean {
    return this.paws[i]!.t >= 1;
  }

  /** All paws are down and nothing changes any more. */
  get still(): boolean {
    return this.speed === 0 && this.turning === 0 && this.paws.every((p) => p.t >= 1);
  }

  /** Move on for `dt` seconds with `speed` and `turning`. */
  update(dt: number): void {
    const { pose: p, held, paws, rig } = this;
    // A leg that is about to be left behind holds the body back until it has stepped.
    const high = rig.tall[1] * p.size;
    let behind = 0;
    for (let i = 0; i < 4; i++) if (paws[i]!.t >= 1) behind = max(behind, this.off(i));
    const free = 1 - 0.9 * ease(0.5, 0.62, behind / high);
    const [v, w] = [this.speed * free, this.turning * free];
    const goal = this.holds[this.hold];
    const k = 1 - Math.exp(-dt * 4.5);
    for (const key of KEYS) held[key] = mix(held[key], goal[key], k);
    p.yaw += w * dt;
    p.x += sin(p.yaw) * v * dt;
    p.z += cos(p.yaw) * v * dt;

    // Turning on the spot is walking too.
    const pace = max(Math.abs(v), Math.abs(w) * 0.45 * rig.long * p.size);
    const froude = pace ** 2 / (9.81 * high);
    const trot = ease(0.45, 0.8, froude);
    const stride = max(0.9 * high, (2.7 + 0.25 * this.lithe) * high * froude ** 0.34);
    const going = pace > 0.04;
    const period = going ? min(1.5, stride / pace) : 1;
    const duty = min(mix(0.64, 0.5, trot), (0.95 * high) / stride);
    // Off with a hind leg first.
    if (going) this.phase = (this.swayed < 0.02 && !this.stepping ? 0.25 : this.phase + dt / period) % 1;
    this.stepping = going;
    let inAir = 0;
    for (const paw of paws) if (paw.t < 1) inAir++;
    let worst = -1;
    let most = 0.1 * high;
    for (let i = 0; i < 4; i++) {
      const paw = paws[i]!;
      if (paw.t < 1) continue;
      if (going) {
        const offset = [mix(0.25, 0.5, trot), mix(0.75, 1, trot), 0, 0.5][i]!;
        const at = (this.phase - offset + 2) % 1;
        const late = this.off(i) > 0.55 * high && paws[i ^ 1]!.t >= 1;
        if (!late && (at < duty || at > duty + (1 - duty) * 0.5)) continue;
        // The first steps are short.
        this.lift(paw, period * (1 - duty) * mix(0.55, 1, this.swayed));
      } else {
        const off = this.off(i);
        if (off > most && this.surface.foothold(...this.home(i, p.x, p.z, p.yaw))) [worst, most] = [i, off];
      }
    }
    if (worst >= 0 && !inAir) this.lift(paws[worst]!, 0.2 + 0.28 * p.size * high);

    for (let i = 0; i < 4; i++) {
      const paw = paws[i]!;
      if (paw.t >= 1) continue;
      paw.t = min(1, paw.t + dt / paw.time);
      const left = (1 - paw.t) * paw.time;
      // Where the body will be half a stance after the paw has come down.
      if (paw.t < 0.75) {
        const ahead = left + (going ? (period * duty) / 2 : 0);
        const yaw = p.yaw + w * ahead * 0.5;
        const [x, z] = this.home(i, p.x + sin(yaw) * v * ahead, p.z + cos(yaw) * v * ahead, p.yaw + w * ahead);
        paw.goal = this.surface.foothold(x, z) ?? [paw.from[0], paw.from[2]];
      }
      const nearer = paw.t < 0.15 || left < dt ? 1 : min(1, (4 * dt) / left);
      const [x, z] = [mix(paw.to[0], paw.goal[0], nearer), mix(paw.to[2], paw.goal[1], nearer)];
      paw.to = [x, this.surface.height(x, p.y, z), z];
    }
    this.settle(dt, trot, going ? period : 0);
  }

  private lift(paw: Paw, time: number): void {
    paw.from = [...paw.to];
    paw.t = 0;
    paw.time = time;
  }

  /** Paws and trunk for where everything stands. */
  private settle(dt: number, trot = 0, period = 0): void {
    const { pose: p, held, paws, rig } = this;
    const high = rig.tall[1] * p.size;
    for (let i = 0; i < 4; i++) {
      const { from, to, t } = paws[i]!;
      const hind = i > 1;
      const u = ease(0, 1, t);
      let [x, y, z] = to;
      let fold = 0;
      if (t < 1) {
        x = mix(from[0], to[0], u);
        z = mix(from[2], to[2], u);
        const arc = sin(Math.PI * t ** 0.85) * high * mix(0.14, 0.24, trot) * (period ? 1 : 0.7) * (1 - 0.75 * (hind ? held.hocks : max(held.arms, held.tuck)));
        const [low, up] = [min(from[1], to[1]), max(from[1], to[1])];
        // Over an edge early, off it late.
        const edge = to[1] > from[1] ? ease(0, 0.45, t) : ease(0.55, 1, t);
        y = max(mix(from[1], to[1], edge) + arc, this.surface.height(x, p.y, z) + arc * 0.5 * (up - low > 0.02 ? 1 : 0));
        fold = sin(Math.PI * t ** 0.8) ** 1.5 * (hind ? 0.75 : 0.9);
      }
      p.paws[i * 3] = x;
      p.paws[i * 3 + 1] = y;
      p.paws[i * 3 + 2] = z;
      p.fold[i] = max(fold, hind ? 0 : held.tuck);
      const flat = hind ? held.hocks : held.arms;
      p.flat[i] = flat * (1 - fold * (1 - flat));
    }
    const k = 1 - Math.exp(-dt * 7);
    p.fore += ((paws[0]!.to[1] + paws[1]!.to[1]) / 2 - p.fore) * k;
    p.rear += ((paws[2]!.to[1] + paws[3]!.to[1]) / 2 - p.rear) * k;
    const walking = period ? 1 : 0;
    const a = this.phase * TAU;
    this.swayed += (walking - this.swayed) * (1 - Math.exp(-dt * 5));
    const s = this.swayed;
    p.front = held.front + s * mix(0.012 * cos(2 * a + 0.6), 0.03 * cos(2 * a), trot);
    p.back = held.back + s * mix(0.012 * cos(2 * a + 2.2), 0.03 * cos(2 * a), trot);
    p.sway = -s * 0.03 * rig.tall[1] * sin(a - 0.4) * (1 - trot * 0.6);
    p.roll = s * 0.045 * sin(a - 0.4) * (1 - trot * 0.5);
    p.lean = held.lean;
    p.arch = held.arch;
    p.bend += (max(-0.6, min(0.6, this.turning * 0.35)) + s * 0.07 * sin(a) - p.bend) * (dt ? 1 - Math.exp(-dt * 6) : 1);
    this.neck = held.neck + s * 0.035 * cos(2 * a + 1);
  }

  private swayed = 0;
  private stepping = false;
  /** What the pose asks of the neck, before anybody looks anywhere. */
  neck = 0;
  /** What it asks of the tail. */
  get tail(): Readonly<Pick<Hold, 'lift' | 'curl' | 'wrap'>> {
    return this.held;
  }
}
