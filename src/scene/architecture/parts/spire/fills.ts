import { Mat, type MeshWriter } from '../../../../engine';
import { hash } from '../../../../model';
import { type Choices, choose, spanOf } from '../common/variety';
import { wallRnd } from './design';
import { COOL, dark, lit, metal, plane } from './look';
import { type Bay, frames, type Front, glazing, modules, roofDoor } from './shaft';
import { cheek, louvres, roomDepth, shelf } from './solids';

/**
 * What sixty years of tenants have put into an opening. glass: as built. room: let on its own, with curtains. frost: film on
 * the panes. open: a light tilted out. swap: panes replaced with what was in stock. panel: sheet metal with a grille.
 * louvre: a plant room. unit: half a panel and a cooler. solid: concrete. loggia: panes taken out, the room given to the wind.
 */
export type Fill = 'glass' | 'room' | 'frost' | 'open' | 'swap' | 'panel' | 'louvre' | 'unit' | 'solid' | 'loggia' | 'door';

/** What one column of openings has become over several floors: a shaft, a stack of loggias, wash rooms. */
const STACKS: Choices<Fill> = [['loggia', 0.36], ['solid', 0.26], ['louvre', 0.16], ['frost', 0.12], ['unit', 0.1]];

/** The one opening per storey that is sure to have changed: no way comes back within seven floors. */
const TURN_KEPT: readonly Fill[] = ['room', 'frost', 'louvre', 'open', 'swap', 'glass', 'panel'];
const TURN_LET: readonly Fill[] = ['unit', 'room', 'panel', 'swap', 'louvre', 'frost', 'open'];
type Odds = readonly (readonly [Fill, number])[];
const KEPT: Odds = [['glass', 0.6], ['room', 0.14], ['frost', 0.1], ['open', 0.07], ['swap', 0.05], ['louvre', 0.04]];
const LET: Odds = [['glass', 0.4], ['room', 0.16], ['frost', 0.1], ['open', 0.08], ['swap', 0.09], ['panel', 0.07], ['louvre', 0.04], ['unit', 0.06]];
/** Flats: curtains, not blinds. */
const HOMES: Odds = [['room', 0.52], ['glass', 0.14], ['frost', 0.1], ['swap', 0.08], ['open', 0.06], ['panel', 0.05], ['unit', 0.05]];
/** Nobody was meant to look at the back. */
const REAR: Odds = [['solid', 0.36], ['glass', 0.24], ['room', 0.12], ['frost', 0.1], ['panel', 0.07], ['louvre', 0.05], ['unit', 0.06]];

function pick(odds: Odds, r: number): Fill {
  for (const [kind, p] of odds) if ((r -= p) < 0) return kind;
  return 'glass';
}

function drawn(f: Front, level: number, n: number): Fill[] {
  const { c, d } = f;
  const { edge } = c.wall;
  const kept = d.care > 0.45;
  const odds = d.b.aspects[edge] === 'rear' ? REAR : d.scheme === 'terrace' ? HOMES : kept ? KEPT : LET;
  const base = Math.floor(wallRnd(c.cell, edge, 1) * 49);
  const out = Array.from({ length: n }, (_, i) => pick(odds, wallRnd(c.cell, edge, 2 + i, level)));
  const stack = n > 2 ? spanOf(d.b, level, 20000 + c.cell * 4 + edge, d.b.aspects[edge] === 'front' ? 0.34 : 0.5, 2, 6) : null;
  const own = stack ? Math.floor(wallRnd(c.cell, edge, 90, stack.index) * n) : -1;
  if (stack) out[own] = choose(STACKS, wallRnd(c.cell, edge, 91, stack.index), d.scheme === 'terrace' && 'loggia');
  // Slides along the wall by a third of it, so that no column of odd bays forms.
  const at = (base + level * Math.max(1, Math.round(n * 0.38))) % n;
  out[at === own ? (at + 1) % n : at] = (kept ? TURN_KEPT : TURN_LET)[(base + level * 3) % 7]!;
  return out;
}

