import { Euler, Vector3 } from 'three/webgpu';
import { copyPose, createPose, type Pose } from './pose';
import { clamp, Damped, lerp, smooth } from './smooth';

/** Metres from the middle that the camera may go, short of the ships at anchor. */
const RANGE = 230;
/** Metres of flight after which something may be right before the lens, and the nearest it can show then. */
const AWAY = 20;
const NEAR = 0.1;

/** Photographer's camera: flies anywhere, rolls, changes lens. */
export class FreeRig {
  readonly pose: Pose = createPose();
  fov = 35;
  /** Degrees. */
  roll = 0;
  focus = 60;
  cuts = 0;
  private range = RANGE;
  private near = NEAR;
  private readonly origin = new Vector3();
  private readonly position = new Vector3();
  private readonly velocity = new Vector3();
  private readonly euler = new Euler(0, 0, 0, 'YXZ');
  private readonly yaw = new Damped(0);
  private readonly pitch = new Damped(0);
  private wantYaw = 0;
  private wantPitch = 0;

  /** Take over from another rig without a jump. */
  start(from: Pose): void {
    copyPose(this.pose, from);
    this.position.copy(from.position);
    this.origin.copy(from.position);
    this.near = from.near;
    this.range = Math.max(RANGE, Math.hypot(from.position.x, from.position.z));
    this.velocity.set(0, 0, 0);
    this.euler.setFromQuaternion(from.rotation, 'YXZ');
    this.wantYaw = this.euler.y;
    this.wantPitch = this.euler.x;
    this.yaw.snap(this.wantYaw);
    this.pitch.snap(this.wantPitch);
    this.fov = from.fov;
    this.focus = from.focus;
    this.roll = 0;
  }

  look(dx: number, dy: number): void {
    const k = 0.0032 * (this.fov / 50);
    this.wantYaw -= dx * k;
    this.wantPitch = clamp(this.wantPitch - dy * k, -1.5, 1.5);
  }

  /** Each axis -1..1; `fast` triples the speed. */
  update(dt: number, right: number, up: number, forward: number, fast: boolean): void {
    const speed = clamp(this.position.y * 0.7 + 5, 6, 70) * (fast ? 3 : 1);
    this.euler.set(this.pitch.step(this.wantPitch, 0.1, dt), this.yaw.step(this.wantYaw, 0.1, dt), (this.roll * Math.PI) / 180, 'YXZ');
    this.pose.rotation.setFromEuler(this.euler);
    const want = new Vector3(right, 0, -forward).applyQuaternion(this.pose.rotation);
    want.y += up;
    this.velocity.lerp(want.multiplyScalar(speed), 1 - Math.exp(-dt * 5));
    this.position.addScaledVector(this.velocity, dt);
    this.position.y = clamp(this.position.y, 0.6, 260);
    const r = Math.hypot(this.position.x, this.position.z);
    if (r > this.range) this.position.multiply(new Vector3(this.range / r, 1, this.range / r));
    this.pose.position.copy(this.position);
    this.pose.near = Math.min(this.pose.near, lerp(this.near, NEAR, smooth(0, AWAY, this.position.distanceTo(this.origin))));
    this.pose.fov = this.fov;
    this.pose.focus = this.focus;
    this.pose.blur = 1;
  }
}
