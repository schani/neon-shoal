import type { StorageTexture, Vector3 } from 'three/webgpu';
import type { Engine } from '../engine';
import type { Fog } from '../fog/fog';
import { Beam } from './beam';
import { GlowPoints } from './glow';
import { Grass, GrassPatch } from './grass';
import { Halo } from './halo';
import { KoiSwarm } from './koi';
import { Pools } from './pools';
import { Whale } from './whale';

export type { Beam, GrassPatch, Halo, KoiSwarm, Whale };
export { GLOW_MODES, type GlowMode, type GlowPoint } from './glow';
export { Grass } from './grass';
export type { Pool } from './pools';
export type { WhalePose } from './whale';

/** Workshop for everything made of light, water or grass that a set-piece needs. */
export class HoloKit {
  readonly koi: KoiSwarm;
  readonly glow: GlowPoints;
  readonly pools: Pools;
  readonly grass: Grass;
  private readonly fog: Fog;
  private readonly noise: StorageTexture;

  constructor(engine: Engine, koiCapacity = 320) {
    const { scene, gi, sky } = engine;
    this.fog = engine.fog;
    this.noise = sky.noise;
    this.koi = new KoiSwarm(this.fog, this.noise, koiCapacity);
    this.glow = new GlowPoints(this.fog);
    this.pools = new Pools(scene, this.fog, gi, this.noise);
    this.grass = new Grass(gi, this.noise);
    scene.add(this.koi.mesh, this.glow.mesh);
  }

  whale(length: number, hue: number, hue2: number): Whale {
    return new Whale(this.fog, this.noise, length, hue, hue2);
  }

  halo(radius: number, hue: number, hue2: number): Halo {
    return new Halo(this.fog, this.noise, radius, hue, hue2);
  }

  beam(length: number, color: number): Beam {
    return new Beam(this.fog, this.noise, length, color);
  }

  lawn(tufts: Float32Array, looks: Float32Array, centre: Vector3, radius: number): GrassPatch {
    return new GrassPatch(this.grass.material, tufts, looks, centre, radius);
  }
}
