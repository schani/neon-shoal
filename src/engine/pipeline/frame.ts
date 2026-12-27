import {
  BlendMode, DepthTexture, HalfFloatType, LinearFilter, MaterialBlending, type MRTNode, NearestFilter, NormalBlending, PerspectiveCamera, RenderTarget, Scene, type Texture, UnsignedByteType, type WebGPURenderer,
} from 'three/webgpu';
import { type Fog, SKY_DISTANCE, SKY_REACH } from '../fog/fog';
import type { RadianceVolume } from '../gi/radianceVolume';
import { G } from '../globals';
import { LAYER_FLEETING } from '../layers';
import type { Sort } from '../lights/deferred.wgsl';
import type { N } from '../nodes';
import { behind } from './behind';
import { DepthOfFieldPass } from './depthOfField';
import { DevelopPass } from './develop';
import type { Exposure } from './exposure';
import type { Film } from './film';
import { GlarePass } from './glare';
import { LampPass, SORTS } from './lampPass';
import { LocalExposure } from './localExposure';
import { motionOutput } from './motion';
import { MotionBlurPass, MotionReach } from './motionBlur';
import { noiseFrame } from './noise';
import { OcclusionPass } from './occlusion';
import type { Features } from './quality';
import { ReflectionPass } from './reflections';
import { lampMatter, lampPaint, NO_OCCLUSION, screenInputs, screenLightContext } from './screenLight';
import { compileWithDepth, input, SortedPass } from './screenPass';
import { TemporalPass } from './temporal';
import { octEncode, V, ViewTracker, worldAt } from './view';
import { Fn, float, If, ivec2, mrt, normalWorld, output, roughness, screenCoordinate, uv, vec4 } from './tsl';

export interface FrameContext {
  renderer: WebGPURenderer;
  scene: Scene;
  fog: Fog;
  gi: RadianceVolume;
  exposure: Exposure;
  film: Film;
  /** 1 / distance the focus puller holds. */
  autofocus: N;
}

/** What the lens does this frame. */
export interface Optics {
  /** Metres; 0 leaves it to the focus puller. */
  focus: number;
  /** T-stop; 0 keeps everything sharp. */
  stop: number;
  /** Share of the frame interval the shutter stays open. */
  shutter: number;
  /** The same for what moves by itself. */
  movers: number;
}

/** See `V.turn`. All four come up in even frames as well as in odd ones. */
const TURNS = [[0, 0], [1, 0], [1, 1], [0, 1], [1, 0], [0, 0], [0, 1], [1, 1]] as const;

const NOTHING = new Scene();
const ANYWHERE = new PerspectiveCamera();

const context = screenLightContext();
/** Shared by all frames, so a still reuses the live picture's pipelines. */
const SURFACE: MRTNode = mrt({ output, surface: Fn(() => vec4(octEncode(normalWorld.normalize()), float(roughness).clamp(0, 1), output.a))(), motion: motionOutput, paint: lampPaint, matter: lampMatter });
for (const name of ['surface', 'paint', 'matter']) SURFACE.setBlendMode(name, new BlendMode(MaterialBlending));
/** Clear things that move leave their motion over that of what is behind them. */
const BLENDED: MRTNode = mrt({ output, motion: motionOutput });
BLENDED.setBlendMode('motion', new BlendMode(NormalBlending));

/**
 * Every pass needed to turn the scene into one developed image at one output size:
 *
 * opaque (colour, normal + roughness, motion of movers (see motion.ts), paint and matter for the lamps, depth) → occlusion → reflections → lamps → air →
 * transparent → fleeting light → motion tiles → temporal upscale → depth of field → motion blur → glare → local exposure → metering → develop.
 *
 * Occlusion feeds the next frame's materials, and the resolved image its reflections, so the city is drawn once per frame.
 */
export class Frame {
  private readonly scene: RenderTarget;
  /** Fogged opaque image, and the same texture with the scene's depth attached for the transparent pass. */
  private readonly fogged: RenderTarget;
  private readonly air: RenderTarget;
  /** Rain and splashes, where the opaque picture was. */
  private readonly fleeting: RenderTarget;
  private readonly airPass: SortedPass;
  private readonly depthBehind = new DepthTexture(1, 1);
  private readonly occlusion: OcclusionPass;
  private readonly lamps: LampPass;
  private readonly temporal: TemporalPass;
  private readonly reflections: ReflectionPass;
  private readonly dof: DepthOfFieldPass;
  private readonly reach: MotionReach;
  private readonly blur: MotionBlurPass;
  private readonly glare: GlarePass;
  private readonly local: LocalExposure;
  private readonly develop: DevelopPass;
  private readonly tracker = new ViewTracker();
  private index = 0;
  private slices: Features['occlusionSlices'] = [1, 1];
  private outWidth = 1;
  private outHeight = 1;
  private occluded = false;

