import { clamp, smooth } from '../bake/dsp';
import type { ToneId } from '../bake/tones';
import { Rng } from '../../../model';
import { bassNote, chordClasses, type Harmony, ladder, melodyScale, snap, voice } from './harmony';
import { type DrumVoice, type Idiom, IDIOMS, type Pen } from './idioms';

/** What the music reacts to. */
export interface Surroundings {
  /** Share of each idiom around the listener. All zero on an empty sea. */
  mix: readonly number[];
  /** 0 nothing built → 1 a metropolis. */
  size: number;
  /** 0..4 */
  tier: number;
  hour: number;
  /** 0 noon → 1 night. */
  night: number;
}

export interface Note {
  kind: 'tone' | 'drum';
  id: ToneId | DrumVoice;
  /** Role in the mix; decides the channel strip. */
  part: 'comp' | 'lead' | 'low' | 'beat';
  /** Beats from the bar line. */
  beat: number;
  beats: number;
  midi: number;
  gain: number;
  pan: number;
}

export interface PadChord {
  id: 'warm' | 'choir' | 'cold';
  notes: readonly number[];
  beats: number;
  gain: number;
  /** Cutoff in Hz at the start and at the end. */
  from: number;
  to: number;
  gated: boolean;
  /** Swells through the whole length and stops, like a tape played backwards. */
  rise?: boolean;
}

export interface Bar {
  bpm: number;
  harmony: Harmony;
  /** Scale single notes should use on top of this bar. */
  scale: readonly number[];
  section: Section;
  energy: number;
  notes: readonly Note[];
  pads: readonly PadChord[];
  /** Loudness of each sixteenth of the gated pads. */
  gate: readonly number[];
  dust: number;
}

export type Section = 'rest' | 'drift' | 'walk' | 'bloom' | 'thin';

const INTENSITY: Record<Section, number> = { rest: 0.05, drift: 0.55, walk: 0.8, bloom: 1, thin: 0.42 };
/** Where each section may lead, and for how many four-bar phrases it lasts. */
const FORM: Record<Section, { next: readonly Section[]; phrases: readonly number[] }> = {
  rest: { next: ['drift'], phrases: [1, 2] },
  drift: { next: ['walk', 'walk', 'bloom'], phrases: [2, 3, 4] },
  walk: { next: ['bloom', 'bloom', 'thin'], phrases: [2, 4] },
  bloom: { next: ['thin', 'thin', 'walk', 'rest'], phrases: [2, 4] },
  thin: { next: ['rest', 'walk', 'drift'], phrases: [1, 2] },
};

/** Without a city the sea has its own quiet mix of cold pads and glass. */
const OPEN_SEA = [0.1, 0, 0.7, 0, 0.2, 0];

/** Two-bar melodic rhythms as [beat, length]. */
const RHYTHMS: readonly (readonly (readonly [number, number])[])[] = [
  [[0, 1.5], [1.5, 1], [2.5, 3]],
  [[0.5, 1], [1.5, 0.5], [2, 1.5], [4, 3]],
  [[1, 1], [2, 1], [3, 2.5]],
  [[0, 2.5], [3, 0.5], [3.5, 0.5], [4, 2.5]],
  [[1.5, 0.5], [2, 0.5], [2.5, 1], [3.5, 1.5], [5, 2.5]],
  [[0, 3], [4, 1], [5, 2.5]],
];

/** Writes slow electronic music one bar at a time. Pure: knows nothing about time or Web Audio. */
export class Composer {
  private readonly rng: Rng;
  private section: Section = 'drift';
  private phrasesLeft = 2;
  /** Bars since the section machine last turned, and since the progression began. */
  private bar = -1;
  private chordBar = 0;
  private lead = 2;
  private key: number;
  private progression = IDIOMS[2]!.progressions[0]!;
  private bpm = 0;
  private energy = 0.2;
  private readonly weights = new Float64Array(IDIOMS.length);
  private padVoicing: number[] = [];
  private midVoicing: number[] = [];
  private motif: { beat: number; beats: number; step: number }[] = [];
  private motifStart = 0;
  private phraseSeed = 0;
  /** Semitones the chords sit higher or lower than usual, so common tones do not turn into drones. */
  private register = 0;
  private push = 0;

  constructor(seed: number) {
    this.rng = new Rng(seed);
    this.key = this.rng.pick([0, 2, 4, 5, 9]);
    this.newMotif();
  }

  /** Something wonderful happened: open up at the next bar line. */
  celebrate(): void {
    this.section = 'bloom';
    this.phrasesLeft = 3;
    this.push = 1;
  }

