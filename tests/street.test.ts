import { describe, expect, it } from 'vitest';
import { type AnchorKind, type Engine, Mat, type MeshChunk, type PropRef } from '../src/engine';
import { createGrid, DECK_Y, demoTown, LEVELS, type StyleId, Town, WALL_INSET } from '../src/model';
import { Architecture } from '../src/scene/architecture/architecture';
import { clustersOf } from '../src/scene/architecture/parts/common/clutter';
import { doorLightsOf } from '../src/scene/architecture/parts/common/doorLights';
import { lampsOf } from '../src/scene/architecture/parts/common/posts';
import { pitchesOf } from '../src/scene/architecture/parts/common/stalls';
import { isStreet } from '../src/scene/architecture/streetPlan';

const grid = createGrid();
const { verts, quads } = grid;
/** Clear width for walkers, metres; a few centimetres are forgiven. */
const LANE = 2.5;
const SLOW = 120_000;
const STYLES: readonly StyleId[] = [0, 1, 2, 3, 4, 5];
const apart = (a: number, b: number): number => Math.hypot(verts[a * 2]! - verts[b * 2]!, verts[a * 2 + 1]! - verts[b * 2 + 1]!);

describe('streets', () => {
  it('never stands two lamps of a kind next to each other', () => {
    for (const style of STYLES) {
      const lamps = [...lampsOf(grid, style)];
      for (const [v, { kind }] of lamps) {
        const next = lamps.filter(([u]) => u !== v).sort(([a], [b]) => apart(a, v) - apart(b, v))[0]!;
        expect(next[1].kind).not.toBe(kind);
      }
    }
  }, SLOW);

  it('screws another lamp over the doors of the house next door', () => {
    for (const style of STYLES) {
      const kinds = doorLightsOf(grid, style);
      expect(new Set(kinds).size).toBeGreaterThanOrEqual(8);
      expect([...grid.neighbors].filter((n, i) => n >= 0 && kinds[n] === kinds[i >> 2])).toEqual([]);
    }
  }, SLOW);

  it('keeps dead and flickering lamps rare and apart', () => {
    for (const style of STYLES) {
      const lamps = [...lampsOf(grid, style)];
      for (const state of ['dead', 'flicker']) {
        const at = lamps.filter(([, l]) => l.state === state).map(([v]) => v);
        expect(at.length / lamps.length).toBeGreaterThan(0.05);
        expect(at.length / lamps.length).toBeLessThan(0.16);
        for (const a of at) for (const b of at) if (a !== b) expect(apart(a, b)).toBeGreaterThan(15);
      }
    }
  }, SLOW);

  it('fills neighbouring corners and quays with different things', () => {
    for (const style of STYLES) {
      const { corner, place } = clustersOf(grid, style);
      let same = 0;
      for (let c = 0; c < grid.cellCount; c++)
        for (let k = 0; k < 4; k++) {
          const [a, b] = [quads[c * 4 + k]!, quads[c * 4 + ((k + 1) & 3)]!];
          for (const of of [corner, place]) if (of(a) && of(a) === of(b)) same++;
        }
      expect(same).toBe(0);
    }
  }, SLOW);

  it('gives every stall another roof, trade and colour than the ones beside it', () => {
    for (const style of STYLES) {
      const pitches = pitchesOf(grid, style);
      let same = 0;
      grid.neighbors.forEach((n, i) => {
        const [a, b] = [pitches[i >> 2]!, pitches[n]];
        if (b) for (const what of ['frame', 'trade', 'cloth'] as const) if (a[what] === b[what]) same++;
      });
      expect(same).toBe(0);
    }
  }, SLOW);
});

