import { Box3, type Camera, Color, DepthTexture, Frustum, HalfFloatType, Lighting, LinearMipmapLinearFilter, Matrix4, PerspectiveCamera, Plane, RenderTarget, RendererUtils, type Scene, Vector2, Vector3, Vector4, type WebGPURenderer } from 'three/webgpu';
import { float, ivec2, mrt, output, texture, textureSize, uniform, vec2, vec4 } from 'three/tsl';
import { G } from '../globals';
import { LAYER_REFLECT } from '../layers';
import type { N } from '../nodes';
import { mirrorContext } from '../pipeline/screenLight';
import { compileWithDepth } from '../pipeline/screenPass';
import type { Shore } from './shore';

/** Tallest thing worth mirroring, in metres. */
const CEILING = 115;
/** Places in the picture from which the distance of what it shows is taken. */
const LOOKS = 3;
/** Metres below the water that the mirror sees. */
const DRAUGHT = 1;

/** The city mirrored in the plane y = 0, at reduced resolution with blurred mips. Alpha is coverage. */
export class PlanarReflection {
  readonly target = new RenderTarget(1, 1, { type: HalfFloatType, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, depthTexture: new DepthTexture(1, 1) });
  /** World → clip of the frame the mirror was last drawn in, so an older image stays glued to the world. */
  readonly matrix: N = (uniform as N)(new Matrix4());
  private readonly back: N = (uniform as N)(new Matrix4());
  /** 1 when the image is usable. */
  readonly active: N = (uniform as N)(0);
  /** Radians per texel. */
  readonly texel: N = (uniform as N)(0.002);
  /** Resolution as a share of the canvas. */
  scale = 1;
  private readonly eye = new PerspectiveCamera();
  private state = {} as RendererUtils.RendererState;
  /**
   * three.js shares one render context between targets of equal format, where this pass and the frame's own would
   * evict each other's shaders on every draw. An output layout of its own keeps the mirror apart.
   */
  private readonly layout = mrt({ output });
  /** The mirror has no sun. In the scene's own list of lights three.js would mix that up with the other passes while it compiles. */
  private readonly lighting = new Lighting();
  private readonly context = mirrorContext();

  constructor(
    private readonly renderer: WebGPURenderer,
    private readonly scene: Scene,
    private readonly shore: Shore,
    /** Where else something stands that the sea mirrors. */
    private readonly beyond: readonly Box3[],
  ) {
    this.eye.layers.set(LAYER_REFLECT);
    Object.assign(this.target.texture, { name: 'output', anisotropy: 4 });
  }

  /** Mirror `camera` and draw every other frame, unless no land can show up in the picture. */
  update(camera: PerspectiveCamera): void {
    camera.updateMatrixWorld();
    if (!this.landVisible(camera)) {
      this.active.value = 0;
      return;
    }
    if (this.active.value && G.frame.value % 2) return;
    this.renderer.getDrawingBufferSize(size);
    const w = Math.max(8, Math.round(size.x * this.scale));
    const h = Math.max(8, Math.round(size.y * this.scale));
    if (this.target.width !== w || this.target.height !== h) this.target.setSize(w, h);
    this.aim(camera);
    this.texel.value = (2 * Math.tan((camera.fov * Math.PI) / 360)) / h;

    const restore = this.prepare();
    this.renderer.render(this.scene, this.eye);
    restore();
    this.active.value = 1;
  }

  compile(camera: PerspectiveCamera): Promise<void> {
    this.aim(camera);
    return compileWithDepth(this.renderer, this.scene, this.eye, () => this.prepare());
  }

  /** Set the renderer up. Returns the way back. */
  private prepare(): () => void {
    const { renderer } = this;
    const { lighting, contextNode } = renderer;
    renderer.lighting = this.lighting;
    renderer.contextNode = this.context;
    this.state = RendererUtils.resetRendererState(renderer, this.state);
    renderer.setClearColor(black, 0);
    renderer.setRenderTarget(this.target);
    renderer.setMRT(this.layout);
    return () => {
      RendererUtils.restoreRendererState(renderer, this.state);
      renderer.lighting = lighting;
      renderer.contextNode = contextNode;
    };
  }

