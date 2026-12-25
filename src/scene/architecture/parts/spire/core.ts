import { Mat, type MeshWriter } from '../../../../engine';
import { hash } from '../../../../model';
import { fit, fitting } from './additions';
import { clad } from './clad';
import type { Spine, Storey } from './design';
import { infill, units } from './fills';
import { body, cast, COOL, dark, lit, metal, plane } from './look';
import { sweep } from './outline';
import type { Bay, Family, Front } from './shaft';
import { bar, belt, boss, cheek, louvres, rib, shelf, washed } from './solids';

const WARM = 0xffc98e;
const AMBER = 0xffa64a;
const DEEP = 0.85;

/** Its stair is lit all night. */
const manned = ({ d }: Front): boolean => d.gesture === 'stairs' || d.b.rnd(102) < 0.6;

/** Usual width of the strip. */
const WIDE: Record<Spine, number> = { flights: 1.5, decks: 2.1, lights: 1.9, blocks: 1, slots: 1.5, lift: 1.7, shaft: 1.2, bare: 0 };
/** What a zone may have instead. A lift shaft vanishes behind the wall. */
const OTHERS: Record<Spine, readonly Spine[]> = {
  flights: ['lights', 'slots', 'bare'], decks: ['slots', 'bare', 'lights'], lights: ['blocks', 'decks', 'bare'], blocks: ['slots', 'shaft', 'bare'],
  slots: ['lights', 'blocks', 'bare'], lift: ['bare'], shaft: ['slots', 'bare', 'blocks'], bare: ['slots'],
};
function spineOf({ d }: Front, { zone }: Storey): Spine {
  const own = d.spine ?? 'bare';
  if (d.b.rnd(1940 + zone) < (own === 'lift' ? 0.85 : d.gesture === 'stairs' ? 0.7 : 0.5)) return own;
  const others = OTHERS[own];
  return others[Math.floor(d.b.rnd(1960 + zone) * others.length)]!;
}
/** Does the strip look alike on the next floor up, or down? */
const runsOn = (f: Front, by: 1 | -1): boolean => {
  const next = f.d.storeys[f.t.under + by];
  return (by > 0 ? f.up : f.down) && !!next && spineOf(f, next) === spineOf(f, f.s);
};

/** Rooms behind the rest of the wall, in a share of the zones. They count from 10. */
function rooms(f: Front, x0: number, x1: number, share: number): Bay[] {
  const { v, zone } = f.s;
  if (x1 - x0 < 1.3 || f.d.b.rnd(1980 + zone) >= share) return [];
  const y0 = Math.max(0.5, Math.min(1.7, 0.8 + 0.5 * v[1]! + f.lift));
  return units(f, x0, x1, 'room', 0.7).filter((o) => o.what !== 'door').map((o, i): Bay => ({ ...o, i: 10 + i, x0: o.x0 + 0.12 + 0.2 * v[2]!, x1: o.x1 - 0.12 - 0.2 * v[3]!, y0, y1: 2.5 + 0.3 * v[0]! }));
}
/** Else something small. These count from 30. */
const small = (f: Front, x0: number, x1: number, n: number): Bay[] => fitting(f, x0, x1, n).map((o) => ({ ...o, i: 30 + o.i }));

