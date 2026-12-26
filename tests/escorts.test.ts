import { Matrix4 } from 'three/webgpu';
import { expect, it } from 'vitest';
import type { Engine } from '../src/engine';
import { Escorts } from '../src/scene/life/escorts';

it('small drones follow whoever walks near, keep over their head, and leave once they are gone', () => {
  const fleet = { crafts: [] as { matrix: Matrix4; presence: number }[], add: () => (fleet.crafts.push({ matrix: new Matrix4(), presence: 0, seed: 0.3 } as never), fleet.crafts.at(-1)), remove: (v: never) => fleet.crafts.splice(fleet.crafts.indexOf(v), 1) };
  const escorts = new Escorts({ fleet, camera: { position: { x: 0, y: 1.7, z: 0 } } } as unknown as Engine);
  const n = 40;
  const row = (of: (i: number) => number) => Float32Array.from({ length: n }, (_, i) => of(i));
  const walkers = { high: n, x: row((i) => 12 + (i % 8) * 2), y: row(() => 0), z: row((i) => (i >> 3) * 2), speed: row(() => 1.3), open: row(() => 0), talk: row(() => 0) };
  let gone = false;
  const run = (seconds: number): void => {
    for (let t = 0; t < seconds; t += 1 / 60) {
      for (let i = 0; i < n; i++) walkers.z[i]! += 1.3 / 60 * (i % 2 ? 1 : -1);
      escorts.update(1 / 60, 4, { walkers, present: () => !gone });
    }
  };
  run(12);
  expect(fleet.crafts.length).toBe(4);
  for (const { matrix: { elements: e }, presence } of fleet.crafts) {
    expect(presence).toBe(1);
    const near = Math.min(...Array.from(walkers.x, (x, i) => Math.hypot(x - e[12]!, walkers.z[i]! - e[14]!)));
    expect(near).toBeLessThan(1.3);
    expect(e[13]).toBeGreaterThan(1.9);
    expect(e[13]).toBeLessThan(2.3);
  }
  gone = true;
  run(3);
  expect(fleet.crafts.length).toBe(0);
});
