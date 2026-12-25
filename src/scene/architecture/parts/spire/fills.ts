import { Mat, type MeshWriter } from '../../../../engine';
import { hash } from '../../../../model';
import { clad } from './clad';
import { cast, COOL, dark, lit, metal, plane } from './look';
import { shown, turn } from './planned';
import { type Fill, fillOf } from './rules';
import { type Bay, burns, frames, type Front, glazing, modules, roofDoor } from './shaft';
import { cheek, louvres, roomDepth, shelf } from './solids';

/** What the plan knows nothing of, in the order it turns up from floor to floor. */
const LATER = ['shutter', 'blocks', 'panes'] as const;
/** One opening as wide as its wall says nothing of it: every floor went its own way. */
const LONE = ['room', 'loggia', 'shutter', 'frost', 'unit', 'blocks', 'louvre'] as const;
/** The same where people are still at work. */
const LONE_LATE = ['glass', 'swap', 'open', 'panes'] as const;

/** Such a wall divided anew in every zone. On each floor one part differs from the rest. */
function parted({ c, s, late }: Front, { o, x0, x1 }: Bay): Bay[] {
  const n = modules(x0, x1, 1.4 + 1.2 * s.v[0]!);
  const at = (i: number) => x0 + ((x1 - x0) * (i + (i % n ? 0.5 * (s.v[4]! - 0.5) : 0))) / n;
  const all: readonly string[] = late ? LONE_LATE : LONE;
  const now = o!.kind === 'void' ? all.indexOf('loggia') : all.indexOf(turn(c, all));
  const odd = Math.floor(hash(c.cell * 4 + c.wall.edge, c.level, 707) * n);
  return Array.from({ length: n }, (_, i) => ({ what: i === odd ? all[(now + 2 + (c.level % 3)) % all.length]! : (all[now] ?? 'loggia'), i, x0: at(i), x1: at(i + 1), y0: 0, y1: 0 }));
}

/** What a wide opening shares its width with. */
const SHARED = ['room', 'louvre', 'panes', 'blocks', 'glass'] as const;

/** Nothing on a tower is wider than two people can lift: a wide opening comes in two parts. */
function halved({ c }: Front, b: Bay): Bay[] {
  if (!b.o || b.x1 - b.x0 < 2.6 || b.what === 'door' || b.what === 'stair') return [b];
  const long = b.o.on.u || b.o.on.d;
  const r = (i: number) => (long ? b.o!.r(104 + i) : hash(c.cell * 4 + c.wall.edge, c.level, b.i, 711 + i));
  const m = b.x0 + (b.x1 - b.x0) * (r(0) < 0.5 ? 0.3 + 0.3 * r(0) : 0.55 + 0.15 * r(0));
  const all: readonly string[] = SHARED.filter((k) => k !== b.what);
  const other = all[Math.floor(r(1) * all.length)]!;
  const [p, q] = r(2) < 0.5 ? [b.what, other] : [other, b.what];
  return [{ ...b, what: p, x1: m }, { ...b, what: q, x0: m }];
}

/** The plan's units between x0 and x1; where it leaves the wall bare, somebody has cut a window since. */
export function units(f: Front, x0: number, x1: number, usual: Fill, least: number): Bay[] {
  const { c, drafted } = f;
  const out: Bay[] = shown({ ...drafted, openings: drafted.openings.filter((o) => !o.z) }, x0, x1, least, (o) => fillOf(o, usual), LATER);
  const [lone] = out;
  if (out.length === 1 && lone!.what !== 'door' && lone!.x1 - lone!.x0 > (lone!.o?.kind === 'stack' ? 0.6 * (x1 - x0) : 3)) return parted(f, lone!);
  if (out.length || x1 - x0 < least + 0.3) return out.flatMap((b) => halved(f, b)).map((b, i) => ({ ...b, i }));
  const r = (i: number) => hash(c.cell * 4 + c.wall.edge, c.level, i, 703);
  const wide = Math.max(least, Math.min(x1 - x0 - 0.2, 1 + 0.8 * r(0)));
  const a = x0 + 0.1 + (x1 - x0 - 0.2 - wide) * r(1);
  return [{ what: turn(c, LATER), i: 0, x0: a, x1: a + wide, y0: 0, y1: 0 }];
}

/**
 * The plan's openings as units side by side from x0 to x1. What parts two of them is a mullion, or a piece of wall where it is
 * wider than `wall`. `stray`: share of its unit by which a mullion may miss the ones above and below.
 */
