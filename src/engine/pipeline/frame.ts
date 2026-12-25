import {
  BlendMode, DepthTexture, HalfFloatType, MaterialBlending, type MRTNode, NearestFilter, type PerspectiveCamera, RenderTarget, type Scene, type Texture, UnsignedByteType, type WebGPURenderer,
} from 'three/webgpu';
import type { Fog } from '../fog/fog';
import type { N } from '../nodes';
import { BloomPass } from './bloom';
import { DepthOfFieldPass } from './depthOfField';
import { DevelopPass } from './develop';
import type { Exposure } from './exposure';
import type { GradeUniforms } from './grades';
import { motionOutput } from './motion';
import { noiseFrame } from './noise';
import { OcclusionPass } from './occlusion';
import type { Features } from './quality';
import { ReflectionPass } from './reflections';
import { NO_OCCLUSION, NO_REFLECTION, screenInputs, screenLightContext } from './screenLight';
import { colorTarget, compileWithDepth, input, ScreenPass } from './screenPass';
import { TemporalPass } from './temporal';
import { octEncode, V, ViewTracker, worldAt } from './view';
import { Fn, float, If, ivec2, mrt, normalWorld, output, roughness, screenCoordinate, uv, vec4 } from './tsl';

export interface FrameContext {
  renderer: WebGPURenderer;
  scene: Scene;
  fog: Fog;
  exposure: Exposure;
  grade: GradeUniforms;
}

/** What the lens does this frame. */
export interface Optics {
  focus: number;
  aperture: number;
  miniature: number;
}

/** Fog in front of the sky is evaluated at this distance. */
const SKY_DISTANCE = 420;

const context = screenLightContext();
/** Shared by all frames, so a still reuses the live picture's pipelines. */
const SURFACE: MRTNode = mrt({ output, surface: Fn(() => vec4(octEncode(normalWorld.normalize()), float(roughness).clamp(0, 1), output.a))(), motion: motionOutput }).setBlendMode('surface', new BlendMode(MaterialBlending));
/** One output, but its own: otherwise three.js would take this pass and the sea's mirror for the same one and rebuild pipelines whenever they alternate. */
const BLENDED: MRTNode = mrt({ output });

/**
 * Every pass needed to turn the scene into one developed image at one output size:
 *
 * opaque (colour, normal + roughness, motion of movers (see motion.ts), depth) → occlusion → air → transparent → temporal upscale → reflections →
 * depth of field → bloom → metering → develop.
 *
 * Occlusion and reflections feed the next frame's materials, so the city is drawn once per frame.
 */
export class Frame {
  private readonly scene: RenderTarget;
  /** Fogged opaque image, and the same texture with the scene's depth attached for the transparent pass. */
  private readonly fogged = colorTarget('output', { nearest: true });
  private readonly air: RenderTarget;
  private readonly airPass: ScreenPass;
  private readonly occlusion: OcclusionPass;
  private readonly temporal: TemporalPass;
  private readonly reflections: ReflectionPass;
  private readonly dof: DepthOfFieldPass;
  private readonly bloom: BloomPass;
  private readonly develop: DevelopPass;
  private readonly tracker = new ViewTracker();
  private index = 0;
  private outWidth = 1;
  private outHeight = 1;
  private occluded = false;
  private reflecting = false;

  constructor(private readonly ctx: FrameContext) {
    const depthTexture = new DepthTexture(1, 1);
    depthTexture.name = 'Scene depth';
    this.scene = new RenderTarget(1, 1, { count: 3, type: HalfFloatType, minFilter: NearestFilter, magFilter: NearestFilter, depthTexture });
    this.scene.textures[0]!.name = 'output';
    const surface = this.scene.textures[1]!;
    surface.name = 'surface';
    surface.type = UnsignedByteType;
    surface.internalFormat = 'rgb10a2unorm' as never;
    this.scene.textures[2]!.name = 'motion';
    this.air = new RenderTarget(1, 1, { type: HalfFloatType, minFilter: NearestFilter, magFilter: NearestFilter, depthTexture });
    this.air.texture = this.fogged.texture;

    const depth: N = input(depthTexture);
    const normals: N = input(surface);
    const color: N = input(this.scene.textures[0]!);
    this.airPass = new ScreenPass('Air', this.airNode(color, depth, ctx.fog));
    this.occlusion = new OcclusionPass(depth, normals);
    this.temporal = new TemporalPass(input(this.air.texture), depth);
    this.reflections = new ReflectionPass(this.temporal.texture, depth, normals);
    this.dof = new DepthOfFieldPass(this.temporal.texture);
    this.bloom = new BloomPass(this.temporal.texture, NO_REFLECTION);
    this.develop = new DevelopPass(this.temporal.texture, NO_REFLECTION, depth, this.bloom, ctx.exposure, ctx.grade);
  }

  get width(): number {
    return this.outWidth;
  }
  get height(): number {
    return this.outHeight;
  }

  resize(outWidth: number, outHeight: number, scale: number): void {
    const w = Math.max(8, Math.round(outWidth * scale));
    const h = Math.max(8, Math.round(outHeight * scale));
    if (w !== this.scene.width || h !== this.scene.height) {
      this.scene.setSize(w, h);
      this.fogged.setSize(w, h);
      this.air.setSize(w, h);
      for (const t of [this.scene, this.fogged, this.air]) this.ctx.renderer.initRenderTarget(t);
      this.occlusion.resize(w, h);
      this.reflections.resize(w, h);
      this.occluded = this.reflecting = false;
    }
    if (outWidth !== this.outWidth || outHeight !== this.outHeight) {
      this.outWidth = outWidth;
      this.outHeight = outHeight;
      this.temporal.resize(outWidth, outHeight);
      this.dof.resize(outWidth, outHeight);
      this.bloom.resize(outWidth, outHeight);
      this.tracker.reset();
    }
  }

