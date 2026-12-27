import { info, poseOf } from './posed';

const FEET = ['L', 'R'].map((s) => [info.bones.indexOf(`${s}_Foot`), info.bones.indexOf(`${s}_Toe0`), info.bones.indexOf(`${s}_Calf`), info.bones.indexOf(`${s}_Thigh`)] as const);
const HEAD = info.bones.indexOf('Head');
const CHEST = info.bones.indexOf('Spine2');
/** Behind the ankle and before the ball, metres. */
const [HEEL, TIP] = [0.045, 0.06];

type V3 = [number, number, number];
interface Stand {
  /** Heel, ball and tip of each sole. */
  soles: V3[][];
  /** Degrees by which each knee is bent. */
  knees: number[];
  head: V3;
  chest: V3;
  pelvis: V3;
  ankles: V3[];
}

/** What one frame of somebody looks like. */
export function standOf(channels: Float32Array, time: number): Stand {
  const rows = poseOf(channels, time);
  const { bind } = info.avatars[channels[7]!]!;
  const at = (b: number, p: readonly number[]): V3 => [0, 1, 2].map((r) => { const m = rows[b * 3 + r]!; return m[0]! * p[0]! + m[1]! * p[1]! + m[2]! * p[2]! + m[3]!; }) as V3;
  const joint = (b: number): V3 => at(b, bind[b]!);
  return {
    soles: FEET.map(([foot, toe]) => {
      const [a, b] = [bind[foot]!, bind[toe]!];
      const l = Math.hypot(b[0]! - a[0]!, b[2]! - a[2]!);
      const [dx, dz] = [(b[0]! - a[0]!) / l, (b[2]! - a[2]!) / l];
      return [at(foot, [a[0]! - dx * HEEL, 0, a[2]! - dz * HEEL]), at(foot, [b[0]!, 0, b[2]!]), at(toe, [b[0]! + dx * TIP, 0, b[2]! + dz * TIP])];
    }),
    knees: FEET.map(([foot, , calf, thigh]) => {
      const [h, k, a] = [joint(thigh), joint(calf), joint(foot)];
      const [u, v] = [k.map((c, i) => c - h[i]!), a.map((c, i) => c - k[i]!)];
      return (Math.acos(Math.min(1, u.reduce((s, c, i) => s + c * v[i]!, 0) / Math.hypot(...u) / Math.hypot(...v))) * 180) / Math.PI;
    }),
    head: joint(HEAD),
    chest: joint(CHEST),
    pelvis: joint(0),
    ankles: FEET.map(([foot]) => joint(foot)),
  };
}

/** Below this height a sole touches the ground, and below that it surely stands: in between the slower of two feet does. */
const [TOUCHES, STANDS] = [0.012, 0.004];
const share = (v: number[], p: number): number => v.sort((a, b) => a - b)[Math.min(v.length - 1, Math.floor(v.length * p))] ?? 0;
const mean = (v: number[]): number => v.reduce((a, b) => a + b, 0) / Math.max(1, v.length);

/** Notes frames of one or more people, and says how they walk. */
export class Judge {
  private readonly slide: number[] = [];
  private readonly firm: number[] = [];
  /** Metres a second of each foot in the last few frames, NaN for one in the air. */
  private readonly lately: number[][] = [[], []];
  private readonly low: number[] = [];
  private readonly high: number[] = [];
  private readonly spin: number[] = [];
  private readonly snap: number[] = [];
  private readonly jump: number[] = [];
  private last: { stand: Stand; yaw: number; v: V3 } | null = null;

  /** Somebody else, or the same person elsewhere. */
  cut(): void {
    this.last = null;
    for (const l of this.lately) l.length = 0;
  }

  /** `ground`: height of the street at a place. */
  note(channels: Float32Array, time: number, dt: number, ground: (x: number, z: number) => number): Stand {
    const stand = standOf(channels, time);
    const yaw = channels[3]!;
    const { last } = this;
    const v: V3 = last ? (stand.chest.map((c, k) => (c - last.stand.chest[k]!) / dt) as V3) : [0, 0, 0];
    const over = stand.soles.map((s) => s.map(([x, y, z]) => y - ground(x, z)));
    this.low.push(...over.map((s) => Math.max(0, -Math.min(...s))));
    this.high.push(Math.max(0, Math.min(...over.flat())));
    if (last) {
      const moves = stand.soles.map((sole, f) => {
        const p = over[f]!.indexOf(Math.min(...over[f]!));
        const [a, b] = [sole[p]!, last.stand.soles[f]![p]!];
        return { height: Math.max(over[f]![p]!, b[1]! - ground(b[0]!, b[2]!)), v: Math.hypot(a[0]! - b[0]!, a[2]! - b[2]!) / dt };
      });
      const slower = Math.min(...moves.filter((m) => m.height < TOUCHES).map((m) => m.v));
      for (const m of moves) if (m.height < STANDS || (m.height < TOUCHES && m.v === slower)) this.slide.push(m.v);
      moves.forEach((m, f) => {
        const l = this.lately[f]!;
        l.push(m.height < STANDS ? m.v : NaN);
        if (l.length > 5) l.shift();
        if (l.length === 5 && !l.some(Number.isNaN)) this.firm.push(l[2]!);
      });
      this.spin.push(Math.abs(Math.atan2(Math.sin(yaw - last.yaw), Math.cos(yaw - last.yaw))) / dt);
      this.snap.push(...stand.knees.map((k, f) => Math.abs(k - last.stand.knees[f]!) / dt));
      this.jump.push(Math.hypot(...v.map((c, k) => c - last.v[k]!)) / dt);
    }
    this.last = { stand, yaw, v };
    return stand;
  }

  /** Metres a second, metres, radians and degrees a second, metres a second squared: the mean, and what one in twenty or a hundred exceeds. */
  get report() {
    const { slide, firm, low, high, spin, snap, jump } = this;
    const r = (v: number): number => Math.round(v * 1000) / 1000;
    return {
      frames: spin.length,
      /** Of feet that stood two frames ago and still will in two; and of all that touch the ground. */
      firm: r(mean(firm)), firm95: r(share(firm, 0.95)),
      slide: r(mean(slide)), slide95: r(share(slide, 0.95)), planted: r(slide.length / Math.max(1, spin.length * 2)),
      sunk95: r(share(low, 0.95)), floats95: r(share(high, 0.95)), spin95: r(share(spin, 0.95)), spin99: r(share(spin, 0.99)),
      knee99: r(share(snap, 0.99)), knee999: r(share(snap, 0.999)), jerk99: r(share(jump, 0.99)), jerk999: r(share(jump, 0.999)),
    };
  }
}
