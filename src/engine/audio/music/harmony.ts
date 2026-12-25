import type { Rng } from '../../../model';

/** Pitches relative to the tonic of a minor key. */
export interface Chord {
  /** Semitones above the tonic. */
  root: number;
  /** Semitones above the root, lowest first. */
  tones: readonly number[];
}

export interface Harmony {
  /** Pitch class of the tonic, 0..11. */
  key: number;
  chord: Chord;
}

const M9 = [0, 4, 7, 11, 14];
const M7 = [0, 4, 7, 11];
const M6 = [0, 4, 7, 9, 14];
const LYDIAN = [0, 4, 7, 11, 18];
const ADD9 = [0, 4, 7, 14];
const m9 = [0, 3, 7, 10, 14];
const m7 = [0, 3, 7, 10];
const m11 = [0, 3, 10, 14, 17];
const mAdd9 = [0, 3, 7, 14];
const OPEN = [0, 7, 14, 19];
const SUS = [0, 5, 7, 10, 14];
const FIFTH = [0, 7, 12];

const QUALITY = { M9, M7, M6, LYDIAN, ADD9, m9, m7, m11, mAdd9, OPEN, SUS, FIFTH };
const DEGREE = { i: 0, bII: 1, bIII: 3, iv: 5, v: 7, bVI: 8, bVII: 10 };

/** Parse "i:m9 iv:m9 bVI:M9 v:m7". */
export const changes = (text: string): readonly Chord[] =>
  text.split(' ').map((c) => {
    const [degree, quality] = c.split(':') as [keyof typeof DEGREE, keyof typeof QUALITY];
    return { root: DEGREE[degree], tones: QUALITY[quality] };
  });

export const MINOR_PENTATONIC = [0, 3, 5, 7, 10] as const;
export const HIRAJOSHI = [0, 2, 3, 7, 8] as const;
const NATURAL_MINOR: readonly number[] = [0, 2, 3, 5, 7, 8, 10];

/** All pitches of a scale between two notes, low to high. */
export function ladder(key: number, scale: readonly number[], from: number, to: number): number[] {
  const out: number[] = [];
  for (let m = from; m <= to; m++) if (scale.includes((((m - key) % 12) + 12) % 12)) out.push(m);
  return out;
}

export const chordClasses = ({ key, chord }: Harmony): number[] => [...new Set(chord.tones.map((t) => (key + chord.root + t) % 12))];

/** Pitch nearest to `midi` whose class is one of `classes`. */
export function snap(midi: number, classes: readonly number[]): number {
  for (let d = 0; d < 12; d++) for (const m of [Math.round(midi) + d, Math.round(midi) - d]) if (classes.includes(((m % 12) + 12) % 12)) return m;
  return Math.round(midi);
}

/** The scale melodies move in: pentatonic, or the natural minor where a chord leaves it. */
export const melodyScale = ({ key, chord }: Harmony, scale: readonly number[] = MINOR_PENTATONIC): number[] => {
  const classes = scale.map((s) => (key + s) % 12);
  // Outside chords (the Phrygian step) pull the clashing scale tone with them.
  for (const c of chordClasses({ key, chord })) {
    if (NATURAL_MINOR.includes((c - key + 12) % 12)) continue;
    const i = classes.findIndex((s) => (s - c + 12) % 12 === 1 || (c - s + 12) % 12 === 1);
    if (i >= 0) classes[i] = c;
  }
  return classes;
};

export const bassNote = ({ key, chord }: Harmony): number => {
  const m = 24 + key + chord.root;
  return m < 29 ? m + 12 : m > 40 ? m - 12 : m;
};

/**
 * Spread a chord over a register with the least movement from the previous voicing,
 * open at the bottom, without semitone clusters.
 */
export function voice(h: Harmony, count: number, low: number, high: number, previous: readonly number[], rng: Rng): number[] {
  const { tones } = h.chord;
  // The bass has the root; colour tones matter more up here.
  const wanted = tones.length > count ? tones.slice(tones.length - count) : tones;
  const options = wanted.map((t) => {
    const out: number[] = [];
    for (let m = low; m <= high; m++) if ((m - h.key - h.chord.root - t) % 12 === 0) out.push(m);
    return out;
  });
  let best: number[] = [];
  let bestCost = Infinity;
  const middle = (low + high) / 2;
  const colour = wanted.filter((t) => t > 12 || t === 5).map((t) => (h.key + h.chord.root + t) % 12);
  const walk = (i: number, acc: number[]) => {
    if (i < options.length) {
      for (const m of options[i]!) walk(i + 1, [...acc, m]);
      return;
    }
    const v = acc.toSorted((a, b) => a - b);
    let cost = Math.abs(v.reduce((a, m) => a + m, 0) / v.length - middle) * 0.7 + rng.next() * 1.5;
    // Ninths and elevenths float; they do not carry a chord.
    if (colour.includes(v[0]! % 12)) cost += 9;
    for (let k = 1; k < v.length; k++) {
      const gap = v[k]! - v[k - 1]!;
      if (gap < 2) cost += gap === 0 ? 30 : 12;
      if (v[k - 1]! < 53 && gap < 5) cost += 6;
      if (gap > 11) cost += (gap - 11) * 1.2;
    }
    for (const m of v) cost += previous.length ? Math.min(...previous.map((p) => Math.abs(p - m))) * 1.1 : 0;
    if (cost < bestCost) {
      bestCost = cost;
      best = v;
    }
  };
  walk(0, []);
  return best;
}
