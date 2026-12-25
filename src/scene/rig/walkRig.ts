import { Euler, Vector3 } from 'three/webgpu';
import type { Town } from '../../model';
import type { Ground } from '../architecture/streetPlan';
import { createPose, type Pose } from './pose';
import { approach, clamp, Damped, easeInOut, Kick, lerp, nearAngle, smooth } from './smooth';
import { WalkBody, type WalkEvent, type WalkInput } from './walkBody';

export type { WalkInput } from './walkBody';

const EYE = 1.68;
/** Half as wide as the visitor. */
const GIRTH = 0.25;
/** Vertical degrees: a 32 mm lens on a 24 mm tall frame. */
const FOV = 41.1;
/** Upright screens widen the lens until this much fits across. */
const ACROSS = 36;

interface Stop {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

/** A camera move that takes over from the legs: stepping into a lift, sitting down. */
interface Ride {
  points: Vector3[];
  yaws: number[];
  pitch: number;
  t: number;
  seconds: number;
  done: () => void;
}

/** Film camera carried on a WalkBody: heavy, never quite still, and calm on its feet. */
export class WalkRig {
  readonly body: WalkBody;
  readonly pose: Pose = createPose();
  yaw = 0;
  pitch = 0;
  /** 0 keeps the head still. */
  motion = 1;
  /** Pointer speed on top of the usual one. */
  sensitivity = 1;
  cuts = 0;
  /** 0 clear → 1 black, while fished out of the sea. */
  fade = 0;
  readonly events: WalkEvent[] = [];
  private readonly viewYaw = new Damped(0);
  private readonly viewPitch = new Damped(0);
  private readonly eye = new Damped(EYE);
  private readonly dip = new Kick(130, 17);
  private readonly fov = new Damped(FOV);
  private base = FOV;
  private time = 0;
  private readonly tilt = new Damped(0);
  private bob = 0;
  private side = 1;
  private lastPhase = 0;
  private ride: Ride | null = null;
  private seat: { x: number; y: number; z: number } | null = null;

  constructor(
    town: Town,
    private readonly ground: Ground,
  ) {
    this.body = new WalkBody(town);
  }

  get position(): { x: number; y: number; z: number } {
    return this.body;
  }

  get riding(): boolean {
    return !!this.ride;
  }

  get sitting(): boolean {
    return !!this.seat;
  }

  resize(width: number, height: number): void {
    this.base = clamp((Math.atan((Math.tan((ACROSS * Math.PI) / 360) * height) / Math.max(1, width)) * 360) / Math.PI, FOV, 72);
    this.fov.snap(this.base);
  }

  /** Stand at a world position looking along yaw (0 = -z). */
  place(x: number, y: number, z: number, yaw: number): void {
    this.body.place(...this.open(x, y, z));
    this.ride = this.seat = null;
    this.yaw = yaw;
    this.pitch = 0;
    this.viewYaw.snap(yaw);
    this.viewPitch.snap(0);
    this.eye.snap(y + EYE);
    this.cuts++;
    this.compose(0);
  }

  /** A place near by with nothing in the way, to walk on from. */
  private open(x: number, y: number, z: number): [number, number, number] {
    for (let r = 0; r < 3; r += 0.3)
      for (let a = 0; a < 6; a += r ? 0.5 : 6) {
        const [cx, cz] = this.ground.clear(x + Math.sin(a) * r, y, z + Math.cos(a) * r, GIRTH);
        const [ox, oz] = this.ground.clear(cx, y, cz, GIRTH);
        if (Math.hypot(ox - cx, oz - cz) < 0.01 && this.body.fits(cx, y, cz)) return [cx, y, cz];
      }
    return [x, y, z];
  }

  /** Pixels of pointer travel, y down. */
  look(dx: number, dy: number): void {
    const k = 0.0019 * this.sensitivity;
    this.yaw -= dx * k;
    this.pitch = clamp(this.pitch - dy * k, -1.45, 1.45);
  }

  /** Glide through `points` (feet positions) and stand at the last one. */
  glide(points: readonly Stop[], seconds: number, done: () => void = () => {}): void {
    const end = points.at(-1)!;
    const [x, y, z] = this.open(end.x, end.y, end.z);
    this.move([...points.slice(0, -1), { x, y, z, yaw: end.yaw }], seconds, done);
  }

  private move(points: readonly Stop[], seconds: number, done: () => void): void {
    const { x, y, z } = this.body;
    const start = { x, y, z, yaw: this.yaw };
    const all = [start, ...points];
    const yaws: number[] = [];
    for (const p of all) yaws.push(yaws.length ? nearAngle(yaws.at(-1)!, p.yaw) : p.yaw);
    this.seat = null;
    this.ride = { points: all.map((p) => new Vector3(p.x, p.y + EYE, p.z)), yaws, pitch: this.pitch, t: 0, seconds, done };
  }

