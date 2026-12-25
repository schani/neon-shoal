import { Quaternion, Vector3 } from 'three/webgpu';

/** Where a rig wants the camera, before transitions and shake. */
export interface Pose {
  position: Vector3;
  rotation: Quaternion;
  /** Vertical field of view in degrees. */
  fov: number;
  /** What it looks at, in metres ahead. */
  focus: number;
  /** T-stop. */
  stop: number;
}

export const createPose = (): Pose => ({ position: new Vector3(), rotation: new Quaternion(), fov: 35, focus: 60, stop: 2.8 });

export const copyPose = (to: Pose, from: Pose): void => {
  to.position.copy(from.position);
  to.rotation.copy(from.rotation);
  to.fov = from.fov;
  to.focus = from.focus;
  to.stop = from.stop;
};
