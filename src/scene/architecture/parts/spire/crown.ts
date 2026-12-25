import type { MeshWriter } from '../../../../engine';
import { hash } from '../../../../model';
import type { WallCtx } from '../../context';
import { type Tower, tower } from './form';
import { body, dark, metal, plane } from './look';
import { sweep } from './outline';
import { type Front, modules, shaft } from './shaft';
import { belt, pierWidth, rib } from './solids';

/** Height of the wall around the roof. Tall towers hide their machinery behind it. */
export function screenHeight(c: Pick<WallCtx, 'level' | 'isReserved'>, cell: number, t: Tower): number {
  if (t.floors < 9 || c.isReserved(cell, c.level)) return 0.95;
  return 1.9 + (hash(cell, 70, 77) < 0.5 ? 0 : 0.9);
}

/** Top floor, blind in tall towers. */
export function crown(w: MeshWriter, f: Front): void {
  shaft(w, f, f.t.floors >= 7);
  cap(w, f);
}

/** Heavy cornice and the wall around the roof. */
export function cap(w: MeshWriter, f: Front): void {
  const { c, t, k, h, p } = f;
  const ends = { left: f.endL, right: f.endR };
  const out = k.scheme === 'blank' ? 0.05 : 0.38;
  (k.scheme === 'glass' ? plane : body)(w, k);
  const tall = screenHeight(c, c.cell, t);
  // The neighbour's wall may stop lower or be of another tower.
  const lower = (cell: number) => {
    const o = tower(c.town, cell, c.level);
    return (o.zone !== 'crown' && o.zone !== 'pavilion') || screenHeight(c, cell, o) < tall;
  };
  const closed = { left: ends.left || lower(p.left.cell), right: ends.right || lower(p.right.cell) };
  belt(w, p, h - 0.5, h, -0.5, out, { ...ends, over: false });
  sweep(w, p, [[h, out - 0.03], [h + tall - 0.12, out - 0.03], [h + tall - 0.12, -0.24], [h - 0.02, -0.24], [h, out - 0.03]], closed);
  // Coping: a folded metal cap with a drip on both sides.
  metal(w, k);
  sweep(w, p, [[h + tall - 0.16, out + 0.02], [h + tall, out], [h + tall + 0.02, -0.25], [h + tall - 0.1, -0.3]], closed);
  if (tall > 1.5) ribbed(w, f, out - 0.03, tall);
  const s = c.frnd(c.wall.edge, 470);
  w.decal('leak', p.w * s * 0.6, h - 0.45, p.w * s * 0.6 + 1.6, h + tall - 0.2, out - 0.03, { seed: s });
  if (tall < 1.5 && s < 0.5) rail(w, f, tall);
}

/** Dark slots between the ribs of the roof screen. */
function ribbed(w: MeshWriter, f: Front, z: number, tall: number): void {
  const { p, h, k } = f;
  const [x0, x1] = [pierWidth(p.left, 0.4), p.w - pierWidth(p.right, 0.4)];
  if (k.scheme === 'blank' || x1 - x0 < 1) return;
  const n = modules(x0, x1, 1.45);
  const s = (x1 - x0) / n;
  dark(w);
  for (let i = 0; i < n; i++) w.rect(x0 + s * i + 0.16, h + 0.25, x0 + s * (i + 1) - 0.16, h + tall - 0.3, z + 0.004);
  body(w, k);
  for (let i = 0; i <= n; i++) rib(w, x0 + s * i - 0.1, x0 + s * i + 0.1, h, h + tall - 0.14, z, z + 0.06, 0.02);
}

/** Track of the window-cleaning machine on the parapet. */
function rail(w: MeshWriter, f: Front, tall: number): void {
  const { p, h } = f;
  w.stream('detail');
  dark(w);
  sweep(w, p, [[h + tall + 0.22, -0.02], [h + tall + 0.22, 0.05], [h + tall + 0.3, 0.05], [h + tall + 0.3, -0.02], [h + tall + 0.22, -0.02]], { left: true, right: true });
  const n = modules(0, p.w, 1.6);
  for (let i = 0; i < n; i++) {
    const x = (p.w * (i + 0.5)) / n;
    w.box(x - 0.025, h + tall, -0.01, x + 0.025, h + tall + 0.22, 0.04, 'tb');
  }
  w.stream('core');
}

/** Window-cleaning cradle left hanging on two ropes. The ropes pass every floor above it. */
export function cradle(w: MeshWriter, f: Front): void {
  const { c, t, p, h } = f;
  const e = c.wall.edge;
  if (t.floors < 9 || c.frnd(e, 15) > 0.12 || c.opposite < 6 || p.w < 4) return;
  const at = 4 + Math.floor(c.frnd(e, 16) * (t.floors - 7));
  // Setbacks would part the ropes from the roof they hang from.
  if (t.under < at || t.under - at > 5 || !f.down) return;
  const x = p.w * 0.5;
  const z = 0.85;
  w.stream('detail');
  dark(w);
  for (const s of [-1.05, 1.05]) w.tube([[x + s, t.under === at ? 1 : 0, z], [x + s, h, z]], 0.008, 3);
  if (t.under === at) {
    metal(w, f.k).box(x - 1.2, 0.1, z - 0.32, x + 1.2, 0.16, z + 0.32, '');
    for (const d of [-0.31, 0.28]) {
      for (const y of [0.6, 1.08]) w.box(x - 1.2, y, z + d, x + 1.2, y + 0.04, z + d + 0.03, '');
      for (const s of [-1.2, -0.4, 0.37, 1.17]) w.box(x + s, 0.16, z + d, x + s + 0.03, 1.1, z + d + 0.03, 'tb');
    }
    w.box(x - 1.18, 0.16, z + 0.29, x + 1.18, 0.55, z + 0.3, '');
  }
  w.stream('core');
}
