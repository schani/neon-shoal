import { wgslFn } from 'three/tsl';
import { Matrix4, StorageBufferAttribute, Vector3, type WebGPURenderer } from 'three/webgpu';
import { lend } from '../lend';
import { gpuDevice } from '../materials/bake';
import type { N } from '../nodes';
import { NO_OCCLUSION, screenInputs } from '../pipeline/screenLight';
import { float, Fn, instanceIndex, int, ivec2, Loop, storage, uint, uniform } from '../pipeline/tsl';
import { V } from '../pipeline/view';
import { HIDDEN_WGSL, HIGH, WIDE } from './hidden.wgsl';
import type { SceneView, Views } from './views';

/** Farthest depth in each cell of last frame's picture, to leave out what stands behind it. */
export class DepthGrid {
  readonly buffer: GPUBuffer;
  /** For `isHidden`. */
  readonly was = new Matrix4();
  /** Scale of the projection, then slack in cells. */
  readonly lens = new Vector3();
  private readonly wasNode: N = uniform(this.was);
  private readonly lensNode: N = uniform(this.lens);
  /** The same for the picture itself, between two of them. */
  private readonly mainLens: N = uniform(new Vector3());
  private readonly cells: StorageBufferAttribute;
  private readonly kernel: N;
  private readonly eye = new Vector3();
  private stale = false;

  constructor(renderer: WebGPURenderer, views: Views) {
    this.buffer = gpuDevice(renderer).createBuffer({ label: 'Depth grid', size: WIDE * HIGH * 4, usage: GPUBufferUsage.STORAGE });
    this.cells = lend(renderer, new StorageBufferAttribute(new Float32Array(1), 1), this.buffer);
    this.kernel = this.node();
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
    return (hiddenNode as N)(this.wasNode, lens, centre, radius, storage(this.cells, 'float', WIDE * HIGH).toReadOnly());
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
    // What stands a metre away moves this many cells across the picture.
    const moved = eye.setFromMatrixPosition(camera.matrixWorld).distanceTo(this.eye) * WIDE * 0.5 * elements[0]!;
    this.lens.z = 1 + Math.min(4, moved);
    this.mainLens.value.copy(this.lens);
    this.eye.copy(eye);
    this.was.copy(V.prevViewProj.value);
    if (known) renderer.compute(this.kernel);
  }

  private node(): N {
    const out: N = storage(this.cells, 'float', WIDE * HIGH);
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
}

const eye = new Vector3();
const hiddenNode = /*@__PURE__*/ wgslFn(HIDDEN_WGSL);
