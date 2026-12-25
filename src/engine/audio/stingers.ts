import type { Bank } from './bank';
import type { ToneId } from './bake/tones';
import type { Mixer } from './mixer';
import { ladder, MINOR_PENTATONIC, snap } from './music/harmony';
import type { Score } from './music/score';
import type { Player } from './player';

export type Stinger = 'hover' | 'select' | 'deny' | 'open' | 'close' | 'discover' | 'moveIn' | 'restless' | 'tier' | 'shutter';

/** Short phrases for the interface and for milestones, always in the key of the music. */
export class Stingers {
  private lastHover = 0;

  constructor(
    private readonly ctx: BaseAudioContext,
    private readonly bank: Bank,
    private readonly mixer: Mixer,
    private readonly player: Player,
    private readonly score: Score,
  ) {}

  play(id: Stinger): void {
    const { bank, mixer, player, score } = this;
    const now = this.ctx.currentTime;
    const key = score.current?.harmony.key ?? 2;
    /** Tonic nearest to C5; degrees below are semitones from it. */
    const tonic = snap(71, [key]);
    const say = (tone: ToneId, degree: number, delay: number, gain: number, hold = 0.6, pan = 0) => score.tone(tone, tonic + degree, { at: now + delay, gain, hold, pan, strip: 'ui' });
    const felt = (rate: number, gain: number, delay = 0) => player.play(bank.one('felt', rate), { to: mixer.in.ui, at: now + delay, gain });
    switch (id) {
      case 'hover': {
        if (now - this.lastHover < 0.05) return;
        this.lastHover = now;
        felt(1.5 + Math.random() * 0.25, 0.09);
        return;
      }
      case 'select':
        felt(1.1, 0.3);
        say('mallet', 0, 0, 0.34, 0.3);
        say('mallet', 7, 0.045, 0.28, 0.3);
        return;
      case 'deny':
        felt(0.62, 0.42);
        score.tone('mallet', tonic - 21, { at: now, gain: 0.55, hold: 0.09, release: 0.12, tone: 700, strip: 'ui' });
        score.tone('mallet', tonic - 24, { at: now + 0.11, gain: 0.5, hold: 0.12, release: 0.16, tone: 600, strip: 'ui' });
        return;
      case 'open':
        player.play(bank.one('open'), { to: mixer.in.ui, gain: 0.2 });
        say('glass', -5, 0.02, 0.2, 0.3);
        say('glass', 3, 0.08, 0.24, 0.5);
        return;
      case 'close':
        player.play(bank.one('close'), { to: mixer.in.ui, gain: 0.18 });
        say('glass', 3, 0, 0.18, 0.2);
        say('glass', -5, 0.07, 0.18, 0.4);
        return;
      case 'shutter':
        player.play(bank.one('shutter'), { to: mixer.in.ui, gain: 0.55 });
        return;
      case 'moveIn':
        // The relative major, as warm as this key gets.
        [3, 7, 10, 14, 19].forEach((d, i) => say('ep', d - 12, i * 0.085, 0.5 + i * 0.05, 1.4, -0.3 + i * 0.15));
        say('bell', 15, 0.48, 0.42, 1.6, 0.2);
        return;
      case 'restless':
        // A sixth that leans on the fifth, then a second left hanging.
        say('ep', -4, 0, 0.5, 0.35, -0.15);
        say('ep', -5, 0.3, 0.42, 0.6, -0.15);
        say('ep', 2 - 12, 0.72, 0.4, 1.3, 0.15);
        return;
      case 'discover': {
        mixer.duck('music', 0.45, 2.6);
        const s = 0.115;
        // Suspended on the fourth, a breath, then home.
        [-7, -2, 2, 5].forEach((d, i) => say('glass', d, i * s, 0.55, 0.8, -0.4 + i * 0.2));
        say('bell', 5, 3 * s, 0.4, 0.5);
        [-5, 0, 3, 7, 12].forEach((d, i) => say('bell', d, 7 * s + i * s * 0.8, 0.5 + i * 0.05, 2, 0.4 - i * 0.2));
        this.swell('choir', [-24, -12, -5, 0, 3], 6.4 * s, 0.7, 1.4, 0.35);
        return;
      }
      case 'tier': {
        mixer.duck('music', 0.65, 5.5);
        mixer.duck('ambience', 0.3, 4);
        score.celebrate();
        // Sixth, seventh, home: the oldest lift in a minor key.
        this.swell('warm', [-16, -9, -4, 0, 3], 0, 1.1, 1.3, 0.6);
        this.swell('warm', [-14, -7, -2, 2, 5], 1.25, 1.1, 1.2, 0.3);
        this.swell('warm', [-24, -12, -5, 2, 3, 7], 2.45, 1.25, 3.4, 0.25);
        this.swell('choir', [-12, 0, 7, 14, 15], 2.45, 1, 3.6, 0.5);
        score.tone('sub', snap(38, [key]), { at: now + 2.45, gain: 1, hold: 2.6, release: 1.6, strip: 'ui' });
        const run = ladder(key, MINOR_PENTATONIC, tonic - 5, tonic + 24);
        run.forEach((m, i) => score.tone(i % 2 ? 'glass' : 'bell', m, { at: now + 1.3 + 1.15 * (i / run.length) ** 0.8, gain: 0.34 + 0.02 * i, hold: 1.4, pan: Math.sin(i * 1.9) * 0.7, strip: 'ui' }));
        // And the bells fall back like sparks.
        run.toReversed().forEach((m, i) => score.tone('bell', m, { at: now + 2.5 + 0.11 * i * (1 + i * 0.09), gain: 0.42 * 0.88 ** i, hold: 1.6, pan: Math.cos(i * 2.3) * 0.8, strip: 'ui' }));
        return;
      }
    }
  }

  private swell(id: 'warm' | 'choir', degrees: readonly number[], delay: number, gain: number, hold: number, attack: number): void {
    const tonic = snap(71, [this.score.current?.harmony.key ?? 2]);
    const takes = degrees.map((d) => this.bank.tone(id, tonic + d)).filter((t) => t !== null);
    this.player.chord(takes, { to: this.mixer.in.ui, at: this.ctx.currentTime + delay, gain: gain * 0.13, attack, hold, release: 2.4, tone: 700, toneEnd: 4200, toneTime: attack * 2 });
  }
}
