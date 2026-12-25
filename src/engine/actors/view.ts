import { Frustum, Matrix4, type PerspectiveCamera, Sphere } from 'three/webgpu';

/** Cheap visibility test shared by everything that moves. */
export class View {
  private readonly frustum = new Frustum();
  private readonly vp = new Matrix4();
  private readonly ball = new Sphere();

  update(camera: PerspectiveCamera): void {
    camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem);
  }

  sees(x: number, y: number, z: number, radius: number): boolean {
    this.ball.center.set(x, y, z);
    this.ball.radius = radius;
    return this.frustum.intersectsSphere(this.ball);
  }
}
