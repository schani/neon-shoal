import { describe, expect, it } from 'vitest';
import { Saloon } from '../src/scene/life/saloon';

describe('the saloons of a ferry', () => {
  it.each([0.37, 0.11, 0.82])('seat people apart, inside the walls (%f)', (seed) => {
    const saloon = new Saloon(seed);
    saloon.carry((x, y, z) => ({ x, y, z }), 0);
    const { seats } = saloon;
    expect(seats.length).toBeGreaterThan(24);
    expect(seats.length).toBeLessThan(50);
    for (const s of seats) {
      expect(Math.abs(s.x)).toBeLessThan(3);
      expect(Math.abs(s.z)).toBeLessThan(9.5);
      for (const o of seats) if (o !== s && Math.abs(o.y - s.y) < 1) expect(Math.hypot(o.x - s.x, o.z - s.z)).toBeGreaterThan(0.55);
    }
  });
});
