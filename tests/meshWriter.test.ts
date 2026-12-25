import { expect, it } from 'vitest';
import { MeshWriter } from '../src/engine/geometry/meshWriter';
import { portions } from '../src/engine/geometry/portions';

/** Volume within a closed mesh; positive when its faces look outwards. Also checks that normals do. */
function volume(draw: (w: MeshWriter) => void): number {
  const w = new MeshWriter();
  draw(w);
  const { position: p, normal, index } = w.finish().chunks.core!;
  const at = (i: number) => [p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!] as const;
  const s8 = (v: number, k: number) => ((v >> (k * 8)) << 24) >> 24;
  let sum = 0;
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [at(index[i]!), at(index[i + 1]!), at(index[i + 2]!)];
    const [e, f] = [b.map((v, k) => v - a[k]!), c.map((v, k) => v - a[k]!)] as [number[], number[]];
    const n = [e[1]! * f[2]! - e[2]! * f[1]!, e[2]! * f[0]! - e[0]! * f[2]!, e[0]! * f[1]! - e[1]! * f[0]!];
    sum += (a[0] * n[0]! + a[1] * n[1]! + a[2] * n[2]!) / 6;
    for (let k = 0; k < 3; k++) {
      const m = normal[index[i + k]!]!;
      expect(n[0]! * s8(m, 0) + n[1]! * s8(m, 1) + n[2]! * s8(m, 2)).toBeGreaterThanOrEqual(-1e-6);
    }
  }
  return sum;
}

it('closes rounded shapes and turns their faces outwards', () => {
  expect(volume((w) => w.bevelBox(1, 1, 1, 3, 2, 4, 0.05))).toBeCloseTo(6, 1);
  expect(volume((w) => w.lathe(2, 1, [[0, 0], [0.5, 0], [0.5, 1], [0, 1]], 48))).toBeCloseTo(Math.PI / 4, 1);
});

it('gives every corner of a quad its normal, also where two corners meet', () => {
  const [a, b, c, d] = [[0, 0, 0], [1, 0, 0], [1, 0, -1], [0, 0, -1]] as [number, number, number][];
  const up = 127 << 8;
  const normals = (...corners: [number, number, number][]) => {
    const w = new MeshWriter();
    w.quad(...(corners as [typeof a, typeof a, typeof a, typeof a]));
    return [...(w.finish().chunks.core?.normal ?? [])].map((n) => n & 0xffffff);
  };
  for (const corners of [[a, b, c, d], [a, a, c, d], [a, b, b, d], [a, b, c, c], [a, b, c, a]]) expect(normals(...(corners as typeof a[]))).toEqual([up, up, up, up]);
  expect(normals(a, b, a, b)).toEqual([]);
});

it('cuts a drawing that is too large for 16-bit indices without losing a triangle', () => {
  const w = new MeshWriter();
  w.box(0, 0, 0, 1, 1, 1);
  w.stream('detail');
  for (let i = 0; i < 12_000; i++) w.box(i, 0, 0, i + 1, 1, 1);
  const { chunks } = w.finish();
  const corners = (c = chunks.detail!) => Array.from(c.index, (v) => c.position[v * 3]! + c.position[v * 3 + 1]! * 0.1 + c.position[v * 3 + 2]! * 0.01);
  const parts = portions(chunks);
  expect(chunks.detail!.vertices).toBeGreaterThan(3 * 65536);
  expect(parts.length).toBe(Math.ceil(chunks.detail!.vertices / 65536));
  expect(parts.map((p) => p.core?.vertices ?? 0)).toEqual([chunks.core!.vertices, ...parts.slice(1).map(() => 0)]);
  for (const { detail } of parts) expect(Math.max(...[detail!.vertices, ...detail!.index.slice(-3)])).toBeLessThanOrEqual(65536);
  expect(parts.flatMap((p) => corners(p.detail!))).toEqual(corners());
});
