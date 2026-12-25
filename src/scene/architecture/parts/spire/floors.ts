import { Mat, type MeshWriter } from '../../../../engine';
import { hash } from '../../../../model';
import { fit, fitting } from './additions';
import { type Storey, wallRnd } from './design';
import { infill, units } from './fills';
import { body, cast, COOL, dark, lit, metal, plane } from './look';
import { sweep } from './outline';
import { type Bay, between, type Family, type Front, modules, piers } from './shaft';
import { bar, belt, boss, cheek, course, louvres, pour, rib, roomDepth, shelf, washed } from './solids';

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
    const n = modules(x0, x1, 1.6);
    const wide = (x1 - x0) / n;
    // One bank in a while is gone, or was replaced with a duct.
    const what = (i: number) => (kind === 0 ? (wallRnd(f.c.cell, edge, 610 + i, f.c.level) < 0.22 ? 'duct' : 'bank') : wallRnd(f.c.cell, edge, 620 + i, f.c.level) < 0.75 ? 'cooler' : 'gap');
    return Array.from({ length: n }, (_, i) => ({ what: what(i), i, x0: x0 + wide * i, x1: x0 + wide * (i + 1), y0, y1 }));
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
  if (d.b.rnd(610 + f.t.under) < (d.gesture === 'plant' ? 0.9 : 0.08)) {
    const color = d.b.rnd(640 + f.t.under) < 0.5 ? AMBER : COOL;
    const m = Math.max(2, Math.round(wide / 2.1));
    washed(w, Mat.plaster, color, m * 3, 4, (u, v) => [x0 + wide * u, lo + (hi - lo) * v, -deep], [0, 0, 1], (u, v) => (0.09 + 0.24 * Math.max(0, Math.sin(u * m * Math.PI)) ** 2) * (1 - 0.55 * v), [wide, hi - lo]);
    if (c.wall.edge % 2 === 0 && c.opposite > 5) w.light('rect', p.w / 2, h / 2, 0.1, { color, power: 60, w: wide * 0.8, h: 1.4, shadow: 0.6 });
  } else dark(w).rect(x0, lo, x1, hi, -deep);
  metal(w, k);
  for (const b of bays) {
    if (b.what === 'duct') {
      w.surface(Mat.galvanised, 0x8f9496, { wear: 0.7 }).box(b.x0 + 0.3, lo + 0.4, -deep, b.x1 - 0.3, hi - 0.7, 0.16, 'k');
      metal(w, k);
    } else if (b.what === 'bank') louvres(w, b.x0 + 0.05, b.x1 - 0.05, lo + 0.02, hi - 0.04, -0.12, 0.23);
    else if (b.what === 'cooler') w.prop('ac_condenser', (b.x0 + b.x1) / 2, lo, -deep + 0.47, { seed: c.frnd(c.wall.edge, 630 + b.i), wear: 0.7, scale: 0.88 });
    if (kind === 0 && b.i) w.box(b.x0 - 0.05, lo, -deep, b.x0 + 0.05, hi, -0.08, 'ktb');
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

/** Lobby in mid-air, two storeys behind columns: one wall of light, a rail, people who have the time. */
export const sky: Family = {
  plan(f) {
    const upper = f.t.zone === 'loft';
    const [x0, x1] = between(f, skyDeep(f), 0.3);
    const what = SKY_COLUMNS[Math.floor(f.d.b.rnd(606) * 3)]!;
    const n = modules(x0, x1, what === 'blade' ? 1.35 : 2.7);
    const y1 = upper ? f.h - 0.5 : f.h;
    const hall = { what: upper ? 'loft' : 'sky', i: 0, x0, x1, y0: upper ? 0 : 0.3, y1 };
    return [hall, ...Array.from({ length: n - 1 }, (_, j) => {
      const x = x0 + ((x1 - x0) * (j + 1)) / n;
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
  const [x0, x1] = piers(w, f, 0.03, deep, 0.3);
  const wide = x1 - x0;
  const color = d.b.rnd(602) < 0.6 ? WARM : COOL;
  const [y0, full] = [upper ? -h : 0, h * 2 - 0.5];
  const top = upper ? h - 0.5 : h;
  const m = Math.max(2, Math.round(wide / 1.3));
  washed(w, Mat.plaster, color, m * 2, 6, (u, v) => [x0 + wide * u, top * v, -deep], [0, 0, 1], (u, v) => {
    const q = (top * v - y0) / full;
    return (0.12 + 0.28 * q ** 2) * (0.72 + 0.28 * Math.cos(u * m * Math.PI * 2));
  }, [wide, top]);
  // Uprights of the wall's panelling cut the light.
  dark(w);
  for (let i = 1; i < m; i++) w.box(x0 + (wide * i) / m - 0.03, 0, -deep, x0 + (wide * i) / m + 0.03, top, -deep + 0.12, 'ktb');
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

/** Its stair is lit all night. */
const manned = ({ d }: Front): boolean => d.gesture === 'stairs' || d.b.rnd(102) < 0.25;

/** How a building shows its stairs. flights: a glazed slot. decks: open landings behind solid edges. lights: small windows that climb with the steps. blocks: a strip of glass blocks. */
const STAIRS = ['flights', 'decks', 'lights', 'blocks'] as const;
type Stairs = (typeof STAIRS)[number];
const SLOT: Record<Stairs, number> = { flights: 1.5, decks: 2.1, lights: 1.9, blocks: 0.95 };
const STAIR_DEEP = 0.85;

/** Another kind in some zones; stairs that make a sign of the tower stay the same all the way up. */
function stairsOf({ d }: Front, { zone }: Storey): Stairs {
  const r = d.b.rnd(194) * 4;
  if (d.gesture === 'stairs') return STAIRS[r > 2 && r < 3 ? 0 : Math.floor(r)]!;
  return STAIRS[Math.floor(r + (d.b.rnd(1940 + zone) < 0.5 ? 0 : 1 + 3 * d.b.rnd(1960 + zone))) % 4]!;
}
/** Do the stairs look alike on the next floor up, or down? */
const runsOn = (f: Front, by: 1 | -1): boolean => {
  const next = f.d.storeys[f.t.under + by];
  return (by > 0 ? f.up : f.down) && !!next && stairsOf(f, next) === stairsOf(f, f.s);
};

/** In some zones the rest of the wall has rooms behind it. They count from 10. */
function rooms(f: Front, x0: number, x1: number): Bay[] {
  const { v, zone } = f.s;
  if (x1 - x0 < 1.3 || f.d.b.rnd(1980 + zone) < 0.45) return [];
  const y0 = Math.max(0.5, Math.min(1.7, 0.8 + 0.5 * v[1]! + f.lift));
  return units(f, x0, x1, 'room', 0.7).filter((o) => o.what !== 'door').map((o, i): Bay => ({ ...o, i: 10 + i, x0: o.x0 + 0.12 + 0.2 * v[2]!, x1: o.x1 - 0.12 - 0.2 * v[3]!, y0, y1: 2.5 + 0.3 * v[0]! }));
}

/** Stair core: blank panels, and the stairs behind some kind of opening. */
export const core: Family = {
  plan(f) {
    const { p, c, h } = f;
    const kind = stairsOf(f, f.s);
    const wide = Math.min(SLOT[kind], p.w * 0.4);
    const q = hash(c.cell, 1, 604);
    const m = p.w * (q < 0.5 ? 0.27 + 0.2 * q : 0.53 + 0.2 * q);
    // One storey in a while is dark.
    const on = manned(f) && hash(c.cell, c.level, 605) >= 0.14;
    const [x0, x1] = [m - wide / 2, m + wide / 2];
    const [l, r] = [p.left.cut + 0.3, p.w - p.right.cut - 0.3];
    const [from, to] = x0 - l > r - x1 ? [l, x0 - 0.2] : [x1 + 0.2, r];
    const flats = rooms(f, from, to);
    const beside = flats.length ? flats : fitting(f, from, to, 1);
    if (kind === 'lights') {
      const size = Math.min(0.6, wide / 3 - 0.06);
      const turn = c.level % 2;
      return [...[0, 1, 2].map((i): Bay => {
        const x = x0 + ((wide - size) * (turn ? 2 - i : i)) / 2;
        const y = 0.3 + ((h - size - 0.45) * i) / 2;
        return { what: on ? 'light' : 'dark light', i, x0: x, x1: x + size, y0: y, y1: y + size };
      }), ...beside.map((o) => ({ ...o, i: o.i + 3 }))];
    }
    const slot = { what: on ? kind : `dark ${kind}`, i: 0, x0, x1, y0: 0, y1: h };
    if (beside.length || kind === 'decks') return [slot, ...beside];
    // One light of the six was broken and boarded up, on some floors.
    const at = (Math.floor(hash(c.cell, 2, 604) * 7) + c.level * 3) % 7;
    const [x, y] = [x0 + (wide / 2) * (at % 2), (h / 3) * (at >> 1)];
    return at < 6 ? [slot, { what: 'board', i: 1, x0: x, x1: x + wide / 2, y0: y, y1: y + h / 3 }] : [slot];
  },
  draw: stairCore,
};

function stairCore(w: MeshWriter, f: Front, bays: readonly Bay[]): void {
  const { k, h, p, d, c } = f;
  const r = (i: number) => hash(c.cell, i, 604);
  const kind = stairsOf(f, f.s);
  const flats = bays.filter((o) => o.i >= 10);
  const rest = bays.filter((o) => o.i > 0 && o.i < 10 && !o.what.endsWith('light'));
  const [slot] = bays;
  const [a, b] = [slot!.x0, slot!.x1];
  const on = !slot!.what.startsWith('dark');
  const color = r(4) < 0.4 ? 0xe2f2d8 : r(4) < 0.7 ? COOL : WARM;
  const power = on ? (d.gesture === 'stairs' ? 0.26 : 0.17) : manned(f) ? 0.05 : 0;
  body(w, k);
  const edge = kind === 'lights' ? p.w / 2 : a;
  const [l, q] = [Math.min(edge - 0.1, p.left.cut + 0.35), Math.min(p.w - (kind === 'lights' ? edge : b) - 0.1, p.right.cut + 0.35)];
  sweep(w, p, [[0, 0], [h - 0.012, 0]], { to: l });
  sweep(w, p, [[0, 0], [h - 0.012, 0]], { from: p.w - q });
  if (f.endL) sweep(w, p, [[0, -0.5], [0, 0], [h, 0], [h, -0.5]], { to: 0.01, left: true });
  if (kind === 'lights') lightsWall(w, f, bays.filter((o) => o.what.endsWith('light')), flats, [l, p.w - q], color, power);
  else {
    pour(w, k.plane, k.planeColor, [l, 0, a - 0.14, h], 0, r(2) + c.level * 0.013, flats);
    pour(w, k.plane, k.planeColor, [b + 0.14, 0, p.w - q, h], 0, r(3) + c.level * 0.017, flats);
    // Raised jambs.
    body(w, k);
    rib(w, a - 0.14, a, 0, h, -0.05, 0.12, 0.02);
    rib(w, b, b + 0.14, 0, h, -0.05, 0.12, 0.02);
    if (kind === 'blocks') blocks(w, f, a, b, color, power);
    else {
      cheek(w, a, 0, h, -STAIR_DEEP, 0, 1);
      cheek(w, b, 0, h, -STAIR_DEEP, 0, -1);
      if (power) washed(w, Mat.plaster, color, 3, 6, (u, v) => [a + (b - a) * u, h * v, -STAIR_DEEP], [0, 0, 1], (u, v) => power * (0.45 + 0.75 * Math.exp(-((v - 0.86) ** 2) * 14) + 0.3 * Math.exp(-((v - 0.38) ** 2) * 20)) * (1 - 0.25 * Math.abs(u - 0.5)), [b - a, h]);
      else w.surface(Mat.plaster, 0x4a4c4c, { wear: 0.7 }).rect(a, 0, b, h, -STAIR_DEEP);
      if (kind === 'decks') decks(w, f, a, b);
      else flights(w, f, a, b);
    }
    body(w, k);
    const deep = kind === 'blocks' ? -0.12 : -STAIR_DEEP;
    if (!runsOn(f, 1)) shelf(w, a, b, h, deep, 0, false);
    if (!runsOn(f, -1)) shelf(w, a, b, 0, deep, 0, true);
    if (on && f.t.under % 3 === 0) w.light('rect', (a + b) / 2, h / 2, 0.14, { color, power: 190, w: b - a, h, shadow: 0.7 });
  }
  if (!runsOn(f, 1)) {
    body(w, k);
    belt(w, p, h - 0.24, h, -0.3, 0.14, { left: f.endL, right: f.endR });
  }
  for (const o of flats) {
    recess(w, f, o);
    infill(w, f, o, -0.3);
  }
  for (const o of rest) {
    if (o.what === 'board') w.surface(Mat.planks, 0x8a7a62, { wear: 0.8 }).rect(o.x0 + 0.05, o.y0 + 0.05, o.x1 - 0.05, o.y1, -0.115);
    else fit(w, f, o, 0);
  }
  const e = hash(c.cell, c.level, 606);
  if (e < 0.55) w.decal('leak', b + 0.2, h * 0.1, Math.min(p.w - 0.1, b + 0.2 + 0.6 + e), h, 0.01, { seed: e, opacity: 0.8 });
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
    boss(cast(w, k.body, k.color, e), x0, Math.max(0, y0), x1, y1, -0.14, z, 0.03);
    w.quad([x1, Math.max(0, y0), -0.14], [x0, Math.max(0, y0), -0.14], [x0, y1, -0.14], [x1, y1, -0.14]);
  }
}

/** Glass blocks in a steel frame, a concrete beam across them here and there. */
function blocks(w: MeshWriter, { k, h, c }: Front, a: number, b: number, color: number, power: number): void {
  w.surface(Mat.glassBlock, power ? color : 0x6a7274, { seed: hash(c.cell, 7, 604) * 0.5, wear: 0.7, glow: power }).rect(a, 0, b, h, -0.12);
  const y = 0.3 + (h - 0.9) * hash(c.cell, c.level, 609);
  bar(cast(w, k.body, k.color, y % 1), a, b, y, y + 0.22, -0.12, 0.05, 0.02);
}

/** Reveals of a hole in the wall. */
function recess(w: MeshWriter, { k }: Front, { x0, y0, x1, y1 }: Bay): void {
  body(w, k);
  cheek(w, x0, y0, y1, -0.3, 0.004, 1);
  cheek(w, x1, y0, y1, -0.3, 0.004, -1);
  shelf(w, x0, x1, y0, -0.3, 0.004, true);
  shelf(w, x0, x1, y1, -0.3, 0.004, false);
}

/** Wall with small windows, a deep reveal round each. */
function lightsWall(w: MeshWriter, f: Front, lights: readonly Bay[], flats: readonly Bay[], [l, q]: readonly [number, number], color: number, power: number): void {
  const { k, h, c } = f;
  pour(w, k.plane, k.planeColor, [l, 0, q, h], 0, hash(c.cell, c.level, 610), [...lights, ...flats]);
  for (const light of lights) {
    const { x0, y0, x1, y1 } = light;
    recess(w, f, light);
    if (power) lit(w, color, power).rect(x0, y0, x1, y1, -0.3);
    else w.surface(Mat.glassFrosted, 0x3a4244, { seed: x0 % 1, wear: 0.6 }).rect(x0, y0, x1, y1, -0.3);
    metal(w.stream('detail'), k).box((x0 + x1) / 2 - 0.015, y0, -0.3, (x0 + x1) / 2 + 0.015, y1, -0.26, 'ktb').stream('core');
  }
}