  next(around: Surroundings): Bar {
    const { rng } = this;
    const total = around.mix.reduce((a, b) => a + b, 0);
    const mix = total > 0.01 ? around.mix.map((w) => w / total) : OPEN_SEA;
    this.bar++;
    if (this.bar % 4 === 0) this.turn(mix, around);
    const main = IDIOMS[this.lead]!;
    const slew = this.bar ? 0.2 : 1;
    mix.forEach((w, i) => (this.weights[i] = this.weights[i]! + clamp(w - this.weights[i]!, -slew, slew)));

    const tempo = IDIOMS.reduce((a, d, i) => a + d.bpm * mix[i]!, 0);
    this.bpm = this.bpm ? this.bpm + clamp(tempo - this.bpm, -0.8, 0.8) : tempo;

    // Thin at the dead of night, fuller with size.
    const late = Math.exp(-(((((around.hour + 9) % 24) - 12) / 1.7) ** 2));
    const room = clamp(0.27 + 0.58 * around.size ** 1.5 + 0.05 * around.tier, 0, 1) * (1 - 0.5 * late);
    this.energy += clamp(room * INTENSITY[this.section] + this.push * 0.15 - this.energy, -0.12, 0.09 + this.push * 0.3);
    this.push *= 0.8;
    const energy = clamp(this.energy, 0, 1);
    const day = 1 - around.night;

    const step = Math.floor(this.chordBar / main.pace) % this.progression.length;
    const fresh = this.chordBar % main.pace === 0;
    const harmony: Harmony = { key: this.key, chord: this.progression[step]! };
    this.chordBar++;
    if (fresh) {
      const up = this.register + Math.round(day * 3);
      this.padVoicing = voice(harmony, 4, 48 + this.register, 69 + up, this.padVoicing, rng);
      this.midVoicing = voice(harmony, 4, 55, 74 + up, this.midVoicing, rng);
    }

    const notes: Note[] = [];
    const pads: PadChord[] = [];
    // The leading district and at most one guest.
    const guests = [...this.weights.keys()].filter((i) => i !== this.lead && this.weights[i]! > 0.16).sort((a, b) => this.weights[b]! - this.weights[a]!);
    for (const i of [this.lead, ...guests.slice(0, 1)]) {
      const d = IDIOMS[i]!;
      const share = Math.sqrt(this.weights[i]!);
      if (fresh && energy > 0.07) {
        // Glass and voices keep more of their top than strings do.
        const open = (420 + 1500 * energy + 900 * day * energy) * { warm: 1, choir: 1.7, cold: 2.3 }[d.pad];
        const dip = rng.range(0.55, 0.9);
        const rise = rng.chance(0.6);
        pads.push({
          id: d.pad,
          notes: d.pad === 'cold' ? [...new Set([bassNote(harmony) + 12, ...this.padVoicing, this.padVoicing.at(-1)! + 12])] : this.padVoicing,
          beats: main.pace * 4,
          gain: d.padGain * share * smooth(0.05, 0.3, energy) * (d.gated ? 1.15 : 1),
          from: open * (rise ? dip : 1) * (d.gated ? 1.6 : 1),
          to: open * (rise ? 1 : dip) * (d.gated ? 1.6 : 1),
          gated: d.gated && energy > 0.4,
        });
      }
      const pen = this.pen(d, harmony, notes, fresh, energy);
      if (energy > 0.13) d.comp(pen('comp', share * smooth(0.1, 0.35, energy)));
      if (i !== this.lead) continue;
      if (energy > 0.27) d.low(pen('low', smooth(0.24, 0.42, energy)));
      if (energy > 0.4) d.beat(pen('beat', smooth(0.36, 0.6, energy)));
    }
    // Draw breath before the section turns.
    if (this.bar % 4 === 3 && this.phrasesLeft === 0 && this.section !== 'rest' && energy > 0.3)
      pads.push({ id: 'cold', notes: this.midVoicing.slice(1).map((m) => m + 12), beats: 4, gain: 0.3, from: 700, to: 7000, gated: false, rise: true });
    if (this.section === 'bloom' || (this.section === 'drift' && energy < 0.4)) this.melody(main, harmony, notes, energy);
    // During a rest, a single note now and then.
    if (this.section === 'rest' && rng.chance(0.3)) {
      const high = snap(rng.range(74, 86), chordClasses(harmony));
      notes.push({ kind: 'tone', id: rng.pick(['glass', 'bell', 'ep']), part: 'lead', beat: rng.pick([0.5, 1.5, 2.5]), beats: 4, midi: high, gain: 0.4, pan: rng.range(-0.5, 0.5) });
    }
    notes.sort((a, b) => a.beat - b.beat);

    const gate = Array.from({ length: 16 }, (_, i) => (i % 2 === 0 ? 1 : 0.12) * (i % 8 === 6 ? 0.6 : 1));
    const dust = IDIOMS.reduce((a, d, i) => a + d.dust * this.weights[i]!, 0) * smooth(0.12, 0.4, energy);
    return { bpm: this.bpm, harmony, scale: melodyScale(harmony, main.scale), section: this.section, energy, notes, pads, gate, dust };
  }

