import { footAt, type Footwork } from './footwork';
import { CHANNELS, Hold, TOES } from './poser';
import { frameOf, Going, Table, type Walkers } from './walkers';

const Mode = { rest: 0, start: 1, walk: 2, stop: 3, turn: 4 } as const;

/** Nearer to the camera than this feet are pinned to the ground, metres; a little further for whoever's are already: share of its square. */
const NEAR = 25;
const STAYS = 1.17;
/** Pixels that a metre covers at a metre's distance in an ordinary view. */
const ORDINARY = 950;
/** Further than this in one frame nobody walks. */
const LEAP = 0.7;

/** Step length goes with speed to this power, the rest is cadence. */
const LENGTHENS = 0.45;
const STRIDES = [0.3, 1.2] as const;
/** Gaits for the slow and the quick by sex; somebody keeps their own unless another fits this much better, for so many seconds. */
const PACES = { m: ['strollM', 'fastM'], f: ['strollF2', 'fastF'] } as const;
const OWN = 0.32;
const RATHER = 0.12;
const PATIENCE = 0.3;
/** Seconds in which a gait is made to agree with the feet that stand. */
const CATCHES = 0.25;
/** Seconds one pose takes to become the other. */
const FADE = { start: 0.2, walk: 0.28, stop: 0.22, turn: 0.2, rest: 0.45 } as const;
/** How much slower or faster than recorded a transition may play. */
const RATES = [0.75, 1.8] as const;
/** Whoever is this fast already walks on without a start, metres a second. */
const RUNS = 0.7;
/** Somebody who stops slows down by so much, metres a second squared. */
const BRAKES = 1.5;
/** Radians from which a turn on the spot is one of the recorded ones. */
const TURNS = 0.75;
/** Whoever goes sideways or back takes single steps: cosine of the angle between their way and where they face, to stop walking and to begin. */
const AHEAD = [0.35, 0.6] as const;

/**
 * A body goes after the place it is given. It walks from this speed on, metres a second, and stands below the other; standing, it stays until that
 * place is so many metres off, less for whoever holds a hand or a cart, and gets there in single steps at this speed.
 */
const WALKS = [0.38, 0.3] as const;
/** To and fro at any speed, but with no more than this in the end, is standing too. */
const JOLTS = 0.2;
const SLACK = 0.22;
const TIGHT = 0.05;
const EDGES = 0.34;
/** Never further off than this. */
const BEHIND = 0.5;
/** Radians a second that a body turns at most, and radians that it faces off its way. */
const SPINS = 3.3;
const ASLANT = 0.35;

/** Metres that a foot may be off where the pose has it, on the way and at rest; radians that it may be turned. */
const ASTRAY = 0.17;
const ASKEW = 0.09;
const TWIST = 0.55;
/** Where a foot can stand, metres from under the hips for a body of size 1: outwards, inwards, ahead and behind. */
const OUT = 0.24;
const IN = 0.1;
const FORE = 0.5;
const AFT = 0.56;
/** Seconds a foot takes to step where it belongs, how high it is lifted, and seconds between two such steps. */
const STEP = 0.36;
const LIFT = 0.045;
/** Radians by which its heel goes ahead of it. */
const HEELS = 0.5;
const BETWEEN = 0.1;
/** Metres that the other foot is left behind when somebody steps aside, before it follows. */
const CLOSES = 0.1;
/** What a foot on its way is lifted by beyond the recording, for toes of any shoe to clear the ground. */
const CLEARS = 0.01;
/** Nearer to the ground than this a foot is put down. */
const TOUCHES = 0.006;
/** Seconds that it may be there before the pose. */
const EARLY = 0.2;
/** Seconds between two changes from one leg to the other. */
const SHIFTS = [8, 11] as const;

/**
 * Where the pose has a foot, in the world, `y` over the ground; what of it stands, seconds until it does or for how long it will; whether to look at
 * the ground where it will come down, and where that is; how much nearer to the heel its ball is than on a flat foot; heights of the ball at rest over
 * the ground, and of heel and tip over the ball.
 */
interface Posed {
  stands: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  next: number;
  stays: number;
  looks: boolean;
  landX: number;
  landZ: number;
  short: number;
  low: number;
  heel: number;
  tip: number;
  rests: boolean;
}

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
const smooth = (t: number): number => t * t * (3 - 2 * t);
const damp = (dt: number, rate: number): number => 1 - Math.exp(-dt * rate);

/**
 * Walks everybody. Near the camera a graph of recorded clips is played by the ground covered or the angle turned, and every foot that stands is
 * pinned to its place in the world; poser.ts bends the legs to match. Further off, step and stand are mixed.
 */
