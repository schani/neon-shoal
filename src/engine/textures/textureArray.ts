/**
 * Texture arrays filled from AVIF/WebP/JPEG/PNG files: decoded off the main thread, mip-mapped and block-compressed on the GPU,
 * a few per frame. Nothing recompiles, layers simply sharpen. `setTextureDetail` makes every array smaller or larger as a whole.
 *
 *   const albedo = new TextureArray(renderer, { label: 'prop colour', kind: 'color', size: 1024, layers: 40 });
 *   const normal = new TextureArray(renderer, { label: 'prop normal', kind: 'normal', size: 1024, layers: 40 });
 *   await Promise.all([albedo.load(3, { small: '/assets/props/crate.c.s.avif', full: '/assets/props/crate.c.avif' }), …]);
 *
 * Kinds (blue and alpha are free unless noted):
 *   color   BC7 sRGB: sampling returns linear light; alpha is linear data (height, opacity).
 *   mask    BC7: up to four linear channels, e.g. occlusion, roughness, metal.
 *   normal  BC5: sample .xy only; n.xy = xy * 2 - 1, n.z = sqrt(1 - dot(n.xy, n.xy)).
 *   gray    BC4: .x only.
 * Without BC support the same data lands in RGBA8.
 *
 * In TSL: `texture(albedo.map, uv).depth(layer)`. In wgslFn: pass `texture(albedo.map)` twice, for a
 * `texture_2d_array<f32>` and its `sampler` parameter. The sampler repeats, trilinear, anisotropic. A shader has only 16
 * samplers, so give one array its own and mark the others `bare: true`: pass those once, and sample them with the first one's.
 *
 * `load()` resolves when the picture can be seen; `full` follows when it is needed (pictureQueue.ts). `small` may be any size (256 or 512 is typical), it is enlarged to fill the layer.
 * `full` should have the array's size. `planes: n` means that the picture holds n greyscale channels side by side
 * (width = n × height), which keeps normals and masks clear of chroma subsampling: encode them like any photograph.
 */
import { ExternalTexture, LinearFilter, LinearMipmapLinearFilter, NearestFilter, RepeatWrapping, type WebGPURenderer } from 'three/webgpu';
import { gpuDevice } from '../materials/bake';
import { arrayFormat, layerBytes, type TextureKind } from './blockEncoder';
import { type Picture, PictureQueue, type Tiers } from './pictureQueue';

export type { TextureKind } from './blockEncoder';
export type { Tiers } from './pictureQueue';

export interface TextureArrayOptions {
  label: string;
  kind: TextureKind;
  /** Width and height, a power of two. */
  size: number;
  layers: number;
  planes?: number;
  anisotropy?: number;
  /** v = 0 at the bottom of the picture. */
  flipY?: boolean;
  /** Bind no sampler for this array; the shader uses another one's. */
  bare?: boolean;
  /** Alpha is a cut-out: mips keep its coverage and take their colour from opaque texels. */
  cutout?: boolean;
  /** Alpha is the square root of the colour's emission; mips keep the light. */
  glow?: boolean;
  /** Shaders pick its levels by number, so `setTextureDetail` leaves it alone. */
  fixed?: boolean;
  /** `see` tells how large each layer is on the screen. Without, all of them end up at full size. */
  counted?: boolean;
}

export class TextureArray {
  readonly map: ExternalTexture;
  private gpu: GPUTexture;
  /** Larger, and takes the place of `gpu` once it holds as much. */
  private next: GPUTexture | null = null;
  private readonly pictures: Picture[] = [];
  private readonly queue: PictureQueue;
  private readonly size: number;
  private readonly counted: boolean;
  private readonly create: (size: number) => GPUTexture;
  private readonly options: Required<Pick<TextureArrayOptions, 'kind' | 'planes' | 'flipY' | 'cutout' | 'glow'>>;

