import { Mat, type MatId, type MeshWriter, SIGN_SLOTS, type SignTag } from '../../../../engine';
import { blotch } from './ageing';
import { cloth } from './cloth';
import { GLYPHS, paintedGlyph } from './glyphs';
import { mixColor } from './colors';
import { standpipe } from './services';

/** The storey of something that stands on a wall over several of them. `r`: stable values for the whole, `s`: for this storey. */
export interface Rung {
  x0: number;
  x1: number;
  h: number;
  /** Counts from the lowest storey it stands on. */
  index: number;
  count: number;
  r(n: number): number;
  s(n: number): number;
}
const isLast = (o: Rung): boolean => o.index === o.count - 1;

/** Iron landings with flights between them, and what people keep on them. Needs 4.1 m of wall. */
export function fireEscape(w: MeshWriter, o: Rung): void {
  const m = (o.x0 + o.x1) / 2;
  const back = (o.index + (o.r(0) < 0.5 ? 1 : 0)) % 2 === 1;
  w.prop('fire_escape_landing', m, 0, 0.02, { seed: o.r(1), wear: 1 });
  if (!isLast(o)) w.prop('fire_escape_stairs', m, 0, back ? 1.2 : 0.02, { yaw: back ? Math.PI : 0, seed: o.r(2), wear: 1 });
  const t = o.s(1);
  const x = m + (o.s(2) - 0.5) * 2.6;
  if (t < 0.2) w.prop('potted_plant_broad', x, 0.02, 0.5, { yaw: t * 30, seed: t, scale: 0.8 });
  else if (t < 0.32) w.prop('crate_wood', x, 0.02, 0.45, { yaw: t * 30, seed: t, wear: 0.9 });
}

const NETS = [0x55665a, 0x5c6a73, 0x7d776a] as const;
/** Tube scaffold with boards, and netting that has torn since work stopped. */
export function scaffold(w: MeshWriter, o: Rung): void {
  const { x0, x1, h, index, r, s } = o;
  const n = Math.max(1, Math.round((x1 - x0) / 1.9));
  const at = (i: number) => x0 + ((x1 - x0) * i) / n;
  const top = isLast(o) ? 1.2 : h;
  w.stream('detail').surface(Mat.galvanised, 0x9a968a, { wear: 1 });
  for (let i = 0; i <= n; i++) {
    for (const z of [0.38, 1.24]) w.tube([[at(i), 0, z], [at(i), top, z]], 0.024, 5);
    w.tube([[at(i), 0.12, 0.02], [at(i), 0.12, 1.32]], 0.02, 4);
  }
  for (const y of [0.12, 1.12]) w.tube([[x0 - 0.12, y, 1.27], [x1 + 0.12, y, 1.27]], 0.022, 4);
  w.tube([[at(index % n), 0.12, 1.29], [at((index % n) + 1), top, 1.29]], 0.02, 4);
  w.surface(Mat.planks, 0x8a7d67, { wear: 1 }).box(x0 - 0.1, 0.15, 0.42, x1 + 0.1, 0.19, 1.2, '');
  if (isLast(o)) return;
  w.stream('core').surface(Mat.tarp, NETS[Math.floor(r(3) * NETS.length)]!, { wear: 1 });
  for (let i = 0; i < n; i++) {
    const t = s(3 + i);
    if (t > 0.34) cloth(w, at(i) + 0.02, at(i + 1) - 0.02, h + 0.1, t < 0.6 ? h * (0.4 + t) : h, 1.3, { folds: 2.5, depth: 0.09, seed: t, rows: 3 });
  }
}

const ADVERTS = SIGN_SLOTS.tall.filter((s) => s.kind === 'painted' || s.kind === 'banner');
/** Width over height of the tall adverts. */
export const MURAL = 0.25;

