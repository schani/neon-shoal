import { Mat, type MeshWriter } from '../../../../engine';
import type { WallCtx } from '../../context';
import { glazing, mixColor, pick, shade } from '../common';
import { FILM } from './claddings';
import { faceOf, type Lot } from './house';

type Side = 'left' | 'right';

/** A round bay on a corner towards the street: a cylinder about a line a little inside of the corner. */
interface Drum {
  r: number;
  /** From the corner to its axis, along the bisector. */
  inwards: number;
  /** How far the outline turns at the corner. */
  turn: number;
}

/** The bay at one end of a wall. Both walls that meet there get the same answer. */
export function drumAt(c: WallCtx, lot: Lot, side: Side): Drum | null {
  if (lot.kind !== 'drums' || c.wall[side] !== 'convex') return null;
  const e = c.wall.edge;
  const { aspects } = c.building;
  const next = ((e + (side === 'right' ? 3 : 1)) % 4) as 0 | 1 | 2 | 3;
  if (aspects[e] !== 'front' && aspects[next] !== 'front') return null;
  const long = (k: number) => Math.hypot(c.foot[((k + 1) % 4) * 2]! - c.foot[k * 2]!, c.foot[((k + 1) % 4) * 2 + 1]! - c.foot[k * 2 + 1]!);
  const r = Math.min(1.15 + 0.6 * lot.rnd(180), 0.27 * Math.min(long(e), long(next)));
  return r < 0.8 ? null : { r, inwards: r * (0.3 + 0.35 * lot.rnd(181)), turn: 2 * Math.atan(side === 'right' ? c.mr : c.ml) };
}

/** Length of wall it takes up. */
export const drumWidth = ({ r, inwards, turn }: Drum): number => inwards * Math.sin(turn / 2) + Math.sqrt(r * r - (inwards * Math.cos(turn / 2)) ** 2);

/** One storey of the bay on the right end of a wall. */
export function drum(w: MeshWriter, c: WallCtx, lot: Lot): void {
  const at = drumAt(c, lot, 'right');
  if (!at) return;
  const { r, inwards, turn } = at;
  const v = (k: number) => lot.rnd(182 + k);
  const s = (k: number) => lot.rnd(400 + c.level * 16 + k);
  const [x, z] = [c.w - inwards * Math.sin(turn / 2), -inwards * Math.cos(turn / 2)];
  const free = Math.acos((inwards * Math.cos(turn / 2)) / r);
  const { mat, color, wear } = faceOf(c, lot);
  const sill = 0.35 + 0.65 * v(0) + 0.1 * s(0);
  const head = 2.45 + 0.4 * v(1);
  const proud = 0.03 + 0.05 * v(2);
  const [first, last] = [c.level === Math.max(2, lot.from), c.level === lot.to];
  w.stream('core').surface(mat, color, { wear });
  w.cylinder(x, 0, z, sill, r + proud, r + proud, 24, 'top').cylinder(x, head, z, c.h, r + proud, r + proud, 24, 'none');
  w.surface(Mat.stainedConcrete, 0x7d7870, { wear: 0.8 }).lathe(x, z, [[0.01, head], [r + proud, head]], 24);
  // Of the bars behind the glass some keep it clear, some dye it, some have given up.
  const look = s(1);
  const film = s(2) < 0.6 ? lot.tower!.film : pick(FILM, s(3));
  const n = 6 + Math.floor(5 * v(3));
  const sweep = turn + 2 * free;
  const [deep, half] = [r * Math.cos(sweep / n / 2), r * Math.sin(sweep / n / 2)];
  const hole = { x0: -half, x1: half, y0: sill, y1: head };
  for (let i = 0; i < n; i++) {
    w.push().translate(x, 0, z).rotate('y', -free + (sweep * (i + 0.5)) / n);
    if (look < 0.3) glazing(w, hole, deep, { frame: film, seed: 0.95, mat: Mat.glassDyed });
    else glazing(w, hole, deep, { frame: pick([0x23262a, 0xc9c4b6, 0x5a4a34], v(4)), seed: look < 0.42 ? 0 : s(4), mat: s(5) < 0.2 ? Mat.glassFrosted : Mat.window });
    w.stream('detail').surface(Mat.metal, pick([0x23262a, 0xb9bab4], v(4)), { wear: 0.5 }).box(-half - 0.02, sill, deep - 0.02, -half + 0.02, head, deep + 0.03, 'ktb');
    w.pop();
  }
  if (look < 0.3) {
    const [dx, dz] = [Math.sin(turn / 2), Math.cos(turn / 2)];
    w.emit(x + dx * (r + 0.4), (sill + head) / 2, z + dz * (r + 0.4), film, 1.6);
    if (c.level < 7) w.light('rect', x + dx * (r + 0.05), (sill + head) / 2, z + dz * (r + 0.05), { color: film, power: 40, dir: [dx, 0, dz], along: [dz, 0, -dx], w: r * 1.6, h: head - sill, range: 8 });
  }
  w.stream('core');
  // Mouldings that a compass can draw.
  const trim = mixColor(shade(color, 0.12), 0xb9b2a2, v(5));
  if (v(6) < 0.6) w.surface(Mat.concrete, trim, { wear: 0.8 }).lathe(x, z, [[r + proud - 0.01, sill - 0.12], [r + proud + 0.07, sill - 0.08], [r + proud + 0.07, sill], [r - 0.06, sill + 0.03]], 24);
  if (first) w.surface(mat, shade(color, -0.1), { wear }).lathe(x, z, [[r * 0.72, -0.34 - 0.3 * v(7)], [r + proud, 0]], 24).lathe(x, z, [[0.01, -0.34 - 0.3 * v(7)], [r * 0.72, -0.34 - 0.3 * v(7)]], 24);
  if (!last) return;
  const top = v(8);
  if (top < 0.4) {
    w.surface(top < 0.2 ? Mat.metal : Mat.roofTile, top < 0.2 ? 0x4f7a68 : 0x6b4a3c, { wear: 0.8 });
    const high = r * (0.7 + 1.1 * v(9));
    w.lathe(x, z, [[r + proud + 0.16, c.h - 0.02], [r + proud + 0.16, c.h + 0.05], [r * 0.55, c.h + high * 0.52], [0.03, c.h + high]], 24);
  } else {
    w.surface(mat, color, { wear }).cylinder(x, c.h, z, c.h + 0.6 + 0.6 * v(9), r + proud, r + proud, 24, 'top');
    w.surface(Mat.concrete, trim, { wear: 0.8 }).lathe(x, z, [[r + proud - 0.01, c.h - 0.06], [r + proud + 0.1, c.h], [r + proud + 0.1, c.h + 0.1], [r + proud - 0.01, c.h + 0.12]], 24);
  }
}
