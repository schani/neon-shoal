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
  /** Most steps along a ray through steam. */
  steamSteps: number;
}

/** A quality level: its features, what it gives up when even its lowest resolution is too slow, and its frame budget. */
interface Level extends Features {
  /** Output pixels before the canvas itself is scaled down. */
  maxPixels: number;
  relief: readonly Features[];
  /** GPU milliseconds per frame. */
  budget: number;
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

const lean: Features = { occlusionSlices: 1, reflectionSteps: 0, bokehTaps: 0, streaks: false, shadowSize: 2048, shadowTaps: 4, lamps: 10, lampShadows: 10, lampTaps: 3, steamSteps: 8 };
const modest: Features = { occlusionSlices: 1, reflectionSteps: 12, bokehTaps: 24, streaks: true, shadowSize: 4096, shadowTaps: 6, lamps: 13, lampShadows: 16, lampTaps: 4, steamSteps: 9 };
const full: Features = { occlusionSlices: 2, reflectionSteps: 20, bokehTaps: 40, streaks: true, shadowSize: 4096, shadowTaps: 8, lamps: 14, lampShadows: 24, lampTaps: 6, steamSteps: 14 };
const lavish: Features = { occlusionSlices: 3, reflectionSteps: 32, bokehTaps: 64, streaks: true, shadowSize: 4096, shadowTaps: 14, lamps: 23, lampShadows: 32, lampTaps: 10, steamSteps: 18 };

export const FEATURES: Record<Quality, Level> = {
  performance: { ...modest, maxPixels: 3.7e6, shadowSize: 2048, relief: [lean], budget: 13.2, scales: [0.5, 0.58, 0.67], start: 1, coarser: 1, loose: 2, mirror: 0.27 },
  high: { ...full, maxPixels: 4.2e6, relief: [modest, lean], budget: 13.2, scales: [0.6, 0.67, 0.75, 0.86, 1], start: 1, coarser: 0, loose: 1, mirror: 0.36 },
  ultra: { ...lavish, maxPixels: 8.5e6, relief: [full], budget: 28, scales: [0.75, 0.86, 1], start: 1, coarser: 0, loose: 1, mirror: 0.36 },
};

/** While nobody plays, a frame may fill the time a 60 Hz screen leaves, and a hitch as resolution changes disturbs nobody. */
const SHOW = { budget: 15.4, patience: 1, margin: 0.97 } as const;
const PLAY = { patience: 4, margin: 0.88 } as const;
/** How many times as long a frame may take once a relief ends. */
const RELIEVED = 1.15;

/**
 * Dynamic resolution: steers the internal scale so a frame fits the budget.
 * Drops quickly, climbs only after a long calm stretch, and backs off longer each time a climb failed.
 */
export class Governor {
  private rung: number;
  private load = 0;
  private samples = 0;
  private calm = 0;
  private patience: number = PLAY.patience;
  private onShow = false;
  private sinceClimb = 1e3;
  /** How many times cheaper features were needed, because the lowest resolution was not enough. */
  relief = 0;

  /** `pixels` of output: a small window starts with as many internal pixels as the largest, so at a finer scale. */
  constructor(
    private readonly level: Pick<Level, 'budget' | 'scales' | 'start' | 'relief' | 'maxPixels'>,
    pixels = level.maxPixels,
  ) {
    const { scales, start } = level;
    const most = scales[start]! * Math.sqrt(level.maxPixels / pixels);
    this.rung = Math.max(start, scales.findLastIndex((s) => s <= most));
  }

  /** Nobody plays: spend the whole frame on the picture. */
  set showing(on: boolean) {
    if (on === this.onShow) return;
    this.onShow = on;
    this.patience = (on ? SHOW : PLAY).patience;
  }

  get scale(): number {
    return this.level.scales[this.rung]!;
  }

  /** Feed one frame's GPU milliseconds. Returns true when scale or relief changed. */
  update(ms: number, dt: number): boolean {
    const { scales, relief } = this.level;
    const budget = this.onShow ? Math.max(SHOW.budget, this.level.budget) : this.level.budget;
    this.sinceClimb += dt;
    const fresh = this.samples < 10;
    this.load += (Math.min(ms, fresh ? 60 : this.load * 1.5 + 1) - this.load) * (fresh ? 0.3 : 0.06);
    if (++this.samples < 30) return false;
    if (this.load > budget * 1.08) {
      if (this.sinceClimb < 6) this.patience = Math.min(60, this.patience * 2);
      const steps = this.load > budget * 1.6 ? 2 : 1;
      if (this.rung === 0) {
        if (this.relief === relief.length) return false;
        this.relief++;
      } else this.rung = Math.max(0, this.rung - steps);
      return this.settle();
    }
    const next = scales[this.rung + 1];
    const forecast = this.relief ? this.load * RELIEVED : next ? this.load * (0.35 + 0.65 * (next / this.scale) ** 2) : Infinity;
    const roomy = forecast < budget * (this.onShow ? SHOW : PLAY).margin;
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
