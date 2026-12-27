import { describe, expect, it, vi } from 'vitest';
import { MeshWriter } from '../src/engine/geometry/meshWriter';
import { createGrid, type Edit, hash, packRoom, STYLES, Town } from '../src/model';
import { Architecture } from '../src/scene/architecture/architecture';
import type { WallCtx } from '../src/scene/architecture/context';
import { GREENHOUSE, greenhouse } from '../src/scene/architecture/parts/canopy/greenhouses';
import type { Look } from '../src/scene/architecture/parts/canopy/look';
import { type Landmark, landmarkAt } from '../src/scene/architecture/parts/common/landmarks';
import { buildingOf, climb, leadOf, spanOf, weave, zoneOf } from '../src/scene/architecture/parts/common/variety';
import { STYLE_BUILDERS } from '../src/scene/architecture/styles';
import { signature } from './signature';

const grid = createGrid();

/** Clusters of towers 8 to 15 storeys tall, colours running over a few cells as players paint them. */
function towers(style: number): { town: Town; edits: Edit[] } {
  const town = new Town(grid);
  const edits: Edit[] = [];
  for (let c = 0; c < grid.cellCount; c++) {
    const [x, z] = [grid.centers[c * 2]!, grid.centers[c * 2 + 1]!];
    if (Math.hypot(x, z) > 62) continue;
    const room = packRoom(style, Math.floor(hash(Math.round(x / 11), Math.round(z / 11), 5) * 8));
    edits.push({ cell: c, level: 0, from: 0, to: room });
    if (hash(c, 6) < 0.45) continue;
    const floors = 8 + Math.floor(hash(c, 7) * 8);
    for (let level = 1; level <= floors; level++) edits.push({ cell: c, level, from: 0, to: room });
  }
  town.apply(edits);
  return { town, edits };
}

describe('buildings', () => {
  const { town, edits } = towers(4);
  const rooms = edits.filter((e) => e.level > 0);

  it.each([6, 7, 8, 9])('that touch are never of the same of %i kinds', (n) => {
    const used = new Set<number>();
    let [twins, pairs] = [0, 0];
    for (const { cell, level } of rooms) {
      const b = buildingOf(town, cell, level);
      used.add(b.family(n));
      for (let k = 0; k < 4; k++) {
        const o = town.neighbor(cell, k);
        if (!town.has(o, level)) continue;
        const other = buildingOf(town, o, level);
        if (other.id === b.id) continue;
        pairs++;
        if (leadOf(grid, cell) !== leadOf(grid, o)) expect(other.family(n), `cells ${cell} and ${o}`).not.toBe(b.family(n));
        else if (other.family(n) === b.family(n)) twins++;
      }
    }
    // One lot in two colours: the plans differ, the kind now and then does not.
    expect(twins / pairs).toBeLessThan(0.08);
    expect(used.size).toBe(n);
  });

  it('span cells of one colour, one storey run at a time', () => {
    const cells = new Map<number, Set<number>>();
    for (const { cell, level } of rooms) {
      const b = buildingOf(town, cell, level);
      if (!cells.has(b.id)) cells.set(b.id, new Set());
      cells.get(b.id)!.add(cell);
      expect(level).toBeGreaterThanOrEqual(b.from);
      expect(level).toBeLessThanOrEqual(b.to);
    }
    const sizes = [...cells.values()].map((s) => s.size);
    expect(Math.max(...sizes)).toBeLessThanOrEqual(3);
    expect(sizes.filter((s) => s > 1).length).toBeGreaterThan(sizes.length * 0.08);
  });

  it('divide into zones without gaps, and carry whole features', () => {
    for (const { cell, level } of rooms) {
      const b = buildingOf(town, cell, level);
      const z = zoneOf(b, level);
      expect(z.from <= level && level <= z.to && z.to <= b.to).toBe(true);
      if (level < b.to && z.to > level) expect(zoneOf(b, level + 1)).toEqual(z);
      const s = spanOf(b, level, 3, 0.5, 2, 5);
      if (!s) continue;
      expect(s.to - s.from).toBeGreaterThanOrEqual(1);
      expect(level >= s.from && level <= s.to && s.to <= b.to).toBe(true);
      if (level < s.to) expect(spanOf(b, level + 1, 3, 0.5, 2, 5)).toEqual(s);
    }
  });
});

it('choices never repeat the storey below or the opening beside them', () => {
  const choices = [['a', 5], ['b', 3], ['c', 1], ['d', 1]] as const;
  for (let seed = 0; seed < 40; seed++) {
    const row = (l: number) => weave(choices, 4, l, (i, k) => hash(seed, i, k));
    for (let l = 1; l < 20; l++) {
      row(l + 1).forEach((v, i, all) => {
        expect(v).not.toBe(row(l)[i]);
        if (i) expect(v).not.toBe(all[i - 1]);
      });
      expect(climb(choices, l + 1, (k) => hash(seed, k))).not.toBe(climb(choices, l, (k) => hash(seed, k)));
    }
  }
});

