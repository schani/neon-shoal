import { Box3, BufferGeometry, type Camera, InstancedBufferAttribute, type Material, Mesh, Object3D, type RenderTarget, type Scene, Sphere, Vector2, Vector3, type WebGPURenderer } from 'three/webgpu';
import type { RadianceVolume } from '../gi/radianceVolume';
import { LAYER_REFLECT } from '../layers';
import type { FieldLens } from '../materials/fieldLens';
import type { PartAnim } from '../materials/partAnim';
import type { Roofs } from '../weather/roofs';
import type { PropRef } from './catalog';
import { PropCull, type ViewKind } from './cull';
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
    scene.onBeforeRender = ((_r: WebGPURenderer, s: Scene, camera: Camera, target: RenderTarget | null) => this.prepare(s, camera, target)) as never;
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

  /** Circles that cover everything of some height standing on a floor at height y. */
  footprints(y: number): { x: number; z: number; r: number }[] {
    const out: { x: number; z: number; r: number }[] = [];
    this.instances.each((name, at, q, scale) => {
      const box = this.library.boxOf(name);
      if (!box || at.y < y - 0.1 || at.y > y + 0.35 || box[4]! * scale < 0.3) return;
      const [w, d] = [box[3]! * scale, box[5]! * scale];
      const r = Math.max(0.1, Math.min(w, d) / 2);
      const long = Math.max(w, d) / 2 - r;
      const n = Math.ceil(long / Math.max(0.35, r));
      for (let i = -n; i <= n; i++) {
        const t = n ? (long * i) / n : 0;
        spot.set((box[0]! + box[3]! / 2) * scale + (w > d ? t : 0), 0, (box[2]! + box[5]! / 2) * scale + (w > d ? 0 : t)).applyQuaternion(q);
        out.push({ x: at.x + spot.x, z: at.z + spot.z, r });
      }
    });
    return out;
  }

  /** Runs before every render of the scene, whoever asks for it. */
  private prepare(scene: Scene, camera: Camera, target: RenderTarget | null): void {
    const { renderer } = this;
    const shown = this.instances.high > 0 && renderer.opaque;
    if (!shown) return;
    if (this.stale) this.cull.layout();
    this.stale = false;
    const kind: ViewKind = scene.overrideMaterial ? 'shadow' : camera.layers.mask === MIRROR ? 'mirror' : 'main';
    this.cull.run(renderer, camera, target ? target.height : renderer.getDrawingBufferSize(size).y, kind);
  }

  dispose(): void {
    for (const m of this.meshes) {
      m.geometry.dispose();
      (m.material as Material).dispose();
      m.removeFromParent();
    }
  }
}

const size = new Vector2();
const spot = new Vector3();
const mirror = new Object3D();
mirror.layers.set(LAYER_REFLECT);
const MIRROR = mirror.layers.mask;