/** Advert painted on a flank years ago, coming off with the render. `wall` is what shows underneath, `tag` the trade. */
export function mural(w: MeshWriter, o: Rung, wall: number, tag: SignTag): void {
  const suited = ADVERTS.filter((s) => s.tags.includes(tag));
  const slot = suited[Math.floor(o.r(4) * suited.length)]!;
  const [u0, v0, u1, v1] = slot.uv;
  const m = (o.x0 + o.x1) / 2;
  const wide = Math.min(o.x1 - o.x0, slot.aspect * o.count * o.h);
  const v = (i: number) => v0 + ((v1 - v0) * i) / o.count;
  w.stream('core').surface(Mat.sign, 0xa39c8c, { glow: 0, seed: o.r(5), wear: 1 }).rect(m - wide / 2, 0, m + wide / 2, o.h, 0.006, [u0, v(o.index), u1, v(o.index + 1)]);
  for (let i = 0; i < 4; i++) {
    const t = o.s(5 + i);
    if (t > 0.75) continue;
    const [x, y] = [m - wide / 2 + (wide - 0.7) * t * 1.33, o.h * o.s(9 + i) * 0.7];
    if (i % 2) w.decal('leak', x, y, x + 0.5 + t, y + 0.8 + t, 0.009, { seed: t });
    else blotch(w.stream('detail').surface(Mat.peelingPlaster, wall, { wear: 1 }), x + 0.35, y + 0.4, 0.3 + 1.1 * t * o.s(13 + i), 0.4 + 1.6 * t * o.s(17 + i), t, 0.009);
  }
}

const PAINTS = [0x8a4a3c, 0x46606a, 0xc4b89c, 0x4f6350, 0x9a7a45, 0x3b3f44] as const;
/** Large painted figures, one to a storey, read downwards: the number of a block, or the name of a house. */
export function lettering(w: MeshWriter, o: Rung, word: string, wall: number): void {
  const ch = word[o.count - 1 - o.index];
  if (!ch || !GLYPHS[ch]) return;
  const tall = Math.min(o.h - 0.7, ((o.x1 - o.x0) * 6) / 5.2) * (0.9 + 0.1 * o.r(30));
  w.stream('core').surface(Mat.peelingPlaster, mixColor(PAINTS[Math.floor(o.r(31) * PAINTS.length)]!, wall, 0.25 + 0.4 * o.r(32)), { wear: 1 });
  paintedGlyph(w, ch, (o.x0 + o.x1) / 2, (o.h - tall) * 0.5, tall, 0.1 + 0.1 * o.r(33));
}

const PIPES: readonly (readonly [MatId, number])[] = [[Mat.galvanised, 0x7b776c], [Mat.rust, 0x6d5748], [Mat.plastic, 0x8b887d], [Mat.chippedPaint, 0x6f7a72]];
/** Bundle of pipes added one after another; some end half way up, where somebody was connected. */
export function riser(w: MeshWriter, o: Rung): void {
  const n = Math.max(2, Math.min(5, Math.floor((o.x1 - o.x0) / 0.19)));
  for (let i = 0; i < n; i++) {
    const q = o.r(7 + i);
    const stop = q < 0.35 && o.count > 3 ? 1 + Math.floor(o.r(13 + i) * (o.count - 1)) : o.count;
    if (o.index > stop) continue;
    const [mat, tint] = PIPES[Math.floor(o.r(19 + i) * PIPES.length)]!;
    const x = o.x0 + 0.1 + i * 0.19;
    if (o.index < stop) standpipe(w, x, 0.16, 0, o.h, 0.035 + 0.05 * o.r(25 + i), tint, mat);
    else w.stream('detail').surface(mat, tint, { wear: 0.9 }).tube([[x, 0, 0.16], [x, 0.5, 0.16], [x + 0.12, 0.62, 0.14], [x + 0.35, 0.64, 0.1], [x + 0.4, 0.64, 0]], 0.04, 6);
  }
  const y = 0.4 + o.s(12) * 1.6;
  w.stream('detail').surface(Mat.rust, 0x7a5a45, { wear: 0.9 }).box(o.x0 - 0.02, y, 0, o.x0 + n * 0.19 + 0.02, y + 0.04, 0.22, 'k');
}
