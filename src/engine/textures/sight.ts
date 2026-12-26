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

  /** Pixels that a metre covers at the closest point of a ball; fewer when the ball is out of the picture, and 0 if not more than `least`. */
  scale(x: number, y: number, z: number, radius: number, least = 0): number {
    const { eye, frustum } = this;
    const dx = x - eye.x;
    const dy = y - eye.y;
    const dz = z - eye.z;
    const size = this.size(Math.sqrt(dx * dx + dy * dy + dz * dz) - radius);
    if (size <= least) return 0;
    for (let i = 0; i < 6; i++) {
      const { normal: n, constant } = frustum.planes[i]!;
      if (n.x * x + n.y * y + n.z * z + constant <= -radius) return size * UNSEEN;
    }
    return size;
  }

  /** The same for a box: its lowest and highest corner, from `at` on. */
  box(corners: Float32Array, at: number, least = 0): number {
    const { eye, frustum } = this;
    const dx = Math.max(corners[at]! - eye.x, 0, eye.x - corners[at + 3]!);
    const dy = Math.max(corners[at + 1]! - eye.y, 0, eye.y - corners[at + 4]!);
    const dz = Math.max(corners[at + 2]! - eye.z, 0, eye.z - corners[at + 5]!);
    const size = this.size(Math.sqrt(dx * dx + dy * dy + dz * dz));
    if (size <= least) return 0;
    for (let i = 0; i < 6; i++) {
      const { normal: n, constant } = frustum.planes[i]!;
      if (n.x * corners[at + (n.x > 0 ? 3 : 0)]! + n.y * corners[at + (n.y > 0 ? 4 : 1)]! + n.z * corners[at + (n.z > 0 ? 5 : 2)]! + constant <= 0) return size * UNSEEN;
    }
    return size;
  }

  private size(away: number): number {
    return this.zoom / Math.max(CLOSEST, away);
  }
}

const matrix = new Matrix4();
