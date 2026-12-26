import { readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LATE, MODELS, STRIDE, TIERS, unpack } from './assets';
import { cellsOf, GRIMY, PAGE } from './grime';

const DIR = 'public/assets/vehicles/';
const FILES = MODELS.flatMap((name) => TIERS.map((tier) => [`${name}.${tier}.craft`, tier === 'far' ? 2 : 0] as const));

describe('vehicle files', () => {
  it('leave every flying model its place on the page of dirt', () => {
    const cells = GRIMY.flatMap((name) => Object.values(cellsOf(name)));
    cells.forEach(([x, y, w, h], i) => {
      expect(x + w <= PAGE && y + h <= PAGE).toBe(true);
      for (const [a, b, c, d] of cells.slice(i + 1)) expect(x + w <= a || a + c <= x || y + h <= b || b + d <= y).toBe(true);
    });
  });

  it.each(FILES)('%s can be read and is whole', async (name, first) => {
    const { info, vertices, index } = await unpack(new Blob([readFileSync(DIR + name)]));
    expect(vertices.byteLength).toBe(info.vertices * STRIDE);
    expect(index.reduce((a, b) => Math.max(a, b), 0)).toBe(info.vertices - 1);
    expect(info.step > 0 && info.size.every(Number.isFinite)).toBe(true);
    expect(info.first).toBe(first);
    expect(info.levels.length).toBeGreaterThan(1);
    info.levels.forEach(({ off }, i) => expect(off).toBeGreaterThan(info.levels[i - 1]?.off ?? 0));
    for (const { solid, glass } of info.levels) {
      expect(solid[0] + solid[1] + glass[1]).toBeLessThanOrEqual(index.length);
      if (glass[1]) expect(glass[0]).toBe(solid[0] + solid[1]);
    }
    expect(info.lamps.length).toBeGreaterThan(0);
  });

  it('stay small, the ones that come first above all', () => {
    const size = (names: readonly string[]) => names.reduce((s, n) => s + statSync(DIR + n).size, 0) / 1e6;
    const soon = [...MODELS.filter((m) => !LATE.has(m)).map((m) => `${m}.far.craft`), 'art.s.webp', 'grime.s.webp'];
    expect(size(soon)).toBeLessThan(1.5);
    expect(size([...FILES.map(([n]) => n), 'art.s.webp', 'art.webp', 'grime.s.webp', 'grime.webp'])).toBeLessThan(18);
  });
});
