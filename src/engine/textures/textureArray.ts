/**
 * Texture arrays filled from WebP/JPEG/PNG files: decoded off the main thread, mip-mapped and block-compressed on the GPU,
 * a few per frame. Nothing recompiles, layers simply sharpen. `setTextureDetail` makes every array smaller or larger as a whole.
 *
 *   const albedo = new TextureArray(renderer, { label: 'prop colour', kind: 'color', size: 1024, layers: 40 });
 *   const normal = new TextureArray(renderer, { label: 'prop normal', kind: 'normal', size: 1024, layers: 40 });
 *   await Promise.all([albedo.load(3, { small: '/assets/props/crate.c.s.webp', full: '/assets/props/crate.c.webp' }), …]);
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
 * `load()` resolves when the first tier is in; `full` follows by itself once every `small` in the game is in. Lower
 * `priority` numbers go first. `small` may be any size (256 or 512 is typical), it is enlarged to fill the layer.
 * `full` should have the array's size. `planes: n` means that the picture holds n greyscale channels side by side
 * (width = n × height), which keeps normals and masks clear of chroma subsampling: `cwebp` them like any photograph.
 */
import { ExternalTexture, LinearFilter, LinearMipmapLinearFilter, NearestFilter, RepeatWrapping, type WebGPURenderer } from 'three/webgpu';
import { gpuDevice } from '../materials/bake';
import { arrayFormat, BlockEncoder, layerBytes, type TextureKind } from './blockEncoder';

export type { TextureKind } from './blockEncoder';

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
}

export interface Tiers {
  small?: string;
  full: string;
  /** Where these pictures differ from the array's. */
  planes?: number;
}

export class TextureArray {
  readonly map: ExternalTexture;
  private gpu: GPUTexture;
  /** Larger, and takes the place of `gpu` once it holds as much. */
  private next: GPUTexture | null = null;
  private readonly sources: Tiers[] = [];
  private readonly loader: Loader;
  private readonly size: number;
  private readonly create: (size: number) => GPUTexture;
  private readonly options: Required<Pick<TextureArrayOptions, 'kind' | 'planes' | 'flipY' | 'cutout' | 'glow'>>;