/** Fillings of the n openings of this wall, from left to right; never those of the storey below. */
export function fills(f: Front, n: number): Fill[] {
  if (n < 1) return [];
  const { level, door } = f.c;
  const out = drawn(f, level, n);
  if (drawn(f, level - 1, n).join() === out.join()) out[0] = out[0] === 'frost' ? 'swap' : 'frost';
  if (door) out[n >> 1] = 'door';
  return out;
}

/** The same openings side by side between given lines. */
export const row = (f: Front, at: readonly number[], y0: number, y1: number): Bay[] =>
  fills(f, at.length - 1).map((what, i) => ({ what, i, x0: at[i]!, x1: at[i + 1]!, y0: what === 'door' ? 0 : y0, y1 }));

/** Bay lines of a row. */
export const cuts = (bays: readonly Bay[]): number[] => bays.slice(1).map((b) => b.x0);

/** Bay lines between two points, no two bays quite of one width. Rhythms: even, wide and narrow in turn, broad. */
export function lines(f: Front, [x0, x1]: readonly [number, number], size: number, rhythm: number): number[] {
  if (x1 - x0 < 0.4) return [x0];
  const { c, s } = f;
  const beat = rhythm === 1 ? [1.2 + 0.5 * s.v[0]!, 0.55 + 0.3 * s.v[0]!] : [rhythm ? 1.6 + 0.5 * s.v[0]! : 0.9 + 0.25 * s.v[0]!];
  const at = [0];
  while (at[at.length - 1]! < (x1 - x0) / size - 0.5 || at.length < 2) {
    const i = at.length - 1;
    at.push(at[i]! + beat[i % beat.length]! * (0.86 + 0.28 * wallRnd(c.cell, c.wall.edge, 70 + i, s.zone)));
  }
  const k = (x1 - x0) / at[at.length - 1]!;
  return at.map((q) => x0 + q * k);
}

