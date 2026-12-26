import { Group, type Scene, type StorageTexture, Vector3, type WebGPURenderer } from 'three/webgpu';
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
export { type GlowMode, type GlowPoint } from './glow';
export { Grass } from './grass';
export type { Pool } from './pools';
export type { WhalePose } from './whale';

/** Giants that can be seen at once: one leaves while the next arrives. */
const GIANTS = 2;

/** Workshop for everything made of light, water or grass that a set-piece needs. */
export class HoloKit {
  readonly koi: KoiSwarm;
  readonly glow: GlowPoints;
  readonly pools: Pools;
  readonly grass: Grass;
  private readonly whaleSkin: WhaleSkin;
  private readonly beamLight: BeamLight;
  private readonly scene: Scene;
  private readonly renderer: WebGPURenderer;
  private readonly fog: Fog;
  private readonly noise: StorageTexture;
  private readonly idle: Figure[] = [];

  constructor(engine: Engine, koiCapacity = 256) {
    const { scene, gi, sky } = engine;
    this.scene = scene;
    this.renderer = gi.renderer;
    this.fog = engine.fog;
    this.noise = sky.noise;
    this.koi = new KoiSwarm(gi, this.noise, koiCapacity);
    this.glow = new GlowPoints(this.fog);
    this.pools = new Pools(scene, this.fog, gi, this.noise);
    this.grass = new Grass(gi, this.noise);
    this.whaleSkin = new WhaleSkin(this.fog, this.noise);
    this.beamLight = new BeamLight(this.noise);
    // One of everything that comes and goes, so that its shaders are compiled before the first is needed and stay for the next.
    const unseen = new Group();
    unseen.add(this.whale(1, 0).mesh, this.beam(1, 0).mesh, this.lawn(new Float32Array(4), new Float32Array(3), new Vector3(), 1).mesh);
    unseen.visible = false;
    unseen.traverse((o) => (o.frustumCulled = false));
    for (let i = 0; i < GIANTS; i++) {
      const figure = this.giant();
      engine.await({ built: figure.built, ready: figure.painted });
      this.idle.push(figure);
    }
    scene.add(this.koi.mesh, this.glow.mesh, unseen);
  }

  whale(length: number, hue: number): Whale {
    return new Whale(this.whaleSkin, length, hue);
  }

  figure(spec: FigureSpec): Figure {
    return (this.idle.pop() ?? this.giant()).take(spec);
  }

  private giant(): Figure {
    const figure = new Figure(this.renderer, this.fog, this.noise);
    this.scene.add(figure.root, figure.air);
    return figure;
  }

  /** Keep a giant for the next place that wants one. What leaves the scene loses its shaders. */
  retire(figure: Figure): void {
    figure.hide();
    this.idle.push(figure);
  }

  beam(length: number, color: number): Beam {
    return new Beam(this.beamLight, length, color);
  }

  lawn(tufts: Float32Array, looks: Float32Array, centre: Vector3, radius: number): GrassPatch {
    return new GrassPatch(this.grass.material, tufts, looks, centre, radius);
  }
}
