import { Group, type Object3D, type StorageTexture, Vector3, type WebGPURenderer } from 'three/webgpu';
import type { Engine } from '../engine';
import type { Fog } from '../fog/fog';
import { Beam, BeamLight } from './beam';
import { Figure, type FigureSpec } from './figure';
import { GlowPoints } from './glow';
import { Grass, GrassPatch } from './grass';
import { KoiSwarm } from './koi';
import { Pools } from './pools';
import { Whale, WhaleSkin } from './whale';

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
  private readonly whaleSkin: WhaleSkin;
  private readonly beamLight: BeamLight;
  private readonly renderer: WebGPURenderer;
  private readonly fog: Fog;
  private readonly noise: StorageTexture;

  constructor(engine: Engine, koiCapacity = 256) {
    const { scene, gi, sky } = engine;
    this.renderer = gi.renderer;
    this.fog = engine.fog;
    this.noise = sky.noise;
    this.koi = new KoiSwarm(gi, this.noise, koiCapacity);
    this.glow = new GlowPoints(this.fog);
    this.pools = new Pools(scene, this.fog, gi, this.noise);
    this.grass = new Grass(gi, this.noise);
    this.whaleSkin = new WhaleSkin(this.fog, this.noise);
    this.beamLight = new BeamLight(this.noise);
    scene.add(this.koi.mesh, this.glow.mesh, this.unseen(engine));
  }

  /** One of everything that comes and goes, so that its shaders are compiled before the first is needed and stay for the next. */
  private unseen(engine: Engine): Object3D {
    const figure = this.figure({ height: 1, hue: 0, lenses: [[0, 0, 0]] });
    engine.await({ built: figure.built, ready: figure.painted });
    const all = new Group();
    all.add(this.whale(1, 0).mesh, this.beam(1, 0).mesh, this.lawn(new Float32Array(4), new Float32Array(3), new Vector3(), 1).mesh, figure.root, figure.air);
    all.visible = false;
    all.traverse((o) => (o.frustumCulled = false));
    return all;
  }

  whale(length: number, hue: number): Whale {
    return new Whale(this.whaleSkin, length, hue);
  }

  figure(spec: FigureSpec): Figure {
    return new Figure(this.renderer, this.fog, this.noise, spec);
  }

  beam(length: number, color: number): Beam {
    return new Beam(this.beamLight, length, color);
  }

  lawn(tufts: Float32Array, looks: Float32Array, centre: Vector3, radius: number): GrassPatch {
    return new GrassPatch(this.grass.material, tufts, looks, centre, radius);
  }
}
