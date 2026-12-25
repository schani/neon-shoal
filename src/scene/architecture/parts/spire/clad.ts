import { Mat, type MeshWriter } from '../../../../engine';
import { hash } from '../../../../model';
import { pierced, type Rect } from '../../plan';
import { body, white } from './look';
import { burns, type Front, modules } from './shaft';
import { pour } from './solids';

type Area = readonly [x0: number, y0: number, x1: number, y1: number];

/** A closed stretch of wall in the building's skin. */
export function clad(w: MeshWriter, f: Front, area: Area, z: number, seed: number, holes: readonly Rect[] = []): void {
  const { k, d } = f;
  const r = (i: number) => d.b.rnd(1090 + i);
  if (k.skin === 'block') blockwork(w, f, area, z, seed, holes);
  else if (k.skin === 'cast') pour(w, k.plane, k.planeColor, area, z, seed, holes);
  else {
    const wide = k.skin === 'sheet' ? 0.9 + 0.9 * r(0) : 2.6;
    const high = k.skin === 'sheet' ? [0.85, 1.13, 1.7, 3.4][Math.floor(r(1) * 4)]! : 3.4;
    pour(w, k.plane, k.planeColor, area, z, seed, holes, [wide, high, k.skin === 'sheet' ? 0.004 : 0]);
  }
}

/** Glass blocks laid in steel frames, lit by whoever is in the room behind. */
function blockwork(w: MeshWriter, f: Front, [x0, y0, x1, y1]: Area, z: number, seed: number, holes: readonly Rect[]): void {
  if (x1 - x0 < 0.05) return;
  const { d, k } = f;
  const [n, m] = [modules(x0, x1, 1.2 + 0.8 * d.b.rnd(1090)), modules(y0, y1, d.b.rnd(1091) < 0.5 ? 1.7 : 3.4)];
  const [a, b] = [(x1 - x0) / n, (y1 - y0) / m];
  const color = white(d);
  for (let i = 0; i < n; i++) {
    const r = hash(Math.round(seed * 1e6), i, 741);
    w.surface(Mat.glassBlock, color, { seed: r * 0.5, wear: 0.3 + 0.3 * r, glow: burns(f, 60 + i + Math.round(x0)) ? 0.01 + 0.1 * r : 0 });
    pierced(w, { x0: x0 + a * i, y0, x1: x0 + a * (i + 1), y1 }, holes, z - 0.02);
  }
  body(w, k);
  for (let i = 0; i <= n; i++) pierced(w, { x0: Math.max(x0, x0 + a * i - 0.035), y0, x1: Math.min(x1, x0 + a * i + 0.035), y1 }, holes, z);
  for (let j = 0; j <= m; j++) pierced(w, { x0, y0: Math.max(y0, y0 + b * j - 0.04), x1, y1: Math.min(y1, y0 + b * j + 0.04) }, holes, z + 0.004);
}
