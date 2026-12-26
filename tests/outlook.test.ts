import { describe, expect, it } from 'vitest';
import type { MeshChunk } from '../src/engine';
import { floors } from '../src/scene/architecture/outlook';

/** Quads, each by four corners and the way it faces. */
const mesh = (quads: readonly (readonly [number[], [number, number, number]])[]): MeshChunk => ({
  position: Float32Array.from(quads.flatMap(([corners]) => corners)),
  normal: Uint32Array.from(quads.flatMap(([, n]) => Array(4).fill(n.reduce((s, v, i) => s | ((Math.round(v * 127) & 255) << (i * 8)), 0)))),
  index: Uint32Array.from(quads.flatMap((_, q) => [0, 1, 2, 0, 2, 3].map((i) => q * 4 + i))),
}) as unknown as MeshChunk;
const floor = (wide: number, deep: number): [number[], [number, number, number]] => [[0, 0, 0, 0, 0, deep, wide, 0, deep, wide, 0, 0], [0, 1, 0]];
const wall = (x0: number, z0: number, x1: number, z1: number, high: number): [number[], [number, number, number]] => [[x0, 0, z0, x1, 0, z1, x1, high, z1, x0, high, z0], [0, 0, 1]];
const rails = (wide: number, deep: number, high: number) => [wall(0, 0, 0, deep, high), wall(0, deep, wide, deep, high), wall(wide, deep, wide, 0, high)];
const on = (wide: number, deep: number, ...walls: ReturnType<typeof wall>[]) => floors({ chunks: { core: mesh([floor(wide, deep), wall(0, 0, wide, 0, 3), ...walls]) } as never, props: [] as never }, 0, 0, [0, 0, wide, deep], 0.8, 12);

describe('places above the streets', () => {
  it('on a balcony at its rail, on a bare ledge nowhere', () => {
    expect(on(3, 1.2, ...rails(3, 1.2, 1)).map((a) => a.kind)).toContain('rail');
    expect(on(3, 1)).toEqual([]);
  });

  it('on a roof without a rail away from the edge', () => {
    const places = on(6, 6);
    expect(places.length).toBeGreaterThan(3);
    for (const { x, z } of places) expect(Math.min(x, 6 - x, 6 - z)).toBeGreaterThan(0.6);
  });
});