  constructor(
    private readonly renderer: WebGPURenderer,
    { label, kind, size, layers, planes = 1, anisotropy = 8, flipY = false, cutout = false, bare = false, glow = false, fixed = false }: TextureArrayOptions,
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
    this.loader = Loader.of(device);
    if (!fixed) this.loader.arrays.add(this);
    this.gpu = this.create(fixed ? size : size >> this.loader.skip);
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

  /** Resolves when the layer can be seen, at its first tier. */
  load(layer: number, source: string | Tiers, priority = 0): Promise<void> {
    const { small, full } = (this.sources[layer] = typeof source === 'string' ? { full: source } : source);
    if (!small) return this.fetch(layer, full, priority);
    const first = this.fetch(layer, small, priority);
    void this.fetch(layer, full, LATER + priority).catch((e: unknown) => console.warn(e));
    return first;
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
    void Promise.allSettled(this.sources.map((s, layer) => this.fetch(layer, s.full, LATER))).then(() =>
      this.loader.inTurn(async () => {
        if (this.next !== made) return;
        this.next = null;
        this.replace(made);
      }),
    );
  }

  private fetch(layer: number, url: string, order: number): Promise<void> {
    const { kind } = this.options;
    const planes = this.sources[layer]!.planes ?? this.options.planes;
    const write = async (picture: ImageBitmap, encoder: BlockEncoder) => {
      for (const target of [this.gpu, this.next]) if (target) await encoder.write(target, layer, kind, picture, { ...this.options, planes });
    };
    return this.loader.add({ url, order, write, width: () => (this.next ?? this.gpu).width * planes });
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

  /** Pictures for any array are still on their way, second tiers included. */
  get loading(): boolean {
    return this.loader.loading;
  }

  dispose(): void {
    this.loader.arrays.delete(this);
    this.next?.destroy();
    this.gpu.destroy();
    this.map.dispose();
  }
}

/** Leave out the finest `skip` levels of every array there is and will be. Each takes three quarters of the memory along. */
export function setTextureDetail(device: GPUDevice, skip: number): void {
  const loader = Loader.of(device);
  if (loader.skip === skip) return;
  loader.skip = skip;
  for (const array of loader.arrays) void loader.inTurn(() => array.fit(loader.skip));
}

/** Order offset of second tiers. */
const LATER = 1e6;
const PARALLEL = 6;
/** Source pixels handed to the GPU per frame. */
const PER_FRAME = 2048 * 2048;

interface Job {
  url: string;
  order: number;
  /** Largest useful picture width. */
  width(): number;
  write(picture: ImageBitmap, encoder: BlockEncoder): Promise<void>;
}
interface Waiting extends Job {
  done(): void;
  fail(e: unknown): void;
}

/** One queue per device: several downloads at once, one upload at a time. */
class Loader {
  private static readonly all = new WeakMap<GPUDevice, Loader>();
  static of(device: GPUDevice): Loader {
    let l = this.all.get(device);
    if (!l) this.all.set(device, (l = new Loader(device)));
    return l;
  }

  readonly arrays = new Set<TextureArray>();
  skip = 0;
  private turn: Promise<void> = Promise.resolve();
  private readonly encoder: BlockEncoder;
  private readonly waiting: Waiting[] = [];
  private readonly decoded: { job: Waiting; picture: ImageBitmap }[] = [];
  private active = 0;
  private uploading = false;
  private first = 0;

  private constructor(device: GPUDevice) {
    this.encoder = new BlockEncoder(device);
  }

  get loading(): boolean {
    return this.active > 0 || this.uploading || this.waiting.length > 0;
  }

  add(job: Job): Promise<void> {
    return new Promise((done, fail) => {
      const at = this.waiting.findIndex((w) => w.order > job.order);
      this.waiting.splice(at < 0 ? this.waiting.length : at, 0, { ...job, done, fail });
      if (job.order < LATER) this.first++;
      this.fetchNext();
    });
  }

  /** Whatever writes to or replaces textures does so one after the other. */
  inTurn(work: () => Promise<void>): Promise<void> {
    const done = this.turn.then(work);
    this.turn = done.catch(() => {});
    return done;
  }

  private fetchNext(): void {
    while (this.active < PARALLEL && this.waiting.length) {
      // Second tiers wait until every first tier has landed, and then come one or two at a time.
      const late = this.waiting[0]!.order >= LATER;
      if (late && (this.first > 0 || this.active + this.decoded.length >= 2)) return;
      const job = this.waiting.shift()!;
      this.active++;
      void decode(job)
        .then((picture) => this.decoded.push({ job, picture }), (e: unknown) => this.finish(job, () => job.fail(e)))
        .then(() => {
          this.active--;
          void this.upload();
          this.fetchNext();
        });
    }
  }

  private async upload(): Promise<void> {
    if (this.uploading) return;
    this.uploading = true;
    let spent = 0;
    for (let next = this.decoded.shift(); next; next = this.decoded.shift()) {
      const { job, picture } = next;
      const cost = picture.width * picture.height;
      if (spent && spent + cost > PER_FRAME) {
        await nextFrame();
        spent = 0;
      }
      spent += cost;
      try {
        await this.inTurn(() => job.write(picture, this.encoder));
        this.finish(job, job.done);
      } catch (e) {
        this.finish(job, () => job.fail(e));
      }
      picture.close();
      if (job.order >= LATER) await nextFrame();
    }
    this.uploading = false;
    if (!this.waiting.length && !this.active) this.encoder.release();
    this.fetchNext();
  }

  private finish(job: Waiting, settle: () => void): void {
    if (job.order < LATER) this.first--;
    settle();
  }
}

async function decode({ url, width }: Job): Promise<ImageBitmap> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  const options: ImageBitmapOptions = { premultiplyAlpha: 'none', colorSpaceConversion: 'none' };
  const picture = await createImageBitmap(await response.blob(), options).catch(() => {
    throw new Error(`${url}: not a picture`);
  });
  const most = width();
  if (picture.width <= most) return picture;
  const fitted = await createImageBitmap(picture, { ...options, resizeWidth: most, resizeHeight: Math.round((picture.height * most) / picture.width), resizeQuality: 'high' });
  picture.close();
  return fitted;
}

/** The next frame, or soon when the page is hidden. */
const nextFrame = (): Promise<void> =>
  new Promise((next) => {
    const t = setTimeout(next, 100);
    requestAnimationFrame(() => {
      clearTimeout(t);
      next();
    });
  });
