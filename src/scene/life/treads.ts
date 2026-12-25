import { Grass } from '../../engine';

interface Place {
  x: number;
  y: number;
  z: number;
}

/** As many as grass bends under; the camera's own feet are among them. */
const FEET = Grass.feet - 1;
/** Metres from the camera beyond which nobody sees grass bend. */
const REACH = 25;

/** Feet nearest to the camera, nearest first. */
export class Treads {
  /** x, y, z by turns. */
  readonly points: number[] = [];
  private readonly far: number[] = [];

  clear(): void {
    this.points.length = this.far.length = 0;
  }

  add(eye: Place, x: number, y: number, z: number): void {
    const { points, far } = this;
    const d = (x - eye.x) ** 2 + (y - eye.y) ** 2 + (z - eye.z) ** 2;
    const n = far.length;
    if (d > REACH * REACH || (n === FEET && d >= far[n - 1]!)) return;
    let k = Math.min(n, FEET - 1);
    for (; k > 0 && far[k - 1]! > d; k--) {
      far[k] = far[k - 1]!;
      for (let c = 0; c < 3; c++) points[k * 3 + c] = points[k * 3 - 3 + c]!;
    }
    far[k] = d;
    points[k * 3] = x;
    points[k * 3 + 1] = y;
    points[k * 3 + 2] = z;
  }
}
