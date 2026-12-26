import { Mat, type MatId, type MeshWriter } from '../../../../engine';
import type { Grid, Town } from '../../../../model';
import type { RoofCtx } from '../../context';
import { shade } from './colors';
import { type Hole, holedWall } from './facade';
import { edgeOut, insetBy } from './frames';
import { glazing } from './openings';
import { dish, ventPipe } from './rooftop';
import { cover, sheets, wallUnder } from './tops';
import { type Building, leadOf } from './variety';

/**
 * Forms of roofs, one for all cells of a house. flat: with a parapet. steps: with a storey set back from all its edges. slope: one
 * fall. ridge: two. barrel: a vault. teeth: rows of north lights.
 */
export type Form = 'flat' | 'steps' | 'slope' | 'ridge' | 'barrel' | 'teeth';

type V3 = readonly [number, number, number];
type Quad = readonly [V3, V3, V3, V3];
type Rnd = (n: number) => number;
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** What a slope is laid with: loose sheets, tiles, a cast shell, or panels and panes between ribs. */
export interface Laid {
  as: 'sheet' | 'tile' | 'cast' | 'ribbed';
  mat: MatId;
  color: number;
  glow?: number;
}

export interface HouseLook {
  wall: { mat: MatId; color: number; wear: number };
  /** Copings, lids, sills. */
  slab: number;
  paint: number;
  frame: number;
  laid: Laid;
  /** It stands inside a screen `low` metres high, away from the edges of the roof and from taller walls. */
  within?: { low: number; rise: number };
  /** Whether the roof on a cell of the same house is of this kind too. */
  joins?(cell: number): boolean;
  /** The glass of a north light `l` wide, on the wall at z = 0; plain windows if absent. */
  panes?(l: number, y0: number, y1: number): void;
}

/** Where things may stand on a roof. */
export interface Deck {
  foot: ArrayLike<number>;
  y: number;
}

/** What a district deals its houses: at least six, so that houses that touch get different entries. */
export const formOf = (b: Building, forms: readonly Form[]): Form => forms[b.family(forms.length)]!;

const PITCHED = { slope: [0.8, 1.35], ridge: [1, 1.5], barrel: [1, 1.4], teeth: [1, 1.4] } as const;
/** Height of the walls under a roof, and of the roof above them. */
export const measures = (b: Building, form: Form): { low: number; rise: number } =>
  form === 'flat' || form === 'steps' ? { low: 0, rise: 0 } : { low: 0.12 + 0.24 * b.rnd(720), rise: mix(PITCHED[form][0], PITCHED[form][1], b.rnd(721)) };

/** For `StyleBuilder.pitch`. */
export function pitchOf(b: Building, form: Form): number {
  const { low, rise } = measures(b, form);
  return low + rise;
}

/** Whether the roof goes on beyond an edge as that of the same house. */
export function goesOn(c: RoofCtx, k: Pick<HouseLook, 'joins'>, e: number): boolean {
  if (c.edges[e] !== 'joined') return false;
  const n = c.town.neighbor(c.cell, e);
  return leadOf(c.town.grid, n) === leadOf(c.town.grid, c.cell) && c.town.get(n, c.level) === c.town.get(c.cell, c.level) && !c.isReserved(n, c.level) && (k.joins?.(n) ?? true);
}

/** For `cover`: the edge along which ridges and eaves run on through all cells of a house, on the same side of it for each of them. */
export function axisOf({ grid }: Town, cell: number, b: Building): number {
  const flip = b.rnd(722) < 0.5 ? 2 : 0;
  const lead = leadOf(grid, cell);
  const first = [0, 1, 2, 3].find((k) => partOf(grid, grid.neighbors[lead * 4 + k]!, lead));
  if (first === undefined) return ((length(grid, cell, 0) + length(grid, cell, 2) > length(grid, cell, 1) + length(grid, cell, 3) ? 0 : 1) + (b.rnd(723) < 0.3 ? 1 : 0) + flip) % 4;
  if (cell === lead) return (first + 1 + flip) % 4;
  const e = [0, 1, 2, 3].find((k) => grid.neighbors[cell * 4 + k] === lead)!;
  return (e + (grid.neighborEdges[cell * 4 + e] === first ? 3 : 1) + flip) % 4;
}
const partOf = (grid: Grid, cell: number, lead: number): boolean => cell >= 0 && leadOf(grid, cell) === lead;
function length({ quads, verts }: Grid, cell: number, k: number): number {
  const [a, b] = [quads[cell * 4 + k]! * 2, quads[cell * 4 + ((k + 1) % 4)]! * 2];
  return Math.hypot(verts[a]! - verts[b]!, verts[a + 1]! - verts[b + 1]!);
}

