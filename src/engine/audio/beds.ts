import type { Bank } from './bank';
import type { BedId } from './bake/beds';
import type { Mixer } from './mixer';

interface Bed {
  target: number;
  tone: number;
  filter: BiquadFilterNode;
  amp: GainNode;
  source: AudioBufferSourceNode;
  silent: number;
}

/** Wide loops that surround the listener. Each runs only while it can be heard. */
export class Beds {
  private readonly beds = new Map<BedId, Bed>();

  constructor(
    private readonly ctx: BaseAudioContext,
    private readonly bank: Bank,
    private readonly mixer: Mixer,
  ) {}

  /** Set loudness 0..1 and brightness in Hz. `rate` transposes beds that are in key. */
  set(id: BedId, gain: number, tone = 18_000, rate = 1, seconds = 0.6): void {
    let bed = this.beds.get(id);
    if (!bed) {
      const buffer = this.bank.get(id);
      if (gain < 0.002 || !buffer) return;
      const source = new AudioBufferSourceNode(this.ctx, { buffer, loop: true, playbackRate: rate });
      const filter = new BiquadFilterNode(this.ctx, { type: 'lowpass', frequency: tone, Q: 0.3 });
      const amp = new GainNode(this.ctx, { gain: 0 });
      source.connect(filter).connect(amp).connect(id === 'crackle' ? this.mixer.in.drums : this.mixer.in.beds);
      source.start(0, Math.random() * buffer.duration);
      bed = { target: 0, tone, filter, amp, source, silent: 0 };
      this.beds.set(id, bed);
    }
    bed.target = gain;
    this.mixer.glide(bed.amp.gain, gain < 0.002 ? 0 : gain, seconds);
    this.mixer.glide(bed.filter.frequency, tone, seconds);
    this.mixer.glide(bed.source.playbackRate, rate, 1);
  }

  update(dt: number): void {
    for (const [id, bed] of this.beds) {
      bed.silent = bed.target < 0.002 ? bed.silent + dt : 0;
      if (bed.silent < 6) continue;
      bed.source.stop();
      for (const n of [bed.source, bed.filter, bed.amp]) n.disconnect();
      this.beds.delete(id);
    }
  }
}
