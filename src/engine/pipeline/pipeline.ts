import { type DirectionalLight, type NodeMaterial, type PerspectiveCamera, RenderTarget, type Scene, UnsignedByteType, type Vector3, type WebGPURenderer } from 'three/webgpu';
import type { Fog } from '../fog/fog';
import { G } from '../globals';
import type { RadianceVolume } from '../gi/radianceVolume';
import { gpuDevice } from '../materials/bake';
import { Autofocus } from './autofocus';
import { focalLength, OVAL } from './depthOfField';
import { optics } from './develop';
import { Exposure } from './exposure';
import { Film } from './film';
import { Frame, type FrameContext, type Optics } from './frame';
import { FrameClock } from './frameClock';
import { FEATURES, type Features, Governor, type Quality } from './quality';
import { NO_OCCLUSION } from './screenLight';
import { CityShadows } from './shadows';
import { Sounding } from './sounding';

export { GRADES } from './looks';
export { type Quality } from './quality';

/** Lens and film settings, animated by the camera rig and photo mode. */
interface Lens {
  /** Focus distance in metres; 0 follows whatever fills the middle of the frame, people first. */
  focus: number;
  /** T-stop on a large-format sensor. 0 keeps everything sharp. */
  aperture: number;
  /** Stops on top of auto-exposure. */
  exposure: number;
  /** Multipliers on the look of the film. */
  glare: number;
  vignette: number;
  grain: number;
  aberration: number;
  /** Share of the frame interval the shutter stays open. */
  motionBlur: number;
  /** Seconds it is open for what moves by itself. */
  exposed: number;
  /** Raindrops on the lens. */
  droplets: number;
  /** Film by name, or `neutral` to grade by hour and weather. */
  grade: string;
}

const defaultLens = (): Lens => ({ focus: 0, aperture: 2, exposure: 0, glare: 1, vignette: 1, grain: 1, aberration: 1, motionBlur: 0.4, exposed: 0, droplets: 0, grade: 'neutral' });

/** Longest exposure of one frame in seconds, however slowly frames come. */
const EXPOSED = 0.01;

/** Share by which a wide lens on foot pulls the edges in. */
const DISTORTION = 0.02;

/** Samples in a still: as many as fit the time, within these bounds. */
const STILL = { least: 40, most: 160, seconds: 7 } as const;

/** Scene → HDR → screen. Owns every full-screen pass, the shadow maps and the frame budget. */
export class Pipeline {
  readonly lens = defaultLens();
  /** GPU milliseconds of recent frames, and of the last one known. */
  gpuMs = 0;
  lastMs = 0;
  private readonly frame: Frame;
  /** Kept between captures: building its passes takes longer than the picture. */
  private still: Frame | null = null;
  private readonly ctx: FrameContext;
  private readonly shadows: CityShadows;
  private readonly film = new Film();
  private readonly exposure: Exposure;
  private readonly autofocus = new Autofocus();
  readonly sounding = new Sounding();
  private readonly clock: FrameClock;
  private timing = false;
  private governor: Governor;
  private pinned = 0;
  private shown = false;
  private width = 1;
  private height = 1;
  private capturing = false;

  constructor(
    private readonly renderer: WebGPURenderer,
    scene: Scene,
    private readonly camera: PerspectiveCamera,
    fog: Fog,
    sun: DirectionalLight,
    private readonly gi: RadianceVolume,
    private level: Quality,
  ) {
    this.governor = new Governor(FEATURES[level]);
    this.exposure = new Exposure(NO_OCCLUSION, gi);
    this.ctx = { renderer, scene, fog, gi, exposure: this.exposure, film: this.film, autofocus: this.autofocus.inverse };
    this.shadows = new CityShadows(renderer, scene, sun);
    this.frame = new Frame(this.ctx);
    this.autofocus.watch(this.frame.depthMap, this.frame.motionMap);
    this.sounding.watch(this.frame.depthMap, this.frame.motionMap);
    this.clock = new FrameClock(renderer, gpuDevice(renderer).queue);
    renderer.setOpaqueSort(cutOutsLast);
    this.applyFeatures();
  }

  /** True while a still is being rendered; the live picture holds. */
  get busy(): boolean {
    return this.capturing;
  }

  /** Internal resolution as a fraction of the output. */
  get scale(): number {
    return this.pinned || this.governor.scale;
  }

