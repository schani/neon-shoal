import { Color, DirectionalLight, DoubleSide, Group, LinearSRGBColorSpace, type NodeMaterial, NoToneMapping, PerspectiveCamera, Scene, type Vector3, type WebGPURenderer } from 'three/webgpu';
import { uniform } from 'three/tsl';
import type { CrowdStats } from './actors/people/crowd';
import { AudioEngine } from './audio/audio';
import { Environment } from './environment';
import { FarShore } from './farshore/farShore';
import { Fog } from './fog/fog';
import { type Stream, STREAMS } from './geometry/meshWriter';
import { RadianceVolume } from './gi/radianceVolume';
import { G } from './globals';
import { LAYER_FLEETING } from './layers';
import type { Lights } from './lights/lights';
import { gpuDevice } from './materials/bake';
import { createCityMaterials } from './materials/cityMaterial';
import { FieldLens } from './materials/fieldLens';
import { PartAnim } from './materials/partAnim';
import type { N } from './nodes';
import { gauge } from './pipeline/gauge';
import { drawNoise } from './pipeline/noise';
import { Pipeline, type Quality } from './pipeline/pipeline';
import { FEATURES } from './pipeline/quality';
import { Renderer } from './pipeline/renderer';
import { ambientOcclusion } from './pipeline/screenLight';
import { Props } from './props/props';
import { ask, patience, type Trouble } from './pulse';
import { CityGeometry, FIRST_DECAL } from './scene-gpu/cityGeometry';
import { DepthGrid } from './scene-gpu/depthGrid';
import { Views } from './scene-gpu/views';
import { Sky } from './sky/sky';
import { Spare } from './spare';
import { Pantry } from './textures/pantry';
import { PictureQueue } from './textures/pictureQueue';
import { setTextureDetail } from './textures/textureArray';
import { Fleet } from './vehicles/fleet';
import { Water } from './water/water';
import { Roofs } from './weather/roofs';
import { WeatherFx } from './weather/weather';

export interface EngineStats {
  fps: number;
  cpuMs: number;
  gpuMs: number;
  triangles: number;
  drawCalls: number;
  crowd?: CrowdStats;
}

/** Half the height of the picture a metre away, through a normal lens. */
const NORMAL_LENS = Math.tan((35 * Math.PI) / 360);

/** Colour and strength a full flash adds to the key light. */
const LIGHTNING = new Color(0.62, 0.78, 1).multiplyScalar(5);

/** What the city needs beyond WebGPU's defaults, where the GPU has it. */
const WANTED_LIMITS = [
  ['maxSampledTexturesPerShaderStage', 32],
  ['maxSamplersPerShaderStage', 16],
  ['maxStorageBuffersPerShaderStage', 10],
  ['maxColorAttachmentBytesPerSample', 64],
  ['maxStorageBufferBindingSize', Infinity],
  ['maxBufferSize', Infinity],
] as const;
/** What the main pass takes, where WebGPU promises less. */
const LEAST_LIMITS = [
  ['maxSampledTexturesPerShaderStage', 21],
  ['maxColorAttachmentBytesPerSample', 40],
] as const;

/** Part ids beyond the town's own, for animated geometry that is not a room. The first one is the room count. */
export const SPARE_PARTS = 8192;
/** Milliseconds that the first picture may wait for its models, and again for its details. */
const SHARPEN = 3000;
/** Seconds the slowest chip may take over a few shaders. */
const COMPILE = 120;

const missing = (e: unknown): void => console.warn(e);

/** Facade over the GPU and audio. The scene layer talks to this and nothing below it. */
export class Engine {
  readonly scene = new Scene();
  readonly camera = new PerspectiveCamera(35, 1, 0.1, 2500);
  readonly env = new Environment();
  readonly audio = new AudioEngine();
  readonly sun = new DirectionalLight();
  readonly gi: RadianceVolume;
  readonly fog: Fog;
  private readonly views: Views;
  private readonly anim: PartAnim;
  private readonly roofs: Roofs;
  /** Data overlay, pings and restless windows, per part. */
  readonly fieldLens: FieldLens;
  readonly city: Record<Stream, NodeMaterial>;
  /** Everything built from `city` materials that stands still, by part. */
  readonly geometry: CityGeometry;
  private readonly pictures: PictureQueue;
  /** Time for work that may wait. */
  readonly spare = new Spare();
  readonly sky: Sky;
  readonly lights: Lights;
  readonly props: Props;
  /** Cars, boats, drones and the airship. */
  readonly fleet: Fleet;
  readonly farShore: FarShore;
  readonly water: Water;
  readonly weather: WeatherFx;
  readonly pipeline: Pipeline;
  /** Frames that show somebody where to build. In no still. */
  readonly guides = new Group();
  /** What the first frame waits for, and what shaders wait for. */
  private readonly loading: Promise<unknown>[] = [];
  private readonly meshes: Promise<unknown>[] = [];
  readonly stats: EngineStats = { fps: 0, cpuMs: 0, gpuMs: 0, triangles: 0, drawCalls: 0 };

