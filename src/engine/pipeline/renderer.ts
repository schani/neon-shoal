import { type BufferAttribute, type BufferGeometry, type Camera, DynamicDrawUsage, type InterleavedBufferAttribute, type Material, type Mesh, type NodeMaterial, type Object3D, type Scene, StandardDrawingPipeline, type Texture, WebGPURenderer } from 'three/webgpu';
import type { N } from '../nodes';

interface Binding {
  isUniformBuffer?: boolean;
  isStorageBuffer?: boolean;
  groupNode: { shared: boolean };
}

interface UniformBuffer extends Binding {
  updateRanges: unknown[];
  update(): boolean;
  clearUpdateRanges(): void;
}

interface StorageBuffer extends Binding {
  attribute: BufferAttribute;
}

interface TextureBinding extends Binding {
  texture: Texture & { isStorageTexture?: boolean; mipmapsAutoUpdate?: boolean };
  /** A shader writes to it. */
  store: boolean;
  textureNode: { value: Texture };
  version: number;
}

interface BindGroup {
  bindings: Binding[];
}

/** What three.js keeps of an object drawn with a material into a target. */
interface RenderObject {
  camera: Camera;
  drawRange: BufferGeometry['drawRange'];
  group: unknown;
  attributes: BufferAttribute[] | null;
  attributesId: Record<string, unknown>;
  onDispose: () => void;
  getAttributes(): BufferAttribute[];
  getBindings(): BindGroup[];
  getNodeBuilderState(): Built;
}

/** A shader with the nodes that have something to do for it. */
interface Built {
  updateNodes: N[];
  updateBeforeNodes: N[];
  updateAfterNodes: N[];
}

/** What the types of three's renderer leave out. */
interface Inside {
  _currentRenderContext: object;
  _currentRenderBundle: object | null;
  _currentSourceMaterial: Material | null;
  _objects: { get(...draw: unknown[]): RenderObject };
  _nodes: { nodeFrame: N; getCacheKey(scene: Scene, lights: object): number };
  _geometries: { updateForRender(o: RenderObject): void };
  _attributes: { has(a: BufferAttribute): boolean; update(a: BufferAttribute, type: number): void };
  _bindings: { get(t: Texture): Smaller; updateForRender(o: RenderObject): void; _update(group: BindGroup, all: BindGroup[]): void };
  _pipelines: { isReady(o: RenderObject): boolean };
  _textures: { needsMipmaps(t: Texture): boolean };
  backend: {
    device: GPUDevice;
    createProgram(program: Shader): void;
    draw(o: RenderObject, info: unknown): void;
    get(program: Shader): { module: GPUProgrammableStage };
    updateBinding(b: UniformBuffer): void;
  };
}

interface Shader {
  code: string;
  stage: string;
  name: string;
}

/** Whether the smaller sizes of a texture have yet to be made from what a shader wrote. */
interface Smaller {
  needsMipmap?: boolean;
}

/** Something that one render brings up to date once for all objects that use it. */
interface Once<T> {
  readonly it: T;
  render: number;
}

/** Uniforms, textures and buffers of a shader when three.js last went through all of them. */
interface Bound {
  groups: BindGroup[];
  shared: Once<BindGroup>[];
  uniforms: UniformBuffer[];
  buffers: StorageBuffer[];
  stored: BufferAttribute[];
  storedVersions: number[];
  textures: TextureBinding[];
  /** Of the textures those that a shader fills. */
  smaller: Smaller[];
}

/** Nodes that have a new value once in a render, and those with one for each object. */
interface Updates {
  common: Once<N[]>;
  own: N[];
}

/** What an object looked like when three.js last went through all of it. */
interface Survey extends Bound, Updates {
  version: number;
  sourceVersion: number;
  scenery: number;
  receives: boolean;
  geometry: BufferGeometry;
  index: BufferAttribute | null;
  indirect: BufferAttribute | null;
  names: string[];
  named: unknown[];
  attributes: BufferAttribute[];
  /** Attributes, index and indirect arguments. */
  fed: Fed[];
  fedVersions: number[];
}

