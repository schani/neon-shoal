import type { Mesh, StorageTexture, Vector3, WebGPURenderer } from 'three/webgpu';
import type { Engine } from '../engine';
import type { Fog } from '../fog/fog';
import { Beam } from './beam';
import { Figure } from './figure';
import { GlowPoints } from './glow';
import { Grass, GrassPatch } from './grass';
import { KoiSwarm } from './koi';
import { Pools } from './pools';
import { Whale } from './whale';

export type { Beam, Figure, GrassPatch, KoiSwarm, Whale };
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
  private readonly renderer: WebGPURenderer;
  private readonly fog: Fog;
  private readonly noise: StorageTexture;

  constructor(engine: Engine, koiCapacity = 48) {
    const { scene, gi, sky } = engine;
    this.renderer = gi.renderer;
    this.fog = engine.fog;
    this.noise = sky.noise;
    this.koi = new KoiSwarm(this.fog, this.noise, koiCapacity);
    this.glow = new GlowPoints(this.fog);
    this.pools = new Pools(scene, this.fog, gi, this.noise);
    this.grass = new Grass(gi, this.noise);
    scene.add(this.koi.mesh, this.glow.mesh);
  }

  whale(length: number, hue: number): Whale {
    return new Whale(this.fog, this.noise, length, hue);
  }

  figure(height: number, hue: number, ready: (mesh: Mesh) => void): Figure {
    return new Figure(this.renderer, this.fog, this.noise, height, hue, ready);
  }

  beam(length: number, color: number): Beam {
    return new Beam(this.fog, this.noise, length, color);
  }

  lawn(tufts: Float32Array, looks: Float32Array, centre: Vector3, radius: number): GrassPatch {
    return new GrassPatch(this.grass.material, tufts, looks, centre, radius);
  }
}
