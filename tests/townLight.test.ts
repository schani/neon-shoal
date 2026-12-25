import { expect, it } from 'vitest';
import type { Emitter } from '../src/engine/geometry/meshWriter';
import { sumLamps } from '../src/engine/gi/townLight';

const lamp = (x: number, z: number, o: Partial<Emitter> = {}): Emitter => ({ x, y: 5, z, r: 13, g: 9, b: 7, mode: 1, ...o });
/** `n` lamps spread evenly over a round town with so many square metres to each. */
const town = (n: number, room: number, x = 0) => Array.from({ length: n }, (_, i) => lamp(x + Math.sqrt((i * room) / Math.PI) * Math.cos(i * 2.4), Math.sqrt((i * room) / Math.PI) * Math.sin(i * 2.4)));

it('has no light and no haze without lamps, or with lamps that are off', () => {
  for (const none of [[], [lamp(3, 4, { r: 0, g: 0, b: 0 })]]) {
    const { light, middle, reach, share } = sumLamps(none);
    expect([...light, ...middle, share]).toEqual([0, 0, 0, 0, 0, 0]);
    expect(reach).toBeGreaterThan(0);
  }
});

it('stays faint over the first houses and fills up with the city', () => {
  const shares = [4, 13, 22, 57, 3000].map((n) => sumLamps(town(n, 8)).share);
  expect(shares).toEqual([...shares].sort((a, b) => a - b));
  expect(shares[0]).toBeLessThan(0.05);
  expect(shares[1]).toBeLessThan(0.12);
  expect(shares[2]).toBeLessThan(0.2);
  expect(shares[4]).toBeGreaterThan(0.95);
});

it('is fainter over scattered towers than over a dense town of as many lamps', () => {
  const ring = Array.from({ length: 180 }, (_, i) => lamp(72 * Math.cos(i), 72 * Math.sin(i)));
  expect(sumLamps(ring).share).toBeLessThan(sumLamps(town(180, 8)).share / 4);
});

it('lies over the lamps, as wide as they do, whatever their number', () => {
  const [near, far] = [sumLamps(town(400, 8)), sumLamps(town(400, 8, 60))];
  expect(far.middle[0] - near.middle[0]).toBeCloseTo(60);
  expect(far.reach).toBeCloseTo(near.reach);
  expect(sumLamps(town(1600, 8)).reach).toBeGreaterThan(near.reach * 1.5);
  expect(sumLamps([lamp(60, -20)])).toMatchObject({ middle: [60, -20], reach: 15 });
});

it('takes the colour of the lamps', () => {
  const { light } = sumLamps([lamp(0, 0, { r: 30, g: 0, b: 0 }), lamp(1, 0, { r: 0, g: 0, b: 10 })]);
  expect(light[0] / light[2]).toBeCloseTo(3);
  expect(light[1]).toBe(0);
});
