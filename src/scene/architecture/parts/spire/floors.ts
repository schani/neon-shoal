import { Mat, type MeshWriter } from '../../../../engine';
import { shade } from '../common';
import { clad } from './clad';
import { wallRnd } from './design';
import { body, COOL, dark, lit, metal, plane } from './look';
import { sweep } from './outline';
import { type Bay, between, type Family, type Front, modules, piers } from './shaft';
import { bar, cheek, course, louvres, rib, roomDepth, shelf, washed } from './solids';

const WARM = 0xffc98e;
const AMBER = 0xffa64a;

/** Machine floors differ by building and by height: louvres, upright blades, an open deck of coolers, a screen of pierced blocks. */
const plantKind = (f: Front): number => Math.floor(f.d.b.rnd(600 + f.t.under) * 4);
const PLANT_DEEP = [0.55, 0.55, 0.95, 0.6];

/** Machine floor. In some towers its lamps are left on. */
export const plant: Family = {
  plan(f) {
    const { edge } = f.c.wall;
    const kind = plantKind(f);
    const [x0, x1] = between(f, PLANT_DEEP[kind]!);
    if (x1 - x0 < 0.4) return [];
    const [y0, y1] = [kind === 2 ? 0.35 : 0.42, f.h - 0.42];
    if (kind === 1 || kind === 3) return [{ what: kind === 1 ? 'blades' : 'blocks', i: 0, x0, x1, y0, y1 }];
    const n = modules(x0, x1, 1 + 0.9 * f.d.b.rnd(604 + f.t.under));
    const wide = (x1 - x0) / n;
    const at = (i: number) => x0 + wide * (i + (i % n ? 0.6 * (wallRnd(f.c.cell, edge, 615 + i, f.c.level) - 0.5) : 0));
    // One bank in a while is gone, or was replaced with a duct.
    const what = (i: number) => (kind === 0 ? (wallRnd(f.c.cell, edge, 610 + i, f.c.level) < 0.22 ? 'duct' : 'bank') : wallRnd(f.c.cell, edge, 620 + i, f.c.level) < 0.75 ? 'cooler' : 'gap');
    return Array.from({ length: n }, (_, i) => ({ what: what(i), i, x0: at(i), x1: at(i + 1), y0, y1 }));
  },
  draw: plantFloor,
};