export function tiles(f: Front, [x0, x1]: readonly [number, number], y0: number, y1: number, { usual = 'glass', wall = 0.55, stray = 0 }: { usual?: Fill; wall?: number; stray?: number } = {}): Bay[] {
  if (x1 - x0 < 0.4) return [];
  const out: Bay[] = [];
  const add = (b: Omit<Bay, 'i' | 'y0' | 'y1'>) => out.push({ ...b, i: out.length, y0: b.what === 'door' ? 0 : y0, y1 });
  const list = units(f, x0, x1, usual, 0.25);
  let at = x0;
  list.forEach((b, i) => {
    const next = list[i + 1]?.x0;
    const start = b.x0 - at > wall ? b.x0 : at;
    if (start > at) add({ what: 'solid', x0: at, x1: start });
    const miss = next === undefined ? 0 : (hash(f.c.cell * 4 + f.c.wall.edge, f.c.level, i, 706) - 0.5) * stray * Math.min(b.x1 - b.x0, list[i + 1]!.x1 - next);
    const end = (next ?? x1) - b.x1 > wall ? b.x1 : next === undefined ? x1 : (b.x1 + next) / 2 + miss;
    add({ ...b, x0: start, x1: end });
    at = end;
  });
  if (x1 > at) add({ what: 'solid', x0: at, x1 });
  return out;
}

/** Bay lines of a row. */
export const cuts = (bays: readonly Bay[]): number[] => bays.slice(1).map((b) => b.x0);

/** What the next tenant's builders leave as it was. */
const KEPT: readonly string[] = ['door', 'louvre', 'panel', 'solid', 'blind', 'stair', 'loggia'];

/** Office glass, a blind let down here and there. */
function office(w: MeshWriter, f: Front, { i, x0, y0, x1, y1 }: Bay, z: number, n: number, color?: number): void {
  const on = burns(f, i);
  glazing(w, f, x0, y0, x1, y1, z, n, 0.64, color, on);
  if (!on || !f.late || y1 - y0 < 1) return;
  const r = (j: number) => hash(f.c.cell * 4 + f.c.wall.edge, f.c.level, i * 8 + j, 709);
  for (let j = 0; j < n; j++) {
    if (r(j) > 0.3) continue;
    const [a, b, foot] = [x0 + ((x1 - x0) * j) / n + 0.035, x0 + ((x1 - x0) * (j + 1)) / n - 0.035, y1 - (y1 - y0) * (0.25 + 1.5 * r(j))];
    lit(w, 0xcdbf9e, 0.05 + 0.1 * r(j)).rect(a, foot, b, y1 - 0.05, z + 0.012);
    dark(w).rect(a, foot - 0.03, b, foot, z + 0.014);
  }
}

