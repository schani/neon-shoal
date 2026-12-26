import { Rng } from '../../model';
import type { Build } from './hulls';
import { Spring, wrap } from './motion';
import type { Pose, Ship } from './ship';

const G = 9.81;
/** Waves behind a ship run out at this angle to its way, inside this wedge (Kelvin). */
const RUN = (35.3 * Math.PI) / 180;
const WEDGE = 2.83;
/** Metres to the side in which a wake is felt, and at which it is as high as at the hull. */
const FELT = 45;
const NEAR = 5;
/** Waves in a wake. */
const TRAIN = 5;

interface Swell {
  /** Metres high, 1/s, 1/m. */
  size: number;
  omega: number;
  k: number;
  /** Direction it runs in. */
  dx: number;
  dz: number;
  /** Seconds since its middle passed. */
  t: number;
}

/** The slop of the harbour: small waves of many lengths, so that nothing rocks evenly or like its neighbour. */
class Slop {
  private readonly parts: readonly (readonly [omega: number, phase: number])[];

  /** Its waves run at `least` to `most`, 1/s. */
  constructor(rng: Rng, least: number, most: number) {
    this.parts = Array.from({ length: 6 }, (_, i) => [least + ((most - least) * (i + rng.next())) / 6, rng.next() * 7] as const);
  }

  /** Half of one, root mean square. */
  at(t: number): number {
    let sum = 0;
    for (const [omega, phase] of this.parts) sum += Math.sin(omega * t + phase);
    return sum * 0.29;
  }
}

/** What rocks a hull besides the swell of the open sea: turns, the engines, other people's wakes and the slop of the harbour. */
export class Rock {
  readonly heave = new Spring();
  readonly pitch = new Spring();
  readonly roll = new Spring();
  /** What wakes push a hull on its lines with, m/s² along the scene's axes. */
  pushX = 0;
  pushZ = 0;
  private readonly trains: Swell[] = [];
  private readonly slop: Record<'heave' | 'pitch' | 'roll', Slop>;
  private clock = 0;

  constructor(
    private readonly build: Build,
    seed: number,
  ) {
    const rng = new Rng(Math.floor(seed * 1e6));
    const swing = (Math.PI * 2) / build.roll;
    this.slop = { heave: new Slop(rng, swing * 0.3, swing * 0.7), pitch: new Slop(rng, swing * 0.4, swing * 0.85), roll: new Slop(rng, swing * 0.5, swing) };
  }

  /** The wake of a ship that runs at `speed` on `yaw`, `side` metres to port of this hull's place in it. */
  wake(from: Build, speed: number, yaw: number, side: number): void {
    const k = G / (speed * Math.cos(RUN)) ** 2;
    const size = from.wash * 0.3 * Math.min(1.5, speed / from.cruise) ** 2 * Math.sqrt(NEAR / (NEAR + Math.abs(side)));
    const angle = yaw + Math.sign(side) * (Math.PI / 2 - RUN + 0.35);
    const omega = Math.sqrt(G * k);
    if (this.trains.length < 4) this.trains.push({ size, omega, k, dx: Math.sin(angle), dz: Math.cos(angle), t: (-TRAIN * Math.PI) / omega });
  }

  update(dt: number, ship: Ship): void {
    const { build, slop, heave, pitch, roll } = this;
    const { length, beam, tender, thrust, top } = build.how;
    const t = (this.clock += dt);
    const swing = (Math.PI * 2) / build.roll;
    const own = Math.sqrt(G / (2 * build.draught));
    // Small hulls feel the slop of the harbour, and those who move about in them.
    const light = 7 / length;
    let up = slop.heave.at(t) * 0.016 * light;
    // Outwards in a turn; the bow comes up with speed and when the engines pull.
    let lean = slop.roll.at(t) * 0.011 * light * light + ship.ahead * ship.turn * tender;
    let tilt = slop.pitch.at(t) * 0.006 * light + 0.05 * Math.min(1, ship.ahead ** 2 / (G * length)) * Math.sign(ship.ahead) + ship.power * thrust * 0.02 - (ship.ahead / top) * thrust * 0.01;
    this.pushX = this.pushZ = 0;
    const [s, c] = [Math.sin(ship.yaw), Math.cos(ship.yaw)];
    for (let i = this.trains.length - 1; i >= 0; i--) {
      const w = this.trains[i]!;
      w.t += dt;
      const width = (TRAIN * Math.PI) / w.omega;
      if (w.t > width * 1.2) {
        this.trains.splice(i, 1);
        continue;
      }
      const size = w.size * Math.exp(-((w.t / width) ** 2) * 4) * Math.exp(-w.k * build.draught);
      const [along, across] = [w.k * (w.dx * s + w.dz * c), w.k * (w.dx * c - w.dz * s)];
      const [sl, sb] = [Math.max(1e-3, (Math.abs(along) * length) / 2), Math.max(1e-3, (Math.abs(across) * beam) / 2)];
      const [a, b] = [Math.cos(w.omega * w.t), Math.sin(w.omega * w.t)];
      const wide = Math.sin(sb) / sb;
      up += ((size * Math.sin(sl)) / sl) * wide * a;
      tilt += ((size * wide * 6) / length / sl) * (Math.sin(sl) / sl - Math.cos(sl)) * Math.sign(along) * b;
      lean += size * across * Math.max(0, 1 - (sb / 2.2) ** 2) * b;
      this.pushX += w.dx * w.omega ** 2 * size * 0.35 * (Math.sin(sl) / sl) * b;
      this.pushZ += w.dz * w.omega ** 2 * size * 0.35 * (Math.sin(sl) / sl) * b;
    }
    heave.update(up, dt, Math.min(own, 4), 0.5);
    pitch.update(tilt, dt, Math.min(own, 4), 0.5);
    roll.update(lean, dt, swing, 0.16);
  }
}

