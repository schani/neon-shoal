import type { Rng } from '../../../model';
import type { DrumId, ToneId } from '../bake/tones';
import { type Chord, changes, HIRAJOSHI, MINOR_PENTATONIC } from './harmony';

export type DrumVoice = 'kickSoft' | 'kickDeep' | 'brush' | 'snare' | 'rim' | 'clap' | 'hat' | 'hatOpen' | 'shaker' | 'tick' | 'metal';
/** Numbered recordings of a drum are played at random. */
export const DRUM_TAKES: Record<DrumVoice, readonly DrumId[]> = {
  kickSoft: ['kickSoft'],
  kickDeep: ['kickDeep'],
  brush: ['brush0', 'brush1', 'brush2'],
  snare: ['snare0', 'snare1'],
  rim: ['rim'],
  clap: ['clap'],
  hat: ['hat0', 'hat1', 'hat2'],
  hatOpen: ['hatOpen'],
  shaker: ['shaker0', 'shaker1'],
  tick: ['tick'],
  metal: ['metal0', 'metal1', 'metal2', 'metal3'],
};

/** What an idiom sees while writing one bar. */
export interface Pen {
  readonly rng: Rng;
  /** 0..1: how much is going on. */
  readonly energy: number;
  /** Bar within the 8-bar phrase. */
  readonly bar: number;
  /** Chord starts on this bar. */
  readonly fresh: boolean;
  /** Chord tones in the middle register, low to high. */
  readonly voicing: readonly number[];
  readonly bass: number;
  /** Scale from the low 50s up. */
  readonly scale: readonly number[];
  /** A choice in 0..n-1 that stays the same through the phrase. */
  steady(n: number, salt?: number): number;
  note(id: ToneId, beat: number, midi: number, gain: number, beats?: number, pan?: number): void;
  hit(id: DrumVoice, beat: number, gain: number, pan?: number): void;
  /** Chord spread by a few milliseconds. */
  strum(id: ToneId, beat: number, notes: readonly number[], gain: number, beats: number): void;
}

export interface Idiom {
  bpm: number;
  /** Position of the off-sixteenth, 0.5 straight. */
  swing: number;
  /** Bars per chord. */
  pace: number;
  pad: 'warm' | 'choir' | 'cold';
  padGain: number;
  /** Pads chopped in time. */
  gated: boolean;
  /** Vinyl dust 0..1. */
  dust: number;
  /** From dark to bright. */
  progressions: readonly (readonly Chord[])[];
  scale: readonly number[];
  lead: ToneId;
  /** Lowest note of the melody register. */
  leadFrom: number;
  comp(p: Pen): void;
  low(p: Pen): void;
  beat(p: Pen): void;
}

/** Spread k hits as evenly as possible over n steps. */
export const euclid = (k: number, n: number, turn = 0): boolean[] => Array.from({ length: n }, (_, i) => (((i + turn) % n) * k) % n < k);

const cycle = <T>(xs: readonly T[], i: number): T => xs[((i % xs.length) + xs.length) % xs.length]!;

