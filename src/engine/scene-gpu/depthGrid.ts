import { wgslFn } from 'three/tsl';
import { Matrix4, StorageBufferAttribute, Vector3, type WebGPURenderer } from 'three/webgpu';
import { lend } from '../lend';
import { gpuDevice } from '../materials/bake';
import type { N } from '../nodes';
import { NO_OCCLUSION, screenInputs } from '../pipeline/screenLight';
import { float, Fn, instanceIndex, int, ivec2, Loop, storage, uint, uniform } from '../pipeline/tsl';
import { V } from '../pipeline/view';
import { GRIDS, gridStart, HIDDEN_WGSL, HIGH, WIDE } from './hidden.wgsl';
import type { SceneView, Views } from './views';

/** Farthest depth in each cell of last frame's picture, in grids of several sizes, to leave out what stands behind it. */
export class DepthGrid {
  readonly buffer: GPUBuffer;
  /** For `isHidden`. */
  readonly was = new Matrix4();
  /** Scale of the projection, then how far what stands a metre away has moved, as a share of the picture's width. */
  readonly lens = new Vector3();
  private readonly wasNode: N = uniform(this.was);
  private readonly lensNode: N = uniform(this.lens);
  /** The same for the picture itself, between two of them. */
  private readonly mainLens: N = uniform(new Vector3());
  private readonly cells: StorageBufferAttribute;
  private readonly kernels: N[];
  private readonly eye = new Vector3();
  private stale = false;

  constructor(renderer: WebGPURenderer, views: Views) {
    this.buffer = gpuDevice(renderer).createBuffer({ label: 'Depth grid', size: CELLS * 4, usage: GPUBufferUsage.STORAGE });
    this.cells = lend(renderer, new StorageBufferAttribute(new Float32Array(1), 1), this.buffer);
    this.kernels = Array.from({ length: GRIDS }, (_, grid) => (grid ? this.halve(grid) : this.look()));
    views.each((view) => this.prepare(renderer, view));
  }

  /** Shader: whether a sphere is hidden from this view. */
  hides(centre: N, radius: N): N {
    return this.test(this.lensNode, centre, radius);
  }

  /** Shader: whether a sphere was hidden in the last picture. For what runs before the next one is begun. */
  hid(centre: N, radius: N): N {
    return this.test(this.mainLens, centre, radius);
  }

  private test(lens: N, centre: N, radius: N): N {
    return (hiddenNode as N)(this.wasNode, lens, centre, radius, storage(this.cells, 'float', CELLS).toReadOnly());
  }

  /** Something in the picture is gone: what it hid shows at once. */
  forget(): void {
    this.stale = true;
  }

  private prepare(renderer: WebGPURenderer, { kind, camera }: SceneView): void {
    const known = kind === 'main' && !this.stale && V.continuous.value && screenInputs.occlusion.value !== NO_OCCLUSION;
    const { elements } = V.proj.value as Matrix4;
    this.lens.set(elements[0]!, elements[5]!, 0).multiplyScalar(known ? 1 : 0);
    if (kind !== 'main') return;
    this.stale = false;
    this.lens.z = eye.setFromMatrixPosition(camera.matrixWorld).distanceTo(this.eye) * 0.5 * elements[0]!;
    this.mainLens.value.copy(this.lens);
    this.eye.copy(eye);
    this.was.copy(V.prevViewProj.value);
    if (known) renderer.compute(this.kernels);
  }

  /** The finest grid, from the picture. */
  private look(): N {
    const out: N = storage(this.cells, 'float', CELLS);
    return Fn(() => {
      const size: N = ivec2(screenInputs.occlusion.size(int(0))).toVar();
      const cell: N = ivec2(int(instanceIndex.mod(WIDE)), int(instanceIndex.div(WIDE))).toVar();
      const lo: N = cell.mul(size).div(ivec2(WIDE, HIGH)).toVar();
      const hi: N = cell.add(1).mul(size).div(ivec2(WIDE, HIGH)).toVar();
      const far: N = float(0).toVar();
      Loop({ start: lo.y, end: hi.y, type: 'int', condition: '<', name: 'y' }, ({ y }: N) => {
        Loop({ start: lo.x, end: hi.x, type: 'int', condition: '<', name: 'x' }, ({ x }: N) => {
          far.assign(far.max(screenInputs.occlusion.load(ivec2(x, y)).b));
        });
      });
      out.element(uint(instanceIndex)).assign(far);
    })()
      .compute(WIDE * HIGH, [64])
      .setName('Depth grid');
  }

  /** A grid from the one before it. */
  private halve(grid: number): N {
    const cells: N = storage(this.cells, 'float', CELLS);
    const wide = WIDE >> grid;
    return Fn(() => {
      const i: N = uint(instanceIndex);
      const from: N = i.div(wide).mul(wide * 4).add(i.mod(wide).mul(2)).add(gridStart(grid - 1)).toVar();
      const [a, b, c, d] = [0, 1, wide * 2, wide * 2 + 1].map((k): N => cells.element(from.add(k)));
      cells.element(i.add(gridStart(grid))).assign(a.max(b).max(c.max(d)));
    })()
      .compute(gridStart(grid + 1) - gridStart(grid), [64])
      .setName('Depth grid');
  }
}

const CELLS = gridStart(GRIDS);
const eye = new Vector3();
const hiddenNode = /*@__PURE__*/ wgslFn(HIDDEN_WGSL);
