import { StorageBufferAttribute } from 'three/webgpu';
import { ivec3, storage, uint, workgroupId } from 'three/tsl';
import type { N } from '../nodes';
import { BRICK_COUNT, BRICKS_X, BRICKS_Y } from './grid';

/** The bricks to work on this frame. Kernels run one workgroup, or a few, per entry. */
export class Jobs {
  private readonly attr = new StorageBufferAttribute(new Uint32Array(BRICK_COUNT * 2), 2);
  count = 0;

  clear(): void {
    this.count = 0;
  }

  /**
   * `blend`: weight of the new result against the old, 0..1. `reset`: the brick's history is stale.
   * `gather`: 0 keeps the light of emitters, n replaces 1/n of it.
   */
  add(brick: number, blend: number, reset: boolean, gather: number): void {
    if (this.count >= BRICK_COUNT) return;
    this.attr.array[this.count * 2] = brick;
    this.attr.array[this.count * 2 + 1] = Math.round(blend * 65535) + (reset ? 65536 : 0) + gather * 131072;
    this.count++;
  }

  upload(): void {
    this.attr.clearUpdateRanges();
    this.attr.addUpdateRange(0, this.count * 2);
    this.attr.needsUpdate = true;
  }

  /** The current workgroup's entry. */
  read(): { at: N; blend: N; reset: N; gather: N } {
    const job: N = (storage(this.attr, 'uvec2').toReadOnly() as N).element(workgroupId.x).toConst();
    const b: N = job.x;
    return {
      at: ivec3(b.mod(BRICKS_X), b.div(BRICKS_X).mod(BRICKS_Y), b.div(BRICKS_X * BRICKS_Y)).toConst(),
      blend: job.y.bitAnd(65535).toFloat().div(65535),
      reset: job.y.bitAnd(65536).notEqual(0),
      gather: job.y.shiftRight(uint(17)),
    };
  }
}

export const brickIndex = (at: N): N => at.x.add(at.y.add(at.z.mul(BRICKS_Y)).mul(BRICKS_X));

/** A kernel whose number of workgroups changes every frame. */
export const kernel = (body: N, size: [number, number, number], name: string): N => body().computeKernel(size).setName(name);
