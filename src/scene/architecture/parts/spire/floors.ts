import { Mat, type MeshWriter } from '../../../../engine';
import { hash } from '../../../../model';
import { fit, fitting } from './additions';
import { wallRnd } from './design';
import { body, COOL, dark, lit, metal, plane } from './look';
import { sweep } from './outline';
import { type Bay, between, type Family, type Front, modules, piers } from './shaft';
import { bar, belt, cheek, course, louvres, pour, rib, roomDepth, shelf, washed } from './solids';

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

/** Stair core: blank panels and one glazed slot with the flights standing dark against their light. */
export const core: Family = {
  plan(f) {
    const { p, c, h } = f;
    const wide = Math.min(1.5, p.w * 0.36);
    const q = hash(c.cell, 1, 604);
    const m = p.w * (q < 0.5 ? 0.27 + 0.2 * q : 0.53 + 0.2 * q);
    // A batten on every landing; one is dead, one flickers.
    const what = manned(f) && hash(c.cell, c.level, 605) >= 0.14 ? 'stairs' : 'dark stairs';
    const slot = { what, i: 0, x0: m - wide / 2, x1: m + wide / 2, y0: 0, y1: h };
    const [l, r] = [p.left.cut + 0.3, p.w - p.right.cut - 0.3];
    const beside = slot.x0 - l > r - slot.x1 ? fitting(f, l, slot.x0 - 0.2, 1) : fitting(f, slot.x1 + 0.2, r, 1);
    if (beside.length) return [slot, ...beside];
    // One light of the six was broken and boarded up, on some floors.
    const at = (Math.floor(hash(c.cell, 2, 604) * 7) + c.level * 3) % 7;
    const [x, y] = [slot.x0 + (wide / 2) * (at % 2), (h / 3) * (at >> 1)];
    return at < 6 ? [slot, { what: 'board', i: 1, x0: x, x1: x + wide / 2, y0: y, y1: y + h / 3 }] : [slot];
  },
  draw: stairCore,
};

function stairCore(w: MeshWriter, f: Front, [slot, ...rest]: readonly Bay[]): void {
  const { k, h, p, d, c } = f;
  const r = (i: number) => hash(c.cell, i, 604);
  const [a, b, deep] = [slot!.x0, slot!.x1, 0.85];
  const [wide, m] = [b - a, (a + b) / 2];
  body(w, k);
  const [l, q] = [Math.min(a - 0.1, p.left.cut + 0.35), Math.min(p.w - b - 0.1, p.right.cut + 0.35)];
  sweep(w, p, [[0, 0], [h - 0.012, 0]], { to: l });
  sweep(w, p, [[0, 0], [h - 0.012, 0]], { from: p.w - q });
  if (f.endL) sweep(w, p, [[0, -0.5], [0, 0], [h, 0], [h, -0.5]], { to: 0.01, left: true });
  pour(w, k.plane, k.planeColor, [l, 0, a - 0.14, h], 0, r(2) + c.level * 0.013);
  pour(w, k.plane, k.planeColor, [b + 0.14, 0, p.w - q, h], 0, r(3) + c.level * 0.017);
  // Raised jambs.
  body(w, k);
  rib(w, a - 0.14, a, 0, h, -0.05, 0.12, 0.02);
  rib(w, b, b + 0.14, 0, h, -0.05, 0.12, 0.02);
  cheek(w, a, 0, h, -deep, 0, 1);
  cheek(w, b, 0, h, -deep, 0, -1);
  const on = slot!.what === 'stairs';
  const color = r(4) < 0.4 ? 0xe2f2d8 : r(4) < 0.7 ? COOL : WARM;
  const power = on ? (d.gesture === 'stairs' ? 0.26 : 0.17) : manned(f) ? 0.05 : 0;
  if (power) washed(w, Mat.plaster, color, 3, 6, (u, v) => [a + wide * u, h * v, -deep], [0, 0, 1], (u, v) => power * (0.45 + 0.75 * Math.exp(-((v - 0.86) ** 2) * 14) + 0.3 * Math.exp(-((v - 0.38) ** 2) * 20)) * (1 - 0.25 * Math.abs(u - 0.5)), [wide, h]);
  else w.surface(Mat.plaster, 0x4a4c4c, { wear: 0.7 }).rect(a, 0, b, h, -deep);
  // Two flights and the landing between them.
  plane(w, k);
  const flight = (ya: number, yb: number, z0: number, z1: number) => {
    const t = 0.24;
    w.quad([a, ya - t, z1], [b, yb - t, z1], [b, yb, z1], [a, ya, z1]);
    w.quad([a, ya, z1], [b, yb, z1], [b, yb, z0], [a, ya, z0]);
    w.quad([a, ya - t, z0], [b, yb - t, z0], [b, yb - t, z1], [a, ya - t, z1]);
  };
  flight(0.12, h / 2, -0.45, -0.22);
  flight(h + 0.12, h / 2 + 0.12, -0.8, -0.5);
  w.stream('detail').surface(Mat.steel, 0x9aa0a4, { wear: 0.5 });
  w.tube([[a, 1.05, -0.2], [b, h / 2 + 0.95, -0.2]], 0.022, 5);
  // Steel sashes in front.
  metal(w, k);
  for (const x of [a + 0.03, m, b - 0.03]) w.box(x - 0.022, 0, -0.16, x + 0.022, h, -0.1, 'ktb');
  for (const y of [0.02, h * 0.34, h * 0.67]) w.box(a, y, -0.16, b, y + 0.045, -0.1, 'klr');
  w.stream('holo').surface(Mat.glass, 0x0c1012, { glow: 0 }).rect(a, 0, b, h, -0.13).stream('core');
  if (!f.up) {
    body(w, k);
    belt(w, p, h - 0.24, h, -0.3, 0.14, { left: f.endL, right: f.endR });
  }
  if (on && f.t.under % 3 === 0) w.light('rect', m, h / 2, 0.14, { color, power: 190, w: wide, h, shadow: 0.7 });
  for (const o of rest) {
    if (o.what === 'board') w.surface(Mat.planks, 0x8a7a62, { wear: 0.8 }).rect(o.x0 + 0.05, o.y0 + 0.05, o.x1 - 0.05, o.y1, -0.115);
    else fit(w, f, o, 0);
  }
  const e = hash(c.cell, c.level, 606);
  if (e < 0.55) w.decal('leak', b + 0.2, h * 0.1, Math.min(p.w - 0.1, b + 0.2 + 0.6 + e), h, 0.01, { seed: e, opacity: 0.8 });
}
