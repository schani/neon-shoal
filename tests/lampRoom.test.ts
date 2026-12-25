import { PerspectiveCamera, type WebGPURenderer } from 'three/webgpu';
import { expect, it } from 'vitest';
import type { VoxelField } from '../src/engine/gi/voxelField';
import { MAX_LIGHTS, MAX_MOVING } from '../src/engine/lights/lamps.wgsl';
import type { Light } from '../src/engine/lights/light';
import { Lights } from '../src/engine/lights/lights';

const ROOM = MAX_LIGHTS - MAX_MOVING;
const lamp = (i: number): Light => ({ kind: 'point', x: (i % 100) * 2 - 100, y: 5, z: Math.floor(i / 100) * 2 - 100, dir: [0, -1, 0], along: [1, 0, 0], r: 1, g: 1, b: 1, range: 1, angle: 1, w: 0.2, h: 1, mode: 0, shadow: 0, part: 0 });
const all = Array.from({ length: 12_600 }, (_, i) => lamp(i));
const groups = Array.from({ length: 126 }, (_, g) => all.slice(g * 100, g * 100 + 100));

function town() {
  const lights = new Lights({ compute: () => {} } as unknown as WebGPURenderer, { sees: () => true, voxels: new Uint8Array(64 ** 3 * 200) } as unknown as VoxelField);
  groups.forEach((g, i) => lights.set(`city:${i}`, g));
  const camera = new PerspectiveCamera();
  const burning = () => [...(Reflect.get(lights, 'ids') as Map<Light, number>).keys()];
  const look = (z: number, frames: number) => {
    camera.position.set(0, 10, z);
    for (let i = 0; i < frames; i++) lights.update(1 / 60, camera);
  };
  const away = (l: Light) => Math.hypot(l.x, l.y - 10, l.z - camera.position.z);
  return { lights, burning, look, away };
}

it('burns the lamps nearest to the eye when a town has more than there is room for', () => {
  const { burning, look, away } = town();
  for (const z of [150, -100]) {
    look(z, 1500);
    const on = new Set(burning());
    expect(on.size).toBe(ROOM);
    const nearest = [...all].sort((a, b) => away(a) - away(b))[Math.floor(ROOM * 0.93)]!;
    expect(all.filter((l) => away(l) < away(nearest) && !on.has(l))).toEqual([]);
    look(z, 100);
    expect(burning().filter((l) => !on.has(l))).toEqual([]);
  }
});

it('lights the others once some are gone, and forgets none', () => {
  const { lights, burning, look } = town();
  expect(burning().length).toBe(ROOM);
  expect(lights.emitters().length).toBe(all.length);
  for (let i = 0; i < 60; i++) lights.set(`city:${i}`, []);
  expect(lights.emitters().length).toBe(all.length - 6000);
  look(0, 1500);
  expect(new Set(burning())).toEqual(new Set(groups.slice(60).flat()));
});
