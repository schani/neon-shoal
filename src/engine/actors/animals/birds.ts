import type { Camera, Scene, WebGPURenderer } from 'three/webgpu';
import type { RadianceVolume } from '../../gi/radianceVolume';
import type { ContactShadows } from '../contact';
import { Costume, RigPool } from '../rigPool';
import type { View } from '../view';
import { loadBirds } from './assets';
import { BIRD_BONES, BIRD_POSE } from './birdPose';
import { plumage } from './plumage';

/** Gulls and pigeons. */
export class Birds {
  readonly rig: RigPool;
  readonly gull: Uint8Array;
  /** Resolve when the meshes are in the scene, for shaders to be compiled. */
  readonly built: Promise<void>;
  readonly ready: Promise<void>;
  private gulls: Costume | null = null;
  private pigeons: Costume | null = null;

  constructor(renderer: WebGPURenderer, scene: Scene, gi: RadianceVolume, readonly capacity: number) {
    this.rig = new RigPool(renderer, capacity, 3, BIRD_BONES, BIRD_POSE);
    this.gull = new Uint8Array(capacity);
    this.ready = this.built = loadBirds().then(({ scale, shapes }) => {
      this.gulls = new Costume(scene, shapes.gull, plumage(gi, this.rig, scale, true), capacity, 'birds:gull');
      this.pigeons = new Costume(scene, shapes.pigeon, plumage(gi, this.rig, scale, false), capacity, 'birds:pigeon');
    });
  }

  update(count: number, camera: Camera, view: View, contact: ContactShadows): void {
    const { gulls, pigeons } = this;
    if (!gulls || !pigeons) return;
    this.rig.update(count);
    const m = this.rig.motion;
    const eye = camera.position;
    const lens = camera.projectionMatrix.elements[5]! / 2;
    gulls.begin();
    pigeons.begin();
    for (let i = 0; i < count; i++) {
      const k = i * 12;
      if (m[k + 10]! < 0.05 || !view.sees(m[k]!, m[k + 1]!, m[k + 2]!, 1)) continue;
      (this.gull[i] ? gulls : pigeons).add(i, (lens * m[k + 10]! * 0.3) / Math.max(0.1, Math.hypot(m[k]! - eye.x, m[k + 1]! - eye.y, m[k + 2]! - eye.z)));
      // Only on something solid: afloat there is nothing to darken.
      if (m[k + 6]! > 0.6 && m[k + 1]! > 1 && Math.abs(m[k]! - eye.x) + Math.abs(m[k + 2]! - eye.z) < 60) contact.add(m[k]!, m[k + 1]!, m[k + 2]!, m[k + 3]!, 0.08 * m[k + 10]!, 0.15 * m[k + 10]!, 0.55);
    }
    gulls.end();
    pigeons.end();
  }
}