/** Dusty minor ninths on an old electric piano, boom-bap at half speed. */
const stacks: Idiom = {
  bpm: 73,
  swing: 0.59,
  pace: 1,
  pad: 'warm',
  padGain: 0.55,
  gated: false,
  dust: 1,
  progressions: [changes('i:m9 iv:m9 bVI:M9 v:m7'), changes('iv:m9 i:m9 bVI:M7 v:m7'), changes('i:m9 bIII:M7 bVI:M9 bVII:SUS'), changes('bVI:M9 v:m7 iv:m9 bIII:M9')],
  scale: MINOR_PENTATONIC,
  lead: 'bell',
  leadFrom: 69,
  comp(p) {
    const hits = [[[0, 1.7], [2.5, 1.4]], [[0, 3.4]], [[0, 1.1], [1.5, 2]], [[0.5, 1.4], [2.5, 1.5]]][p.steady(4)]!;
    for (const [at, len] of hits as [number, number][]) if (at === 0 || p.rng.chance(0.55 + p.energy * 0.4)) p.strum('ep', at, p.voicing, p.rng.range(0.5, 0.75) * (at ? 0.75 : 1), len);
    if (p.energy > 0.35 && p.rng.chance(0.45)) p.note('ep', p.rng.pick([1.75, 3.25, 3.5]), p.voicing.at(-1)! + p.rng.pick([0, 12]), 0.38, 1);
  },
  low(p) {
    p.note('sub', 0, p.bass, 0.95, 1.6);
    if (p.energy > 0.4) p.note('sub', 2.5, p.rng.chance(0.6) ? p.bass : p.bass + 7, 0.75, 0.9);
    if (p.energy > 0.55 && p.rng.chance(0.35)) p.note('sub', 3.5, p.bass + p.rng.pick([12, 7]), 0.6, 0.4);
  },
  beat(p) {
    p.hit('kickSoft', 0, 0.95);
    if (p.rng.chance(0.8)) p.hit('kickSoft', 2.5, 0.8);
    if (p.rng.chance(0.2)) p.hit('kickSoft', 1.75, 0.5);
    if (p.energy > 0.5) for (const b of [1, 3]) p.hit(p.steady(2, 1) ? 'snare' : 'brush', b, 0.85);
    else p.hit('rim', 3, 0.5, 0.2);
    for (let i = 0; i < 8; i++) if (p.rng.chance(i % 2 ? 0.75 : 0.95)) p.hit('hat', i / 2, (i % 2 ? 0.42 : 0.62) * p.rng.range(0.7, 1), 0.15);
    if (p.energy > 0.6) for (const b of [0.75, 1.75, 2.75, 3.75]) if (p.rng.chance(0.25)) p.hit('hat', b, 0.25, 0.15);
    if (p.bar === 7 && p.rng.chance(0.6)) p.hit('hatOpen', 3.5, 0.45, 0.15);
  },
};

/** Koto figures over a lazy beat. */
const yokocho: Idiom = {
  bpm: 77,
  swing: 0.6,
  pace: 2,
  pad: 'choir',
  padGain: 0.42,
  gated: false,
  dust: 0.7,
  progressions: [changes('i:mAdd9 bVI:M7 iv:m7 v:m7'), changes('i:OPEN bVII:SUS bVI:M9 i:mAdd9'), changes('bVI:M7 bVII:M6 i:mAdd9 bIII:M7')],
  scale: HIRAJOSHI,
  lead: 'koto',
  leadFrom: 67,
  comp(p) {
    const s = p.scale;
    const base = s.findIndex((m) => m >= 55);
    if (p.bar % 4 === 0) {
      // A sweep across the strings that gathers speed.
      const n = 5 + p.steady(3);
      for (let i = 0; i < n; i++) p.note('koto', 0.62 * (1 - (1 - i / n) ** 1.4), cycle(s, base + i), 0.34 + 0.36 * (i / n), 2, -0.35 + 0.1 * i);
      p.note('koto', 1.5, cycle(s, base + n), 0.7, 3, 0.2);
    } else {
      let i = base + 3 + p.steady(4, p.bar);
      for (const b of [0, 0.75, 1.5, 2, 2.75, 3.25]) {
        if (!p.rng.chance(b === 0 ? 0.7 : 0.18 + p.energy * 0.42)) continue;
        p.note('koto', b, cycle(s, i), p.rng.range(0.4, 0.68), 2, p.rng.range(-0.4, 0.4));
        i += p.rng.pick([-2, -1, 1, 1, 2]);
      }
    }
    if (p.energy > 0.35 && p.fresh) p.strum('ep', 0, p.voicing.slice(0, 3), 0.32, 3);
  },
  low(p) {
    p.note('sub', 0, p.bass, 0.9, 2.2);
    if (p.energy > 0.45 && p.rng.chance(0.7)) p.note('sub', 2.75, p.bass + (p.rng.chance(0.4) ? 7 : 0), 0.7, 0.9);
  },
  beat(p) {
    p.hit('kickSoft', 0, 0.9);
    p.hit('kickSoft', p.steady(2) ? 2.5 : 1.75, 0.65);
    for (const b of [1, 3]) p.hit(p.energy > 0.6 ? 'snare' : 'rim', b, p.energy > 0.6 ? 0.6 : 0.55, -0.15);
    for (let i = 0; i < 16; i++) if (p.rng.chance(i % 4 === 2 ? 0.9 : 0.4)) p.hit('shaker', i / 4, (i % 4 === 2 ? 0.55 : 0.28) * p.rng.range(0.7, 1), 0.3);
    if (p.rng.chance(0.3)) p.hit('tick', p.rng.pick([0.75, 2.25, 3.75]), 0.4, -0.5);
  },
};

