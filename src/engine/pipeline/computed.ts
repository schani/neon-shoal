import { HalfFloatType, LinearFilter, NearestFilter, StorageTexture, Vector2 } from 'three/webgpu';
import type { N } from '../nodes';
import { Fn, globalId, ivec2, textureStore, uniform, vec2 } from './tsl';

/** Texels along a workgroup. */
const TILE = 8;

/** A picture filled by a compute step. Steps given to `renderer.compute` together share one pass, where each costs less than a render pass of its own. */
export class Computed {
  readonly texture = new StorageTexture(1, 1);
  readonly step: N;
  private readonly size = new Vector2(1, 1);

  /** `color(uv, pixel)` is written to every texel. */
  constructor(name: string, color: (here: N, pixel: N) => N, { nearest = false } = {}) {
    const { texture } = this;
    texture.name = name;
    texture.type = HalfFloatType;
    texture.minFilter = texture.magFilter = nearest ? NearestFilter : LinearFilter;
    texture.generateMipmaps = false;
    this.step = Fn(() => {
      const pixel: N = ivec2(globalId.xy).toVar();
      textureStore(texture, pixel, color(vec2(pixel).add(0.5).div(uniform(this.size)).toVar(), pixel)).toWriteOnly();
    })()
      .compute([1, 1, 1], [TILE, TILE, 1])
      .setName(name);
  }

  resize(width: number, height: number): void {
    this.size.set(width, height);
    this.texture.setSize(width, height, 1);
    this.step.dispatchSize = [Math.ceil(width / TILE), Math.ceil(height / TILE), 1];
  }

  dispose(): void {
    this.step.dispose();
    this.texture.dispose();
  }
}
