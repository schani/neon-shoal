import { Frustum, Matrix4, type PerspectiveCamera, Vector3, WebGPUCoordinateSystem } from 'three/webgpu';

/** Nothing counts as closer, metres. */
const CLOSEST = 0.4;
/** What a camera would see after turning round counts for this much. */
const UNSEEN = 0.2;

/** How large things are in the picture. */
export class Sight {
  private readonly eye = new Vector3();
  private readonly frustum = new Frustum();
  /** Pixels per metre at one metre. */
  private zoom = 1;

  aim(camera: PerspectiveCamera, height: number): void {
    camera.updateMatrixWorld();
    this.eye.setFromMatrixPosition(camera.matrixWorld);
    this.frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), WebGPUCoordinateSystem);
    this.zoom = (camera.projectionMatrix.elements[5]! * height) / 2;
  }

  /** Pixels that a metre covers at the closest point of a ball; fewer when the ball is out of the picture. */
  scale(x: number, y: number, z: number, radius: number): number {
    const { eye, frustum } = this;
    const seen = frustum.planes.every(({ normal: n, constant }) => n.x * x + n.y * y + n.z * z + constant > -radius);
    return this.size(Math.hypot(x - eye.x, y - eye.y, z - eye.z) - radius, seen);
  }

  /** The same for a box: its lowest and highest corner, from `at` on. */
  box(corners: Float32Array, at: number): number {
    const { eye, frustum } = this;
    const c = (k: number): number => corners[at + k]!;
    const seen = frustum.planes.every(({ normal: n, constant }) => n.x * c(n.x > 0 ? 3 : 0) + n.y * c(n.y > 0 ? 4 : 1) + n.z * c(n.z > 0 ? 5 : 2) + constant > 0);
    return this.size(Math.hypot(Math.max(c(0) - eye.x, 0, eye.x - c(3)), Math.max(c(1) - eye.y, 0, eye.y - c(4)), Math.max(c(2) - eye.z, 0, eye.z - c(5))), seen);
  }

  private size(away: number, seen: boolean): number {
    return (this.zoom / Math.max(CLOSEST, away)) * (seen ? 1 : UNSEEN);
  }
}

const matrix = new Matrix4();
