import { Rng } from '../../../model';
import { bipolar, type Clip, clamp, Pole, RATE, smooth, Svf } from './dsp';

/** Impulse responses for the places a sound can be in. */
export interface Room {
  /** Seconds to -60 dB, at low and at high frequencies. */
  low: number;
  high: number;
  /** Seconds before the diffuse tail, and how long it takes to build. */
  gap: number;
  bloom: number;
  /** Early reflections: [seconds, gain, pan -1..1]. */
  early: readonly (readonly [number, number, number])[];
  /** Low cut in Hz. */
  cut: number;
  tail: number;
}

const flutter = (step: number, count: number, decay: number): [number, number, number][] => Array.from({ length: count }, (_, i) => [step * (i + 1) * (1 + 0.013 * (i % 3)), decay ** (i + 1), i % 2 ? 0.8 : -0.8]);

export const ROOMS = {
  /** Large soft hall the music sits in. */
  hall: { low: 6.2, high: 1.9, gap: 0.028, bloom: 0.09, cut: 140, tail: 1, early: [] },
  /** Open water: almost nothing comes back, and late. */
  sea: { low: 3.4, high: 0.9, gap: 0.075, bloom: 0.35, cut: 110, tail: 0.7, early: [[0.11, 0.16, -0.6], [0.19, 0.12, 0.7], [0.31, 0.08, -0.2]] },
  /** Two tall walls trading echoes. */
  canyon: { low: 2.6, high: 1.3, gap: 0.03, bloom: 0.06, cut: 120, tail: 0.75, early: flutter(0.031, 11, 0.74) },
  /** Four walls and a garden. */
  courtyard: { low: 1.5, high: 0.7, gap: 0.014, bloom: 0.02, cut: 130, tail: 0.8, early: [[0.011, 0.6, -0.5], [0.017, 0.5, 0.6], [0.023, 0.45, 0.1], [0.036, 0.35, -0.8], [0.047, 0.3, 0.8], [0.061, 0.2, -0.2]] },
  /** Low ceiling, hard floor. */
  passage: { low: 1.05, high: 0.75, gap: 0.004, bloom: 0.006, cut: 170, tail: 0.9, early: [[0.004, 0.8, -0.3], [0.007, 0.75, 0.4], [0.0115, 0.6, -0.7], [0.016, 0.5, 0.6], [0.022, 0.4, 0]] },
} satisfies Record<string, Room>;

export type RoomId = keyof typeof ROOMS;

export function impulse(room: Room, seed: number): Clip {
  const n = Math.ceil(room.low * 1.05 * RATE);
  const channels = [0, 1].map((side) => {
    const rng = new Rng(seed * 2 + side);
    const split = new Pole(RATE, 900);
    const split2 = new Pole(RATE, 4200);
    const cut = new Svf(RATE, room.cut, 0.7);
    const top = new Pole(RATE, 9000);
    const out = new Float32Array(n);
    const mid = Math.sqrt(room.low * room.high);
    for (let i = 0; i < n; i++) {
      const t = i / RATE;
      const s = t - room.gap;
      if (s > 0) {
        const v = bipolar(rng);
        const lo = split.run(v);
        const m = split2.run(v) - lo;
        const hi = v - lo - m;
        const k = (rt: number) => 10 ** ((-3 * s) / rt);
        out[i] = (lo * 1.5 * k(room.low) + m * k(mid) + hi * 0.7 * k(room.high)) * smooth(0, room.bloom, s) * room.tail * clamp((n - i) / 4000, 0, 1);
      }
    }
    for (const [at, g, pan] of room.early) {
      const j = Math.round(at * RATE) + (side ? Math.round(pan * 14) : 0);
      const a = g * Math.sqrt(0.5 * (1 + (side ? pan : -pan) * 0.8)) * 5;
      // A reflection is a small cluster, not a click.
      for (let d = 0; d < 40; d++) if (j + d < n && j + d >= 0) out[j + d] = out[j + d]! + a * bipolar(rng) * Math.exp(-d / 12);
    }
    for (let i = 0; i < n; i++) out[i] = top.run(cut.run(out[i]!).high);
    return out;
  });
  // Unit energy: every room returns the same loudness, so sends stay comparable.
  let e = 0;
  for (const c of channels) for (const x of c) e += (x * x) / 2;
  const k = 1 / Math.sqrt(e);
  for (const c of channels) for (let i = 0; i < n; i++) c[i] = c[i]! * k;
  return { rate: RATE, channels };
}
