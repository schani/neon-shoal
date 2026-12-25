import { type Camera, Frustum, Matrix4, type OrthographicCamera, StorageBufferAttribute, Vector3, Vector4, WebGPUCoordinateSystem, type WebGPURenderer } from 'three/webgpu';
import type { N } from '../nodes';
import { NO_OCCLUSION, screenInputs } from '../pipeline/screenLight';
import { Break, float, Fn, If, instanceIndex, int, ivec2, Loop, storage, uint, uniform, uniformArray, vec2, vec4 } from '../pipeline/tsl';
import { V } from '../pipeline/view';

/** Cells of the depth grid that hides what stands behind buildings. */
const GRID = [64, 36] as const;

/**
 * What a culling shader asks about the view being drawn. Call `update` before each view, then dispatch kernels that use
 * `outside`, `hidden` and `pixels`; one instance serves any number of kernels.
 */
export class CullView {
  /** Pixels per metre at one metre, or everywhere when orthographic. */
  private readonly zoom: N = uniform(1);
  private readonly ortho: N = uniform(0);
  private readonly eye: N = uniform(new Vector3());
  private readonly planes: N = uniformArray(Array.from({ length: 6 }, () => new Vector4()));
  private readonly behind: N = uniform(0);
  private readonly depths = new StorageBufferAttribute(new Float32Array(GRID[0] * GRID[1]), 1);
  private readonly grid: N = this.gridNode();
  private readonly frustum = new Frustum();

  /** Aim at a camera whose picture is `height` pixels tall. `main`: the player's own view, where last frame's depth may hide things. */
  update(renderer: WebGPURenderer, camera: Camera, height: number, main: boolean): void {
    this.frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), WebGPUCoordinateSystem);
    this.frustum.planes.forEach((p, i) => this.planes.array[i].set(p.normal.x, p.normal.y, p.normal.z, p.constant));
    this.eye.value.setFromMatrixPosition(camera.matrixWorld);
    this.zoom.value = (camera.projectionMatrix.elements[5]! * height) / 2;
    this.ortho.value = (camera as OrthographicCamera).isOrthographicCamera ? 1 : 0;
    this.behind.value = main && V.continuous.value && screenInputs.occlusion.value !== NO_OCCLUSION ? 1 : 0;
    if (this.behind.value) renderer.compute(this.grid, GRID[0] * GRID[1]);
  }

  /** Whether a sphere is out of the frustum. */
  outside(center: N, r: N): N {
    return Fn(() => {
      const out: N = float(0).toVar();
      Loop(6, ({ i }: N) => {
        const p: N = this.planes.element(i);
        If(center.dot(p.xyz).add(p.w).lessThan(r.negate()), () => {
          out.assign(1);
          Break();
        });
      });
      return out.greaterThan(0.5);
    })();
  }

  /** Pixels per metre at the near side of a sphere. */
  pixels(center: N, r: N): N {
    const away: N = center.sub(this.eye).length().sub(r.mul(0.5)).max(0.2);
    return this.ortho.greaterThan(0.5).select(this.zoom, this.zoom.div(away));
  }

  /** Whether a sphere lies behind everything last frame showed around it. */
  hidden(center: N, r: N): N {
    const depths: N = storage(this.depths, 'float').toReadOnly();
    return Fn(() => {
      const clip: N = V.prevViewProj.mul(vec4(center, 1)).toVar();
      const near: N = clip.w.sub(r).toVar();
      const out: N = float(0).toVar();
      If(this.behind.greaterThan(0.5).and(near.greaterThan(1)), () => {
        const uv: N = clip.xy.div(clip.w).mul(vec2(0.5, -0.5)).add(0.5).mul(vec2(...GRID)).toVar();
        const reach: N = vec2(V.proj.element(0).x, V.proj.element(1).y).mul(r.div(near)).mul(0.5).mul(vec2(...GRID)).add(0.5).toVar();
        const lo: N = ivec2(uv.sub(reach).floor()).toVar();
        const hi: N = ivec2(uv.add(reach).floor()).toVar();
        If(lo.greaterThanEqual(ivec2(0)).all().and(hi.lessThan(ivec2(...GRID)).all()).and(hi.sub(lo).lessThan(ivec2(8)).all()), () => {
          const far: N = float(0).toVar();
          Loop({ start: lo.y, end: hi.y, type: 'int', condition: '<=', name: 'y' }, ({ y }: N) => {
            Loop({ start: lo.x, end: hi.x, type: 'int', condition: '<=', name: 'x' }, ({ x }: N) => {
              far.assign(far.max(depths.element(uint(y.mul(GRID[0]).add(x)))));
            });
          });
          out.assign(far.mul(1.02).add(0.3).lessThan(near).select(float(1), float(0)));
        });
      });
      return out.greaterThan(0.5);
    })();
  }

  /** Farthest depth of each cell of last frame's picture. */
  private gridNode(): N {
    const out: N = storage(this.depths, 'float');
    return Fn(() => {
      const size: N = ivec2(screenInputs.occlusion.size(int(0))).toVar();
      const cell: N = ivec2(int(instanceIndex.mod(GRID[0])), int(instanceIndex.div(GRID[0]))).toVar();
      const lo: N = cell.mul(size).div(ivec2(...GRID)).toVar();
      const hi: N = cell.add(1).mul(size).div(ivec2(...GRID)).toVar();
      const far: N = float(0).toVar();
      Loop({ start: lo.y, end: hi.y, type: 'int', condition: '<', name: 'y' }, ({ y }: N) => {
        Loop({ start: lo.x, end: hi.x, type: 'int', condition: '<', name: 'x' }, ({ x }: N) => {
          far.assign(far.max(screenInputs.occlusion.load(ivec2(x, y)).b));
        });
      });
      out.element(instanceIndex).assign(far);
    })()
      .computeKernel([64])
      .setName('Cull depth grid');
  }
}

const matrix = new Matrix4();