  constructor(private readonly ctx: FrameContext) {
    const depthTexture = new DepthTexture(1, 1);
    depthTexture.name = 'Scene depth';
    this.scene = new RenderTarget(1, 1, { count: 5, type: HalfFloatType, minFilter: NearestFilter, magFilter: NearestFilter, depthTexture });
    const picture = this.scene.textures[0]!;
    picture.name = 'output';
    picture.minFilter = picture.magFilter = LinearFilter;
    this.depthBehind.name = 'Depth behind';
    // Its depth sorts pixels for the air, and only then takes what lies behind.
    this.fogged = new RenderTarget(1, 1, { type: HalfFloatType, minFilter: NearestFilter, magFilter: NearestFilter, depthTexture: this.depthBehind });
    this.fogged.texture.name = 'output';
    const surface = this.scene.textures[1]!;
    surface.name = 'surface';
    surface.type = UnsignedByteType;
    surface.internalFormat = 'rgb10a2unorm' as never;
    const motions = this.scene.textures[2]!;
    motions.name = 'motion';
    const [paint, matter] = this.scene.textures.slice(3) as [Texture, Texture];
    paint.name = 'paint';
    matter.name = 'matter';
    paint.type = matter.type = UnsignedByteType;
    this.air = new RenderTarget(1, 1, { count: 2, type: HalfFloatType, minFilter: NearestFilter, magFilter: NearestFilter, depthTexture });
    this.air.textures = [this.fogged.texture, motions];
    this.fleeting = new RenderTarget(1, 1, { type: HalfFloatType, depthTexture });
    this.fleeting.textures = [picture];

    const depth: N = input(depthTexture);
    const normals: N = input(surface);
    const motion: N = input(motions);
    const color: N = input(picture);
    const surfaces = { depth, surface: normals, paint: input(paint), matter: input(matter), motion };
    this.occlusion = new OcclusionPass(depth, normals, surfaces.matter);
    const occlusion: N = input(this.occlusion.target.texture);
    this.reach = new MotionReach(depth, motion);
    this.temporal = new TemporalPass(input(this.air.texture), depth, motion, input(this.reach.texture), ctx.exposure);
    this.reflections = new ReflectionPass(this.temporal.texture, surfaces, occlusion, ctx.gi);
    this.lamps = new LampPass(surfaces, occlusion, this.reflections.output, ctx.gi, ctx.exposure);
    this.airPass = new SortedPass('Air', this.lamps.sort(ivec2(screenCoordinate.xy)).add(1), [this.airNode(color, depth, ctx.fog), ...SORTS.map((sort) => this.airNode(color, depth, ctx.fog, sort))]);
    this.dof = new DepthOfFieldPass(this.temporal.texture, ctx.autofocus);
    this.blur = new MotionBlurPass(this.temporal.texture, depth, motion, this.reach.texture, this.dof);
    this.glare = new GlarePass(this.temporal.texture, this.dof, ctx.exposure);
    this.local = new LocalExposure(this.glare.small);
    this.develop = new DevelopPass(this.temporal.texture, picture, { dof: this.dof, blur: this.blur, glare: this.glare, local: this.local, exposure: ctx.exposure, film: ctx.film });
  }

  get depthMap(): Texture {
    return this.scene.depthTexture!;
  }
  get motionMap(): Texture {
    return this.scene.textures[2]!;
  }

