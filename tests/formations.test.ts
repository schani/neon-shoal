import { describe, expect, it } from 'vitest';
import { computeFields, createGrid, demoTown, FIELD_KINDS, findFormations, FORMATION_KINDS, type FormationKind, LEVELS, packRoom, Town } from '../src/model';

const grid = createGrid();
const near = (x: number, z: number) => grid.cellAt(x, z);
const nb = (c: number, k: number) => grid.neighbors[c * 4 + (k & 3)]!;

/** Cells in a straight line through opposite edges, starting at `c` and leaving through edge `k`. */
function line(c: number, k: number, n: number): number[] {
  const out = [c];
  while (out.length < n) {
    const next = nb(c, k);
    k = grid.neighborEdges[c * 4 + k]! + 2;
    k &= 3;
    out.push((c = next));
  }
  return out;
}

const around = (cells: readonly number[]): number[] => {
  const out = new Set<number>();
  for (const c of cells) for (let k = 0; k < 4; k++) for (const n of grid.vertCells[grid.quads[c * 4 + k]!]!) out.add(n);
  for (const c of cells) out.delete(c);
  return [...out];
};
const sides = (cells: readonly number[]): number[] => {
  const out = new Set<number>();
  for (const c of cells) for (let k = 0; k < 4; k++) out.add(nb(c, k));
  for (const c of cells) out.delete(c);
  return [...out];
};

class Builder {
  readonly town = new Town(grid);
  put(cell: number, level: number, room = 1): this {
    this.town.apply([{ cell, level, to: room }]);
    return this;
  }
  stack(cells: number | readonly number[], floors: number, room = 1): this {
    for (const cell of typeof cells === 'number' ? [cells] : cells)
      this.town.apply(Array.from({ length: floors + 1 }, (_, level) => ({ cell, level, to: room })));
    return this;
  }
  deck(cells: number | readonly number[]): this {
    return this.stack(cells, 0);
  }
  get found() {
    return findFormations(this.town);
  }
  kinds(kind: FormationKind) {
    return this.found.filter((f) => f.kind === kind);
  }
  get fields() {
    return computeFields(this.town, this.found);
  }
}

const b = () => new Builder();
const mid = near(0, 0);
/** An interior vertex where exactly four cells meet, near the middle. */
const cross = grid.vertCells.findIndex((v, i) => v.length === 4 && Math.hypot(grid.verts[i * 2]!, grid.verts[i * 2 + 1]!) < 15);
const block = grid.vertCells[cross]!;

