import type { Model, Waterline } from '../../engine';
import type { Handling } from './ship';

export type Hull = Extract<Model, 'sampan' | 'tug' | 'waterTaxi' | 'ferry' | 'barge'>;

export interface Build {
  how: Handling;
  /** Metres it reaches into the water. */
  draught: number;
  /** Seconds in which it rolls from side to side and back. */
  roll: number;
  cruise: number;
  /** Metres of water it wants to either side at sea. */
  room: number;
  /** The more, the sooner others make way for it. */
  weight: number;
  /** How hard it stirs the water at its cruising speed. */
  wash: number;
  line: Waterline;
}

/** Sizes are those of the models; the rest is usual for harbour craft of that size. A sampan is steered by swinging its long-tailed motor, a tug has its propellers on turntables, the ferry one at either end. */
export const HULLS: Record<Hull, Build> = {
  sampan: {
    how: { length: 7.2, beam: 2.1, top: 2.9, thrust: 0.32, answer: 0.7, gain: 1.5, lag: 0.9, helm: 0.61, swing: 0.5, shove: 0.12, twist: 0.12, tender: 0.1 },
    draught: 0.32, roll: 2.7, cruise: 1.9, room: 5.5, weight: 1, wash: 0.25, line: { bow: 2.93, stern: 3.28, beam: 1.08, entry: 0.25, tail: 0.6 },
  },
  waterTaxi: {
    how: { length: 8.8, beam: 2.8, top: 6.6, thrust: 0.75, answer: 0.8, gain: 1.25, lag: 1, helm: 0.61, swing: 0.5, shove: 0.14, twist: 0.1, tender: 0.075 },
    draught: 0.5, roll: 2.9, cruise: 4.6, room: 7, weight: 1.5, wash: 0.4, line: { bow: 4.25, stern: 4.44, beam: 1.42, entry: 0.36, tail: 0.8 },
  },
  tug: {
    how: { length: 13.6, beam: 5, top: 5.4, thrust: 0.42, answer: 1.6, gain: 1.35, lag: 1.1, helm: 0.61, swing: 0.2, shove: 0.08, twist: 0.035, tender: 0.06 },
    draught: 1.9, roll: 4.4, cruise: 3.4, room: 9, weight: 3, wash: 0.42, line: { bow: 6.7, stern: 6.6, beam: 2.57, entry: 0.5, tail: 0.9 },
  },
  ferry: {
    how: { length: 25.4, beam: 8.4, top: 5.6, thrust: 0.19, answer: 2.5, gain: 1.3, lag: 1.05, helm: 0.61, swing: 0.14, shove: 0.045, twist: 0.0065, tender: 0.05 },
    draught: 1.7, roll: 6.2, cruise: 3.9, room: 13, weight: 8, wash: 0.44, line: { bow: 12.87, stern: 12.86, beam: 4.25, entry: 0.27, tail: 0.4 },
  },
  barge: {
    how: { length: 29.2, beam: 9.6, top: 3.6, thrust: 0.07, answer: 3, gain: 0.95, lag: 1.5, helm: 0.61, swing: 0.07, shove: 0.02, twist: 0.0025, tender: 0.04 },
    draught: 2.1, roll: 6.8, cruise: 2.4, room: 16, weight: 10, wash: 0.38, line: { bow: 14.3, stern: 14.7, beam: 4.86, entry: 0.02, tail: 1 },
  },
};