describe('landmarks', () => {
  const metres = (a: number, b: number) => Math.hypot(grid.centers[a * 2]! - grid.centers[b * 2]!, grid.centers[a * 2 + 1]! - grid.centers[b * 2 + 1]!);
  const parts: Landmark[] = [{ name: 'emblem', kinds: 1 }, { name: 'logo', kinds: 10, lots: true }, { name: 'scrap', kinds: 24, apart: 60, clear: 8, slots: 2 }];

  it.each(parts)('$name: no design twice within its distance', (part) => {
    const { kinds, apart = 150, clear = 0, slots = 1, lots } = part;
    const at = Array.from({ length: grid.cellCount * slots }, (_, i) => ({ cell: Math.floor(i / slots), kind: landmarkAt(grid, Math.floor(i / slots), part, i % slots) })).filter(({ cell, kind }) => kind >= 0 && (!lots || leadOf(grid, cell) === cell));
    expect(new Set(at.map((p) => p.kind)).size).toBe(kinds);
    expect(at.length).toBeGreaterThanOrEqual(kinds * 2);
    at.forEach((p, i) => {
      for (const q of at.slice(i + 1)) if (p.cell !== q.cell || p.kind === q.kind) expect(metres(p.cell, q.cell), `cells ${p.cell} and ${q.cell}`).toBeGreaterThanOrEqual(p.kind === q.kind ? apart : clear);
    });
  });

  it('lets a building share one, and leaves no place without where all need one', () => {
    for (let c = 0; c < grid.cellCount; c++) {
      expect(landmarkAt(grid, c, parts[1]!)).toBe(landmarkAt(grid, leadOf(grid, c), parts[1]!));
      expect(landmarkAt(grid, c, { name: 'lamp', kinds: 12, apart: 40, always: true })).toBeGreaterThanOrEqual(0);
    }
  });
});

it('no two greenhouses are drawn alike, and none costs too much', () => {
  const drawn = Array.from({ length: GREENHOUSE.kinds }, (_, design) => {
    const w = new MeshWriter();
    greenhouse(w, { grown: 0.6, rnd: () => 0.5 } as unknown as Look, design, 2.2, 1.9, (n) => hash(n, design));
    const { chunks } = w.finish();
    const triangles = Object.values(chunks).reduce((sum, c) => sum + c.index.length / 3, 0);
    expect(triangles, `design ${design}`).toBeLessThan(3000);
    for (const c of Object.values(chunks)) expect([...c.position].every(Number.isFinite), `design ${design}`).toBe(true);
    return Object.values(chunks).map((c) => [...c.position].reduce((sum, x, i) => sum + x * (1 + (i % 7)), 0)).join();
  });
  expect(new Set(drawn).size).toBe(GREENHOUSE.kinds);
});

/** Every wall of a cluster of towers, by cell and edge, from the bottom up. */
function facades(style: number): Map<string, WallCtx[]> {
  const { town, edits } = towers(style);
  const builder = STYLE_BUILDERS[style]!;
  const seen = new Map<string, WallCtx[]>();
  const spy = vi.spyOn(builder, 'wall').mockImplementation((_, c) => {
    const key = `${c.cell}/${c.wall.edge}`;
    if (!seen.has(key)) seen.set(key, []);
    seen.get(key)!.push(c);
  });
  const none = () => {};
  const engine = { anim: { pop: none }, geometry: { set: () => true }, props: { set: none, expect: none }, lights: { set: none }, scene: { add: none }, city: {}, invalidateShadows: none };
  const city = new Architecture(engine as never, town);
  city.invalidate(edits);
  city.flush();
  spy.mockRestore();
  for (const list of seen.values()) list.sort((a, b) => a.level - b.level);
  return seen;
}

const planned = STYLES.filter((s) => STYLE_BUILDERS[s.id]!.layout).map((s) => ({ name: s.name, id: s.id }));

describe.each(planned)('$name towers', ({ id }) => {
  const { layout, families = 0 } = STYLE_BUILDERS[id]!;
  const walls = [...facades(id).values()];
  const look = (c: WallCtx) => signature(layout!(c), c.wall);
  // Returns beside a neighbour are too narrow to hold anything.
  const wide = walls.map((list) => list.filter((c) => c.w > 2.6 && !c.wall.walkOut)).filter((list) => list.length > 4);

  it('has at least six kinds of building', () => expect(families).toBeGreaterThanOrEqual(6));

  it('never repeats a storey on the one above', () => {
    for (const list of wide)
      for (let i = 1; i < list.length; i++) {
        const [a, b] = [list[i - 1]!, list[i]!];
        if (b.level === a.level + 1) expect(look(b), `cell ${b.cell} edge ${b.wall.edge} level ${b.level}`).not.toBe(look(a));
      }
  });

  it('gives no storey more than 35 % of a wall', () => {
    for (const list of wide) {
      const count = new Map<string, number>();
      for (const c of list) count.set(look(c), (count.get(look(c)) ?? 0) + 1);
      expect(Math.max(...count.values()) / list.length, `cell ${list[0]!.cell} edge ${list[0]!.wall.edge}`).toBeLessThanOrEqual(0.35);
    }
  });

  it('gives neighbours different fronts', () => {
    for (const list of walls)
      for (const c of list) {
        for (let k = 0; k < 4; k++) {
          const o = c.town.neighbor(c.cell, k);
          if (!c.town.has(o, c.level)) continue;
          const other = buildingOf(c.town, o, c.level);
          if (leadOf(grid, c.cell) !== leadOf(grid, o)) expect(other.family(families)).not.toBe(c.building.family(families));
        }
      }
  });
});
