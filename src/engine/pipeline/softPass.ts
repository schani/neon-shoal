import { BufferGeometry, Color, CustomBlending, Float32BufferAttribute, HalfFloatType, Mesh, NodeMaterial, OneFactor, OneMinusSrcAlphaFactor, type PerspectiveCamera, RendererUtils, RenderTarget, Scene, type WebGPURenderer } from 'three/webgpu';
import { type N, u } from '../nodes';
import { behind, zBehind } from './behind';
import { input } from './screenPass';
import { Discard, float, floor, Fn, If, int, ivec2, positionGeometry, screenCoordinate, screenUV, vec2, vec4 } from './tsl';

/** Distance of what is behind the pixel at `uv` of the half-size picture. */
export const softStop = (uv: N): N => {
  const size: N = vec2(behind.depth.size(int(0)));
  return zBehind(floor(uv.mul(size)).add(0.5).div(size)).negate();
};

const nothing = new Color(0);

/** Steam and smoke cost much a pixel and have no sharp edge of their own. They are drawn at half the size of the picture, and a mesh among its transparent ones lays them over it. */
export class SoftPass {
  /** What is drawn at half size: light it adds, and the share it hides. */
  readonly scene = new Scene();
  /** For the scene that everybody sees. */
  readonly mesh: Mesh;
  /** Most steps along a ray. */
  readonly steps: N = u(14);
  private readonly target = new RenderTarget(1, 1, { depthBuffer: false, type: HalfFloatType, generateMipmaps: false });
  private state = {} as RendererUtils.RendererState;

  constructor() {
    this.target.texture.name = 'soft';
    this.scene.matrixWorldAutoUpdate = false;
    const m = new NodeMaterial();
    m.name = 'soft';
    m.transparent = true;
    m.depthTest = m.depthWrite = m.lights = m.fog = false;
    m.blending = CustomBlending;
    m.blendSrc = OneFactor;
    m.blendDst = OneMinusSrcAlphaFactor;
    m.vertexNode = vec4(positionGeometry.xy, 0, 1);
    m.colorNode = this.laid(input(this.target.texture));
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.mesh = new Mesh(g, m);
    this.mesh.name = m.name;
    this.mesh.frustumCulled = false;
  }

  /** Of the four nearest pixels of the half-size picture those count that end at the same thing. */
  private laid(soft: N): N {
    return Fn(() => {
      If(soft.sample(screenUV).level(0).a.lessThan(0.002), () => Discard());
      const size: N = vec2(soft.size(int(0))).toVar();
      const at: N = screenUV.mul(size).sub(0.5).toVar();
      const corner: N = floor(at).toVar();
      const f: N = at.sub(corner).toVar();
      const z: N = zBehind(screenCoordinate.div(vec2(behind.depth.size(int(0))))).negate().toVar();
      const sum: N = vec4(0).toVar();
      const total: N = float(0).toVar();
      for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
        const p: N = corner.add(vec2(x, y)).clamp(vec2(0), size.sub(1)).toVar();
        const zp: N = softStop(p.add(0.5).div(size)).toVar();
        const w: N = (x ? f.x : f.x.oneMinus()).mul(y ? f.y : f.y.oneMinus()).add(0.02).div(zp.sub(z).abs().div(zp.min(z)).mul(30).add(0.1)).toVar();
        sum.addAssign(soft.load(ivec2(p)).mul(w));
        total.addAssign(w);
      }
      return sum.div(total);
    })();
  }

  /** Once `behind` is there, for a picture of so many pixels. */
  render(renderer: WebGPURenderer, camera: PerspectiveCamera, width: number, height: number): void {
    const [w, h] = [Math.ceil(width / 2), Math.ceil(height / 2)];
    if (this.target.width !== w || this.target.height !== h) this.target.setSize(w, h);
    this.state = RendererUtils.resetRendererState(renderer, this.state);
    renderer.setClearColor(nothing, 0);
    renderer.setRenderTarget(this.target);
    renderer.render(this.scene, camera);
    RendererUtils.restoreRendererState(renderer, this.state);
  }

  async compile(renderer: WebGPURenderer, camera: PerspectiveCamera): Promise<void> {
    renderer.setRenderTarget(this.target);
    const done = renderer.compileAsync(this.scene, camera);
    renderer.setRenderTarget(null);
    await done;
  }
}
