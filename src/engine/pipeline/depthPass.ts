import { BackSide, type Camera, DoubleSide, FrontSide, type Material, type Mesh, NoBlending, NodeMaterial, type Object3D, type RenderTarget, type Scene, type WebGPURenderer } from 'three/webgpu';
import { compileWithDepth } from './screenPass';
import { vec4 } from './tsl';

/** Anything that moves by itself says so with `userData.dynamic`; it would leave its shadow behind in a cached map. */
export const castsStill = (o: Object3D): boolean => o.castShadow && !o.userData.dynamic;
export const castsMoving = (o: Object3D): boolean => o.castShadow && o.userData.dynamic === true;

/** Faces away from the light cast, unless a material says otherwise. */
const CASTS = { [FrontSide]: BackSide, [BackSide]: FrontSide, [DoubleSide]: DoubleSide } as const;

function depthOnly(name: string): NodeMaterial {
  const m = new NodeMaterial();
  m.name = name;
  m.colorNode = vec4(0, 0, 0, 1);
  m.blending = NoBlending;
  m.fog = false;
  return Object.assign(m, { isShadowPassMaterial: true });
}

/** Draws shadow casters into a depth-only target. */
export class DepthPass {
  /** Marks the pass for three.js. Nothing is drawn with it. */
  private readonly material = depthOnly('Shadow casters');
  /**
   * What stands in for each material. An override material would borrow the shape of its caster for one draw call only,
   * and be compiled without it.
   */
  private readonly shades = new Map<Material, NodeMaterial>();

  constructor(
    private readonly renderer: WebGPURenderer,
    private readonly scene: Scene,
  ) {}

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

  compile(target: RenderTarget, camera: Camera, casts: (o: Object3D) => boolean): Promise<void> {
    return compileWithDepth(this.renderer, this.scene, camera, () => {
      const restore = this.prepare(target, casts, 0);
      const meshes: [mesh: Mesh, material: Material, layers: number][] = [];
      this.scene.traverse((o) => {
        const mesh = o as Mesh;
        if (!mesh.isMesh) return;
        const material = mesh.material as NodeMaterial;
        meshes.push([mesh, material, mesh.layers.mask]);
        if (casts(mesh)) mesh.material = this.shade(material);
        else mesh.layers.mask = 0;
      });
      return () => {
        for (const [mesh, material, layers] of meshes) {
          mesh.material = material;
          mesh.layers.mask = layers;
        }
        restore();
      };
    });
  }

  private shade(of: NodeMaterial): NodeMaterial {
    let m = this.shades.get(of);
    if (!m) {
      m = Object.assign(depthOnly(`${of.name} shadow`), { allowOverride: false });
      m.positionNode = of.positionNode;
      m.maskNode = of.maskShadowNode ?? of.maskNode;
      m.side = of.shadowSide ?? CASTS[of.side];
      this.shades.set(of, m);
    }
    return m;
  }

  dispose(): void {
    this.material.dispose();
  }

  /** Set the renderer up for the casters alone. Returns the way back. */
  private prepare(target: RenderTarget, casts: (o: Object3D) => boolean, layer: number, movers = false): () => void {
    const { renderer, scene } = this;
    const background = scene.backgroundNode;
    scene.backgroundNode = null;
    scene.overrideMaterial = this.material;
    scene.userData.movers = movers;
    renderer.setRenderTarget(target, layer);
    renderer.setRenderObjectFunction((object, of, eye, geometry, material, ...rest) => {
      if (casts(object)) renderer.renderObject(object, of, eye, geometry, this.shade(material as NodeMaterial), ...rest);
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
