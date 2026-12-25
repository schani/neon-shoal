import { Color, type Scene, type StorageTexture, type WebGPURenderer } from 'three/webgpu';
import { positionWorld, uniform, vec3 } from 'three/tsl';
import { G } from '../globals';
import type { N } from '../nodes';
import { Backdrop } from './backdrop';
import { Clouds } from './clouds';
import { createCloudNoise, createNoise } from './noise';
import { cityGlow, skyRadiance } from './radiance';
import { SKY } from './skyState';

/** Everything above the horizon. */
export class Sky {
  readonly noise: StorageTexture;
  readonly clouds: Clouds;
  private readonly last = new Color();
  private lastHour = -1;

  constructor(renderer: WebGPURenderer, scene: Scene) {
    this.noise = createNoise(renderer);
    this.clouds = new Clouds(renderer, this.noise, createCloudNoise(renderer));
    scene.add(new Backdrop(this.noise, this.clouds).mesh);
  }

  /** Sky colour along a unit direction, without discs and clouds. Usable from any shader. */
  radiance(dir: N): N {
    return skyRadiance(dir);
  }

  /** What stands behind the far edge of the sea along a level unit direction. */
  horizon(dir: N): N {
    return skyRadiance(dir).add(cityGlow(this.noise, dir, 0));
  }

  /** Radiance with clouds and the glow of the far city, blurred by `level` mips. For reflections: the rougher the mirror, the less of a cloud's light it gathers. `streaks` 0..1: single bright districts. */
  reflection(dir: N, level: N, streaks: N): N {
    const c: N = this.clouds.sample(dir, level).toVar();
    return skyRadiance(dir).mul(c.a.oneMinus()).add(c.rgb.mul(level.mul(-0.11).add(1.1).clamp(0.4, 1))).add(cityGlow(this.noise, dir, streaks)).add(vec3(0.62, 0.72, 1).mul(this.clouds.flash(dir)).mul(c.a));
  }

  /** Colour for the key light with cloud shadows sliding over the ground. */
  sunlight(): N {
    return (uniform as N)(G.sunColor.value).mul(this.clouds.shadow(positionWorld));
  }

  /** Halve the pictures of the clouds `skip` times. */
  fit(skip: number): void {
    this.clouds.fit(skip);
  }

  /** How built-up the world is, 0..1. Lights the cloud base. */
  setCity(amount: number): void {
    SKY.city.value = amount;
  }

  update(_dt: number): void {
    // Clouds stay lit a while after the ground has lost the sun, redder the longer the light has travelled.
    const el = SKY.sunPos.value.y as number;
    const up = Math.min(1, Math.max(0, (el + 0.17) / 0.2));
    const low = 1 - Math.min(1, Math.max(0, el / 0.22));
    SKY.cloudSun.value
      .copy(G.sunColor.value)
      .multiplyScalar(0.62 * (1 - low))
      .add(this.last.copy(SKY.glow.value).multiplyScalar(low * 0.95))
      .multiplyScalar(up * up);
    const jumped = Math.abs(G.hour.value - this.lastHour) > 0.25;
    this.lastHour = G.hour.value;
    this.clouds.update(jumped);
  }
}
