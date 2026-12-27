import { HalfFloatType, LinearFilter, NearestFilter, StorageTexture, type TextureDataType, Vector2, type WebGPURenderer } from 'three/webgpu';
import type { N } from '../nodes';
import { Fn, globalId, ivec2, textureStore, uniform, vec2 } from './tsl';

/** Texels along a workgroup. */
const TILE = 8;

/**
 * Pictures of one size filled by a compute step. Steps given to `renderer.compute` together share one pass, where each costs less than a render pass
 * of its own.
 */
export class Computed {
  readonly textures: readonly StorageTexture[];
  readonly step: N;
  private readonly size = new Vector2(1, 1);
  private readonly kept: StorageTexture[] = [];

  /**
   * `color(uv, pixel)` is what a texel of each picture gets. There are as many as `types`. `over`: a step of the same size whose pictures
   * nobody needs any more by then; this one fills them anew.
   */
  constructor(name: string, color: (here: N, pixel: N) => N | N[], { nearest = false, types = [HalfFloatType] as readonly TextureDataType[], over = undefined as Computed | undefined } = {}) {
    this.textures = over?.textures ?? types.map((type, i) => {
      const t = picture(1, 1, type, nearest ? NearestFilter : LinearFilter);
      t.name = types.length > 1 ? `${name} ${i}` : name;
      return t;
    });
    this.step = Fn(() => {
      const pixel: N = ivec2(globalId.xy).toVar();
      const colors = [color(vec2(pixel).add(0.5).div(uniform(this.size)).toVar(), pixel)].flat() as N[];
      this.textures.forEach((t, i) => textureStore(t, pixel, colors[i]).toWriteOnly());
    })()
      .compute([1, 1, 1], [TILE, TILE, 1])
      .setName(name);
  }

  get texture(): StorageTexture {
    return this.textures[0]!;
  }

  /** Picture `i` as the last frame left it, also after `keep` and a change of size. */
  last(i = 0): StorageTexture {
    return this.kept[i] ?? this.textures[i]!;
  }

  /** Holds on to picture `i` until `release`. */
  keep(renderer: WebGPURenderer, i = 0): void {
    if (this.kept[i]) return;
    const from = this.textures[i]!;
    const t = (this.kept[i] = picture(this.size.x, this.size.y, from.type, from.magFilter));
    t.name = `${from.name}, kept`;
    renderer.copyTextureToTexture(from, t);
  }

  release(): void {
    for (const t of this.kept) t?.dispose();
    this.kept.length = 0;
  }

  resize(width: number, height: number): void {
    this.size.set(width, height);
    for (const t of this.textures) t.setSize(width, height, 1);
    this.step.dispatchSize = [Math.ceil(width / TILE), Math.ceil(height / TILE), 1];
  }
}

function picture(width: number, height: number, type: TextureDataType, filter: StorageTexture['magFilter']): StorageTexture {
  const t = new StorageTexture(width, height);
  t.type = type;
  t.minFilter = t.magFilter = filter;
  t.generateMipmaps = false;
  return t;
}
