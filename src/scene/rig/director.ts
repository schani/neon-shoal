import { type PerspectiveCamera, Quaternion, Vector3 } from 'three/webgpu';
import { copyPose, createPose, type Pose } from './pose';
import { clamp01, easeInOut, Kick, lerp } from './smooth';

/** Puts one rig's pose on the camera, blends between rigs in a single move, and adds shake. */
export class Director {
  /** What the camera shows, shake excluded. */
  readonly pose: Pose = createPose();
  private readonly from: Pose = createPose();
  private t = 1;
  private seconds = 1;
  private trauma = 0;
  private time = 0;
  private readonly bump = new Kick(260, 22);
  private readonly offset = new Vector3();
  private readonly twist = new Quaternion();

  constructor(private readonly camera: PerspectiveCamera) {}

  get moving(): boolean {
    return this.t < 1;
  }

  /** From wherever the camera is now, glide into the next rig. */
  transition(seconds: number): void {
    copyPose(this.from, this.pose);
    this.t = 0;
    this.seconds = seconds;
  }

  cut(): void {
    this.t = 1;
  }

  /** 0..1 rumble that dies out. */
  shake(amount: number): void {
    this.trauma = clamp01(this.trauma + amount);
  }

  /** One soft push down, in metres at 60 m distance. */
  nudge(amount: number): void {
    this.bump.velocity -= amount * 16;
  }

  update(dt: number, goal: Pose): void {
    const { pose, from, camera } = this;
    if (this.t < 1) {
      this.t = Math.min(1, this.t + dt / this.seconds);
      const k = easeInOut(this.t);
      // Height leads on the way up and lags on the way down, so the path arcs over the roofs.
      const down = goal.position.y < from.position.y;
      const flat = easeInOut(down ? this.t * 1.35 : (this.t - 0.26) * 1.35);
      const high = easeInOut(down ? (this.t - 0.12) * 1.14 : this.t * 1.14);
      pose.position.set(
        lerp(from.position.x, goal.position.x, flat),
        lerp(from.position.y, goal.position.y, high),
        lerp(from.position.z, goal.position.z, flat),
      );
      pose.rotation.slerpQuaternions(from.rotation, goal.rotation, k);
      pose.fov = lerp(from.fov, goal.fov, k);
      pose.near = lerp(from.near, goal.near, k);
      pose.focus = lerp(from.focus, goal.focus, k);
      pose.blur = lerp(from.blur, goal.blur, k);
    } else copyPose(pose, goal);

    this.time += dt;
    this.trauma = Math.max(0, this.trauma - dt * 1.6);
    const power = this.trauma * this.trauma;
    const n = (seed: number) => Math.sin(this.time * 31 + seed) * 0.6 + Math.sin(this.time * 53 + seed * 2.7) * 0.4;
    camera.quaternion.copy(pose.rotation);
    if (power > 0) camera.quaternion.multiply(this.twist.set(n(1) * power * 0.016, n(2) * power * 0.016, n(3) * power * 0.02, 1).normalize());
    const reach = Math.min(3, pose.focus / 60);
    camera.position.copy(pose.position).add(this.offset.set(0, this.bump.step(dt) * reach, 0));
    if (camera.fov !== pose.fov || camera.near !== pose.near) {
      camera.fov = pose.fov;
      camera.near = pose.near;
      camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld();
  }
}
