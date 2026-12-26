import { describe, expect, it } from 'vitest';
import { createGrid, nodeCell, nodeId, packRoom, Town } from '../src/model';
import { Ground } from '../src/scene/architecture/streetPlan';
import { pastimes, rail } from '../src/scene/life/leisure';
import { World } from '../src/scene/life/world';

const town = new Town(createGrid());
const { grid } = town;
const middle = grid.cellAt(0, 0);
const decks = [0, 1, 2, 3].map((k) => town.neighbor(middle, k));
town.apply([...[middle, ...decks].map((cell) => ({ cell, level: 0, to: packRoom(0, 0) })), { cell: middle, level: 1, to: packRoom(0, 0) }]);
const world = new World(town, new Ground(town, () => false));
const at = (cell: number) => ({ x: grid.centers[cell * 2]!, y: 1.6, z: grid.centers[cell * 2 + 1]! });
const street = [
  { kind: 'door', ...at(decks[0]!), dx: 1, dz: 0, part: 0 },
  { kind: 'seat', ...at(decks[1]!), dx: 0, dz: 1, part: 0 },
  { kind: 'lamp', ...at(decks[0]!), dx: 0, dz: 1, part: 0 },
];
world.rebuild([], { street, places: [], fields: { glow: new Float32Array(town.rooms.length) }, flat: () => true } as never);

describe('pastimes', () => {
  const home = nodeId(decks[0]!, 0);
  const all = pastimes(world, home);

  it('offers a doorway and a smoke by the water', () => {
    expect(all.filter((p) => p.doing === 'idle')).toHaveLength(1);
    const smokes = all.filter((p) => p.doing === 'smoke');
    expect(smokes.length).toBeGreaterThan(0);
    for (const s of smokes) {
      const off = (d: number) => grid.cellAt(s.x + Math.sin(s.face) * d, s.z + Math.cos(s.face) * d);
      expect(off(0)).toBe(nodeCell(s.node));
      expect(town.has(off(1.2), 0)).toBe(false);
    }
  });

  it('offers only what can be walked to', () => {
    for (const p of all) expect(p.node === home || world.route(home, p.node).length > 0).toBe(true);
  });

  it('knows how far the light is', () => {
    expect(all.find((p) => p.doing === 'idle')!.dark).toBeLessThan(1);
    expect(Math.max(...all.map((p) => p.dark))).toBeGreaterThan(1);
  });

  it('leaves taken chairs alone', () => {
    const own = nodeId(decks[1]!, 0);
    const seat = pastimes(world, own).find((p) => p.spot)!.spot!;
    seat.taken = true;
    expect(pastimes(world, own).some((p) => p.spot)).toBe(false);
  });

  it('has no rail between two decks', () => {
    for (const c of decks) for (let k = 0; k < 4; k++) if (town.has(town.neighbor(c, k), 0)) expect(rail(world, c, k)).toBeNull();
  });
});