  /** Of the window, in CSS pixels, and device pixels per CSS pixel. */
  private size: [width: number, height: number, dpr: number] = [1, 1, 1];
  /** The view has jumped since the last frame. */
  private jumped = true;
  /** When the script of this frame began. */
  private began = 0;
  /** Nobody sees the picture: frames may take long. */
  hidden = true;
  private silent = (_: boolean): void => {};

  private constructor(
    readonly renderer: WebGPURenderer,
    partCount: number,
    quality: Quality,
  ) {
    // Once a frame, not for every picture drawn of it.
    this.scene.matrixWorldAutoUpdate = this.scene.matrixAutoUpdate = false;
    this.gi = new RadianceVolume(renderer);
    this.lights = this.gi.lamps;
    this.lights.shadows.bind(this.scene);
    this.refineLight(this.gi);
    const views = (this.views = new Views(renderer, this.scene));
    const depths = new DepthGrid(renderer, views);
    this.fog = new Fog(this.gi, depths.hid.bind(depths));
    this.anim = new PartAnim(partCount + SPARE_PARTS);
    this.fieldLens = new FieldLens(partCount + SPARE_PARTS);
    const roofs = (this.roofs = new Roofs(renderer, this.scene));
    const { streams, ready, see, surfaces, film } = createCityMaterials(this.gi, this.anim, this.fieldLens, this.fog, roofs);
    this.city = streams;
    this.loading.push(ready, drawNoise().catch(missing));
    this.geometry = new CityGeometry(renderer, this.scene, streams, views, depths, this.anim);
    this.pictures = PictureQueue.of(gpuDevice(renderer));
    this.pictures.each((sight) => {
      const near = this.geometry.measure(sight);
      see(near.subarray(0, FIRST_DECAL), near.subarray(FIRST_DECAL));
    });
    this.fleet = new Fleet(this.scene, this.gi, this.fog, surfaces, film);
    this.props = new Props(renderer, this.scene, views, depths, this.gi, this.anim, this.fieldLens, roofs);
    this.props.onChange = () => {
      this.invalidateShadows();
      this.lights.shadows.refresh();
    };
    this.sky = new Sky(renderer, this.scene);
    this.farShore = new FarShore(this.scene, this.sky, this.fog);
    this.water = new Water(this.scene, this.gi, this.sky, this.camera, this.fog, this.farShore);
    this.weather = new WeatherFx(this.scene, this.gi, this.sky, roofs);
    for (const s of STREAMS) Object.assign(this.city[s], { name: `City ${s}`, shadowSide: DoubleSide });
    Object.assign(this.sun, { colorNode: this.sky.sunlight().add(G.flash.mul((uniform as N)(LIGHTNING))) });
    // A pass whose camera cannot see the sun would take it off the light list that all passes share.
    this.sun.layers.enable(LAYER_FLEETING);
    this.scene.add(this.sun, this.sun.target, this.guides);
    this.pipeline = new Pipeline(renderer, this.scene, this.camera, this.fog, this.sun, this.gi, quality);
    this.fit(quality);
  }

