import { Box3, BufferGeometry, InstancedBufferAttribute, type Material, Mesh, type Scene, Sphere, type WebGPURenderer } from 'three/webgpu';
import type { RadianceVolume } from '../gi/radianceVolume';
import { LAYER_REFLECT } from '../layers';
import type { FieldLens } from '../materials/fieldLens';
import type { PartAnim } from '../materials/partAnim';
import type { SceneView, Views } from '../scene-gpu/views';
import type { Roofs } from '../weather/roofs';
import type { PropRef } from './catalog';
import { PropCull } from './cull';
import { Instances } from './instances';
import { MODEL_ID, PropLibrary, STREAMS } from './library';
import { propMaterial } from './propMaterial';

/** Most props there can be. */
const CAPACITY = 1 << 17;

/**
 * Draws every scanned model in the city, instanced. The GPU picks what each view sees and at which level of detail
 * (cull.ts); each stream is one mesh whose draws are all indirect.
 */
export class Props {
  /** Called when shadows of props are out of date. */
  onChange: () => void = () => {};
  readonly library: PropLibrary;
  private readonly instances = new Instances(CAPACITY);
  private readonly cull: PropCull;
  private readonly meshes: Mesh[];
  private stale = false;

  constructor(
    private readonly renderer: WebGPURenderer,
    scene: Scene,
    views: Views,
    gi: RadianceVolume,
    anim: PartAnim,
    lens: FieldLens,
    roofs: Roofs,
  ) {
    this.library = new PropLibrary(renderer);
    this.library.onLoad = () => this.onChange();
    this.cull = new PropCull(this.library, this.instances);
    this.meshes = STREAMS.map((stream) => {
      const g = new BufferGeometry();
      g.setAttribute('packed', this.library.vertices[stream]);
      // three.js reads this name whatever the material does.
      g.setAttribute('position', new InstancedBufferAttribute(new Float32Array(3), 3));
      g.setIndex(this.library.indices[stream]);
      g.setIndirect(this.cull.args, this.cull.offsets[stream]);
      // Culling happens per prop; an empty box keeps them out of the shadow cascades' framing.
      g.boundingBox = new Box3();
      g.boundingSphere = new Sphere();
      const mesh = new Mesh(g, propMaterial(stream, this.library, this.instances, this.cull, gi, anim, lens, roofs));
      mesh.name = `props:${stream}`;
      mesh.frustumCulled = false;
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.layers.enable(LAYER_REFLECT);
      scene.add(mesh);
      return mesh;
    });
    views.each((v) => this.prepare(v));
  }

  /** Placed props. */
  get count(): number {
    return this.instances.counts.reduce((s, n) => s + n, 0);
  }

  /** Replace the models of one group (a city chunk or a set-piece). Empty removes it. */
  set(group: string, refs: readonly PropRef[]): void {
    if (!this.instances.set(group, refs)) return;
    this.stale = true;
    for (const r of refs) this.library.want(MODEL_ID[r.name]);
  }

  private prepare(view: SceneView): void {
    if (!this.instances.high) return;
    if (this.stale) this.cull.layout();
    this.stale = false;
    this.cull.run(this.renderer, view);
  }

  dispose(): void {
    for (const m of this.meshes) {
      m.geometry.dispose();
      (m.material as Material).dispose();
      m.removeFromParent();
    }
  }
}
