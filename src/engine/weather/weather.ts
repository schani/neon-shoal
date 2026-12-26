import type { PerspectiveCamera, Scene } from 'three/webgpu';
import type { RadianceVolume } from '../gi/radianceVolume';
import type { Sky } from '../sky/sky';
import { type BurstKind, Bursts } from './bursts';
import { Debris, type Loose } from './debris';
import { Fires } from './fires';
import { Lightning } from './lightning';
import { Plumes } from './plumes';
import { Rain, SHOWERS } from './rain';
import type { Roofs } from './roofs';
import { Splashes } from './splashes';

export interface Vent {
  kind: 'steam' | 'mist' | 'smoke' | 'flame' | 'sparks';
  x: number;
  y: number;
  z: number;
  size: number;
  color: number;
}

/** Rain, splashes, steam, embers and lightning. */
export class WeatherFx {
  private readonly rain: Rain;
  private readonly splashes: Splashes;
  private readonly bursts: Bursts;
  private readonly debris: Debris;
  private readonly fires: Fires;
  readonly plumes: Plumes;
  private readonly lightning: Lightning;

  constructor(
    scene: Scene,
    gi: RadianceVolume,
    sky: Sky,
    private readonly roofs: Roofs,
  ) {
    this.rain = new Rain(scene, gi, sky.noise, this.roofs);
    this.splashes = new Splashes(scene, this.roofs);
    this.bursts = new Bursts(scene, gi, sky.noise, this.roofs);
    this.debris = new Debris(scene, gi, this.roofs);
    this.fires = new Fires(scene, sky.noise);
    this.plumes = new Plumes(scene, gi);
    this.lightning = new Lightning(scene);
  }

  /** Highest surface seen from above, one byte per texel over the square [-144, 144]²: metres = byte * step + base, 0 = open sea. */
  setRoofs(bytes: Uint8Array, size: number, step: number, base: number): void {
    this.roofs.set(bytes, size, step, base);
  }

  update(dt: number, camera: PerspectiveCamera): void {
    this.roofs.follow(dt, camera);
    this.rain.update(dt, camera);
    this.splashes.update(camera);
    this.bursts.update();
    this.debris.update();
    this.lightning.update();
    this.plumes.update(dt, camera);
  }

  /** Rain for exposure `n` of a still. */
  shower(n: number): void {
    this.rain.shower(n % SHOWERS);
  }

  /** Particle burst at a world position, `delay` seconds from now. Smoke is breathed out towards `yaw`. Of many at once each takes a `share`. */
  burst(kind: BurstKind, x: number, y: number, z: number, color: number, delay = 0, yaw = 0, share = 1): void {
    this.bursts.emit(kind, x, y, z, color, delay, yaw, share);
  }

  /** Tubes and rubble coming down. */
  tumble(all: readonly Loose[]): void {
    this.debris.add(all);
  }

  /** Continuous sources such as vents, chimneys and food stalls. Replaces the previous set. */
  setVents(vents: readonly Vent[]): void {
    this.fires.set(vents);
    this.plumes.set(vents);
  }
}
