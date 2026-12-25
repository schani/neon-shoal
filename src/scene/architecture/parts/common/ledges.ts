import type { MeshWriter } from '../../../../engine';
import type { Slice } from '../../plan';
import { band } from './shapes';

/** Pieces of a line across a wall that no opening, pushed part or shaft interrupts between two heights. */
export function clearRuns({ c, features, openings }: Slice, y0: number, y1: number): [number, number][] {
  const over = [...features.filter((g) => g.z || g.rule.clears), ...openings].filter((r) => r.y0 < y1 && r.y1 > y0).sort((a, b) => a.x0 - b.x0);
  const out: [number, number][] = [];
  let x = 0;
  for (const r of over) {
    if (r.x0 - x > 0.05) out.push([x, r.x0]);
    x = Math.max(x, r.x1);
  }
  if (c.w - x > 0.05) out.push([x, c.w]);
  return out;
}

/** Band across a wall in the current surface, mitred at its corners, left out where something is in the way. */
export function ledge(w: MeshWriter, s: Slice, y0: number, y1: number, z: number, blunt = 0): void {
  const { c } = s;
  const pieces = clearRuns(s, y0, y1);
  if (pieces.length === 1 && pieces[0]![0] === 0 && pieces[0]![1] === c.w) return band(w, c, y0, y1, z, blunt);
  for (const [a, b] of pieces) w.box(a ? a : -c.ml * z, y0, 0, b === c.w ? c.w + c.mr * z : b, y1, z, 'k');
}
