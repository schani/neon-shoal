import { describe, expect, it } from 'vitest';
import { moment, tubeNormals } from '../src/engine/holo/film';

describe('film', () => {
  const reel = Int16Array.from([0, 0, 0, 0, 32767, 0, 0, 16384, 0, 32767, 0, 0]);
  const at = (frame: number) => {
    const out = new Float32Array(4);
    moment(out, reel, frame, [1, 1, 1, 2]);
    return [...out];
  };

  it('shows every frame as recorded and never leaves the reel', () => {
    [0, 1, 2].forEach((f) => at(f).forEach((v, i) => expect(v).toBeCloseTo((reel[f * 4 + i]! / 32767) * (i === 3 ? 2 : 1), 5)));
    expect(at(-3)).toEqual(at(0));
    expect(at(9)).toEqual(at(2));
    const first = new Float32Array(1);
    moment(first, reel, 0.5, [1, 1, 1, 2], 4);
    expect(first[0]).toBe(at(0.5)[0]);
  });

  it('turns the normals of a tube outwards', () => {
    const [round, rows] = [12, 4];
    const ring = (k: number) => [Math.sin((k / round) * Math.PI * 2), Math.cos((k / round) * Math.PI * 2)] as const;
    const p = Float32Array.from(Array.from({ length: round * rows }, (_, i) => [ring(i)[0], -Math.floor(i / round), ring(i)[1]]).flat());
    const n = new Float32Array(p.length);
    tubeNormals(n, p, round, rows);
    for (let i = 0; i < n.length; i += 3) expect(n[i]! * p[i]! + n[i + 2]! * p[i + 2]!).toBeCloseTo(1, 4);
  });
});
