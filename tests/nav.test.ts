import { describe, expect, it } from 'vitest';
import {
  blocked,
  buildNav,
  createGrid,
  DECK_Y,
  doors,
  groundAt,
  levelTop,
  nodeId,
  slide,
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

  it('keeps to one side of two houses that touch at a corner', () => {
    const { quads, verts, vertCells } = grid;
    for (const v of [0, 1, 2, 3].map((k) => quads[home * 4 + k]!)) {
      const round = vertCells[v]!;
      const other = round.find((c) => c !== home && ![0, 1, 2, 3].some((k) => grid.neighbors[home * 4 + k] === c));
      if (other === undefined) continue;
      const t = plaza(25, 1);
      t.apply([{ cell: other, level: 1, to: 1 }]);
      const [vx, vz] = [verts[v * 2]!, verts[v * 2 + 1]!];
      for (let a = 0; a < 6.28; a += 0.05) {
        let [x, z] = [vx + Math.sin(a) * 5, vz + Math.cos(a) * 5];
        if (blocked(t, x, z, DECK_Y)) continue;
        for (let s = 0; s < 260; s++) {
          const to = slide(t, x, z, DECK_Y, 0.36, -Math.sin(a) * 0.02, -Math.cos(a) * 0.02);
          if (s > 20) expect(Math.hypot(to.x - x, to.z - z)).toBeLessThan(0.1);
          ({ x, z } = to);
        }
      }
    }
  });

  it('lets you walk off the quay and over a low roof', () => {
    const t = plaza(6, 1);
    const off = slide(t, 0, 0, levelTop(1), 0.3, 30, 0);
    expect(off.x).toBeCloseTo(30, 4);
    expect(off.hit).toBe(false);
  });
});

describe('graph', () => {
  it('goes around a building, not through it, and keeps its roof apart', () => {
    const t = plaza(16, 2);
    const nav = buildNav(t);
    const beside = [0, 1, 2, 3].map((k) => nodeId(grid.neighbors[home * 4 + k]!, 0));
    expect(new Set(beside.map((n) => nav.region[n])).size).toBe(1);
    for (const n of beside) expect([...nav.links.subarray(n * 4, n * 4 + 4)]).not.toContain(nodeId(home, 0));
    expect(nav.region[nodeId(home, 0)]).toBe(-1);
    expect(nav.region[nodeId(home, 2)]).not.toBe(nav.region[beside[0]!]);
  });

  it('has doors with room to stand in front of', () => {
    const t = plaza(16, 4);
    expect(doors(t, home).length).toBeGreaterThan(0);
    expect(doors(t, home).every((d) => !blocked(t, d.x, d.z, d.y))).toBe(true);
  });
});
