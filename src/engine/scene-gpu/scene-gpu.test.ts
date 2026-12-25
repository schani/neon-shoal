import { expect, test } from 'vitest';
import { Mat, MeshWriter } from '../geometry/meshWriter';
import { boundsOf, CLUSTER_WORDS, cluster, ERRORS, FINE } from './clusters';
import { Heap } from './heap';
import { ready, simplify } from './simplify';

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

const clutter = () => {
  const w = new MeshWriter().stream('core').frame(20, 5, -30).surface(Mat.concrete, 0x808080);
  for (let i = 0; i < 40; i++) w.box((i * 7) % 11, (i * 3) % 5, (i * 5) % 9, 0.5 + (i % 3), 0.3, 0.8);
  w.tube([[0, 0, 0], [0, 4, 0], [3, 5, 1]], 0.2, 8);
  return w.finish().chunks;
};

test('clusters hold all triangles and are dropped only when all face away', () => {
  const chunks = clutter();
  const c = chunks.core!;
  const { centre: around } = boundsOf(chunks);
  const { index, rows } = cluster(c.position, c.index, 'core', around, true);
  const triangles = (list: ArrayLike<number>): string[] => Array.from({ length: c.index.length / 3 }, (_, t) => `${list[t * 3]},${list[t * 3 + 1]},${list[t * 3 + 2]}`).sort();
  expect(triangles(index)).toEqual(triangles(c.index));
  const short = (v: number): number => (v << 16) >> 16;
  const byte = (v: number): number => ((v << 24) >> 24) / 127;
  let seen = 0;
  let dropped = 0;
  for (let at = 0; at < rows.length; at += CLUSTER_WORDS) {
    const n = ((rows[at]! >>> 24) & 63) + 1;
    expect(rows[at + 1]).toBe(seen * 3);
    seen += n;
    const centre = [around[0] + short(rows[at + 3]!) / FINE, around[1] + short(rows[at + 3]! >>> 16) / FINE, around[2] + short(rows[at + 4]!) / FINE];
    const radius = (rows[at + 4]! >>> 16) / FINE;
    const axis = [byte(rows[at + 5]!), byte(rows[at + 5]! >>> 8), byte(rows[at + 5]! >>> 16)];
    const cut = byte(rows[at + 5]! >>> 24);
    const corners = Array.from({ length: n * 3 }, (_, i) => {
      const v = index[rows[at + 1]! + i]! * 3;
      return [c.position[v]!, c.position[v + 1]!, c.position[v + 2]!];
    });
    for (const p of corners) expect(Math.hypot(...p.map((x, k) => x - centre[k]!))).toBeLessThanOrEqual(radius);
    for (const eye of [[60, 5, -30], [-20, 9, -30], [20, 40, -30], [20, 5, 20], [21, 5.5, -70]]) {
      const ray = centre.map((x, k) => x - eye[k]!);
      if (cut >= 1 || ray.reduce((s, x, k) => s + x * axis[k]!, 0) < cut * Math.hypot(...ray) + radius) continue;
      dropped++;
      for (let i = 0; i < corners.length; i += 3) {
        const [a, b, d] = [corners[i]!, corners[i + 1]!, corners[i + 2]!];
        const [u, v, e] = [b.map((x, k) => x - a[k]!), d.map((x, k) => x - a[k]!), a.map((x, k) => x - eye[k]!)];
        const facing = (u[1]! * v[2]! - u[2]! * v[1]!) * e[0]! + (u[2]! * v[0]! - u[0]! * v[2]!) * e[1]! + (u[0]! * v[1]! - u[1]! * v[0]!) * e[2]!;
        expect(facing).toBeGreaterThan(-1e-3);
      }
    }
  }
  expect(seen).toBe(c.index.length / 3);
  expect(dropped).toBeGreaterThan(0);
});

test('levels get coarser, stay within the drawing and keep what shines', async () => {
  await ready;
  const c = clutter().core!;
  let last = c.index.length;
  for (const level of simplify(c)) {
    if (!level) continue;
    expect(level.length).toBeLessThan(last);
    expect(Math.max(...level)).toBeLessThan(c.vertices);
    last = level.length;
  }
  const lamp = new MeshWriter().stream('core').frame(0, 0, 0).surface(Mat.neon, 0xff2040).box(0, 0, 0, 1, 0.02, 0.02).finish().chunks.core!;
  const cable = new MeshWriter().stream('core').frame(0, 0, 0).surface(Mat.metal, 0x202020).box(0, 0, 0, 1, 0.02, 0.02).finish().chunks.core!;
  const coarsest = (list: (Uint32Array | null)[]): number => list.reduce((n, l) => l?.length ?? n, Infinity);
  expect(ERRORS.length).toBe(4);
  expect(coarsest(simplify(lamp))).toBeGreaterThan(0);
  expect(coarsest(simplify(cable))).toBe(0);
});