describe('formations', () => {
  it('courtyard: walled deck, also with an arch as its gate', () => {
    const t = b().deck(mid).stack(sides([mid]), 2);
    expect(t.kinds('courtyard').map((f) => f.cells)).toEqual([[mid]]);
    const gate = nb(mid, 0);
    t.put(gate, 1, 0);
    expect(t.kinds('courtyard')).toHaveLength(1);
    t.put(gate, 2, 0);
    expect(t.kinds('courtyard')).toHaveLength(0);
  });

  it('commons: five or more cells', () => {
    const yard = [mid, ...[0, 1, 2, 3].map((k) => nb(mid, k))];
    const t = b().deck(yard).stack(around(yard), 1);
    expect(t.kinds('commons')).toHaveLength(1);
    expect(t.kinds('courtyard')).toHaveLength(0);
    t.put(sides(yard).find((c) => sides([c]).some((n) => !t.town.has(n, 0)))!, 1, 0);
    expect(t.kinds('commons')).toHaveLength(0);
    const open = b().deck([...yard, ...around(yard)]);
    expect(open.kinds('commons')).toHaveLength(0);
  });

  it('lagoon: closed ring of platforms', () => {
    const ring = around([mid]);
    const t = b().deck(ring);
    expect(t.kinds('lagoon').map((f) => f.cells)).toEqual([[mid]]);
    t.put(nb(mid, 1), 0, 0);
    expect(t.kinds('lagoon')).toHaveLength(0);
  });

  it('orbital: an island inside a lagoon', () => {
    const water = around([mid]);
    const ring = around([mid, ...water]);
    const t = b().deck([mid, ...ring]);
    expect(t.kinds('orbital').map((f) => f.cells)).toEqual([[mid]]);
    t.put(ring.find((c) => sides(water).includes(c))!, 0, 0);
    expect(t.kinds('orbital')).toHaveLength(0);
  });

  it('arch: deck under a low room between stacks', () => {
    const [l, c, r] = line(nb(mid, 0), grid.neighborEdges[mid * 4]!, 3) as [number, number, number];
    const t = b().stack([l, r], 4).deck(c).put(c, 3);
    expect(t.kinds('arch').map((f) => f.cells)).toEqual([[c]]);
    expect(b().stack([l, r], 7).deck(c).put(c, 6).kinds('arch')).toHaveLength(0);
    expect(b().stack(l, 4).deck(c).put(c, 3).kinds('arch')).toHaveLength(0);
    const wide = line(l, grid.neighborEdges[mid * 4]!, 4);
    expect(b().stack([wide[0]!, wide[3]!], 4).deck(wide).put(wide[1]!, 3).put(wide[2]!, 3).kinds('arch')).toHaveLength(1);
  });

  it('skybridge: hanging run between two stacks', () => {
    const run = line(mid, 0, 4) as [number, number, number, number];
    const t = b().stack([run[0], run[3]], 6).put(run[1], 5);
    expect(t.kinds('skybridge')).toHaveLength(0);
    t.put(run[2], 5);
    expect(t.kinds('skybridge')[0]).toMatchObject({ level: 5, cells: expect.arrayContaining([run[1], run[2]]) as unknown });
    // A balcony along one facade joins nothing.
    const facade = b().stack([run[0], run[1]], 6);
    const out = [run[0], run[1]].map((c, i) => nb(c, i ? grid.neighborEdges[run[0] * 4]! + 1 : 3));
    for (const c of out) facade.put(c, 5);
    expect(facade.kinds('skybridge')).toHaveLength(0);
  });

  it('canyon: street between stacks of four floors', () => {
    const [l, c, r] = line(mid, 0, 3) as [number, number, number];
    expect(b().stack([l, r], 4).deck(c).kinds('canyon').map((f) => f.cells)).toEqual([[c]]);
    expect(b().stack(l, 9).stack(r, 3).deck(c).kinds('canyon')).toHaveLength(0);
  });

  it('crown: tower standing clear of its surroundings', () => {
    const t = b().stack(mid, 10).stack(nb(mid, 0), 6);
    expect(t.kinds('crown')).toHaveLength(1);
    t.stack(nb(mid, 0), 7);
    expect(t.kinds('crown')).toHaveLength(0);
    expect(b().stack(block, 12).kinds('crown')).toHaveLength(1);
    expect(b().stack(mid, 9).kinds('crown')).toHaveLength(0);
  });

  it('relay: tall stack on a tiny island', () => {
    const t = b().stack(mid, 5).deck([nb(mid, 0), nb(mid, 1), nb(mid, 2)]);
    expect(t.kinds('relay')[0]).toMatchObject({ cells: [mid], level: 5 });
    t.deck(nb(mid, 3));
    expect(t.kinds('relay')).toHaveLength(0);
  });

  it('nightmarket: three styles around joined decks', () => {
    const run = line(mid, 0, 4) as [number, number, number, number];
    const beside = nb(run[1], grid.neighborEdges[run[0] * 4]! + 1);
    const t = b().deck([run[1], run[2]]).stack(run[0], 2, packRoom(0, 0)).stack(run[3], 2, packRoom(1, 0));
    expect(t.kinds('nightmarket')).toHaveLength(0);
    t.stack(beside, 1, packRoom(3, 0));
    expect(t.kinds('nightmarket')[0]?.cells).toHaveLength(2);
    t.stack(beside, 1, packRoom(1, 4));
    expect(t.kinds('nightmarket')).toHaveLength(0);
  });

  it('terrace: roofs walled in by taller rooms', () => {
    const t = b().stack(mid, 3).stack(sides([mid]), 4);
    expect(t.kinds('terrace')[0]).toMatchObject({ cells: [mid], level: 3 });
    t.put(nb(mid, 2), 4, 0);
    expect(t.kinds('terrace')).toHaveLength(0);
  });

  it('skyport: full two by two at level five', () => {
    expect(b().stack(block, 5).kinds('skyport')[0]?.cells).toHaveLength(4);
    expect(b().stack(block, 4).kinds('skyport')).toHaveLength(0);
    expect(b().stack(block.slice(1), 5).kinds('skyport')).toHaveLength(0);
    expect(b().stack(block, 5).stack(around(block), 6).kinds('skyport')).toHaveLength(0);
  });

  it('stair: four stacks, one floor apart', () => {
    const run = line(mid, 0, 4);
    const t = b();
    run.forEach((c, i) => t.stack(c, i + 1));
    expect(t.kinds('stair').map((f) => f.cells)).toEqual([run]);
    t.put(run[3]!, 4, 0);
    expect(t.kinds('stair')).toHaveLength(0);
  });

  it('pier: deck cell with one way back', () => {
    const [a, c] = line(mid, 0, 2) as [number, number];
    const t = b().stack(a, 1).deck(c);
    expect(t.kinds('pier').map((f) => f.cells)).toEqual([[c]]);
    t.deck(nb(c, grid.neighborEdges[a * 4]! + 1));
    expect(t.kinds('pier').some((f) => f.cells.includes(c))).toBe(false);
  });

  it('stilt: room over water held from one side', () => {
    const t = b().stack(mid, 2).put(nb(mid, 0), 2);
    expect(t.kinds('stilt')[0]).toMatchObject({ cells: [nb(mid, 0)], level: 2 });
    expect(b().stack(mid, 2).deck(nb(mid, 0)).put(nb(mid, 0), 2).kinds('stilt')).toHaveLength(0);
    const [l, c, r] = line(mid, 0, 3) as [number, number, number];
    expect(b().stack([l, r], 2).put(c, 2).kinds('stilt')).toHaveLength(0);
  });

  it('monolith: one block, one colour', () => {
    const t = b().stack(block, 8, packRoom(2, 1));
    expect(t.kinds('monolith')).toHaveLength(1);
    t.put(block[0]!, 5, packRoom(2, 2));
    expect(t.kinds('monolith')).toHaveLength(0);
    expect(b().stack(block, 7, packRoom(2, 1)).kinds('monolith')).toHaveLength(0);
  });

  it('keeps ids through unrelated edits and gives every formation its own', () => {
    const t = new Town(grid);
    t.load(demoTown(grid, 'metropolis'));
    const before = findFormations(t).map((f) => f.id);
    expect(new Set(before).size).toBe(before.length);
    const spot = before.length;
    t.apply([{ cell: near(140, 0), level: 0, to: 1 }]);
    const after = new Set(findFormations(t).map((f) => f.id));
    expect(before.filter((id) => after.has(id))).toHaveLength(spot);
  });

  it('shows all kinds in the formations demo', () => {
    const t = new Town(grid);
    t.load(demoTown(grid, 'formations'));
    const seen = new Set(findFormations(t).map((f) => f.kind));
    expect(FORMATION_KINDS.filter((k) => !seen.has(k))).toEqual([]);
  });
});