  /** Hold the internal resolution at a fraction of the output, for comparable pictures. 0 lets it follow the frame rate. */
  pin(scale: number): void {
    this.pinned = scale;
    this.applyFeatures();
  }

  /** Nobody plays, as behind the title: spend the whole frame on the picture. */
  set showing(on: boolean) {
    this.shown = on;
    this.governor.showing = on;
  }

  /** The next frame has nothing to do with the last one: forget history, expose and focus at once. */
  cut(): void {
    this.frame.reset();
    this.exposure.jump();
    this.autofocus.jump();
  }

  get quality(): Quality {
    return this.level;
  }

  setQuality(q: Quality): void {
    if (q === this.level) return;
    this.level = q;
    this.govern();
    this.applyFeatures();
  }

  /** Device pixels per CSS pixel worth rendering at this quality. */
  pixelRatio(width: number, height: number, dpr: number): number {
    return Math.min(dpr, Math.sqrt(FEATURES[this.level].maxPixels / Math.max(1, width * height)));
  }

  resize(width: number, height: number, dpr: number): void {
    const [w, h] = [Math.max(1, Math.floor(width * dpr)), Math.max(1, Math.floor(height * dpr))];
    if (w * h !== this.width * this.height) this.govern(w * h);
    [this.width, this.height] = [w, h];
    this.frame.resize(this.width, this.height, this.scale);
  }

  invalidateShadows(): void {
    this.shadows.invalidate();
  }

  /** Bracket the GPU work of a frame, passes issued by other systems included. */
  beginTiming(): void {
    if (this.timing || this.capturing) return;
    this.clock.begin();
    this.timing = true;
  }

  /** `telling`: frames to come will take about as long, so the resolution may follow this one. */
  endTiming(dt: number, telling: boolean): void {
    if (!this.timing) return;
    this.timing = false;
    void this.clock.end().then((ms) => {
      if (!ms) return;
      this.gpuMs += (ms - this.gpuMs) * 0.1;
      this.lastMs = ms;
      if (telling && !this.pinned && !this.capturing && this.governor.update(ms, dt)) this.applyFeatures();
    });
  }

  render(dt: number): void {
    if (this.capturing) return;
    const { camera, features } = this;
    this.develop(dt);
    this.shadows.update(dt, camera);
    if (this.frame.light(camera, features.reflectionSteps > 0 && this.reflective(camera))) {
      this.exposure.jump();
      this.autofocus.jump();
    }
    this.frame.finish(camera, null, this.optics(dt), dt, [...(this.lens.focus <= 0 ? this.autofocus.steps(dt) : []), ...this.sounding.steps()]);
    this.sounding.collect(this.renderer);
  }

  /**
   * One converged still of any size as PNG: many exposures, each through another point of the pupil and another corner of
   * the pixel, averaged as light. The live picture holds until it is done.
   * `before(n, frames)` runs ahead of exposure `n`, which shows what moves by itself `frames` from now.
   */
  async capture(width: number, height: number, before: (n: number, frames: number) => void): Promise<Blob> {
    if (this.capturing) throw new Error('capture in progress');
    this.capturing = true;
    const camera = this.camera.clone();
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    const frame = (this.still ??= new Frame(this.ctx));
    const target = stillTarget(width, height);
    const lens = this.optics(G.dt.value);
    try {
      const focus = lens.focus || 1 / Math.max(1e-3, await this.autofocus.measure(this.renderer));
      const pupil = lens.stop > 0 ? focalLength(camera.fov) / lens.stop / 2 : 0;
      frame.reset();
      frame.resize(width, height, 1);
      frame.setFeatures(FEATURES.ultra);
      const start = performance.now();
      let n = 0;
      for (; n < STILL.most; n++) {
        G.frame.value++;
        before(n, (((n * 0.4142135624) % 1) - 0.5) * lens.movers);
        const angle = n * 2.39996323;
        const r = Math.sqrt((n * 0.7548776662 + 0.5) % 1) * pupil;
        frame.accumulate(camera, n, { x: Math.cos(angle) * r * OVAL[0], y: Math.sin(angle) * r * OVAL[1], focus });
        if (n % 4 < 3) continue;
        await (this.renderer.backend as unknown as { device: GPUDevice }).device.queue.onSubmittedWorkDone();
        const seconds = (performance.now() - start) / 1000;
        if (n + 1 >= STILL.least && (seconds / (n + 1)) * (n + 5) > STILL.seconds) break;
      }
      const { sharpen, droplets } = optics;
      const crisp = sharpen.value;
      sharpen.value = 0.3;
      droplets.value = this.lens.droplets;
      // What is left between the samples of the pupil and of the shutter is closed by a small blur.
      frame.finish(camera, target, { focus, stop: lens.stop && (lens.stop * Math.sqrt(n)) / 1.8, shutter: 0, movers: lens.movers * 0.15 }, 0);
      sharpen.value = crisp;
      this.renderer.setRenderTarget(null);
      const pixels = await this.renderer.readRenderTargetPixelsAsync(target, 0, 0, width, height);
      return await encode(pixels as Uint8Array, width, height);
    } finally {
      frame.resize(8, 8, 1);
      target.dispose();
      this.capturing = false;
    }
  }

