import type { ScreenProgramme } from '../../engine';
import { type Formation, hash, levelTop, type Town } from '../../model';
import { FILMS } from '../architecture/uniques';

/** Where a monolith carries its adverts: a side of a cell, metres from the foot to the head, and how many hang above one another. */
export interface Billboard {
  cell: number;
  edge: number;
  foot: number;
  head: number;
  rows: number;
}

/** Bare wall beside the adverts, metres. */
export const MARGIN = 0.75;

/** The side that has the most air before it. */
export function billboardOf(town: Town, f: Formation): Billboard | null {
  const { grid } = town;
  const inside = new Set(f.cells);
  const base = (c: number) => Math.max(0, c >= 0 ? town.top(c) : 0);
  let best: { cell: number; edge: number; long: number } | null = null;
  let most = -Infinity;
  for (const cell of f.cells)
    for (let edge = 0; edge < 4; edge++) {
      if (inside.has(town.neighbor(cell, edge))) continue;
      const [ax, az, bx, bz] = [edge + 1, edge].flatMap((k) => [0, 1].map((i) => grid.verts[grid.quads[cell * 4 + (k % 4)]! * 2 + i]!)) as [number, number, number, number];
      const long = Math.hypot(bx - ax, bz - az);
      let air = long * 0.3;
      for (const d of [2, 7, 13, 20]) air += (f.level - base(grid.cellAt((ax + bx) / 2 - ((bz - az) / long) * d, (az + bz) / 2 + ((bx - ax) / long) * d))) / Math.sqrt(d);
      if (air > most) [best, most] = [{ cell, edge, long }, air];
    }
  if (!best) return null;
  const { cell, edge, long } = best;
  const foot = Math.max(levelTop(base(town.neighbor(cell, edge))) + 3.1, levelTop(1) + 0.4);
  const head = levelTop(f.level) - 0.5;
  const wide = long - 2 * MARGIN;
  // Few, large pictures: as tall as the wall allows.
  return head - foot < 3 || wide < 1.5 ? null : { cell, edge, foot, head, rows: Math.max(1, Math.round((head - foot) / (wide * 2.2))) };
}

/** An advert and the side of a cell it hangs on. */
export interface Hung {
  cell: number;
  edge: number;
  what: ScreenProgramme;
}

/** What hangs on the monoliths, by formation and from the foot up. Nothing hangs twice before everything hangs once. */
export function billing(town: Town, formations: readonly Formation[]): Map<string, readonly Hung[]> {
  const out = new Map<string, readonly Hung[]>();
  const used = new Set<ScreenProgramme>();
  for (const f of formations) {
    const b = f.kind === 'monolith' && billboardOf(town, f);
    if (!b) continue;
    let i = Math.floor(hash(b.cell, 73, 501) * FILMS.length);
    out.set(
      f.id,
      Array.from({ length: b.rows }, () => {
        if (used.size === FILMS.length) used.clear();
        do i = (i + 17) % FILMS.length;
        while (used.has(FILMS[i]!));
        used.add(FILMS[i]!);
        return { cell: b.cell, edge: b.edge, what: FILMS[i]! };
      }),
    );
  }
  return out;
}
