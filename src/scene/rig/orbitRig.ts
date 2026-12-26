import { Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import { CELL, levelTop, type Town, WORLD_RADIUS } from '../../model';
import { createPose, type Pose } from './pose';
import { clamp, Damped, easeInOut, lerp, nearAngle, smooth } from './smooth';

/** Framing: the height a metre of `distance` shows. Further out the eye steps back and the lens grows to match. */
const FOV = 35;
const NORMAL = 38;
const focal = (distance: number, tele: number): number => {
  const long = Math.max(72, lerp(NORMAL, 100, smooth(40, 130, distance)));
  return lerp(lerp(NORMAL, 58, smooth(30, 90, distance)), long, tele);
};
/** Tangent of half the picture's height. */
const half = (mm: number): number => (Math.tan((FOV * Math.PI) / 360) * NORMAL) / mm;
const MIN_DISTANCE = 13;
const MAX_DISTANCE = 420;
/** The camera points above its target, to keep the horizon this far up the upper half of the picture. */
const HORIZON = 0.6;
const LOWEST = 0.03;
const STEEPEST = 1.5;
/** Radians of tilt that come with turning. */
const TOUCH = 0.05;
const UP = new Vector3(0, 1, 0);
const RIGHT = new Vector3(1, 0, 0);
/** Pace of the swing, radians per second. */
const SWAY = 0.07;

/** Height at which the camera clears the sea and the buildings around (x, z). */
export function lowest(town: Town, x: number, z: number): number {
  const { grid } = town;
  let floor = 1.7;
  const c = grid.cellAt(x, z);
  if (c < 0) return floor;
  for (let k = 0; k < 4; k++)
    for (const n of grid.vertCells[grid.quads[c * 4 + k]!]!) {
      const top = town.top(n);
      if (top < 0) continue;
      const d = Math.hypot(grid.centers[n * 2]! - x, grid.centers[n * 2 + 1]! - z);
      floor = Math.max(floor, lerp(1.7, levelTop(top) + 2.6, smooth(CELL * 1.8, CELL * 0.85, d)));
    }
  return floor;
}

/** Pitch from which a view of this size has a skyline. The wheel leads back to it. */
export const restPitch = (distance: number): number => lerp(0.28, 0.21, smooth(30, 110, distance));
/** Pitch from which decks behind the houses can be reached. */
const workPitch = (distance: number): number => lerp(0.28, 0.45, smooth(35, 70, distance));

/** Radians the camera points above its target; none from high up, where no horizon can be had. */
function headroom(pitch: number, distance: number, tele: number): number {
  const tall = half(focal(distance, tele));
  // The target itself stays in the middle third.
  const most = Math.atan(lerp(0.2, 0.45, smooth(30, 110, distance)) * tall);
  return clamp(pitch - Math.atan(HORIZON * tall), 0, most) * (1 - smooth(0.3, 0.62, pitch));
}

/** Of a view at its own pitch, without a zoom lens: metres from the target to the eye, and the direction and size of the picture. */
function rest(distance: number): { up: number; back: number; down: number; tall: number } {
  const mm = focal(distance, 0);
  const pitch = restPitch(distance);
  const away = (distance * mm) / NORMAL;
  return { up: Math.sin(pitch) * away, back: Math.cos(pitch) * away, down: pitch - headroom(pitch, distance, 0), tall: half(mm) };
}

/** Height of the target at which water so many metres in front of it shows at `at`, from -1 below to 1 above. */
export function footing(distance: number, nearer: number, at: number): number {
  const { up, back, down, tall } = rest(distance);
  return Math.tan(down - Math.atan(at * tall)) * (back - nearer) - up;
}

/** Where a point straight above the target shows, from -1 below to 1 above. */
export function shown(distance: number, above: number): number {
  const { up, back, down, tall } = rest(distance);
  return Math.tan(down - Math.atan2(up - above, back)) / tall;
}

interface View {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  distance: number;
  tele: number;
}

interface Flight {
  from: View;
  to: View;
  t: number;
  seconds: number;
  /** Extra distance at the halfway point, so long hops rise over the city. */
  arc: number;
  /** Nobody asked for it: any input ends it. */
  unasked?: boolean;
}

/** Diorama camera: drag to rotate, pan along the sea, zoom towards a point. Everything eases and coasts. */
export class OrbitRig {
  readonly target = new Vector3(0, 6, 0);
  yaw = 0.7;
  pitch = 0.55;
  distance = 90;
  /** 0: the lens that goes with the distance. 1: 72 mm and longer, from further back. */
  tele = 0;
  /** How far the player has tilted away from restPitch(). */
  private own = 0;
  /** `own` when the camera came up for the builder. */
  private risen: number | null = null;
  /** Swings slowly by itself, at most this many radians per second. */
  drift = 0;
  readonly pose: Pose = createPose();
  /** Bumped by snap(), so a transition in progress can be cut. */
  cuts = 0;
  private readonly now = {
    x: new Damped(0),
    y: new Damped(6),
    z: new Damped(0),
    yaw: new Damped(0.7),
    pitch: new Damped(0.55),
    distance: new Damped(90),
    tele: new Damped(0),
  };
  private readonly lift = new Damped(0);
  private flight: Flight | null = null;
  private readonly spin = { yaw: 0, pitch: 0, x: 0, z: 0 };
  /** Drag speed over the last few frames, in units per second. */
  private readonly drag = { yaw: 0, pitch: 0, x: 0, z: 0 };
  private held = false;
  private driftTime = 0;
  private viewportHeight = 900;
  private readonly last = new Vector3();
  private readonly look = new Matrix4();
  private readonly tilt = new Quaternion();

  constructor(private readonly town: Town) {
    this.snap();
  }

  /** CSS pixels, so a pan keeps the ground under the pointer. */
  resize(height: number): void {
    this.viewportHeight = height;
  }

  get flying(): boolean {
    return !!this.flight;
  }

  rotate(dx: number, dy: number): void {
    this.takeOver();
    this.turn(-dx * 0.0052, dy * 0.0042);
    this.drag.yaw -= dx * 0.0052;
    this.drag.pitch += dy * 0.0042;
  }

  /** Screen-space drag in pixels. */
  pan(dx: number, dy: number): void {
    this.takeOver();
    const k = (2 * this.distance * Math.tan((FOV * Math.PI) / 360)) / this.viewportHeight;
    const depth = k / Math.max(0.35, Math.sin(this.pitch));
    const s = Math.sin(this.yaw);
    const c = Math.cos(this.yaw);
    const x = -dx * k * c - dy * depth * s;
    const z = dx * k * s - dy * depth * c;
    this.move(x, z);
    this.drag.x += x;
    this.drag.z += z;
  }

  /** Continuous input from keys or a stick, each -1..1, applied for `dt` seconds. */
  drive(right: number, forward: number, turn: number, dt: number): void {
    if (!right && !forward && !turn) return;
    this.takeOver();
    const v = (10 + this.distance * 0.55) * dt;
    const s = Math.sin(this.yaw);
    const c = Math.cos(this.yaw);
    this.move((right * c - forward * s) * v, (-right * s - forward * c) * v);
    this.turn(turn * 1.7 * dt, 0);
  }

  /** Positive zooms in. The point `at` stays put on screen. */
  zoom(amount: number, at?: { x: number; y: number; z: number }): void {
    this.takeOver();
    const before = this.distance;
    this.distance = clamp(before * Math.exp(-amount), MIN_DISTANCE, MAX_DISTANCE);
    const ease = Math.exp(-Math.abs(amount) * 2);
    this.tele *= ease;
    const lean = this.pitch - this.own - restPitch(before);
    // Far out, where nobody builds, the player's own tilt goes too.
    if (amount < 0) this.own *= ease ** smooth(70, 130, this.distance);
    this.pitch = clamp(restPitch(this.distance) + this.own + lean * ease, LOWEST, STEEPEST);
    const s = this.distance / before;
    if (at) {
      const { target } = this;
      target.set(lerp(at.x, target.x, s), clamp(lerp(at.y, target.y, s), Math.min(1.6, target.y), 85), lerp(at.z, target.z, s));
    }
    if (amount < 0) this.target.y = lerp(this.target.y, 6, smooth(80, 320, this.distance) * 0.2);
    this.bound();
  }

  /** The pointer let go: keep turning for a moment. */
  release(): void {
    if (!this.held) return;
    this.held = false;
    const { spin, drag } = this;
    const reach = this.distance * 0.06;
    Object.assign(spin, { yaw: clamp(drag.yaw, -0.14, 0.14), pitch: clamp(drag.pitch, -0.08, 0.08), x: clamp(drag.x, -reach, reach), z: clamp(drag.z, -reach, reach) });
  }

  /** Somebody builds at a point: come up to look over the houses around it, unless the player has gone low. */
  rise(at: { x: number; y: number; z: number }): void {
    const { own } = this;
    const pitch = workPitch(this.distance);
    if (this.flight || own < -TOUCH || pitch - this.pitch < 0.03) return;
    this.lean(pitch, new Vector3(at.x, at.y, at.z));
    this.risen = own;
  }

  /** Nobody builds any more: back to the skyline, unless the player has tilted since. */
  sink(): void {
    if (this.risen !== null && Math.abs(this.own - this.risen) < TOUCH) this.lean(restPitch(this.distance) + this.own, this.target.clone());
    this.risen = null;
  }

  /** Ease to another pitch round a point, which stays where it is in the picture. */
  private lean(pitch: number, at: Vector3): void {
    const { own } = this;
    const from = this.current();
    const to = { ...from, pitch };
    const turn = headroom(from.pitch, from.distance, from.tele) - from.pitch - headroom(pitch, to.distance, to.tele) + pitch;
    const eye = this.eye(from, new Vector3()).sub(at).applyAxisAngle(new Vector3(Math.cos(from.yaw), 0, -Math.sin(from.yaw)), -turn).add(at);
    const { x, y, z } = eye.sub(this.eye({ ...to, x: 0, y: 0, z: 0 }, new Vector3()));
    this.flyTo(x, clamp(y, Math.min(1.6, from.y), 85), z, to.distance, to.yaw, pitch, to.tele);
    this.own = own;
  }

  /** Ease to a point, optionally with a new distance, yaw, pitch and lens. */
  flyTo(x: number, y: number, z: number, distance = this.distance, yaw = this.yaw, pitch = this.pitch, tele = this.tele): void {
    const from = this.current();
    const to: View = { x, y, z, yaw: nearAngle(from.yaw, yaw), pitch, distance: clamp(distance, MIN_DISTANCE, MAX_DISTANCE), tele };
    const travel = Math.hypot(x - from.x, z - from.z);
    const seconds = clamp(0.7 + travel * 0.006 + Math.abs(Math.log(to.distance / from.distance)) * 0.35, 0.8, 2.2);
    this.rest();
    this.own = 0;
    this.risen = null;
    this.flight = { from, to, t: 0, seconds, arc: Math.max(0, travel * 0.45 - Math.max(from.distance, to.distance) * 0.15) };
  }

  /** As flyTo(), but taking `seconds`, and only until the player does anything. */
  glide(x: number, y: number, z: number, distance: number, yaw: number, pitch: number, seconds: number): void {
    this.flyTo(x, y, z, distance, yaw, pitch);
    Object.assign(this.flight!, { seconds, unasked: true });
  }

  /** The player does something: a glide stops dead. */
  stir(): void {
    if (!this.flight?.unasked) return;
    this.land();
    for (const n of Object.values(this.now)) n.velocity = 0;
  }

  /** Jump to the current settings without easing. */
  snap(): void {
    const n = this.now;
    this.flight = null;
    this.rest();
    this.own = 0;
    this.risen = null;
    n.x.snap(this.target.x);
    n.y.snap(this.target.y);
    n.z.snap(this.target.z);
    n.yaw.snap(this.yaw);
    n.pitch.snap(this.pitch);
    n.distance.snap(this.distance);
    n.tele.snap(this.tele);
    this.lift.snap(this.liftFor(this.eye(this.current(), this.pose.position)));
    this.cuts++;
    this.compose();
    this.last.copy(this.pose.position);
  }

  update(dt: number): void {
    if (this.flight) this.fly(dt);
    else {
      this.coast(dt);
      if (this.drift) {
        this.driftTime += dt;
        this.yaw += this.drift * smooth(0, 4, this.driftTime) * Math.cos(this.driftTime * SWAY) * dt;
        this.pitch += Math.cos(this.driftTime * 0.13) * this.drift * 0.13 * dt;
      } else this.driftTime = 0;
    }
    const n = this.now;
    const follow = this.flight ? 0.02 : 0.16;
    n.x.step(this.target.x, follow, dt);
    n.y.step(this.target.y, follow, dt);
    n.z.step(this.target.z, follow, dt);
    n.yaw.step(this.yaw, follow * 0.8, dt);
    n.pitch.step(this.pitch, follow * 0.8, dt);
    n.distance.step(this.distance, follow * 1.2, dt);
    n.tele.step(this.tele, follow * 1.2, dt);
    const eye = this.eye(this.current(), this.pose.position);
    // Look ahead along the motion, so the rise starts before the wall arrives.
    const ahead = new Vector3().subVectors(eye, this.last).multiplyScalar(clamp(0.3 / Math.max(dt, 1e-3), 0, 30));
    this.last.copy(eye);
    const need = Math.max(this.liftFor(eye), this.liftFor(ahead.clampLength(0, 25).add(eye)));
    this.lift.step(need, need > this.lift.value ? 0.22 : 0.7, dt);
    this.compose();
  }

  private compose(): void {
    const n = this.now;
    const { pose } = this;
    this.eye(this.current(), pose.position);
    pose.position.y += Math.max(0, this.lift.value);
    const target = new Vector3(n.x.value, n.y.value, n.z.value);
    pose.rotation.setFromRotationMatrix(this.look.lookAt(pose.position, target, UP));
    const pitch = Math.asin(clamp((pose.position.y - target.y) / pose.position.distanceTo(target), -1, 1));
    pose.rotation.multiply(this.tilt.setFromAxisAngle(RIGHT, headroom(pitch, n.distance.value, n.tele.value)));
    pose.fov = (Math.atan(half(focal(n.distance.value, n.tele.value))) * 360) / Math.PI;
    pose.near = lerp(0.1, 4, smooth(40, 130, n.distance.value));
    pose.focus = pose.position.distanceTo(target);
    pose.blur = 1 - smooth(16, 40, n.distance.value);
  }

  private current(): View {
    const n = this.now;
    return { x: n.x.value, y: n.y.value, z: n.z.value, yaw: n.yaw.value, pitch: n.pitch.value, distance: n.distance.value, tele: n.tele.value };
  }

  private eye(v: View, out: Vector3): Vector3 {
    const back = (v.distance * focal(v.distance, v.tele)) / NORMAL;
    const h = Math.cos(v.pitch) * back;
    return out.set(v.x + Math.sin(v.yaw) * h, v.y + Math.sin(v.pitch) * back, v.z + Math.cos(v.yaw) * h);
  }

  /** How far the camera must rise to clear the sea and the buildings around it. */
  private liftFor(p: Vector3): number {
    return Math.max(0, lowest(this.town, p.x, p.z) - p.y);
  }

  private fly(dt: number): void {
    const f = this.flight!;
    f.t = Math.min(1, f.t + dt / f.seconds);
    const k = easeInOut(f.t);
    this.target.set(lerp(f.from.x, f.to.x, k), lerp(f.from.y, f.to.y, k), lerp(f.from.z, f.to.z, k));
    this.yaw = lerp(f.from.yaw, f.to.yaw, k);
    this.pitch = lerp(f.from.pitch, f.to.pitch, k);
    this.tele = lerp(f.from.tele, f.to.tele, k);
    this.distance = f.from.distance * Math.pow(f.to.distance / f.from.distance, k) + f.arc * Math.sin(Math.PI * k) ** 2;
    if (f.t >= 1) this.flight = null;
  }

  private coast(dt: number): void {
    const { spin, drag } = this;
    if (this.held) {
      // `drag` holds distance moved; turn it into a decaying speed estimate.
      const k = Math.exp(-dt * 14);
      for (const key of ['yaw', 'pitch', 'x', 'z'] as const) drag[key] *= k;
      return;
    }
    const v = dt * 11;
    if (Math.abs(spin.yaw) + Math.abs(spin.pitch) > 1e-5) this.turn(spin.yaw * v, spin.pitch * v);
    if (Math.abs(spin.x) + Math.abs(spin.z) > 1e-4) this.move(spin.x * v, spin.z * v);
    const decay = Math.exp(-dt * 5);
    for (const key of ['yaw', 'pitch', 'x', 'z'] as const) spin[key] *= decay;
  }

  /** Any input cancels a flight and catches a coasting camera. */
  private takeOver(): void {
    if (this.flight) this.land();
    if (!this.held) this.rest();
    this.held = true;
  }

  /** End a flight where it is. */
  private land(): void {
    this.flight = null;
    const c = this.current();
    this.target.set(c.x, c.y, c.z);
    Object.assign(this, { yaw: c.yaw, pitch: c.pitch, distance: c.distance, tele: c.tele });
  }

  private rest(): void {
    for (const o of [this.spin, this.drag]) Object.assign(o, { yaw: 0, pitch: 0, x: 0, z: 0 });
  }

  private turn(yaw: number, pitch: number): void {
    this.yaw += yaw;
    const before = this.pitch;
    this.pitch = clamp(before + pitch, LOWEST, STEEPEST);
    this.own += this.pitch - before;
  }

  private move(x: number, z: number): void {
    this.target.x += x;
    this.target.z += z;
    this.bound();
  }

  private bound(): void {
    const r = Math.hypot(this.target.x, this.target.z);
    if (r > WORLD_RADIUS) {
      this.target.x *= WORLD_RADIUS / r;
      this.target.z *= WORLD_RADIUS / r;
    }
  }
}
