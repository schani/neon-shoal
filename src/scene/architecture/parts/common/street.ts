import { type LeafKind, leafSeed, Mat, type MeshWriter, signSlot } from '../../../../engine';
import type { StyleId, Swatch } from '../../../../model';
import { CORNERS, stack } from './clutter';
import { at } from './frames';
import { block, sheet } from './shapes';

/*
 * Set dressing. Everything stands at (x, y, z) with its back towards -z, so against a wall z = 0 works.
 */

/** Loose stack of boxes, footprint about 1.2 m. */
export function crateStack(w: MeshWriter, x: number, y: number, z: number, rnd: (i: number) => number): void {
  const wood = rnd(0) < 0.4;
  const box = wood ? 'crate_wood' : rnd(0) < 0.7 ? 'styrofoam_box' : 'cardboard_box';
  w.stream('detail');
  stack(w, Array.from({ length: 1 + Math.floor(rnd(1) * 3) }, () => box), x, y, z + 0.32, rnd, 2);
  stack(w, [rnd(6) < 0.5 ? 'crate_plastic_red' : 'crate_plastic_yellow', 'crate_plastic_yellow'], x + 0.68, y, z + 0.34, rnd, 7);
}

/** Leaf cards crossing at the middle: any pot plant, shrub or weed. */
export function tuft(w: MeshWriter, x: number, y: number, z: number, size: number, color: number, seed: number, cards = 3, kind: LeafKind = 'cluster'): void {
  w.stream('foliage').surface(Mat.leaf, color, { seed: leafSeed(kind, seed % 1) });
  for (let i = 0; i < cards; i++) {
    const a = seed * 6.28 + (i / cards) * Math.PI;
    const c = Math.cos(a) * size * 0.55;
    const s = Math.sin(a) * size * 0.55;
    w.quad([x - c, y, z - s], [x + c, y, z + s], [x + c, y + size, z + s], [x - c, y + size, z - s], [0, 0, 1, 1]);
  }
}

export function planter(w: MeshWriter, x: number, y: number, z: number, length: number, color: number, seed: number, leaf = 0x5f9a4a): void {
  w.stream('detail').surface(Mat.concrete, color, { wear: 0.7 });
  block(w, x - length / 2, y, z + 0.05, x + length / 2, y + 0.42, z + 0.5, 0.04);
  const n = Math.max(1, Math.round(length / 0.5));
  for (let i = 0; i < n; i++) tuft(w, x - length / 2 + (length * (i + 0.5)) / n, y + 0.38, z + 0.28, 0.6 + ((seed * 7 + i * 0.37) % 1) * 0.45, leaf, (seed + i * 0.31) % 1, 2);
}

/** Slatted bench with a back, 2.2 m. */
export function bench(w: MeshWriter, x: number, y: number, z: number): void {
  w.stream('detail').prop('bench_street', x, y, z + 0.33, { scale: 0.9, seed: (x * 0.37) % 1, wear: 0.6 });
  w.anchor('seat', x, y + 0.42, z + 0.38);
}

/** Bar stool, seat at 0.68. */
export function stool(w: MeshWriter, x: number, y: number, z: number, color: number): void {
  w.stream('detail').prop('stool_bar', x, y, z, { scale: 0.77, tint: color, seed: (x * 0.71 + z) % 1, wear: 0.6 });
}

/** Mooring bollard. */
export function bollard(w: MeshWriter, x: number, y: number, z: number): void {
  w.stream('detail').prop('bollard', x, y, z, { seed: (x * 0.31) % 1, tint: 0x6a6d6e, wear: 0.9 });
}

/** Dark cloth with an emblem, hung in a doorway. */
export function noren(w: MeshWriter, x0: number, x1: number, y: number, drop: number, z: number, color: number, emblem: number, seed: number): void {
  w.stream('detail').surface(Mat.wood, 0x33261d).box(x0 - 0.1, y - 0.03, z - 0.03, x1 + 0.1, y + 0.03, z + 0.03, '');
  const n = Math.max(2, Math.round((x1 - x0) / 0.5));
  const slot = signSlot('icon', seed);
  for (let i = 0; i < n; i++) {
    const a = x0 + ((x1 - x0) * i) / n + 0.02;
    const b = x0 + ((x1 - x0) * (i + 1)) / n - 0.02;
    const swing = 0.03 + ((seed * 13 + i * 0.41) % 1) * 0.08;
    w.surface(Mat.fabric, color, { wear: 0.3 });
    sheet(w, a, y - drop, b, y, z, swing);
    w.surface(Mat.sign, emblem, { glow: 0.12, seed });
    const m = (a + b) / 2;
    const r = Math.min((b - a) * 0.36, drop * 0.3);
    const zz = z + swing * 0.55 + 0.015;
    w.rect(m - r, y - drop * 0.55 - r, m + r, y - drop * 0.55 + r, zz, [...slot.uv]);
  }
}

export interface ClutterLook {
  swatch: Swatch;
  rnd: (i: number) => number;
  style?: StyleId;
  leaf?: number;
}

/** Fill free stretches [x0, x1] at the foot of a wall with things people leave there. Nothing reaches further than 1.1 m. */
export function streetClutter(w: MeshWriter, spans: readonly (readonly [number, number])[], { rnd, style = 0 }: ClutterLook, density = 0.7): void {
  const kinds = CORNERS[style].filter((k) => k.deep <= 1.1);
  let i = 0;
  for (const [a, b] of spans) {
    let x = a + 0.1;
    while (x < b - 1.2) {
      const salt = 100 + i++ * 60;
      const kind = kinds[Math.floor(rnd(salt) * kinds.length)];
      if (!kind || rnd(salt + 1) > density || x + kind.wide > b) {
        x += 0.9;
        continue;
      }
      at(w, x, 0, 0, 0, () => kind.draw(w, (k) => rnd(salt + 2 + k)));
      x += kind.wide + 0.5;
    }
  }
}