describe('fields', () => {
  it('stay within 0..10', () => {
    const t = new Town(grid);
    t.load(demoTown(grid, 'metropolis'));
    const f = computeFields(t, findFormations(t));
    for (const k of FIELD_KINDS) for (const v of f[k]) if (!(v >= 0 && v <= 10.001)) throw new Error(`${k} = ${v}`);
  }, 240_000);

  it('buildings throw a sound shadow', () => {
    const run = line(mid, 0, 4) as [number, number, number, number];
    const [works, wall, yard] = run;
    const hushAt = (floors: number) => {
      const t = b().deck([works, wall, yard]).stack(works, 1, packRoom(3, 0));
      for (const c of sides([yard])) t.stack(c, floors);
      return t.fields.hush[yard * LEVELS]!;
    };
    const exposed = b().deck([works, wall, yard]).stack(works, 1, packRoom(3, 0)).fields.hush[yard * LEVELS]!;
    expect(exposed).toBeLessThan(6);
    expect(hushAt(3)).toBeGreaterThan(8);
    expect(hushAt(3)).toBeGreaterThan(hushAt(1));
  });

  it('a courtyard beside a night market is hushed', () => {
    const run = line(near(-20, 0), 0, 6);
    const t = b().deck([run[0]!, run[1]!]);
    const k = grid.neighborEdges[run[0]! * 4]!;
    t.stack(run[2]!, 3, packRoom(0, 0)).stack(nb(run[1]!, k + 1), 3, packRoom(1, 0)).stack(nb(run[1]!, k + 3), 3, packRoom(2, 0));
    t.deck(run[3]!);
    for (const c of sides([run[3]!])) t.stack(c, 3);
    expect(t.kinds('nightmarket')).toHaveLength(1);
    expect(t.kinds('courtyard')).toHaveLength(1);
    const { hush } = t.fields;
    expect(hush[run[1]! * LEVELS]).toBeLessThan(2);
    expect(hush[run[3]! * LEVELS]).toBeGreaterThan(8);
  });

  it('glow comes from neon districts and fades away', () => {
    const run = line(mid, 0, 6);
    const t = b().deck(run).stack(run[0]!, 2, packRoom(5, 0));
    const g = run.map((c) => t.fields.glow[c * LEVELS]!);
    expect(g[1]).toBeGreaterThan(4);
    for (let i = 2; i < 6; i++) expect(g[i]).toBeLessThan(g[i - 1]!);
    expect(b().stack(run, 2, packRoom(2, 0)).fields.glow[run[1]! * LEVELS + 2]).toBe(0);
  });

  it('green gathers around gardens and canopy rooms', () => {
    const run = line(mid, 0, 6);
    const t = b().stack(run.slice(0, 2), 2, packRoom(4, 0)).deck(run.slice(2));
    const g = run.map((c) => t.fields.green[c * LEVELS]!);
    expect(g[0]).toBeGreaterThan(4);
    expect(g[2]).toBeGreaterThan(g[4]!);
    expect(g[5]).toBeLessThan(1.5);
  });

  it('signal is halved behind a taller building', () => {
    const run = line(near(-30, 0), 0, 9);
    const lit = b().stack(run[0]!, 12).deck(run.slice(1));
    const at = run[7]! * LEVELS;
    const open = lit.fields.signal[at]!;
    expect(open).toBeGreaterThan(4);
    const shaded = b().stack(run[0]!, 12).deck(run.slice(1)).stack([...run.slice(3, 5), ...around(run.slice(3, 5)).filter((c) => !run.includes(c))], 8).fields.signal[at]!;
    expect(shaded).toBeLessThan(open * 0.65);
    expect(shaded).toBeGreaterThan(open * 0.35);
  });

  it('view opens up with height', () => {
    const t = b().stack(mid, 6).stack(around([mid]), 4);
    const { view } = t.fields;
    expect(view[mid * LEVELS + 2]).toBe(0);
    expect(view[mid * LEVELS + 6]).toBeCloseTo(10);
    const rim = view[nb(mid, 0) * LEVELS + 2]!;
    expect(rim).toBeGreaterThan(3);
    expect(rim).toBeLessThan(8);
  });

  it('is quick enough to run on every edit', () => {
    // Far above the usual 5 ms: the guard is for blunders, and test machines are busy.
    const LIMIT = 20;
    const t = new Town(grid);
    t.load(demoTown(grid, 'metropolis'));
    let best = Infinity;
    for (let i = 0; i < 60 && best >= LIMIT; i++) {
      const t0 = performance.now();
      computeFields(t, findFormations(t));
      best = Math.min(best, performance.now() - t0);
    }

    expect(best).toBeLessThan(LIMIT);
  }, 240_000);
});
