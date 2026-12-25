import { Mat, type MeshWriter } from '../../../../engine';
import { hash, type Town } from '../../../../model';
import type { WallCtx } from '../../context';
import type { Slice } from '../../plan';
import { doorLight } from '../common/doorLights';
import { type Design, refit, screened, type Shift, shiftOf, staffed, type Storey } from './design';
import { isCore, type Tower, tower } from './form';
import { body, dark, lit, type Look, lookFor, metal, officeSeed, plane, white } from './look';
import { type End, type Panel, panelAt, rail, skin } from './outline';
import { type Planned, planned } from './planned';
import { type Kind, rhythmOf, RULES } from './rules';
import { belt, pier, type PierOptions, pierced, pierWidth, washed } from './solids';

/** One storey of one wall with everything its parts need to line up with the ones around it. */
export interface Front {
  c: WallCtx;
  t: Tower;
  d: Design;
  s: Storey;
  k: Look;
  p: Panel;
  h: number;
  /** The stairs run behind this wall. */
  core: boolean;
  shift: Shift;
  /** The whole floor is at work at night, or being cleaned. */
  late: boolean;
  /** How far the sills of this storey have moved since it was built. */
  lift: number;
  /** The same wall continues on the floor above / below without a step. */
  up: boolean;
  down: boolean;
  /** The next wall has another front: close ours. */
  endL: boolean;
  endR: boolean;
  /** The building's façade plan where it passes this wall. */
  drafted: Slice<Kind>;
  /** Which of its family's three ways of dividing a zone this one follows, 0..2. */
  rhythm: number;
  /** Its units run on past an end into the next wall. */
  openL: boolean;
  openR: boolean;
}

/** An opening of a wall or a thing built onto it, counted from the left. */
export type Bay = Planned<Kind>;

/** One make of storey: which openings a wall has, and the wall built round exactly these. */
export interface Family {
  plan(f: Front): Bay[];
  draw(w: MeshWriter, f: Front, bays: readonly Bay[]): void;
  /** How far the wall stands out: later additions are fixed there. None where nothing can be. */
  face?: number;
  /** How far it lies back behind the outline where nothing else closes its foot. */
  deep?: number;
}

/** Which wall carries on round the end of this one. */
function wallBeyond(town: Town, cell: number, edge: number, other: number, right: boolean): number {
  const { quads } = town.grid;
  const v = quads[cell * 4 + (right ? edge : (edge + 1) % 4)]!;
  for (let k = 0; k < 4; k++) if (quads[other * 4 + k] === v) return right ? (k + 3) % 4 : k;
  return -1;
}

export function front(c: WallCtx): Front {
  const { town, cell, level } = c;
  const { edge } = c.wall;
  const next = town.neighbor(cell, edge);
  const t = tower(town, cell, level);
  const d = t.design!;
  const p = panelAt(town, cell, level, edge);
  const core = isCore(cell, t, edge);
  const same = (l: number) => {
    if (!town.has(cell, l) || town.has(next, l)) return false;
    const o = tower(town, cell, l);
    return o.floors > 0 && o.inset === t.inset;
  };
  const flows = (l: number) => t.zone === 'shaft' && same(l) && tower(town, cell, l).zone === 'shaft' && !screened(d, cell, t.aspects[edge]!, l);
  const breaks = (e: End, right: boolean) => {
    const o = tower(town, e.cell, level);
    if (o.zone !== t.zone || o.design !== d) return true;
    const beyond = wallBeyond(town, cell, edge, e.cell, right);
    return isCore(e.cell, o, beyond) !== core || screened(d, e.cell, o.aspects[beyond] ?? 'side', level);
  };
  const [endL, endR] = [breaks(p.left, false), breaks(p.right, true)];
  const shift = shiftOf(d, level);
  const drafted = planned(c, p, RULES[d.scheme], flows(level + 1), flows(level - 1));
  const runs = (e: End, end: boolean) => !end && !!drafted.rule.across && e.kind === 'straight' && !e.cut;
  return {
    c, t, d, s: d.storeys[t.under]!, k: lookFor(d, cell, level), p, h: c.h, core, shift, late: staffed(shift), lift: refit(d, level), up: t.above > 0 && same(level + 1), down: t.under > 0 && same(level - 1), endL, endR,
    drafted, rhythm: rhythmOf(drafted.rule), openL: runs(p.left, endL), openR: runs(p.right, endR),
  };
}

/** Modules of about `size` metres between two points. */
export const modules = (a: number, b: number, size: number): number => Math.max(1, Math.round((b - a) / size));

const LIT: Record<Shift, number> = { office: 0.94, cleaners: 0.72, desks: 0.56, works: 0.25, dark: 0.04 };
/** Does a light burn behind opening i of this wall at night? */
export const burns = ({ c, shift }: Front, i: number): boolean => hash(c.cell * 4 + c.wall.edge, c.level, i, 708) < LIT[shift];
const POWER: Record<Shift, number> = { office: 1, cleaners: 0.05, desks: 0, works: 0, dark: 0 };

