import { type DirectionalLight, GPUTimer, type PerspectiveCamera, RenderTarget, type Scene, UnsignedByteType, type Vector3, type WebGPURenderer } from 'three/webgpu';
import type { Fog } from '../fog/fog';
import { G } from '../globals';
import { film } from './develop';
import { Exposure } from './exposure';
import { Frame, type FrameContext, type Optics } from './frame';
import { GradeUniforms } from './grades';
import { FEATURES, type Features, Governor, type Quality } from './quality';
import { NO_REFLECTION } from './screenLight';
import { CityShadows } from './shadows';

export { GRADES } from './grades';
export { QUALITIES, type Quality } from './quality';

/** Lens and film settings, animated by the camera rig and photo mode. */
export interface Lens {
  /** Focus distance in metres; 0 follows the point of interest. */
  focus: number;
  /** f-number; larger is sharper. 0 disables depth of field. */
  aperture: number;
  /** EV offset on top of auto-exposure. */
  exposure: number;
  /** 0..1 strengths. */
  bloom: number;
  vignette: number;
  grain: number;
  aberration: number;
  /** Only at street level; 1 is a 180° shutter. */
  motionBlur: number;
  /** Raindrops on the lens. */
  droplets: number;
  /** Colour grade by name. */
  grade: string;
}

const defaultLens = (): Lens => ({
  focus: 0,
  aperture: 8,
  exposure: 0,
  bloom: 0.5,
  vignette: 0.4,
  grain: 0.3,
  aberration: 0.2,
  motionBlur: 0.4,
  droplets: 0,
  grade: 'neutral',
});

/** The world is photographed as if it were this many metres from the lens in orbit, which reads as a miniature. */
const TABLE_DISTANCE = 2.6;
const CAPTURE_FRAMES = 48;

/** Scene → HDR → screen. Owns every full-screen pass, the shadow maps and the frame budget. */
export class Pipeline {
  readonly lens = defaultLens();
  /** GPU milliseconds of recent frames. */
  gpuMs = 0;
  private readonly frame: Frame;
  /** Kept between captures: building its passes takes longer than the picture. */
  private still: Frame | null = null;
  private readonly ctx: FrameContext;
  private readonly shadows: CityShadows;
  private readonly grade = new GradeUniforms();
  private readonly exposure = new Exposure(NO_REFLECTION);
  private readonly timer: GPUTimer;
  private timing = false;
  private governor = new Governor();
  private quality: Quality = 'auto';
  private width = 1;
  private height = 1;
  private capturing = false;

  constructor(
    private readonly renderer: WebGPURenderer,
    scene: Scene,
    private readonly camera: PerspectiveCamera,
    fog: Fog,
    sun: DirectionalLight,
  ) {
    this.ctx = { renderer, scene, fog, exposure: this.exposure, grade: this.grade };
    this.shadows = new CityShadows(renderer, scene, sun);
    this.frame = new Frame(this.ctx);
    this.timer = new GPUTimer(renderer);
    this.applyFeatures();
  }

  /** True while a still is being rendered; the live picture holds. */
  get busy(): boolean {
    return this.capturing;
  }

  /** Internal resolution as a fraction of the output. */
  get scale(): number {
    return this.quality === 'auto' ? this.governor.scale : FEATURES[this.quality].scale;
  }

  setQuality(q: Quality): void {
    if (q === this.quality) return;
    this.quality = q;
    this.governor = new Governor();
    this.applyFeatures();
  }

  /** Device pixels per CSS pixel worth rendering at this quality. */
  pixelRatio(width: number, height: number, dpr: number): number {
    return Math.min(dpr, Math.sqrt(this.features.maxPixels / Math.max(1, width * height)));
  }

  resize(width: number, height: number, dpr: number): void {
    this.width = Math.max(1, Math.floor(width * dpr));
    this.height = Math.max(1, Math.floor(height * dpr));
    this.frame.resize(this.width, this.height, this.scale);
  }

  invalidateShadows(): void {
    this.shadows.invalidate();
  }

  /** Bracket the GPU work of a frame, passes issued by other systems included. */
  beginTiming(): void {
    if (this.timing || this.capturing) return;
    this.timer.begin();
    this.timing = true;
  }

  endTiming(dt: number): void {
    if (!this.timing) return;
    this.timing = false;
    void this.timer.end().then((r) => {
      const ms = r && r.delta > 0 ? r.delta : dt * 1000;
      this.gpuMs += (ms - this.gpuMs) * 0.1;
      if (this.quality === 'auto' && !this.capturing && this.governor.update(ms, dt)) this.applyFeatures();
    });
  }

