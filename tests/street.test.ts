import { describe, expect, it, vi } from 'vitest';
import { type AnchorKind, type Engine, Mat, type MeshChunk, type PropRef } from '../src/engine';
import { createGrid, DECK_Y, demoTown, doors, LEVELS, nodeCell, type StyleId, Town, WALL_INSET } from '../src/model';
import { Architecture } from '../src/scene/architecture/architecture';
import { doorsteps, type Footing, footing, overStreet } from '../src/scene/architecture/floor';
import { clustersOf } from '../src/scene/architecture/parts/common/clutter';
import { doorLightsOf } from '../src/scene/architecture/parts/common/doorLights';
import { lampsOf } from '../src/scene/architecture/parts/common/posts';
import { pitchesOf } from '../src/scene/architecture/parts/common/stalls';
import { AISLE, isStreet } from '../src/scene/architecture/streetPlan';
import { WalkRig } from '../src/scene/rig/walkRig';

type Point = [number, number];
/** Corners of everything that stands on a street. */
const stood = vi.hoisted((): [number, number, number][][] => {
  // Files share a worker: what another one has loaded would pass the mock by.
  vi.resetModules();
  return [];
});
vi.mock('../src/scene/architecture/parts/common/gather', async (load) => {
  const gather = await load<typeof import('../src/scene/architecture/parts/common/gather')>();
  const blocked: typeof gather.blocked = (w, x0, z0, x1, z1) => {
    stood.push([w.point(x0, 0, z0), w.point(x1, 0, z0), w.point(x1, 0, z1), w.point(x0, 0, z1)]);
    gather.blocked(w, x0, z0, x1, z1);
  };
  return { ...gather, blocked };
});
/** Metres by which two rectangles reach into each other. */
const shared = (a: Point[], b: Point[]): number =>
  Math.min(
    ...[a, b].flatMap((q) =>
      [0, 1].map((i) => {
        const [dx, dz] = [q[i + 1]![0] - q[i]![0], q[i + 1]![1] - q[i]![1]];
        const [u, v] = [a, b].map((s) => s.map(([x, z]) => (x * dx + z * dz) / Math.hypot(dx, dz))) as [number[], number[]];
        return Math.min(Math.max(...u), Math.max(...v)) - Math.max(Math.min(...u), Math.min(...v));
      }),
    ),
  );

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

  it('keeps the middle of every street clear, up to the height of a head', () => {
    const FLAT = new Set(['manhole_cover', 'weeds', 'cardboard_flat', 'leaves']);
    /** What is in the way of somebody, by the cell it is in: x, z, radius, what. */
    const things = new Map<number, [number, number, number, string][]>();
    const put = (x: number, z: number, r: number, what: string) => {
      const c = grid.cellAt(x, z);
      if (isStreet(town, c)) things.set(c, [...(things.get(c) ?? []), [x, z, r, what]]);
    };
    for (const b of city.anchors('block')) if (Math.abs(b.y - DECK_Y) < 0.5) put(b.x, b.z, b.size, 'block');
    for (const p of props) if (p.y < DECK_Y + 2 && !FLAT.has(p.name)) put(p.x, p.z, 0.1, p.name);
    for (const [id, chunks] of drawn)
      for (const { position, data, index } of Object.values(chunks ?? {}).filter((m) => m !== undefined))
        for (let i = 0; i < index.length; i++) {
          // Leaves give way.
          if ((data[index[i]!]! & 255) === Mat.leaf) continue;
          const [a, b] = [index[i]! * 3, index[i % 3 === 2 ? i - 2 : i + 1]! * 3];
          const n = Math.ceil(Math.hypot(position[a]! - position[b]!, position[a + 1]! - position[b + 1]!, position[a + 2]! - position[b + 2]!) / 0.4);
          for (let j = 0; j < n; j++) {
            const [x, y, z] = [0, 1, 2].map((k) => position[a + k]! + ((position[b + k]! - position[a + k]!) * j) / n) as [number, number, number];
            if (y > DECK_Y + 0.3 && y < DECK_Y + 2.1) put(x, z, 0, `${Object.keys(Mat)[data[index[i]!]! & 255]} of level ${id % LEVELS}`);
          }
        }
    const found = streets.flatMap((c) => {
      const mid = (k: number) => [0, 1].map((i) => (verts[quads[c * 4 + k]! * 2 + i]! + verts[quads[c * 4 + ((k + 1) & 3)]! * 2 + i]!) / 2) as [number, number];
      const joined = [0, 1, 2, 3].filter((k) => isStreet(town, town.neighbor(c, k)));
      const lines = joined.map((k) => [mid(k), joined.includes(k ^ 2) ? mid(k ^ 2) : ([0, 1].map((i) => (mid(k)[i]! + mid(k ^ 2)[i]!) / 2) as [number, number])] as const);
      const inWay = lines.map(([[ax, az], [bx, bz]]) =>
        (things.get(c) ?? []).filter(([x, z, r]) => {
          const [dx, dz] = [bx - ax, bz - az];
          const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
          return Math.hypot(x - ax - dx * t, z - az - dz * t) < AISLE - 0.03 + r;
        }).map(([x, z, , what]) => `${what} at ${x.toFixed(1)},${z.toFixed(1)}`),
      );
      // On a square one of the two ways across is enough.
      if (joined.length === 4) return inWay[0]!.length && inWay[1]!.length ? [...new Set(inWay[0])].slice(0, 2) : [];
      return [...new Set(inWay.flat())].slice(0, 2);
    });
    expect(found).toEqual([]);
  }, SLOW);

  it('stands one thing in one place', () => {
    const things = stood.filter((r) => Math.abs(r[0]![1] - DECK_Y) < 0.5).map((r) => r.map(([x, , z]): Point => [x, z]));
    expect(things.length).toBeGreaterThan(streets.length * 0.45);
    const both = things.flatMap((a, i) => things.slice(0, i).filter((b) => Math.hypot(a[0]![0] - b[0]![0], a[0]![1] - b[0]![1]) < 8 && shared(a, b) > 0.2).map(() => a[0]!.map((v) => v.toFixed(1)).join()));
    expect(both).toEqual([]);
  }, SLOW);

  /** Streets with something of their own where the floor has what `taken` finds at the houses beside them. */
  const onto = (taken: (cell: number) => Footing, sells: (street: number) => boolean = () => false): number[] => {
    const spots = (f: Footing) => f.flatMap((x, i) => (i & 1 ? [] : `${Math.round(x * 10)},${Math.round(f[i + 1]! * 10)}`));
    return streets.filter((c) => {
      if (sells(c)) return false;
      const houses = new Set([0, 1, 2, 3].map((k) => town.neighbor(c, k)).filter((n) => town.has(n, 1)).flatMap((n) => spots(taken(n))));
      return spots(footing(at(c, 0), DECK_Y)).some((s) => houses.has(s));
    });
  };
  const at = (cell: number, level: number) => {
    const id = cell * LEVELS + level;
    return { chunks: drawn.get(id) ?? {}, props: props.filter((p) => p.part === id && p.name !== 'weeds') };
  };

  it('stands nothing in what the houses have on the pavement', () => {
    // Lamp posts keep to the corners of the grid, whatever a house has there.
    expect(onto((n) => overStreet(town, n, at(n, 1))).length).toBeLessThanOrEqual(3);
  }, SLOW);

  it('stands nothing but stalls and lamp posts before a door', () => {
    const open = city.anchors('door').filter((d) => d.part % LEVELS === 1);
    const stalls = new Set(city.anchors('stall').map((a) => Math.floor(a.part / LEVELS)));
    expect(open.length).toBeGreaterThan(streets.length * 0.95);
    expect(onto((n) => doorsteps(open.filter((d) => d.part === n * LEVELS + 1)), (c) => stalls.has(c)).length).toBeLessThanOrEqual(9);
    const blocks = city.anchors('block');
    expect(open.filter((d) => blocks.some((b) => Math.abs(b.y - d.y) < 1 && Math.hypot(b.x - d.x, b.z - d.z) < b.size))).toEqual([]);
  }, SLOW);

  it('gives a crowd places to gather', () => {
    const n = (kind: AnchorKind): number => city.anchors(kind).filter((a) => Math.abs(a.y - DECK_Y) < 1).length / streets.length;
    expect(n('counter')).toBeGreaterThan(0.7);
    expect(n('queue')).toBeGreaterThan(0.5);
    expect(n('lean')).toBeGreaterThan(0.5);
    expect(n('seat')).toBeGreaterThan(0.23);
    expect(n('stall')).toBeGreaterThan(0.12);
    expect(n('shelter')).toBeGreaterThan(0.08);
    expect(n('smokers')).toBeGreaterThan(0.25);
    expect(n('game')).toBeGreaterThan(0.02);
    expect(n('stop')).toBeGreaterThan(0.05);
    expect(n('drop')).toBeGreaterThan(0.1);
    expect(n('guard')).toBeGreaterThan(0.01);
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

  it('lets nobody walk into anything, or leap out of it', () => {
    let far = 0;
    for (const b of city.anchors('block')) {
      const out = Math.atan2(b.dx, b.dz);
      for (const a of [out, out + 1.2, out - 1.2]) {
        let [x, z] = city.ground.clear(b.x + Math.sin(a) * 1.2, b.y, b.z + Math.cos(a) * 1.2, 0.25);
        const start = Math.hypot(x - b.x, z - b.z);
        for (let i = 0; i < 30; i++) {
          const from = { x, z };
          [x, z] = city.ground.around(from, { x: x - Math.sin(a) * 0.05, y: b.y, z: z - Math.cos(a) * 0.05 }, 0.25);
          far = Math.max(far, Math.hypot(x - from.x, z - from.z));
        }
        expect(Math.hypot(x - b.x, z - b.z)).toBeGreaterThan(Math.min(start, b.size + 0.25) - 0.04);
      }
    }
    expect(far).toBeLessThan(0.12);
  }, SLOW);

  it('lets everybody walk away from wherever they are set down', () => {
    const rig = new WalkRig(town, city.ground);
    const stuck = streets.filter((c, i) => {
      if (i % 5) return false;
      const doorstep = [0, 1, 2, 3].flatMap((k) => doors(town, town.neighbor(c, k)).filter((d) => d.level === 1 && nodeCell(d.node) === c));
      return [{ x: grid.centers[c * 2]!, z: grid.centers[c * 2 + 1]! }, ...doorstep].some((d) =>
        [0, 1, 2, 3, 4, 5].every((a) => {
          rig.place(d.x, DECK_Y, d.z, a);
          const { x, z } = rig.position;
          for (let t = 0; t < 1; t += 1 / 30) rig.update(1 / 30, { forward: 1, strafe: 0, run: false, jump: false });
          return Math.hypot(rig.position.x - x, rig.position.z - z) < 1;
        }),
      );
    });
    expect(stuck).toEqual([]);
  }, SLOW);
});