/** Draw what stands in an opening at depth z. */
export function infill(w: MeshWriter, f: Front, { what, i, x0, y0, x1, y1 }: Bay, z: number): void {
  const { c, k } = f;
  const seed = hash(c.cell * 4 + c.wall.edge, c.level, i, 702);
  const n = modules(x0, x1, 1.5);
  const m = (x0 + x1) / 2;
  switch (what) {
    case 'door':
      roofDoor(w, f, x0, x1, z + 0.12, y1);
      return;
    case 'room':
    case 'frost':
      w.surface(what === 'room' ? Mat.window : Mat.glassFrosted, seed < 0.4 ? k.metal : 0x8b8f90, { seed, wear: 0.4 + 0.4 * seed }).rect(x0, y0, x1, y1, z, [0, 0, 1, 1]);
      frames(w, k, x0, y0, x1, y1, z, 1);
      return;
    case 'swap':
      glazing(w, f, x0, y0, x1, y1, z, n, 0.64, seed < 0.5 ? 0x4c6a66 : 0x6a5a40);
      // A thicker frame than the ones beside it.
      w.stream('detail').surface(Mat.galvanised, 0x9a9d9e, { wear: 0.5 });
      w.box(x0, y0, z + 0.05, x0 + 0.08, y1, z + 0.075, 'ktb').box(x1 - 0.08, y0, z + 0.05, x1, y1, z + 0.075, 'ktb').box(x0, y0, z + 0.05, x1, y0 + 0.09, z + 0.075, 'klr');
      w.stream('core');
      return;
    case 'panel':
    case 'louvre': {
      const solid = what === 'panel';
      if (solid) w.surface(Mat.metal, seed < 0.5 ? 0x7d8182 : 0x6a675f, { wear: 0.6 + 0.3 * seed }).rect(x0, y0, x1, y1, z + 0.02);
      else dark(w).rect(x0, y0, x1, y1, z);
      metal(w, k);
      w.box(x0, y0, z, x0 + 0.05, y1, z + 0.09, 'ktb').box(x1 - 0.05, y0, z, x1, y1, z + 0.09, 'ktb').box(x0, y1 - 0.05, z, x1, y1, z + 0.09, 'klrt').box(x0, y0, z, x1, y0 + 0.05, z + 0.09, 'klrb');
      if (!solid) louvres(w, x0 + 0.05, x1 - 0.05, y0 + 0.06, y1 - 0.06, z + 0.1, 0.17);
      else if (x1 - x0 > 0.8 && y1 - y0 > 1) {
        w.stream('detail').box(m - 0.012, y0 + 0.05, z + 0.02, m + 0.012, y1 - 0.05, z + 0.035, 'ktb').stream('core');
        w.prop(seed < 0.3 ? 'vent_fan' : 'vent_grille', m + (x1 - x0) * 0.22, y1 - 0.45, z + 0.02, { wear: 0.7 });
      }
      w.decal('leak', x0, y0 - 0.55, x1, y0 + 0.35, z + 0.1, { seed, opacity: 0.6 });
      return;
    }
    case 'unit': {
      const mid = y0 + Math.min(1.05, (y1 - y0) * 0.45);
      w.surface(Mat.metal, 0x8a8c88, { wear: 0.8 }).rect(x0, y0, x1, mid, z + 0.03);
      metal(w, k).box(x0, mid, z, x1, mid + 0.06, z + 0.08, 'klr');
      if (x1 - x0 > 0.9 && y1 - y0 > 1.5) w.prop(seed < 0.5 ? 'ac_unit' : 'ac_unit_rusty', m, y0 + 0.5, z + 0.03, { seed, wear: 0.7 });
      infill(w, f, { what: seed < 0.6 ? 'room' : 'glass', i: i + 31, x0, y0: mid + 0.06, x1, y1 }, z);
      return;
    }
    case 'loggia': {
      const back = z - Math.min(1.2, roomDepth(c, -z) * 0.6);
      plane(w, k);
      cheek(w, x0, y0, y1, back, z, 1);
      cheek(w, x1, y0, y1, back, z, -1);
      shelf(w, x0, x1, y1, back, z, false);
      shelf(w, x0, x1, y0, back, z, true);
      infill(w, f, { what: seed < 0.6 ? 'room' : 'glass', i: i + 17, x0, y0, x1, y1 }, back);
      w.stream('detail').surface(Mat.steel, 0x8f9496, { wear: 0.6 });
      for (let y = Math.max(y0 + 0.12, 0.62); y < 1.12; y += 0.16) w.box(x0, y, z - 0.09, x1, y + 0.028, z - 0.062, 'lr');
      w.stream('core');
      if (seed > 0.72) lit(w, seed < 0.86 ? 0xffd2a0 : COOL, 0.6).cylinder(m, y1 - 0.06, (z + back) / 2, y1, 0.11, 0.11, 10, 'both');
      return;
    }
    case 'solid':
      plane(w, k).rect(x0, y0, x1, y1, z + 0.06);
      return;
  }
  glazing(w, f, x0, y0, x1, y1, z, n, 0.64);
  if (what === 'open' && y1 - y0 > 1.3) {
    const s = (x1 - x0) / n;
    const a = x0 + s * Math.floor(seed * n) + 0.03;
    const [lo, hi, out] = [y1 - 0.6, y1 - 0.07, 0.2];
    const b = a + s - 0.06;
    w.stream('detail');
    dark(w).rect(a, lo, b, hi, z + 0.004);
    metal(w, k);
    for (const x of [a, b - 0.04]) w.quad([x, lo, z + out], [x + 0.04, lo, z + out], [x + 0.04, hi, z + 0.06], [x, hi, z + 0.06]);
    w.box(a, lo - 0.03, z + out - 0.03, b, lo + 0.03, z + out + 0.01, '');
    w.surface(Mat.glass, k.glass, { seed, wear: 0.4 }).quad([a, lo, z + out - 0.01], [b, lo, z + out - 0.01], [b, hi, z + 0.05], [a, hi, z + 0.05], [0, 0.7, 1.4, 1.2]);
    w.stream('core');
  }
}
