import { type Camera, Object3D, type OrthographicCamera, type RenderTarget, type Scene, Vector2, type WebGPURenderer } from 'three/webgpu';
import { LAYER_REFLECT } from '../layers';

export type ViewKind = 'main' | 'shadow' | 'mirror';

/** One picture about to be drawn of the scene. */
export interface SceneView {
  kind: ViewKind;
  camera: Camera;
  /** Of the picture, in pixels. */
  width: number;
  height: number;
  /** Pixels per metre at one metre, or everywhere when orthographic. */
  zoom: number;
  /** Pixels drawn per pixel of the finished picture. */
  scale: number;
  /** How many times as far off as at the best quality its geometry may be. */
  loose: number;
  ortho: boolean;
}

/** Tells everything that picks its geometry on the GPU about each render of the scene, whoever asks for it. */
export class Views {
  private readonly users: ((view: SceneView) => void)[] = [];
  /** `SceneView.loose` of the main view. */
  loose = 1;

  constructor(renderer: WebGPURenderer, scene: Scene) {
    scene.onBeforeRender = ((_r: WebGPURenderer, s: Scene, camera: Camera, target: RenderTarget | null) => {
      // The transparent pass sees what the opaque one before it saw; maps of movers hold nothing else.
      if (!renderer.opaque || s.userData.movers) return;
      const { x, y: full } = renderer.getDrawingBufferSize(size);
      const { width, height } = target ?? { width: x, height: full };
      const kind = s.overrideMaterial ? 'shadow' : camera.layers.mask === MIRROR ? 'mirror' : 'main';
      const view: SceneView = {
        kind,
        camera,
        width,
        height,
        zoom: (camera.projectionMatrix.elements[5]! * height) / 2,
        scale: Math.min(1, height / full),
        loose: kind === 'main' ? this.loose : 1,
        ortho: (camera as OrthographicCamera).isOrthographicCamera === true,
      };
      for (const use of this.users) use(view);
    }) as never;
  }

  each(use: (view: SceneView) => void): void {
    this.users.push(use);
  }
}

const size = new Vector2();
const mirror = new Object3D();
mirror.layers.set(LAYER_REFLECT);
const MIRROR = mirror.layers.mask;