/** Draws it. Gives where things may stand on top of it, or null under a slope. */
export function houseRoof(w: MeshWriter, c: RoofCtx, form: Form, k: HouseLook): Deck | null {
  if (form === 'flat' || c.reserved) return { foot: c.foot, y: c.y };
  return form === 'steps' ? setBack(w, c, k) : (pitched(w, c, form, k), null);
}

function pitched(w: MeshWriter, c: RoofCtx, form: 'slope' | 'ridge' | 'barrel' | 'teeth', k: HouseLook): void {
  const { building: b, y } = c;
  const { wall, laid, within } = k;
  const { low, rise } = within ?? measures(b, form);
  const foot = within ? insetBy(c.foot, (e) => (goesOn(c, k, e) ? 0 : c.edges[e] === 'open' ? 0.45 : 1)) : c.foot;
  const r: Rnd = (n) => c.crnd(1500 + n);
  const turn = axisOf(c.town, c.cell, b);
  const open = (e: number) => c.edges[e] === 'open';
  const over = within ? 0 : form === 'teeth' ? 0.12 : 0.16 + 0.34 * b.rnd(724);
  const panes = (l: number, y0: number, y1: number) => {
    if (k.panes) return k.panes(l, y0, y1);
    const n = Math.max(1, Math.round(l / (0.9 + 0.7 * b.rnd(725))));
    for (let i = 0; i < n; i++) w.stream('core').surface(Mat.window, k.frame, { seed: r(20 + i), wear: 0.9 }).rect((l * i) / n + 0.05, y0 + 0.05, (l * (i + 1)) / n - 0.05, y1 - 0.05, 0.012, [0, 0, 1, 1]);
  };
  cover(w, {
    foot, y, form, turn, low, rise, over, free: open, abuts: (e) => !within && c.edges[e] === 'abuts',
    draw: {
      slope: (...q) => slope(w, laid, r, q),
      vault: (q, lower, upper) => vault(w, laid, r, q, lower, upper),
      light: (l, y0, y1) => {
        w.stream('core').surface(wall.mat, wall.color, { wear: 0.9 }).rect(0, y0, l, y1, 0);
        panes(l, y0 + 0.12, y1 - 0.1);
      },
      wall: (e, l, line) => {
        if ((!within && c.edges[e] === 'abuts') || goesOn(c, k, e)) return;
        w.stream('core').surface(wall.mat, wall.color, { wear: Math.max(0.8, wall.wear) });
        wallUnder(w, line);
        if (form === 'teeth' && e === turn) return panes(l, low + 0.12, low + rise - 0.1);
        const top = Math.max(...line.map(([, h]) => h));
        if (Math.min(...line.map(([, h]) => h)) < top) return end(w, c, k, e, l, line, form);
        if (within || !open(e)) return;
        // Gutter along the eaves, its pipe down the corner.
        const out = Math.max(0.02, over - 0.06);
        const fall = form === 'slope' ? rise / 6 : form === 'barrel' ? (rise * 4) / 6 : rise / 3;
        const at = top - (e === turn && form === 'slope' ? -over * fall : over * fall);
        if (e === turn && form === 'slope') return;
        w.stream('detail').surface(Mat.galvanised, 0x8f8b80, { wear: 0.95 }).box(0, at - 0.13, out, l, at - 0.02, out + 0.12, '');
        const x = r(30) < 0.5 ? 0.12 : l - 0.12;
        w.tube([[x, at - 0.1, out + 0.06], [x, at - 0.3 - over * 0.6, 0.07], [x, at - 0.9 - over, 0.07]], 0.04, 6);
        w.decal('leak', x - 0.25, -1.1, x + 0.25, top, 0.003, { seed: r(31) });
      },
    },
  });
  if (!within) onTop(w, c, form, turn, low, rise, k, r);
}

