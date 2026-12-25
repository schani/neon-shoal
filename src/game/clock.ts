import { hash } from '../model';
import type { WeatherId } from './api';

const HOURS: readonly (readonly [until: number, name: string])[] = [
  [1.5, 'Last trains'],
  [4.5, 'Dead hours'],
  [6.5, 'Smog dawn'],
  [9.5, 'First shift'],
  [12, 'Late morning'],
  [14, 'White noon'],
  [16.5, 'Slow afternoon'],
  [18.5, 'Toxic gold'],
  [19.6, 'Violet dusk'],
  [20.9, 'Blue hour'],
  [23, 'Neon hour'],
  [24, 'Last orders'],
];

export const hourName = (hour: number): string => HOURS.find(([until]) => hour < until)?.[1] ?? HOURS[0]![1];

/** A full day in ten minutes. */
export const HOURS_PER_SECOND = 24 / 600;

/** Where weather tends to go next. Rain is common, storms are rare and short. */
const NEXT: Record<WeatherId, readonly WeatherId[]> = {
  clear: ['mist', 'drizzle', 'smog', 'clear'],
  mist: ['clear', 'drizzle', 'mist', 'downpour'],
  drizzle: ['clear', 'downpour', 'mist', 'smog'],
  downpour: ['storm', 'drizzle', 'mist'],
  smog: ['clear', 'mist'],
  storm: ['downpour', 'drizzle'],
};

/** Changes the weather every few hours of city time. */
export class WeatherDrift {
  private left = 4;
  private turn = 0;

  constructor(private readonly seed = Date.now() & 0xffff) {}

  /** The player chose the weather: leave it alone for a while. */
  hold(hours = 6): void {
    this.left = hours;
  }

  /** Returns the new weather when it changes. */
  advance(hours: number, now: WeatherId): WeatherId | null {
    this.left -= hours;
    if (this.left > 0) return null;
    this.turn++;
    const options = NEXT[now];
    const next = options[Math.floor(hash(this.seed, this.turn) * options.length)]!;
    this.left = next === 'storm' ? 1.2 : 2 + hash(this.seed, this.turn, 1) * 3.5;
    return next === now ? null : next;
  }
}
