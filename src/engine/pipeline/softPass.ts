import { BufferGeometry, Color, CustomBlending, Float32BufferAttribute, Mesh, NodeMaterial, OneFactor, OneMinusSrcAlphaFactor, type PerspectiveCamera, RendererUtils, Scene, type WebGPURenderer } from 'three/webgpu';
import { type N, u } from '../nodes';
import { behind, zBehind } from './behind';
import { colorTarget, input, ScreenPass, tap } from './screenPass';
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
  private readonly raw = colorTarget('soft raw');
  private readonly target = colorTarget('soft');
  private readonly smooth: ScreenPass;
  private state = {} as RendererUtils.RendererState;

  constructor() {
    this.scene.matrixWorldAutoUpdate = false;
    this.smooth = new ScreenPass('soft', this.smoothed(input(this.raw.texture)));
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

  /** Rays start at random, which leaves grain that the temporal pass would take for detail. */
  private smoothed(raw: N): N {
    return Fn(() => {
      const size: N = vec2(raw.size(int(0))).toVar();
      const sum: N = vec4(0).toVar();
      const about = [[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, y]) => tap(raw, screenUV.add(vec2(x!, y!).div(size))).a);
      If(about.reduce((a, b) => a.add(b)).greaterThan(0.001), () => {
        const z: N = softStop(screenUV).toVar();
        const total: N = float(0).toVar();
        for (let y = -1; y <= 1; y++) {
          for (let x = -1; x <= 1; x++) {
            const p: N = floor(screenCoordinate).add(vec2(x, y)).clamp(vec2(0), size.sub(1)).toVar();
            const w: N = near(softStop(p.add(0.5).div(size)), z).mul((2 - Math.abs(x)) * (2 - Math.abs(y))).toVar();
            sum.addAssign(raw.load(ivec2(p)).mul(w));
            total.addAssign(w);
          }
        }
        sum.divAssign(total);
      });
      return sum;
    })();
  }

  /** Of the four nearest pixels of the half-size picture those count that end at the same thing. */
  private laid(soft: N): N {
    return Fn(() => {
      If(tap(soft, screenUV).a.lessThan(0.002), () => Discard());
      const size: N = vec2(soft.size(int(0))).toVar();
      const at: N = screenUV.mul(size).sub(0.5).toVar();
      const corner: N = floor(at).toVar();
      const f: N = at.sub(corner).toVar();
      const z: N = zBehind(screenCoordinate.div(vec2(behind.depth.size(int(0))))).negate().toVar();
      const sum: N = vec4(0).toVar();
      const total: N = float(0).toVar();
      for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]] as const) {
        const p: N = corner.add(vec2(x, y)).clamp(vec2(0), size.sub(1)).toVar();
        const w: N = (x ? f.x : f.x.oneMinus()).mul(y ? f.y : f.y.oneMinus()).add(0.02).mul(near(softStop(p.add(0.5).div(size)), z)).toVar();
        sum.addAssign(soft.load(ivec2(p)).mul(w));
        total.addAssign(w);
      }
      return sum.div(total);
    })();
  }

  /** Once `behind` is there, for a picture of so many pixels. */
  render(renderer: WebGPURenderer, camera: PerspectiveCamera, width: number, height: number): void {
    const [w, h] = [Math.ceil(width / 2), Math.ceil(height / 2)];
    if (this.raw.width !== w || this.raw.height !== h) for (const t of [this.raw, this.target]) t.setSize(w, h);
    this.state = RendererUtils.resetRendererState(renderer, this.state);
    renderer.setClearColor(nothing, 0);
    renderer.setRenderTarget(this.raw);
    renderer.render(this.scene, camera);
    this.smooth.render(renderer, this.target, camera);
    RendererUtils.restoreRendererState(renderer, this.state);
  }

  async compile(renderer: WebGPURenderer, camera: PerspectiveCamera): Promise<void> {
    renderer.setRenderTarget(this.raw);
    const done = renderer.compileAsync(this.scene, camera);
    renderer.setRenderTarget(null);
    await done;
    await this.smooth.compile(renderer, this.target, camera);
  }
}

/** How much a neighbour counts whose ray ends at another distance. */
const near = (a: N, b: N): N => float(1).div(a.sub(b).abs().div(a.min(b)).mul(30).add(0.1));