/** End wall under a roof: a bargeboard, and for whoever sleeps up there a window or a slot of louvres. */
function end(w: MeshWriter, c: RoofCtx, k: HouseLook, e: number, l: number, line: readonly (readonly [number, number])[], form: Form): void {
  const r: Rnd = (n) => c.frnd(e, 740 + n);
  const high = Math.max(...line.map(([, h]) => h));
  const m = line.filter(([, h]) => h > high - 1e-3).reduce((s, [x], _, all) => s + x / all.length, 0);
  if (c.edges[e] === 'open') {
    w.stream('detail').surface(Mat.paintedWood, shade(k.slab, -0.12), { wear: 0.95 });
    for (let i = 1; i < line.length; i++) {
      const [[x0, h0], [x1, h1]] = [line[i - 1]!, line[i]!];
      if (x1 - x0 < 0.01) continue;
      w.quad([x0, h0 - 0.2, 0.05], [x1, h1 - 0.2, 0.05], [x1, h1 + 0.02, 0.05], [x0, h0 + 0.02, 0.05]).quad([x1, h1 - 0.2, 0], [x1, h1 - 0.2, 0.05], [x0, h0 - 0.2, 0.05], [x0, h0 - 0.2, 0]);
    }
  }
  if (form === 'teeth' || high < 1.05 || l < 2.6) return;
  const x = form === 'slope' ? Math.min(l - 0.8, Math.max(0.8, m)) : m;
  const [half, y0, y1] = [form === 'barrel' ? 0.4 + 0.6 * r(0) : 0.26 + 0.16 * r(0), 0.24, high - (form === 'ridge' ? 0.5 : 0.34)];
  if (r(1) < 0.6) {
    glazing(w, { x0: x - half, x1: x + half, y0, y1 }, 0.015, { frame: k.frame, seed: r(2), wear: 0.9 });
    w.stream('detail').surface(Mat.stainedConcrete, k.slab, { wear: 0.9 }).box(x - half - 0.08, y0 - 0.08, 0, x + half + 0.08, y0, 0.1, 'k').box(x - half - 0.08, y1, 0, x + half + 0.08, y1 + 0.07, 0.08, 'k');
  } else {
    w.stream('detail').surface(Mat.darkMetal, 0x15171a).rect(x - 0.3, y0, x + 0.3, y1, 0.012).surface(Mat.paintedWood, k.paint, { wear: 0.9 });
    for (let i = 0, n = Math.floor((y1 - y0) / 0.09); i < n; i++) w.quad([x - 0.3, y0 + i * 0.09, 0.07], [x + 0.3, y0 + i * 0.09, 0.07], [x + 0.3, y0 + i * 0.09 + 0.07, 0.02], [x - 0.3, y0 + i * 0.09 + 0.07, 0.02]);
  }
  w.stream('core').decal('leak', x - 0.4, -0.9 - r(3), x + 0.5, y0, 0.004, { seed: r(4) });
}

function slope(w: MeshWriter, { as, mat, color, glow }: Laid, r: Rnd, q: Quad): void {
  if (as === 'sheet' || as === 'tile') return sheets(w, [mat, color], (n) => r(100 + n), q, as === 'tile');
  const [a, b, c, d] = q;
  const lift = (p: V3, by: number): V3 => [p[0], p[1] + by, p[2]];
  w.stream('core').surface(mat, color, { wear: 0.9, glow }).quad(lift(a, 0.08), lift(b, 0.08), lift(c, 0.08), lift(d, 0.08));
  w.surface(as === 'cast' ? mat : Mat.darkMetal, as === 'cast' ? shade(color, -0.1) : 0x4a4e50, { wear: 0.9 }).quad(b, a, d, c).quad(a, b, lift(b, 0.08), lift(a, 0.08)).quad(b, c, lift(c, 0.08), lift(b, 0.08)).quad(d, a, lift(a, 0.08), lift(d, 0.08)).quad(c, d, lift(d, 0.08), lift(c, 0.08));
  if (as === 'ribbed') ribs(w, q, 1.1);
}

/** Glazing bars or seams up a slope. */
function ribs(w: MeshWriter, [a, b, c, d]: Quad, gap: number): void {
  const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[2] - a[2]) / gap));
  w.stream('detail').surface(Mat.galvanised, 0x6d7274, { wear: 0.8 });
  const on = (p: V3, q: V3, t: number): V3 => [mix(p[0], q[0], t), mix(p[1], q[1], t) + 0.09, mix(p[2], q[2], t)];
  for (let i = 0; i <= n; i++) w.tube([on(a, b, i / n), on(d, c, i / n)], 0.03, 4);
}

