import { describe, expect, it } from 'vitest';
import { REACH, TALLEST, TEXELS } from '../src/engine/farshore/kit';
import { farShore } from '../src/engine/farshore/layout';

const kit = farShore();
const slices = kit.geometries().map((g) => ({ at: g.attributes.position!.array, facing: g.attributes.normal!.array, index: g.index!.array }));
const height = (yaw: number, far: number): number => {
  const [i, j] = [Math.sin(yaw) * far, Math.cos(yaw) * far].map((v) => Math.floor(((v + REACH) / (REACH * 2)) * TEXELS)) as [number, number];
  return (kit.heights[j * TEXELS + i]! / 255) * TALLEST;
};
/** Tallest thing in every degree of the circle. */
const outline = Array.from({ length: 360 }, (_, i) => Math.max(...Array.from({ length: 250 }, (_, k) => height((i * Math.PI) / 180, 340 + k * 2))));

describe('far shore', () => {
  it('leaves the bay to the town and its boats', () => {
    for (const { at } of slices)
      for (let i = 0; i < at.length; i += 3) {
        const far = Math.hypot(at[i]!, at[i + 2]!);
        expect(far > 290 && far < REACH * 1.05, `corner ${far} m out`).toBe(true);
        expect(Number.isFinite(at[i + 1]!)).toBe(true);
      }
  });

  it('turns every face outwards', () => {
    let wrong = 0;
    for (const { at, facing, index } of slices)
      for (let i = 0; i < index.length; i += 3) {
        const [p, q, r] = [0, 1, 2].map((k) => [0, 1, 2].map((c) => at[index[i + k]! * 3 + c]!)) as [number[], number[], number[]];
        const [e, f] = [q, r].map((v) => v.map((x, c) => x - p[c]!)) as [number[], number[]];
        const n = [e[1]! * f[2]! - e[2]! * f[1]!, e[2]! * f[0]! - e[0]! * f[2]!, e[0]! * f[1]! - e[1]! * f[0]!];
        if (Math.hypot(...n) > 1e-3 && n.reduce((s, x, c) => s + x * facing[index[i]! * 4 + c]!, 0) <= 0) wrong++;
      }
    expect(wrong).toBe(0);
  });

  it('knows how far the sea is open', () => {
    const SIDE = 256;
    const shores = kit.shores(SIDE);
    const open = (yaw: number, far: number): number => {
      const [i, j] = [Math.sin(yaw) * far, Math.cos(yaw) * far].map((v) => Math.floor(((v + REACH) / (REACH * 2)) * SIDE)) as [number, number];
      return shores[j * SIDE + i]!;
    };
    expect(open(0, 0)).toBeGreaterThan(280);
    for (let yaw = 0; yaw < Math.PI * 2; yaw += 0.1) {
      expect(open(yaw, 200)).toBeGreaterThan(90);
      expect(open(yaw, 600)).toBeLessThan(110);
    }
  });

  it('has low houses, towers and gaps of water in its outline', () => {
    const sorted = [...outline].sort((a, b) => a - b);
    expect(sorted[36]!).toBeLessThan(75);
    expect(sorted[180]!).toBeLessThan(130);
    expect(sorted[350]!).toBeGreaterThan(120);
  });

  it('never repeats round the circle', () => {
    const mean = outline.reduce((s, h) => s + h, 0) / 360;
    const like = (turn: number): number => outline.reduce((s, h, i) => s + (h - mean) * (outline[(i + turn) % 360]! - mean), 0);
    for (let turn = 15; turn <= 180; turn++) expect(like(turn) / like(0), `turned by ${turn}°`).toBeLessThan(0.45);
  });
});
