import { Going, Walkers } from '../src/engine/actors/people/walkers';
import { Footwork } from '../src/engine/actors/people/footwork';
import { Legs } from '../src/engine/actors/people/legs';
import { CHANNELS, Hold } from '../src/engine/actors/people/poser';
import { assets, clips, info } from './posed';

export const DT = 1 / 60;
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
/** What the crowd promises: metres a second squared to set off and to stop, radians a second while they walk. */
const [SETS_OFF, BRAKES, BENDS] = [1.5, 1.5, 1.6];

/** One walker on a course, moved as the crowd moves them. */
export class Runner {
  readonly w = new Walkers();
  readonly legs = new Legs(this.w, new Footwork(assets));
  readonly row = new Float32Array(CHANNELS * 4);
  time = 0;
  /** Called after every frame. */
  each: () => void = () => {};
  private spin = 0;

  constructor(avatar: number, walk: string, size = 1, seed = 0.37) {
    const { w } = this;
    const at = (name: string): number => clips.findIndex((c) => c.name === name);
    const sex = info.avatars[avatar]!.sex === 'm' ? 'M' : 'F';
    const arms = { right: Hold.free, left: Hold.free, clip: at(`talk${sex}`) };
    w.high = 1;
    w.seen[0] = 2;
    w.gaits[0] = { avatar, size, girth: 0, breadth: 1, stoop: 0, seed, walk: at(walk), stand: at(`idle${sex}`), speech: arms.clip, moving: arms, resting: arms, leans: false, coat: 0, screen: 0, hunch: 0 };
    w.going[0] = Going.stand;
  }

  private frame(vx: number, vz: number, spin: number, going: number, wx: number, wz: number, face: number, left = -1): void {
    const { w } = this;
    [w.vx[0], w.vz[0], w.speed[0], w.going[0], w.wx[0], w.wz[0], w.face[0], w.left[0]] = [vx, vz, Math.hypot(vx, vz), going, wx, wz, face, left];
    w.x[0]! += vx * DT;
    w.z[0]! += vz * DT;
    w.yaw[0] = wrap(w.yaw[0]! + spin * DT);
    w.y[0] = w.ground(0, w.x[0]!, w.z[0]!);
    this.time += DT;
    this.legs.update(this.time, { x: w.x[0]!, y: 1.7, z: w.z[0]! }, 950);
    w.write(0, this.row, 0, clips, this.time);
    this.legs.write(0, this.row, 0);
    this.each();
  }

  stand(seconds: number): this {
    this.spin = 0;
    for (let t = 0; t < seconds; t += DT) this.frame(0, 0, 0, Going.stand, 0, 0, this.w.yaw[0]!);
    return this;
  }

  /** For some seconds at a pace, bending by so many radians a second. */
  walk(seconds: number, pace: number, bend: (t: number) => number = () => 0): this {
    const { w } = this;
    let v = w.speed[0]!;
    for (let t = 0; t < seconds; t += DT) {
      v += Math.max(-BRAKES * DT, Math.min(SETS_OFF * DT, pace - v));
      const want = Math.max(-BENDS, Math.min(BENDS, bend(t)));
      this.spin += Math.max(-12 * DT, Math.min(12 * DT, want - this.spin));
      const yaw = w.yaw[0]! + this.spin * DT;
      this.frame(Math.sin(yaw) * v, Math.cos(yaw) * v, this.spin, Going.walk, Math.sin(yaw) * pace, Math.cos(yaw) * pace, yaw + this.spin * 0.3);
    }
    return this;
  }

  stop(): this {
    const { w } = this;
    for (let v = w.speed[0]!; v > 0; v -= BRAKES * DT) this.frame(Math.sin(w.yaw[0]!) * v, Math.cos(w.yaw[0]!) * v, 0, Going.stop, 0, 0, w.yaw[0]!, (v * v) / (2 * BRAKES));
    return this;
  }

  /** On the spot, by an angle; `goes`: they walk off afterwards. */
  turn(angle: number, goes = false): this {
    const from = this.w.yaw[0]!;
    const all = 0.35 + Math.abs(angle) / 2.2;
    const [sin, cos] = [Math.sin(from + angle), Math.cos(from + angle)];
    let k = 0;
    for (let t = DT; t < all * (goes ? 0.85 : 1); t += DT) {
      const next = (t / all) ** 2 * (3 - (2 * t) / all);
      this.frame(0, 0, (angle * (next - k)) / DT, Going.turn, goes ? sin : 0, goes ? cos : 0, from + angle);
      k = next;
    }
    this.w.yaw[0] = wrap(from + angle);
    return this;
  }

  /** So many metres to the left, without turning. */
  aside(metres: number): this {
    const yaw = this.w.yaw[0]!;
    const s = Math.sign(metres);
    const all = Math.abs(metres) / 0.45;
    for (let t = 0; t < all; t += DT) {
      const v = s * 0.9 * Math.sin((Math.PI * t) / all) * (Math.PI / 4);
      this.frame(Math.cos(yaw) * v, -Math.sin(yaw) * v, 0, Going.aside, 0, 0, yaw);
    }
    return this;
  }
}

/** Every move once. */
export const COURSES: Record<string, (r: Runner) => void> = {
  straight: (r) => r.stand(1).walk(4, 1.25).stop().stand(3),
  slow: (r) => r.stand(0.5).walk(3, 0.8).walk(2.5, 0.45).walk(3, 1.45).stop().stand(1),
  curves: (r) => r.walk(8, 1.2, (t) => 1.5 * Math.sin(t * 1.3)).stop().stand(1),
  turns: (r) => r.stand(0.5).turn(1.6).stand(1).turn(-3).stand(1).turn(1.05).stand(0.6).turn(-0.5).stand(1),
  leaves: (r) => r.stand(0.5).turn(2.2, true).walk(2, 1.2).stop().stand(0.6).turn(-1.2, true).walk(2, 1.2).stop().stand(0.5).turn(3, true).walk(2, 1.2),
  aside: (r) => r.stand(0.5).aside(0.6).stand(1).aside(-0.4).stand(1),
  kerb: (r) => {
    r.w.ground = (_, x, z) => (z + x * 0.4 > 2 && z + x * 0.4 < 5 ? 0.13 : 0);
    r.stand(0.5).walk(6, 1.2).stop().stand(0.5);
  },
};