/** Draw what stands in an opening at depth z. */
export function infill(w: MeshWriter, f: Front, { what, i, x0, y0, x1, y1 }: Bay, z: number): void {
  const { c, k } = f;
  const seed = hash(c.cell * 4 + c.wall.edge, c.level, i, 702);
  // No floor has the panes of the next.
  const n = modules(x0, x1, 1.05 + 1.1 * f.d.b.rnd(1550 + c.level));
  const m = (x0 + x1) / 2;
  const on = burns(f, i);
  if (f.shift === 'works' && !KEPT.includes(what)) {
    // Sheeted against the rain, a work light behind some.
    w.surface(Mat.glassFrosted, 0xb0ab98, { seed, glow: on ? 0.3 : 0, wear: 0.9 }).rect(x0, y0, x1, y1, z, [0, 0, 1, 1]);
    w.surface(Mat.planks, 0x8a7a62, { wear: 0.8 });
    for (const t of [0.12, 0.62]) w.box(x0, y0 + (y1 - y0) * (t + 0.2 * seed), z, x1, y0 + (y1 - y0) * (t + 0.2 * seed) + 0.1, z + 0.03, 'klr');
    return;
  }
  switch (what) {
    case 'door':
      roofDoor(w, f, x0, x1, z + 0.12, y1);
      return;
    case 'room':
    case 'frost':
      if (f.late && what === 'room') break;
      w.surface(what === 'room' ? Mat.window : Mat.glassFrosted, seed < 0.4 ? k.metal : 0x8b8f90, { seed: on ? seed : seed * 0.5, glow: on ? 0.1 : 0, wear: 0.4 + 0.4 * seed }).rect(x0, y0, x1, y1, z, [0, 0, 1, 1]);
      frames(w, k, x0, y0, x1, y1, z, 1);
      return;
    case 'swap':
      office(w, f, { what, i, x0, y0, x1, y1 }, z, n, seed < 0.5 ? 0x4c6a66 : 0x6a5a40);
      // A thicker frame than the ones beside it.
      w.stream('detail').surface(Mat.galvanised, 0x9a9d9e, { wear: 0.5 });
      w.box(x0, y0, z + 0.05, x0 + 0.08, y1, z + 0.075, 'ktb').box(x1 - 0.08, y0, z + 0.05, x1, y1, z + 0.075, 'ktb').box(x0, y0, z + 0.05, x1, y0 + 0.09, z + 0.075, 'klr');
      w.stream('core');
      return;
    case 'panel':
    case 'louvre': {
      const solid = what === 'panel';
      if (solid) w.surface(Mat.metal, seed < 0.5 ? 0x7d8182 : 0x6a675f, { wear: 0.6 + 0.3 * seed }).rect(x0, y0, x1, y1, z + 0.02);
      else (seed > 0.68 ? lit(w, seed > 0.86 ? 0xffb060 : COOL, 0.12) : dark(w)).rect(x0, y0, x1, y1, z);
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
      const guard = (seed * 7.3) % 1;
      const top = Math.max(y0 + 0.5, 1.08);
      if (guard < 0.35) {
        w.stream('detail').surface(Mat.steel, 0x8f9496, { wear: 0.6 });
        for (let y = Math.max(y0 + 0.12, 0.62); y < 1.12; y += 0.16) w.box(x0, y, z - 0.09, x1, y + 0.028, z - 0.062, 'lr');
        w.stream('core');
      } else if (guard < 0.6) {
        cast(w, k.body, k.color, seed).box(x0, y0, z - 0.14, x1, top - 0.1 + 0.2 * seed, z - 0.03, 'lrb');
      } else if (guard < 0.78) {
        w.surface(Mat.glassFrosted, 0x76827f, { seed, wear: 0.5 }).rect(x0 + 0.03, y0 + 0.08, x1 - 0.03, top, z - 0.07);
        metal(w, k).box(x0, top, z - 0.1, x1, top + 0.04, z - 0.04, 'klr');
      } else {
        // Glazed in by whoever has it now.
        const part = modules(x0, x1, 0.8);
        cast(w, Mat.metal, k.metal, seed, 0.4).box(x0, y0, z - 0.12, x1, top, z - 0.06, 'klrb');
        for (let j = 0; j < part; j++) {
          const [a, b, q] = [x0 + ((x1 - x0) * j) / part, x0 + ((x1 - x0) * (j + 1)) / part, (seed * (11 + j * 5)) % 1];
          if (q < 0.75) w.surface(q < 0.4 ? Mat.window : Mat.glassFrosted, 0x5a6060, { seed: q, wear: 0.6 }).rect(a, top, b, y1, z - 0.09, [0, 0, 1, 1]);
        }
        frames(w, k, x0, top, x1, y1, z - 0.09, part);
        return;
      }
      if (seed < 0.28) {
        // A roller blind, never quite level.
        const foot = y1 - (y1 - y0) * (0.25 + 1.2 * seed);
        w.surface(Mat.fabric, seed < 0.14 ? 0x8c8674 : 0x5f6a68, { wear: 0.8, seed }).quad([x0 + 0.04, foot + 0.05, z - 0.12], [x1 - 0.04, foot, z - 0.12], [x1 - 0.04, y1, z - 0.12], [x0 + 0.04, y1, z - 0.12]);
      } else if (seed < 0.55) {
        // A slatted leaf slid before half of it.
        const [a, b] = seed < 0.42 ? [x0 + 0.03, m + 0.1] : [m - 0.1, x1 - 0.03];
        dark(w).rect(a, y0 + 0.04, b, y1 - 0.04, z - 0.135);
        metal(w, k);
        louvres(w, a, b, y0 + 0.04, y1 - 0.04, z - 0.02, 0.13);
      }
      if (seed > 0.72) lit(w, seed < 0.86 ? 0xffd2a0 : COOL, 0.6).cylinder(m, y1 - 0.06, (z + back) / 2, y1, 0.11, 0.11, 10, 'both');
      return;
    }
    case 'stair': {
      // Flights show against the light: one up, one back.
      const color = f.d.b.rnd(155) < 0.6 ? COOL : 0xffc98a;
      w.surface(Mat.glassFrosted, color, { seed: f.d.b.rnd(156), glow: 0.1 + 0.1 * f.d.b.rnd(157), wear: 0.3 }).rect(x0, y0, x1, y1, z, [0, 0, 1, 1]);
      const y = (y0 + y1) / 2;
      dark(w).quad([x0, y - 0.1, z + 0.012], [x1, y1 - 0.12, z + 0.012], [x1, y1 + 0.02, z + 0.012], [x0, y + 0.04, z + 0.012]);
      frames(w, k, x0, y0, x1, y1, z, modules(x0, x1, 0.9));
      return;
    }
    case 'shutter': {
      const foot = y0 + (y1 - y0) * (0.15 + 0.6 * seed);
      glazing(w, f, x0, y0, x1, y1, z, n, 0.62, k.glass, on);
      w.surface(Mat.corrugated, seed < 0.5 ? 0x8a8e90 : 0x6d6a60, { wear: 0.7 }).rect(x0 + 0.05, foot, x1 - 0.05, y1 - 0.24, z + 0.09);
      metal(w, k).box(x0, y0, z, x0 + 0.06, y1, z + 0.13, 'ktb').box(x1 - 0.06, y0, z, x1, y1, z + 0.13, 'ktb').box(x0, y1 - 0.24, z, x1, y1, z + 0.24, 'k').box(x0 + 0.05, foot - 0.05, z + 0.06, x1 - 0.05, foot, z + 0.11, 'klr');
      return;
    }
    case 'blocks': {
      // Laid in panels between steel tees, a few lights set into them.
      w.surface(Mat.glassFrosted, 0x7f9492, { seed: on ? seed : seed * 0.5, glow: on ? 0.1 : 0, wear: 0.5 }).rect(x0, y0, x1, y1, z + 0.06, [0, 0, 1, 1]);
      metal(w, k);
      const [u, v] = [modules(x0, x1, 0.42), modules(y0, y1, 0.42)];
      w.stream('detail');
      for (let j = 0; j <= u; j++) w.box(x0 + ((x1 - x0) * j) / u - 0.013, y0, z, x0 + ((x1 - x0) * j) / u + 0.013, y1, z + 0.085, 'ktb');
      for (let j = 0; j <= v; j++) w.box(x0, y0 + ((y1 - y0) * j) / v - 0.013, z, x1, y0 + ((y1 - y0) * j) / v + 0.013, z + 0.08, 'klr');
      w.stream('core');
      return;
    }
    case 'panes': {
      w.surface(Mat.window, k.metal, { seed: on ? seed : seed * 0.5, glow: on ? 0.1 : 0, wear: 0.7 }).rect(x0, y0, x1, y1, z, [0, 0, 1, 1]);
      w.stream('detail').surface(Mat.metal, seed < 0.5 ? 0x39433f : 0x5a3b30, { wear: 0.7 });
      const [u, v] = [modules(x0, x1, 0.55), modules(y0, y1, 0.7)];
      for (let j = 0; j <= u; j++) w.box(x0 + ((x1 - x0) * j) / u - 0.018, y0, z, x0 + ((x1 - x0) * j) / u + 0.018, y1, z + 0.05, 'ktb');
      for (let j = 0; j <= v; j++) w.box(x0, y0 + ((y1 - y0) * j) / v - 0.018, z, x1, y0 + ((y1 - y0) * j) / v + 0.018, z + 0.045, 'klr');
      w.stream('core');
      return;
    }
    case 'blind':
      cast(w, Mat.metal, k.metal, seed, 0.3).box(x0 + 0.01, y0, z, x1 - 0.01, y1, z + 0.12, 'tbk');
      return;
    case 'solid':
      clad(w, f, [x0, y0, x1, y1], z + 0.06, seed);
      return;
  }
  if (f.shift === 'desks' && on) {
    // A lamp on somebody's desk, curtains and blinds as they left them.
    w.surface(Mat.window, k.metal, { seed, glow: 0.12, wear: 0.5 }).rect(x0, y0, x1, y1, z, [0, 0, 1, 1]);
    frames(w, k, x0, y0, x1, y1, z, n);
  } else office(w, f, { what, i, x0, y0, x1, y1 }, z, n);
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
