import { Mat, type MeshWriter } from '../../../../engine';
import type { WallCtx } from '../../context';
import { type Tower, tower } from './form';
import { dark, frame, led, type Look, lookOf } from './look';
import { type End, type Panel, rail, sweep } from './outline';
import { face, tubeLight } from '../common';

type Profile = readonly (readonly [number, number])[];
type Span = readonly [number, number];

/** A storey's wall with everything its parts need to line up with the ones around it. */
export interface Facade {
  c: WallCtx;
  t: Tower;
  k: Look;
  p: Panel;
  /** Straight run between the chamfers. */
  x0: number;
  x1: number;
  /** The same wall continues on the floor above / below without a step. */
  up: boolean;
  down: boolean;
  /** Trim has to be closed here: the next wall has another facade. */
  endL: boolean;
  endR: boolean;
}

export function facade(c: WallCtx, t: Tower, k: Look, p: Panel): Facade {
  const { town, cell, level } = c;
  const next = town.neighbor(cell, c.wall.edge);
  const same = (l: number) => town.has(cell, l) && !town.has(next, l) && tower(town, cell, l).inset === t.inset;
  const breaks = (e: End) => {
    const o = tower(town, e.cell, level);
    return o.zone !== t.zone || c.town.get(e.cell, level) !== c.town.get(cell, level);
  };
  return { c, t, k, p, x0: p.left.cut, x1: p.w - p.right.cut, up: t.above > 0 && same(level + 1), down: t.under > 0 && same(level - 1), endL: breaks(p.left), endR: breaks(p.right) };
}

/** Number of 1.5 m glazing modules in a run. */
export const modules = (a: number, b: number): number => Math.max(1, Math.round((b - a) / 1.5));

/** Curtain wall between two heights, chamfers included. `v` maps to storey height; whole modules always fit the run, offices start anywhere. */
export function glazing(w: MeshWriter, f: Facade, y0: number, y1: number, v0: number, v1: number, glow = 0, gap: Span | null = null): void {
  const { p, x0, x1, k } = f;
  w.surface(Mat.glass, k.glass, { seed: f.c.rnd(3 + f.c.wall.edge), wear: 0.05, glow });
  for (const [a, b] of gap ? [[x0, gap[0]] as const, [gap[1], x1] as const] : [[x0, x1] as const]) {
    const u = Math.floor(f.c.rnd(90 + f.c.wall.edge) * 3) * 1.5;
    w.rect(a, y0, b, y1, 0, [u, v0, u + modules(a, b) * 1.5, v1]);
  }
  const pts = rail(p, 0);
  const face = (a: { x: number; z: number }, b: { x: number; z: number }, u0: number) => w.quad([a.x, y0, a.z], [b.x, y0, b.z], [b.x, y1, b.z], [a.x, y1, a.z], [u0, v0, u0 + 0.75, v1]);
  if (p.left.cut) face(pts[0]!, pts[1]!, 0.75);
  if (p.right.cut) face(pts[pts.length - 2]!, pts[pts.length - 1]!, 0);
}

/** Trim along the whole wall, interrupted by a gap and closed where it ends. */
export function trim(w: MeshWriter, f: Facade, profile: Profile, gap: Span | null = null): void {
  const { p, endL: left, endR: right } = f;
  if (gap) {
    sweep(w, p, profile, { to: gap[0], left, right: true });
    sweep(w, p, profile, { from: gap[1], left: true, right });
  } else sweep(w, p, profile, { left, right });
}

/** Visit the mullion lines, both ends included. */
export function eachMullion(f: Facade, gap: Span | null, fn: (x: number, i: number) => void): void {
  let i = 0;
  for (const [a, b] of gap ? [[f.x0, gap[0]] as const, [gap[1], f.x1] as const] : [[f.x0, f.x1] as const]) {
    const n = modules(a, b);
    for (let j = 0; j <= n; j++) fn(a + ((b - a) * j) / n, i++);
  }
}

