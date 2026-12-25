export const QUALITIES = ['low', 'medium', 'high', 'ultra'] as const;
/** `auto` keeps the features of `high` and trades resolution, then features, for frame rate. */
export type Quality = 'auto' | (typeof QUALITIES)[number];

export interface Features {
  /** Internal resolution as a fraction of the output. */
  scale: number;
  /** Output pixels before the canvas itself is scaled down. */
  maxPixels: number;
  occlusionSlices: number;
  /** Reflection march steps; 0 turns them off. */
  reflectionSteps: number;
  /** Depth-of-field samples; 0 turns it off. */
  bokehTaps: number;
  streaks: boolean;
  shadowSize: number;
  shadowTaps: number;
}

export const FEATURES: Record<(typeof QUALITIES)[number], Features> = {
  low: { scale: 0.5, maxPixels: 2.1e6, occlusionSlices: 1, reflectionSteps: 0, bokehTaps: 0, streaks: false, shadowSize: 2048, shadowTaps: 4 },
  medium: { scale: 0.59, maxPixels: 3.7e6, occlusionSlices: 1, reflectionSteps: 12, bokehTaps: 22, streaks: false, shadowSize: 4096, shadowTaps: 6 },
  high: { scale: 0.67, maxPixels: 4.2e6, occlusionSlices: 2, reflectionSteps: 20, bokehTaps: 34, streaks: true, shadowSize: 4096, shadowTaps: 8 },
  ultra: { scale: 0.86, maxPixels: 8.5e6, occlusionSlices: 3, reflectionSteps: 32, bokehTaps: 56, streaks: true, shadowSize: 4096, shadowTaps: 14 },
};

/** Internal resolutions the governor may choose. Few and far apart, because each change reallocates. */
const LADDER = [0.45, 0.5, 0.56, 0.62, 0.69, 0.77, 0.86];

/**
 * Dynamic resolution: steers the internal scale so a frame fits the display interval.
 * Drops quickly, climbs only after a long calm stretch, and backs off longer each time a climb failed.
 */
export class Governor {
  private rung = 4;
  private load = 0;
  private samples = 0;
  private calm = 0;
  private patience = 4;
  private sinceClimb = 1e3;
  /** 0 none … 2 drop to cheaper features, once the lowest resolution is not enough. */
  relief = 0;

  constructor(private readonly budget = 13.2) {}

  get scale(): number {
    return LADDER[this.rung]!;
  }

  /** Feed one frame's GPU milliseconds. Returns true when scale or relief changed. */
  update(ms: number, dt: number): boolean {
    this.sinceClimb += dt;
    const fresh = this.samples < 10;
    this.load += (Math.min(ms, fresh ? 60 : this.load * 1.5 + 1) - this.load) * (fresh ? 0.3 : 0.06);
    if (++this.samples < 30) return false;
    if (this.load > this.budget * 1.08) {
      if (this.sinceClimb < 6) this.patience = Math.min(60, this.patience * 2);
      const steps = this.load > this.budget * 1.6 ? 2 : 1;
      if (this.rung === 0) {
        if (this.relief === 2) return false;
        this.relief++;
      } else this.rung = Math.max(0, this.rung - steps);
      return this.settle();
    }
    const next = LADDER[this.rung + 1];
    const forecast = next ? this.load * (0.35 + 0.65 * (next / this.scale) ** 2) : Infinity;
    const roomy = this.relief ? this.load < this.budget * 0.6 : forecast < this.budget * 0.88;
    this.calm = roomy ? this.calm + dt : 0;
    if (this.calm < this.patience) return false;
    if (this.relief) this.relief--;
    else this.rung++;
    this.sinceClimb = 0;
    return this.settle();
  }

  private settle(): boolean {
    this.samples = 0;
    this.calm = 0;
    return true;
  }
}