/** Cold air, held for a long time. */
const spire: Idiom = {
  bpm: 66,
  swing: 0.5,
  pace: 2,
  pad: 'cold',
  padGain: 0.62,
  gated: false,
  dust: 0,
  progressions: [changes('i:OPEN bVI:LYDIAN i:m11 bVII:SUS'), changes('i:m9 bIII:M9 bVII:ADD9 iv:SUS'), changes('bVI:LYDIAN bVII:ADD9 bIII:M9 i:OPEN')],
  scale: MINOR_PENTATONIC,
  lead: 'glass',
  leadFrom: 72,
  comp(p) {
    const high = p.voicing.map((m) => m + 12);
    for (const b of [0.75, 1.5, 2.25, 3, 3.75]) if (p.rng.chance(0.14 + p.energy * 0.3)) p.note('glass', b, p.rng.pick(high) + (p.rng.chance(0.2) ? 12 : 0), p.rng.range(0.3, 0.6), 4, p.rng.range(-0.7, 0.7));
  },
  low(p) {
    if (p.fresh) p.note('sub', 0, p.bass, 0.8, 7);
  },
  beat(p) {
    p.hit('kickSoft', 0, 0.7);
    p.hit('kickSoft', 0.75, 0.38);
    for (let i = 0; i < 16; i++) if (p.rng.chance(i % 8 === 6 ? 0.6 : 0.13)) p.hit('tick', i / 4, p.rng.range(0.25, 0.6), p.rng.range(-0.8, 0.8));
    if (p.energy > 0.6 && p.bar % 2) p.hit('clap', 2, 0.32);
  },
};

/** Drones, struck tubes and machine rhythms that never quite line up. */
const foundry: Idiom = {
  bpm: 70,
  swing: 0.52,
  pace: 2,
  pad: 'warm',
  padGain: 0.62,
  gated: false,
  dust: 0.25,
  progressions: [changes('i:FIFTH i:mAdd9 bII:M7 i:FIFTH'), changes('i:FIFTH bVII:FIFTH bVI:M7 i:mAdd9'), changes('i:mAdd9 iv:m7 bVI:M7 bVII:ADD9')],
  scale: MINOR_PENTATONIC,
  lead: 'pipe',
  leadFrom: 60,
  comp(p) {
    // Seven notes against sixteen steps: the figure shifts every bar.
    const [root, fifth, octave] = [p.bass + 12, p.bass + 19, p.bass + 24];
    const row = [root, fifth, octave, fifth, p.voicing[1]!, octave, p.voicing[0]!];
    const steps = euclid(5, 16, p.steady(16));
    let k = p.bar * 5;
    steps.forEach((on, i) => {
      if (on && p.rng.chance(0.55 + p.energy * 0.4)) p.note('pipe', i / 4, cycle(row, k), p.rng.range(0.35, 0.65), 1.4, ((k % 3) - 1) * 0.4);
      if (on) k++;
    });
  },
  low(p) {
    p.note('sub', 0, p.bass, 0.95, 1.2);
    p.note('sub', 1.5, p.bass, 0.7, 0.9);
    if (p.energy > 0.5) p.note('sub', 3, p.bass, 0.7, 0.7);
  },
  beat(p) {
    p.hit('kickDeep', 0, 0.85);
    p.hit('kickDeep', 2.75, 0.6);
    euclid(7, 16, p.steady(16, 3)).forEach((on, i) => {
      if (on && p.rng.chance(0.8)) p.hit('metal', i / 4, p.rng.range(0.25, 0.55), p.rng.range(-0.6, 0.6));
    });
    if (p.energy > 0.5) p.hit('snare', 3, 0.6, 0.1);
    for (const b of [0.5, 1.5, 2.5, 3.5]) if (p.rng.chance(0.6)) p.hit('shaker', b, 0.4, -0.3);
  },
};

