import { describe, expect, it } from 'vitest';
import { Pace } from './pace';
import { FEATURES, Governor, type Quality } from './quality';

interface Chip {
  hz?: number;
  quality?: Quality;
  /** Milliseconds of a frame on the GPU whatever the resolution, and those that full resolution adds, as time goes by. */
  cost: (seconds: number) => readonly [fixed: number, full: number];
  script?: number;
  /** Share of frames that other programs hold up for 15 ms. */
  held?: number;
}

/** A game on a screen: every beat asks for a picture unless two are under way, and each picture shows on the first beat after it is done. */
class Play {
  readonly pace = new Pace();
  readonly governor: Governor;
  private seed = 7;
  private beats = 0;
  private free = 0;
  private last = 0;
  /** When the script is through with its frame. */
  private idle = 0;
  private readonly under: { done: number; ms: number; dt: number; script: number }[] = [];

  constructor(private readonly chip: Chip) {
    this.governor = new Governor(FEATURES[chip.quality ?? 'high'], this.pace);
  }

  private random(): number {
    return (this.seed = (this.seed * 16807) % 2147483647) / 2147483647;
  }

  /** `gaps`: beats between pictures. `changes` of rate and of resolution or features. */
  run(seconds: number): { gaps: number[]; fps: number; rates: number; changes: number; ms: number } {
    const { chip, governor: g, pace, under } = this;
    const beat = 1000 / (chip.hz ?? 120);
    const shown: number[] = [];
    let [rates, changes, ms] = [0, 0, 0];
    for (const end = this.beats + (seconds * 1000) / beat; this.beats < end; this.beats++) {
      const now = this.beats * beat;
      while (under[0] && under[0].done <= now) {
        const { ms, dt, script } = under.shift()!;
        const { every } = pace;
        if (g.update(ms, dt, script)) changes++;
        if (pace.every !== every) rates++;
      }
      if (under.length > 1 || now < this.idle || !pace.due(now)) continue;
      const [fixed, full] = chip.cost(now / 1000);
      ms = (fixed + full * g.scale ** 2) * [1, 0.8, 0.6][g.relief]!;
      const seen = ms * (0.92 + 0.16 * this.random()) + (this.random() < 0.002 ? 12 : 0);
      const script = (chip.script ?? 3) + (this.random() < (chip.held ?? 0) ? 15 : 0);
      this.free = Math.max(this.free + seen, now + 1 + seen, now + script);
      this.idle = now + script;
      under.push({ done: this.free, ms: seen, dt: (now - this.last) / 1000, script });
      this.last = now;
      shown.push(Math.max((shown.at(-1) ?? -1) + 1, Math.ceil(this.free / beat)));
    }
    const gaps = shown.slice(1).map((s, i) => s - shown[i]!);
    return { gaps, fps: (gaps.length / (shown.at(-1)! - shown[0]!)) * (1000 / beat), rates, changes, ms };
  }
}

const steady = (fixed: number, full: number) => () => [fixed, full] as const;
/** Share of pictures that stay as long as the one before. */
const even = (gaps: number[]): number => gaps.filter((g, i) => g === gaps[i - 1]).length / gaps.length;

