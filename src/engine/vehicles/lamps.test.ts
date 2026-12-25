import { Matrix4 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import type { Light } from '../lights/light';
import type { Lamp } from './assets';
import type { Vehicle } from './fleet';
import { paired, seenFrom, strobesAt, throwLight } from './lamps';

const car: Vehicle = { model: 'police', matrix: new Matrix4().makeRotationY(Math.PI / 2).setPosition(10, 5, 0), paint: [0, 0, 0], paint2: [0, 0, 0], glow: [0.4, 0.6, 1], seed: 0, dirt: 0, presence: 1, lamps: 1, brake: 0, signal: 0, thrust: 0, cabin: 0, spin: 0, gear: 0, alarm: 1 };
const lamps: Lamp[] = [
  { kind: 'head', at: [0.7, 0.6, 2.4], dir: [0, 0, 1], r: 0.1 },
  { kind: 'head', at: [-0.7, 0.6, 2.4], dir: [0, 0, 1], r: 0.1 },
];

describe('vehicle lamps', () => {
  it('throws a pair of headlights as one light, straight ahead', () => {
    const lights: Light[] = [];
    throwLight(car, paired(lamps), 20, 0, 1, lights, []);
    expect(lights).toHaveLength(1);
    const [l] = lights as [Light];
    expect(l.x).toBeCloseTo(12.52);
    expect(l.y).toBeCloseTo(5.6);
    expect(l.z).toBeCloseTo(0);
    expect(l.dir[0]).toBeCloseTo(1);
  });

  it('dazzles from ahead, not from behind', () => {
    const out = { x: 0, y: 0, z: 0, r: 0, g: 0, b: 0 };
    expect(seenFrom(car, lamps[0]!, [200, 5, 0], 0, out)).toBe(true);
    const ahead = out.r;
    seenFrom(car, lamps[0]!, [13, 5, 60], 0, out);
    expect(out.r).toBeLessThan(ahead / 20);
    expect(seenFrom(car, lamps[0]!, [-200, 5, 0], 0, out)).toBe(false);
  });

  it('strobes left and right in turn', () => {
    for (let t = 0; t < 5; t += 0.01) {
      const [left, right] = strobesAt(t, 0);
      expect(Math.min(left, right)).toBeLessThan(0.05);
    }
  });
});