/** Stair or lift core: a closed wall with a strip of some kind in it. */
export const core: Family = {
  plan(f) {
    const { p, c, d, h } = f;
    const kind = spineOf(f, f.s);
    const [l, r] = [p.left.cut + 0.3, p.w - p.right.cut - 0.3];
    if (kind === 'bare') {
      const flats = rooms(f, l, r, 0.85);
      return flats.length ? flats : small(f, l, r, 2);
    }
    const wide = Math.min(WIDE[kind] * (0.75 + 0.6 * d.b.rnd(1942)), p.w * 0.42);
    const q = hash(c.cell, 1, 604);
    const m = p.w * (q < 0.5 ? 0.27 + 0.2 * q : 0.53 + 0.2 * q);
    // One storey in a while is dark.
    const dim = manned(f) && hash(c.cell, c.level, 605) >= 0.14 ? '' : 'dark ';
    const [x0, x1] = [m - wide / 2, m + wide / 2];
    const [from, to] = x0 - l > r - x1 ? [l, x0 - 0.2] : [x1 + 0.2, r];
    const flats = rooms(f, from, to, 0.55);
    const beside = flats.length ? flats : small(f, from, to, 1);
    if (kind === 'lights') {
      const size = Math.min(0.6, wide / 3 - 0.06);
      const turn = c.level % 2;
      return [...[0, 1, 2].map((i): Bay => {
        const x = x0 + ((wide - size) * (turn ? 2 - i : i)) / 2;
        const y = 0.3 + ((h - size - 0.45) * i) / 2;
        return { what: `${dim}light`, i, x0: x, x1: x + size, y0: y, y1: y + size };
      }), ...beside];
    }
    if (kind === 'slots') {
      const n = 2 + Math.floor(3 * d.b.rnd(1943));
      const s = 0.17 + 0.12 * d.b.rnd(1944);
      return [...Array.from({ length: n }, (_, i): Bay => {
        const high = h * (0.4 + 0.42 * hash(c.cell, c.level, i, 611));
        const x = x0 + ((wide - s) * i) / (n - 1);
        const y = (i + c.level) % 2 ? 0.22 : h - high - 0.22;
        return { what: `${dim}slit`, i, x0: x, x1: x + s, y0: y, y1: y + high };
      }), ...beside];
    }
    const strip = { what: `${dim}${kind}`, i: 0, x0, x1, y0: 0, y1: h };
    if (flats.length || kind !== 'flights') return [strip, ...beside];
    // One light of the six was broken and boarded up, on some floors.
    const at = (Math.floor(hash(c.cell, 2, 604) * 7) + c.level * 3) % 7;
    const [x, y] = [x0 + (wide / 2) * (at % 2), (h / 3) * (at >> 1)];
    return at < 6 ? [strip, { what: 'board', i: 1, x0: x, x1: x + wide / 2, y0: y, y1: y + h / 3 }] : [strip, ...beside];
  },
  draw: coreWall,
};