describe('Governor', () => {
  it.each([60, 120, 144])('gives an even rate at %d Hz whatever a frame costs', (hz) => {
    for (const [fixed, full] of [[1, 2], [2, 6], [3, 9], [3, 14], [4, 22], [5, 30]] as const) {
      const play = new Play({ hz, cost: steady(fixed, full) });
      play.run(90);
      const { gaps, rates, changes, fps } = play.run(120);
      expect(even(gaps), `${fixed} + ${full} ms`).toBeGreaterThan(0.97);
      expect(rates + changes).toBeLessThanOrEqual(2);
      expect(fps).toBeGreaterThan(57);
    }
  });

  it('fills every beat of a fast screen where that leaves room, and every second one elsewhere', () => {
    const rate = (fixed: number, full: number, hz: number): number => {
      const play = new Play({ hz, cost: steady(fixed, full) });
      play.run(30);
      return Math.round(play.run(20).fps / 6) * 6;
    };
    expect(rate(2, 6, 120)).toBe(120);
    expect(rate(3, 12, 120)).toBe(60);
    expect(rate(2, 6, 60)).toBe(60);
    expect(rate(1, 5, 144)).toBe(144);
    expect(rate(3, 12, 144)).toBe(72);
  });

  it('does not double the rate when the script cannot follow', () => {
    const play = new Play({ cost: steady(1, 3), script: 7 });
    play.run(30);
    expect(Math.round(play.run(20).fps)).toBe(60);
    expect(play.governor.scale).toBe(1);
  });

  it('stays at one rate while the view goes in and out', () => {
    const play = new Play({ cost: (s) => [2.2 + Math.sin(s * 0.7), 6] });
    play.run(60);
    const { rates, changes } = play.run(300);
    expect(rates + changes).toBeLessThanOrEqual(6);
  });

  it('gives resolution back when the scene gets lighter', () => {
    const play = new Play({ hz: 60, cost: (s) => (s < 60 ? [5, 34] : [2, 6]) });
    play.run(60);
    const low = play.governor.scale;
    play.run(60);
    expect(play.governor.scale).toBeGreaterThan(low);
    expect(play.governor.relief).toBe(0);
  });

  it('gives the features back that a passing overload has cost', () => {
    const play = new Play({ hz: 60, cost: (s) => (s < 10 ? [5, 40] : [9, 10]) });
    play.governor.showing = true;
    play.run(10);
    expect(play.governor.relief).toBeGreaterThan(0);
    play.run(40);
    expect(play.governor.relief).toBe(0);
  });

  it('gives up pictures and no pixels when the script is slow', () => {
    const play = new Play({ cost: steady(2, 5), script: 19 });
    play.run(30);
    const { fps, gaps } = play.run(20);
    expect(play.governor.scale).toBeGreaterThanOrEqual(0.67);
    expect(play.governor.relief).toBe(0);
    expect(Math.round(fps)).toBe(40);
    expect(even(gaps)).toBeGreaterThan(0.95);
  });

  it('has an even rate again half a second after others took half the chip', () => {
    for (const hz of [60, 120]) {
      const play = new Play({ hz, cost: (s) => (s < 30 ? [3, 9] : [6, 18]) });
      play.run(30.5);
      const { gaps, rates, changes } = play.run(10);
      expect(even(gaps)).toBeGreaterThan(0.95);
      expect(rates + changes).toBeLessThanOrEqual(2);
    }
  });

  it('holds 60 while other programs hold up some frames', () => {
    const play = new Play({ cost: steady(3, 9), held: 0.08 });
    play.run(20);
    const { rates, changes, fps } = play.run(60);
    expect(rates + changes).toBeLessThanOrEqual(1);
    expect(fps).toBeGreaterThan(55);
  });

  it('shows 30 even pictures a second where 60 are out of reach', () => {
    const play = new Play({ hz: 60, cost: steady(26, 20) });
    play.run(20);
    const { gaps, fps } = play.run(20);
    expect(Math.round(fps)).toBe(30);
    expect(even(gaps)).toBeGreaterThan(0.95);
  });

  it('starts a small window at a finer scale', () => {
    const { high, performance } = FEATURES;
    const scale = (level: typeof high, pixels?: number) => new Governor(level, new Pace(), pixels).scale;
    expect(scale(high)).toBe(0.67);
    expect(scale(high, 2560 * 1440)).toBe(0.67);
    expect(scale(high, 1920 * 1080)).toBe(0.86);
    expect(scale(high, 1600 * 900)).toBe(1);
    expect(scale(performance, high.maxPixels)).toBe(performance.scales[performance.start]);
  });

  it('spends more of the frame while nobody plays, and takes it back', () => {
    const play = new Play({ hz: 120, cost: steady(3, 11.5) });
    play.run(40);
    const playing = play.governor.scale;
    play.governor.showing = true;
    expect(play.run(40).ms).toBeLessThan(16.6);
    expect(play.governor.scale).toBeGreaterThan(playing);
    play.governor.showing = false;
    expect(play.run(40).ms).toBeLessThan(14.3);
  });
});

describe('Pace', () => {
  const ask = (p: Pace, from: number, gaps: number[]): number => gaps.reduce((t, g) => (p.due(t + g), t + g), from);

  it('knows the beat of the screen, however uneven its clock', () => {
    for (const hz of [60, 75, 120, 144, 240]) {
      const p = new Pace();
      ask(p, 1000, Array.from({ length: 900 }, (_, i) => 1000 / hz + (i % 2 ? 0.4 : -0.4)));
      expect(1000 / p.beat).toBeCloseTo(hz, 0);
    }
  });

  it('is not misled by a second in which the machine leaves out beats', () => {
    const p = new Pace();
    let t = ask(p, 1000, Array(200).fill(1000 / 120));
    t = ask(p, t, Array(120).fill(1000 / 60));
    expect(1000 / p.beat).toBeCloseTo(120, 0);
    ask(p, t, Array(1200).fill(1000 / 60));
    expect(1000 / p.beat).toBeCloseTo(60, 0);
  });
});