  /** Every four bars: maybe a new section, a new district in the lead, a new progression. */
  private turn(mix: readonly number[], around: Surroundings): void {
    const { rng } = this;
    this.phraseSeed = rng.int(1 << 20);
    if (this.bar % 8 === 0) this.register = rng.pick([-2, 0, 3, 5]);
    if (--this.phrasesLeft < 0) {
      // Change key while nobody is holding a note.
      if (this.section === 'rest') this.key = (this.key + rng.pick([5, 7, 3, 9, 10])) % 12;
      this.section = rng.pick(FORM[this.section].next);
      this.phrasesLeft = rng.pick(FORM[this.section].phrases) - 1;
      if (this.section === 'bloom') this.newMotif();
    }
    let best = this.lead;
    mix.forEach((w, i) => {
      if (w > mix[best]! + (best === this.lead ? 0.08 : 0)) best = i;
    });
    const length = IDIOMS[this.lead]!.pace * this.progression.length;
    if (best === this.lead && (this.chordBar < length * 2 || this.chordBar % length)) return;
    this.lead = best;
    this.chordBar = 0;
    // Daylight leans towards the brighter progressions, but any may come up.
    const { progressions } = IDIOMS[best]!;
    this.progression = progressions[Math.floor(clamp(1 - around.night + rng.range(-0.45, 0.45), 0, 0.999) * progressions.length)]!;
  }

  private pen(d: Idiom, harmony: Harmony, notes: Note[], fresh: boolean, energy: number): (part: Note['part'], level: number) => Pen {
    const { rng, phraseSeed } = this;
    const bar = this.bar % 8;
    const scale = ladder(0, melodyScale(harmony, d.scale), 50, 94);
    const swing = (beat: number) => {
      const eighth = beat * 2;
      const whole = Math.floor(eighth);
      const inEighth = eighth - whole;
      // Swing eighths within the beat, and sixteenths within the eighth by half as much.
      const warp = (x: number, s: number) => (x < 0.5 ? x * 2 * s : s + (x - 0.5) * 2 * (1 - s));
      return Math.floor(whole / 2) + warp(((whole % 2) + warp(inEighth, 0.5 + (d.swing - 0.5) * 0.5)) / 2, d.swing);
    };
    return (part, level) => {
      const push = (n: Omit<Note, 'part' | 'beat'>, beat: number, late = 0) =>
        notes.push({ ...n, part, gain: n.gain * level, beat: Math.max(0, swing(beat) + late + (part === 'low' || beat === 0 ? 0 : rng.range(-0.008, 0.012))) });
      return {
        rng,
        energy,
        bar,
        fresh,
        voicing: this.midVoicing,
        bass: bassNote(harmony),
        scale,
        steady: (n, salt = 0) => new Rng(phraseSeed + salt * 7919).int(n),
        note: (id, beat, midi, gain, beats = 1, pan = 0) => push({ kind: 'tone', id, beats, midi, gain, pan }, beat),
        hit: (id, beat, gain, pan = 0) => push({ kind: 'drum', id, beats: 0, midi: 0, gain, pan }, beat),
        strum: (id, beat, chord, gain, beats) => {
          const spread = rng.range(0.012, 0.03);
          chord.forEach((midi, i) => push({ kind: 'tone', id, beats, midi, gain: gain * rng.range(0.85, 1) * (i === chord.length - 1 ? 1 : 0.82), pan: 0 }, beat, i * spread));
        },
      };
    };
  }

  private newMotif(): void {
    const { rng } = this;
    this.motifStart = rng.int(3) + 1;
    let step = 0;
    this.motif = rng.pick(RHYTHMS).map(([beat, beats], i) => {
      if (i) step += rng.pick([-2, -1, -1, 1, 1, 2, 3]);
      return { beat, beats, step };
    });
  }

  /** Call, answer, call again higher, let go. Two bars each. */
  private melody(d: Idiom, harmony: Harmony, notes: Note[], energy: number): void {
    const { rng } = this;
    const bar = this.bar % 8;
    const half = bar % 2;
    const turn = Math.floor(bar / 2);
    if (turn === 3 || (turn === 1 && rng.chance(0.5))) return;
    const scale = ladder(0, melodyScale(harmony, d.scale), d.leadFrom - 3, d.leadFrom + 22);
    const classes = chordClasses(harmony);
    const base = scale.findIndex((m) => m >= d.leadFrom) + this.motifStart + (turn === 2 ? 1 : 0);
    const last = this.motif.length - 1;
    this.motif.forEach(({ beat, beats, step }, i) => {
      if (Math.floor(beat / 4) !== half) return;
      // The answer keeps only the end of the call.
      if (turn === 1 && i < last - 1) return;
      const raw = scale[clamp(base + step - (turn === 1 && i === last ? 1 : 0), 0, scale.length - 1)]!;
      const midi = beats >= 1.5 || i === last ? snap(raw, classes) : raw;
      const gain = (0.5 + 0.25 * energy) * (i === 0 ? 0.9 : 1) * rng.range(0.85, 1);
      notes.push({ kind: 'tone', id: d.lead, part: 'lead', beat: beat % 4, beats, midi, gain, pan: 0.12 });
      if (energy > 0.7 && beats > 2) notes.push({ kind: 'tone', id: d.lead, part: 'lead', beat: (beat % 4) + 0.03, beats, midi: midi + 12, gain: gain * 0.3, pan: -0.3 });
    });
  }
}
