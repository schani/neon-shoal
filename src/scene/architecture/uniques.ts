import { NEON_FIGURES, NEON_NAMES, NEON_WORDS, type NeonName, neonShape, SCREEN_PROGRAMMES, type ScreenProgramme } from '../../engine';
import { hash } from '../../model';

/** Metres within which nothing is seen twice. */
const APART = 100;

interface Spot<T> {
  /** Walls with the same number show the same. */
  site: number;
  x: number;
  z: number;
  /** How well something would do here, about 0..1; undefined for never. */
  suits(what: T): number | undefined;
}

/** What hangs where, of things that must not meet their like. Settled for the whole town at once, so that it does not matter which house was drawn first. */
export class Uniques<T> {
  /** By room and edge. */
  private readonly spots = new Map<number, Spot<T>>();
  /** By site. */
  private shown: ReadonlyMap<number, T> = new Map();
  private open = false;

  /** `spare`: better the like far off than an empty spot. */
  constructor(
    private readonly all: readonly T[],
    private readonly spare = false,
  ) {}

  /** A room is drawn anew, or gone. */
  clear(room: number): void {
    for (let k = 0; k < 4; k++) if (this.spots.delete(room * 4 + k)) this.open = true;
  }

  /** What to show in a spot; nothing until all are settled. */
  ask(room: number, edge: number, spot: Spot<T>): T | undefined {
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
    const placed: Spot<T>[] = [];
    for (const s of [...sites.values()].sort((a, b) => hash(a.site, 440) - hash(b.site, 440) || a.site - b.site)) {
      const near = new Map<T, number>();
      for (const o of placed) {
        const d = Math.hypot(o.x - s.x, o.z - s.z);
        const what = shown.get(o.site)!;
        if (d < (near.get(what) ?? APART)) near.set(what, d);
      }
      let best: T | undefined;
      let most = -Infinity;
      this.all.forEach((what, i) => {
        const away = near.get(what);
        const fit = away !== undefined && !this.spare ? undefined : s.suits(what);
        if (fit === undefined) return;
        const score = fit + 0.3 * hash(s.site, i) - (away === undefined ? 0 : 9 - away / APART);
        if (score > most) [best, most] = [what, score];
      });
      if (best === undefined) continue;
      shown.set(s.site, best);
      placed.push(s);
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
export function neonSuits(field: NeonField, name: NeonName): number | undefined {
  if (NEON_NAMES.includes(name) && name.toUpperCase() !== field.house) return undefined;
  const { wide, high } = fitted(name, field);
  return Math.sqrt((wide * high) / (field.wide * field.high)) + (NEON_FIGURES.includes(name) ? 0.25 : 0);
}
