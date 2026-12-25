import { describe, expect, it } from 'vitest';
import { FEATURES, Governor } from './quality';

/** Seconds of play on a GPU that needs `fixed` ms plus `full` ms at full resolution, with noise and hitches. */
function play(g: Governor, fixed: number, full: number, seconds: number): { changes: number; ms: number } {
  let changes = 0;
  let ms = 0;
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < seconds * 60; i++) {
    const relief = [1, 0.8, 0.6][g.relief]!;
    ms = (fixed + full * g.scale ** 2) * relief;
    const seen = ms * (0.92 + 0.16 * random()) + (random() < 0.004 ? 30 : 0);
    if (g.update(seen, 1 / 60)) changes++;
  }
  return { changes, ms };
}

describe('Governor', () => {
  it.each([[2, 6], [3, 14], [4, 22], [5, 30], [6, 40]])('settles inside the frame at %d + %d ms', (fixed, full) => {
    const g = new Governor(FEATURES.high);
    play(g, fixed, full, 90);
    const { changes, ms } = play(g, fixed, full, 120);
    expect(ms).toBeLessThan(15);
    expect(changes).toBeLessThanOrEqual(2);
  });

  it('gives resolution back when the scene gets lighter', () => {
    const g = new Governor(FEATURES.high);
    play(g, 5, 34, 60);
    const low = g.scale;
    play(g, 2, 6, 60);
    expect(g.scale).toBeGreaterThan(low);
    expect(g.relief).toBe(0);
  });

  it('gives the features back that a passing overload has cost', () => {
    const g = new Governor(FEATURES.high);
    g.showing = true;
    play(g, 5, 40, 10);
    expect(g.relief).toBeGreaterThan(0);
    play(g, 9, 10, 40);
    expect(g.relief).toBe(0);
  });

  it('reacts to overload within two seconds', () => {
    const g = new Governor(FEATURES.high);
    play(g, 2, 8, 30);
    expect(play(g, 5, 30, 2).changes).toBeGreaterThan(0);
  });

  it('starts a small window at a finer scale', () => {
    const { high, performance } = FEATURES;
    expect(new Governor(high).scale).toBe(0.67);
    expect(new Governor(high, 2560 * 1440).scale).toBe(0.67);
    expect(new Governor(high, 1920 * 1080).scale).toBe(0.86);
    expect(new Governor(high, 1600 * 900).scale).toBe(1);
    expect(new Governor(performance, high.maxPixels).scale).toBe(performance.scales[performance.start]);
  });

  it('spends more of the frame while nobody plays, and takes it back', () => {
    const g = new Governor(FEATURES.high);
    play(g, 3, 11.5, 40);
    const playing = g.scale;
    g.showing = true;
    const { ms } = play(g, 3, 11.5, 40);
    expect(g.scale).toBeGreaterThan(playing);
    expect(ms).toBeLessThan(16.6);
    g.showing = false;
    expect(play(g, 3, 11.5, 40).ms).toBeLessThan(14.3);
  });
});