  setFeatures(f: Features): void {
    this.occlusion.slices.value = f.occlusionSlices;
    this.reflections.steps.value = f.reflectionSteps;
    this.dof.taps.value = f.bokehTaps;
    this.bloom.streaksOn.value = f.streaks ? 1 : 0;
  }

  /** Forget history, so the next frames converge from scratch. */
  reset(): void {
    this.tracker.reset();
    this.temporal.reset();
    this.index = 0;
  }

  /** Accumulate a still image: frame `n` of a motionless scene. */
  accumulate(camera: PerspectiveCamera, n: number, reflect: boolean): void {
    this.temporal.still.value = 1;
    this.temporal.blend.value = 1 / (n + 1);
    this.light(camera, reflect);
    this.temporal.still.value = 0;
  }

  /** Scene to resolved HDR image. */
  light(camera: PerspectiveCamera, reflect: boolean): void {
    const { renderer, scene } = this.ctx;
    noiseFrame.value = this.index++ % 1024;
    this.tracker.begin(camera, this.scene.width, this.scene.height, this.outWidth, this.outHeight);
    screenInputs.occlusion.value = this.occluded ? this.occlusion.target.texture : NO_OCCLUSION;
    screenInputs.reflection.value = this.reflecting ? this.reflections.target.texture : NO_REFLECTION;

    this.opaque(() => renderer.render(scene, camera));
    this.occlusion.render(renderer, camera);
    this.occluded = true;
    this.airPass.render(renderer, this.fogged, camera);
    this.transparent(() => renderer.render(scene, camera));
    this.temporal.render(renderer, camera);
    if (reflect) this.reflections.render(renderer, camera, this.temporal.texture);
    this.reflecting = reflect;
    this.tracker.end(camera);
  }

  /** Resolved HDR image to pixels. `dt` 0 leaves the exposure alone. */
  finish(camera: PerspectiveCamera, target: RenderTarget | null, optics: Optics, dt: number): void {
    const { renderer, exposure } = this.ctx;
    const image = this.temporal.texture;
    let blurred: Texture = NO_REFLECTION;
    if (this.dof.taps.value > 0 && this.dof.setLens(optics.focus, optics.aperture, camera.fov, optics.miniature)) {
      this.dof.render(renderer, camera, image);
      blurred = this.dof.target.texture;
    }
    this.bloom.render(renderer, camera, image, blurred);
    if (dt > 0) exposure.update(renderer, this.bloom.meter, dt);
    this.develop.render(renderer, camera, target, image, blurred);
  }

  /** One step per pipeline to compile: the scene's materials, then every full-screen pass. */
  compileSteps(camera: PerspectiveCamera, target: RenderTarget | null): (() => Promise<unknown>)[] {
    const { renderer, scene } = this.ctx;
    const passes = [...this.occlusion.passes(), [this.airPass, this.fogged] as const, ...this.temporal.passes(), ...this.reflections.passes(), ...this.dof.passes(), ...this.bloom.passes(), ...this.develop.passes(target)];
    return [
      () => this.opaque(() => compileWithDepth(renderer, scene, camera)),
      () => this.transparent(() => compileWithDepth(renderer, scene, camera)),
      ...passes.map(([pass, to]) => () => pass.compile(renderer, to, camera)),
    ];
  }

  dispose(): void {
    for (const p of [this.occlusion, this.airPass, this.temporal, this.reflections, this.dof, this.bloom, this.develop, this.scene, this.fogged, this.air]) p.dispose();
    this.scene.depthTexture?.dispose();
  }

  /** Opaque materials take occlusion and reflections from the previous frame here. */
  private opaque<T>(draw: () => T): T {
    const { renderer } = this.ctx;
    const plain = renderer.contextNode;
    renderer.setRenderTarget(this.scene);
    renderer.setMRT(SURFACE);
    renderer.contextNode = context;
    renderer.transparent = false;
    const result = draw();
    renderer.transparent = true;
    renderer.contextNode = plain;
    renderer.setMRT(null);
    renderer.setRenderTarget(null);
    return result;
  }

  private transparent<T>(draw: () => T): T {
    const { renderer } = this.ctx;
    renderer.setRenderTarget(this.air);
    renderer.setMRT(BLENDED);
    renderer.opaque = false;
    renderer.autoClear = false;
    const result = draw();
    renderer.opaque = true;
    renderer.autoClear = true;
    renderer.setMRT(null);
    renderer.setRenderTarget(null);
    return result;
  }

  /** Fog over opaque pixels. Alpha restarts at 0, so afterwards it holds how much transparent matter covers a pixel. */
  private airNode(color: N, depth: N, fog: Fog): N {
    return Fn(() => {
      const pixel: N = ivec2(screenCoordinate.xy).toVar();
      const d: N = depth.load(pixel).r.toVar();
      const world: N = worldAt(uv(), d).toVar();
      If(d.greaterThanEqual(1), () => {
        const ray: N = world.sub(V.position).normalize();
        world.assign(V.position.add(ray.mul(SKY_DISTANCE)));
      });
      const c: N = color.load(pixel).rgb.toVar();
      return vec4(fog.opaque(c, world).max(0), 0);
    })();
  }
}