type Fed = Pick<BufferAttribute, 'version' | 'usage'>;

interface Drawn extends Survey {
  readonly target: object;
  readonly material: Material;
  readonly source: Material | null;
  readonly pass: string | null;
  readonly lights: object;
  readonly it: RenderObject;
  /** three.js has let go of it. */
  gone: boolean;
}

/** What three.js calls a storage buffer among attributes. */
const STORAGE = 3;
/** Cut-out surfaces count as this much further away. */
const BEHIND = 1e6;

const direct = (WebGPURenderer.prototype as unknown as { _renderObjectDirect(...draw: unknown[]): void })._renderObjectDirect;

/** Only the shader of a cut-out surface knows what it hides, so what lies behind is spared only if it is drawn before. */
class Order extends StandardDrawingPipeline {
  only: ((o: Object3D) => boolean) | null = null;

  override isCulled(object: Object3D, camera: Camera): boolean {
    return (this.only !== null && !this.only(object)) || super.isCulled(object, camera);
  }

  override pushRenderItem(...item: Parameters<StandardDrawingPipeline['pushRenderItem']>): void {
    const material = item[3] as NodeMaterial;
    if (material.maskNode && !material.transparent) item[5] += BEHIND;
    super.pushRenderItem(...item);
  }
}

/** Render nothing but these objects, or everything again. */
export function only(renderer: WebGPURenderer, these: ((o: Object3D) => boolean) | null): void {
  (renderer.drawingPipeline as Order).only = these;
}

/**
 * For every object of every pass three.js goes through attributes, textures, uniforms and pipeline to find out what changed, which takes longer
 * than drawing. Here versions are compared, and three.js is asked only about what differs.
 */
export class Renderer extends WebGPURenderer {
  private readonly drawn = new WeakMap<Object3D, Drawn[]>();
  private readonly shares = new WeakMap<BindGroup, Once<BindGroup>>();
  private readonly updates = new WeakMap<Built, Updates>();
  /** Stands for the fog, the surroundings and the lights of one render. */
  private readonly scenery = { render: -1, lights: null as object | null, key: 0 };

  constructor(...options: ConstructorParameters<typeof WebGPURenderer>) {
    super(...options);
    this.drawingPipeline = new Order();
    const { backend } = this as unknown as Inside;
    // A pipeline does not need its modules any more, but each one that the page holds keeps its syntax tree in memory.
    backend.createProgram = (program) => {
      const { code, stage, name } = program;
      let last: WeakRef<GPUShaderModule> | undefined;
      backend.get(program).module = {
        entryPoint: 'main',
        get module() {
          const module = last?.deref() ?? backend.device.createShaderModule({ label: name ? `${stage}_${name}` : stage, code });
          last = new WeakRef(module);
          return module;
        },
      };
    };
  }