  /** Compile everything the first frames need, `others` included. */
  async compile(others: readonly (() => Promise<void>)[], onProgress: (done: number, total: number) => void): Promise<void> {
    const target = stillTarget(8, 8);
    this.still ??= new Frame(this.ctx);
    const steps = [
      ...this.frame.compileSteps(this.camera, null),
      ...this.still.compileSteps(this.camera, target),
      () => this.renderer.compileComputeAsync([...this.film.computes(), ...this.exposure.computes(), ...this.autofocus.computes(), ...this.sounding.computes()] as never),
      ...others,
      async () => this.shadows.rehearse(),
      async () => this.gi.lamps.shadows.rehearse(),
    ];
    let done = 0;
    const running: Promise<void>[] = [];
    for (const step of steps) {
      running.push(step().then(() => onProgress(++done, steps.length)));
      await new Promise((next) => setTimeout(next));
    }
    await Promise.all(running);
    target.dispose();
  }

  private govern(pixels = this.width * this.height): void {
    this.governor = new Governor(FEATURES[this.level], pixels);
    this.governor.showing = this.shown;
  }

  private get features(): Features {
    return FEATURES[this.quality].relief[this.governor.relief - 1] ?? FEATURES[this.quality];
  }

  private applyFeatures(): void {
    const f = this.features;
    this.frame.setFeatures(f);
    this.shadows.setQuality(f.shadowSize, f.shadowTaps);
    this.gi.lamps.most.value = f.lamps;
    this.gi.lamps.taps.value = f.lampTaps;
    this.gi.lamps.shadows.fit(FEATURES[this.level].lampShadows, f.lampShadows);
    this.frame.resize(this.width, this.height, this.scale);
  }

  /** From far away reflections cover too few pixels to pay for the trace. */
  private reflective(camera: PerspectiveCamera): boolean {
    return G.street.value > 0.05 || camera.position.distanceTo(G.focus.value as Vector3) * G.lens.value < 190;
  }

  private optics(dt: number): Optics {
    const { lens } = this;
    const shutter = Math.min(lens.motionBlur, EXPOSED / Math.max(dt, 1e-3));
    return { focus: Math.max(0, lens.focus), stop: lens.aperture, shutter, movers: Math.max(shutter, Math.min(1.5, lens.exposed / Math.max(dt, 1e-3))) };
  }

  private develop(dt: number): void {
    const { lens } = this;
    this.film.update(this.renderer, lens.grade, dt);
    this.exposure.setBias(lens.exposure, this.film.key);
    this.exposure.setBalance(this.film.balance);
    optics.glare.value = lens.glare;
    optics.streak.value = this.features.streaks ? 1 : 0;
    optics.vignette.value = lens.vignette;
    optics.grain.value = lens.grain;
    optics.aberration.value = lens.aberration;
    optics.droplets.value = lens.droplets;
    optics.distortion.value = DISTORTION * (G.street.value as number);
    optics.sharpen.value = 0.3 + (1 - this.scale) * 0.75;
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

type Draw = Parameters<NonNullable<Parameters<WebGPURenderer['setOpaqueSort']>[0]>>[0];
/** Only the shader of a cut-out surface knows what it hides, so what lies behind is spared only if it is drawn before. */
function cutOutsLast(a: Draw, b: Draw): number {
  const cut = ({ material }: Draw): number => ((material as NodeMaterial).maskNode ? 1 : 0);
  return a.renderOrder! - b.renderOrder! || cut(a) - cut(b) || a.z! - b.z! || a.id! - b.id!;
}
