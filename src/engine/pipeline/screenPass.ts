import { AlwaysDepth, type Camera, EqualDepth, NoBlending, NodeMaterial, type Object3D, QuadMesh, type RenderTarget, Scene, type Texture, type WebGPURenderer } from 'three/webgpu';
import type { N } from '../nodes';
import { float, positionGeometry, texture, vec4 } from './tsl';

/** One full-screen triangle. Rendered with the scene camera, so camera nodes keep their meaning. */
function fullScreen(name: string, fragment: N, depth = 0): { quad: QuadMesh; material: NodeMaterial } {
  const material = new NodeMaterial();
  material.name = name;
  material.fragmentNode = fragment;
  material.vertexNode = vec4(positionGeometry.xy, depth, 1);
  material.depthTest = false;
  material.depthWrite = false;
  material.blending = NoBlending;
  const quad = new QuadMesh(material);
  quad.name = name;
  quad.frustumCulled = false;
  return { quad, material };
}

/** Do `work` with everything in sight, also what is hidden now and may appear at any time. */
export function revealed<T>(scene: Scene, work: () => T): T {
  const hidden: Object3D[] = [];
  scene.traverse((o) => void (o.visible || hidden.push(o)));
  for (const o of hidden) o.visible = true;
  const done = work();
  for (const o of hidden) o.visible = false;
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

export class ScreenPass {
  private readonly quad: QuadMesh;

  constructor(
    readonly name: string,
    fragment: N,
  ) {
    this.quad = fullScreen(name, fragment).quad;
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

/**
 * One picture by several shaders: `sort` says which of `fragments` draws a pixel. A shader holds the registers of its most expensive branch for every pixel, so
 * different matter is cheaper apart. The target's depth serves to tell the pixels apart.
 */
export class SortedPass {
  private readonly scene = new Scene();

  constructor(
    readonly name: string,
    sort: N,
    fragments: readonly N[],
  ) {
    // Fifths, which every depth format keeps the same way.
    const { quad, material } = fullScreen(`${name} sorts`, vec4(0));
    material.depthNode = float(sort).mul(0.2);
    material.depthWrite = true;
    material.depthFunc = AlwaysDepth;
    material.colorWrite = false;
    this.scene.add(quad);
    fragments.forEach((fragment, i) => {
      const { quad, material } = fullScreen(`${name} ${i}`, fragment, i * 0.2);
      material.depthTest = true;
      material.depthFunc = EqualDepth;
      quad.renderOrder = 1;
      this.scene.add(quad);
    });
  }

  render(renderer: WebGPURenderer, target: RenderTarget | null, camera: Camera): void {
    renderer.setRenderTarget(target);
    renderer.render(this.scene, camera);
  }

  compile(renderer: WebGPURenderer, target: RenderTarget | null, camera: Camera): Promise<void> {
    return compileWithDepth(renderer, this.scene, camera, () => {
      renderer.setRenderTarget(target);
      return () => renderer.setRenderTarget(null);
    });
  }
}