function plantFloor(w: MeshWriter, f: Front, bays: readonly Bay[]): void {
  const { k, h, p, d, c } = f;
  const kind = plantKind(f);
  const deep = PLANT_DEEP[kind]!;
  body(w, k);
  const [x0, x1] = piers(w, f, 0, deep);
  const [lo, hi] = [kind === 2 ? 0.35 : 0.42, h - 0.42];
  const wide = x1 - x0;
  // Work lights stand behind the machines: bright by the lamps, gone between them.
  if (d.b.rnd(610 + f.t.under) < (d.gesture === 'plant' ? 0.9 : 0.4)) {
    const color = d.b.rnd(640 + f.t.under) < 0.5 ? AMBER : COOL;
    const m = Math.max(2, Math.round(wide / 2.1));
    washed(w, Mat.plaster, color, m * 3, 4, (u, v) => [x0 + wide * u, lo + (hi - lo) * v, -deep], [0, 0, 1], (u, v) => (0.09 + 0.24 * Math.max(0, Math.sin(u * m * Math.PI)) ** 2) * (1 - 0.55 * v), [wide, hi - lo]);
    if (c.wall.edge % 2 === 0 && c.opposite > 5) w.light('rect', p.w / 2, h / 2, 0.1, { color, power: 60, w: wide * 0.8, h: 1.4, shadow: 0.6 });
  } else dark(w).rect(x0, lo, x1, hi, -deep);
  metal(w, k);
  const post = 0.05 + 0.1 * d.b.rnd(603);
  for (const b of bays) {
    if (b.what === 'duct') {
      w.surface(Mat.galvanised, 0x8f9496, { wear: 0.7 }).box(b.x0 + 0.3, lo + 0.4, -deep, b.x1 - 0.3, hi - 0.7, 0.16, 'k');
      metal(w, k);
    } else if (b.what === 'bank') louvres(w, b.x0 + 0.05, b.x1 - 0.05, lo + 0.02, hi - 0.04, -0.12, 0.23);
    else if (b.what === 'cooler') w.prop('ac_condenser', (b.x0 + b.x1) / 2, lo, -deep + 0.47, { seed: c.frnd(c.wall.edge, 630 + b.i), wear: 0.7, scale: 0.88 });
    if (kind === 0 && b.i) w.box(b.x0 - post, lo, -deep, b.x0 + post, hi, -0.06, 'ktb');
  }
  if (kind === 1) {
    const m = Math.round(wide / 0.26);
    for (let i = 1; i < m; i++) w.box(x0 + (wide * i) / m - 0.012, lo, -0.4, x0 + (wide * i) / m + 0.012, hi, -0.05, 'ktb');
    bar(w, x0, x1, (lo + hi) / 2 - 0.04, (lo + hi) / 2 + 0.04, -0.42, -0.03, 0.01);
  } else if (kind === 3) {
    plane(w, k);
    const m = Math.round(wide / (0.4 + 0.3 * d.b.rnd(608)));
    const rows = 3 + Math.floor(3 * d.b.rnd(609));
    for (let i = 1; i < m; i++) w.box(x0 + (wide * i) / m - 0.045, lo, -0.42, x0 + (wide * i) / m + 0.045, hi, -0.06, 'ktb');
    for (let i = 1; i < rows; i++) w.box(x0, lo + ((hi - lo) * i) / rows - 0.045, -0.42, x1, lo + ((hi - lo) * i) / rows + 0.045, -0.07, 'klr');
  } else if (kind === 2) {
    const n = bays.length * 2;
    w.surface(Mat.galvanised, 0x8a8e90, { wear: 0.7 }).box(x0, hi - 0.62, -deep, x1, hi - 0.14, -deep + 0.45, 'klr');
    w.stream('detail').surface(Mat.steel, 0x8f9496, { wear: 0.5 });
    for (const y of [lo + 0.5, lo + 1.02]) w.box(x0, y, -0.12, x1, y + 0.035, -0.085, 'lr');
    for (let i = 0; i <= n; i++) w.box(x0 + (wide * i) / n - 0.014, lo, -0.12, x0 + (wide * i) / n + 0.014, lo + 1.03, -0.09, 'tb');
    w.stream('core');
  }
  body(w, k);
  const ends = { left: f.endL, right: f.endR };
  course(w, p, 0, lo, -deep, 0.14, ends);
  course(w, p, hi, h, -deep, 0.2, ends);
  // Track of the window-cleaning cradle.
  w.stream('detail');
  dark(w);
  sweep(w, p, [[hi - 0.13, 0.1], [hi - 0.13, 0.17], [hi - 0.04, 0.17], [hi - 0.04, 0.1], [hi - 0.13, 0.1]], ends);
  w.stream('core');
  const s = c.frnd(c.wall.edge, 640);
  w.decal('leak', x0 + (wide - 1.4) * s, 0, x0 + (wide - 1.4) * s + 1.4, lo + 0.6, 0.142, { seed: s });
}

const SKY_COLUMNS = ['column', 'blade', 'strut'] as const;
const skyDeep = (f: Front): number => Math.min(1.25, roomDepth(f.c, 0) + 0.3);
/** The hall between its columns; a wide one has a closed part at one end. */
function hall(f: Front): readonly [x0: number, x1: number] {
  const [x0, x1] = between(f, skyDeep(f), 0.3);
  const r = wallRnd(f.c.cell, f.c.wall.edge, 606) - 0.5;
  const by = x1 - x0 > 3 ? (x1 - x0) * (0.12 + 0.4 * Math.abs(r)) : 0;
  return r < 0 ? [x0 + by, x1] : [x0, x1 - by];
}

