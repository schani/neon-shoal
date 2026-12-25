import { Mat, type MeshWriter } from '../../../../engine';
import { hash } from '../../../../model';
import type { WallCtx } from '../../context';
import { wallSign } from '../common';
import type { Design } from './design';
import type { Tower } from './form';
import { dark } from './look';
import { type Front, modules } from './shaft';

/** What was hung on the wall later and runs over many storeys. */
export type Addition = 'pipes' | 'tray' | 'ladder' | 'scaffold' | 'duct' | null;
const KINDS: readonly Addition[] = ['pipes', 'tray', 'ladder', 'duct'];

/** One wall in a few carries a run from a hashed foot to a hashed head; one building in seven is being repaired. */
export function additionAt(c: Pick<WallCtx, 'cell' | 'level' | 'wall' | 'w' | 'opposite'>, t: Tower, d: Design): Addition {
  const { edge } = c.wall;
  const r = (i: number) => hash(c.cell * 4 + edge, i, 780);
  if (t.zone !== 'shaft' && t.zone !== 'plant') return null;
  const bottom = c.level - t.under;
  if (t.floors >= 6 && hash(d.id, 781) < 0.16) {
    const from = bottom + 2 + Math.floor(hash(d.id, 782) * (t.floors - 5));
    const tall = 3 + Math.floor(hash(d.id, 783) * 3);
    if (hash(d.id, edge, 784) < 0.5 && c.opposite > 4 && c.level >= from && c.level < from + tall && t.above > 0) return 'scaffold';
  }
  if (r(0) > (d.care > 0.5 ? 0.2 : 0.42) || t.floors < 3 || c.w < 3.2) return null;
  const from = Math.floor(r(1) * t.floors * 0.4);
  const to = t.floors - 1 - Math.floor(r(2) * t.floors * 0.5);
  return t.under >= from && t.under <= to ? KINDS[Math.floor(r(3) * 4)]! : null;
}

export function addition(w: MeshWriter, f: Front, z: number): void {
  const { c, h, p } = f;
  const kind = additionAt(c, f.t, f.d);
  if (!kind) return;
  if (kind === 'scaffold') {
    scaffold(w, f);
    return;
  }
  const r = (i: number) => hash(c.cell * 4 + c.wall.edge, i, 780);
  const x = r(4) < 0.5 ? p.left.cut + 0.35 : p.w - p.right.cut - 0.35;
  w.stream('detail');
  if (kind === 'pipes') {
    [0.055, 0.035, 0.045].forEach((q, i) => {
      w.surface(Mat.metal, [0x74787a, 0x6a4a3e, 0x8d8f8c][i]!, { wear: 0.8 }).cylinder(x - 0.14 + i * 0.14, 0, z + 0.1, h, q, q, 7, 'none');
    });
    w.surface(Mat.galvanised, 0x8f9496, { wear: 0.7 });
    for (const y of [0.7, 2.4]) w.box(x - 0.24, y, z, x + 0.24, y + 0.05, z + 0.05, 'k');
  } else if (kind === 'tray') {
    w.surface(Mat.galvanised, 0x7f8486, { wear: 0.7 }).box(x - 0.16, 0, z + 0.03, x + 0.16, h, z + 0.05, 'ktb').box(x - 0.175, 0, z + 0.03, x - 0.16, h, z + 0.11, 'ktb').box(x + 0.16, 0, z + 0.03, x + 0.175, h, z + 0.11, 'ktb');
    w.surface(Mat.rubber, 0x15171a, { wear: 0.6 });
    for (const [o, q] of [[-0.1, 0.022], [-0.05, 0.016], [0.0, 0.026], [0.06, 0.014], [0.1, 0.02]] as const) w.tube([[x + o, 0, z + 0.075], [x + o + 0.012, h / 2, z + 0.08], [x + o, h, z + 0.075]], q, 4);
  } else if (kind === 'ladder') {
    w.surface(Mat.metal, 0x8a8578, { wear: 0.85 });
    for (const s of [-0.21, 0.21]) w.box(x + s - 0.018, 0, z + 0.17, x + s + 0.018, h, z + 0.21, 'tb');
    for (let y = 0.16; y < h; y += 0.31) w.box(x - 0.2, y, z + 0.18, x + 0.2, y + 0.025, z + 0.2, 'lrk');
    // Hoops of the cage.
    for (const y of [0.5, 1.6, 2.7]) w.tube([[x - 0.22, y, z + 0.2], [x - 0.33, y, z + 0.5], [x, y, z + 0.82], [x + 0.33, y, z + 0.5], [x + 0.22, y, z + 0.2]], 0.014, 4);
    for (const [a, b] of [[-0.33, 0.5], [0, 0.82], [0.33, 0.5]] as const) w.box(x + a - 0.015, 0, z + b - 0.006, x + a + 0.015, h, z + b + 0.006, 'tb');
  } else {
    w.surface(Mat.galvanised, 0x8b9092, { wear: 0.75 }).box(x - 0.24, 0, z, x + 0.24, h, z + 0.36, 'ktb');
    for (const y of [0.55, 1.75, 2.95]) w.box(x - 0.265, y, z, x + 0.265, y + 0.045, z + 0.385, 'k');
  }
  w.stream('core');
}

