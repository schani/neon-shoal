import { expect, it } from 'vitest';
import { Puppet } from '../src/engine/actors/people/puppet';
import { CHANNELS } from '../src/engine/actors/people/poser';

it('never changes more than half of a pose at once, whenever a fade is cut short', () => {
  const clips = ['a', 'b', 'c'].map((name) => ({ name, count: 100, fps: 30, speed: 0, leg: 1, start: 0 }));
  const body = { legs: 1, height: 1.7, rest: [], bind: Array.from({ length: 24 }, (_, i) => [0, i * 0.1, 0]).flat() };
  const row = new Float32Array(CHANNELS * 4);
  for (let cut = 0; cut < 30; cut++) {
    const p = new Puppet(clips as never, 0, body as never, 1, 0.3, 0);
    const shares = () => {
      p.write(row, 0);
      const out = [0, 0, 0];
      out[row[8]!]! += 1 - row[12]!;
      out[row[10]!]! += row[12]!;
      return out;
    };
    p.play(1);
    for (let i = 0; i < cut; i++) p.advance(1 / 60);
    const before = shares();
    p.play(2);
    const after = shares();
    expect(Math.max(...before.map((v, i) => Math.abs(v - after[i]!)))).toBeLessThanOrEqual(0.5);
  }
});
