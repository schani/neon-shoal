import { type Camera, HalfFloatType, LinearFilter, NearestFilter, NoBlending, NodeMaterial, type Object3D, QuadMesh, RenderTarget, type Scene, type Texture, type WebGPURenderer } from 'three/webgpu';
import type { N } from '../nodes';
import { positionGeometry, texture, vec4 } from './tsl';

const FULLSCREEN: N = vec4(positionGeometry.xy, 0, 1);

/** Colour-only render target, linear HDR. */
export function colorTarget(name: string, { nearest = false }: { nearest?: boolean } = {}): RenderTarget {
  const filter = nearest ? NearestFilter : LinearFilter;
  const t = new RenderTarget(1, 1, { depthBuffer: false, type: HalfFloatType, minFilter: filter, magFilter: filter, generateMipmaps: false });
  t.texture.name = name;
  return t;
}

/** Do `work` with everything in sight, also what is hidden now or elsewhere and may appear at any time. */
export function revealed<T>(scene: Scene, work: () => T): T {
  const hidden: Object3D[] = [];
  const elsewhere: Object3D[] = [];
  scene.traverse((o) => {
    if (!o.visible) hidden.push(o);
    if (o.frustumCulled) elsewhere.push(o);
  });
  for (const o of hidden) o.visible = true;
  for (const o of elsewhere) o.frustumCulled = false;
  const done = work();
  for (const o of hidden) o.visible = false;
  for (const o of elsewhere) o.frustumCulled = true;
  return done;
}

/**
 * `renderer.compileAsync` for a render target with depth: it assumes the canvas' depth setting, and ours has none.
 * `prepare` sets the renderer up and returns the way back.
 */
export function compileWithDepth(renderer: WebGPURenderer, scene: Scene, camera: Camera, prepare: () => () => void): Promise<void> {
  return revealed(scene, () => {
    const restore = prepare();
    renderer.depth = true;
    // It notes how things are at once, and compiles later.
    const done = renderer.compileAsync(scene, camera);
    renderer.depth = false;
    restore();
    return done;
  });
}

/** Texture node whose `.value` can be swapped between frames. */
export const input = (t: Texture): N => texture(t);

/** Explicit level, so it may be used inside branches and loops. */
export const tap = (t: N, uv: N): N => t.sample(uv).level(0);

/** One full-screen triangle. Rendered with the scene camera, so camera nodes keep their meaning. */
export class ScreenPass {
  private readonly quad: QuadMesh;

  constructor(
    readonly name: string,
    fragment: N,
  ) {
    const m = new NodeMaterial();
    m.name = name;
    m.fragmentNode = fragment;
    m.depthTest = false;
    m.depthWrite = false;
    m.blending = NoBlending;
    this.quad = new QuadMesh(m);
    this.quad.name = name;
    this.quad.frustumCulled = false;
    m.vertexNode = FULLSCREEN;
  }

  render(renderer: WebGPURenderer, target: RenderTarget | null, camera: Camera): void {
    renderer.setRenderTarget(target);
    renderer.render(this.quad as never, camera);
  }

  async compile(renderer: WebGPURenderer, target: RenderTarget | null, camera: Camera): Promise<void> {
    renderer.setRenderTarget(target);
    const done = renderer.compileAsync(this.quad, camera);
    renderer.setRenderTarget(null);
    await done;
  }
}
