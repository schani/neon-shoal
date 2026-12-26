import { type Point, wrap } from './motion';

/**
 * How a hull handles. Nomoto's first-order model of steering, made dimensionless with length and speed as in Fossen's "Handbook of Marine Craft
 * Hydrodynamics and Motion Control" and his Marine Systems Simulator (MIT), with surge against square drag and sway that lags behind the turn.
 */
export interface Handling {
  /** Metres from stem to stern and from side to side. */
  length: number;
  beam: number;
  /** Metres a second with the engines full ahead, and what they add to that each second from a standstill. */
  top: number;
  thrust: number;
  /** Seconds until the engines do as they are told. */
  answer: number;
  /** Nomoto's K and T: how hard it turns for its rudder, and how long it takes to begin and to stop, in ship's lengths run. */
  gain: number;
  lag: number;
  /** Rudder hard over, radians, and how fast it gets there. */
  helm: number;
  swing: number;
  /** What a hull can be given any way and round its middle at low speed, by thrusters, poles or lines: m/s² and rad/s². */
  shove: number;
  twist: number;
  /** Lean outwards for every m/s² of a turn, radians. */
  tender: number;
}

export interface Pose {
  x: number;
  z: number;
  yaw: number;
}

/** What the bridge asks for: engines -1..1, rudder in radians to port, and shares of `shove` ahead and to port and of `twist` to port. */
interface Orders {
  power: number;
  rudder: number;
  haul: number;
  shove: number;
  twist: number;
}

const STEP = 1 / 30;
/** Speed of the water that the screw drives past the rudder, as a share of `top`, with the engines full ahead. */
const RACE = 0.45;
/** Engines astern give less. */
const ASTERN = 0.7;
/** Share of the length by which the point it pivots about lies ahead of the middle: a third of the way aft from the stem. */
const PIVOT = 1 / 6;

const limit = (v: number, most: number): number => Math.max(-most, Math.min(most, v));

/** A hull that obeys its mass: heading and velocity only change through rudder, engines and drag. Yaw is that of the scene, so port is where it grows. */
export class Ship implements Pose {
  x = 0;
  z = 0;
  yaw = 0;
  /** Metres a second ahead and to port, radians a second to port. */
  ahead = 0;
  aside = 0;
  turn = 0;
  /** Where rudder and engines are. */
  rudder = 0;
  power = 0;
  /** Metres run through the water. */
  run = 0;
  readonly orders: Orders = { power: 0, rudder: 0, haul: 0, shove: 0, twist: 0 };
  private owed = 0;

  constructor(readonly how: Handling) {}

  place({ x, z, yaw }: Pose): this {
    return Object.assign(this, { x, z, yaw });
  }

  copy(o: Ship): this {
    const { x, z, yaw, ahead, aside, turn, rudder, power } = o;
    return Object.assign(this, { x, z, yaw, ahead, aside, turn, rudder, power });
  }

  /** Direction over the ground, which is not where the bow points in a turn. */
  get course(): number {
    return this.ahead > 0.3 ? wrap(this.yaw + Math.atan2(this.aside, this.ahead)) : this.yaw;
  }

  update(dt: number, think: (ship: Ship) => void): void {
    this.owed = Math.min(this.owed + dt, 0.25);
    for (; this.owed >= STEP; this.owed -= STEP) {
      think(this);
      this.step(STEP);
    }
  }