export class Legs extends Table {
  private time = -1;
  private frame = 0;
  /** Share of the way to standing or walking that a frame does. */
  private settles = 1;
  /** Clips to choose from by sex, -1 for their own. */
  private readonly paces: Readonly<Record<'m' | 'f', readonly number[]>>;
  /** Whose feet are pinned. */
  readonly pinned = new Uint8Array(this.count);
  private readonly mode = new Uint8Array(this.count);
  /** Who they were, to notice when a row becomes somebody else. */
  private readonly who = new Int32Array(this.count).fill(-1);
  /** The clip somebody comes from and the one they go to, and how far that is done. */
  private readonly from = new Uint16Array(this.count);
  private readonly to = new Uint16Array(this.count);
  private readonly fromAt = new Float32Array(this.count);
  private readonly toAt = new Float32Array(this.count);
  /** Frames a second at which the first of them goes on. */
  private readonly fromRate = new Float32Array(this.count);
  private readonly toRate = new Float32Array(this.count);
  private readonly mixed = new Float32Array(this.count);
  private readonly fade = new Float32Array(this.count);
  /** Metres covered since a start, or radians that a turn has to do. */
  private readonly done = new Float32Array(this.count);
  /** Length of steps against the recorded ones: as played, and as a transition was begun with. */
  private readonly stride = new Float32Array(this.count);
  private readonly set = new Float32Array(this.count);
  /** Seconds for which another gait would have fitted better. */
  private readonly other = new Float32Array(this.count);
  private readonly pace = new Float32Array(this.count);
  /** Metres by which their feet stand ahead of where the pose has them; less than 0 when the pose is late. */
  private readonly ahead = new Float32Array(this.count);
  /** Which leg carries them, 1 the left, and when that changes. */
  private readonly weight = new Float32Array(this.count);
  private readonly bears = new Float32Array(this.count);
  private readonly shift = new Float32Array(this.count);
  /** When a foot was last put down out of turn. */
  private readonly put = new Float32Array(this.count);
  private readonly lookLead = new Float32Array(this.count);
  private readonly lean = new Float32Array(this.count);
  private readonly spin = new Float32Array(this.count);
  /** Where the body is of somebody whose feet are pinned, how fast it goes, and which way it faces. */
  readonly x = new Float32Array(this.count);
  readonly z = new Float32Array(this.count);
  readonly yaw = new Float32Array(this.count);
  private readonly vx = new Float32Array(this.count);
  private readonly vz = new Float32Array(this.count);
  private readonly turn = new Float32Array(this.count);
  /** The speed they are given, without what is only a jolt; whether they walk, 1, or go after their place in single steps, 2. */
  private readonly givenX = new Float32Array(this.count);
  private readonly givenZ = new Float32Array(this.count);
  private readonly walks = new Uint8Array(this.count);
  /** Height at which the body is carried. */
  private readonly y = new Float32Array(this.count);
  private readonly sink = new Float32Array(this.count);

  /** Per foot, left and right in turn: where its ball is in the world, and which way it points. */
  private readonly tx = new Float32Array(this.count * 2);
  private readonly ty = new Float32Array(this.count * 2);
  private readonly tz = new Float32Array(this.count * 2);
  private readonly tyaw = new Float32Array(this.count * 2);
  /** Where the pose would have it when it was lifted: how far off that was. */
  private readonly ox = new Float32Array(this.count * 2);
  private readonly oy = new Float32Array(this.count * 2);
  private readonly oz = new Float32Array(this.count * 2);
  private readonly oyaw = new Float32Array(this.count * 2);
  /** Share of a step done, and the seconds that it takes. */
  private readonly swing = new Float32Array(this.count * 2);
  private readonly span = new Float32Array(this.count * 2);
  /** 0 in the air, 2 in the air out of turn, 1 on the ground, 3 on the ground a little before the pose has it there. */
  private readonly down = new Uint8Array(this.count * 2);
  /** Height of the ground a foot left, of that it comes to, and of that below it. */
  private readonly leaves = new Float32Array(this.count * 2);
  private readonly meets = new Float32Array(this.count * 2);
  private readonly under = new Float32Array(this.count * 2);
  /** Whether a foot rolls on its heel, 1, or its ball; and how much nearer that brings the ball to the heel, metres. */
  private readonly rolls = new Float32Array(this.count * 2);
  private readonly nears = new Float32Array(this.count * 2);
  /** How far a heel is lifted beyond the recording, radians. */
  private readonly heels = new Float32Array(this.count * 2);
  /** How far aside of the pose they stand, and how much further their toes turn out. */
  private readonly sx = new Float32Array(this.count * 2);
  private readonly sz = new Float32Array(this.count * 2);
  private readonly syaw = new Float32Array(this.count * 2);
  /** Way that a foot points in the pose. */
  private readonly points = new Float32Array(this.count * 2);
  /** Six numbers each: both feet as posed, and a frame ago. */
  private readonly now = new Float32Array(this.count * 6);
  private readonly speed = new Float32Array(this.count * 6);

  constructor(
    private readonly walkers: Walkers,
    private readonly work: Footwork,
  ) {
    super(walkers.count);
    const paces = (sex: 'm' | 'f'): number[] => [-1, ...PACES[sex].map((n) => this.work.find(n))];
    this.paces = { m: paces('m'), f: paces('f') };
  }

  /** `zoom`: pixels that a metre covers at a metre's distance. */
  update(time: number, eye: { x: number; y: number; z: number }, zoom: number): void {
    const { walkers: w, pinned } = this;
    const dt = this.time < 0 ? 0 : clamp(time - this.time, 0, 0.1);
    this.time = time;
    this.frame++;
    this.settles = damp(dt, 6);
    const near = NEAR * clamp(zoom / ORDINARY, 0.8, 2.5);
    for (let k = 0; k < w.rows; k++) {
      const i = w.row(k);
      if (!w.seen[i] || !w.gaits[i]) {
        pinned[i] = 0;
        this.who[i] = -1;
        continue;
      }
      const x = w.x[i]! - eye.x;
      const y = w.y[i]! - eye.y;
      const z = w.z[i]! - eye.z;
      if (x * x + y * y + z * z > near * near * (pinned[i] ? STAYS : 1)) {
        pinned[i] = 0;
        this.amble(i, dt);
      } else if (dt > 0 || !pinned[i]) this.step(i, dt, time);
    }
  }