/** Bent sheets side by side, each as old as it is. */
function vault(w: MeshWriter, { as, mat, color, glow }: Laid, r: Rnd, q: Quad, lower: V3, upper: V3): void {
  const [a, b, c, d] = q;
  const l = Math.hypot(b[0] - a[0], b[2] - a[2]);
  const high = Math.hypot(d[0] - a[0], d[1] - a[1], d[2] - a[2]);
  const n = as === 'sheet' ? Math.max(2, Math.round(l / 1.1)) : 1;
  const on = (p: V3, o: V3, t: number): V3 => [mix(p[0], o[0], t), mix(p[1], o[1], t), mix(p[2], o[2], t)];
  w.stream('core');
  for (let i = 0; i < n; i++) {
    const [u0, u1] = [i / n, (i + 1) / n];
    const old = r(60 + i);
    w.surface(old < 0.16 && as === 'sheet' ? Mat.rustCorrugated : mat, old < 0.16 && as === 'sheet' ? 0xffffff : shade(color, 0.14 * (old - 0.5)), { wear: 0.9, seed: old, glow });
    const p = [on(a, b, u0), on(a, b, u1), on(d, c, u1), on(d, c, u0)] as const;
    const v = p.map(([x, y, z], j) => w.vertex(x, y, z, ...(j < 2 ? lower : upper), (j === 1 || j === 2 ? u1 : u0) * l, j < 2 ? 0 : high));
    w.tri(v[0]!, v[1]!, v[2]!);
    w.tri(v[0]!, v[2]!, v[3]!);
  }
  w.surface(Mat.planks, 0x4c453b, { wear: 1 }).quad(on(b, b, 0), a, d, c);
  if (as === 'ribbed') ribs(w, q, 1.1);
}

/** Flues, aerials and hatches that came through a slope later. */
function onTop(w: MeshWriter, c: RoofCtx, form: 'slope' | 'ridge' | 'barrel' | 'teeth', turn: number, low: number, rise: number, k: HouseLook, r: Rnd): void {
  const p = (i: number): readonly [number, number] => [c.foot[((turn + i) % 4) * 2]!, c.foot[((turn + i) % 4) * 2 + 1]!];
  const height = (t: number) => low + rise * (form === 'slope' ? 1 - t : form === 'ridge' ? 1 - Math.abs(2 * t - 1) : form === 'barrel' ? 4 * t * (1 - t) : 1 - (2 * t) % 1);
  const stand = (s: number, t: number) => {
    const at = (i: 0 | 1) => mix(mix(p(0)[i], p(1)[i], s), mix(p(3)[i], p(2)[i], s), t);
    w.frame(at(0), c.y + height(t) - 0.08, at(1), 1, 0);
  };
  const n = Math.floor(r(0) * 3.4);
  for (let i = 0; i < n; i++) {
    const [s, t, what] = [(i + 0.2 + 0.6 * r(1 + i)) / n, form === 'slope' ? 0.15 + 0.7 * r(5 + i) : r(5 + i) < 0.5 ? 0.3 : 0.62, r(9 + i)];
    w.push();
    stand(s, t);
    if (what < 0.3) ventPipe(w, 0, 0, 0.8 + 0.7 * r(13 + i), 0.09, false, 0x6e5a4a);
    else if (what < 0.5) w.prop('antenna_tv', 0, 0, 0, { yaw: r(13 + i) * 6, scale: 0.9 + 0.6 * r(16 + i), wear: 0.8 });
    else if (what < 0.62) dish(w, 0, 0.05, 0, 0.35 + 0.2 * r(13 + i), r(16 + i) * 6);
    else if (what < 0.85) {
      // Chimney with as many pots as there were stoves.
      const [a, b, h] = [0.24, 0.24 + 0.4 * r(13 + i), 0.9 + 0.5 * r(16 + i)];
      w.stream('core').surface(Mat.brick, 0xa08f80, { wear: 0.95 }).box(-a, -0.3, -b, a, h, b, 'b').surface(Mat.stainedConcrete, k.slab, { wear: 0.9 }).box(-a - 0.05, h, -b - 0.05, a + 0.05, h + 0.08, b + 0.05, '');
      for (const z of b > 0.4 ? [-b / 2, b / 2] : [0]) w.stream('detail').surface(Mat.clayTile, 0x8a5a44, { wear: 0.9 }).cylinder(0, h + 0.08, z, h + 0.38, 0.09, 0.075, 8, 'none');
    } else {
      w.stream('core').surface(k.wall.mat, k.wall.color, { wear: 0.9 }).box(-0.5, -0.4, -0.4, 0.5, 0.34, 0.4, 'b');
      w.surface(Mat.galvanised, 0x9a978c, { wear: 0.9 }).box(-0.56, 0.34, -0.46, 0.56, 0.4, 0.46, '');
    }
    w.pop();
  }
}

