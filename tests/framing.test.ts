import { describe, expect, it } from 'vitest';
import { across, framing, glimpse, portrait } from '../src/game/framing';
import { createGrid, demoTown, levelTop, Town } from '../src/model';

const grid = createGrid();
const load = (name: Parameters<typeof demoTown>[1]): Town => {
  const town = new Town(grid);
  town.load(demoTown(grid, name));
  return town;
};
/** Metres across the picture, see OrbitRig. */
const width = (distance: number, aspect = 16 / 9): number => 2 * distance * Math.tan((17.5 * Math.PI) / 180) * aspect;

describe('framing', () => {
  it('fills the title with a small town, seen from a boat over open water', () => {
    const town = load('first');
    const p = portrait(town, 16 / 9);
    expect(across(town, p.yaw) / width(p.distance)).toBeGreaterThan(0.45);
    expect(p.y + Math.sin(p.pitch) * p.distance * 1.9).toBeGreaterThan(5);
    expect(p.y + Math.sin(p.pitch) * p.distance * 1.9).toBeLessThan(10);
  });

  it('shows a few houses whole and lets a city leave the picture', () => {
    const small = load('first');
    expect(across(small, 0.7)).toBeLessThan(width(framing(small, 16 / 9).distance));
    for (const name of ['title', 'metropolis'] as const) {
      const town = load(name);
      expect(across(town, 0.7)).toBeGreaterThan(1.3 * width(framing(town, 16 / 9).distance));
    }
  });

  it('stays with the houses when a platform is laid far out', () => {
    const town = load('first');
    const near = framing(town, 16 / 9);
    town.apply([{ cell: grid.cellAt(-90, -60), level: 0, to: 1 }]);
    const far = framing(town, 16 / 9);
    expect(Math.hypot(far.x - near.x, far.z - near.z)).toBeLessThan(near.distance * 0.4);
  });

  it('finds a side from which any house can be seen', () => {
    const town = load('metropolis');
    for (let cell = 0; cell < grid.cellCount; cell += 7) {
      const top = town.top(cell);
      if (top < 1) continue;
      const { yaw, pitch } = glimpse(town, cell, top, 0.7, 90);
      const y = levelTop(top) - 1.5;
      for (let t = 4; t < 90; t += 3) {
        const c = grid.cellAt(grid.centers[cell * 2]! + Math.sin(yaw) * Math.cos(pitch) * t, grid.centers[cell * 2 + 1]! + Math.cos(yaw) * Math.cos(pitch) * t);
        if (c >= 0 && c !== cell) expect(y + Math.sin(pitch) * t).toBeGreaterThan(levelTop(town.top(c)) - 6);
      }
    }
  });
});