  constructor(
    private readonly renderer: WebGPURenderer,
    { label, kind, size, layers, planes = 1, anisotropy = 8, flipY = false, cutout = false, bare = false, glow = false, fixed = false, counted = false }: TextureArrayOptions,
  ) {
    const device = gpuDevice(renderer);
    this.create = (across) =>
      device.createTexture({
        label,
        size: [across, across, layers],
        format: arrayFormat(device, kind),
        mipLevelCount: Math.floor(Math.log2(across)) + 1,
        usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC,
      });
    this.size = size;
    this.options = { kind, planes, flipY, cutout, glow };
    this.counted = counted;
    this.queue = PictureQueue.of(device);
    if (!fixed) this.queue.arrays.add(this);
    this.gpu = this.create(fixed ? size : size >> this.queue.skip);
    this.map = new ExternalTexture(this.gpu as never);
    Object.assign(this.map, { isArrayTexture: true, name: label });
    // three.js leaves out the sampler of a texture without filtering.
    this.map.minFilter = bare ? NearestFilter : LinearMipmapLinearFilter;
    this.map.magFilter = bare ? NearestFilter : LinearFilter;
    this.map.wrapS = this.map.wrapT = RepeatWrapping;
    this.map.anisotropy = anisotropy;
  }

  /** GPU memory, bytes. */
  get bytes(): number {
    return layerBytes(gpuDevice(this.renderer), this.options.kind, this.gpu.width) * this.gpu.depthOrArrayLayers;
  }

  /** Resolves when the layer can be seen. `need`: pixels its width covers on the screen, if known. */
  load(layer: number, source: string | Tiers, need?: number): Promise<void> {
    const tiers = typeof source === 'string' ? { full: source } : source;
    const options = { ...this.options, planes: tiers.planes ?? this.options.planes };
    const old = this.pictures[layer];
    if (old) this.queue.drop(old);
    const p: Picture = {
      tiers,
      counted: this.counted,
      need,
      held: 0,
      due: false,
      busy: false,
      waiters: [],
      planes: options.planes,
      width: () => (this.next ?? this.gpu).width,
      write: async (image, encoder) => {
        let pixels = 0;
        for (const target of [this.gpu, this.next]) if (target) pixels += await encoder.write(target, layer, options.kind, image, options);
        return pixels;
      },
    };
    return this.queue.add((this.pictures[layer] = p));
  }

  /** The layer's picture is this many pixels wide on the screen. The largest number counts until the next look. */
  see(layer: number, need: number): void {
    const p = this.pictures[layer];
    if (p) p.need = Math.max(p.need ?? 0, need);
  }

  /** Leave out the finest `skip` levels. Fewer are gone at once, more are there when their pictures are. */
  async fit(skip: number): Promise<void> {
    const size = this.size >> skip;
    this.next?.destroy();
    this.next = null;
    if (size === this.gpu.width) return;
    const made = this.create(size);
    if (size < this.gpu.width) {
      const device = gpuDevice(this.renderer);
      const encoder = device.createCommandEncoder();
      const dropped = this.gpu.mipLevelCount - made.mipLevelCount;
      for (let m = 0; m < made.mipLevelCount; m++) {
        const across = Math.max(made.format.startsWith('bc') ? 4 : 1, size >> m);
        encoder.copyTextureToTexture({ texture: this.gpu, mipLevel: m + dropped }, { texture: made, mipLevel: m }, [across, across, made.depthOrArrayLayers]);
      }
      device.queue.submit([encoder.finish()]);
      return this.replace(made);
    }
    this.next = made;
    void Promise.allSettled(this.pictures.map((p) => this.queue.add(p, true))).then(() =>
      this.queue.inTurn(async () => {
        if (this.next !== made) return;
        this.next = null;
        this.replace(made);
      }),
    );
  }

  private replace(gpu: GPUTexture): void {
    const old = this.gpu;
    this.gpu = gpu;
    // three.js keeps the views of a texture until it forgets the texture.
    (this.renderer.backend as unknown as { destroyTexture(t: ExternalTexture): void }).destroyTexture(this.map);
    this.map.sourceTexture = gpu as never;
    this.map.needsUpdate = true;
    old.destroy();
  }

  dispose(): void {
    this.queue.arrays.delete(this);
    for (const p of this.pictures) if (p) this.queue.drop(p);
    this.next?.destroy();
    this.gpu.destroy();
    this.map.dispose();
  }
}

/** Leave out the finest `skip` levels of every array there is and will be. Each takes three quarters of the memory along. */
export function setTextureDetail(device: GPUDevice, skip: number): void {
  const queue = PictureQueue.of(device);
  if (queue.skip === skip) return;
  queue.skip = skip;
  for (const array of queue.arrays) void queue.inTurn(() => array.fit(queue.skip));
}