function coreWall(w: MeshWriter, f: Front, bays: readonly Bay[]): void {
  const { k, h, p, d, c } = f;
  const r = (i: number) => hash(c.cell, i, 604);
  const kind = spineOf(f, f.s);
  const own = bays.filter((o) => o.i < 10);
  const flats = bays.filter((o) => o.i >= 10 && o.i < 30);
  const strip = kind === 'bare' || kind === 'lights' || kind === 'slots' ? undefined : own[0]!;
  const on = !!own[0] && !own[0].what.startsWith('dark');
  const color = r(4) < 0.4 ? 0xe2f2d8 : r(4) < 0.7 ? COOL : WARM;
  const power = on ? (d.gesture === 'stairs' ? 0.26 : 0.17) : manned(f) ? 0.05 : 0;
  body(w, k);
  const [l, q] = [Math.min((strip?.x0 ?? p.w / 2) - 0.1, p.left.cut + 0.35), Math.max((strip?.x1 ?? p.w / 2) + 0.1, p.w - p.right.cut - 0.35)];
  sweep(w, p, [[0, 0], [h - 0.012, 0]], { to: l });
  sweep(w, p, [[0, 0], [h - 0.012, 0]], { from: q });
  if (f.endL) sweep(w, p, [[0, -0.5], [0, 0], [h, 0], [h, -0.5]], { to: 0.01, left: true });
  if (strip) {
    const { x0: a, x1: b } = strip;
    clad(w, f, [l, 0, a - 0.14, h], 0, r(2) + c.level * 0.013, flats);
    clad(w, f, [b + 0.14, 0, q, h], 0, r(3) + c.level * 0.017, flats);
    // Raised jambs.
    body(w, k);
    rib(w, a - 0.14, a, 0, h, -0.05, 0.12, 0.02);
    rib(w, b, b + 0.14, 0, h, -0.05, 0.12, 0.02);
    const deep = kind === 'blocks' ? 0.12 : kind === 'shaft' ? 0.35 : DEEP;
    if (kind === 'blocks') blocks(w, f, a, b, color, power);
    else {
      cheek(w, a, 0, h, -deep, 0, 1);
      cheek(w, b, 0, h, -deep, 0, -1);
      if (kind === 'shaft') shaft(w, f, a, b, deep, on);
      else if (kind === 'lift') lift(w, f, a, b, color, power);
      else {
        if (power) washed(w, Mat.plaster, color, 3, 6, (u, v) => [a + (b - a) * u, h * v, -deep], [0, 0, 1], (u, v) => power * (0.45 + 0.75 * Math.exp(-((v - 0.86) ** 2) * 14) + 0.3 * Math.exp(-((v - 0.38) ** 2) * 20)) * (1 - 0.25 * Math.abs(u - 0.5)), [b - a, h]);
        else w.surface(Mat.plaster, 0x4a4c4c, { wear: 0.7 }).rect(a, 0, b, h, -deep);
        if (kind === 'decks') decks(w, f, a, b);
        else flights(w, f, a, b);
      }
    }
    body(w, k);
    if (!runsOn(f, 1)) shelf(w, a, b, h, -deep, 0, false);
    if (!runsOn(f, -1)) shelf(w, a, b, 0, -deep, 0, true);
    if (on && kind !== 'shaft' && f.t.under % 3 === 0) w.light('rect', (a + b) / 2, h / 2, 0.14, { color, power: 190, w: b - a, h, shadow: 0.7 });
  } else {
    clad(w, f, [l, 0, q, h], 0, hash(c.cell, c.level, 610), [...own, ...flats]);
    for (const o of own) {
      recess(w, f, o);
      if (power) lit(w, color, power).rect(o.x0, o.y0, o.x1, o.y1, -0.3);
      else w.surface(Mat.glassFrosted, 0x3a4244, { seed: o.x0 % 1, wear: 0.6 }).rect(o.x0, o.y0, o.x1, o.y1, -0.3);
      const [x, y] = [(o.x0 + o.x1) / 2, (o.y0 + o.y1) / 2];
      metal(w.stream('detail'), k);
      if (kind === 'lights') w.box(x - 0.015, o.y0, -0.3, x + 0.015, o.y1, -0.26, 'ktb');
      else w.box(o.x0, y - 0.015, -0.3, o.x1, y + 0.015, -0.26, 'klr');
      w.stream('core');
    }
  }
  if (!runsOn(f, 1)) {
    body(w, k);
    belt(w, p, h - 0.24, h, -0.3, 0.14, { left: f.endL, right: f.endR });
  }
  for (const o of flats) {
    recess(w, f, o);
    infill(w, f, o, -0.3);
  }
  for (const o of bays) {
    if (o.what === 'board') w.surface(Mat.planks, 0x8a7a62, { wear: 0.8 }).rect(o.x0 + 0.05, o.y0 + 0.05, o.x1 - 0.05, o.y1, -0.115);
    else if (o.i >= 30) fit(w, f, o, 0);
  }
  const e = hash(c.cell, c.level, 606);
  if (e < 0.55 && k.skin === 'cast') {
    const at = Math.min(p.w - 0.8 - e, (strip?.x1 ?? p.w * e) + 0.2);
    w.decal('leak', at, h * 0.1, at + 0.6 + e, h, 0.01, { seed: e, opacity: 0.8 });
  }
}

/** One sloping slab between x = a and b, from height ya to yb. */
function flight(w: MeshWriter, a: number, b: number, ya: number, yb: number, z0: number, z1: number): void {
  const t = 0.24;
  w.quad([a, ya - t, z1], [b, yb - t, z1], [b, yb, z1], [a, ya, z1]);
  w.quad([a, ya, z1], [b, yb, z1], [b, yb, z0], [a, ya, z0]);
  w.quad([a, ya - t, z0], [b, yb - t, z0], [b, yb - t, z1], [a, ya - t, z1]);
}

