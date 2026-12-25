import { computeFields, type Fields, findFormations, type Formation, LEVELS, Town } from '../model';

/** Milliseconds a trial may cost while the pointer is on the move. */
const BUDGET = 4;
/** How long the pointer rests before the people are asked too. */
const PONDER = 0.22;

export interface Trial {
  cell: number;
  level: number;
  to: number;
}

/** What the next edit would lead to. */
export interface Outcome {
  town: Town;
  formations: readonly Formation[];
  /** The formation it would add, if any. */
  fresh: Formation | null;
}

/** Tries the next edit on a copy of the town: first which formation it would complete, then, a frame later, what it does to the fields. */
export class Foresight {
  private readonly trial: Town;
  private key = '';
  private rested = 0;
  private wait = 0;
  private cost = 0;
  private stage: 'done' | 'shape' | 'fields' = 'done';
  private outcome: Outcome | null = null;

  constructor(private readonly town: Town) {
    this.trial = new Town(town.grid);
  }

  /**
   * Call every frame with the edit under the pointer. Undefined means no news; null means the pointer moved on.
   * An outcome comes twice, the second time with fields.
   */
  update(dt: number, at: Trial | null, now: readonly Formation[]): (Outcome & { fields?: Fields }) | null | undefined {
    this.wait -= dt;
    const key = at ? `${at.cell},${at.level},${at.to}` : '';
    if (key !== this.key) {
      this.key = key;
      this.rested = 0;
      this.stage = at ? 'shape' : 'done';
      return null;
    }
    this.rested += dt;
    if (this.stage === 'done' || !at || this.wait > 0) return undefined;
    const t0 = performance.now();
    if (this.stage === 'shape') {
      if (this.rested < (this.cost > BUDGET ? PONDER : 0.05)) return undefined;
      this.outcome = foresee(this.town, this.trial, at, now);
      this.stage = 'fields';
      this.cost = performance.now() - t0;
      this.wait = (this.cost / 1000) * 12;
      return this.outcome;
    }
    if (this.rested < PONDER) return undefined;
    this.stage = 'done';
    return { ...this.outcome!, fields: computeFields(this.trial, this.outcome!.formations) };
  }

  /** The town changed: whatever was foreseen is out of date. */
  reset(): void {
    this.key = '';
    this.stage = 'done';
  }
}

/** The town after this edit, and the formation it would add to those already there. */
export function foresee(town: Town, trial: Town, at: Trial, now: readonly Formation[]): Outcome {
  trial.rooms.set(town.rooms);
  trial.rooms[at.cell * LEVELS + at.level] = at.to;
  const known = new Set(now.map((f) => f.id));
  const formations = findFormations(trial);
  const fresh = formations.find((f) => !known.has(f.id) && !now.some((g) => g.kind === f.kind && g.cells.some((c) => f.cells.includes(c))));
  return { town: trial, formations, fresh: fresh ?? null };
}
