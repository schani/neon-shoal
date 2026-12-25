import type { Bank } from './bank';
import { clamp, lerp } from './bake/dsp';
import type { Beds } from './beds';
import type { Mixer } from './mixer';
import type { Player } from './player';

/** Physical conditions around the listener, each 0..1 unless noted. */
export interface Conditions {
  rain: number;
  /** 0 dry → 1 soaked. */
  wet: number;
  /** Metres per second. */
  wind: number;
  /** Listener's height in metres. */
  height: number;
  /** Something overhead. */
  cover: number;
  /** 0 diorama seen from afar → 1 standing in the street. */
  close: number;
  /** How much of the surroundings is open water. */
  sea: number;
  /** How much city hums within earshot. */
  city: number;
  /** How many people are within earshot. */
  crowd: number;
}

const SOUND_SPEED = 343;

/** Weather and water: beds that follow conditions, drips, thunder. */
export class Outdoors {
  private gust = 0;
  private gustTo = 0.4;
  private gustIn = 0;
  private dripIn = 1;

  constructor(
    private readonly ctx: BaseAudioContext,
    private readonly bank: Bank,
    private readonly mixer: Mixer,
    private readonly player: Player,
    private readonly beds: Beds,
  ) {}

  update(dt: number, c: Conditions): void {
    const { beds } = this;
    // Rain far off is a dull wash; close by it separates into drops, and a roof turns them to taps.
    const wash = c.rain ** 0.7;
    beds.set('rainWash', wash * lerp(0.38, 0.36, c.close) * (1 - 0.45 * c.cover), lerp(5600, 15_000, c.close) * (1 - 0.72 * c.cover));
    beds.set('rainNear', c.rain ** 1.1 * c.close * (1 - 0.8 * c.cover) * 0.55, lerp(5000, 11_000, c.rain));
    beds.set('rainCover', c.rain ** 0.9 * c.close * c.cover * 0.6, 3400);

    this.gustIn -= dt;
    if (this.gustIn < 0) {
      this.gustIn = 2 + Math.random() * 6;
      this.gustTo = Math.random() ** 1.5;
    }
    this.gust += (this.gustTo - this.gust) * (1 - Math.exp(-dt * 0.5));
    const high = clamp(c.height / 70, 0, 1);
    const blow = clamp(c.wind / 7, 0, 1) * 0.55 + high * 0.3 + c.rain * 0.15;
    const wind = blow * (0.45 + 0.75 * this.gust) * (1 - 0.6 * c.cover);
    beds.set('wind', wind * 0.36, 260 + 2600 * wind + 900 * this.gust, 0.82 + 0.4 * wind, 0.9);

    beds.set('sea', c.sea * lerp(0.28, 0.5, c.close), lerp(1700, 5200, c.close));
    // Walls and a roof leave the low end of a crowd, height its shimmer.
    beds.set('throng', c.crowd ** 1.3 * lerp(0.5, 0.42, c.close) * (1 - 0.3 * c.rain) * (1 - 0.35 * c.cover) * (1 - 0.55 * clamp(c.height / 90, 0, 1)), lerp(1500, 7000, c.close) * (1 - 0.8 * c.cover) + 240);
    beds.set('city', c.city * lerp(0.1, 0.2, c.close), lerp(700, 1500, c.close));

    this.dripIn -= dt;
    if (this.dripIn < 0) {
      this.dripIn = -Math.log(1 - Math.random()) * lerp(3, 0.45, c.wet);
      const near = c.close * c.wet;
      if (near > 0.15) this.player.play(this.bank.take('drip'), { to: this.mixer.in.foley, gain: 0.13 * near * Math.random() ** 1.5, pan: Math.random() * 1.8 - 0.9, tone: 2000 + Math.random() * 7000 });
    }
  }

  /** The flash was now; the sound takes its time. */
  thunder(distance: number, strength: number, pan: number): void {
    const near = clamp(strength, 0, 1);
    const delay = distance / SOUND_SPEED;
    const take = this.bank.take('thunder');
    if (!take) return;
    this.player.play(
      { ...take, rate: take.rate * lerp(0.78, 1, near) },
      { to: this.mixer.in.far, at: this.ctx.currentTime + delay, gain: lerp(0.12, 0.42, near ** 1.4), attack: lerp(0.8, 0, Math.min(1, near * 1.6)), tone: 180 + 7000 * near ** 2.2, pan: pan * 0.7 },
    );
  }
}
