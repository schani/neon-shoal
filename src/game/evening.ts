import type { WeatherId } from './api';

/** Hours that pass with every stroke of building, and with how many it ends. */
const PACE = 0.055;
const LAST = 40;
/** Hours a second while it catches up. */
const HURRY = 0.06;
/** The weather from the n-th stroke on. */
export const FIRST_WEATHER: WeatherId = 'clear';
const TURNS: Readonly<Record<number, WeatherId>> = { 6: 'drizzle', 20: 'clear' };
/** The stroke at which a house strikes its signs, and seconds until its last room stands. */
const [SIGN, STANDS] = [12, 0.9];

/** The first evening goes on as the first town grows: a shower comes and goes, and by its fortieth stroke it is night. */
export class Evening {
  private strokes = 0;
  private owed = 0;
  private sign = Infinity;

  /** The player has built something. Tells which weather that brings. */
  stroke(): WeatherId | null {
    if (++this.strokes > LAST) return null;
    this.owed += PACE;
    if (this.strokes === SIGN) this.sign = STANDS;
    return TURNS[this.strokes] ?? null;
  }

  /** True once, when it is time for the signs. */
  strikes(dt: number): boolean {
    if ((this.sign -= dt) > 0) return false;
    this.sign = Infinity;
    return true;
  }

  /** Hours that pass in `dt` seconds. */
  advance(dt: number): number {
    const hours = Math.min(this.owed, dt * HURRY);
    this.owed -= hours;
    return hours;
  }
}