  /** Takes the place of three's own. */
  protected _renderObjectDirect(object: Object3D, material: Material, scene: Scene, camera: Camera, lights: object, group: unknown, clipping: unknown, pass: string | null): void {
    const three = this as unknown as Inside;
    const target = three._currentRenderContext;
    const source = three._currentSourceMaterial;
    const { nodeFrame: frame } = three._nodes;
    const render: number = frame.renderId;
    const plain = (material as { isShadowPassMaterial?: boolean }).isShadowPassMaterial === true;
    const scenery = plain ? 0 : this.around(scene, lights, render);
    let all = this.drawn.get(object);
    if (!all) this.drawn.set(object, (all = []));
    let d: Drawn | undefined;
    for (let i = 0; i < all.length && !d; i++) {
      const e = all[i]!;
      if (e.target === target && e.material === material && e.source === source && e.pass === pass && e.lights === lights) d = e;
    }
    if (!d || three._currentRenderBundle || differs(d, object, scenery)) {
      direct.call(this, object, material, scene, camera, lights, group, clipping, pass);
      const it = three._objects.get(object, material, scene, camera, lights, target, clipping, pass);
      if (!three._pipelines.isReady(it)) return;
      if (d?.it === it) Object.assign(d, this.survey(object, material, source, it, scenery));
      else {
        if (d) all.splice(all.indexOf(d), 1);
        const e: Drawn = { target, material, source, pass, lights, it, gone: false, ...this.survey(object, material, source, it, scenery) };
        const { onDispose } = it;
        it.onDispose = () => {
          e.gone = true;
          onDispose();
        };
        all.push(e);
      }
      return;
    }
    const { it } = d;
    frame.renderer = this;
    frame.scene = scene;
    frame.object = object;
    frame.camera = camera;
    frame.material = material;
    frame.compute = null;
    it.camera = camera;
    it.drawRange = d.geometry.drawRange;
    it.group = group;
    if (fedAnew(d)) three._geometries.updateForRender(it);
    this.renew(d, frame);
    if (!this.bind(d)) three._bindings.updateForRender(it);
    three.backend.draw(it, this.info);
  }

  private around(scene: Scene, lights: object, render: number): number {
    const { scenery } = this;
    if (scenery.render !== render || scenery.lights !== lights) Object.assign(scenery, { render, lights, key: (this as unknown as Inside)._nodes.getCacheKey(scene, lights) });
    return scenery.key;
  }

  /** Has uniforms take their new values. */
  private renew({ common, own }: Updates, frame: N): void {
    if (common.render !== frame.renderId) {
      common.render = frame.renderId;
      for (const n of common.it) frame.updateNode(n);
    }
    for (let i = 0; i < own.length; i++) frame.updateNode(own[i]);
  }

  /** Sends what has changed to the GPU. False if three.js must look for other textures or buffers. */
  private bind(b: Bound): boolean {
    const { groups, shared, uniforms } = b;
    const { _nodes, _bindings, backend } = this as unknown as Inside;
    const render: number = _nodes.nodeFrame.renderId;
    for (let i = 0; i < shared.length; i++) {
      const s = shared[i]!;
      if (s.render === render) continue;
      s.render = render;
      _bindings._update(s.it, groups);
    }
    if (this.rebound(b)) return false;
    for (let i = 0; i < uniforms.length; i++) {
      const u = uniforms[i]!;
      if (!u.update()) continue;
      // One upload of everything is quicker than one for each uniform.
      if (u.updateRanges.length > 1) u.clearUpdateRanges();
      backend.updateBinding(u);
      u.clearUpdateRanges();
    }
    return true;
  }

  /** Whether a texture or a buffer is another one. */
  private rebound({ textures, smaller, buffers, stored, storedVersions }: Bound): boolean {
    for (let i = 0; i < textures.length; i++) {
      const { texture, textureNode, version } = textures[i]!;
      if (textureNode.value !== texture || version !== texture.version) return true;
    }
    for (let i = 0; i < smaller.length; i++) if (smaller[i]!.needsMipmap) return true;
    const { _attributes } = this as unknown as Inside;
    for (let i = 0; i < buffers.length; i++) {
      const { attribute } = buffers[i]!;
      if (attribute !== stored[i] || !_attributes.has(attribute)) {
        stored[i] = attribute;
        return true;
      }
      if (attribute.version === storedVersions[i]) continue;
      storedVersions[i] = attribute.version;
      _attributes.update(attribute, STORAGE);
    }
    return false;
  }

