import { type InstancedBufferAttribute, type InstancedBufferGeometry, type Mesh, Scene, StorageTexture } from 'three/webgpu';
import { float, mat4, vec3 } from 'three/tsl';
import { expect, it } from 'vitest';
import type { Engine } from '../src/engine';
import { Bursts } from '../src/engine/weather/bursts';
import { Plumes } from '../src/engine/weather/plumes';
import { Roofs } from '../src/engine/weather/roofs';
import type { WeatherFx } from '../src/engine/weather/weather';
import { createGrid, packRoom, Town } from '../src/model';
import { Site } from '../src/scene/site';

const gi = { irradiance: () => vec3(0), inscatter: () => vec3(0), sunVisibility: () => float(1), lamps: { air: () => vec3(0), cloud: () => (mat4 as (...n: number[]) => unknown)(...Array<number>(16).fill(0)) } } as never;
const noise = new StorageTexture(4, 4);
const attribute = (scene: Scene, mesh: string, name: string) => ((scene.getObjectByName(mesh) as Mesh).geometry as InstancedBufferGeometry).getAttribute(name) as InstancedBufferAttribute;

it('leaves the steam of a vent alone when another one is built', () => {
  const plumes = new Plumes(new Scene(), gi);
  const { scene } = plumes.soft;
  const town = Array.from({ length: 50 }, (_, i) => ({ kind: 'steam' as const, x: i * 3, y: 4, z: i % 7, size: 1, color: 0xffffff }));
  const seeds = () => {
    const [place, look] = [attribute(scene, 'plumes', 'place'), attribute(scene, 'plumes', 'look')];
    return town.map((v) => look.getW(Array.from({ length: place.count }, (_, i) => i).find((i) => look.getW(i) && place.getX(i) === v.x)!));
  };
  plumes.set(town);
  const before = seeds();
  expect(new Set(before).size).toBe(town.length);
  plumes.set([{ ...town[0]!, x: -5 }, ...town]);
  expect(seeds()).toEqual(before);
});

it('splashes at every platform of a large stroke', () => {
  const scene = new Scene();
  const bursts = new Bursts(scene, gi, noise, new Roofs({} as never, scene));
  const weather: Pick<WeatherFx, 'burst' | 'tumble'> = { burst: (kind, x, y, z, color, delay = 0, yaw = 0, share = 1) => bursts.emit(kind, x, y, z, color, delay, yaw, share), tumble: () => {} };
  const town = new Town(createGrid());
  const { centers } = town.grid;
  const site = new Site({ weather } as unknown as Engine, town);
  const cells = Array.from({ length: 30 }, (_, i) => i * 40);
  site.work(cells.map((cell) => ({ cell, level: 0, from: 0, to: packRoom(0, 0) })), () => 0);
  const launch = attribute(scene, 'bursts', 'launch');
  const near = cells.map((c) => Array.from({ length: launch.count }, (_, i) => i).filter((i) => Math.hypot(launch.getX(i) - centers[c * 2]!, launch.getZ(i) - centers[c * 2 + 1]!) < 5).length);
  expect(Math.min(...near)).toBeGreaterThan(50);
});
