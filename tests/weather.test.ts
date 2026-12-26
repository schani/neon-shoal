import { type InstancedBufferAttribute, type InstancedBufferGeometry, type Mesh, Scene, StorageTexture } from 'three/webgpu';
import { float, mat4, vec3 } from 'three/tsl';
import { expect, it } from 'vitest';
import type { Engine } from '../src/engine';
import { G } from '../src/engine/globals';
import { Bursts } from '../src/engine/weather/bursts';
import { Draught, PARCELS, traffic } from '../src/engine/weather/draught';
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

it('lets a scooter tear a plume without drawing it out into a thread', () => {
  const draught = new Draught();
  const plume = { x: 0, y: 1.6, z: 0, rise: (age: number) => (age / 1.3) ** 1.36 };
  const [eye, dt] = [{ x: 5, y: 3, z: 0 }, 1 / 60];
  const parcels = (draught as unknown as { out: Float32Array }).out.subarray(PARCELS * 4, PARCELS * 8);
  G.wind.value.set(1, 0);
  for (let i = 0; i < 600; i++) draught.update(dt, eye, [plume], () => {});
  let [aside, gap, stirred] = [0, 0, 0];
  for (let i = 0; i < 180; i++) {
    traffic.movers.push({ x: 0, y: 1.6, z: (i - 60) * 8 * dt, vx: 0, vz: 8, wide: 0.4, tall: 1.7 });
    draught.update(dt, eye, [plume], () => {});
    for (let p = 0; p < PARCELS; p++) {
      const at = (n: number) => parcels[n * 4 + 1]!;
      [aside, stirred] = [Math.max(aside, at(p)), Math.max(stirred, parcels[p * 4 + 2]!)];
      if (p) gap = Math.max(gap, Math.abs(at(p) - at(p - 1)));
    }
  }
  expect(aside).toBeGreaterThan(0.3);
  expect(stirred).toBeGreaterThan(0.3);
  expect(gap).toBeLessThan(0.35);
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