  resize(outWidth: number, outHeight: number, scale: number): void {
    const w = Math.max(8, Math.round(outWidth * scale));
    const h = Math.max(8, Math.round(outHeight * scale));
    if (w !== this.scene.width || h !== this.scene.height) {
      this.scene.setSize(w, h);
      this.fogged.setSize(w, h);
      this.air.setSize(w, h);
      this.fleeting.setSize(w, h);
      const { renderer } = this.ctx;
      for (const t of [this.scene, this.fogged, this.air, this.fleeting]) renderer.initRenderTarget(t);
      // three.js clears the depth of a new target on its first use, which would be after the opaque pass filled it.
      for (const t of [this.air, this.fleeting]) {
        renderer.setRenderTarget(t);
        renderer.render(NOTHING, ANYWHERE);
      }
      renderer.setRenderTarget(null);
      this.occlusion.resize(w, h);
      this.lamps.resize(w, h);
      this.reflections.resize(w, h);
      this.reach.resize(w, h);
      this.temporal.prepared.resize(w, h);
      this.occluded = false;
    }
    if (outWidth !== this.outWidth || outHeight !== this.outHeight) {
      this.outWidth = outWidth;
      this.outHeight = outHeight;
      this.temporal.resize(outWidth, outHeight);
      this.dof.resize(outWidth, outHeight);
      this.blur.resize(outWidth, outHeight);
      this.glare.resize(outWidth, outHeight);
      this.local.resize(outWidth, outHeight);
      this.tracker.reset();
    }
  }

  setFeatures(f: Features): void {
    this.slices = f.occlusionSlices;
    this.reflections.reach = f.reflectionSteps;
    this.dof.taps.value = f.bokehTaps;
    this.glare.flares = f.streaks;
  }

  /** Forget history, so the next frames converge from scratch. */
  reset(): void {
    this.tracker.reset();
    this.temporal.reset();
    this.index = 0;
  }

  /** Exposure `n` of a still, through a point of the pupil `lens` metres off its centre. */
  accumulate(camera: PerspectiveCamera, n: number, lens: { x: number; y: number; focus: number }): void {
    this.temporal.still.value = 1;
    this.temporal.blend.value = 1 / (n + 1);
    const { projectionMatrix, projectionMatrixInverse, position } = camera;
    const straight = projectionMatrix.clone();
    const home = position.clone();
    camera.translateX(lens.x);
    camera.translateY(lens.y);
    // The sensor shifts along, so the focal plane stays where it was.
    projectionMatrix.elements[8]! -= (straight.elements[0]! * lens.x) / lens.focus;
    projectionMatrix.elements[9]! -= (straight.elements[5]! * lens.y) / lens.focus;
    projectionMatrixInverse.copy(projectionMatrix).invert();
    this.light(camera, true);
    projectionMatrix.copy(straight);
    projectionMatrixInverse.copy(straight).invert();
    position.copy(home);
    this.temporal.still.value = 0;
  }

  /** Scene to resolved HDR image. Returns whether the camera was cut. */
  light(camera: PerspectiveCamera, reflect: boolean): boolean {
    const { renderer, scene } = this.ctx;
    noiseFrame.value = this.index++ % 1024;
    this.occlusion.slices.value = this.slices[G.street.value > 0.5 ? 1 : 0];
    this.tracker.begin(camera, this.scene.width, this.scene.height, this.outWidth, this.outHeight);
    screenInputs.occlusion.value = this.occluded ? this.occlusion.target.texture : NO_OCCLUSION;
    V.turn.value.set(...TURNS[this.index % TURNS.length]!);

    let restore = this.opaque();
    renderer.render(scene, camera);
    restore();
    const still = this.temporal.still.value === 1;
    const whole = still || !V.continuous.value || !this.occluded;
    renderer.compute([...this.occlusion.steps, ...this.reflections.steps(this.temporal.texture, reflect), ...this.lamps.steps(whole)].map((s) => s.step));
    if (whole) renderer.compute(this.lamps.rest().step);
    this.occluded = true;
    this.airPass.render(renderer, this.fogged, camera);
    this.leaveBehind();
    const drops = !still && G.rain.value > 0;
    restore = this.transparent(camera, still);
    renderer.render(scene, camera);
    restore();
    if (drops) {
      restore = this.drops(camera);
      renderer.render(scene, camera);
      restore();
    }
    this.develop.drops.value = drops ? 1 : 0;
    renderer.compute([...this.reach.steps, this.temporal.prepared].map((s) => s.step));
    this.temporal.render(renderer, camera);
    this.tracker.end(camera);
    return !V.continuous.value;
  }

  /** Resolved HDR image to pixels. `dt` 0 leaves the exposure alone. `before`: compute steps that come first. */
  finish(camera: PerspectiveCamera, target: RenderTarget | null, optics: Optics, dt: number, before: N[] = []): void {
    const { renderer, exposure } = this.ctx;
    const { dof, blur, glare, local } = this;
    const image = this.temporal.texture;
    dof.watch(image);
    glare.watch(image);
    const steps = [...(dof.setLens(optics.focus, optics.stop, camera.fov) ? dof.steps : []), ...(blur.watch(image, optics.shutter, optics.movers) ? blur.steps : []), ...glare.steps(), ...local.steps];
    renderer.compute([...before, ...steps.map((s) => s.step), ...(dt > 0 ? exposure.steps(glare.small, image, dt) : [])]);
    this.develop.render(renderer, camera, target, image);
  }