  render(dt: number): void {
    if (this.capturing) return;
    const { camera, lens, features } = this;
    this.develop(dt);
    this.shadows.update(dt, camera.position);
    this.frame.light(camera, features.reflectionSteps > 0 && this.reflective(camera));
    this.frame.finish(camera, null, this.optics(camera, lens), dt);
  }

  /** One converged still of any size as PNG. The live picture holds until it is done. */
  async capture(width: number, height: number): Promise<Blob> {
    if (this.capturing) throw new Error('capture in progress');
    this.capturing = true;
    const camera = this.camera.clone();
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    const frame = (this.still ??= new Frame(this.ctx));
    const target = stillTarget(width, height);
    try {
      frame.reset();
      frame.resize(width, height, 1);
      frame.setFeatures(FEATURES.ultra);
      const batch = Math.max(1, Math.round(8 / Math.max(1, (width * height) / 2e6)));
      for (let i = 0; i < CAPTURE_FRAMES; i++) {
        G.frame.value++;
        frame.accumulate(camera, i, true);
        if (i % batch === batch - 1) await new Promise(requestAnimationFrame);
      }
      const motion = film.motionBlur.value;
      const droplets = film.droplets.value;
      film.motionBlur.value = 0;
      film.sharpen.value = 0.25;
      frame.finish(camera, target, this.optics(camera, this.lens), 0);
      film.motionBlur.value = motion;
      film.droplets.value = droplets;
      this.renderer.setRenderTarget(null);
      const pixels = await this.renderer.readRenderTargetPixelsAsync(target, 0, 0, width, height);
      return await encode(pixels as Uint8Array, width, height);
    } finally {
      frame.resize(8, 8, 1);
      target.dispose();
      this.capturing = false;
    }
  }

  /** Compile everything the first frames need. */
  async compile(onProgress: (done: number, total: number) => void): Promise<void> {
    const nodes = this.exposure.nodes();
    await this.renderer.compileComputeAsync(nodes as never);
    await this.shadows.compile();
    const target = stillTarget(8, 8);
    this.still ??= new Frame(this.ctx);
    const steps = [...this.frame.compileSteps(this.camera, null), ...this.still.compileSteps(this.camera, target)];
    let done = 0;
    for (const step of steps) {
      await step();
      onProgress(++done, steps.length);
    }
    target.dispose();
  }

  private get features(): Features {
    if (this.quality !== 'auto') return FEATURES[this.quality];
    return this.governor.relief === 2 ? FEATURES.low : this.governor.relief === 1 ? FEATURES.medium : FEATURES.high;
  }

  private applyFeatures(): void {
    const f = this.features;
    this.frame.setFeatures(f);
    this.shadows.setQuality(f.shadowSize, f.shadowTaps);
    this.frame.resize(this.width, this.height, this.scale);
  }

  /** From far away reflections cover too few pixels to pay for the trace. */
  private reflective(camera: PerspectiveCamera): boolean {
    return G.street.value > 0.05 || camera.position.distanceTo(G.focus.value as Vector3) < 190;
  }

  private optics(camera: PerspectiveCamera, lens: Lens): Optics {
    const focus = lens.focus > 0 ? lens.focus : Math.max(1, camera.position.distanceTo(G.focus.value as Vector3));
    const street = G.street.value as number;
    return { focus, aperture: lens.aperture, miniature: Math.max(1, (focus / TABLE_DISTANCE) ** (1 - street)) };
  }

  private develop(dt: number): void {
    const { lens } = this;
    this.grade.update(lens.grade, dt);
    this.exposure.setBias(lens.exposure);
    film.bloom.value = lens.bloom;
    film.streak.value = this.features.streaks ? 1 : 0;
    film.vignette.value = lens.vignette;
    film.grain.value = lens.grain;
    film.aberration.value = lens.aberration;
    film.motionBlur.value = lens.motionBlur * 0.5 * G.street.value;
    film.droplets.value = lens.droplets;
    film.sharpen.value = 0.18 + (1 - this.scale) * 0.45;
  }
}

function stillTarget(width: number, height: number): RenderTarget {
  const t = new RenderTarget(width, height, { depthBuffer: false, type: UnsignedByteType });
  t.texture.name = 'Still';
  return t;
}

async function encode(pixels: Uint8Array, width: number, height: number): Promise<Blob> {
  const canvas = new OffscreenCanvas(width, height);
  const image = new ImageData(width, height);
  const stride = pixels.length / height;
  for (let y = 0; y < height; y++) image.data.set(pixels.subarray(y * stride, y * stride + width * 4), y * width * 4);
  canvas.getContext('2d')!.putImageData(image, 0, 0);
  return canvas.convertToBlob({ type: 'image/png' });
}
