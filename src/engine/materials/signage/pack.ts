import type { SignSpec } from './signList';

export const SIGN_SIZE = 2048;
export interface SignRect {
  layer: number;
  x: number;
  y: number;
}

/** Shelf packing into square layers, tallest first; y from the top. */
export const packSigns = (signs: readonly SignSpec[]): SignRect[] => {
  const out: SignRect[] = [];
  const shelves: { layer: number; x: number; y: number; h: number }[] = [];
  const tops: number[] = [];
  for (const i of signs.map((_, i) => i).sort((a, b) => signs[b]!.h - signs[a]!.h || signs[b]!.w - signs[a]!.w || a - b)) {
    const { w, h } = signs[i]!;
    let shelf = shelves.find((s) => s.h === h && s.x + w <= SIGN_SIZE);
    if (!shelf) {
      let layer = tops.findIndex((t) => t + h <= SIGN_SIZE);
      if (layer < 0) layer = tops.push(0) - 1;
      shelf = { layer, x: 0, y: tops[layer]!, h };
      tops[layer]! += h;
      shelves.push(shelf);
    }
    out[i] = { layer: shelf.layer, x: shelf.x, y: shelf.y };
    shelf.x += w;
  }
  return out;
};