  private landVisible(camera: Camera): boolean {
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, matrix2.copy(camera.matrixWorld).invert()), this.renderer.coordinateSystem);
    const b = this.shore.bounds;
    box.min.set(b.x - b.hx, -CEILING, b.z - b.hz);
    box.max.set(b.x + b.hx, 0, b.z + b.hz);
    if (b.share && frustum.intersectsBox(box)) return true;
    return this.beyond.some(({ min, max }) => {
      box.min.set(min.x, -max.y, min.z);
      box.max.set(max.x, 0, max.z);
      return frustum.intersectsBox(box);
    });
  }

  private aim(camera: PerspectiveCamera): void {
    const { eye } = this;
    eye.coordinateSystem = camera.coordinateSystem;
    eye.position.setFromMatrixPosition(camera.matrixWorld);
    camera.getWorldDirection(ahead);
    eye.position.y *= -1;
    ahead.y *= -1;
    eye.up.set(0, 1, 0).transformDirection(camera.matrixWorld);
    eye.up.y *= -1;
    eye.lookAt(ahead.add(eye.position));
    eye.near = camera.near;
    eye.far = camera.far;
    eye.updateMatrixWorld();
    eye.projectionMatrix.copy(camera.projectionMatrix);
    // Oblique near plane a little below the water line, after Lengyel: hulls keep their bottoms, and troughs show no gap.
    plane.setComponents(0, 1, 0, Math.min(DRAUGHT, -eye.position.y / 2)).applyMatrix4(eye.matrixWorldInverse);
    clip.set(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
    const p = eye.projectionMatrix.elements;
    const qx = (Math.sign(clip.x) + p[8]!) / p[0]!;
    const qy = (Math.sign(clip.y) + p[9]!) / p[5]!;
    const qw = (1 + p[10]!) / p[14]!;
    clip.multiplyScalar(1 / (clip.x * qx + clip.y * qy - clip.z + clip.w * qw));
    p[2] = clip.x;
    p[6] = clip.y;
    p[10] = clip.z;
    p[14] = clip.w;
    eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert();
    this.matrix.value.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse);
    this.back.value.copy(this.matrix.value).invert();
  }

  /** How far beyond a point on the water stands what the mirror shows around `at`: as a share of the way from the eye, `away` metres of which lead to the water. `blur`: texels across and up to look around in. `turn`: a random angle. */
  reach(point: N, at: N, away: N, blur: N, turn: N, looks = LOOKS): N {
    const picture: N = texture(this.target.depthTexture!);
    const side: N = vec2(textureSize(picture, 0)).toVar();
    const c: N = this.matrix.mul(vec4(at, 1)).toVar();
    const middle: N = c.xy.div(c.w.max(0.01)).mul(vec2(0.5, -0.5)).add(0.5).mul(side).toVar();
    const share: N = float(0).toVar();
    const hits: N = float(0).toVar();
    for (let i = 0; i < looks; i++) {
      const a: N = turn.add(i * 2.4);
      const texel: N = ivec2((vec2(a.cos(), a.sin()) as N).mul(blur).mul(Math.sqrt((i + 0.5) / looks)).add(middle).clamp(vec2(0), side.sub(1))).toVar();
      const there: N = this.back.mul(vec4((vec2(texel) as N).add(0.5).div(side).sub(0.5).mul(vec2(2, -2)), picture.load(texel).r, 1)).toVar();
      const far: N = there.xyz.div(there.w).sub(point).length();
      // The sky has no distance to average.
      const hit: N = there.w.greaterThan(1e-6).and(far.lessThan(away.mul(40))).select(float(1), float(0)).toVar();
      share.addAssign(far.div(far.add(away)).mul(hit));
      hits.addAssign(hit);
    }
    return hits.greaterThan(0).select(share.div(hits.max(1)), float(1));
  }

  /** What the mirror shows of a point above the water, over `blur` texels across and up. rgb premultiplied by coverage. */
  sample(point: N, blur: N): N {
    const picture: N = texture(this.target.texture);
    const side: N = vec2(textureSize(picture, 0));
    const c: N = this.matrix.mul(vec4(point, 1)).toVar();
    const uv: N = c.xy.div(c.w.max(0.01)).mul(vec2(0.5, -0.5)).add(0.5).toVar();
    const rim: N = uv.sub(0.5).abs().mul(2);
    const edge: N = rim.x.max(rim.y).smoothstep(1.08, 0.98).mul(c.w.greaterThan(0.01).select(this.active, 0));
    const seen: N = picture.sample(uv.clamp(0.002, 0.998)).grad(vec2(blur.x.div(side.x), 0), vec2(0, blur.y.div(side.y))).max(0).toVar();
    // Glows add up to more than full coverage.
    return vec4(seen.rgb, seen.a.min(1)).mul(edge);
  }
}

const size = new Vector2();
const black = new Color(0);
const box = new Box3();
const frustum = new Frustum();
const matrix = new Matrix4();
const matrix2 = new Matrix4();
const plane = new Plane();
const ahead = new Vector3();
const clip = new Vector4();