  private survey(object: Object3D, material: Material, source: Material | null, it: RenderObject, scenery: number): Survey {
    const { geometry, receiveShadow: receives } = object as Mesh;
    const { index } = geometry;
    const indirect = geometry.indirect as BufferAttribute | null;
    const attributes = it.getAttributes();
    const names = Object.keys(it.attributesId);
    const fed: Fed[] = attributes.map((a) => ((a as unknown as InterleavedBufferAttribute).isInterleavedBufferAttribute ? (a as unknown as InterleavedBufferAttribute).data : a));
    for (const a of [index, indirect]) if (a) fed.push(a);
    const { updateBeforeNodes, updateAfterNodes } = it.getNodeBuilderState();
    return {
      // Nodes with something to do before or after the drawing are left to three.js every time.
      version: updateBeforeNodes.length || updateAfterNodes.length ? NaN : material.version,
      sourceVersion: source ? source.version : 0,
      scenery,
      receives,
      geometry,
      index,
      indirect,
      names,
      named: names.map((n) => geometry.attributes[n]),
      attributes,
      fed,
      // What is said to change all the time never equals itself.
      fedVersions: fed.map((a) => (a.usage === DynamicDrawUsage ? NaN : a.version)),
      ...this.boundBy(it.getBindings()),
      ...this.updatesOf(it.getNodeBuilderState()),
    };
  }

  private boundBy(groups: BindGroup[]): Bound {
    const { _bindings, _textures } = this as unknown as Inside;
    const [common, bound] = [groups.filter((g) => g.bindings[0]!.groupNode.shared), groups.filter((g) => !g.bindings[0]!.groupNode.shared).flatMap((g) => g.bindings)];
    const buffers = bound.filter((b): b is StorageBuffer => !!b.isStorageBuffer);
    const stored = buffers.map((b) => b.attribute);
    const textures = bound.filter((b): b is TextureBinding => !b.isStorageBuffer && !b.isUniformBuffer);
    const made = textures.filter(({ texture: t }) => t.isStorageTexture && t.mipmapsAutoUpdate && _textures.needsMipmaps(t));
    // No picture here is shifted or turned by its matrix, which would be worked out anew for every object.
    for (const t of textures) t.texture.matrixAutoUpdate = false;
    return {
      groups,
      shared: common.map((g) => this.share(g)),
      uniforms: bound.filter((b): b is UniformBuffer => !!b.isUniformBuffer),
      buffers,
      stored,
      storedVersions: stored.map((a) => a.version),
      textures,
      smaller: made.filter((t) => !t.store).map((t) => _bindings.get(t.texture)),
    };
  }

  private share(group: BindGroup): Once<BindGroup> {
    let s = this.shares.get(group);
    if (!s) this.shares.set(group, (s = { it: group, render: -1 }));
    return s;
  }

  private updatesOf(shader: Built): Updates {
    let u = this.updates.get(shader);
    if (!u) {
      const { nodeFrame: frame } = (this as unknown as Inside)._nodes;
      const once = (n: N): boolean => n.getUpdateType(frame) !== 'object' && n.updateReference(frame) === n;
      this.updates.set(shader, (u = { common: { it: shader.updateNodes.filter(once), render: -1 }, own: shader.updateNodes.filter((n) => !once(n)) }));
    }
    return u;
  }
}

/** Whether an object is no longer the one that three.js has made ready for drawing. */
function differs(d: Drawn, object: Object3D, scenery: number): boolean {
  const { geometry } = object as Mesh;
  const { material, source, names, named } = d;
  if (d.gone || d.version !== material.version || (source && d.sourceVersion !== source.version)) return true;
  if (d.geometry !== geometry || d.it.attributes !== d.attributes || d.index !== geometry.index || d.indirect !== geometry.indirect) return true;
  if (d.scenery !== scenery || d.receives !== object.receiveShadow) return true;
  for (let i = 0; i < names.length; i++) if (geometry.attributes[names[i]!] !== named[i]) return true;
  return false;
}

/** Whether its vertices or instances have to be uploaded again. */
function fedAnew({ fed, fedVersions }: Drawn): boolean {
  let any = false;
  for (let i = 0; i < fed.length; i++) {
    const { version } = fed[i]!;
    if (version === fedVersions[i]) continue;
    if (fedVersions[i] === fedVersions[i]) fedVersions[i] = version;
    any = true;
  }
  return any;
}
