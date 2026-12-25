import { NearestFilter, StorageBufferAttribute, StorageTexture, type WebGPURenderer } from 'three/webgpu';
import { Break, float, Fn, If, ivec3, localId, storage, textureStore, uvec2, vec2, vec3, vec4, workgroupId } from 'three/tsl';
import { VOX_MIN, VOXEL } from '../gi/grid';
import type { VoxelField } from '../gi/voxelField';
import type { N } from '../nodes';
import { LAMP_STRIDE, MAX_LIGHTS, VEIL, VEIL_ROW, veilRay } from './lamps.wgsl';

/** Lamps traced per frame. */
const BATCH = 512;
/** Lamps there is room for until a town needs more. */
const USUAL = MAX_LIGHTS / 2;
const rows = (lamps: number): number => (lamps / VEIL_ROW) * VEIL;

/**
 * For every lamp, how far its light gets in each direction before it meets a building. Traced through the voxel city, so it
 * keeps lamps from shining through walls anywhere in town for one texture read; detail comes from shadow maps near the camera.
 * Each texel packs itself and its three neighbours, which makes bilinear comparison a single load.
 */
export class Veils {
  readonly atlas = new StorageTexture(VEIL_ROW * VEIL, rows(USUAL));
  private readonly jobs = new StorageBufferAttribute(new Uint32Array(BATCH), 1);
  private readonly kernels: N[];
  private readonly queue = new Set<number>();
  private grown = false;

  constructor(lamps: StorageBufferAttribute, field: VoxelField) {
    this.atlas.name = 'lamps.veils';
    this.atlas.minFilter = this.atlas.magFilter = NearestFilter;
    this.atlas.generateMipmaps = false;
    const scratch: N = storage(new StorageBufferAttribute(new Float32Array(BATCH * VEIL * VEIL), 1), 'float');
    const texel: N = uvec2((workgroupId as N).xy.mul(8).add((localId as N).xy));
    const base: N = (workgroupId as N).z.mul(VEIL * VEIL);
    const index = (x: N, y: N): N => base.add(x).add(y.mul(VEIL));
    const id = (): N => (storage(this.jobs, 'uint').toReadOnly() as N).element((workgroupId as N).z);

    const trace: N = Fn(() => {
      const lamp: N = storage(lamps, 'vec4').toReadOnly();
      const at: N = id().mul(LAMP_STRIDE).toConst();
      const reach: N = lamp.element(at).w.add(2).toConst();
      const kind: N = lamp.element(at.add(1)).w.toConst();
      const start: N = lamp.element(at.add(5)).xyz.sub(vec3(...VOX_MIN)).div(VOXEL).toConst();
      const px: N = texel.toConst();
      const dir: N = (veilRay as N)(vec2(px).add(0.5).div(VEIL), lamp.element(at.add(2)).xyz, kind.greaterThan(0.5).and(kind.lessThan(2.5))).toConst();
      const own: N = ivec3(start.floor()).toConst();
      const through: N = float(1).toVar();
      const far: N = reach.toVar();
      field.walk(start, dir, reach.div(VOXEL), 40, (cell, t) => {
        If(cell.notEqual(own).any(), () => {
          through.mulAssign(field.load(cell).a.oneMinus());
          If(through.lessThan(0.45), () => {
            far.assign(t.mul(VOXEL));
            Break();
          });
        });
      });
      scratch.element(index(px.x, px.y)).assign(far.div(reach).min(1));
    })()
      .computeKernel([8, 8, 1])
      .setName('lamps.trace');

    const pack: N = Fn(() => {
      const px: N = texel.toConst();
      const next: N = px.add(1).min(VEIL - 1).toConst();
      const from: N = scratch.toReadOnly();
      const tile: N = uvec2(id().mod(VEIL_ROW), id().div(VEIL_ROW)).mul(VEIL);
      textureStore(this.atlas, tile.add(px), vec4(from.element(index(px.x, px.y)), from.element(index(next.x, px.y)), from.element(index(px.x, next.y)), from.element(index(next.x, next.y))));
    })()
      .computeKernel([8, 8, 1])
      .setName('lamps.pack');
    this.kernels = [trace, pack];
  }

  /** The lamp, or a building near it, has changed. */
  add(id: number): void {
    if (id >= USUAL && !this.grown) {
      this.grown = true;
      this.atlas.setSize(VEIL_ROW * VEIL, rows(MAX_LIGHTS), 1);
      for (let i = 0; i < id; i++) this.queue.add(i);
    }
    this.queue.add(id);
  }

  drop(id: number): void {
    this.queue.delete(id);
  }

  /** Trace the oldest entries. Returns the lamps done. */
  update(renderer: WebGPURenderer): number[] {
    const done: number[] = [];
    for (const id of this.queue) {
      if (done.length === BATCH) break;
      this.jobs.array[done.length] = id;
      done.push(id);
    }
    if (!done.length) return done;
    for (const id of done) this.queue.delete(id);
    this.jobs.needsUpdate = true;
    for (const k of this.kernels) k.dispatchSize = [VEIL / 8, VEIL / 8, done.length];
    renderer.compute(this.kernels);
    return done;
  }
}
