import { FloatType, NearestFilter, RedFormat, StorageTexture, Vector3, type WebGPURenderer } from 'three/webgpu';
import { Break, float, Fn, If, instanceIndex, ivec2, mix, select, texture, textureStore, uniform, uvec2, vec2, vec3, vec4 } from 'three/tsl';
import { G } from '../globals';
import type { N } from '../nodes';
import { VOX_MIN, VOX_X, VOX_Y, VOX_Z, VOXEL } from './grid';
import type { VoxelField } from './voxelField';

const SIZE = 512;
/** Radius of the grid's bounding sphere, metres. */
const REACH = (Math.hypot(VOX_X, VOX_Y, VOX_Z) * VOXEL) / 2;
const MIDDLE = [VOX_MIN[0] + (VOX_X * VOXEL) / 2, VOX_MIN[1] + (VOX_Y * VOXEL) / 2, VOX_MIN[2] + (VOX_Z * VOXEL) / 2] as const;

/** Shadow map of the voxel city from the key light. Soft, whole-city, and needed only when light or city change. */
export class SunMap {
  private readonly depth = new StorageTexture(SIZE, SIZE);
  private readonly dir: N = uniform(new Vector3(0, 1, 0));
  private readonly right: N = uniform(new Vector3(1, 0, 0));
  private readonly up: N = uniform(new Vector3(0, 0, 1));
  private readonly kernel: N;

  constructor(field: VoxelField) {
    this.depth.type = FloatType;
    this.depth.format = RedFormat;
    this.depth.minFilter = this.depth.magFilter = NearestFilter;
    this.depth.generateMipmaps = false;
    this.depth.name = 'gi.sunMap';
    this.kernel = Fn(() => {
      const px: N = uvec2(instanceIndex.mod(SIZE), instanceIndex.div(SIZE)).toConst();
      const uv: N = vec2(px).add(0.5).div(SIZE).mul(2).sub(1).mul(REACH).toConst();
      const origin: N = vec3(...MIDDLE).add(this.right.mul(uv.x)).add(this.up.mul(uv.y)).add(this.dir.mul(REACH));
      const o: N = origin.sub(vec3(...VOX_MIN)).div(VOXEL).toConst();
      const d: N = this.dir.negate().toConst();
      const inv: N = vec3(1).div(select(d.abs().lessThan(1e-4), vec3(1e-4), d)).toConst();
      const a: N = o.negate().mul(inv).toConst();
      const b: N = vec3(VOX_X, VOX_Y, VOX_Z).sub(o).mul(inv).toConst();
      const near: N = a.min(b).toConst();
      const far: N = a.max(b).toConst();
      const t0: N = near.x.max(near.y).max(near.z).max(0).add(0.01).toConst();
      const t1: N = far.x.min(far.y).min(far.z).toConst();
      const hit: N = float(1e4).toVar();
      If(t1.greaterThan(t0), () => {
        const start: N = o.add(d.mul(t0)).toConst();
        field.walk(start, d, t1.sub(t0), 160, (cell, t) => {
          If(field.load(cell).a.greaterThan(0.5), () => {
            hit.assign(t.add(t0).mul(VOXEL));
            Break();
          });
        });
      });
      textureStore(this.depth, px, vec4(hit));
    })().compute(SIZE * SIZE, [8, 8, 1]).setName('gi.sunMap');
  }

  /** Redraw if the light has moved or `force` is set. */
  update(renderer: WebGPURenderer, force: boolean): void {
    const now: Vector3 = G.sunDir.value;
    if (!force && now.dot(this.dir.value) > 0.99999) return;
    this.dir.value.copy(now).normalize();
    this.right.value.set(0, 1, 0).cross(this.dir.value).normalize();
    this.up.value.copy(this.dir.value).cross(this.right.value);
    renderer.compute(this.kernel);
  }

  /** 0 in shadow → 1 lit, for a world position. Surfaces should offset by about a voxel along their normal. */
  readonly visibility: N = Fn(([pos]: N[]) => {
    const v: N = pos.sub(vec3(...MIDDLE)).toConst();
    const depth: N = float(REACH).sub(v.dot(this.dir)).toConst();
    const uv: N = vec2(v.dot(this.right), v.dot(this.up)).div(REACH).mul(0.5).add(0.5).mul(SIZE).sub(0.5).toConst();
    const base: N = uv.floor().toConst();
    const f: N = uv.sub(base).toConst();
    const tap = (x: number, y: number): N => {
      const at: N = (ivec2 as N)(base).add(ivec2(x, y)).clamp(ivec2(0), ivec2(SIZE - 1));
      return texture(this.depth, at).setSampler(false).r.sub(depth).add(1).saturate();
    };
    return mix(mix(tap(0, 0), tap(1, 0), f.x), mix(tap(0, 1), tap(1, 1), f.x), f.y);
  }, { pos: 'vec3', return: 'float' });
}
