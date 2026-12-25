import { describe, expect, it } from 'vitest';
import type { AudioEngine } from '../src/engine';
import { type Folk, Voices } from '../src/scene/voices';

/** `n` people around a point, all of them walking and talking. */
function folk(n: number, at: number): Folk {
  const f = (fill: (i: number) => number) => Float32Array.from({ length: n }, (_, i) => fill(i));
  const walkers = { high: n, x: f((i) => at + (i % 20)), y: f(() => 1.6), z: f((i) => Math.floor(i / 20) * 1.5), speed: f(() => 1.2), talk: f(() => 1), open: f(() => 1) };
  return { walkers, present: (i) => i % 7 !== 0 };
}
const ear = { x: 0, y: 3, z: 0 };

describe('voices of a crowd', () => {
  const voices = new Voices({} as AudioEngine);
  const gain = (bed: string) => voices.sources.filter((s) => s.bed.startsWith(bed)).reduce((sum, s) => sum + s.gain, 0);
  const hear = (n: number, at: number, rain = 0) => {
    voices.survey(folk(n, at), ear, rain);
    return { loudness: voices.loudness, murmur: gain('murmur'), talk: gain('tongue'), shoes: gain('shoes'), brollies: gain('rainCover') };
  };

  it('grow with the number of people and thin out with distance', () => {
    const [few, many, away] = [hear(12, 2), hear(900, 2), hear(900, 200)];
    expect(many.loudness).toBeGreaterThan(few.loudness * 1.5);
    expect(many.murmur).toBeGreaterThan(few.murmur);
    expect(away.loudness).toBeLessThan(many.loudness / 2);
    expect(away.murmur + away.shoes + away.talk).toBe(0);
  });

  it('are a few conversations at most, and umbrellas only in the rain', () => {
    const dry = hear(900, 2);
    expect(voices.sources.filter((s) => s.bed.startsWith('tongue') && s.gain > 0).length).toBe(3);
    expect(dry.brollies).toBe(0);
    expect(hear(900, 2, 0.8).brollies).toBeGreaterThan(0);
    expect(hear(0, 2)).toEqual({ loudness: 0, murmur: 0, talk: 0, shoes: 0, brollies: 0 });
  });
});