/** A storey smaller than the house, with a terrace around it. */
function setBack(w: MeshWriter, c: RoofCtx, k: HouseLook): Deck {
  const { building: b } = c;
  const turn = axisOf(c.town, c.cell, b);
  const back = [0, 1, 2, 3].map((e) => (goesOn(c, k, e) ? 0 : 0.75 + 0.75 * b.rnd(726 + ((e - turn + 4) & 3))));
  const foot = insetBy(c.foot, (e) => back[e]!);
  const high = 2.35 + 0.3 * b.rnd(730);
  const lid = 0.12 + 0.1 * b.rnd(731);
  const skin = b.rnd(732) < 0.55 ? k.wall : b.rnd(732) < 0.8 ? { mat: Mat.brick, color: 0xb0a090, wear: 0.8 } : { mat: Mat.boxProfile, color: shade(k.paint, 0.2), wear: 0.8 };
  // One band of glass, or windows wherever a room needed one.
  const band = b.rnd(733) < 0.4;
  const door = [0, 1, 2, 3].map((i) => (i + Math.floor(4 * b.rnd(734))) % 4).find((e) => !goesOn(c, k, e))!;
  for (let e = 0; e < 4; e++) {
    if (goesOn(c, k, e)) continue;
    w.push();
    const l = edgeOut(w, foot, e, c.y);
    const r: Rnd = (n) => c.frnd(e, 740 + n);
    const holes: Hole[] = [];
    const from = e === door ? 1.25 : 0.2;
    if (e === door && l > 1.4) holes.push({ x0: 0.25, x1: 1.1, y0: 0.06, y1: 2.06 });
    const n = Math.max(1, Math.round((l - from - 0.2) / (band ? 1 : 1.5 + 0.7 * b.rnd(735))));
    const step = (l - from - 0.2) / n;
    if (step > 0.6)
      for (let i = 0; i < n; i++) {
        if (!band && r(i) < 0.22) continue;
        const half = band ? step / 2 - 0.05 : Math.min(step / 2 - 0.12, 0.35 + 0.35 * r(10 + i));
        const m = from + step * (i + 0.5);
        holes.push({ x0: m - half, x1: m + half, y0: band ? 0.75 : 0.7 + 0.3 * r(20 + i), y1: band ? 2 : 1.8 + 0.25 * r(30 + i) });
      }
    w.stream('core').surface(skin.mat, skin.color, { wear: Math.max(0.75, skin.wear) });
    holedWall(w, 0, 0, l, high, holes, 0.12);
    for (const o of holes) {
      if (o.y0 < 0.1) w.stream('core').surface(Mat.chippedPaint, k.paint, { wear: 0.8 }).rect(o.x0, o.y0, o.x1, o.y1, -0.11);
      else glazing(w, o, -0.1, { frame: k.frame, seed: r(40 + Math.round(o.x0 * 3)) });
    }
    w.decal('leak', l * 0.2 * r(50), high * 0.3, l * (0.4 + 0.4 * r(51)), high, 0.003, { seed: r(52) });
    w.pop();
  }
  const out = 0.12 + 0.4 * b.rnd(736);
  const edge = insetBy(foot, (e) => (goesOn(c, k, e) ? 0 : -out));
  w.push().frame(0, 0, 0).stream('core').surface(Mat.stainedConcrete, k.slab, { wear: 0.9 }).slab(edge, c.y + high, false);
  w.surface(Mat.bitumen, 0x6d6a64, { wear: 0.9 }).slab(edge, c.y + high + lid);
  w.surface(Mat.stainedConcrete, k.slab, { wear: 0.9 });
  for (let e = 0; e < 4; e++) {
    if (goesOn(c, k, e)) continue;
    const l = edgeOut(w, edge, e, c.y + high);
    w.rect(0, 0, l, lid, 0);
  }
  w.pop();
  return { foot, y: c.y + high + lid };
}