/** Where the panels of the hall's back wall part: no two are equally wide. */
function panels({ c }: Front, x0: number, x1: number): number[] {
  const n = Math.max(2, Math.round((x1 - x0) / 1.5));
  const each = Array.from({ length: n }, (_, i) => 0.5 + 1.3 * wallRnd(c.cell, c.wall.edge, 660 + i));
  const all = each.reduce((a, b) => a + b, 0);
  let x = x0;
  return [x0, ...each.map((e) => (x += ((x1 - x0) * e) / all))];
}

/** Lobby in mid-air, two storeys behind columns: one wall of light, a rail, people who have the time. */
export const sky: Family = {
  plan(f) {
    const upper = f.t.zone === 'loft';
    const [x0, x1] = hall(f);
    const what = SKY_COLUMNS[Math.floor(f.d.b.rnd(606) * 3)]!;
    const n = modules(x0, x1, what === 'blade' ? 1.35 : 2.7);
    const y1 = upper ? f.h - 0.5 : f.h;
    const room = { what: upper ? 'loft' : 'sky', i: 0, x0, x1, y0: upper ? 0 : 0.3, y1 };
    return [room, ...Array.from({ length: n - 1 }, (_, j) => {
      const r = wallRnd(f.c.cell, f.c.wall.edge, 607 + j);
      const x = x0 + ((x1 - x0) * (n > 2 ? j + 0.7 + 0.6 * r : 0.6 + 0.8 * Math.round(r))) / n;
      return { what, i: j + 1, x0: x - 0.2, x1: x + 0.2, y0: 0, y1 };
    })];
  },
  draw: skyLobby,
};

