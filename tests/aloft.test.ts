import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { Walkers } from '../src/engine/actors/people/walkers';
import { blocked, decodeTown, LEVELS, levelTop } from '../src/model';
import { boneOf, clips, info, posed, skinned, triangles } from './posed';
import { G, grid, quarter, Sim } from './sim';

vi.setConfig({ testTimeout: 240_000, hookTimeout: 240_000 });

interface Place {
  kind: 'roof' | 'balcony' | 'window';
  x: number; y: number; z: number; yaw: number;
  wall: number;
}
const behind = (sim: Sim) => sim.life as unknown as {
  people: { people: { presence: number; helm: object | null }[]; throng: { alive: number }; crowd: { walkers: Walkers }; aloft: { places: Place[]; at: Int32Array; out: Float32Array; first: number; count: number } };
};

/** Towns after the first minutes of play. */
const TOWNS = {
  'a lump of 12 rooms': ['NS1.oQEBAAIBAAECAAEBAAICAAEBABkBAQADAgEATQIAAQEA9gIBAAIBAAEBAAEBAMkGAQEArAEBAQABAgEACDg', 6],
  'a lump of 40': ['NS1.oQEBAAIBAAECAAIBAAECAAEBAAEBAAIBABkBAQADAgEATQIAAQEAAQEBABEEAAEBAAEEAAIBAOMCAQACAQABAQABAQAxAgACAQABAwACAQABAgACAQABAgADAQClBAMAAgEAAwQAAgEA7QEBAQCsAQEBAAECAQAUAwACAQABAgACAQADBAADAQABBQABAQAxMg', 40],
  'a street of 40': ['NS1.eQEBACgBAQMJAAMBAQAZBQEAAQEBAAEBAQABAwEATQIBAQkAAQEBAwkAAQEBAAEBAQCiBAEBAB8BAQABAQEAnwIDAQABAQECCQABAQEAAQEBACEFAQABAQEAAQEBAAEGAQC1AgQBAAEBAQABAQEAAQEBAIgBAwECEQABAQEAAQMBAikAHAQBAAIEAQATAQEDCQABAQECCQAtIw', 40],
} as const;

it.each(Object.entries(TOWNS))('%s has company in the evening', (_, [code, least]) => {
  const sim = new Sim(1);
  G.hour.value = 20;
  sim.load(decodeTown(code, grid.cellCount)!);
  sim.run(15);
  const { people } = behind(sim);
  // They come and go.
  const out = Array.from({ length: 5 }, () => (sim.run(3), people.throng.alive + people.aloft.count + people.people.filter((p) => !p.helm && p.presence > 0.5).length));
  expect(out.sort((p, q) => p - q)[2]).toBeGreaterThanOrEqual(least);
});

