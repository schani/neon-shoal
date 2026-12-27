import { HalfFloatType, LinearFilter, NearestFilter, StorageTexture, type TextureDataType, Vector2 } from 'three/webgpu';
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
  /** The pictures it fills. */
  private into: readonly StorageTexture[];
  private readonly stores: N[] = [];
  private readonly size = new Vector2(1, 1);
  /** Texels a thread stands for. */
  private readonly share: number;

  /**
   * `color(uv, pixel)` is what a texel of each picture gets. There are as many as `types`. `over`: a step of the same size whose pictures
   * nobody needs any more by then; this one fills them anew. `field`: only every other texel, those of a chess board where x + y + `field` is even.
   */
  constructor(name: string, color: (here: N, pixel: N) => N | N[], { nearest = false, types = [HalfFloatType] as readonly TextureDataType[], over = undefined as Computed | undefined, field = undefined as N } = {}) {
    this.share = field ? 2 : 1;
    this.textures = over?.textures ?? types.map((type, i) => {
      const t = new StorageTexture(1, 1);
      t.name = types.length > 1 ? `${name} ${i}` : name;
      t.type = type;
      t.minFilter = t.magFilter = nearest ? NearestFilter : LinearFilter;
      t.generateMipmaps = false;
      return t;
    });
    this.into = this.textures;
    this.step = Fn(() => {
      const id: N = ivec2(globalId.xy);
      const pixel: N = (field ? ivec2(id.x.mul(2).add(id.y.add(field).bitAnd(1)), id.y) : id).toVar();
      const colors = [color(vec2(pixel).add(0.5).div(uniform(this.size)).toVar(), pixel)].flat() as N[];
      this.into.forEach((t, i) => (this.stores[i] = textureStore(t, pixel, colors[i]).toWriteOnly()));
    })()
      .compute([1, 1, 1], [TILE, TILE, 1])
      .setName(name);
  }

  get texture(): StorageTexture {
    return this.textures[0]!;
  }

  /** From now on fill these pictures of the same kind. */
  fill(textures: readonly StorageTexture[]): void {
    this.into = textures;
    this.stores.forEach((s, i) => (s.value = textures[i]));
  }

  resize(width: number, height: number): void {
    this.size.set(width, height);
    for (const t of this.textures) t.setSize(width, height, 1);
    this.step.dispatchSize = [Math.ceil(width / TILE / this.share), Math.ceil(height / TILE), 1];
  }
}
