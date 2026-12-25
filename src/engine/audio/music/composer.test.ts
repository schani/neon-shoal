import { describe, expect, it } from 'vitest';
import { type Bar, Composer, type Surroundings } from './composer';
import { chordClasses } from './harmony';

const city = (over: Partial<Surroundings> = {}): Surroundings => ({ mix: [1, 0, 0, 0, 0, 0], size: 1, tier: 2, hour: 21, night: 1, ...over });
const only = (i: number): number[] => Array.from({ length: 6 }, (_, k) => (k === i ? 1 : 0));
const play = (bars: number, around: Surroundings, seed = 1): Bar[] => {
  const c = new Composer(seed);
  return Array.from({ length: bars }, () => c.next(around));
};
const pitched = (b: Bar) => b.notes.filter((n) => n.kind === 'tone');

describe('composer', () => {
  it('stays in the key or on the chord', () => {
    for (let style = 0; style < 6; style++) {
      for (const bar of play(80, city({ mix: only(style) }), style + 3)) {
        const allowed = new Set([...[0, 2, 3, 5, 7, 8, 10].map((s) => (s + bar.harmony.key) % 12), ...chordClasses(bar.harmony)]);
        expect(pitched(bar).filter((n) => !allowed.has(n.midi % 12)), JSON.stringify(bar.harmony)).toEqual([]);
        expect(bar.pads.flatMap((p) => p.notes).filter((m) => !chordClasses(bar.harmony).includes(m % 12))).toEqual([]);
      }
    }
  });

  it('keeps every note inside its bar and the density playable', () => {
    for (const bar of play(200, city({ mix: [0, 0, 0, 0, 0.5, 0.5] }))) {
      expect(bar.notes.filter((n) => !(n.beat >= 0 && n.beat < 4.1 && n.gain >= 0))).toEqual([]);
      expect(bar.notes.length / (240 / bar.bpm)).toBeLessThan(26);
      expect(bar.bpm).toBeGreaterThanOrEqual(66);
      expect(bar.bpm).toBeLessThanOrEqual(84);
    }
  });

  it('does not repeat itself and leaves long rests', () => {
    const bars = play(400, city());
    const prints = bars.map((b) => b.notes.map((n) => `${n.id}${n.midi}@${Math.round(n.beat * 4)}`).sort().join());
    expect(new Set(prints.filter((p) => p)).size / prints.filter((p) => p).length).toBeGreaterThan(0.9);
    expect(new Set(bars.map((b) => b.section)).size).toBe(5);
    expect(new Set(bars.map((b) => b.harmony.key)).size).toBeGreaterThan(2);
    const quiet = bars.filter((b) => b.notes.length < 3).length / bars.length;
    expect(quiet).toBeGreaterThan(0.03);
    expect(quiet).toBeLessThan(0.3);
  });

  it('grows with the city and thins out at three in the morning', () => {
    const density = (around: Surroundings) => play(120, around).reduce((a, b) => a + b.notes.length, 0) / 120;
    const drums = (around: Surroundings) => play(120, around).some((b) => b.notes.some((n) => n.part === 'beat'));
    expect(density(city())).toBeGreaterThan(density(city({ size: 0.3 })) * 1.3);
    expect(density(city({ hour: 3 }))).toBeLessThan(density(city()) * 0.75);
    expect(drums(city({ mix: only(9), size: 0 }))).toBe(false);
    expect(drums(city())).toBe(true);
  });
});
