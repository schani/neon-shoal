import { Quaternion, Vector3 } from 'three/webgpu';

/** Where a rig wants the camera, before transitions and shake. */
export interface Pose {
  position: Vector3;
  rotation: Quaternion;
  /** Vertical field of view in degrees. */
  fov: number;
  /** Nearest thing it can show, in metres. Far eyes need depth precision more than close things. */
  near: number;
  /** What it looks at, in metres ahead. */
  focus: number;
  /** How far the lens is open: 5 / T-stop. 0 keeps everything sharp. */
  blur: number;
}

export const createPose = (): Pose => ({ position: new Vector3(), rotation: new Quaternion(), fov: 35, near: 0.1, focus: 60, blur: 0 });

export const copyPose = (to: Pose, from: Pose): void => {
  to.position.copy(from.position);
  to.rotation.copy(from.rotation);
  to.fov = from.fov;
  to.near = from.near;
  to.focus = from.focus;
  to.blur = from.blur;
};