/** Full-height recess with a light line at the back. Returns its bounds, or null when this wall has none. */
function slot(w: MeshWriter, f: Facade): Span | null {
  const { c, t, k, x0, x1 } = f;
  if (t.floors < 6 || x1 - x0 < 3 || c.crnd(20 + c.wall.edge) > 0.42) return null;
  const m = (x0 + x1) / 2;
  const [a, b, d] = [m - 0.55, m + 0.55, -0.55];
  dark(w);
  w.quad([a, 0, 0], [a, 0, d], [a, c.h, d], [a, c.h, 0]);
  w.quad([b, 0, d], [b, 0, 0], [b, c.h, 0], [b, c.h, d]);
  w.rect(a, 0, b, c.h, d);
  if (!f.up) w.quad([a, c.h, d], [b, c.h, d], [b, c.h, 0], [a, c.h, 0]);
  if (!f.down) w.quad([a, 0.01, 0], [b, 0.01, 0], [b, 0.01, d], [a, 0.01, d]);
  led(w, k.neon).box(m - 0.07, 0, d, m + 0.07, c.h, d + 0.07, 'ktb');
  tubeLight(w, [m, 0, d + 0.1], [m, c.h, d + 0.1], k.neon, 0.4, 0.1);
  // The express lift, somewhere on its way.
  if (Math.floor(c.crnd(30 + c.wall.edge) * t.floors) === t.under) {
    w.surface(Mat.darkMetal, 0x15181c).box(a + 0.1, 0.5, d + 0.05, b - 0.1, 2.9, -0.06, 'k');
    w.surface(Mat.glass, 0xbfd6e6, { glow: 0.25, seed: 0.9 }).rect(a + 0.18, 0.75, b - 0.18, 2.75, -0.05, [0.1, 0.7, 1.4, 3.3]);
  }
  return [a, b];
}

/** Storeys covered by one vertical advert. */
const BANNER = 3;

/** Slice of a tall LED banner spread over three storeys. Returns its bounds, or null where the wall has none. */
function banner(w: MeshWriter, f: Facade): Span | null {
  const { c, t, k, x0, x1 } = f;
  const e = c.wall.edge;
  if (t.floors < 8 || x1 - x0 < 3.2 || c.opposite < 9 || c.frnd(e, 21) > 0.2) return null;
  const i = t.under - 2 - Math.floor(c.frnd(e, 22) * (t.floors - 7));
  if (i < 0 || i >= BANNER || !f.up || !f.down) return null;
  const m = (x0 + x1) / 2;
  const [a, b] = [m - 0.95, m + 0.95];
  const [y0, y1] = [i === 0 ? 0.7 : 0, i === BANNER - 1 ? c.h - 0.5 : c.h];
  dark(w).box(a - 0.1, y0 - (i === 0 ? 0.1 : 0), 0, b + 0.1, y1 + (i === BANNER - 1 ? 0.1 : 0), 0.4, `k${i === 0 ? '' : 'b'}${i === BANNER - 1 ? '' : 't'}`);
  const span = BANNER * c.h - 1.2;
  const v = (y: number) => (i * c.h + y - 0.7) / span;
  w.surface(Mat.screen, k.neon, { glow: 0.4, seed: c.frnd(e, 23) }).rect(a, y0, b, y1, 0.41, [0, v(y0), 1, v(y1)]);
  face(w, a, y0, b, y1, 0.45, k.neon, 0.4, 0.5);
  return [a - 0.1, b + 0.1];
}

/** Curtain wall of a regular floor. `rise` extends its verticals above the roof. */
export function shaft(w: MeshWriter, f: Facade, rise = 0): void {
  const { c, k, p } = f;
  const b = banner(w, f);
  const s = b ?? slot(w, f);
  glazing(w, f, 0, c.h, 0, 3.4, f.t.zone === 'crown' && f.t.floors >= 9 ? 0.12 : 0, b ? null : s);
  SCHEMES[k.scheme](w, f, s, rise);
  if (p.right.cut) edgeLine(w, f);
}

const blade = (w: MeshWriter, f: Facade, x: number, half: number, depth: number, rise: number): MeshWriter =>
  w.box(x - half, 0, 0, x + half, f.c.h + rise, depth, `k${f.up ? 't' : ''}${f.down ? 'b' : ''}`);

/** Back faces of blades that stand free above the roof. */
export function bladeBack(w: MeshWriter, f: Facade, x: number, half: number, back: number, rise: number): void {
  const { h } = f.c;
  w.box(x - half, h, back, x + half, h + rise, 0, 'fb');
}