/** Two flights standing dark against their light, steel sashes in front. */
function flights(w: MeshWriter, { k, h }: Front, a: number, b: number): void {
  plane(w, k);
  flight(w, a, b, 0.12, h / 2, -0.45, -0.22);
  flight(w, a, b, h + 0.12, h / 2 + 0.12, -0.8, -0.5);
  w.stream('detail').surface(Mat.steel, 0x9aa0a4, { wear: 0.5 });
  w.tube([[a, 1.05, -0.2], [b, h / 2 + 0.95, -0.2]], 0.022, 5);
  metal(w, k);
  for (const x of [a + 0.03, (a + b) / 2, b - 0.03]) w.box(x - 0.022, 0, -0.16, x + 0.022, h, -0.1, 'ktb');
  for (const y of [0.02, h * 0.34, h * 0.67]) w.box(a, y, -0.16, b, y + 0.045, -0.1, 'klr');
  w.stream('holo').surface(Mat.glass, 0x0c1012, { glow: 0 }).rect(a, 0, b, h, -0.13).stream('core');
}

/** Landings in the open air: a solid edge on every half storey, one of them reaching out. */
function decks(w: MeshWriter, { k, h, c }: Front, a: number, b: number): void {
  plane(w, k);
  flight(w, a, b, h + 0.12, h / 2 + 0.12, -0.8, -0.5);
  for (const j of [0, 1]) {
    const e = hash(c.cell, c.level * 2 + j, 608);
    const [y0, y1, z] = [(j * h) / 2 - 0.12, (j * h) / 2 + 0.7 + 0.35 * e, j === c.level % 2 ? 0.42 : 0.1];
    const [x0, x1] = j === c.level % 2 ? [a - 0.12, b + 0.12] : [a, b];
    if ((e * 7.1) % 1 < 0.35) {
      // Slab and rails only.
      cast(w, k.body, k.color, e).box(x0, Math.max(0, y0), -0.8, x1, y0 + 0.24, z, 'k');
      w.stream('detail').surface(Mat.steel, 0x8f9496, { wear: 0.6 });
      for (let y = y0 + 0.42; y < y0 + 1.2; y += 0.17) w.box(x0, y, z - 0.06, x1, y + 0.03, z - 0.03, 'lr');
      w.stream('core');
      continue;
    }
    boss(cast(w, k.body, k.color, e), x0, Math.max(0, y0), x1, y1, -0.14, z, 0.03);
    w.quad([x1, Math.max(0, y0), -0.14], [x0, Math.max(0, y0), -0.14], [x0, y1, -0.14], [x1, y1, -0.14]);
  }
}

/** Glass blocks in a steel frame, a beam across them here and there. */
function blocks(w: MeshWriter, { k, h, c }: Front, a: number, b: number, color: number, power: number): void {
  w.surface(Mat.glassBlock, power ? color : 0x6a7274, { seed: hash(c.cell, 7, 604) * 0.5, wear: 0.7, glow: power }).rect(a, 0, b, h, -0.12);
  const y = 0.3 + (h - 0.9) * hash(c.cell, c.level, 609);
  bar(cast(w, k.body, k.color, y % 1), a, b, y, y + 0.22, -0.12, 0.05, 0.02);
}

/** Louvres before the building's ducts, a work light left on behind some. */
function shaft(w: MeshWriter, { k, h, c, d }: Front, a: number, b: number, deep: number, on: boolean): void {
  (on && hash(c.cell, c.level, 612) < 0.35 ? lit(w, AMBER, 0.1) : dark(w)).rect(a, 0, b, h, -deep);
  metal(w, k);
  const y = h * (0.3 + 0.4 * hash(c.cell, c.level, 613));
  for (const [y0, y1] of [[0, y - 0.05], [y + 0.05, h]] as const) louvres(w, a, b, y0, y1, 0.02, 0.17 + 0.16 * d.b.rnd(1945));
  bar(w, a, b, y - 0.05, y + 0.05, -deep, 0.06, 0.01);
}

