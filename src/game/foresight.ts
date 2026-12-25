import { findFormations, type Formation, LEVELS, Town } from '../model';

/** Milliseconds a trial may cost while the pointer is on the move. */
const BUDGET = 4;

/** Tries the next edit on a copy of the town to see which formation it would complete. */
export class Foresight {
  private readonly trial: Town;
  private key = '';
  private rested = 0;
  private wait = 0;
  private cost = 0;
  private pending = false;

  constructor(private readonly town: Town) {
    this.trial = new Town(town.grid);
  }

  /** Call every frame with the edit under the pointer. Undefined means no news; null means nothing would form. */
  update(dt: number, at: { cell: number; level: number; to: number } | null, now: readonly Formation[]): Formation | null | undefined {
    this.wait -= dt;
    const key = at ? `${at.cell},${at.level},${at.to}` : '';
    if (key !== this.key) {
      this.key = key;
      this.rested = 0;
      this.pending = !!at;
      return null;
    }
    this.rested += dt;
    if (!this.pending || !at || this.wait > 0 || this.rested < (this.cost > BUDGET ? 0.25 : 0.05)) return undefined;
    this.pending = false;
    const t0 = performance.now();
    const found = foresee(this.town, this.trial, at, now);
    this.cost = performance.now() - t0;
    this.wait = (this.cost / 1000) * 12;
    return found;
  }

  /** The town changed: whatever was foreseen is out of date. */
  reset(): void {
    this.key = '';
  }
}

/** The formation that this edit would add to those already there. */
export function foresee(town: Town, trial: Town, at: { cell: number; level: number; to: number }, now: readonly Formation[]): Formation | null {
  trial.rooms.set(town.rooms);
  trial.rooms[at.cell * LEVELS + at.level] = at.to;
  const known = new Set(now.map((f) => f.id));
  const fresh = findFormations(trial).filter((f) => !known.has(f.id) && !now.some((g) => g.kind === f.kind && g.cells.some((c) => f.cells.includes(c))));
  return fresh[0] ?? null;
}