describe('a furnished town', () => {
  const town = new Town(grid);
  town.load(demoTown(grid, 'metropolis'));
  const drawn = new Map<number, Partial<Record<string, MeshChunk>> | null>();
  const props: PropRef[] = [];
  const engine = {
    geometry: { set: (id: number, chunks: Partial<Record<string, MeshChunk>> | null) => drawn.set(id, chunks) },
    props: { set: (_: string, all: readonly PropRef[]) => props.push(...all) },
    lights: { set: () => {} },
    invalidateShadows: () => {},
  };
  const city = new Architecture(engine as unknown as Engine, town);
  city.invalidateCells(Array(grid.cellCount).keys());
  city.flush();
  const streets = Array.from({ length: grid.cellCount }, (_, c) => c).filter((c) => isStreet(town, c));

  it('leaves a lane free wherever a street is wide enough for one', () => {
    const blocks = city.anchors('block');
    const corner = (c: number, k: number): [number, number] => [verts[quads[c * 4 + (k & 3)]! * 2]!, verts[quads[c * 4 + (k & 3)]! * 2 + 1]!];
    /** Pairs of seams of cell `c` that only clutter keeps apart, found on a raster of N × N points. */
    const shut = (c: number, STEP: number, N: number): string[] => {
      const [mx, mz] = [grid.centers[c * 2]!, grid.centers[c * 2 + 1]!];
      const local = new Set([0, 1, 2, 3].flatMap((k) => [...grid.vertCells[quads[c * 4 + k]!]!]));
      const edges = [...local].filter((n) => isStreet(town, n)).flatMap((n) => [0, 1, 2, 3].filter((k) => !isStreet(town, town.neighbor(n, k))).map((k) => [...corner(n, k), ...corner(n, k + 1), LANE / 2 + (town.has(town.neighbor(n, k), 1) ? -WALL_INSET : 0.2)]));
      const near = blocks.filter((b) => Math.hypot(b.x - mx, b.z - mz) < 14);
      const at = (i: number): [number, number] => [mx + ((i % N) - (N >> 1)) * STEP, mz + (Math.floor(i / N) - (N >> 1)) * STEP];
      const spots = Array.from({ length: N * N }, (_, i) => i);
      const wide = spots.map((i) => {
        const [x, z] = at(i);
        return (
          edges.every(([ax, az, bx, bz, room]) => {
            const [dx, dz] = [bx! - ax!, bz! - az!];
            const t = Math.max(0, Math.min(1, ((x - ax!) * dx + (z - az!) * dz) / (dx * dx + dz * dz)));
            return Math.hypot(x - ax! - dx * t, z - az! - dz * t) >= room!;
          }) && isStreet(town, grid.cellAt(x, z))
        );
      });
      const left = spots.map((i) => {
        const [x, z] = at(i);
        return wide[i]! && near.every((b) => Math.hypot(b.x - x, b.z - z) >= b.size + LANE / 2 - 0.03);
      });
      /** For each seam, the number of the open space it leads to. */
      const ways = (open: readonly boolean[]): number[] => {
        const id = new Int16Array(N * N).fill(-1);
        for (const s of spots) {
          if (id[s]! >= 0 || !open[s]) continue;
          const todo = [s];
          id[s] = s;
          for (const i of todo)
            for (const j of [i % N ? i - 1 : -1, (i + 1) % N ? i + 1 : -1, i - N, i + N]) {
              if (!open[j] || id[j]! >= 0) continue;
              id[j] = s;
              todo.push(j);
            }
        }
        return [0, 1, 2, 3].map((k) => {
          const [[ax, az], [bx, bz]] = [corner(c, k), corner(c, k + 1)];
          for (let t = 0.1; t < 0.95; t += 0.05) {
            const i = Math.round((ax + (bx - ax) * t - mx) / STEP) + (N >> 1) + (Math.round((az + (bz - az) * t - mz) / STEP) + (N >> 1)) * N;
            if (isStreet(town, town.neighbor(c, k)) && id[i]! >= 0) return id[i]!;
          }
          return -1;
        });
      };
      const [bare, full] = [ways(wide), ways(left)];
      const pairs = [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]] as const;
      return pairs.filter(([a, b]) => bare[a]! >= 0 && bare[a] === bare[b] && (full[a]! < 0 || full[a] !== full[b])).map(([a, b]) => `${c}:${a}-${b} at ${mx.toFixed(1)},${mz.toFixed(1)}`);
    };
    // What a coarse look finds is looked at again closely.
    expect(streets.filter((c) => shut(c, 0.3, 33).length).flatMap((c) => shut(c, 0.1, 97))).toEqual([]);
  }, SLOW);

  it('gives a crowd places to gather', () => {
    const n = (kind: AnchorKind): number => city.anchors(kind).filter((a) => Math.abs(a.y - DECK_Y) < 1).length / streets.length;
    expect(n('counter')).toBeGreaterThan(0.7);
    expect(n('queue')).toBeGreaterThan(0.5);
    expect(n('lean')).toBeGreaterThan(0.5);
    expect(n('seat')).toBeGreaterThan(0.25);
    expect(n('stall')).toBeGreaterThan(0.12);
    expect(n('shelter')).toBeGreaterThan(0.08);
    expect(n('smokers')).toBeGreaterThan(0.25);
    expect(n('game')).toBeGreaterThan(0.02);
    expect(n('stop')).toBeGreaterThan(0.05);
    expect(n('drop')).toBeGreaterThan(0.1);
  }, SLOW);

  it('hangs canvas above the heads of walkers', () => {
    const low = new Set<string>();
    for (const chunks of drawn.values())
      for (const { position, data, index } of Object.values(chunks ?? {}).filter((m) => m !== undefined))
        for (let i = 0; i < index.length; i += 3) {
          if ((data[index[i]!]! & 255) !== Mat.tarp) continue;
          const [a, b, c] = [0, 1, 2].map((k) => position.subarray(index[i + k]! * 3, index[i + k]! * 3 + 3)) as [Float32Array, Float32Array, Float32Array];
          const [x, y, z] = [0, 1, 2].map((k) => (a[k]! + b[k]! + c[k]!) / 3) as [number, number, number];
          if (y < DECK_Y + 1.7 || y > DECK_Y + 2.3 || !isStreet(town, grid.cellAt(x, z))) continue;
          const [ux, uy, uz, vx, vy, vz] = [b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!, c[0]! - a[0]!, c[1]! - a[1]!, c[2]! - a[2]!];
          const [nx, ny, nz] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
          if (Math.abs(ny) > 0.7 * Math.hypot(nx, ny, nz)) low.add(`${x.toFixed(0)},${(y - DECK_Y).toFixed(1)},${z.toFixed(0)}`);
        }
    expect([...low]).toEqual([]);
  }, SLOW);

  it('leaves no street overloaded with models', () => {
    const on = new Map<number, number>();
    for (const { part } of props) on.set(part, (on.get(part) ?? 0) + 1);
    expect(streets.filter((c) => (on.get(c * LEVELS) ?? 0) > 25)).toEqual([]);
  }, SLOW);

  it('lets nobody stand inside anything', () => {
    for (const b of city.anchors('block')) {
      const [x, z] = city.ground.clear(b.x + 0.05, b.y, b.z, 0.25);
      expect(Math.hypot(x - b.x, z - b.z)).toBeGreaterThan(0.2);
    }
  }, SLOW);
});
