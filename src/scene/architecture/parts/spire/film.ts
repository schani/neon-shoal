import { Mat, screenLight, screenSeed } from '../../../../engine';
import { face } from '../common';
import { dark, metal, plane } from './look';
import { sweep } from './outline';
import { type Family, type Front, modules, piers } from './shaft';

const FILMS = ['gaze', 'profile', 'water', 'smoke', 'whisky', 'silk'] as const;
const OUT = 0.5;

/** Storeys of one front that a few towers have let to an advertiser. */
function filmed({ c, d, p, t }: Front): { from: number; to: number } | null {
  const { b, storeys } = d;
  if (b.to - b.from < 8 || b.rnd(410) > 0.26 || Math.floor(b.id / 64) !== c.cell || Math.floor(b.rnd(411) * 4) !== c.wall.edge || p.w < 4 || c.opposite < 7 || c.door) return null;
  const from = b.from + 2 + Math.floor(b.rnd(412) * 2);
  let to = from;
  // One plane from foot to head.
  while (to < b.to - 1 && to - from < 2 + Math.floor(b.rnd(413) * 3) && storeys[to + 1 - b.from]!.inset === storeys[from - b.from]!.inset) to++;
  return to - from > 1 && t.under >= from - b.from && t.under <= to - b.from ? { from, to } : null;
}

export const showing = (f: Front): boolean => filmed(f) !== null;

/** LED wall over several storeys on a steel frame, with a catwalk at its foot and a hood at its head. */
export const film: Family = {
  plan(f) {
    const s = filmed(f)!;
    return [{ what: `film ${f.c.level - s.from}`, i: 0, x0: 0.35, x1: f.p.w - 0.35, y0: f.c.level === s.from ? 0.5 : 0, y1: f.c.level === s.to ? f.h - 0.5 : f.h }];
  },
  draw(w, f, [o]) {
    const { d, c, k, h, p } = f;
    const { from, to } = filmed(f)!;
    const { x0, x1, y0, y1 } = o!;
    const programme = FILMS[Math.floor(d.b.rnd(414) * FILMS.length)]!;
    const [glow, total, v] = [0.42, (to - from + 1) * h - 1, (c.level - from) * h - 0.5];
    plane(w, k);
    const [a, b] = piers(w, f, 0, 0.06);
    w.rect(a, 0, b, h, -0.06);
    w.stream('core').surface(Mat.screen, 0xffffff, { glow, seed: screenSeed(programme, d.b.rnd(415)) }).rect(x0, y0, x1, y1, OUT, [0, (v + y0) / total, 1, (v + y1) / total]);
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
