import { describe, expect, it } from 'vitest';
import {
  blocked,
  buildNav,
  createGrid,
  DECK_Y,
  demoTown,
  doors,
  findPath,
  floorBelow,
  flowField,
  groundAt,
  levelTop,
  lift,
  liftMap,
  liftNear,
  nodeCell,
  nodeId,
  slide,
  spawnPoints,
  Town,
  walls,
} from '../src/model';

const grid = createGrid();
const home = grid.cellAt(0, 0);
const center = (c: number) => [grid.centers[c * 2]!, grid.centers[c * 2 + 1]!] as const;

/** A deck of every cell within `r`, with a building of `floors` on the middle cell. */
function plaza(r: number, floors: number): Town {
  const t = new Town(grid);
  const edits = [];
  for (let c = 0; c < grid.cellCount; c++) if (Math.hypot(...center(c)) < r) edits.push({ cell: c, level: 0, to: 1 });
  for (let l = 1; l <= floors; l++) edits.push({ cell: home, level: l, to: 1 });
  t.apply(edits);
  return t;
}

describe('surfaces', () => {
  it('finds decks, roofs and the sea under a height', () => {
    const t = plaza(20, 2);
    const [x, z] = center(home);
    expect(floorBelow(t, home, 50)).toBe(2);
    expect(floorBelow(t, home, 3)).toBe(-1);
    expect(groundAt(t, x, z, 50)).toBe(levelTop(2));
    const n = grid.neighbors[home * 4]!;
    expect(groundAt(t, ...center(n), 3)).toBe(DECK_Y);
    expect(groundAt(t, 100, 0, 3)).toBeNull();
    expect(blocked(t, x, z, DECK_Y)).toBe(true);
    expect(blocked(t, ...center(n), DECK_Y)).toBe(false);
  });

  it('treats the kerb beside a wall as deck, not roof', () => {
    const t = plaza(20, 1);
    const w = walls(t, home, 1)[0]!;
    const x = w.lx + (w.rx * w.width) / 2 + w.nx * 0.2;
    const z = w.lz + (w.rz * w.width) / 2 + w.nz * 0.2;
    expect(grid.cellAt(x, z)).toBe(home);
    expect(groundAt(t, x, z, 30)).toBe(DECK_Y);
  });
});

describe('slide', () => {
  it('never enters a building, whatever the direction', () => {
    const t = plaza(20, 3);
    const [cx, cz] = center(home);
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * Math.PI * 2;
      let x = cx + Math.cos(a) * 9;
      let z = cz + Math.sin(a) * 9;
      for (let s = 0; s < 40; s++) ({ x, z } = slide(t, x, z, DECK_Y, 0.3, -Math.cos(a) * 0.4, -Math.sin(a) * 0.4));
      expect(blocked(t, x, z, DECK_Y)).toBe(false);
      for (const w of walls(t, home, 1)) {
        const along = (x - w.lx) * w.rx + (z - w.lz) * w.rz;
        const d = (x - w.lx) * w.nx + (z - w.lz) * w.nz;
        if (along > 0 && along < w.width && d > 0) expect(d).toBeGreaterThan(0.29);
      }
    }
  });

  it('keeps the part of the motion that runs along the wall', () => {
    const t = plaza(20, 1);
    const w = walls(t, home, 1)[0]!;
    const x = w.lx + w.rx * w.width * 0.3 + w.nx * 0.35;
    const z = w.lz + w.rz * w.width * 0.3 + w.nz * 0.35;
    const p = slide(t, x, z, DECK_Y, 0.3, (w.rx - w.nx) * 0.5, (w.rz - w.nz) * 0.5);
    expect((p.x - x) * w.rx + (p.z - z) * w.rz).toBeCloseTo(0.5, 1);
    expect(p.hit).toBe(true);
  });

  it('lets you walk off the quay and over a low roof', () => {
    const t = plaza(6, 1);
    const off = slide(t, 0, 0, levelTop(1), 0.3, 30, 0);
    expect(off.x).toBeCloseTo(30, 4);
    expect(off.hit).toBe(false);
  });
});

describe('graph', () => {
  it('walks around a building, not through it', () => {
    const t = plaza(16, 2);
    const nav = buildNav(t);
    const a = grid.neighbors[home * 4]!;
    const b = grid.neighbors[home * 4 + 2]!;
    const path = findPath(nav, nodeId(a, 0), nodeId(b, 0))!;
    expect(path[0]).toBe(nodeId(a, 0));
    expect(path.at(-1)).toBe(nodeId(b, 0));
    expect(path.map(nodeCell)).not.toContain(home);
    const flow = flowField(nav, [nodeId(b, 0)]);
    expect(flow[nodeId(a, 0)]).toBe(path.length - 1);
    expect(flow[nodeId(home, 2)]).toBe(-1);
  });

  it('reaches roofs only by lift', () => {
    const t = plaza(16, 4);
    const nav = buildNav(t);
    const street = nodeId(grid.neighbors[home * 4]!, 0);
    const roof = nodeId(home, 4);
    expect(findPath(nav, street, roof)).toBeNull();
    expect(findPath(nav, street, roof, liftMap(t))?.at(-1)).toBe(roof);
    const l = lift(t, home)!;
    expect(l.y).toBe(levelTop(4));
    expect(liftNear(t, l.from.x, DECK_Y, l.from.z)?.up).toBe(true);
    expect(liftNear(t, l.x, l.y, l.z)?.up).toBe(false);
    expect(doors(t, home).every((d) => !blocked(t, d.x, d.z, d.y))).toBe(true);
  });

  it('has no lift in a hanging room', () => {
    const t = plaza(16, 0);
    t.apply([{ cell: home, level: 3, to: 1 }]);
    expect(lift(t, home)).toBeNull();
  });
});

describe('spawn points', () => {
  it('stand on open ground in every demo with land', () => {
    for (const name of ['first', 'styles', 'metropolis', 'formations'] as const) {
      const t = new Town(grid);
      t.load(demoTown(grid, name));
      const points = spawnPoints(t);
      expect(points.length).toBeGreaterThan(0);
      for (const p of points) {
        expect(blocked(t, p.x, p.z, p.y)).toBe(false);
        expect(groundAt(t, p.x, p.z, p.y)).toBe(p.y);
      }
    }
    expect(spawnPoints(new Town(grid))).toEqual([]);
  });
});
