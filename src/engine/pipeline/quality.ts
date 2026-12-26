import type { Pace } from './pace';

export type Quality = 'performance' | 'high' | 'ultra';

export interface Features {
  occlusionSlices: number;
  /** Reflection march steps; 0 turns them off. */
  reflectionSteps: number;
  /** Depth-of-field samples; 0 turns it off. */
  bokehTaps: number;
  streaks: boolean;
  shadowSize: number;
  shadowTaps: number;
  /** Lamps per pixel, lamps with shadow maps, and samples of their filter. */
  lamps: number;
  lampShadows: number;
  lampTaps: number;
}

/** A quality level: its features, what it gives up when even its lowest resolution is too slow, and its frame rate. */
interface Level extends Features {
  /** Output pixels before the canvas itself is scaled down. */
  maxPixels: number;
  relief: readonly Features[];
  /** Pictures per second below which the resolution falls instead. */
  rate: number;
  /** Internal resolutions as fractions of the output. Few and far apart, because each change reallocates. */
  scales: readonly number[];
  /** Index into `scales` to begin with. */
  start: number;
  /** Finest texture levels left out; one takes three quarters of the memory along. */
  coarser: number;
  /** How many times as far off as at the best level geometry may be. */
  loose: number;
  /** Resolution of the sea's mirror as a share of the canvas. */
  mirror: number;
}

const lean: Features = { occlusionSlices: 1, reflectionSteps: 0, bokehTaps: 0, streaks: false, shadowSize: 2048, shadowTaps: 4, lamps: 10, lampShadows: 10, lampTaps: 3 };
const modest: Features = { occlusionSlices: 1, reflectionSteps: 12, bokehTaps: 24, streaks: true, shadowSize: 4096, shadowTaps: 6, lamps: 13, lampShadows: 16, lampTaps: 4 };
const full: Features = { occlusionSlices: 2, reflectionSteps: 20, bokehTaps: 40, streaks: true, shadowSize: 4096, shadowTaps: 8, lamps: 14, lampShadows: 24, lampTaps: 6 };
const lavish: Features = { occlusionSlices: 3, reflectionSteps: 32, bokehTaps: 64, streaks: true, shadowSize: 4096, shadowTaps: 14, lamps: 23, lampShadows: 32, lampTaps: 10 };

export const FEATURES: Record<Quality, Level> = {
  performance: { ...modest, maxPixels: 3.7e6, shadowSize: 2048, relief: [lean], rate: 49, scales: [0.5, 0.58, 0.67], start: 1, coarser: 1, loose: 2, mirror: 0.27 },
  high: { ...full, maxPixels: 4.2e6, relief: [modest, lean], rate: 49, scales: [0.6, 0.67, 0.75, 0.86, 1], start: 1, coarser: 0, loose: 1, mirror: 0.36 },
  ultra: { ...lavish, maxPixels: 8.5e6, relief: [full], rate: 28, scales: [0.75, 0.86, 1], start: 1, coarser: 0, loose: 1, mirror: 0.36 },
};

/** Share of the time between two pictures that the GPU may take, and what part of that may be taken up by choice. While nobody plays there is no script to wait for. */
const PLAY = { share: 0.79, margin: 0.88 } as const;
const SHOW = { share: 0.92, margin: 0.97 } as const;
/** How many times as long a frame may take once a relief ends. */
const RELIEVED = 1.15;
/** Part of a frame's time that does not depend on the resolution. */
const FIXED = 0.35;
/** Shares of the time between two pictures that the script may take, and below which it may be asked for more of them. */
const SCRIPT = [0.85, 0.65] as const;
/** Share of late pictures from which on a rate is too high: one above the level's, and that one or less, which a busy machine disturbs without being unable to hold it. */
const LATE = [0.12, 0.25] as const;
/** Pictures per second below which nothing is given up any more. */
const LEAST = 28;
/** Recent frames whose middle tells how long a frame takes. */
const RECENT = 15;
/** Seconds: of calm before more is asked of the GPU, the longest after failures, within which it has failed, and after which it is forgiven. */
const FINER = { calm: 4, most: 60, failed: 8, forgiven: 40 } as const;
/** The same before there are more pictures, which shows most. */
const FASTER = { calm: 4, most: 240, failed: 20, forgiven: 90 } as const;

/** How long things have been calm, and how long they have to be before something is tried that may not work. */
class Patience {
  private needed: number;
  private since = Infinity;
  calm = 0;

  constructor(private readonly of: typeof FINER | typeof FASTER) {
    this.needed = of.calm;
  }

  /** `fits`: there seems to be room. True once that has been so for long enough. */
  pass(dt: number, fits: boolean): boolean {
    this.calm = fits ? this.calm + dt : 0;
    return this.calm >= this.needed;
  }

  age(dt: number): void {
    this.since += dt;
    if (this.since > this.of.forgiven) this.needed = this.of.calm;
  }

  tried(): void {
    this.since = 0;
  }

  /** It got too much. */
  failed(): void {
    if (this.since < this.of.failed) this.needed = Math.min(this.of.most, this.needed * 2);
    this.since = Math.min(this.since, this.of.failed);
  }
}

/**
 * Keeps an even rate: a picture on every beat of the screen where that fits, else on every second one, and so on, never in between.
 * Down to the rate of the level pictures are given up, below it resolution, then features, and at last pictures again.
 * Falls at once to what should fit, rises only after a calm stretch, and waits longer each time that was too much.
 */
