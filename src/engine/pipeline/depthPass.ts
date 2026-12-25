import { type Camera, NoBlending, NodeMaterial, type Object3D, type RenderTarget, type Scene, type TextureDataType, type WebGPURenderer } from 'three/webgpu';
import { revealed } from './screenPass';
import { vec4 } from './tsl';

/** Anything that moves by itself says so with `userData.dynamic`; it would leave its shadow behind in a cached map. */
export const castsStill = (o: Object3D): boolean => o.castShadow && !o.userData.dynamic;
export const castsMoving = (o: Object3D): boolean => o.castShadow && o.userData.dynamic === true;

/** Draws shadow casters into a depth-only target. */
export class DepthPass {
  private readonly materials = new Map<TextureDataType, NodeMaterial>();

  constructor(
    private readonly renderer: WebGPURenderer,
    private readonly scene: Scene,
  ) {}

  /** One per depth format: three.js keeps a single pipeline per object and material, and would compile it anew for each format in turn. */
  private material(type: TextureDataType): NodeMaterial {
    let m = this.materials.get(type);
    if (!m) {
      this.materials.set(type, (m = new NodeMaterial()));
      m.name = 'Shadow casters';
      m.colorNode = vec4(0, 0, 0, 1);
      m.blending = NoBlending;
      m.fog = false;
      (m as unknown as { isShadowPassMaterial: boolean }).isShadowPassMaterial = true;
    }
    return m;
  }

  /** `keep` draws over what the target holds. */
  draw(target: RenderTarget, camera: Camera, casts: (o: Object3D) => boolean, layer = 0, keep = false): void {
    const { renderer } = this;
    const { autoClear } = renderer;
    renderer.autoClear = !keep;
    const restore = this.prepare(target, casts, layer, keep || casts === castsMoving);
    renderer.render(this.scene, camera);
    restore();
    renderer.autoClear = autoClear;
  }

  /** Draw all casters once for their shaders. `compileAsync` returns to the shared material when it has forgotten where the object's vertices go. */
  rehearse(target: RenderTarget, camera: Camera): void {
    revealed(this.scene, () => this.draw(target, camera, (o) => o.castShadow));
  }

  /** Set the renderer up for the casters alone. Returns the way back. */
  private prepare(target: RenderTarget, casts: (o: Object3D) => boolean, layer: number, movers = false): () => void {
    const { renderer, scene } = this;
    const background = scene.backgroundNode;
    scene.backgroundNode = null;
    scene.overrideMaterial = this.material(target.depthTexture!.type);
    scene.userData.movers = movers;
    renderer.setRenderTarget(target, layer);
    renderer.setRenderObjectFunction((object: Object3D, ...rest: unknown[]) => {
      if (casts(object)) (renderer.renderObject as (...a: unknown[]) => void)(object, ...rest);
    });
    return () => {
      renderer.setRenderObjectFunction(null as never);
      renderer.setRenderTarget(null);
      scene.overrideMaterial = null;
      scene.userData.movers = false;
      scene.backgroundNode = background;
    };
  }
}