test.each(['alone', 'hanging from an awning'])('a sheet drawn from both sides keeps its surface at every level, %s', async (where) => {
  await ready;
  const w = new MeshWriter().stream('core').frame(0, 0, 0).surface(Mat.rubber, 0x202020);
  const awning = where !== 'alone';
  const [columns, height] = awning ? [12, 0.16] : [1, 1.2];
  const wave = (i: number): number => (awning ? Math.sin(i * 1.7) * 0.008 : 0);
  for (let i = 0; i < columns; i++) {
    const [l, r] = [(i / columns) * 1.4, ((i + 1) / columns) * 1.4];
    for (const facing of [1, -1]) {
      const at = w.count;
      for (const [x, y, z] of [[l, 0, wave(i)], [r, 0, wave(i + 1)], [r, height, 0], [l, height, 0]] as const) w.vertex(x, y, z, 0, 0, facing, x, y);
      for (const [a, b, c] of facing > 0 ? [[0, 1, 2], [0, 2, 3]] : [[2, 1, 0], [3, 2, 0]]) w.tri(at + a!, at + b!, at + c!);
    }
  }
  if (awning) {
    const at = w.count;
    for (const [x, y, z] of [[0, height, 0], [1.4, height, 0], [1.4, 0.5, -1], [0, 0.5, -1]] as const) w.vertex(x, y, z, 0, 0.95, 0.3, x, z);
    w.tri(at, at + 1, at + 2);
    w.tri(at, at + 2, at + 3);
  }
  const c = w.finish().chunks.core!;
  const surface = (list: ArrayLike<number>): number => {
    let sum = 0;
    for (let i = 0; i < list.length; i += 3) {
      const [ax, ay, bx, by, cx, cy] = [0, 1, 2].flatMap((k) => [c.position[list[i + k]! * 3]!, c.position[list[i + k]! * 3 + 1]!]) as [number, number, number, number, number, number];
      sum += Math.abs((bx - ax) * (cy - ay) - (cx - ax) * (by - ay)) / 2;
    }
    return sum;
  };
  let shown: ArrayLike<number> = c.index;
  for (const level of simplify(c)) {
    shown = level ?? shown;
    expect(surface(shown)).toBeCloseTo(surface(c.index), 2);
  }
});

test('a flat wall keeps the light painted onto it at every level, and an even one costs nothing', async () => {
  await ready;
  const cells = 24;
  const wall = (glow: (x: number, y: number) => number) => {
    const w = new MeshWriter().stream('core').frame(0, 0, 0);
    for (let j = 0; j <= cells; j++) for (let i = 0; i <= cells; i++) w.surface(Mat.concrete, 0x808080, { glow: glow(i / cells, j / cells) }).vertex((i / cells) * 3, (j / cells) * 3, 0, 0, 0, 1, i, j);
    for (let j = 0; j < cells; j++)
      for (let i = 0; i < cells; i++) {
        const a = j * (cells + 1) + i;
        w.tri(a, a + 1, a + cells + 2);
        w.tri(a, a + cells + 2, a + cells + 1);
      }
    return w.finish().chunks.core!;
  };
  const c = wall((x, y) => Math.exp(-((x - 0.5) ** 2 + (y - 0.5) ** 2) * 18));
  const light = (i: number): number => (c.tint[i]! >>> 24) / 255;
  let shown: ArrayLike<number> = c.index;
  for (const level of simplify(c)) {
    shown = level ?? shown;
    let off = 0;
    for (let v = 0; v < c.vertices; v++) {
      const [x, y] = [c.position[v * 3]!, c.position[v * 3 + 1]!];
      for (let t = 0; t < shown.length; t += 3) {
        const [a, b, d] = [shown[t]!, shown[t + 1]!, shown[t + 2]!];
        const side = (p: number, q: number): number => (c.position[q * 3]! - c.position[p * 3]!) * (y - c.position[p * 3 + 1]!) - (c.position[q * 3 + 1]! - c.position[p * 3 + 1]!) * (x - c.position[p * 3]!);
        const [u, s, r] = [side(b, d), side(d, a), side(a, b)];
        if (Math.min(u, s, r) < -1e-6) continue;
        off = Math.max(off, Math.abs((u * light(a) + s * light(b) + r * light(d)) / (u + s + r) - light(v)));
        break;
      }
    }
    expect(off).toBeLessThan(0.2);
  }
  expect(simplify(wall(() => 0.5))[0]!.length).toBe(6);
});