  /** Far away: steps as long and as many as the speed asks for. */
  private amble(i: number, dt: number): void {
    const { walkers: w } = this;
    const { avatar, size, walk } = w.gaits[i]!;
    const clip = this.work.clips[walk]!;
    const v = w.speed[i]!;
    const own = this.work.pace(avatar, walk) * size;
    const settle = this.who[i] === avatar ? this.settles : 1;
    this.who[i] = avatar;
    const s = clamp((v / own) ** LENGTHENS, STRIDES[0], 1);
    w.step[i] = (w.step[i]! + ((v / own / s) * dt * clip.fps) / clip.count) % 1;
    w.short[i]! += (1 - s - w.short[i]!) * settle;
    w.still[i]! += ((v < 0.22 ? 1 : 0) - w.still[i]!) * settle;
  }

  /** Moves a body after its place: no faster round than anybody turns, and not at all for less than a step. */
  private follow(i: number, dt: number): void {
    const { walkers: w, x, z, yaw, vx, vz, turn, givenX, givenZ, walks } = this;
    const { right, left } = w.gaits[i]!.moving;
    const held = right === Hold.bars || right === Hold.lead || right === Hold.led || left === Hold.lead || left === Hold.led;
    const wx = w.vx[i]!;
    const wz = w.vz[i]!;
    const going = w.going[i]!;
    givenX[i]! += (wx - givenX[i]!) * damp(dt, 3);
    givenZ[i]! += (wz - givenZ[i]!) * damp(dt, 3);
    const v = Math.sqrt(wx * wx + wz * wz);
    const given = Math.sqrt(givenX[i]! ** 2 + givenZ[i]! ** 2);
    const [ox, oz] = [w.x[i]! - x[i]!, w.z[i]! - z[i]!];
    const o = Math.sqrt(ox * ox + oz * oz);
    if (walks[i] === 1) {
      if (given < JOLTS || (given < WALKS[1] && v < WALKS[0])) walks[i] = 0;
    } else if (going === Going.walk && given > JOLTS && v > WALKS[0]) walks[i] = 1;
    else if (walks[i] === 2) walks[i] = o > 0.03 ? 2 : 0;
    else if (o > (held ? TIGHT : SLACK) || (going === Going.aside && v > 0.1)) walks[i] = 2;

    let aim = w.yaw[i]!;
    let [tx, tz] = [0, 0];
    if (walks[i] === 1) {
      const way = Math.atan2(givenX[i]!, givenZ[i]!);
      if (!held) aim = way + clamp(wrap(aim - way), -ASLANT, ASLANT);
      tx = wx + ox * 1.6;
      tz = wz + oz * 1.6;
      // Whoever has to turn first does not run sideways meanwhile.
      const t = Math.sqrt(tx * tx + tz * tz) + 1e-6;
      const ahead = (tx * Math.sin(yaw[i]!) + tz * Math.cos(yaw[i]!)) / t;
      const most = ahead > 0.75 ? v * 1.15 + 0.1 : EDGES + (ahead > 0 ? (v * ahead) / 0.75 : 0);
      const k = Math.min(1, most / t);
      tx *= k;
      tz *= k;
    } else if (walks[i] === 2) {
      const pace = Math.min(EDGES, o * 4) / (o + 1e-6);
      tx = ox * pace;
      tz = oz * pace;
    }
    const eases = damp(dt, held ? 20 : 9);
    vx[i]! += (tx - vx[i]!) * eases;
    vz[i]! += (tz - vz[i]!) * eases;
    x[i]! += vx[i]! * dt;
    z[i]! += vz[i]! * dt;
    const far = Math.hypot(w.x[i]! - x[i]!, w.z[i]! - z[i]!);
    if (far > BEHIND) {
      x[i]! += (w.x[i]! - x[i]!) * (1 - BEHIND / far);
      z[i]! += (w.z[i]! - z[i]!) * (1 - BEHIND / far);
    }
    turn[i]! += (clamp(wrap(aim - yaw[i]!) * 7, -SPINS, SPINS) - turn[i]!) * damp(dt, 14);
    yaw[i] = wrap(yaw[i]! + turn[i]! * dt);
  }

  /** Somebody comes near, or appears: their feet are where the pose has them. */
  private place(i: number, time: number): void {
    const { walkers: w, down } = this;
    const { avatar, walk, seed } = w.gaits[i]!;
    const walks = w.speed[i]! > WALKS[0];
    this.x[i] = w.x[i]!;
    this.z[i] = w.z[i]!;
    this.yaw[i] = w.yaw[i]!;
    this.vx[i] = this.givenX[i] = w.vx[i]!;
    this.vz[i] = this.givenZ[i] = w.vz[i]!;
    this.turn[i] = 0;
    this.walks[i] = walks ? 1 : 0;
    this.who[i] = avatar;
    this.mode[i] = walks ? Mode.walk : Mode.rest;
    this.to[i] = this.from[i] = walks ? walk : w.gaits[i]!.stand;
    this.toAt[i] = this.fromAt[i] = walks ? w.step[i]! * this.work.clips[walk]!.count : this.standing(i, time);
    this.mixed[i] = 1;
    this.stride[i] = this.set[i] = 1;
    this.pace[i] = w.speed[i]!;
    w.still[i] = walks ? 0 : 1;
    this.other[i] = this.ahead[i] = this.lookLead[i] = this.lean[i] = this.spin[i] = this.put[i] = 0;
    this.y[i] = w.y[i]!;
    this.weight[i] = this.bears[i] = (seed * 41) % 1 < 0.5 ? 0.85 : -0.85;
    this.shift[i] = time + SHIFTS[0] * ((seed * 97) % 1);
    for (let f = i * 2; f < i * 2 + 2; f++) {
      down[f] = 0;
      this.swing[f] = 1;
      this.ox[f] = this.oy[f] = this.oz[f] = this.oyaw[f] = 0;
      this.rolls[f] = this.heels[f] = 0;
      this.leaves[f] = this.meets[f] = w.y[i]!;
      this.stance(i, f - i * 2);
    }
    this.pinned[i] = 1;
  }