describe('above the streets', () => {
  let sim: Sim;
  let aloft: ReturnType<typeof behind>['people']['aloft'];
  let w: Walkers;
  const taken = (): Place[] => [...aloft.at].filter((p) => p >= 0).map((p) => aloft.places[p]!);
  beforeAll(() => {
    sim = new Sim(3);
    sim.load(quarter());
    G.rain.value = 0;
    ({ aloft, crowd: { walkers: w } } = behind(sim).people);
  });

  it.each([8, 12, 16.5, 22])('somebody is on one roof in five, and on balconies and at windows, at %i h', (hour) => {
    G.hour.value = hour;
    sim.life.setTier(3);
    sim.run(20, () => {}, 0.1);
    const on = (of: Place[]): number[] => of.filter((p) => p.kind === 'roof').map((p) => grid.cellAt(p.x, p.z));
    const parties = [...new Set(on(taken()))].map((c) => on(taken()).filter((o) => o === c).length);
    // Nobody stands on a slope.
    const flat = new Set(on(aloft.places)).size;
    expect(flat).toBeGreaterThan(60);
    expect(parties.length / flat).toBeGreaterThan(0.15);
    expect(parties.length / flat).toBeLessThan(0.3);
    expect(Math.max(...parties)).toBeLessThanOrEqual(3);
    for (const kind of ['balcony', 'window']) expect(taken().filter((p) => p.kind === kind).length).toBeGreaterThan(5);
  });

  it('on roofs, not in the house next door, and an arm apart', () => {
    for (const p of aloft.places) {
      if (p.kind !== 'roof') continue;
      const cell = grid.cellAt(p.x, p.z);
      // Of this house, or of the one next to it when the roof juts out.
      const level = [...Array(LEVELS).keys()].find((l) => Math.abs(levelTop(l) - p.y) < 0.3)!;
      expect([cell, ...[0, 1, 2, 3].map((k) => sim.town.neighbor(cell, k))].some((c) => sim.town.top(c) === level)).toBe(true);
      expect(blocked(sim.town, p.x, p.z, p.y)).toBe(false);
    }
    const all = aloft.places;
    const close = all.filter((p, i) => all.some((q, j) => j < i && Math.abs(q.y - p.y) < 1 && Math.hypot(q.x - p.x, q.z - p.z) < 0.6));
    expect(close.length).toBeLessThan(all.length * 0.02);
  });

  it('at a window one looks out over the wall, which hides the feet', () => {
    const [toes, chests]: number[][] = [[], []];
    aloft.at.forEach((i, r) => {
      const p = aloft.places[i];
      if (p?.kind !== 'window') return;
      const [who, g] = [aloft.first + r, w.gaits[aloft.first + r]!];
      const rows = posed({ ...g, ...g.resting, act: clips[g.stand]!.name, clip: undefined, coat: 0 });
      const before = (w.x[who]! - p.x) * Math.sin(p.yaw) + (w.z[who]! - p.z) * Math.cos(p.yaw);
      let [toe, chest, low] = [-1, -1, 9];
      for (const v of new Set(triangles(info.avatars[g.avatar]!.lods[2]!.solid))) {
        const [, y, z] = skinned(rows, v);
        if (y < 0.2) toe = Math.max(toe, before + z - p.wall);
        if (before + z > p.wall + 0.02) low = Math.min(low, y);
        if (y > 1.1 && !/arm|Arm|Hand|Finger|Head/.test(boneOf(v))) chest = Math.max(chest, before + z);
      }
      toes.push(toe);
      chests.push(chest);
    });
    expect(toes.length).toBeGreaterThan(5);
    expect(Math.max(...toes)).toBeLessThan(0.05);
    expect(Math.min(...chests)).toBeGreaterThan(0);
  });

  it('rain sends some of them in, and nobody opens an umbrella indoors', () => {
    const dry = taken().length;
    G.rain.value = 1;
    sim.run(20, () => {}, 0.1);
    const rows = [...aloft.at.keys()].filter((r) => aloft.at[r]! >= 0);
    const open = (kind: string) => rows.filter((r) => aloft.places[aloft.at[r]!]!.kind === kind && w.open[aloft.first + r]! > 0.5).length;
    expect(rows.length).toBeLessThan(dry);
    expect(open('roof')).toBeGreaterThan(5);
    expect(open('window')).toBe(0);
    G.rain.value = 0;
  });

  it('before the camera they come up the stairs and out of the door', () => {
    const was = new Map<number, [number, number, number]>();
    let came = -1;
    const each = () => {
      for (let r = 0; r < aloft.at.length; r++) {
        const i = aloft.first + r;
        const now: [number, number, number] = [w.x[i]!, w.y[i]!, w.z[i]!];
        const old = was.get(i);
        if (w.seen[i] === 2 && old) expect(Math.hypot(...now.map((v, k) => v - old[k]!))).toBeLessThan(0.2);
        // Up the stairs or out of the door.
        else if (w.seen[i] === 2 && came >= 0) {
          came++;
          const p = aloft.places[aloft.at[r]!]!;
          expect(Math.hypot(now[0] - p.x, now[1] - p.y, now[2] - p.z)).toBeGreaterThan(0.5);
        }
        if (w.seen[i] === 2) was.set(i, now);
        else was.delete(i);
      }
    };
    G.hour.value = 4;
    sim.run(20);
    each();
    came = 0;
    G.hour.value = 20;
    sim.run(20, each);
    expect(came).toBeGreaterThan(20);
    G.hour.value = 4;
    sim.run(20, each);
  });
});
