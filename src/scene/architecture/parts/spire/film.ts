import { Mat, screenLight, screenSeed } from '../../../../engine';
import { face } from '../common';
import { screened } from './design';
import { dark, metal, plane } from './look';
import { rail, sweep } from './outline';
import { type Family, type Front, modules, piers } from './shaft';

const FILMS = ['gaze', 'profile', 'water', 'smoke', 'whisky', 'silk'] as const;
const OUT = 0.5;

/** Is this wall part of the advertiser's screen, and is there room to look at it? */
export const showing = ({ c, d, t, p }: Front): boolean => p.w > 4 && c.opposite >= 7 && !c.door && screened(d, c.cell, t.aspects[c.wall.edge]!, c.level);

/** Whether the screen carries on round the left and the right end of this wall, and the part of the picture shown here, 0..1. */
function part({ c, t, p }: Front): { left: boolean; right: boolean; u0: number; u1: number } {
  const { town, cell, level, wall: { edge } } = c;
  const { quads, verts } = town.grid;
  const wide = (k: number) => {
    const [a, b] = [quads[cell * 4 + k]! * 2, quads[cell * 4 + ((k + 1) % 4)]! * 2];
    return Math.hypot(verts[b]! - verts[a]!, verts[b + 1]! - verts[a + 1]!);
  };
  const on = (k: number) => t.aspects[k] === 'front' && !town.has(town.neighbor(cell, k), level);
  const [l, r] = [(edge + 1) % 4, (edge + 3) % 4];
  const [left, right] = [on(l) && p.left.kind === 'convex', on(r) && p.right.kind === 'convex'];
  const [a, m, b] = [left ? wide(l) : 0, wide(edge), right ? wide(r) : 0];
  return { left, right, u0: a / (a + m + b), u1: (a + m) / (a + m + b) };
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
    const { left, right, u0, u1 } = part(f);
    const line = rail(p, OUT);
    const [x0, x1] = [left ? line[0]!.x + 0.02 : o!.x0, right ? line[line.length - 1]!.x - 0.02 : o!.x1];
    const programme = FILMS[Math.floor(d.b.rnd(414) * FILMS.length)]!;
    const [glow, total, v] = [0.42, (to - from + 1) * h - 1, (c.level - from) * h - 0.5];
    plane(w, k);
    const [a, b] = piers(w, f, 0, 0.06);
    w.rect(a, 0, b, h, -0.06);
    w.stream('core').surface(Mat.screen, 0xffffff, { glow, seed: screenSeed(programme, d.b.rnd(415)) }).rect(x0, y0, x1, y1, OUT, [u0, (v + y0) / total, u1, (v + y1) / total]);
    dark(w).box(x0 - 0.07, y0, OUT - 0.24, x0, y1, OUT + 0.03, 'tb').box(x1, y0, OUT - 0.24, x1 + 0.07, y1, OUT + 0.03, 'tb');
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
    face(w, x0, y0, x1, y1, OUT + 0.02, screenLight(programme), glow, 0.25, { shadow: 0.5 });
  },
};