  /** Where somebody puts a foot when they stand. */
  private stance(i: number, side: number): void {
    const f = i * 2 + side;
    const s = side ? -1 : 1;
    const [a, b, c] = [Math.random(), Math.random(), Math.random()];
    this.sx[f] = s * (0.05 * a - 0.03);
    this.sz[f] = 0.12 * b - 0.05;
    this.syaw[f] = s * (0.32 * c - 0.04);
  }

  private standing(i: number, time: number): number {
    const { stand, seed } = this.walkers.gaits[i]!;
    return frameOf(this.work.clips[stand]!, time, 0.85 + seed * 0.3, seed);
  }

  /** Goes over into another clip. */
  private enter(i: number, mode: number, clip: number, frame: number, seconds: number): void {
    // One that is cut short goes on from whichever weighs more.
    if (this.mixed[i]! > 0.4) {
      this.from[i] = this.to[i]!;
      this.fromAt[i] = this.toAt[i]!;
      this.fromRate[i] = this.toRate[i]!;
    }
    this.mode[i] = mode;
    this.to[i] = clip;
    this.toAt[i] = frame;
    this.mixed[i] = 0;
    this.fade[i] = seconds;
  }

  private sexed(i: number, name: string): number {
    return this.work.find(name + this.work.avatars[this.walkers.gaits[i]!.avatar]!.sex.toUpperCase());
  }

  private toRest(i: number, time: number): void {
    this.enter(i, Mode.rest, this.walkers.gaits[i]!.stand, this.standing(i, time), FADE.rest);
    this.put[i] = time;
  }

  /** `off`: which way they go, seen from where they face; `turning`: feet are on their way already. */
  private toStart(i: number, off: number, want: number, turning = false): void {
    const { work, walkers: w } = this;
    const { avatar, size } = w.gaits[i]!;
    // The leg that bears no weight goes first, or the one on the side they turn to.
    const left = Math.abs(off) > 0.3 ? off > 0 : this.weight[i]! < 0;
    let best = { clip: this.sexed(i, left ? 'startL' : 'startR'), frame: 2, cost: Infinity };
    if (turning)
      for (const name of ['startL', 'startR']) {
        const clip = this.sexed(i, name);
        const m = this.matched(i, clip, 0, work.clips[clip]!.count >> 1);
        if (m.cost < best.cost) best = { clip, ...m };
      }
    const { clip, frame } = best;
    const { count, fps } = work.clips[clip]!;
    const unit = work.scale(avatar, clip) * size;
    const pace = ((work.gone(clip, count - 1) - work.gone(clip, count - 7)) / 6) * fps * unit;
    this.set[i] = clamp((want / pace) ** LENGTHENS, STRIDES[0], 1.05);
    this.done[i] = turning ? work.gone(clip, frame) * unit * this.set[i]! : 0;
    this.enter(i, Mode.start, clip, frame, FADE.start);
  }

  /** The frame between two of a clip that goes on best from how their feet are by now. */
  private matched(i: number, clip: number, from: number, to: number, more?: (frame: number) => number): { frame: number; cost: number } {
    const [a, b] = [i * 6, i * 6 + 6];
    return this.work.match(this.walkers.gaits[i]!.avatar, clip, from, to, this.now.subarray(a, b), this.speed.subarray(a, b), more);
  }

  private toWalk(i: number, clip = this.walkers.gaits[i]!.walk): void {
    this.enter(i, Mode.walk, clip, this.matched(i, clip, 0, this.work.clips[clip]!.count - 1).frame, FADE.walk);
  }

  private toStop(i: number, time: number, left: number): void {
    const { work, walkers: w } = this;
    const { avatar, size } = w.gaits[i]!;
    if (this.pace[i]! < 0.35 && left < 0.15) return this.toRest(i, time);
    let best = { clip: 0, frame: 0, cost: Infinity, whole: 1 };
    for (const name of ['stopL', 'stopR']) {
      const clip = this.sexed(i, name);
      const { count } = work.clips[clip]!;
      const unit = work.scale(avatar, clip) * size;
      const end = work.gone(clip, count - 1);
      const m = this.matched(i, clip, 0, count >> 1, (f) => (Math.log((end - work.gone(clip, f)) * unit + 0.15) - Math.log(left + 0.15)) ** 2 * 0.1);
      if (m.cost < best.cost) best = { clip, ...m, whole: (end - work.gone(clip, m.frame)) * unit };
    }
    this.set[i] = clamp(left / best.whole, STRIDES[0], 1.1);
    this.enter(i, Mode.stop, best.clip, best.frame, FADE.stop);
  }

  private toTurn(i: number, off: number): void {
    const { work } = this;
    const deg = (Math.abs(off) * 180) / Math.PI;
    const angle = [60, 90, 120, 180].reduce((a, b) => (Math.abs(b - deg) < Math.abs(a - deg) ? b : a));
    const clip = this.sexed(i, `turn${off > 0 ? 'L' : 'R'}${angle}`);
    this.done[i] = off;
    this.set[i] = 1;
    this.enter(i, Mode.turn, clip, Math.max(0, work.reaches(clip, 0, Math.sign(off) * 0.03, 'turned') - 3), FADE.turn);
  }