  /** `tell` hears of trouble with the graphics chip, and null when it is over. Without a `quality` the GPU's speed decides. */
  static async create(canvas: HTMLCanvasElement, partCount: number, tell: (trouble: Trouble | null) => void, quality?: Quality): Promise<Engine> {
    const silent = (on: boolean) => tell(on ? 'gpu-silent' : null);
    // Looks for its files while the graphics chip is asked for.
    Pantry.open();
    const adapter = navigator.gpu && (await ask(navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }), silent));
    if (!adapter) throw new Error('no-webgpu' satisfies Trouble);
    if (LEAST_LIMITS.some(([k, least]) => adapter.limits[k] < least)) throw new Error('gpu-weak' satisfies Trouble);
    const requiredLimits = Object.fromEntries(WANTED_LIMITS.map(([k, v]) => [k, Math.min(v, adapter.limits[k])]));
    const renderer = new Renderer({ canvas, antialias: false, depth: false, powerPreference: 'high-performance', requiredLimits });
    await ask(renderer.init(), silent);
    const { device } = renderer.backend as unknown as { device?: GPUDevice };
    // Without a device three falls back to WebGL.
    if (!device) throw new Error('gpu-silent' satisfies Trouble);
    const lost = renderer.onDeviceLost.bind(renderer);
    renderer.onDeviceLost = (info) => {
      lost(info);
      tell('gpu-lost');
    };
    renderer.toneMapping = NoToneMapping;
    renderer.outputColorSpace = LinearSRGBColorSpace;
    renderer.shadowMap.enabled = true;
    const start = quality ?? (await ask(gauge(device), silent));
    setTextureDetail(device, FEATURES[start].coarser);
    const engine = new Engine(renderer, partCount, start);
    engine.silent = silent;
    void engine.attend(device);
    return engine;
  }

  /** Until the loading screen opens, make sure that the chip still answers. */
  private async attend(device: GPUDevice): Promise<void> {
    while (this.pictures.opening) {
      await ask(device.queue.onSubmittedWorkDone(), this.silent);
      await new Promise((next) => setTimeout(next, 1000));
    }
  }

  get quality(): Quality {
    return this.pipeline.quality;
  }

  setQuality(q: Quality): void {
    if (q === this.quality) return;
    setTextureDetail(gpuDevice(this.renderer), FEATURES[q].coarser);
    this.fit(q);
    this.pipeline.setQuality(q);
    this.resize(...this.size);
  }

  private fit(q: Quality): void {
    const { coarser, loose, mirror } = FEATURES[q];
    this.sky.fit(coarser);
    this.fog.fit(coarser);
    this.views.loose = loose;
    this.water.fit(mirror);
  }

  resize(width: number, height: number, dpr: number): void {
    this.size = [width, height, dpr];
    const ratio = this.pipeline.pixelRatio(width, height, dpr);
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.pipeline.resize(width, height, ratio);
  }

  /** Call when static geometry changed, so cached shadows refresh. */
  invalidateShadows(): void {
    this.pipeline.invalidateShadows();
    this.roofs.invalidate();
  }

  /** Part of the city comes up `height` metres from its foot, and its lights flicker on. */
  raise(part: number, foot: number, height: number, delay = 0): void {
    this.anim.raise(part, foot, height, delay);
    this.lights.wake(part, G.time.value + delay);
  }

  /** Part of the city goes down to its foot within `SUNK` seconds, and stays there. */
  sink(part: number, foot: number): void {
    this.anim.sink(part, foot);
  }

  /** The picture jumps: forget what the last frames looked like. */
  cut(): void {
    this.pipeline.cut();
    this.fog.cut();
    this.jumped = true;
  }

  /** What the camera looks at, and how far it is down in the street, 0..1. */
  aim(focus: Vector3, street: number): void {
    G.focus.value.copy(focus);
    G.street.value = street;
  }

  /** Whom the picture is about: the middle of their face, and how much, 0..1. */
  feature(x: number, y: number, z: number, much: number): void {
    G.subject.value.set(x, y, z, much);
  }

  get lens(): Pipeline['lens'] {
    return this.pipeline.lens;
  }

  /** Nobody plays, as behind the title: spend the whole frame on the picture. */
  set showing(on: boolean) {
    this.pipeline.showing = on;
  }

  /** What the crowd took to draw. */
  tally(crowd: CrowdStats): void {
    this.stats.crowd = crowd;
  }

  /** Have the first frame wait for something that is `built` of meshes and then gets pictures until it is `ready`, or fails to. */
  await({ built, ready }: { built: Promise<unknown>; ready: Promise<unknown> }): void {
    this.meshes.push(built.catch(missing));
    this.loading.push(ready.catch(missing));
  }

  /**
   * Compile every shader up front, so neither the first frame nor the first room stalls, and load what the camera sees of a town that is
   * `built` meanwhile. Progress runs 0..1.
   */
  async warmup(built: Promise<void>, onProgress: (progress: number) => void): Promise<void> {
    await Promise.all([built.then(() => this.look()), this.compile(onProgress), this.audio.prepare().catch(missing), ...this.loading]);
    await Promise.race([this.props.library.settle(), new Promise((done) => setTimeout(done, SHARPEN))]);
    this.look();
    await this.pictures.ready(SHARPEN);
    this.pictures.hidden = false;
  }

  /** Behind the loading screen: load what the camera sees of what stands by now. */
  look(): void {
    this.pictures.look(this.camera, this.renderer.domElement.height, true);
  }

  private async compile(onProgress: (progress: number) => void): Promise<void> {
    await Promise.all(this.meshes);
    const { heard, stop } = patience(COMPILE, this.silent);
    await this.pipeline.compile([() => this.water.compile(), () => this.sky.clouds.compile(), async () => this.roofs.rehearse()], (done, total) => {
      heard();
      onProgress(done / total);
    }).finally(stop);
  }

  /** The loading screen opens: whatever the view does not show yet may come now. */
  open(): void {
    this.pictures.reveal();
  }

  /** A still is being exposed and the live view holds. */
  get busy(): boolean {
    return this.pipeline.busy;
  }

  /** One converged still as PNG at any size. The live view holds meanwhile. */
  async capture(width: number, height: number): Promise<Blob> {
    const { guides, lights } = this;
    guides.visible = false;
    lights.guides.clear();
    lights.update(0, this.camera);
    try {
      return await this.pipeline.capture(width, height, (n, frames) => {
        this.weather.shower(n);
        this.fleet.drift(frames);
      });
    } finally {
      guides.visible = true;
    }
  }

  /** Screen-space occlusion sharpens what the voxels provide, for every material that asks for light. */
  private refineLight(gi: RadianceVolume): void {
    const irradiance = gi.irradiance.bind(gi);
    gi.irradiance = (pos, normal) => irradiance(pos, normal).mul(ambientOcclusion());
  }

  /** Whether this beat of the screen gets a picture. To be asked on every one of them. */
  due(now: number): boolean {
    this.began = performance.now();
    return this.pipeline.pace.due(now) || this.hidden;
  }

  frame(dt: number): void {
    if (this.busy) return;
    const t0 = performance.now();
    this.pipeline.beginTiming();
    G.time.value += dt;
    G.dt.value = dt;
    G.frame.value++;
    G.lens.value = Math.min(1, Math.tan((this.camera.fov * Math.PI) / 360) / NORMAL_LENS);
    this.env.update(dt);
    if (this.env.jumped) {
      this.cut();
      this.gi.renew();
    }
    this.env.jumped = false;
    this.sun.position.copy(G.sunDir.value).multiplyScalar(350);
    // Before the light, which looks at the clouds.
    this.sky.update();
    this.fieldLens.update(dt);
    // Vehicles bring their lamps and shadows.
    this.fleet.update(this.camera, this.renderer.domElement.height, this.views.loose);
    this.lights.update(dt, this.camera);
    this.spare.run((ms) => this.lights.settle(ms), this.hidden ? Infinity : this.lights.rush);
    this.gi.update(dt);
    this.fog.update(dt, this.camera);
    this.farShore.update(this.camera);
    this.water.update(dt);
    this.weather.update(dt, this.camera);
    this.pictures.frames = Math.max(this.pipeline.gpuMs, this.pipeline.lastMs);
    this.pictures.look(this.camera, this.renderer.domElement.height, this.jumped);
    this.jumped = false;
    this.scene.updateMatrixWorld();
    this.pipeline.render(dt);
    this.pipeline.endTiming(dt, performance.now() - this.began, !this.hidden);
    this.spare.refill();
    const s = this.stats;
    s.cpuMs += (performance.now() - t0 - s.cpuMs) * 0.1;
    s.fps += (1 / Math.max(dt, 1e-3) - s.fps) * 0.05;
    s.gpuMs = this.pipeline.gpuMs;
    s.triangles = this.renderer.info.render.triangles;
    s.drawCalls = this.renderer.info.render.drawCalls;
  }
}
