import { describe, expect, it } from 'vitest';
import { partSeed, wakeAt } from '../src/engine/materials/partAnim';
import { createGrid, demoTown, findFormations, Town } from '../src/model';

describe('new rooms', () => {
  it('stay dark while they rise, and burn steadily soon after', () => {
    for (let part = 0; part < 500; part++) {
      const seed = partSeed(part);
      expect(seed).toBeGreaterThanOrEqual(0);
      expect(seed).toBeLessThan(1);
      expect(wakeAt(0.4, seed)).toBe(0);
      expect(wakeAt(1.6, seed)).toBe(1);
    }
  });
});

describe('the title city', () => {
  it('has a street market, a crowned roof between towers and a harbour', () => {
    const grid = createGrid();
    const town = new Town(grid);
    town.load(demoTown(grid, 'title'));
    const kinds = new Set(findFormations(town).map((f) => f.kind));
    for (const k of ['nightmarket', 'crown', 'pier', 'canyon', 'skybridge'] as const) expect(kinds).toContain(k);
  });
});