  /** Chooses what to play, and plays it. */
  private play(i: number, dt: number, time: number): void {
    const { walkers: w, work, mode, to, toAt, toRate, set, done } = this;
    const { avatar, size, walk, stand } = w.gaits[i]!;
    const vx = this.vx[i]!;
    const vz = this.vz[i]!;
    const yaw = this.yaw[i]!;
    const v = Math.sqrt(vx * vx + vz * vz);
    const want = Math.hypot(w.wx[i]!, w.wz[i]!);
    const off = wrap(w.face[i]! - yaw);
    const goes = this.walks[i] === 1 && w.going[i] !== Going.stop;
    this.pace[i]! += (v - this.pace[i]!) * damp(dt, 5);
    const left = w.left[i]! >= 0 ? Math.max(0, w.left[i]! + ((w.x[i]! - this.x[i]!) * vx + (w.z[i]! - this.z[i]!) * vz) / (v + 1e-3)) : (v * v) / (2 * BRAKES);

    /** How much of their way is ahead of them. */
    const ahead = v > 0.1 ? (vx * Math.sin(yaw) + vz * Math.cos(yaw)) / v : 1;
    if (this.walks[i] === 2 || (goes && ahead < (mode[i] === Mode.rest ? AHEAD[1] : AHEAD[0]))) {
      if (mode[i] !== Mode.rest) this.toRest(i, time);
    } else switch (mode[i]) {
      case Mode.rest:
        if (goes && v > RUNS) this.toWalk(i);
        else if (goes && v > 0.08) this.toStart(i, wrap(Math.atan2(vx, vz) - yaw), Math.max(want, v, 0.4), v > 0.3);
        else if (w.going[i] === Going.turn && Math.abs(off) > TURNS) this.toTurn(i, off);
        else if (to[i] !== stand && this.mixed[i] === 1) this.toRest(i, time);
        break;
      case Mode.start:
        if (!goes) this.toStop(i, time, left);
        break;
      case Mode.walk:
        if (goes) this.choose(i, dt, walk);
        else this.toStop(i, time, left);
        break;
      case Mode.stop:
        if (goes && v > 0.3) this.toWalk(i);
        break;
      case Mode.turn:
        if (goes && v > 0.08) this.toStart(i, 0, Math.max(want, v, 0.4), true);
        break;
    }

    const clip = work.clips[to[i]!]!;
    const unit = work.scale(avatar, to[i]!) * size * set[i]!;
    const at = toAt[i]!;
    const last = clip.count - 1;
    /** Frames a second that bring a transition to a frame by now. */
    const chase = (frame: number): number => clamp((frame - at) / Math.max(dt * clip.fps, 1e-3), ...RATES) * clip.fps;
    let stride = 1;
    switch (mode[i]) {
      case Mode.rest:
        toRate[i] = clip.fps;
        toAt[i] = this.standing(i, time);
        break;
      case Mode.start:
        done[i]! += v * dt;
        stride = set[i]!;
        toRate[i] = chase(work.reaches(to[i]!, at, done[i]! / unit, 'gone'));
        break;
      case Mode.walk: {
        const own = work.pace(avatar, to[i]!) * size;
        stride = clamp((Math.max(this.pace[i]!, 0.05) / own) ** LENGTHENS, ...STRIDES);
        toRate[i] = (v / own / stride) * clip.fps * (1 - clamp(this.ahead[i]! / (Math.max(v, 0.3) * CATCHES), -0.5, 0.3));
        break;
      }
      case Mode.stop:
        stride = set[i]!;
        toRate[i] = v > 0.05 ? chase(work.reaches(to[i]!, at, work.gone(to[i]!, last) - left / unit, 'gone')) : clip.fps;
        break;
      case Mode.turn: {
        const share = clamp(1 - off / done[i]!, 0, 1);
        toRate[i] = share < 0.97 ? chase(work.reaches(to[i]!, at, share * work.turned(to[i]!, last), 'turned')) : clip.fps;
        break;
      }
    }
    if (mode[i] !== Mode.rest) toAt[i] = clip.once ? Math.min(last, at + toRate[i]! * dt) : (at + toRate[i]! * dt) % clip.count;
    this.stride[i]! += (stride - this.stride[i]!) * damp(dt, 7);
    if (this.mixed[i]! < 1) {
      this.mixed[i] = Math.min(1, this.mixed[i]! + dt / this.fade[i]!);
      const { count, once } = work.clips[this.from[i]!]!;
      const next = this.fromAt[i]! + this.fromRate[i]! * dt;
      this.fromAt[i] = once ? Math.min(count - 1, next) : next % count;
    }

    // What follows once it has been played.
    if (!clip.once || toAt[i]! < last - 0.5) return;
    if (mode[i] === Mode.start) this.toWalk(i);
    else if (mode[i] === Mode.stop && v < 0.1) this.toRest(i, time);
    else if (mode[i] === Mode.turn && !goes) this.toRest(i, time);
  }

  /** Somebody held up by others strolls, and whoever hurries walks like it. */
  private choose(i: number, dt: number, walk: number): void {
    const { work, to } = this;
    const { avatar, size } = this.walkers.gaits[i]!;
    const v = Math.max(this.pace[i]!, 0.2);
    const costs = (clip: number): number => Math.abs(Math.log(v / work.pace(avatar, clip) / size)) + (clip === walk ? 0 : OWN);
    let best = to[i]!;
    let least = costs(best) - RATHER;
    for (const other of this.paces[this.work.avatars[avatar]!.sex]) {
      const clip = other < 0 ? walk : other;
      const cost = costs(clip);
      if (cost < least) [best, least] = [clip, cost];
    }
    this.other[i] = best === to[i] ? 0 : this.other[i]! + dt;
    if (this.other[i]! < PATIENCE || this.mixed[i]! < 1) return;
    this.other[i] = 0;
    this.toWalk(i, best);
  }

