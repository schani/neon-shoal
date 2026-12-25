import { Mat, type MeshWriter } from '../../../../engine';
import { DECK_Y, hash } from '../../../../model';
import type { DeckCtx } from '../../context';
import { edgeIn } from './frames';
import type { Paving } from './paving';

/** What stands on a street: rails and moorings at the water, lamps, and the things people leave there. */
export function furnish(w: MeshWriter, c: DeckCtx, p: Paving): void {
  for (let k = 0; k < 4; k++) if (c.edges[k] === 'open') quayside(w, c, p, k);
}

/** Coping stones and a pipe railing. */
function quayside(w: MeshWriter, c: DeckCtx, p: Paving, k: number): void {
  const l = edgeIn(w, c.foot, k, DECK_Y);
  void p;
  w.stream('core');
  const n = Math.max(2, Math.round(l / 1.3));
  for (let i = 0; i < n; i++) {
    const [a, b] = [(l * i) / n, (l * (i + 1)) / n - 0.01];
    const s = c.frnd(k, 120 + i);
    w.surface(Mat.stonePaving, [0x7d7b76, 0x73726e, 0x84827c][Math.floor(s * 3)]!, { wear: 0.7 });
    const h = 0.03 + s * 0.008;
    w.quad([a, h - 0.03, -0.03], [a, h, 0], [b, h, 0], [b, h - 0.03, -0.03]);
    w.quad([a, h, 0], [a, h, 0.42], [b, h, 0.42], [b, h, 0]);
    w.quad([a, h, 0.42], [a, 0, 0.44], [b, 0, 0.44], [b, h, 0.42]);
    w.quad([a, -0.3, -0.03], [a, h - 0.03, -0.03], [b, h - 0.03, -0.03], [b, -0.3, -0.03]);
  }
  if (c.reserved) return;
  pipeRail(w, 0.1, l - 0.1, 0.03, 0.2);
}

/** Galvanised pipe railing, 1.1 m high, along x. */
export function pipeRail(w: MeshWriter, x0: number, x1: number, y: number, z: number, tint = 0x8d9294): void {
  const l = x1 - x0;
  if (l < 0.5) return;
  w.stream('detail').surface(Mat.galvanised, tint, { wear: 0.7 });
  const n = Math.max(1, Math.round(l / 1.8));
  for (let i = 0; i <= n; i++) {
    const x = x0 + (l * i) / n;
    w.cylinder(x, y, z, y + 1.08, 0.024, 0.024, 6, 'none').box(x - 0.06, y, z - 0.06, x + 0.06, y + 0.012, z + 0.06, 'b');
  }
  w.tube([[x0, y + 1.09, z], [x1, y + 1.09, z]], 0.026, 7).tube([[x0, y + 0.72, z], [x1, y + 0.72, z]], 0.018, 6).tube([[x0, y + 0.36, z], [x1, y + 0.36, z]], 0.018, 6);
}

/** Sparse and evenly spread: a cell carries a lamp when its hash beats all four neighbours. */
export function lampCell(c: DeckCtx): boolean {
  const mine = hash(c.cell, 0, 40);
  for (let k = 0; k < 4; k++) {
    const n = c.town.neighbor(c.cell, k);
    if (n >= 0 && hash(n, 0, 40) > mine) return false;
  }
  return true;
}