function skyLobby(w: MeshWriter, f: Front, bays: readonly Bay[]): void {
  const { k, h, p, d, c, t } = f;
  const upper = t.zone === 'loft';
  const deep = skyDeep(f);
  body(w, k);
  const [l, q] = piers(w, f, 0.03, deep, 0.3);
  const [x0, x1] = hall(f);
  if (x0 > l) clad(w, f, [l, 0, x0, h], -0.08, c.rnd(791));
  if (x1 < q) clad(w, f, [x1, 0, q, h], -0.08, c.rnd(791));
  body(w, k);
  if (x0 > l) cheek(w, x0, 0, h, -deep, -0.08, 1);
  if (x1 < q) cheek(w, x1, 0, h, -deep, -0.08, -1);
  const wide = x1 - x0;
  const color = d.b.rnd(602) < 0.6 ? WARM : COOL;
  const [y0, full] = [upper ? -h : 0, h * 2 - 0.5];
  const top = upper ? h - 0.5 : h;
  const cuts = panels(f, x0, x1);
  // Lamps in the ceiling or in a trough on the floor. Some panels are plaster, some dark stone.
  const up = d.b.rnd(616) < 0.5;
  const share = (v: number) => (up ? 1 - (top * v - y0) / full : (top * v - y0) / full);
  for (const [i, a] of cuts.slice(0, -1).entries()) {
    const [r, wd] = [wallRnd(c.cell, c.wall.edge, 650 + i), cuts[i + 1]! - a];
    const tone = r < 0.3 ? 0.35 : 0.4 + 0.35 * r;
    washed(w, r < 0.3 ? Mat.polishedStone : Mat.plaster, shade(color, tone - 1), 2, 6, (u, v) => [a + wd * u, top * v, -deep], [0, 0, 1], (u, v) => (0.06 + 0.4 * share(v)) * (u === 0.5 ? 1 : 0.6) * (0.5 + 0.7 * r), [wd, top]);
  }
  dark(w);
  for (const x of cuts.slice(1, -1)) w.box(x - 0.03, 0, -deep, x + 0.03, top, -deep + 0.12, 'ktb');
  // Air duct under the ceiling, where no lamp is in its way.
  if (upper && up) w.box(x0, top - 0.75, -deep, x1, top - 0.08, -deep + 0.45, 'klr');
  if (wide > 2.2) mezzanine(w, f, cuts, deep, top, color);
  const n = modules(x0, x1, 2.7);
  body(w, k);
  for (const b of bays) {
    const x = (b.x0 + b.x1) / 2;
    if (b.what === 'column') w.cylinder(x, 0, -0.32, top, 0.2, 0.2, 14, 'none');
    else if (b.what === 'blade') rib(w, x - 0.07, x + 0.07, 0, top, -0.62, -0.02, 0.02);
    else if (b.what === 'strut') {
      // Two legs that meet at mid-height of the hall.
      const [near, far] = upper ? [0.06, 0.62] : [0.62, 0.06];
      for (const s of [-1, 1]) w.tube([[x + s * near, 0, -0.32], [x + s * far, top, -0.32]], 0.11, 10);
    }
  }
  if (upper) {
    plane(w, k);
    course(w, p, h - 0.5, h, -deep, 0.16, { left: f.endL, right: f.endR });
    lit(w, color, 0.6);
    for (let i = 0; i < n; i++) shelf(w, x0 + (wide * (i + 0.5)) / n - 0.06, x0 + (wide * (i + 0.5)) / n + 0.06, h - 0.445, -deep * 0.6 - 0.06, -deep * 0.6 + 0.06, false);
    if (c.wall.edge % 2 === 0 || c.opposite > 12) w.light('rect', p.w / 2, 0, 0.12, { color, power: 130, w: wide * 0.9, h: full * 0.8, shadow: 0.6 });
    return;
  }
  course(w, p, 0, 0.3, -0.1, 0.16, { left: f.endL, right: f.endR });
  w.surface(Mat.polishedStone, 0x55585a, { wear: 0.4 });
  shelf(w, x0, x1, 0.3, -deep, 0, true);
  // Glass balustrade with a steel rail.
  w.stream('holo').surface(Mat.glass, 0x10161a, { glow: 0 }).rect(x0, 0.3, x1, 1.3, -0.04).stream('detail');
  w.surface(Mat.steel, 0x9aa0a4, { wear: 0.3 }).box(x0, 1.3, -0.07, x1, 1.34, -0.01, 'lr');
  for (let i = 0; i <= n * 2; i++) w.box(x0 + (wide * i) / n / 2 - 0.012, 0.3, -0.06, x0 + (wide * i) / n / 2 + 0.012, 1.3, -0.03, 'tb');
  w.stream('core');
  if (wide > 2.4) w.prop('bench_street', x0 + wide * (0.3 + 0.4 * c.crnd(603)), 0.3, -deep + 0.45, { wear: 0.4 });
}

/** Gallery along part of the hall's back wall: its slab and lamps belong to the lower storey, its rail to the upper. */
function mezzanine(w: MeshWriter, f: Front, cuts: readonly number[], deep: number, top: number, color: number): void {
  const r = (i: number) => wallRnd(f.c.cell, f.c.wall.edge, 670 + i);
  const n = cuts.length - 1;
  const some = Math.max(1, Math.round(n * (0.4 + 0.3 * r(0))));
  const [a, b] = r(1) < 0.5 ? [cuts[0]!, cuts[some]!] : [cuts[n - some]!, cuts[n]!];
  const front = -deep * 0.5;
  if (f.t.zone === 'loft') {
    w.stream('detail').surface(Mat.steel, 0x8f9598, { wear: 0.3 }).box(a, 0.96, front - 0.05, b, 1, front, 'b');
    const m = Math.max(1, Math.round((b - a) / 1.1));
    for (let i = 0; i <= m; i++) w.box(a + ((b - a) * i) / m - 0.014, 0, front - 0.04, a + ((b - a) * i) / m + 0.014, 0.96, front - 0.01, 'tb');
    w.stream('core');
    return;
  }
  body(w, f.k).box(a, top - 0.34, -deep, b, top, front, 'k');
  lit(w, color, 0.7);
  for (let x = a + 0.5; x < b - 0.2; x += 1.1 + 0.9 * r(2)) w.box(x - 0.09, top - 0.36, -deep * 0.8, x + 0.09, top - 0.34, -deep * 0.8 + 0.18, 't');
}
