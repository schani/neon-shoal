import { Mat, type MatId, type MeshWriter } from '../../../../engine';
import type { RoofCtx } from '../../context';
import { choose, type Choices, cover, insetBy, sheets, thinWall, wallUnder } from '../common';
import { body, type Look, steel, trim } from './look';

type V3 = readonly [number, number, number];
/** An open roof; one with a stair head; a storey set back from the edge; rooms of sheet and boards; tiles. */
export type Top = 'flat' | 'stairs' | 'pent' | 'shack' | 'tiled';

/** By what the roof is used for: guests, machines, tenants, bathers, nobody, power. */
const TOPS: readonly Choices<Top>[] = [
  [['flat', 4], ['pent', 3], ['stairs', 1.2], ['tiled', 1]],
  [['flat', 5], ['stairs', 2.4], ['pent', 1.6]],
  [['shack', 3], ['flat', 3], ['stairs', 1.2], ['tiled', 2]],
  [['flat', 4], ['pent', 3], ['tiled', 2.4], ['stairs', 0.8]],
  [['flat', 3], ['shack', 2.4], ['stairs', 2], ['tiled', 2]],
  [['flat', 4], ['stairs', 1.4], ['tiled', 2], ['pent', 1.4]],
];
const TILES: readonly (readonly [MatId, number])[] = [[Mat.clayTile, 0x8f6a55], [Mat.clayTile, 0x7a6a5e], [Mat.rustCorrugated, 0xffffff], [Mat.boxProfile, 0x7d857c]];

/** What stands on this part of the roof. Anything large leaves the walls and doors of taller neighbours alone. */
export function topOf(c: RoofCtx, k: Look): Top {
  if (c.reserved || c.headroom < 6.5) return 'flat';
  const top = choose(TOPS[c.building.family(8) % TOPS.length]!, c.crnd(170), ...(k.round ? ['tiled'] : []));
  return c.edges.includes('abuts') && top !== 'stairs' ? 'flat' : top;
}

/** Draws it. Gives the edges where it takes the place of the parapet. */
export function crown(w: MeshWriter, c: RoofCtx, k: Look, top: Top): number[] {
  const r = (n: number) => c.crnd(180 + n);
  const open = (e: number) => c.edges[e] === 'open';
  const turn = Math.floor(4 * r(0));
  // What stands back leaves a terrace on most sides.
  const back = [0, 1, 2, 3].map((e) => (top !== 'tiled' && open(e) && (k.round || c.frnd(e, 171) < 0.7) ? 0.8 + 0.8 * c.frnd(e, 172) : 0));
  const shape = { foot: insetBy(c.foot, (e) => back[e]!), y: c.y, turn, free: (e: number) => open(e) || back[e]! > 0 };
  const door = Math.max(0, back.findIndex(Boolean));
  if (top === 'pent') {
    const [high, thick] = [2.35 + 0.5 * r(1), 0.1 + 0.08 * r(2)];
    cover(w, {
      ...shape, form: 'slope', low: high, rise: 0.06, over: 0.3 + 0.35 * r(3),
      draw: { slope: (...q) => slab(w, k, q, thick), light: () => {}, wall: (e, l, line) => rendered(w, c, k, e, l, line, high, e === door) },
    });
  } else {
    const shack = top === 'shack';
    const skin = TILES[Math.floor((shack ? 2 + 2 * r(4) : 3 * r(4)))]!;
    const walls = ([[Mat.rustCorrugated, 0xffffff], [Mat.plywood, 0x8a7d66], [k.body, k.wall], [Mat.boxProfile, 0x86857a]] as const)[Math.floor(4 * r(5))]!;
    cover(w, {
      ...shape, form: r(6) < (shack ? 0.75 : 0.25) ? 'slope' : 'ridge', low: shack ? 1.95 + 0.4 * r(7) : 0.1 + 0.2 * r(7), rise: shack ? 0.35 + 0.5 * r(8) : 0.7 + 0.6 * r(8), over: 0.25 + 0.25 * r(9),
      draw: {
        slope: (...q) => sheets(w, skin, (n) => r(300 + n), q, skin[0] === Mat.clayTile),
        light: () => {},
        wall: (e, l, line) => {
          if (shack) return thinWall(w, walls, (n) => c.frnd(e, 180 + n), l, line, { paint: k.steel, door: e === door });
          body(w.stream('core'), k);
          wallUnder(w, line);
        },
      },
    });
  }
  return [0, 1, 2, 3].filter((e) => !back[e]);
}

/** Cast lid between four corners. */
function slab(w: MeshWriter, k: Look, q: readonly [V3, V3, V3, V3], thick: number): void {
  const up = q.map(([x, y, z]): V3 => [x, y + thick, z]) as unknown as readonly [V3, V3, V3, V3];
  w.stream('core').surface(Mat.bitumen, 0x55524c, { wear: 1 }).quad(...up);
  trim(w, k).quad(q[3], q[2], q[1], q[0]);
  for (let i = 0; i < 4; i++) w.quad(q[i]!, q[(i + 1) % 4]!, up[(i + 1) % 4]!, up[i]!);
}

/** Wall of the storey set back: a band of steel windows or two round ones, a glazed door to the terrace. */
function rendered(w: MeshWriter, c: RoofCtx, k: Look, e: number, l: number, line: readonly (readonly [number, number])[], high: number, door: boolean): void {
  const r = (n: number) => c.frnd(e, 180 + n);
  body(w.stream('core'), k);
  wallUnder(w, line);
  if (l < 1.5) return;
  const pane = (x0: number, x1: number, y0: number, y1: number, seed: number) => {
    w.stream('core').surface(Mat.window, k.steel, { seed, wear: 0.9 }).rect(x0, y0, x1, y1, 0.012, [0, 0, 1, 1]);
    steel(w.stream('detail'), k).box(x0 - 0.05, y0 - 0.05, 0, x1 + 0.05, y0, 0.06, 'k').box(x0 - 0.05, y1, 0, x1 + 0.05, y1 + 0.05, 0.06, 'k').box(x0 - 0.05, y0, 0, x0, y1, 0.05, 'ktb').box(x1, y0, 0, x1 + 0.05, y1, 0.05, 'ktb');
  };
  const from = door ? 1.35 : 0.25;
  if (door) pane(0.3, 1.15, 0.06, 2.1, 0.55 + 0.45 * r(0));
  if (l - from > 0.9 && r(1) < 0.75) {
    const [y0, y1] = [0.6 + 0.5 * r(2), Math.min(high - 0.25, 1.7 + 0.5 * r(3))];
    const n = Math.max(1, Math.round((l - from - 0.25) / (0.8 + 0.8 * r(4))));
    const step = (l - from - 0.25) / n;
    for (let i = 0; i < n; i++) if (r(6 + i) < 0.85) pane(from + step * i + 0.06, from + step * (i + 1) - 0.06, y0, y1, 0.3 + 0.7 * r(12 + i));
  }
  w.stream('core').decal('leak', 0.1, high - 1.1, l * 0.6, high, 0.002, { seed: r(5) });
}
