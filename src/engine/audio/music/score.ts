import type { Bank } from '../bank';
import { lerp } from '../bake/dsp';
import type { ToneId } from '../bake/tones';
import type { Mixer, StripId } from '../mixer';
import type { Player } from '../player';
import { type Bar, Composer, type Note, type Surroundings } from './composer';
import { DRUM_TAKES, type DrumVoice } from './idioms';

/** Notes are handed to the browser this far ahead, so a dropped frame is never heard. */
const LOOKAHEAD = 0.7;

interface Patch {
  gain: number;
  release: number;
  /** Cutoff at the softest and at the hardest touch. */
  soft: number;
  hard: number;
  strip: StripId;
  attack?: number;
}

const PATCH: Record<ToneId, Patch> = {
  ep: { gain: 0.3, release: 0.7, soft: 900, hard: 5200, strip: 'keys' },
  koto: { gain: 0.6, release: 1.6, soft: 2200, hard: 9500, strip: 'keys' },
  mallet: { gain: 0.5, release: 0.9, soft: 1600, hard: 7000, strip: 'perc' },
  glass: { gain: 0.3, release: 2.4, soft: 3000, hard: 11000, strip: 'lead' },
  bell: { gain: 0.28, release: 1.8, soft: 2600, hard: 9000, strip: 'lead' },
  pipe: { gain: 0.36, release: 1.2, soft: 900, hard: 5000, strip: 'perc' },
  pluck: { gain: 0.3, release: 0.4, soft: 900, hard: 6500, strip: 'lead' },
  warm: { gain: 0.3, release: 3, soft: 600, hard: 2400, strip: 'pads', attack: 1 },
  choir: { gain: 0.3, release: 3, soft: 900, hard: 3600, strip: 'pads', attack: 1 },
  cold: { gain: 0.3, release: 3, soft: 900, hard: 3600, strip: 'pads', attack: 1 },
  sub: { gain: 0.13, release: 0.14, soft: 300, hard: 700, strip: 'low', attack: 0.012 },
  bass: { gain: 0.13, release: 0.09, soft: 400, hard: 1800, strip: 'low' },
};

const DRUM_GAIN: Record<DrumVoice, number> = { kickSoft: 0.15, kickDeep: 0.125, brush: 0.44, snare: 0.27, rim: 0.2, clap: 0.24, hat: 0.32, hatOpen: 0.24, shaker: 0.36, tick: 0.3, metal: 0.16 };

const PAD_GAIN = 0.34;

interface Event {
  time: number;
  play: (time: number) => void;
}

/** Plays the composer's bars on the audio clock. */
export class Score {
  private readonly composer: Composer;
  private readonly queue: Event[] = [];
  private bar: Bar | null = null;
  private previous: Bar | null = null;
  private barStart = 0;
  private barEnd = 0;

  constructor(
    private readonly ctx: BaseAudioContext,
    private readonly bank: Bank,
    private readonly mixer: Mixer,
    private readonly player: Player,
    seed: number,
  ) {
    this.composer = new Composer(seed);
  }

  /** The bar sounding now. The scheduler is already writing the next one. */
  get current(): Bar | null {
    return this.ctx.currentTime < this.barStart ? this.previous : this.bar;
  }

  get beat(): number {
    return 60 / (this.current?.bpm ?? 72);
  }

  /** Next point on a grid of `division` steps per beat, at least `from`. */
  slot(from: number, division: number): number {
    if (!this.bar) return from;
    const step = this.beat / division;
    return this.barStart + Math.ceil((from - this.barStart) / step - 1e-3) * step;
  }

  celebrate(): void {
    this.composer.celebrate();
  }

  update(around: Surroundings): void {
    const now = this.ctx.currentTime;
    // After a long stall, pick the pulse up again instead of racing through what was missed.
    if (this.barEnd < now) this.barEnd = now + 0.08;
    while (this.barEnd < now + LOOKAHEAD) this.write(around);
    this.queue.sort((a, b) => a.time - b.time);
    while (this.queue.length && this.queue[0]!.time < now + LOOKAHEAD) {
      const e = this.queue.shift()!;
      if (e.time > now - 0.03) e.play(e.time);
    }
  }

  private write(around: Surroundings): void {
    const bar = this.composer.next(around);
    this.previous = this.bar;
    this.bar = bar;
    const start = (this.barStart = this.barEnd);
    const beat = 60 / bar.bpm;
    this.barEnd = start + beat * 4;
    this.mixer.setBeat(beat);
    for (const n of bar.notes) this.queue.push({ time: start + n.beat * beat, play: (t) => this.sound(n, t, beat) });
    for (const p of bar.pads) {
      this.queue.push({
        time: start,
        play: (t) => {
          const takes = p.notes.map((m) => this.bank.tone(p.id, m)).filter((x) => x !== null);
          const seconds = p.beats * beat;
          // Neighbouring chords overlap: the old one leaves while the new one is still arriving.
          this.player.chord(takes, { to: this.mixer.in[p.gated ? 'gated' : 'pads'], at: t, gain: p.gain * PAD_GAIN, attack: p.rise ? seconds : Math.min(2.2, seconds * 0.4), hold: seconds, release: p.rise ? 0.3 : 2.6, tone: p.from, toneEnd: p.to, toneTime: seconds });
        },
      });
      if (p.gated)
        for (let i = 0; i < 4 * p.beats; i++) this.queue.push({ time: start + (i * beat) / 4, play: (t) => this.mixer.gateAt(t, bar.gate[i % 16]!) });
    }
  }

  private sound(n: Note, time: number, beat: number): void {
    if (n.kind === 'drum') {
      const id = n.id as DrumVoice;
      const takes = DRUM_TAKES[id];
      const buffer = this.bank.get(takes[Math.floor(Math.random() * takes.length)]!);
      if (!buffer) return;
      this.player.play({ buffer, rate: 0.98 + Math.random() * 0.04 }, { to: this.mixer.in.drums, at: time, gain: DRUM_GAIN[id] * n.gain, pan: n.pan });
      if (id === 'kickSoft' || id === 'kickDeep') this.mixer.pumpAt(time, (id === 'kickDeep' ? 0.5 : 0.34) * Math.min(1, n.gain * 1.2));
      return;
    }
    const id = n.id as ToneId;
    this.tone(id, n.midi, { at: time, gain: n.gain, hold: n.beats * beat, pan: n.pan, strip: n.part === 'lead' ? 'lead' : undefined });
  }

  /** One pitched note, touch-sensitive in loudness and brightness. */
  tone(id: ToneId, midi: number, o: { at?: number; gain: number; hold: number; pan?: number; strip?: StripId; tone?: number; glide?: number; release?: number }): void {
    const p = PATCH[id];
    this.player.play(this.bank.tone(id, midi), {
      to: this.mixer.in[o.strip ?? p.strip],
      at: o.at,
      gain: p.gain * o.gain,
      attack: p.attack,
      hold: o.hold,
      release: o.release ?? p.release,
      tone: o.tone ?? lerp(p.soft, p.hard, Math.min(1, o.gain) ** 1.3),
      pan: o.pan,
      glide: o.glide,
    });
  }
}
