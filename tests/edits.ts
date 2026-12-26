import { type Edit, LEVELS, packRoom, Rng, roomStyle, type Town } from '../src/model';

type Change = { cell: number; level: number; to: number };

/** A compact quarter around the middle of the map: every district, streets, gaps, bridges and overhangs. */
export function quarter(town: Town, rng: Rng, radius: number): void {
  const { centers, cellCount } = town.grid;
  const rooms = new Uint8Array(cellCount * LEVELS);
  for (let c = 0; c < cellCount; c++) {
    const r = Math.hypot(centers[c * 2]!, centers[c * 2 + 1]!);
    if (r > radius || rng.chance(0.12)) continue;
    const style = Math.floor(rng.next() * 6);
    rooms[c * LEVELS] = packRoom(style, rng.int(8));
    if (rng.chance(0.4)) continue;
    const room = packRoom(style, rng.int(8));
    const floors = 1 + Math.floor(rng.next() ** 2 * 8);
    const from = rng.chance(0.08) ? 3 : 1;
    for (let l = from; l <= floors; l++) rooms[c * LEVELS + l] = rng.chance(0.06) ? packRoom(rng.int(6), rng.int(8)) : room;
  }
  town.load(rooms);
}

/** One thing a player does: stroke, tower, bridge, removal, repaint, undo or redo. */
export function edit(town: Town, rng: Rng, radius: number): readonly Edit[] {
  const { grid } = town;
  const { centers, cellCount, neighbors } = grid;
  const pick = (): number => {
    for (;;) {
      const c = rng.int(cellCount);
      if (Math.hypot(centers[c * 2]!, centers[c * 2 + 1]!) < radius) return c;
    }
  };
  const filled = (): [number, number] => {
    for (let i = 0; i < 500; i++) {
      const [c, l] = [pick(), rng.int(LEVELS)];
      if (town.has(c, l)) return [c, l];
    }
    return [pick(), 0];
  };
  /** Paint like the houses nearby, mostly. */
  const paint = (c: number): number => {
    const n = [0, 1, 2, 3].map((k) => town.neighbor(c, k)).find((v) => town.has(v, 1));
    return n !== undefined && rng.chance(0.6) ? town.get(n, 1) : packRoom(rng.int(6), rng.int(8));
  };
  const stroke = (n: number): number[] => {
    const out = [pick()];
    while (out.length < n) {
      const next = neighbors[out.at(-1)! * 4 + rng.int(4)]!;
      if (next < 0) break;
      out.push(next);
    }
    return [...new Set(out)];
  };
  const changes: Change[] = [];
  const what = rng.next();
  if (what < 0.08 && town.canUndo) return town.undo();
  if (what < 0.12 && town.canRedo) return town.redo();
  if (what < 0.35) {
    const c = pick();
    const level = Math.min(LEVELS - 1, town.top(c) + 1 + (rng.chance(0.1) ? rng.int(4) : 0));
    changes.push({ cell: c, level, to: level > 1 && town.has(c, level - 1) && rng.chance(0.8) ? town.get(c, level - 1) : paint(c) });
  } else if (what < 0.5) {
    const [cell, level] = filled();
    changes.push({ cell, level, to: 0 });
  } else if (what < 0.62) {
    const [cell, level] = filled();
    const to = rng.chance(0.5) ? packRoom(roomStyle(town.get(cell, level) || 1), rng.int(8)) : packRoom(rng.int(6), rng.int(8));
    if (rng.chance(0.5)) changes.push({ cell, level, to });
    else for (let l = 1; l <= town.top(cell); l++) if (town.has(cell, l)) changes.push({ cell, level: l, to });
  } else if (what < 0.72) {
    const cells = stroke(2 + rng.int(9));
    const to = packRoom(rng.int(6), rng.int(8));
    for (const cell of cells) changes.push({ cell, level: 0, to: rng.chance(0.2) ? 0 : to });
  } else if (what < 0.84) {
    const cells = stroke(2 + rng.int(6));
    const level = 1 + rng.int(6);
    const to = paint(cells[0]!);
    for (const cell of cells) changes.push({ cell, level, to: town.has(cell, level) && rng.chance(0.3) ? 0 : to });
  } else {
    const cell = pick();
    const to = rng.chance(0.25) ? 0 : paint(cell);
    const floors = 1 + rng.int(rng.chance(0.2) ? 22 : 9);
    for (let level = 0; level <= floors; level++) changes.push({ cell, level, to });
  }
  return town.apply(changes);
}
