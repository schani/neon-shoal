import { Mat, screenLight, screenSeed } from '../../../../engine';
import { face } from '../common';
import { screened } from './design';
import { dark, metal, plane } from './look';
import { rail, sweep } from './outline';
import { type Family, type Front, modules, piers } from './shaft';

const OUT = 0.5;
/** Half the bar between two adverts. */
const JOINT = 0.06;

/** Is this wall part of the advertiser's screen, and is there room to look at it? */
export const showing = ({ c, d, t, p }: Front): boolean => p.w > 4 && c.opposite >= 7 && !c.door && screened(d, c.cell, t.aspects[c.wall.edge]!, c.level);

/** Whether the screen carries on round the left and the right end of this wall. */
function rounds({ c, t, p }: Front): { left: boolean; right: boolean } {
  const { town, cell, level, wall: { edge } } = c;
  const on = (k: number) => t.aspects[k] === 'front' && !town.has(town.neighbor(cell, k), level);
  return { left: on((edge + 1) % 4) && p.left.kind === 'convex', right: on((edge + 3) % 4) && p.right.kind === 'convex' };
}

/** The advert on this storey: adverts stand one above the other, two to four storeys tall, `i` counting from the foot. */
function advertAt({ d: { b, film }, c }: Front): { from: number; to: number; i: number } {
  const { from, to } = film!;
  for (let [a, i] = [from, 0]; ; i++) {
    const left = to - a + 1;
    const wish = Math.min(left, 2 + Math.floor(b.rnd(4160 + i) * 3));
    const n = left < 4 ? left : left - wish === 1 ? wish - 1 : wish;
    if (c.level < a + n) return { from: a, to: a + n - 1, i };
    a += n;
  }
}

/** LED wall over several storeys on a steel frame, with a catwalk at its foot and a hood at its head. */
export const film: Family = {
  plan(f) {
    const s = f.d.film!;
    return [{ what: `film ${f.c.level - s.from}`, i: 0, x0: 0.35, x1: f.p.w - 0.35, y0: f.c.level === s.from ? 0.5 : 0, y1: f.c.level === s.to ? f.h - 0.5 : f.h }];
  },
  draw(w, f, [o]) {
    const { d, c, k, h, p } = f;
    const { from, to } = d.film!;
    const { y0, y1 } = o!;
    const { left, right } = rounds(f);
    const { i: nth, ...ad } = advertAt(f);
    const line = rail(p, OUT);
    const [x0, x1] = [left ? line[0]!.x + 0.02 : o!.x0, right ? line[line.length - 1]!.x - 0.02 : o!.x1];
    const programme = c.film(c.wall.edge, 1 + c.wall.edge * 4 + nth);
    const glow = 0.42;
    const [foot, head] = [ad.from === from ? 0.5 : JOINT, ad.to === to ? 0.5 : JOINT];
    const [a0, a1] = [c.level === ad.from ? foot : 0, c.level === ad.to ? h - head : h];
    const v = (y: number) => ((c.level - ad.from) * h + y - foot) / ((ad.to - ad.from + 1) * h - foot - head);
    plane(w, k);
    const [a, b] = piers(w, f, 0, 0.06);
    dark(w).rect(a, 0, b, h, -0.06);
    w.stream('core').surface(Mat.screen, 0xffffff, { glow, seed: screenSeed(programme, (d.b.rnd(415) + 0.23 * c.wall.edge + 0.37 * nth) % 1) }).rect(x0, a0, x1, a1, OUT, [0, v(a0), 1, v(a1)]);
    dark(w).box(x0 - 0.07, y0, OUT - 0.24, x0, y1, OUT + 0.03, 'tb').box(x1, y0, OUT - 0.24, x1 + 0.07, y1, OUT + 0.03, 'tb');
    if (a0 > y0) w.box(x0, y0, OUT - 0.24, x1, a0, OUT + 0.03, 'klr');
    if (a1 < y1) w.box(x0, a1, OUT - 0.24, x1, y1, OUT + 0.03, 'klr');
    w.quad([x1, y0, OUT - 0.2], [x0, y0, OUT - 0.2], [x0, y1, OUT - 0.2], [x1, y1, OUT - 0.2]);
    metal(w, k);
    const n = modules(x0, x1, 1.6);
    for (let i = 0; i <= n; i++) {
      const x = x0 + 0.05 + ((x1 - x0 - 0.1) * i) / n;
      w.box(x - 0.03, h * 0.5 - 0.03, -0.06, x + 0.03, h * 0.5 + 0.03, OUT - 0.2, 'kf');
    }
    if (c.level === from) {
      w.box(x0 - 0.07, y0 - 0.08, OUT - 0.24, x1 + 0.07, y0, OUT + 0.03, '');
      w.surface(Mat.grate, 0x5a5c5c, { wear: 0.5 }).box(x0 - 0.1, y0 - 0.2, 0, x1 + 0.1, y0 - 0.16, OUT + 0.55, 'k');
      w.stream('detail').surface(Mat.steel, 0x8f9496, { wear: 0.5 });
      for (const y of [0.35, 0.8]) w.box(x0 - 0.1, y0 - 0.16 + y, OUT + 0.52, x1 + 0.1, y0 - 0.13 + y, OUT + 0.55, '');
      for (let i = 0; i <= n; i++) w.box(x0 - 0.1 + ((x1 - x0 + 0.17) * i) / n, y0 - 0.16, OUT + 0.52, x0 - 0.07 + ((x1 - x0 + 0.17) * i) / n, y0 + 0.67, OUT + 0.55, 'tb');
      w.stream('core');
    }
    if (c.level === to) w.box(x0 - 0.07, y1, 0, x1 + 0.07, y1 + 0.08, OUT + 0.2, 'k');
    if (!f.up) sweep(plane(w, k), p, [[h - 0.3, 0], [h - 0.3, 0.12], [h, 0.12], [h, 0]], { left: f.endL, right: f.endR });
    face(w, x0, a0, x1, a1, OUT + 0.02, screenLight(programme, x1 - x0), glow, 0.25, { shadow: 0.5 });
  },
};
