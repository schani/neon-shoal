/**
 * Texture arrays filled from WebP/JPEG/PNG files: decoded off the main thread, mip-mapped and block-compressed on the GPU,
 * a few per frame. The GPU texture never changes, so nothing recompiles and layers simply sharpen.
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
}

export interface Tiers {
  small?: string;
  full: string;
}

export class TextureArray {
  readonly map: ExternalTexture;
  /** GPU memory, bytes. */
  readonly bytes: number;
  private readonly gpu: GPUTexture;
  private readonly loader: Loader;
  private readonly options: Required<Pick<TextureArrayOptions, 'kind' | 'planes' | 'flipY' | 'cutout' | 'glow'>>;

  constructor(renderer: WebGPURenderer, { label, kind, size, layers, planes = 1, anisotropy = 8, flipY = false, cutout = false, bare = false, glow = false }: TextureArrayOptions) {
    const device = gpuDevice(renderer);
    this.gpu = device.createTexture({
      label,
      size: [size, size, layers],
      format: arrayFormat(device, kind),
      mipLevelCount: Math.floor(Math.log2(size)) + 1,
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
    });
    this.bytes = layerBytes(device, kind, size) * layers;
    this.options = { kind, planes, flipY, cutout, glow };
    this.loader = Loader.of(device);
    this.map = new ExternalTexture(this.gpu as never);
    Object.assign(this.map, { isArrayTexture: true, name: label });
    // three.js leaves out the sampler of a texture without filtering.
    this.map.minFilter = bare ? NearestFilter : LinearMipmapLinearFilter;
    this.map.magFilter = bare ? NearestFilter : LinearFilter;
    this.map.wrapS = this.map.wrapT = RepeatWrapping;
    this.map.anisotropy = anisotropy;
  }

  /** Resolves when the layer can be seen, at its first tier. */
  load(layer: number, source: string | Tiers, priority = 0, planes = this.options.planes): Promise<void> {
    const { small, full }: Tiers = typeof source === 'string' ? { full: source } : source;
    const write = (picture: ImageBitmap, encoder: BlockEncoder) => encoder.write(this.gpu, layer, this.options.kind, picture, { ...this.options, planes });
    const job = (url: string, order: number): Promise<void> => this.loader.add({ url, order, write, width: this.gpu.width * planes });
    if (!small) return job(full, priority);
    const first = job(small, priority);
    void job(full, LATER + priority).catch((e: unknown) => console.warn(e));
    return first;
  }

  /** Pictures for any array are still on their way, second tiers included. */
  get loading(): boolean {
    return this.loader.loading;
  }

  dispose(): void {
    this.gpu.destroy();
    this.map.dispose();
  }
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
  width: number;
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
        await job.write(picture, this.encoder);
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
  if (picture.width <= width) return picture;
  const fitted = await createImageBitmap(picture, { ...options, resizeWidth: width, resizeHeight: Math.round((picture.height * width) / picture.width), resizeQuality: 'high' });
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