export class Governor {
  /** How many times cheaper features were needed, because the lowest resolution was not enough. */
  relief = 0;
  private rung: number;
  private readonly least: number;
  private readonly recent: number[] = [];
  /** Milliseconds of a frame on the GPU, hitches left out, and of its script. */
  private load = 0;
  private script = 0;
  private samples = 0;
  /** Beats a picture stays at the rate of the level. */
  private usual = 1;
  private readonly finer = new Patience(FINER);
  private readonly faster = new Patience(FASTER);
  private onShow = false;

  /** `pixels` of output: a small window starts with as many internal pixels as the largest, so at a finer scale. */
  constructor(
    private readonly level: Pick<Level, 'rate' | 'scales' | 'start' | 'relief' | 'maxPixels'>,
    private readonly pace: Pick<Pace, 'beat' | 'every' | 'late'>,
    pixels = level.maxPixels,
  ) {
    const { scales, start } = level;
    const most = scales[start]! * Math.sqrt(level.maxPixels / pixels);
    this.rung = this.least = Math.max(start, scales.findLastIndex((s) => s <= most));
  }

  /** Nobody plays: spend the whole frame on the picture. */
  set showing(on: boolean) {
    if (on === this.onShow) return;
    this.onShow = on;
    this.settle();
  }

  get scale(): number {
    return this.level.scales[this.rung]!;
  }

  /** Feed one frame: milliseconds on the GPU, seconds since the one before, milliseconds of script. Returns true when scale or relief changed. */
  update(ms: number, dt: number, script = 0): boolean {
    const { pace, recent, level } = this;
    this.finer.age(dt);
    this.faster.age(dt);
    recent.push(ms);
    if (recent.length > RECENT) recent.shift();
    this.load = [...recent].sort((a, b) => a - b)[recent.length >> 1]!;
    this.script += (script - this.script) * (this.samples ? 0.05 : 1);
    const usual = Math.max(1, Math.floor(1000 / pace.beat / level.rate));
    if (usual !== this.usual || (this.onShow && pace.every < usual)) {
      pace.every = this.usual = usual;
      return this.settle();
    }
    // The first frames after a change were sent before it.
    if (++this.samples < RECENT) return false;
    return this.load > this.room(pace.every) * 1.08 || this.behind ? this.spare() : this.spend(dt);
  }

  /** The script, or something nobody here knows of, takes too long for this rate. */
  private get behind(): boolean {
    const { beat, every, late } = this.pace;
    return this.script > beat * every * SCRIPT[0] || late > LATE[every < this.usual ? 0 : 1];
  }

  /** GPU milliseconds a frame may take when a picture stays for so many beats. */
  private room(every: number): number {
    return (this.onShow ? SHOW : PLAY).share * every * this.pace.beat;
  }

  /** What a frame would take at another scale. */
  private at(rung: number): number {
    return this.load * (FIXED + (1 - FIXED) * (this.level.scales[rung]! / this.scale) ** 2);
  }

  /** The finest scale at which a frame should fit, not below `from`. */
  private fitting(room: number, from = 0): number {
    let rung = this.level.scales.length - 1;
    while (rung > from && this.at(rung) > room) rung--;
    return rung;
  }

  private spare(): boolean {
    const { pace, usual, load } = this;
    const room = this.room(pace.every);
    const heavy = load > room * 1.08;
    const swift = pace.every < usual;
    const rung = Math.min(this.rung - 1, this.fitting(room, swift ? this.least : 0));
    // Fewer pixels are of no use to a slow script.
    if (heavy && rung >= (swift ? this.least : 0) && (!swift || this.at(rung) < room)) this.rung = rung;
    else if (heavy && !swift && this.relief < this.level.relief.length) this.relief++;
    else {
      if (!swift && !this.behind && load < pace.beat * pace.every) return false;
      if (1000 / pace.beat / (pace.every + 1) < LEAST) return false;
      pace.every++;
      this.faster.failed();
      this.settle();
      return false;
    }
    this.finer.failed();
    return this.settle(true);
  }

  private spend(dt: number): boolean {
    const { pace, usual, finer, faster } = this;
    const { margin } = this.onShow ? SHOW : PLAY;
    const slow = pace.every > usual;
    if (slow || (pace.every > 1 && !this.onShow && !this.relief)) {
      const every = pace.every - 1;
      const room = this.room(every) * margin;
      const from = slow ? 0 : Math.min(this.rung, this.least);
      if (faster.pass(dt, this.at(from) < room && this.script < pace.beat * every * SCRIPT[1])) {
        const rung = Math.min(this.rung, this.fitting(room, from));
        const changed = rung !== this.rung;
        this.rung = rung;
        pace.every = every;
        faster.tried();
        return this.settle(changed);
      }
      // One thing after the other.
      if (slow || faster.calm) return false;
    }
    const room = this.room(pace.every) * margin;
    const next = this.rung + 1;
    if (!finer.pass(dt, this.relief ? this.load * RELIEVED < room : next < this.level.scales.length && this.at(next) < room)) return false;
    if (this.relief) this.relief--;
    else this.rung = this.fitting(room, next);
    finer.tried();
    return this.settle(true);
  }

  private settle(changed = false): boolean {
    this.samples = this.finer.calm = this.faster.calm = 0;
    this.recent.length = this.pace.late = 0;
    return changed;
  }
}