  private readonly a = footAt();
  private readonly b = footAt();
  private readonly c = footAt();
  private readonly posed: Posed = { stands: 0, x: 0, y: 0, z: 0, yaw: 0, next: 0, stays: 0, looks: false, landX: 0, landZ: 0, short: 0, low: 0, heel: 0, tip: 0, rests: false };

  /** Near the camera. */
  private step(i: number, dt: number, time: number): void {
    const { walkers: w, work, now, speed, a, b, c, posed: p, down } = this;
    const { avatar, size, leans } = w.gaits[i]!;
    const fresh = !this.pinned[i] || this.who[i] !== avatar || (w.x[i]! - this.x[i]!) ** 2 + (w.z[i]! - this.z[i]!) ** 2 > LEAP * LEAP;
    if (fresh) this.place(i, time);
    else {
      this.follow(i, dt);
      this.play(i, dt, time);
    }
    const x = this.x[i]!;
    const z = this.z[i]!;
    const yaw = this.yaw[i]!;

    const mode = this.mode[i]!;
    const rests = mode === Mode.rest;
    const vx = this.vx[i]!;
    const vz = this.vz[i]!;
    const v = Math.sqrt(vx * vx + vz * vz);
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    const mix = smooth(this.mixed[i]!);
    const to = this.to[i]!;
    const from = this.from[i]!;
    const toAt = this.toAt[i]!;
    const fromAt = this.fromAt[i]!;
    const main = mix > 0.5 ? to : from;
    const mainAt = mix > 0.5 ? toAt : fromAt;
    const rate = Math.max(8, mix > 0.5 ? this.toRate[i]! : this.fromRate[i]!);
    const ball = work.ball(avatar);
    const off = work.off(avatar, to) * mix + work.off(avatar, from) * (1 - mix);
    if (rests) this.shuffle(i, time);
    this.weight[i]! += (this.bears[i]! - this.weight[i]!) * damp(dt, 3.2);

    // As long a step as the speed asks for, the way they go.
    const stride = rests ? 1 : this.stride[i]!;
    const way = yaw + (v > 0.1 ? clamp(wrap(Math.atan2(vx, vz) - yaw), -ASLANT, ASLANT) : 0);
    const alongX = Math.sin(way) * stride;
    const alongZ = Math.cos(way) * stride;
    const share = rests ? mix : 0;
    p.rests = rests;
    p.low = ball.y * size;
    let ahead = 0;
    let low = Infinity;
    let high = -Infinity;
    for (let side = 0; side < 2; side++) {
      const f = i * 2 + side;
      work.foot(avatar, to, toAt, side, a);
      if (mix < 1) {
        work.foot(avatar, from, fromAt, side, b);
        a.x = b.x + (a.x - b.x) * mix;
        a.y = b.y + (a.y - b.y) * mix;
        a.z = b.z + (a.z - b.z) * mix;
        a.heel = b.heel + (a.heel - b.heel) * mix;
        a.tip = b.tip + (a.tip - b.tip) * mix;
        a.long = b.long + (a.long - b.long) * mix;
        a.yaw = b.yaw + wrap(a.yaw - b.yaw) * mix;
      }
      const at = f * 3;
      if (dt > 0) {
        speed[at] = fresh ? 0 : (a.x - now[at]!) / dt;
        speed[at + 1] = fresh ? 0 : (a.y - now[at + 1]!) / dt;
        speed[at + 2] = fresh ? 0 : (a.z - now[at + 2]!) / dt;
      }
      now[at] = a.x;
      now[at + 1] = a.y;
      now[at + 2] = a.z;
      this.points[f] = a.yaw;

      const asideX = this.sx[f]! * share;
      const before = ball.z + this.sz[f]! * share;
      p.stands = work.stands(main, mainAt, side);
      p.x = x + ((a.x + asideX) * cos + before * sin + (a.z - ball.z) * alongX) * size;
      p.y = Math.max(0, a.y - off - ball.y) * size;
      p.z = z + (before * cos - (a.x + asideX) * sin + (a.z - ball.z) * alongZ) * size;
      p.yaw = yaw + a.yaw + this.syaw[f]! * share;
      p.short = (ball.long - a.long) * size;
      p.heel = (a.heel - a.y) * size;
      p.tip = (a.tip - a.y) * size;
      if (fresh) {
        this.tx[f] = p.x;
        this.tz[f] = p.z;
        this.tyaw[f] = p.yaw;
        this.leaves[f] = this.meets[f] = w.ground(i, p.x, p.z);
        this.ty[f] = this.meets[f]! + p.low + p.y;
      }
      const next = p.stands ? 0 : work.until(main, mainAt, side, true);
      p.next = next / rate;
      p.stays = p.stands ? work.until(main, mainAt, side, false) / rate : 0;
      // Where a foot will come down is asked for as it leaves the ground, and now and then on its way.
      p.looks = down[f] === 1 || ((this.frame + f) & 3) === 0;
      if (p.looks && !p.stands) {
        work.foot(avatar, main, mainAt + next, side, c);
        p.landX = x + vx * p.next + ((c.x + asideX) * cos + before * sin + (c.z - ball.z) * alongX) * size;
        p.landZ = z + vz * p.next + (before * cos - (c.x + asideX) * sin + (c.z - ball.z) * alongZ) * size;
      }
      this.foot(i, side, dt, time);
      let ground = this.meets[f]!;
      if (down[f]! & 1) ahead += ((this.tx[f]! - p.x) * sin + (this.tz[f]! - p.z) * cos) * (down[f ^ 1]! & 1 ? 0.5 : 1);
      else ground = this.leaves[f]! + (ground - this.leaves[f]!) * smooth(this.swing[f]!);
      low = Math.min(low, ground);
      high = Math.max(high, ground);
    }

    this.ahead[i]! += (ahead - this.ahead[i]!) * damp(dt, 12);

    // The body is carried between the lower foot and the higher one.
    this.y[i]! += ((low + high) / 2 - this.y[i]!) * (fresh ? 1 : damp(dt, 7));
    this.sink[i] = off;
    this.spin[i]! += (this.turn[i]! - this.spin[i]!) * this.settles;
    this.lean[i] = clamp((this.spin[i]! * v) / 9.8, -0.13, 0.13) * 0.8;
    const lead = leans || (rests && w.going[i] === Going.stand) ? 0 : clamp(wrap(w.face[i]! - yaw), -0.9, 0.9) * 0.6;
    this.lookLead[i]! += (lead - this.lookLead[i]!) * this.settles;
    const settled = rests || mode === Mode.turn || (mode === Mode.stop && v < 0.4) ? 1 : 0;
    w.still[i]! += (settled - w.still[i]!) * this.settles;
    // What those further away go on from.
    if (mode === Mode.walk) w.step[i] = toAt / work.clips[to]!.count;
    w.short[i] = 0;
  }