  step(h: number): void {
    const { how, orders } = this;
    const { length, top, thrust } = how;
    this.power += (limit(orders.power, 1) - this.power) * (1 - Math.exp(-h / how.answer));
    this.rudder += limit(limit(orders.rudder, how.helm) - this.rudder, how.swing * h);
    // The rudder feels the way the hull has on, and the race of the screw.
    const flow = Math.max(0, this.ahead) + Math.max(0, this.power) * RACE * Math.max(0, top - this.ahead);
    const pace = Math.max(flow, 0.12 * top);
    const lag = (how.lag * length) / pace;
    this.turn += ((how.gain * flow * this.rudder) / length - this.turn) * (1 - Math.exp(-h / lag)) + limit(orders.twist, 1) * how.twist * h;
    // The stern swings out: with way on, sideways and round go together so that a point forward of the middle only runs ahead.
    const slip = -PIVOT * length * this.turn * Math.tanh(this.ahead / 0.6);
    const drag = (0.6 * length) / (Math.abs(this.ahead) + 0.05 * length);
    this.aside += (slip - this.aside) * (1 - Math.exp(-h / drag)) + limit(orders.shove, 1) * how.shove * h;
    const push = thrust * (this.power < 0 ? ASTERN : 1) * this.power;
    this.ahead += (push + limit(orders.haul, 1) * how.shove - (thrust * this.ahead * Math.abs(this.ahead)) / (top * top) + this.aside * this.turn) * h;
    this.yaw = wrap(this.yaw + this.turn * h);
    const [s, c] = [Math.sin(this.yaw), Math.cos(this.yaw)];
    this.x += (s * this.ahead + c * this.aside) * h;
    this.z += (c * this.ahead - s * this.aside) * h;
    this.run += Math.abs(this.ahead) * h;
  }

  /** Engines for a speed. */
  pace(speed: number): void {
    const { top, thrust, answer } = this.how;
    this.orders.power = limit((speed * Math.abs(speed)) / (top * top) + ((speed - this.ahead) * 0.5) / (thrust * Math.max(1, answer)), 1);
  }

  /** Rudder for a direction over the ground; `bend`: how the way ahead curves to port, 1/m. */
  steer(course: number, bend: number): void {
    const { how, orders } = this;
    const flow = Math.max(0.12 * how.top, this.ahead + Math.max(0, this.power) * RACE * Math.max(0, how.top - this.ahead));
    const [k, lag] = [(how.gain * flow) / how.length, (how.lag * how.length) / flow];
    // Quick enough to follow, slow enough not to hunt.
    const wants = bend * this.ahead + wrap(course - this.course) * Math.min(0.9, (0.9 * flow) / how.length);
    const most = k * how.helm * 0.92;
    orders.rudder = (this.turn + lag * Math.min(2, 2.6 / lag) * (limit(wants, most) - this.turn)) / k;
    orders.haul = orders.shove = orders.twist = 0;
  }

  /** Come to lie at a place, or keep to it: engines, thrusters and lines, none faster than `ease` metres a second sideways. */
  settle(to: Pose, ease: number): void {
    const { how, orders } = this;
    const [s, c] = [Math.sin(this.yaw), Math.cos(this.yaw)];
    const [dx, dz] = [to.x - this.x, to.z - this.z];
    // As fast as still leaves room to stop.
    const rate = (left: number, brake: number, most: number) => Math.sign(left) * Math.min(most, Math.sqrt(2 * brake * Math.abs(left)), Math.abs(left) * 0.5);
    const ahead = rate(dx * s + dz * c, how.shove * 0.5, ease * 3.2) - this.ahead;
    const aside = rate(dx * c - dz * s, how.shove * 0.4, ease);
    const round = rate(wrap(to.yaw - this.yaw), how.twist * 0.4, Math.min(0.12, (ease * 2.4) / how.length));
    // The engines answer too late for the last of it.
    if (Math.abs(ahead) > 0.25) this.pace(this.ahead + ahead);
    else orders.power = 0;
    orders.rudder = 0;
    orders.haul = (ahead * 1.2) / how.shove;
    orders.shove = ((aside - this.aside) * 1.2) / how.shove;
    orders.twist = ((round - this.turn) * 1.2) / how.twist;
  }

  /** Whether it lies there. */
  rests({ x, z, yaw }: Pose, metres = 0.12): boolean {
    return Math.hypot(x - this.x, z - this.z) < metres && Math.abs(wrap(yaw - this.yaw)) < 0.02 && Math.hypot(this.ahead, this.aside) < 0.05;
  }

  /** A point of the hull, metres ahead of its middle and to port. */
  at(ahead: number, port: number, out: Point): Point {
    const [s, c] = [Math.sin(this.yaw), Math.cos(this.yaw)];
    out.x = this.x + s * ahead + c * port;
    out.z = this.z + c * ahead - s * port;
    return out;
  }
}

/** Metres of the radius a hull turns in with its rudder hard over. */
export const circle = ({ length, gain, helm }: Handling): number => length / (gain * helm);