/** Whether a wake of a ship has just reached a place: `was` and the result say how far ahead of it the place is, in metres. */
export function reached(by: Ship, x: number, z: number, was: number): { ahead: number; side: number; hit: boolean } {
  const [s, c] = [Math.sin(by.yaw), Math.cos(by.yaw)];
  const [dx, dz] = [x - by.x, z - by.z];
  const side = dx * c - dz * s;
  const ahead = dx * s + dz * c + WEDGE * Math.abs(side);
  return { ahead, side, hit: was > 0 && ahead <= 0 && was < 12 && Math.abs(side) < FELT };
}

/** Metres that lines let a hull go before they take the strain, as a share of its length, and how hard they pull then, 1/s². */
const SLACK = 0.035;
const PULL = 0.9;

/** Lines from a hull to the shore: it wanders off until they are taut, and comes back. */
export class Lines {
  private along = 0;
  private across = 0;
  private round = 0;
  private va = 0;
  private vc = 0;
  private vr = 0;
  private clock: number;

  constructor(
    private readonly build: Build,
    seed: number,
  ) {
    this.clock = seed * 900;
  }

  /** Tie up a ship that has come to a place. */
  tie(berth: Pose, ship: Ship): void {
    const [s, c] = [Math.sin(berth.yaw), Math.cos(berth.yaw)];
    const [dx, dz] = [ship.x - berth.x, ship.z - berth.z];
    Object.assign(this, { along: dx * s + dz * c, across: dx * c - dz * s, round: wrap(ship.yaw - berth.yaw), va: ship.ahead, vc: ship.aside, vr: ship.turn });
  }

  /** Where a hull that is tied up at a place lies now. */
  update(dt: number, berth: Pose, rock: Rock, out: Pose): void {
    const h = Math.min(dt, 0.05);
    this.clock += h;
    const { length } = this.build.how;
    const slack = Math.min(0.28, length * SLACK);
    const [s, c] = [Math.sin(berth.yaw), Math.cos(berth.yaw)];
    const t = this.clock;
    // Eddies along the quay and a breeze that comes and goes; heavy hulls take little notice.
    const light = 0.012 * Math.min(1, 9 / length);
    const drag = 0.12;
    const taut = (off: number, v: number, room: number) => (Math.abs(off) > room ? -PULL * (off - Math.sign(off) * room) - 0.9 * v : 0);
    this.va += (light * (Math.sin(t * 0.13) + Math.sin(t * 0.071 + 2)) + (rock.pushX * s + rock.pushZ * c) - drag * this.va + taut(this.along, this.va, slack)) * h;
    this.vc += (light * (Math.sin(t * 0.11 + 1) + Math.sin(t * 0.047)) + (rock.pushX * c - rock.pushZ * s) - drag * this.vc + taut(this.across, this.vc, slack * 0.5)) * h;
    this.vr += ((light * (Math.sin(t * 0.093 + 4) + Math.sin(t * 0.059 + 5))) / length - drag * this.vr + taut(this.round, this.vr, 0.018)) * h;
    this.along += this.va * h;
    this.across += this.vc * h;
    this.round += this.vr * h;
    out.x = berth.x + s * this.along + c * this.across;
    out.z = berth.z + c * this.along - s * this.across;
    out.yaw = berth.yaw + this.round;
  }
}
