import { Mat, type MatId, type MeshWriter } from '../../../../engine';
import type { RoofCtx } from '../../context';
import { choose, type Choices, type Cover, cover, insetBy, pushed, sheets, shade, thinWall, wallUnder } from '../common';
import { GLOW, glazing, PANE } from './glass';
import { concrete, DARK, type Kind, lampOf, type Look, rust } from './look';
import { cascade, green, hedgeRow } from './plants';

type V3 = readonly [number, number, number];
/** An open roof; one with a stair head; a storey of sheet and boards; a tin or tiled roof; a glasshouse; a row of skylights; a storey that never got its walls. */
export type Top = 'flat' | 'stairs' | 'shack' | 'tin' | 'glass' | 'teeth' | 'bare';

const TOPS: Readonly<Record<Kind, Choices<Top>>> = {
  gallery: [['flat', 3], ['shack', 3], ['stairs', 1], ['tin', 1.6]],
  glass: [['glass', 5], ['teeth', 2], ['flat', 2], ['stairs', 0.6]],
  grid: [['flat', 3], ['stairs', 2], ['glass', 2], ['bare', 1]],
  panels: [['teeth', 3], ['stairs', 1.4], ['tin', 2], ['flat', 2.4]],
  loggia: [['flat', 4], ['tin', 2.4], ['shack', 1.6], ['stairs', 0.8]],
  ribbon: [['teeth', 4], ['glass', 2.4], ['flat', 2.4], ['stairs', 1]],
  frame: [['bare', 4], ['shack', 3], ['flat', 1.6], ['stairs', 0.8]],
  boxes: [['shack', 4], ['tin', 2], ['flat', 2], ['glass', 1.4]],
};
const TIN: readonly (readonly [MatId, number])[] = [[Mat.rustCorrugated, 0xffffff], [Mat.corrugated, 0x86857a], [Mat.boxProfile, 0x6f7a70], [Mat.clayTile, 0x86654f], [Mat.rustCorrugated, 0xd8cfc4]];

/** What stands on this part of the roof. Anything as large as the roof itself leaves the walls and doors of taller neighbours alone. */
export function topOf(c: RoofCtx, k: Look): Top {
  if (c.reserved || c.headroom < 6.5) return 'flat';
  const top = choose(TOPS[k.kind], c.crnd(170));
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
  if (top === 'glass') hothouse(w, c, k, r, shape);
  else if (top === 'teeth') {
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

/** Glasshouse as large as the roof, on a wall of block or brick. */
function hothouse(w: MeshWriter, c: RoofCtx, k: Look, r: (n: number) => number, shape: Pick<Cover, 'foot' | 'y' | 'turn' | 'free'>): void {
  const lamp = r(1) < 0.88 ? lampOf(k, r(2)) : null;
  const [pane, base, low] = [0.5 + 0.35 * r(3), 0.25 + 0.5 * r(11), 1.1 + 1.1 * r(5)];
  const lit = () => w.stream('core').surface(Mat.glasshouse, lamp ?? DARK, { wear: 0.9, seed: r(12), glow: lamp === null ? 0 : GLOW });
  const slope = (a: V3, b: V3, d: V3, e: V3) => {
    const on = (u: number, v: number, up: number): V3 => {
      const at = (i: number) => (a[i]! + (b[i]! - a[i]!) * u) * (1 - v) + (e[i]! + (d[i]! - e[i]!) * u) * v;
      return [at(0), at(1) + up, at(2)];
    };
    const [l, up] = [Math.hypot(b[0] - a[0], b[2] - a[2]), Math.hypot(e[0] - a[0], e[1] - a[1], e[2] - a[2])];
    const [nx, ny] = [Math.max(2, Math.round(l / pane)), Math.max(1, Math.round(up / 0.95))];
    for (let i = 0; i < nx; i++) {
      const s = r(100 + i + Math.round(Math.abs(a[0] + a[2]) * 7) % 40);
      const [u0, u1] = [i / nx, (i + 1) / nx];
      const v = s < 0.16 ? (Math.floor(s * 60) % ny) / ny : -1;
      // A pane is gone here and there, or a sheet lies in its place.
      for (let j = 0; j < ny; j++) {
        const [v0, v1] = [j / ny, (j + 1) / ny];
        if (Math.abs(v - v0) < 1e-6) w.stream('core').surface(s < 0.08 ? Mat.rustCorrugated : Mat.tarp, s < 0.08 ? 0xffffff : 0x56645c, { wear: 1 }).quad(on(u0, v0, 0.02), on(u1, v0, 0.02), on(u1, v1, 0.02), on(u0, v1, 0.02));
        else lit().quad(on(u0, v0, 0), on(u1, v0, 0), on(u1, v1, 0), on(u0, v1, 0), [i * PANE[0], j * PANE[1], (i + 1) * PANE[0], (j + 1) * PANE[1]]);
      }
    }
    rust(w.stream('detail'));
    for (let i = 0; i <= nx; i++) w.tube([on(i / nx, 0, 0.01), on(i / nx, 1, 0.01)], i % 3 ? 0.014 : 0.026, 4);
    for (let j = 0; j <= ny; j++) w.tube([on(0, j / ny, 0.012), on(1, j / ny, 0.012)], j % ny ? 0.012 : 0.035, 4);
  };
  cover(w, {
    ...shape, form: 'ridge', low, rise: 0.8 + 0.8 * r(6), over: 0.05,
    draw: {
      slope,
      light: () => {},
      wall: (e, l, line) => {
        w.stream('core').surface(r(13) < 0.5 ? k.infill : Mat.brick, r(13) < 0.5 ? k.infillColor : 0x8a6d5e, { wear: 0.95 });
        wallUnder(w, [[0, base], [l, base]]);
        glazing(w, 0.02, base, l - 0.02, low, { lamp, rnd: (i) => c.frnd(e, 190 + (i % 60)), broken: 0.06 + 0.16 * r(14), pane, sort: r(12), shine: c.edges[e] === 'open' });
        if (line.length < 3) return;
        lit();
        wallUnder(w, line, low);
        rust(w.stream('detail'));
        const m = line[1]![0];
        for (const x of [m / 2, m, (m + l) / 2]) w.box(x - 0.014, low, 0, x + 0.014, low + (line[1]![1] - low) * (1 - Math.abs(x - m) / m), 0.05, 'ktb');
      },
    },
  });
  if (lamp !== null) w.push().frame(c.cx, c.y, c.cz).light('point', 0, low + 1.9, 0, { color: lamp, power: 90, w: 1.4, range: 6 }).pop();
  if (r(15) < 0.4) w.push().frame(c.cx, c.y, c.cz).anchor('steam', 0, low + 1.7, 0, 0.8, 0xdfe6ea).pop();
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
