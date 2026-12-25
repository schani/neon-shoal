import { Color, type Scene, type StorageTexture, type WebGPURenderer } from 'three/webgpu';
import { positionWorld, uniform, vec3 } from 'three/tsl';
import { G } from '../globals';
import type { N } from '../nodes';
import { Backdrop } from './backdrop';
import { Clouds } from './clouds';
import { createNoise } from './noise';
import { skyRadiance } from './radiance';
import { SKY } from './skyState';

/** Everything above the horizon. */
export class Sky {
  readonly noise: StorageTexture;
  readonly clouds: Clouds;
  private readonly last = new Color();
  private lastHour = -1;

  constructor(renderer: WebGPURenderer, scene: Scene) {
    this.noise = createNoise(renderer);
    this.clouds = new Clouds(renderer, this.noise);
    scene.add(new Backdrop(this.noise, this.clouds).mesh);
  }

  /** Sky colour along a unit direction, without discs and clouds. Usable from any shader. */
  radiance(dir: N): N {
    return skyRadiance(dir);
  }

  /** Radiance with clouds, blurred by `level` mips. For reflections. */
  reflection(dir: N, level: N): N {
    const c: N = this.clouds.sample(dir, level);
    return skyRadiance(dir).mul(c.a.oneMinus()).add(c.rgb).add(vec3(0.5, 0.62, 1).mul(c.a.mul(G.flash).mul(0.28)));
  }

  /** Colour for the key light with cloud shadows sliding over the ground. */
  sunlight(): N {
    return (uniform as N)(G.sunColor.value).mul(this.clouds.shadow(positionWorld));
  }

  /** How built-up the world is, 0..1. Lights the cloud base. */
  setCity(amount: number): void {
    SKY.city.value = amount;
  }

  update(_dt: number): void {
    // Clouds stay lit a while after the ground has lost the sun.
    const up = Math.min(1, Math.max(0, (SKY.sunPos.value.y + 0.16) / 0.2));
    const low = 1 - Math.min(1, Math.max(0, SKY.sunPos.value.y / 0.25));
    SKY.cloudSun.value
      .copy(G.sunColor.value)
      .multiplyScalar(0.3 * (1 - low))
      .add(this.last.copy(SKY.glow.value).multiplyScalar(low * 0.85))
      .multiplyScalar(up);
    const jumped = Math.abs(G.hour.value - this.lastHour) > 0.25;
    this.lastHour = G.hour.value;
    this.clouds.update(jumped);
  }
}