/** Tube scaffold with boards and torn netting. */
function scaffold(w: MeshWriter, f: Front): void {
  const { c, h, p } = f;
  const [z0, z1] = [0.55, 1.25];
  const n = modules(0.2, p.w - 0.2, 2);
  const X = (i: number) => 0.2 + ((p.w - 0.4) * i) / n;
  w.stream('detail').surface(Mat.galvanised, 0x9a9da0, { wear: 0.7 });
  for (let i = 0; i <= n; i++) for (const z of [z0, z1]) w.cylinder(X(i), 0, z, h, 0.024, 0.024, 6, 'none');
  for (const y of [0.1, 1.05, 1.9]) for (const z of [z1, ...(y < 1 ? [z0] : [])]) w.box(0.05, y - 0.022, z - 0.022, p.w - 0.05, y + 0.022, z + 0.022, '');
  for (let i = 0; i <= n; i++) w.box(X(i) - 0.02, 0.08, 0, X(i) + 0.02, 0.12, z1, '');
  w.tube([[X(0), 0.1, z1 + 0.03], [X(n), h + 0.1, z1 + 0.03]], 0.022, 5);
  w.surface(Mat.planks, 0x8a7a62, { wear: 0.8 });
  for (let i = 0; i < 3; i++) w.box(0.1, 0.13, z0 + 0.02 + i * 0.22, p.w - 0.1, 0.17, z0 + 0.22 + i * 0.22, '');
  w.stream('foliage').surface(Mat.tarp, 0x5f7468, { wear: 0.9 });
  for (let i = 0; i < n; i++) {
    const r = hash(c.cell * 4 + c.wall.edge, c.level, i, 785);
    if (r < 0.3) continue;
    const sag = r < 0.5 ? 0.8 + r : 0;
    w.quad([X(i), sag, z1 + 0.06], [X(i + 1), 0, z1 + 0.05], [X(i + 1), h, z1 + 0.06], [X(i), h, z1 + 0.05]);
  }
  w.stream('core');
}

/** The owner's name, once, near the top of a tall tower. */
export function crownSign(w: MeshWriter, f: Front, y: number, z: number, height: number): boolean {
  const { c, t, d, p } = f;
  if (t.floors < 8 || hash(d.id, 786) > 0.4 || hash(c.cell, 787) > 0.5 || Math.floor(hash(d.id, 788) * 4) !== c.wall.edge || p.w < 3.5) return false;
  dark(w);
  wallSign(w, 'wide', hash(d.id, 789), p.w / 2, y, height, p.w - 1, d.id % 2 ? 0xffffff : 0xdfe9ff, 0.45, z);
  return true;
}
