import type { PerspectiveCamera, Scene } from 'three/webgpu';
import type { RadianceVolume } from '../gi/radianceVolume';
import type { Sky } from '../sky/sky';
import { type BurstKind, Bursts } from './bursts';
import { Lightning } from './lightning';
import { Rain } from './rain';
import type { Roofs } from './roofs';
import { Vents } from './vents';

export interface Vent {
  kind: 'steam' | 'mist' | 'smoke' | 'flame' | 'sparks' | 'spores';
  x: number;
  y: number;
  z: number;
  size: number;
  color: number;
}

/** Rain, splashes, steam, embers and lightning. */
export class WeatherFx {
  private readonly rain: Rain;
  private readonly bursts: Bursts;
  private readonly vents: Vents;
  private readonly lightning: Lightning;

  constructor(
    scene: Scene,
    gi: RadianceVolume,
    sky: Sky,
    private readonly roofs: Roofs,
  ) {
    this.rain = new Rain(scene, gi, sky.noise, this.roofs);
    this.bursts = new Bursts(scene, gi, sky.noise, this.roofs);
    this.vents = new Vents(scene, gi, sky.noise);
    this.lightning = new Lightning(scene);
  }

  /** Highest surface seen from above, one byte per texel over the square [-144, 144]²: metres = byte * step + base, 0 = open sea. */
  setRoofs(bytes: Uint8Array, size: number, step: number, base: number): void {
    this.roofs.set(bytes, size, step, base);
  }

  update(dt: number, camera: PerspectiveCamera): void {
    this.rain.update(dt, camera);
    this.bursts.update();
    this.lightning.update();
  }

  /** Particle burst at a world position. */
  burst(kind: BurstKind, x: number, y: number, z: number, color: number): void {
    this.bursts.emit(kind, x, y, z, color);
  }

  /** Continuous sources such as vents, chimneys and food stalls. Replaces the previous set. */
  setVents(vents: readonly Vent[]): void {
    this.vents.set(vents);
  }
}
