import { Vector3 } from 'three/webgpu';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { Vehicle } from '../src/engine';
import type { Track } from '../src/scene/life/fairway';
import { HULLS } from '../src/scene/life/hulls';
import { Rock } from '../src/scene/life/seaway';
import { type Pose, Ship } from '../src/scene/life/ship';
import { grid, room, Sim } from './sim';

vi.setConfig({ testTimeout: 240_000, hookTimeout: 240_000 });

interface Moored {
  craft: Vehicle;
  hull: string;
  berth: number | null;
}
/** Metres from the middle of a hull to its ends. */
const HALF: Record<string, number> = { sampan: 3.6, waterTaxi: 4.4 };

describe('what is tied up along the quays', () => {
  let sim: Sim;
  let moored: Moored[];
  const keel = (b: Moored) => [-1, -0.5, 0, 0.5, 1].map((k) => new Vector3(0, 0, HALF[b.hull]! * k).applyMatrix4(b.craft.matrix));
  beforeAll(() => {
    sim = new Sim(4);
    // An island with inlets on every side.
    const cells = [...Array(grid.cellCount).keys()].filter((c) => {
      const [x, z] = [grid.centers[c * 2]!, grid.centers[c * 2 + 1]!];
      return Math.hypot(x, z) < 52 && Math.sin(x * 0.17) * Math.sin(z * 0.17) < 0.35;
    });
    sim.edit(cells.flatMap((cell, i) => [0, 1, 2].slice(0, i % 5 ? 1 : 3).map((level) => ({ cell, level, to: room }))));
    sim.run(1);
    moored = (sim.life as unknown as { boats: { boats: Moored[] } }).boats.boats.filter((b) => b.berth !== null);
  });

  it('is there', () => expect(moored.length).toBeGreaterThan(10));
  it('lies in the water', () => {
    for (const b of moored) for (const { x, z } of keel(b)) expect(sim.town.top(Math.max(0, grid.cellAt(x, z))), `${b.craft.model} at ${x}, ${z}`).toBeLessThan(0);
  });
  it('is clear of what lies beside it', () => {
    moored.forEach((a, i) => moored.slice(i + 1).forEach((b) => {
      const d = Math.min(...keel(a).flatMap((p) => keel(b).map((q) => p.distanceTo(q))));
      expect(d, `${a.craft.model} and ${b.craft.model}`).toBeGreaterThan(2);
    }));
  });
  it('is clear of the rocks', () => {
    const rocks = sim.architecture.anchors('rocks');
    expect(rocks.length).toBeGreaterThan(0);
    for (const b of moored) for (const p of keel(b)) for (const r of rocks) expect(Math.hypot(r.x - p.x, r.z - p.z)).toBeGreaterThan(2.5);
  });
  it('is of every kind', () => expect(new Set(moored.map((b) => b.craft.model))).toEqual(new Set(['sampan', 'tourSampan', 'freightSampan', 'kitchenSampan', 'waterTaxi'])));
});

it('leaves room at some of its steps for those who call, and lets them come along the quay', () => {
  const sim = new Sim(4);
  sim.edit([...Array(grid.cellCount).keys()].filter((c) => Math.hypot(grid.centers[c * 2]!, grid.centers[c * 2 + 1]!) < 45).map((cell) => ({ cell, level: 0, to: room })));
  sim.run(1);
  const { boats } = sim.life as unknown as { boats: { planning: unknown; rounds: ({ track: Track; call: { s: number; lie: Pose } | null } | null)[]; update(dt: number): void } };
  for (let i = 0; i < 2000 && boats.planning; i++) boats.update(1 / 30);
  const calls = boats.rounds.flatMap((r) => (r?.call ? [{ way: r.track.yaw(r.call.s), berth: r.call.lie.yaw }] : []));
  expect(calls.length).toBeGreaterThan(0);
  for (const { way, berth } of calls) expect(Math.cos(way - berth)).toBeGreaterThan(0.75);
});

it('rocks unevenly, slowly, and each hull in its own time', () => {
  const rolls = [0.11, 0.37, 0.62, 0.9].map((seed) => {
    const [rock, ship] = [new Rock(HULLS.sampan, seed), new Ship(HULLS.sampan.how)];
    const all = Array.from({ length: 30 * 240 }, () => (rock.update(1 / 30, ship), rock.roll.value));
    return all.slice(600);
  });
  const like = (a: readonly number[], b: readonly number[]) => a.reduce((sum, v, i) => sum + v * b[i]!, 0) / Math.sqrt(a.reduce((sum, v) => sum + v * v, 0) * b.reduce((sum, v) => sum + v * v, 0));
  for (const [i, roll] of rolls.entries()) {
    const period = roll.length / roll.filter((v, k) => k && v >= 0 && roll[k - 1]! < 0).length;
    expect(period / 30).toBeGreaterThan(2.7);
    expect(period / 30).toBeLessThan(6);
    // Five swings later it does something else.
    const later = Math.round(period * 5);
    for (let k = -30; k <= 30; k += 3) expect(like(roll.slice(later + k), roll.slice(0, roll.length - later - k))).toBeLessThan(0.65);
    for (const other of rolls.slice(i + 1)) expect(Math.abs(like(roll, other))).toBeLessThan(0.4);
  }
});