  /** Now and then the other leg carries them, and the first is put elsewhere. */
  private shuffle(i: number, time: number): void {
    const { walkers: w, shift, bears } = this;
    if (time < shift[i]!) return;
    shift[i] = time + SHIFTS[0] + SHIFTS[1] * Math.random();
    if (w.going[i] !== Going.stand || this.mixed[i]! < 1) return;
    bears[i] = -Math.sign(bears[i]!) * (0.7 + 0.3 * Math.random());
    this.stance(i, bears[i]! > 0 ? 1 : 0);
    this.put[i] = time;
  }

  /** A foot leaves the ground for so many seconds; `kind` as in `down`. */
  private lift(f: number, seconds: number, kind: number): void {
    const { posed: p, tyaw } = this;
    this.down[f] = kind;
    this.ox[f] = this.tx[f]! - Math.sin(tyaw[f]!) * this.nears[f]! - p.x;
    this.oy[f] = this.ty[f]! - this.meets[f]! - p.low - p.y;
    this.oz[f] = this.tz[f]! - Math.cos(tyaw[f]!) * this.nears[f]! - p.z;
    this.oyaw[f] = wrap(tyaw[f]! - p.yaw);
    this.swing[f] = 0;
    this.span[f] = seconds;
    this.leaves[f] = this.meets[f]!;
  }

  /** A foot is let go where no leg gets to: neither wider than somebody stands nor longer than they step. */
  private reach(i: number, f: number, s: number): void {
    const { size } = this.walkers.gaits[i]!;
    const sin = Math.sin(this.yaw[i]!);
    const cos = Math.cos(this.yaw[i]!);
    const dx = this.tx[f]! - this.x[i]!;
    const dz = this.tz[f]! - this.z[i]!;
    const aside = (dx * cos - dz * sin) * s;
    const ahead = dx * sin + dz * cos;
    // The recorded place is always within reach.
    const px = this.posed.x - this.x[i]!;
    const pz = this.posed.z - this.z[i]!;
    const own = (px * cos - pz * sin) * s;
    const along = px * sin + pz * cos;
    const byAside = (clamp(aside, Math.min(-IN * size, own), Math.max(OUT * size, own + (this.posed.rests ? 0.18 : 0.04))) - aside) * s;
    const byAhead = clamp(ahead, Math.min(-AFT * size, along), Math.max(FORE * size, along)) - ahead;
    if (!byAside && !byAhead) return;
    this.tx[f]! += byAside * cos + byAhead * sin;
    this.tz[f]! += byAhead * cos - byAside * sin;
  }

