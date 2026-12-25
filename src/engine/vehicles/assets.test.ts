import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { MODELS, STRIDE, unpack } from './assets';

describe('vehicle files', () => {
  it.each(MODELS)('%s can be read and is whole', async (name) => {
    const { buffer, byteOffset, byteLength } = readFileSync(`public/assets/vehicles/${name}.craft`);
    const { info, vertices, index } = await unpack((buffer as ArrayBuffer).slice(byteOffset, byteOffset + byteLength));
    expect(vertices.byteLength).toBe(info.vertices * STRIDE);
    expect(index.reduce((a, b) => Math.max(a, b), 0)).toBe(info.vertices - 1);
    expect(Number.isFinite(info.scale) && info.size.every(Number.isFinite)).toBe(true);
    expect(info.levels).toHaveLength(4);
    for (const { solid, glass } of info.levels) for (const [first, count] of [solid, glass]) expect(first + count).toBeLessThanOrEqual(index.length);
    expect(info.lamps.length).toBeGreaterThan(0);
  });
});
