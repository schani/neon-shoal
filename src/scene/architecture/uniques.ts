import { NEON_FIGURES, NEON_NAMES, NEON_WORDS, type NeonName, neonShape, SCREEN_PROGRAMMES, type ScreenProgramme } from '../../engine';
import { hash } from '../../model';

/** As good as so many metres between two walls: that they look opposite ways, so that nobody sees both. */
const BACK_TO_BACK = 250;

interface Place {
  x: number;
  z: number;
  /** Which way it looks, radians. */
  yaw?: number;
}

interface Shown<T> extends Place {
  what: T;
}

interface Spot extends Place {
  /** Walls with the same number show the same. */
  site: number;
  field?: NeonField;
}

/** All there is to know of what hangs where. */
export interface Hung<T> {
  /** By room and edge. */
  spots: Map<number, Spot>;
  /** By site. */
  shown: ReadonlyMap<number, T>;
  others: readonly Shown<T>[];
}

/** What hangs where, of things that must not meet their like. Settled for the whole town at once, so that it does not matter which house was drawn first. */
export class Uniques<T> {
  private spots: Hung<T>['spots'] = new Map();
  private shown: Hung<T>['shown'] = new Map();
  private others: Hung<T>['others'] = [];
  private open = false;

  /**
   * Nothing is seen twice within `apart` metres. `spare`: better the like as far off as can be than an empty spot.
   * `suits`: how well something would do in a spot, about 0..1; undefined for never.
   */
  constructor(
    private readonly all: readonly T[],
    private readonly suits: (what: T, spot: Spot) => number | undefined,
    private readonly apart = 100,
    private readonly spare = false,
  ) {}

  get hung(): Hung<T> {
    const { spots, shown, others } = this;
    return { spots, shown, others };
  }

  /** As settled elsewhere. */
  adopt({ spots, shown, others }: Hung<T>): void {
    [this.spots, this.shown, this.others, this.open] = [spots, shown, others, false];
  }

  /** What others show, and keep. */
  heed(others: readonly Shown<T>[]): void {
    const alike = others.length === this.others.length && others.every((o, i) => (['what', 'x', 'z', 'yaw'] as const).every((k) => o[k] === this.others[i]![k]));
    if (alike) return;
    this.others = others;
    this.open = true;
  }

  /** A room is drawn anew, or gone. */
  clear(room: number): void {
    for (let k = 0; k < 4; k++) if (this.spots.delete(room * 4 + k)) this.open = true;
  }

  /** What to show in a spot; nothing until all are settled. */
  ask(room: number, edge: number, spot: Spot): T | undefined {
    this.spots.set(room * 4 + edge, spot);
    this.open = true;
    return this.shown.get(spot.site);
  }

  /** What the walls of a room show, for its key. */
  key(room: number): number {
    let h = 0;
    for (let k = 0; k < 4; k++) {
      const spot = this.spots.get(room * 4 + k);
      if (spot) h = h * 97 + this.all.indexOf(this.shown.get(spot.site)!) + 1;
    }
    return h;
  }

  /** Decides for every spot. Returns the rooms that show something else than before. */
  settle(): number[] {
    if (!this.open) return [];
    this.open = false;
    const sites = new Map([...this.spots.values()].map((s) => [s.site, s]));
    const before = this.shown;
    const shown = new Map<number, T>();
    const placed = [...this.others];
    for (const s of [...sites.values()].sort((a, b) => hash(a.site, 440) - hash(b.site, 440) || a.site - b.site)) {
      const near = new Map<T, number>();
      for (const o of placed) {
        const d = Math.hypot(o.x - s.x, o.z - s.z) + BACK_TO_BACK * Math.max(0, -Math.cos((o.yaw ?? 0) - (s.yaw ?? 0)));
        if (d < (near.get(o.what) ?? this.apart)) near.set(o.what, d);
      }
      let best: T | undefined;
      let most = -Infinity;
      this.all.forEach((what, i) => {
        const away = near.get(what);
        const fit = away !== undefined && !this.spare ? undefined : this.suits(what, s);
        if (fit === undefined) return;
        const score = fit + 0.3 * hash(s.site, i) - (away === undefined ? 0 : 20 * (1 - away / this.apart) + 9);
        if (score > most) [best, most] = [what, score];
      });
      if (best === undefined) continue;
      shown.set(s.site, best);
      placed.push({ what: best, x: s.x, z: s.z, yaw: s.yaw });
    }
    this.shown = shown;
    return [...new Set([...this.spots].filter(([, { site }]) => shown.get(site) !== before.get(site)).map(([id]) => Math.floor(id / 4)))];
  }
}

/** What films are shown for, without the running lines. */
export const FILMS: readonly ScreenProgramme[] = SCREEN_PROGRAMMES.filter((p) => p !== 'ticker');

/** Room on a wall for a drawing in neon: where, how many metres, and the name of the house. */
export interface NeonField {
  x: number;
  z: number;
  wide: number;
  high: number;
  house: string;
}

/** A drawing as large as a field allows; `size` is metres to its square. */
export function fitted(name: NeonName, { wide, high }: Pick<NeonField, 'wide' | 'high'>): { size: number; wide: number; high: number } {
  const [x0, y0, x1, y1] = neonShape(name).box;
  const size = Math.min(wide / (x1 - x0), high / (y1 - y0), 6.4);
  return { size, wide: size * (x1 - x0), high: size * (y1 - y0) };
}

export const NEONS: readonly NeonName[] = [...NEON_FIGURES, ...NEON_WORDS, ...NEON_NAMES];
/** Rather figures than words, and no name but that of the house. */
export function neonSuits(name: NeonName, { field }: { field?: NeonField }): number | undefined {
  if (!field) return undefined;
  if (NEON_NAMES.includes(name) && name.toUpperCase() !== field.house) return undefined;
  const { wide, high } = fitted(name, field);
  return Math.sqrt((wide * high) / (field.wide * field.high)) + (NEON_FIGURES.includes(name) ? 0.25 : 0);
}
