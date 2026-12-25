import { describe, expect, it } from 'vitest';
import { createGrid, LEVELS } from '../src/model/index.ts';
import { lineup, pictures, stand } from '../tools/repetition/lineup.mjs';
import { doubles, each, itself, LIMITS, prepare, STOREY } from '../tools/repetition/measure.mjs';

const SCALE = 8;
const FLOORS = 9;

function dice(seed) {
  let s = seed * 7919;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A wall 9 m wide under grain and slow stains; `dark` tells how black it is at x, y metres. */
function strip(seed, dark = () => 0) {
  const r = dice(seed);
  const [width, height] = [9 * SCALE, Math.round(FLOORS * STOREY * SCALE)];
  const stains = Array.from({ length: 6 }, () => [r() * 9, r() * 30, 0.5 + r() * 2, r() * 0.3]);
  const data = new Float32Array(width * height);
  for (let j = 0; j < height; j++)
    for (let i = 0; i < width; i++) {
      const [x, y] = [i / SCALE, (height - j) / SCALE];
      const stain = stains.reduce((a, [u, v, s, k]) => a + k * Math.exp(-(((x - u) / s) ** 2) - ((y - v) / (s * 3)) ** 2), 0);
      data[j * width + i] = Math.max(0.01, 0.3 * (1 - Math.min(0.7, stain)) * (0.9 + 0.2 * r()) * (1 - 0.9 * dark(x, y)));
    }
  return prepare({ data, width, height, scale: SCALE });
}

const box = (x, y, [x0, y0, x1, y1]) => x > x0 && x < x1 && y > y0 && y < y1;
/** The same three openings on every floor. */
const module = (x, y) => [[0.8, 0.9, 2, 2.4], [3.4, 0.2, 5.6, 2.5], [7, 1.4, 7.6, 2.2]].some((b) => box(x, y % STOREY, b));
/** Every floor laid out anew. */
function varied(seed) {
  const r = dice(seed);
  const floors = Array.from({ length: FLOORS }, () => {
    const out = [];
    for (let x = 0.3 + r(); x < 8; x += 0.5 + r() * 1.6) {
      const [w, sill] = [0.5 + r() * 1.7, r() < 0.3 ? 0.1 : 0.6 + r() * 0.9];
      if (r() < 0.8) out.push([x, sill, Math.min(8.8, x + w), 1.9 + r() * 0.7]);
      x += w;
    }
    return out;
  });
  return (x, y) => (floors[Math.floor(y / STOREY)] ?? []).some((b) => box(x, y % STOREY, b));
}

const worst = (p) => Math.max(itself(p).storeys.score, itself(p).bays.score);

describe('the repetition meter', () => {
  it('sees every front whole', () => {
    const grid = createGrid();
    const { rooms, facades } = lineup(grid, 0);
    expect(facades.length).toBe(24);
    const built = Array.from({ length: grid.cellCount }, (_, c) => c).filter((c) => rooms[c * LEVELS + 1]);
    const quads = built.map((c) => [0, 1, 2, 3].map((k) => grid.quads[c * 4 + k] * 2).map((v) => [grid.verts[v], grid.verts[v + 1]]));
    const inside = (x, z) => quads.some((q) => new Set(q.map(([ax, az], k) => Math.sign((q[(k + 1) % 4][0] - ax) * (z - az) - (q[(k + 1) % 4][1] - az) * (x - ax)))).size === 1);
    for (const picture of pictures(facades)) {
      const fronts = picture.map((i) => facades[i]);
      const { x, z, yaw, distance } = stand(fronts, 0.5);
      const eye = [x + Math.sin(yaw) * distance, z + Math.cos(yaw) * distance];
      for (const { name, walls } of fronts)
        for (const { ends: [a, b], normal } of walls)
          for (const u of [0.1, 0.5, 0.9]) {
            const p = [0, 1].map((k) => a[k] + (b[k] - a[k]) * u + normal[k] * 0.05);
            const clear = Array.from({ length: 300 }, (_, i) => i / 300).every((t) => !inside(p[0] + (eye[0] - p[0]) * t, p[1] + (eye[1] - p[1]) * t));
            expect(clear, name).toBe(true);
          }
    }
  });

  it('catches one storey stacked', () => {
    const p = strip(1, module);
    expect(itself(p).storeys.score).toBeGreaterThan(LIMITS.storeys * 1.6);
    expect(doubles(p).share).toBeGreaterThan(LIMITS.twins * 3);
  });

  it('catches one bay repeated', () => {
    const p = strip(2, (x, y) => (x % 3 > 0.8 && x % 3 < 2 && y % STOREY > 0.9 && y % STOREY < 2.4 ? 1 : 0));
    expect(itself(p).bays.score).toBeGreaterThan(LIMITS.bays * 1.6);
  });

  it('catches the same building next door', () => expect(each(strip(3, module), strip(4, module)).score).toBeGreaterThan(LIMITS.beside * 1.6));

  it('passes plain and stained walls', () => {
    for (const seed of [5, 6, 7]) {
      expect(worst(strip(seed))).toBeLessThan(LIMITS.storeys / 2);
      expect(doubles(strip(seed)).share).toBe(0);
    }
    expect(each(strip(5), strip(6)).score).toBeLessThan(LIMITS.others / 2);
  });

  it('passes storeys that differ', () => {
    for (const seed of [8, 9, 10]) {
      const p = strip(seed, varied(seed));
      expect(worst(p)).toBeLessThan(LIMITS.storeys);
      expect(doubles(p).share).toBeLessThan(LIMITS.twins);
      expect(each(p, strip(seed + 20, varied(seed + 20))).score).toBeLessThan(LIMITS.others);
    }
  });
});