/** Curtain wall with offices behind. Whole 1.5 m modules are stretched to fit, so its mullions fall behind the ribs. */
export function glazing(w: MeshWriter, f: Front, x0: number, y0: number, x1: number, y1: number, z: number, n = modules(x0, x1, 1.5), low = 0.62, color = f.k.glass, on = true): void {
  const { c, k } = f;
  const u = Math.floor(c.frnd(c.wall.edge, 90) * 5) * 1.5 + Math.round(x0 / 1.5) * 1.5;
  const v = c.level * 3.4;
  w.surface(Mat.glass, color, { seed: officeSeed(f.d), wear: 0.25, glow: on ? POWER[f.shift] : 0 }).rect(x0, y0, x1, y1, z, [u, v + low, u + n * 1.5, v + 3.39]);
  frames(w, k, x0, y0, x1, y1, z, n);
}

/** Aluminium frame of a row of panes with a row of lights at their heads. */
export function frames(w: MeshWriter, k: Look, x0: number, y0: number, x1: number, y1: number, z: number, n: number): void {
  w.stream('detail');
  metal(w, k);
  const [t, d] = [0.03, 0.055];
  for (let i = 0; i <= n; i++) {
    const x = Math.min(x1 - t, Math.max(x0 + t, x0 + ((x1 - x0) * i) / n));
    w.box(x - t, y0, z, x + t, y1, z + d, 'ktb');
  }
  w.box(x0, y0, z, x1, y0 + 0.055, z + d, 'klrb').box(x0, y1 - 0.055, z, x1, y1, z + d, 'klrt');
  if (y1 - y0 > 1.5) w.box(x0, y1 - 0.62, z, x1, y1 - 0.575, z + d - 0.01, 'klr');
  w.stream('core');
}

/** What is left of a wall between its solid ends when it is recessed `deep` behind them. */
export const between = ({ p, openL, openR }: Front, deep: number, least?: number): readonly [x0: number, x1: number] => {
  const line = rail(p, -deep);
  const [l, r] = [openL ? line[0]!.x : pierWidth(p.left, deep, least), openR ? line[line.length - 1]!.x : p.w - pierWidth(p.right, deep, least)];
  return r - l > 0.4 ? [l, r] : [p.w / 2, p.w / 2];
};

/** The solid ends of a wall. */
export function piers(w: MeshWriter, f: Front, z: number, deep: number, least?: number): readonly [x0: number, x1: number] {
  const { p, h } = f;
  const [x0, x1] = between(f, deep, least);
  const o = (shut: boolean): PierOptions => ({ y0: 0, y1: h, z, deep, shut });
  if (!f.openL) pier(w, p, false, x0, o(f.endL));
  if (!f.openR) pier(w, p, true, p.w - x1, o(f.endR));
  if (f.d.gesture === 'lines' && f.t.zone === 'shaft' && deep > 0.1) {
    if (!f.openL) glowing(w, f, x0, -deep, z, 1);
    if (!f.openR && f.d.b.rnd(158) < 0.6) glowing(w, f, x1, -deep, z, -1);
  }
  if (f.up) {
    // Joint between two lifts.
    dark(w.stream('detail'));
    if (!f.openL) skin(w, p, h - 0.026, h, z + 0.003, { to: x0 });
    if (!f.openR) skin(w, p, h - 0.026, h, z + 0.003, { from: x1 });
    w.stream('core');
  }
  return [x0, x1];
}

/** Tube in the inner corner of a reveal at x, which it fills with light over the whole height. */
function glowing(w: MeshWriter, { d, h }: Front, x: number, z0: number, z1: number, look: 1 | -1): void {
  const color = white(d);
  const wide = z1 - z0;
  washed(w, Mat.plaster, color, 3, 1, (u, v) => [x + look * 0.006, h * v, look > 0 ? z1 - wide * u : z0 + wide * u], [look, 0, 0], (u) => 0.06 + 0.3 * Math.exp(-(look > 0 ? 1 - u : u) * wide * 3.2), [wide, h]);
  const [a, b] = [x + look * 0.01, x + look * 0.08];
  lit(w, color, 0.6).box(Math.min(a, b), 0, z0 + 0.01, Math.max(a, b), h, z0 + 0.09, 'tbk');
}

/** Service door onto a roof or terrace, in place of the glass of one bay. */
export function roofDoor(w: MeshWriter, f: Front, x0: number, x1: number, z: number, y1 = f.h): void {
  const m = (x0 + x1) / 2;
  const half = Math.min(0.47, (x1 - x0) / 2 - 0.1);
  plane(w, f.k);
  pierced(w, x0, 0, x1, y1, [m - half, 0, m + half, 2.1], z, 0.12);
  w.surface(Mat.metal, 0x4a4e50, { wear: 0.6 }).rect(m - half, 0, m + half, 2.1, z - 0.12);
  doorLight(w, f.c, m, 2.45, z, f.c.rnd(8), 60);
  w.anchor('door', m, 0, Math.max(0.6, z + 0.6));
}

/** Bottom and top beams where a shaft starts or stops against another outline. */
export function lintels(w: MeshWriter, f: Front): void {
  if (f.up) return;
  body(w, f.k);
  belt(w, f.p, f.h - 0.42, f.h, -0.6, 0.37, { left: f.endL, right: f.endR });
}
