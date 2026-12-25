import { describe, expect, it } from 'vitest';
import { createGrid, decodeTown, demoTown, DEMOS, encodeTown, footprint, homely, LEVELS, packRoom, pick, placement, Town, turnsOf, walls } from '../src/model';

const grid = createGrid();

describe('size', () => {
  it('fades from a hamlet to a city', () => {
    const steps = [0, 10, 40, 100, 160, 200, 900].map(homely);
    expect(steps.slice(0, 2)).toEqual([1, 1]);
    expect(steps.slice(-2)).toEqual([0, 0]);
    for (let i = 1; i < steps.length; i++) expect(steps[i]).toBeLessThanOrEqual(steps[i - 1]!);
  });
});

describe('grid', () => {
  it('is a consistent all-quad mesh', () => {
    expect(grid.cellCount).toBeGreaterThan(1500);
    for (let c = 0; c < grid.cellCount; c++) {
      let area = 0;
      for (let k = 0; k < 4; k++) {
        const a = grid.quads[c * 4 + k]! * 2;
        const b = grid.quads[c * 4 + ((k + 1) % 4)]! * 2;
        area += (grid.verts[a]! * grid.verts[b + 1]! - grid.verts[b]! * grid.verts[a + 1]!) / 2;
        const n = grid.neighbors[c * 4 + k]!;
        if (n >= 0) expect(grid.neighbors[n * 4 + grid.neighborEdges[c * 4 + k]!]).toBe(c);
      }
      expect(area).toBeGreaterThan(12);
      expect(area).toBeLessThan(70);
      expect(grid.cellAt(grid.centers[c * 2]!, grid.centers[c * 2 + 1]!)).toBe(c);
    }
  });
});

describe('town', () => {
  it('undoes and redoes batches', () => {
    const t = new Town(grid);
    t.apply([{ cell: 5, level: 0, to: 1 }, { cell: 5, level: 1, to: 2 }]);
    t.apply([{ cell: 5, level: 1, to: 0 }]);
    t.undo();
    expect(t.get(5, 1)).toBe(2);
    t.undo();
    expect(t.roomCount()).toBe(0);
    t.redo();
    expect(t.roomCount()).toBe(2);
  });

  it('round-trips every demo through the codec', () => {
    for (const d of DEMOS) {
      const rooms = demoTown(grid, d);
      expect(decodeTown(encodeTown(rooms), grid.cellCount)).toEqual(rooms);
    }
    const code = encodeTown(demoTown(grid, 'first'));
    expect(decodeTown(`${code.slice(0, 8)}x${code.slice(9)}`, grid.cellCount)).toBeNull();
    expect(decodeTown('nope', grid.cellCount)).toBeNull();
  });
});

describe('shape', () => {
  it('faces walls outwards and shares corners between joined rooms', () => {
    const t = new Town(grid);
    const c = grid.cellAt(0, 0);
    const n = grid.neighbors[c * 4]!;
    const room = packRoom(0, 0);
    t.apply([0, 1].flatMap((level) => [c, n].map((cell) => ({ cell, level, to: room }))));
    expect(walls(t, c, 1)).toHaveLength(3);
    for (const w of walls(t, c, 1)) {
      const mx = w.lx + (w.rx * w.width) / 2;
      const mz = w.lz + (w.rz * w.width) / 2;
      expect((mx - grid.centers[c * 2]!) * w.nx + (mz - grid.centers[c * 2 + 1]!) * w.nz).toBeGreaterThan(0);
    }
    const f = footprint(t, c, 1);
    const g = footprint(t, n, 1);
    const e = grid.neighborEdges[c * 4]!;
    expect(f[0]).toBeCloseTo(g[((e + 1) % 4) * 2]!, 4);
    expect(f[1]).toBeCloseTo(g[((e + 1) % 4) * 2 + 1]!, 4);
  });
});

describe('pick', () => {
  it('goes sea → deck → roof → wall', () => {
    const t = new Town(grid);
    const c = grid.cellAt(0, 0);
    const x = grid.centers[c * 2]!;
    const z = grid.centers[c * 2 + 1]!;
    for (let l = 0; l < 4; l++) {
      const p = placement(t, pick(t, x, 200, z, 0, -1, 0)!)!;
      expect(p).toEqual({ cell: c, level: l });
      t.apply([{ ...p, to: 1 }]);
    }
    const side = pick(t, x + 60, 3, z, -1, 0, 0)!;
    expect(side.level).toBe(1);
    expect(typeof side.face).toBe('number');
    expect(placement(t, side)!.cell).not.toBe(c);
    expect(LEVELS).toBe(26);
  });
});

it('no two cells within 80 m have the same turn', () => {
  const grid = createGrid();
  const turns = turnsOf(grid);
  const { centers, cellCount } = grid;
  for (let a = 0; a < cellCount; a++)
    for (let b = 0; b < a; b++)
      if (turns[a] === turns[b] && Math.hypot(centers[a * 2]! - centers[b * 2]!, centers[a * 2 + 1]! - centers[b * 2 + 1]!) < 80) expect.unreachable(`${a} ${b}`);
});
