import { expect, test } from 'vitest';
import { Mat, MeshWriter } from '../geometry/meshWriter';
import { boundsOf, CLUSTER, CLUSTER_WORDS, clusterRows, FINE } from './clusters';
import { Heap } from './heap';

test('ranges never overlap and gaps are reused', () => {
  const heap = new Heap();
  const held: [number, number][] = [];
  let seed = 7;
  const random = (n: number): number => (seed = (seed * 48271) % 2147483647) % n;
  for (let i = 0; i < 4000; i++) {
    if (held.length > 60 || (held.length && random(3) === 0)) heap.release(...held.splice(random(held.length), 1)[0]!);
    else {
      const size = 1 + random(40);
      held.push([heap.claim(size), size]);
    }
    if (i % 100) continue;
    held.sort((a, b) => a[0] - b[0]);
    held.forEach(([start, size], k) => expect(start + size).toBeLessThanOrEqual(held[k + 1]?.[0] ?? heap.high));
  }
  expect(heap.high).toBeLessThan(4000);
  for (const h of held) heap.release(...h);
  expect(heap.high).toBe(0);
  expect(heap.used).toBe(0);
});

test('a cluster holds its triangles and is dropped only when all face away', () => {
  const w = new MeshWriter().stream('core').frame(20, 5, -30).surface(Mat.concrete, 0x808080);
  for (let i = 0; i < 40; i++) w.box((i * 7) % 11, (i * 3) % 5, (i * 5) % 9, 0.5 + (i % 3), 0.3, 0.8);
  w.tube([[0, 0, 0], [0, 4, 0], [3, 5, 1]], 0.2, 8);
  const { chunks } = w.finish();
  const c = chunks.core!;
  const around = boundsOf(chunks);
  const count = c.index.length / 3;
  const rows = new Uint32Array(Math.ceil(count / CLUSTER) * CLUSTER_WORDS);
  expect(clusterRows(rows, 0, 5, 15, 'core', c.position, c.index, 0, 0, 0, around)).toBe(rows.length);
  const short = (v: number): number => (v << 16) >> 16;
  const byte = (v: number): number => ((v << 24) >> 24) / 127;
  let seen = 0;
  for (let at = 0; at < rows.length; at += CLUSTER_WORDS) {
    const n = ((rows[at]! >>> 23) & 63) + 1;
    seen += n;
    const centre = [around.x + short(rows[at + 3]!) / FINE, around.y + short(rows[at + 3]! >>> 16) / FINE, around.z + short(rows[at + 4]!) / FINE];
    const radius = (rows[at + 4]! >>> 16) / FINE;
    const axis = [byte(rows[at + 5]!), byte(rows[at + 5]! >>> 8), byte(rows[at + 5]! >>> 16)];
    const cut = byte(rows[at + 5]! >>> 24);
    const corners = Array.from({ length: n * 3 }, (_, i) => {
      const v = c.index[rows[at + 1]! + i]! * 3;
      return [c.position[v]!, c.position[v + 1]!, c.position[v + 2]!];
    });
    for (const p of corners) expect(Math.hypot(...p.map((x, k) => x - centre[k]!))).toBeLessThanOrEqual(radius);
    for (const eye of [[60, 5, -30], [-20, 9, -30], [20, 40, -30], [20, 5, 20], [21, 5.5, -70]]) {
      const ray = centre.map((x, k) => x - eye[k]!);
      if (cut >= 1 || ray.reduce((s, x, k) => s + x * axis[k]!, 0) < cut * Math.hypot(...ray) + radius) continue;
      for (let i = 0; i < corners.length; i += 3) {
        const [a, b, d] = [corners[i]!, corners[i + 1]!, corners[i + 2]!];
        const [u, v, e] = [b.map((x, k) => x - a[k]!), d.map((x, k) => x - a[k]!), a.map((x, k) => x - eye[k]!)];
        const facing = (u[1]! * v[2]! - u[2]! * v[1]!) * e[0]! + (u[2]! * v[0]! - u[0]! * v[2]!) * e[1]! + (u[0]! * v[1]! - u[1]! * v[0]!) * e[2]!;
        expect(facing).toBeGreaterThan(-1e-3);
      }
    }
  }
  expect(seen).toBe(count);
});