type Draw = (w: MeshWriter, f: Facade, s: Span | null, rise: number) => void;

const SCHEMES: Record<Look['scheme'], Draw> = {
  fins(w, f, s, rise) {
    dark(w);
    trim(w, f, [[0, 0], [0, 0.05], [0.42, 0.05], [0.42, 0]], s);
    frame(w, f.k);
    eachMullion(f, s, (x) => {
      blade(w, f, x, 0.055, 0.32, rise);
      if (rise) bladeBack(w, f, x, 0.055, -0.14, rise);
    });
  },
  grid(w, f, s, rise) {
    frame(w, f.k);
    trim(w, f, [[0, 0], [0, 0.22], [0.5, 0.22], [0.62, 0]], s);
    eachMullion(f, s, (x, i) => {
      if (i % 2 && f.x1 - f.x0 > 3.2) return;
      blade(w, f, x, 0.16, 0.22, rise);
      if (rise) bladeBack(w, f, x, 0.16, -0.14, rise);
    });
  },
  bands(w, f, s, rise) {
    const { c, k } = f;
    frame(w, k);
    trim(w, f, [[0, 0], [0.14, 0.26], [0.84, 0.26], [0.96, 0]], s);
    if (rise) eachMullion(f, s, (x, i) => i % 2 === 0 && w.box(x - 0.08, c.h, -0.14, x + 0.08, c.h + rise, 0.16, 'b'));
    if (c.level % 3 === 0) {
      led(w, k.neon, 0.3);
      trim(w, f, [[0.06, 0.16], [0.04, 0.24], [0.11, 0.28]], s);
      w.emit(c.w / 2, 0, 0.6, k.neon, 1.2);
    }
  },
  lattice(w, f, _s, rise) {
    const { c, k, p } = f;
    dark(w);
    trim(w, f, [[0, 0], [0, 0.05], [0.34, 0.05], [0.34, 0]]);
    frame(w, k);
    const up = c.level % 2 === 0;
    const m = p.w / 2;
    beam(w, 0, up ? c.h : 0, m, up ? 0 : c.h, 0.02, 0.24);
    beam(w, m, up ? 0 : c.h, p.w, up ? c.h : 0, 0.02, 0.24);
    if (!rise) return;
    beam(w, 0, up ? c.h : c.h + rise, m, up ? c.h + rise : c.h, -0.14, 0.14, true);
    beam(w, m, up ? c.h + rise : c.h, p.w, up ? c.h : c.h + rise, -0.14, 0.14, true);
  },
};

/** Diagonal brace between two points of the wall plane. */
export function beam(w: MeshWriter, xa: number, ya: number, xb: number, yb: number, z0: number, z1: number, back = false, half = 0.13): void {
  const l = Math.hypot(xb - xa, yb - ya);
  const nx = (-(yb - ya) / l) * half;
  const ny = ((xb - xa) / l) * half;
  const a = [xa - nx, ya - ny] as const;
  const b = [xb - nx, yb - ny] as const;
  const c = [xb + nx, yb + ny] as const;
  const d = [xa + nx, ya + ny] as const;
  w.quad([...a, z1], [...b, z1], [...c, z1], [...d, z1]);
  w.quad([...a, z0], [...b, z0], [...b, z1], [...a, z1]);
  w.quad([...d, z1], [...c, z1], [...c, z0], [...d, z0]);
  if (back) w.quad([...b, z0], [...a, z0], [...d, z0], [...c, z0]);
}

/** Light line running down the chamfered corner. */
function edgeLine(w: MeshWriter, f: Facade): void {
  const { c, k, p, t } = f;
  if (t.floors < 5) return;
  const pts = rail(p, 0);
  const m = pts[pts.length - 1]!;
  w.push().translate(m.x, 0, m.z).rotate('y', p.right.half);
  led(w, k.neon).box(-0.09, 0, 0, 0.09, c.h, 0.1, 'ktb');
  w.pop();
  w.emit(m.x, c.h / 2, m.z + 0.4, k.neon, 1);
}

export const lookFor = (c: Pick<WallCtx, 'hue' | 'swatch'>): Look => lookOf(c.hue, c.swatch);
