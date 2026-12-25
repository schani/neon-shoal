import { Mat, type MatId, type MeshWriter } from '../../../../engine';
import type { RoofCtx } from '../../context';
import { choose, type Choices, cover, insetBy, type Landmark, landmarkAt, pushed, sheets, shade, thinWall, wallUnder } from '../common';
import { glazing } from './glass';
import { concrete, type Kind, lampOf, type Look, rust } from './look';
import { cascade, green, hedgeRow } from './plants';

/** An open roof; one with a stair head; a storey of sheet and boards; a tin or tiled roof; a row of skylights; a storey that never got its walls. */
export type Top = 'flat' | 'stairs' | 'shack' | 'tin' | 'teeth' | 'bare';

const TOPS: Readonly<Record<Kind, Choices<Top>>> = {
  gallery: [['flat', 3], ['shack', 3], ['stairs', 1], ['tin', 1.6]],
  glass: [['teeth', 3], ['flat', 3], ['stairs', 1]],
  grid: [['flat', 3], ['stairs', 2], ['tin', 1], ['bare', 1]],
  panels: [['teeth', 3], ['stairs', 1.4], ['tin', 2], ['flat', 2.4]],
  loggia: [['flat', 4], ['tin', 2.4], ['shack', 1.6], ['stairs', 0.8]],
  ribbon: [['teeth', 4], ['flat', 3.4], ['stairs', 1]],
  frame: [['bare', 4], ['shack', 3], ['flat', 1.6], ['stairs', 0.8]],
  boxes: [['shack', 4], ['tin', 2], ['flat', 2]],
};
const TIN: readonly (readonly [MatId, number])[] = [[Mat.rustCorrugated, 0xffffff], [Mat.corrugated, 0x86857a], [Mat.boxProfile, 0x6f7a70], [Mat.clayTile, 0x86654f], [Mat.rustCorrugated, 0xd8cfc4]];

/** Rows of skylights are not seen side by side. */
const TEETH: Landmark = { name: 'teeth', kinds: 3, apart: 70 };

/** What stands on this part of the roof. Anything as large as the roof itself leaves the walls and doors of taller neighbours alone. */
export function topOf(c: RoofCtx, k: Look): Top {
  if (c.reserved || c.headroom < 6.5) return 'flat';
  const top = choose(TOPS[k.kind], c.crnd(170), ...(landmarkAt(c.town.grid, c.cell, TEETH) < 0 ? ['teeth'] : []));
  return c.edges.includes('abuts') && top !== 'stairs' ? 'flat' : top;
}