/** Two mallet players in a greenhouse. */
const canopy: Idiom = {
  bpm: 75,
  swing: 0.53,
  pace: 2,
  pad: 'choir',
  padGain: 0.52,
  gated: false,
  dust: 0,
  progressions: [changes('iv:m9 i:m7 bVI:M9 bIII:M6'), changes('bIII:M9 bVII:M6 iv:m9 bVI:M7'), changes('bIII:M9 iv:m9 bIII:M6 bVII:SUS')],
  scale: MINOR_PENTATONIC,
  lead: 'mallet',
  leadFrom: 72,
  comp(p) {
    const up = [...p.voicing, p.voicing[0]! + 12];
    const shape = p.steady(3);
    for (let i = 0; i < 8; i++) {
      const j = shape === 0 ? i % 3 : shape === 1 ? [0, 2, 1, 3, 2, 4, 1, 3][i]! : (i * 2) % 5;
      if (p.rng.chance(0.5 + p.energy * 0.45)) p.note('mallet', i / 2, cycle(up, j), (i % 3 === 0 ? 0.66 : 0.45) * p.rng.range(0.8, 1), 1, -0.4);
      // The second player fills the gaps an octave up.
      if (p.energy > 0.3 && p.rng.chance((p.energy - 0.2) * 0.8)) p.note('mallet', i / 2 + 0.25, cycle(up, j + 2) + 12, 0.34 * p.rng.range(0.7, 1), 1, 0.45);
    }
  },
  low(p) {
    p.note('sub', 0, p.bass, 0.85, 1.8);
    if (p.energy > 0.4) p.note('sub', 2, p.bass + (p.bar % 2 ? 7 : 0), 0.65, 1.5);
  },
  beat(p) {
    p.hit('kickSoft', 0, 0.8);
    p.hit('kickSoft', 2, 0.6);
    for (let i = 0; i < 8; i++) p.hit('shaker', i / 2, (i % 2 ? 0.55 : 0.32) * p.rng.range(0.8, 1), 0.25);
    euclid(3, 8, p.steady(8)).forEach((on, i) => on && p.hit('rim', i / 2, 0.36, -0.35));
    if (p.energy > 0.6) p.hit('brush', 3, 0.6);
  },
};

/** Gated chords and a running arpeggio under pastel tubes. */
const vapor: Idiom = {
  bpm: 84,
  swing: 0.5,
  pace: 2,
  pad: 'warm',
  padGain: 0.6,
  gated: true,
  dust: 0,
  progressions: [changes('i:m9 bVI:M7 iv:m7 bVII:SUS'), changes('bVI:M7 bVII:ADD9 i:m7 i:m9'), changes('i:m7 bVI:M7 bIII:M7 bVII:ADD9')],
  scale: MINOR_PENTATONIC,
  lead: 'pluck',
  leadFrom: 67,
  comp(p) {
    const notes = [...p.voicing, ...p.voicing.map((m) => m + 12)];
    const sixteenths = p.energy > 0.4;
    // The arpeggio swells up and sinks back over the phrase.
    const swell = 0.35 + 0.65 * Math.sin((Math.PI * (p.bar + 0.5)) / 8) ** 2;
    const n = sixteenths ? 16 : 8;
    const shape = p.steady(4);
    const span = notes.length - 1;
    for (let i = 0; i < n; i++) {
      const j = p.bar * n + i;
      const k = [span - (j % notes.length), Math.abs(((j + span) % (span * 2)) - span), (j * 3) % notes.length, ((j % 3) * 2 + Math.floor(j / 6)) % notes.length][shape]!;
      if (p.rng.chance(0.86)) p.note('pluck', (i * 4) / n, notes[k]!, (i % 3 === 0 ? 0.5 : 0.32) * swell, 0.7, Math.sin(j * 0.7) * 0.5);
    }
  },
  low(p) {
    if (p.energy < 0.5) {
      p.note('sub', 0, p.bass, 0.85, 3.4);
      return;
    }
    for (let i = 0; i < 8; i++) p.note('bass', i / 2, p.bass + (i % 4 === 3 ? 12 : 0), i % 2 ? 0.55 : 0.75, 0.42);
  },
  beat(p) {
    for (const b of p.energy > 0.6 ? [0, 1, 2, 3] : [0, 2.5]) p.hit('kickDeep', b, 0.78);
    for (const b of [1, 3]) p.hit('clap', b, 0.62);
    for (let i = 0; i < 8; i++) p.hit(i % 2 && p.rng.chance(0.15) ? 'hatOpen' : 'hat', i / 2, (i % 2 ? 0.5 : 0.28) * p.rng.range(0.8, 1), 0.2);
  },
};

/** Indexed like the districts. */
export const IDIOMS: readonly Idiom[] = [stacks, yokocho, spire, foundry, canopy, vapor];
