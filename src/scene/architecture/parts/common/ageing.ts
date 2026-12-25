import { Mat, type MatId, type MeshWriter } from '../../../../engine';
import { hash } from '../../../../model';
import type { WallCtx } from '../../context';
import { mixColor } from './colors';

/** Ragged field on a wall, no two of one outline: render that fell off, or was put back. In the current surface. */
export function blotch(w: MeshWriter, x: number, y: number, wide: number, tall: number, seed: number, z = 0.005): void {
  const n = 34;
  const lean = (hash(seed * 9973, 2) - 0.5) * 0.7;
  // Large bites and small ones, as render breaks.
  const coarse = (i: number) => hash(seed * 9973, 30 + (Math.floor(((i + n) % n) / 5) % 7));
  const m = w.vertex(x, y, z, 0, 0, 1, x, y);
  const ring = Array.from({ length: n }, (_, i) => {
    const t = ((i + 0.6 * hash(seed * 9973, 40 + i)) / n) * Math.PI * 2;
    // Between an ellipse and a rectangle, bitten here and there.
    const square = 1 / Math.max(Math.abs(Math.cos(t)), Math.abs(Math.sin(t)));
    const r = (1 + (square - 1) * hash(seed * 9973, 3)) * (0.44 + 0.18 * (coarse(i - 1) + coarse(i)) + 0.2 * hash(seed * 9973, 70 + i));
    const [dx, dy] = [(Math.cos(t) * r * wide) / 2, (Math.sin(t) * r * tall) / 2];
    return w.vertex(x + dx + lean * dy, y + dy, z, 0, 0, 1, x + dx + lean * dy, y + dy);
  });
  ring.forEach((v, i) => w.tri(m, v, ring[(i + 1) % n]!));
}

const RENDERS: readonly MatId[] = [Mat.plaster, Mat.peelingPlaster, Mat.stucco];
/**
 * Where a wall of `skin` was damaged: render gone down to the brick behind a pale broken edge; on anything harder a
 * smear of cement. With the crack it began with.
 */
export function damaged(w: MeshWriter, x: number, y: number, wide: number, tall: number, seed: number, skin: MatId, color: number): void {
  w.stream('detail');
  if (RENDERS.includes(skin)) {
    blotch(w.surface(Mat.concrete, mixColor(color, 0xb5afa2, 0.5), { wear: 0.8 }), x, y, wide + 0.07, tall + 0.07, seed, 0.004);
    blotch(w.surface(seed < 0.7 ? Mat.brick : Mat.concrete, seed < 0.7 ? 0x8a6f62 : 0x86827a, { wear: 1 }), x, y, wide, tall, seed, 0.007);
  } else blotch(w.surface(Mat.concrete, mixColor(color, 0x8b897f, 0.55), { wear: 0.9 }), x, y, wide, tall, seed, 0.004);
  if (seed < 0.6) w.decal('crack', x - wide * 0.7, y, x + wide * 0.5, y + tall, 0.008, { seed });
}

/**
 * Streaks that began somewhere on the building and run down through its storeys: from the roof, or from a pipe that
 * burst. `count` a wall, more or less.
 */
export function streaks(w: MeshWriter, c: WallCtx, count: number, top = c.h): void {
  const { building: b, level } = c;
  const e = c.wall.edge;
  for (let i = 0; i < count; i++) {
    const r = (n: number) => c.frnd(e, 620 + i * 7 + n);
    const wide = 0.3 + 1.1 * r(0) ** 2;
    const x = 0.1 + (c.w - wide - 0.2) * r(1);
    const from = r(2) < 0.45 ? b.to : b.from + Math.floor((b.to - b.from + 1) * r(3));
    const fade = 1 - (from - level + (from === b.to ? 0 : r(5) * 0.6)) / (1.2 + 5 * r(4));
    if (level > from || fade <= 0) continue;
    const end = level === from && from < b.to ? top * (0.4 + 0.6 * r(6)) : top;
    w.decal('leak', x, 0, x + wide, end, 0.002, { seed: (r(1) + level * 0.37) % 1, opacity: 0.25 + 0.7 * fade });
  }
}
