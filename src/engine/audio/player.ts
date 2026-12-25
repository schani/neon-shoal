import type { Take } from './bank';

/** How to play a one-shot. Times in seconds. */
export interface Shot {
  to: AudioNode;
  /** Context time; the past means now. */
  at?: number;
  gain?: number;
  /** 0 keeps the sound's own start. */
  attack?: number;
  /** Seconds before the release begins; omit to let the sound ring out. */
  hold?: number;
  release?: number;
  /** Low-pass cutoff in Hz, optionally moving to `toneEnd` over `toneTime`. */
  tone?: number;
  toneEnd?: number;
  toneTime?: number;
  pan?: number;
  /** Semitones to slide over the first half second. */
  glide?: number;
}

const MAX_LIVE = 96;

/** Plays one-shots and cleans up after them. */
export class Player {
  live = 0;
  /** Graphs built since the start. */
  built = 0;

  constructor(private readonly ctx: BaseAudioContext) {}

  play(take: Take | null, shot: Shot): void {
    if (take) this.chord([take], shot);
  }

  /** Several takes through one filter and one envelope. */
  chord(takes: readonly Take[], { to, at = 0, gain = 1, attack = 0, hold, release = 0.2, tone, toneEnd, toneTime = 1, pan, glide }: Shot): void {
    if (!takes.length || this.live >= MAX_LIVE) return;
    const { ctx } = this;
    const t = Math.max(at, ctx.currentTime);
    const amp = new GainNode(ctx, { gain: attack > 0 ? 0 : gain });
    const nodes: AudioNode[] = [amp];
    let head: AudioNode = amp;
    if (tone) {
      const lp = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: tone, Q: 0.3 });
      if (toneEnd) {
        lp.frequency.setValueAtTime(tone, t);
        lp.frequency.exponentialRampToValueAtTime(toneEnd, t + toneTime);
      }
      lp.connect(amp);
      nodes.push(lp);
      head = lp;
    }
    if (pan) {
      const p = new StereoPannerNode(ctx, { pan: Math.max(-1, Math.min(1, pan)) });
      amp.connect(p).connect(to);
      nodes.push(p);
    } else amp.connect(to);
    if (attack > 0) {
      amp.gain.setValueAtTime(0, t);
      amp.gain.linearRampToValueAtTime(gain, t + attack);
    }
    let end = 0;
    if (hold !== undefined) {
      const off = t + Math.max(hold, attack);
      amp.gain.setTargetAtTime(0, off, release / 4);
      end = off + release * 1.8;
    }
    takes.forEach(({ buffer, rate, loop = false }, i) => {
      const src = new AudioBufferSourceNode(ctx, { buffer, playbackRate: rate, loop });
      if (glide) src.playbackRate.setTargetAtTime(rate * 2 ** (glide / 12), t, 0.16);
      src.connect(head);
      // Loops start anywhere so that repeated chords never phase the same way.
      src.start(t, loop ? Math.random() * buffer.duration : 0);
      if (end) src.stop(end);
      nodes.push(src);
      if (i === 0)
        src.onended = () => {
          this.live--;
          for (const n of nodes) n.disconnect();
        };
    });
    this.live++;
    this.built++;
  }
}