  /** One step per pipeline to compile: the scene's materials, then every full-screen pass. */
  compileSteps(camera: PerspectiveCamera, target: RenderTarget | null): (() => Promise<unknown>)[] {
    const { renderer, scene } = this.ctx;
    const passes = [[this.airPass, this.fogged] as const, ...this.temporal.passes(), ...this.develop.passes(target)];
    const steps = [...this.occlusion.steps, ...this.reflections.all, ...this.lamps.all, ...this.reach.steps, this.temporal.prepared, ...this.dof.steps, ...this.blur.steps, ...this.glare.steps(true), ...this.local.steps];
    return [
      () => compileWithDepth(renderer, scene, camera, () => this.opaque()),
      () => compileWithDepth(renderer, scene, camera, () => this.transparent(camera, true)),
      () => compileWithDepth(renderer, scene, camera, () => this.drops(camera)),
      ...passes.map(([pass, to]) => () => pass.compile(renderer, to, camera)),
      ...steps.map((s) => () => renderer.compileComputeAsync(s.step)),
    ];
  }

  /** Set the renderer up for opaque materials, which take occlusion and reflections from the previous frame. Returns the way back. */
  private opaque(): () => void {
    const { renderer } = this.ctx;
    const plain = renderer.contextNode;
    renderer.setRenderTarget(this.scene);
    renderer.setMRT(SURFACE);
    renderer.contextNode = context;
    renderer.transparent = false;
    return () => {
      renderer.transparent = true;
      renderer.contextNode = plain;
      renderer.setMRT(null);
      renderer.setRenderTarget(null);
    };
  }

  /** Give transparent materials the picture and the depth so far. The picture without fog has served, so its texture is free. */
  private leaveBehind(): void {
    const { renderer } = this.ctx;
    const picture = this.scene.textures[0]!;
    renderer.copyTextureToTexture(this.fogged.texture, picture);
    renderer.copyTextureToTexture(this.scene.depthTexture!, this.depthBehind);
    behind.picture.value = picture;
    behind.depth.value = this.depthBehind;
  }

  /** `drops`: with those that a still averages over its exposures. */
  private transparent({ layers }: PerspectiveCamera, drops: boolean): () => void {
    const { renderer } = this.ctx;
    const { mask } = layers;
    if (drops) layers.enable(LAYER_FLEETING);
    renderer.setRenderTarget(this.air);
    renderer.setMRT(BLENDED);
    renderer.opaque = false;
    renderer.autoClear = false;
    return () => {
      layers.mask = mask;
      renderer.opaque = true;
      renderer.autoClear = true;
      renderer.setMRT(null);
      renderer.setRenderTarget(null);
    };
  }

  /** This moment's rain alone, over the finished picture without it. */
  private drops({ layers }: PerspectiveCamera): () => void {
    const { renderer } = this.ctx;
    const { mask } = layers;
    behind.picture.value = this.fogged.texture;
    layers.set(LAYER_FLEETING);
    renderer.setRenderTarget(this.fleeting);
    renderer.opaque = false;
    renderer.autoClearDepth = false;
    return () => {
      layers.mask = mask;
      renderer.opaque = true;
      renderer.autoClearDepth = true;
      renderer.setRenderTarget(null);
    };
  }

  /** Light on opaque pixels of one sort, or none, and fog over them. Alpha restarts at 0, so afterwards it holds how much transparent matter covers a pixel. */
  private airNode(color: N, depth: N, fog: Fog, sort?: Sort): N {
    return Fn(() => {
      const pixel: N = ivec2(screenCoordinate.xy).toVar();
      const d: N = depth.load(pixel).r.toVar();
      const world: N = worldAt(uv(), d).toVar();
      const reach: N = float(1).toVar();
      if (!sort) {
        If(d.greaterThanEqual(1), () => {
          const ray: N = world.sub(V.position).normalize();
          world.assign(V.position.add(ray.mul(SKY_DISTANCE)));
          reach.assign(SKY_REACH);
        });
      }
      const c: N = color.load(pixel).rgb.toVar();
      if (sort) c.addAssign(this.lamps.shine(sort, pixel, d, world));
      return vec4(fog.opaque(c, world, reach).max(0), 0);
    })();
  }
}