  /** Moves a foot to where `posed` has it, or leaves it where it stands. */
  private foot(i: number, side: number, dt: number, time: number): void {
    const { walkers: w, posed: p, tx, ty, tz, tyaw, swing, down, leaves, meets, under, rolls, nears, heels, put } = this;
    const f = i * 2 + side;
    const vx = this.vx[i]!;
    const vz = this.vz[i]!;
    let lifted = false;
    if (down[f] === 3 && (p.stands || p.next > EARLY)) down[f] = 1;
    if (down[f]! & 1) {
      const ex = tx[f]! - p.x;
      const ez = tz[f]! - p.z;
      const e = Math.sqrt(ex * ex + ez * ez);
      const turned = wrap(tyaw[f]! - p.yaw);
      if (!p.stands && down[f] === 1) {
        this.lift(f, clamp(p.next, 0.14, 0.75), 0);
        lifted = true;
      } else {
        const idle = p.rests && w.going[i] === Going.stand;
        const most = idle ? ASKEW : p.rests ? 0.07 : ASTRAY;
        const steady = down[f ^ 1]! & 1 && time - put[i]! > (idle ? 0.35 : BETWEEN);
        // On the bearing leg nobody steps, unless they must.
        const free = idle ? this.weight[i]! * (side ? -1 : 1) < 0.15 || e > 0.2 : !p.rests || e > CLOSES || (vx * Math.cos(this.yaw[i]!) - vz * Math.sin(this.yaw[i]!)) * (side ? -1 : 1) > -0.1;
        if (steady && free && (e > most || Math.abs(turned) > TWIST) && (p.rests || p.stays > 0.12)) {
          put[i] = time + STEP;
          if (p.rests) this.bears[i] = side ? 0.9 : -0.9;
          this.lift(f, p.rests && !idle ? STEP * 0.85 : STEP, 2);
          lifted = true;
        }
      }
      if (!lifted) {
        // Weight on the ball lets the heel swing round.
        if (Math.abs(turned) > TWIST * 0.7) tyaw[f]! -= (turned - Math.sign(turned) * TWIST * 0.7) * damp(dt, 10);
        this.reach(i, f, side ? -1 : 1);
        if (p.stands & 2) rolls[f]! *= 1 - damp(dt, 9);
        nears[f] = p.short * rolls[f]!;
        under[f] = meets[f]!;
        heels[f]! *= 1 - damp(dt, 20);
        ty[f]! += (meets[f]! + Math.max(p.low, -p.heel) - ty[f]!) * damp(dt, 28);
        return;
      }
    }
    // In the air.
    const out = down[f] === 2;
    const remains = (1 - swing[f]!) * this.span[f]!;
    const by = out ? remains : p.stands ? Math.min(remains, 0.05) : Math.max(remains, Math.min(p.next, 0.75));
    const u = (swing[f] = by > dt ? swing[f]! + ((1 - swing[f]!) * dt) / by : 1);
    const done = smooth(u);
    const left = 1 - done;
    // Out of turn they step to where they will need it.
    const on = out ? this.span[f]! * done * 0.8 : 0;
    tyaw[f] = p.yaw + this.oyaw[f]! * left;
    rolls[f] = done;
    nears[f] = p.short * done;
    tx[f] = p.x + this.ox[f]! * left + vx * on + Math.sin(tyaw[f]!) * nears[f]!;
    tz[f] = p.z + this.oz[f]! * left + vz * on + Math.cos(tyaw[f]!) * nears[f]!;
    if (u < 0.85 && (p.looks || lifted)) {
      const ground = p.stands ? w.ground(i, p.x + vx * by, p.z + vz * by) : w.ground(i, p.landX, p.landZ);
      meets[f]! += (ground - meets[f]!) * (lifted ? 1 : damp(dt * 4, 14));
    }
    const a = leaves[f]!;
    const b = meets[f]!;
    // Up early, down late, clear of the edge.
    under[f] = a + (b - a) * smooth(clamp(b > a ? u * 2.2 : u * 2.1 - 1.1, 0, 1));
    const hop = out ? LIFT * Math.min(1, 0.45 + Math.sqrt(this.ox[f]! ** 2 + this.oz[f]! ** 2) * 2.5) : CLEARS + Math.min(0.06, Math.abs(b - a) * 0.4);
    // Not when it goes sideways.
    const ahead = Math.abs(this.ox[f]! * Math.sin(p.yaw) + this.oz[f]! * Math.cos(p.yaw)) / (Math.sqrt(this.ox[f]! ** 2 + this.oz[f]! ** 2) + 0.02);
    heels[f] = out ? (HEELS * ahead * hop * Math.sin(Math.PI * Math.min(1, u * 1.25)) ** 2) / LIFT : 0;
    const arc = out ? Math.sin(Math.PI * u) ** 2 : Math.sin(Math.PI * Math.sqrt(u)) * Math.min(1, u * 8);
    ty[f] = under[f]! + Math.max(p.low + p.y + this.oy[f]! * left, -p.heel, -p.tip * Math.min(1, u * 6)) + hop * arc + TOES * Math.sin(heels[f]!);
    // The heel may touch the ground a little before it does in the pose.
    if (u < 1 && (u < 0.8 || ty[f]! + p.heel - under[f]! > TOUCHES)) return;
    if (out) put[i] = time;
    down[f] = out || p.stands ? 1 : 3;
    meets[f] = w.ground(i, tx[f]!, tz[f]!);
  }

  /** What the poser needs to know about somebody whose feet are pinned; `Walkers.write` has filled in the rest. */
  write(i: number, m: Float32Array, slot: number): void {
    const { walkers: w } = this;
    const { size } = w.gaits[i]!;
    const k = slot * CHANNELS * 4;
    const y = this.y[i]!;
    const yaw = this.yaw[i]!;
    const sin = Math.sin(yaw);
    const cos = Math.cos(yaw);
    m[k] = this.x[i]!;
    m[k + 1] = y;
    m[k + 2] = this.z[i]!;
    m[k + 3] = yaw;
    m[k + 8] = this.from[i]!;
    m[k + 9] = this.fromAt[i]!;
    m[k + 10] = this.to[i]!;
    m[k + 11] = this.toAt[i]!;
    m[k + 12] = smooth(this.mixed[i]!);
    m[k + 17] = w.glance[i]! + this.lookLead[i]!;
    m[k + 21] = this.lean[i]!;
    for (let side = 0; side < 2; side++) {
      const f = i * 2 + side;
      const o = k + 32 + side * 4;
      const near = this.nears[f]!;
      const dx = this.tx[f]! - Math.sin(this.tyaw[f]!) * near - this.x[i]!;
      const dz = this.tz[f]! - Math.cos(this.tyaw[f]!) * near - this.z[i]!;
      m[o] = (dx * cos - dz * sin) / size;
      m[o + 1] = (this.ty[f]! - y) / size;
      m[o + 2] = (dx * sin + dz * cos) / size;
      m[o + 3] = wrap(this.tyaw[f]! - yaw - this.points[f]!);
    }
    m[k + 40] = (this.under[i * 2]! - y) / size;
    m[k + 41] = 2 + this.weight[i]!;
    m[k + 42] = this.sink[i]!;
    m[k + 43] = (this.under[i * 2 + 1]! - y) / size;
    m[k + 44] = this.heels[i * 2]!;
    m[k + 45] = this.heels[i * 2 + 1]!;
  }
}