/** Draws it. Gives the edges where it takes the place of the parapet. */
export function crown(w: MeshWriter, c: RoofCtx, k: Look, top: Top): number[] {
  const r = (n: number) => c.crnd(180 + n);
  const free = (e: number) => c.edges[e] === 'open';
  if (top === 'bare') return bare(w, c, k, r), [];
  // A shack leaves some of the roof free, the others take all of it.
  const back = [0, 1, 2, 3].map((e) => (top === 'shack' && free(e) && c.frnd(e, 171) < 0.45 ? 0.9 + 0.9 * c.frnd(e, 172) : 0));
  if (back.filter(Boolean).length > 2) back[back.findIndex(Boolean)] = 0;
  const all = [0, 1, 2, 3];
  const turn = Math.floor(4 * r(0));
  const shape = { foot: insetBy(c.foot, (e) => back[e]!), y: c.y, turn, free: (e: number) => free(e) || back[e]! > 0 };
  const flush = all.filter((e) => !back[e]);
  if (top === 'teeth') {
    const lamp = r(1) < 0.88 ? lampOf(k, r(2)) : null;
    const pane = 0.5 + 0.35 * r(3);
    const skin = TIN[Math.floor(3 * r(4))]!;
    const glass = (l: number, y0: number, y1: number) => glazing(w, 0.02, y0, l - 0.02, y1 - 0.05, { lamp, rnd: (i) => r(200 + (i % 60)), broken: 0.12, pane, sort: r(12) });
    const low = 0.3 + 0.5 * r(5);
    cover(w, {
      ...shape, form: 'teeth', low, rise: 0.9 + 0.5 * r(6), over: 0.14,
      draw: {
        slope: (...q) => sheets(w, skin, (n) => r(300 + n), q),
        light: glass,
        wall: (e, l, line) => {
          w.stream('core').surface(k.infill, k.infillColor, { wear: 0.95 });
          if (e !== turn) return wallUnder(w, line);
          wallUnder(w, [[0, low], [l, low]]);
          glass(l, low, line[0]![1]);
        },
      },
    }, r(7) < 0.5 ? 2 : 3);
  } else {
    const shack = top === 'shack';
    const skin = TIN[Math.floor((shack ? 3 : 5) * r(4))]!;
    const walls = shack ? ([[k.cladding, k.claddingColor], [Mat.rustCorrugated, 0xffffff], [Mat.plywood, 0x857862], [Mat.brick, 0x86695a], [k.other, k.otherColor]] as const)[Math.floor(5 * r(8))]! : ([k.infill, k.infillColor] as const);
    const door = back.findIndex(Boolean);
    cover(w, {
      ...shape, form: r(9) < (shack ? 0.75 : 0.4) ? 'slope' : 'ridge', low: shack ? 1.95 + 0.5 * r(5) : 0.12 + 0.3 * r(5), rise: shack ? 0.35 + 0.6 * r(6) : 0.8 + 0.8 * r(6), over: 0.22 + 0.22 * r(10),
      draw: {
        slope: (...q) => sheets(w, skin, (n) => r(300 + n), q, skin[0] === Mat.clayTile),
        light: () => {},
        wall: (e, l, line) => {
          if (shack) return thinWall(w, walls, (n) => c.frnd(e, 180 + n), l, line, { paint: shade(k.paint, -0.1), door: e === (door < 0 ? (turn + 1) % 4 : door) });
          w.stream('core').surface(walls[0], walls[1], { wear: 0.95 });
          wallUnder(w, line);
        },
      },
    });
  }
  return flush;
}

/** Columns and beams of a storey nobody finished, overgrown from the beds under it. */
function bare(w: MeshWriter, c: RoofCtx, k: Look, r: (n: number) => number): void {
  const q = pushed(c, -0.32);
  const high = 2.5 + 0.5 * r(20);
  const half = 0.13 + 0.05 * r(21);
  const stands = [0, 1, 2, 3].map((i) => c.crnd(210 + i) < 0.8);
  w.push().frame(0, c.y, 0);
  concrete(w.stream('core'), k);
  for (let i = 0; i < 4; i++) {
    const [x, z] = [q[i * 2]!, q[i * 2 + 1]!];
    const top = stands[i] ? high : 0.7 + 1.2 * r(22 + i);
    w.box(x - half, 0, z - half, x + half, top, z + half, 'b');
    rust(w.stream('detail'));
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      const [dx, dz, up] = [a * half * 0.7, b * half * 0.7, 0.35 + 0.5 * c.crnd(220 + i * 4 + a + 2 * b)];
      w.tube([[x + dx, top - 0.02, z + dz], [x + dx, top + up * 0.6, z + dz], [x + dx * (1 + r(26)), top + up, z + dz * (1 + r(27))]], 0.009, 3);
    }
    concrete(w.stream('core'), k);
  }
  w.pop();
  for (let e = 0; e < 4; e++) {
    const j = (e + 1) % 4;
    if (!stands[e] || !stands[j] || c.crnd(230 + e) < 0.2) continue;
    const [ax, az, bx, bz] = [q[j * 2]!, q[j * 2 + 1]!, q[e * 2]!, q[e * 2 + 1]!];
    const l = Math.hypot(bx - ax, bz - az);
    w.push().frame(ax, c.y, az, (bx - ax) / l, (bz - az) / l);
    concrete(w.stream('core'), k).box(half, high - 0.32, -0.11, l - half, high - 0.02, 0.11, '');
    if (c.crnd(234 + e) < 0.35 + 0.5 * k.grown) cascade(w, half, l - half, high - 0.02, 0.12, 0.5 + 1.6 * k.grown * c.crnd(238 + e), c.crnd(242 + e), green(k.rnd(140)));
    if (c.crnd(246 + e) < 0.5) hedgeRow(w, half + 0.1, l - half - 0.1, high - 0.03, 0, c.crnd(250 + e), 0.7);
    w.pop();
  }
}