/** Every so many floors a car hangs in the shaft. */
const CARS = 6;

/** Lift shaft behind glass: a car or its cables, guide rails, the sills of the landings. */
function lift(w: MeshWriter, f: Front, a: number, b: number, color: number, power: number): void {
  const { h, c, d, k } = f;
  const m = (a + b) / 2;
  const at = (f.t.under + Math.floor(hash(c.cell, 3, 604) * CARS)) % CARS;
  // What light there is comes from the car.
  const near = [1, 0.35, 0.12, 0.05, 0.12, 0.35][at]!;
  const low = at === 1 ? 1 : at === CARS - 1 ? -1 : 0;
  washed(w, Mat.plaster, color, 2, 4, (u, v) => [a + (b - a) * u, h * v, -DEEP], [0, 0, 1], (_, v) => 0.012 + (power + 0.05) * near * (low ? (low > 0 ? 1 - v : v) : 1), [b - a, h]);
  w.stream('detail').surface(Mat.steel, 0x8f9496, { wear: 0.4 });
  for (const s of [-1, 1]) w.box(m + s * (b - a) * 0.36 - 0.025, 0, -0.8, m + s * (b - a) * 0.36 + 0.025, h, -0.72, 'ktb');
  w.surface(Mat.rubber, 0x15171a, { wear: 0.4 });
  if (at) for (const s of [-0.07, 0, 0.07]) w.box(m + s - 0.009, 0, -0.5, m + s + 0.009, h, -0.48, 'ktb');
  metal(w, k).box(a, 0.02, -DEEP, b, 0.16, -0.62, 'klr');
  w.stream('core');
  if (!at) {
    const [x0, x1, y0, y1] = [a + 0.12, b - 0.12, 0.3, 2.55];
    washed(w, Mat.steel, WARM, 2, 3, (u, v) => [x0 + (x1 - x0) * u, y0 + (y1 - y0) * v, -0.68], [0, 0, 1], (_, v) => 0.2 + 0.2 * v, [x1 - x0, y1 - y0]);
    lit(w, WARM, 0.55);
    shelf(w, x0, x1, y1, -0.68, -0.2, false);
    dark(w).box(x0, y0 - 0.2, -0.68, x1, y0, -0.18, 'k').box(x0, y1, -0.68, x1, y1 + 0.28, -0.18, 'k');
    w.stream('detail').surface(Mat.steel, 0xb0b4b6, { wear: 0.2 });
    for (const x of [x0, x1 - 0.04]) w.box(x, y0, -0.22, x + 0.04, y1, -0.18, 'tb');
    w.box(x0, y0 + 0.92, -0.64, x1, y0 + 0.97, -0.6, 'lr').stream('core');
  }
  // A line of light up one jamb, where the lift is to be seen.
  if (d.gesture === 'stairs' || d.b.rnd(1946) < 0.35) lit(w, color, power ? 0.5 : 0).box(a, 0, -0.1, a + 0.035, h, -0.04, 'kltb');
  metal(w.stream('detail'), k);
  for (const x of [a + 0.06, b - 0.03]) w.box(x - 0.022, 0, -0.16, x + 0.022, h, -0.1, 'ktb');
  for (const y of [0.02, h * 0.5]) w.box(a, y, -0.16, b, y + 0.045, -0.1, 'klr');
  w.stream('holo').surface(Mat.glass, 0x0c1012, { glow: 0 }).rect(a, 0, b, h, -0.13).stream('core');
}

/** Reveals of a hole in the wall. */
function recess(w: MeshWriter, { k }: Front, { x0, y0, x1, y1 }: Bay): void {
  body(w, k);
  cheek(w, x0, y0, y1, -0.3, 0.004, 1);
  cheek(w, x1, y0, y1, -0.3, 0.004, -1);
  shelf(w, x0, x1, y0, -0.3, 0.004, true);
  shelf(w, x0, x1, y1, -0.3, 0.004, false);
}
