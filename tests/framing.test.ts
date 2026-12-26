import { PerspectiveCamera, Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { across, framing, glimpse, heading, portrait } from '../src/game/framing';
import { createGrid, demoTown, levelTop, Town } from '../src/model';
import { OrbitRig } from '../src/scene/rig/orbitRig';

const grid = createGrid();
const load = (name: Parameters<typeof demoTown>[1]): Town => {
  const town = new Town(grid);
  town.load(demoTown(grid, name));
  return town;
};
/** Metres across the picture, see OrbitRig. */
const width = (distance: number): number => 2 * distance * Math.tan((17.5 * Math.PI) / 180) * (16 / 9);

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
    expect(across(small, 0.7)).toBeLessThan(width(framing(small, 16 / 9, 0.7).distance));
    for (const name of ['title', 'metropolis'] as const) {
      const town = load(name);
      expect(across(town, 0.7)).toBeGreaterThan(1.3 * width(framing(town, 16 / 9, 0.7).distance));
    }
  });

  it('keeps the first streets above the palette and under the upper edge, from any side', () => {
    for (const [length, floors] of [[1, 1], [5, 3], [7, 6]] as const)
      for (const yaw of [0, 0.7, 1.6, 2.5]) {
        const town = new Town(grid);
        const cells = new Set(Array.from({ length: length * 6 }, (_, i) => grid.cellAt((Math.floor(i / 3) - length) * 3, ((i % 3) - 1) * 6)));
        town.apply([...cells].flatMap((cell) => Array.from({ length: floors + 1 }, (_, level) => ({ cell, level, to: 1 }))));
        const { x, y, z, distance, pitch } = framing(town, 16 / 9, yaw);
        const rig = new OrbitRig(town);
        rig.target.set(x, y, z);
        Object.assign(rig, { yaw, pitch, distance });
        rig.snap();
        const eye = new PerspectiveCamera(rig.pose.fov, 16 / 9);
        eye.position.copy(rig.pose.position);
        eye.quaternion.copy(rig.pose.rotation);
        eye.updateMatrixWorld();
        for (const cell of cells)
          for (const h of [0, levelTop(floors)]) {
            const p = new Vector3(grid.centers[cell * 2]!, h, grid.centers[cell * 2 + 1]!).project(eye);
            expect(p.y).toBeGreaterThan(-0.62);
            expect(p.y).toBeLessThan(1);
          }
      }
  });

  it('stays with the houses when a platform is laid far out', () => {
    const town = load('first');
    const near = framing(town, 16 / 9, 0.7);
    town.apply([{ cell: grid.cellAt(-90, -60), level: 0, to: 1 }]);
    const far = framing(town, 16 / 9, 0.7);
    expect(Math.hypot(far.x - near.x, far.z - near.z)).toBeLessThan(near.distance * 0.4);
  });

  it('steps aside when a tower hides the street, and only then', () => {
    const town = new Town(grid);
    const home = 0.7;
    // `along`: metres towards the camera, `aside` to its right.
    const cell = (along: number, aside: number) => grid.cellAt(Math.sin(home) * along + Math.cos(home) * aside, Math.cos(home) * along - Math.sin(home) * aside);
    const raise = (cells: readonly number[], floors: number) => town.apply([...new Set(cells)].flatMap((c) => Array.from({ length: floors + 1 }, (_, level) => ({ cell: c, level, to: 1 }))));
    raise([-9, -3, 3].flatMap((aside) => [-6, 0].map((along) => cell(along, aside))), 0);
    raise([-9, -3, 3].map((aside) => cell(-12, aside)), 2);
    expect(heading(town, home, home)).toBe(home);
    raise([cell(9, -3)], 6);
    const aside = heading(town, home, home);
    expect(Math.abs(aside - home)).toBeGreaterThan(0.15);
    expect(Math.abs(aside - home)).toBeLessThan((20 * Math.PI) / 180);
    expect(heading(town, aside, home)).toBe(aside);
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