  sit(x: number, y: number, z: number, yaw: number): void {
    this.move([{ x, y: y - 0.9, z, yaw }], 0.8, () => (this.seat = { x, y, z }));
  }

  stand(): void {
    if (!this.seat) return;
    this.seat = null;
    this.body.recover();
  }

  update(dt: number, input: WalkInput): void {
    this.events.length = 0;
    if (this.ride) this.advance(dt);
    else if (this.seat) {
      if (Math.abs(input.forward) + Math.abs(input.strafe) > 0.3 || input.jump) this.stand();
    } else {
      const { body } = this;
      const from = { x: body.x, z: body.z };
      body.update(dt, input, this.yaw, this.events);
      const [x, z] = this.ground.around(from, body, GIRTH);
      if (x !== body.x || z !== body.z) Object.assign(body, body.fits(x, body.y, z) ? { x, z } : from);
    }

    for (const e of this.events) {
      if (e.type === 'land') this.dip.velocity -= Math.min(e.speed, 14) * 0.22 * this.motion;
    }
    if (this.body.swimming) {
      this.fade = Math.min(1, this.fade + dt / 0.55);
      if (this.fade >= 1) {
        this.body.recover();
        this.eye.snap(this.body.y + EYE);
      }
    } else this.fade = Math.max(0, this.fade - dt / 0.8);
    this.compose(dt);
  }

  private advance(dt: number): void {
    const r = this.ride!;
    r.t = Math.min(1, r.t + dt / r.seconds);
    const k = easeInOut(r.t) * (r.points.length - 1);
    const i = Math.min(r.points.length - 2, Math.floor(k));
    const at = new Vector3().lerpVectors(r.points[i]!, r.points[i + 1]!, k - i);
    this.yaw = lerp(r.yaws[i]!, r.yaws[i + 1]!, k - i);
    this.pitch = r.pitch * (1 - easeInOut(r.t * 1.6));
    const { safe } = this.body;
    const back = { ...safe };
    this.body.place(at.x, at.y - EYE, at.z);
    Object.assign(safe, back);
    if (r.t < 1) return;
    const end = r.points.at(-1)!;
    this.ride = null;
    r.done();
    if (!this.seat) this.body.place(end.x, end.y - EYE, end.z);
  }

  private compose(dt: number): void {
    const { body, pose, motion } = this;
    const glued = !!this.ride || !!this.seat || !body.grounded;
    this.viewYaw.value = nearAngle(this.yaw, this.viewYaw.value);
    const weight = 0.035 + 0.055 * motion;
    this.time += dt;
    // Hands breathe: two slow, unrelated waves, a tenth of a degree or so.
    const drift = (seed: number) => (Math.sin(this.time * 0.83 + seed) * 0.6 + Math.sin(this.time * 2.17 + seed * 3.1) * 0.25) * 0.0022 * motion;
    const yaw = (dt ? this.viewYaw.step(this.yaw, weight, dt) : this.yaw) + drift(1.3);
    const pitch = (dt ? this.viewPitch.step(this.pitch, weight, dt) : this.pitch) + drift(4.7);

    // Small steps in the ground are smoothed; jumps and falls are followed exactly.
    const eye = body.y + EYE + (this.ride || this.seat ? 0 : this.ground.relief(body.x, body.y, body.z));
    if (glued || !dt) this.eye.snap(eye);
    else this.eye.step(eye, 0.18, dt);

    const speed = body.grounded && !this.ride ? body.speed : 0;
    const wanted = motion * smooth(0.4, 3, speed) * (speed > 3.6 ? 1.5 : 1);
    this.bob = approach(this.bob, wanted, dt * 5);
    if (body.phase < this.lastPhase) this.side = -this.side;
    this.lastPhase = body.phase;
    const lift = Math.sin(body.phase * Math.PI) * 0.017 * this.bob;
    const sway = Math.sin(body.phase * Math.PI) * 0.012 * this.bob * this.side;

    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const strafe = body.vx * cos - body.vz * sin;
    const roll = dt ? this.tilt.step(-strafe * 0.0022 * motion, 0.35, dt) : 0;
    const running = smooth(3.2, 5.4, speed);
    pose.fov = dt ? this.fov.step(this.base + running * 3 * motion, 0.6, dt) : this.base;
    pose.position.set(body.x + cos * sway, this.eye.value + lift + this.dip.step(dt), body.z - sin * sway);
    pose.rotation.setFromEuler(new Euler(pitch, yaw, roll + sway * 0.12, 'YXZ'));
    pose.focus = 14;
    pose.blur = 0.9;
  }
}
