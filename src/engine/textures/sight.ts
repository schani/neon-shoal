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
    const { eye, zoom } = this;
    const away = Math.hypot(x - eye.x, y - eye.y, z - eye.z) - radius;
    let size = zoom / Math.max(CLOSEST, away);
    for (const { normal: n, constant } of this.frustum.planes) {
      if (n.x * x + n.y * y + n.z * z + constant > -radius) continue;
      size *= UNSEEN;
      break;
    }
    return size;
  }
}

const matrix = new Matrix4();
