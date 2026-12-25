import { Mat, type MeshWriter } from '../../../../engine';
import { hash } from '../../../../model';
import { fit, fitting, isFitting } from './additions';
import { wallRnd } from './design';
import { cuts, fills, infill, lines, row } from './fills';
import { body, cast, COOL, dark, lit, metal, plane } from './look';
import { sweep } from './outline';
import { type Bay, between, type Family, type Front, frames, modules, piers } from './shaft';
import { bar, belt, boss, cheek, course, pour, rib, shelf } from './solids';

const FIN_DEEP = 0.62;
const capped = (f: Front): boolean => f.s.at === f.s.of - 1 || !f.up;
/** Glass runs through every other floor of a broad zone. */
const through = (f: Front): boolean => f.s.rhythm === 2 && f.s.of >= 3 && f.s.at % 2 === 1 && !f.c.door;

/** Spandrel, and how far the ribs stand out: less towards the top of the tower. */
const breast = (f: Front): number => 0.55 + 0.5 * f.s.v[1]!;
const ribs = (f: Front): number => (0.22 + 0.34 * f.d.b.rnd(151)) * (1.15 - 0.45 * (f.t.under / f.t.floors));

/** Giant ribs over a whole zone, tied by a deep beam at its head. Rhythms: even, wide and narrow, broad with two-storey glass. */
export const fins: Family = {
  plan: (f) => row(f, lines(f, between(f, FIN_DEEP, 0.26), 1.42 * f.d.bay, f.s.rhythm), through(f) ? 0 : breast(f) + 0.1, capped(f) ? f.h - 0.62 : f.h),
  draw: finWall,
  face: 0.3,
};

function finWall(w: MeshWriter, f: Front, bays: readonly Bay[]): void {
  const { k, h, p, s, c } = f;
  const deep = FIN_DEEP;
  const out = ribs(f);
  const sill = breast(f);
  body(w, k);
  const [x0, x1] = piers(w, f, out, deep, 0.26);
  const head = capped(f);
  const y1 = head ? h - 0.62 : h;
  const half = [0.09, 0.08, 0.15][s.rhythm]! + 0.07 * s.v[2]!;
  body(w, k);
  for (const x of cuts(bays)) {
    rib(w, x - half, x + half, 0.012, y1, -deep, out, 0.04);
    // Shuttered joint per lift.
    if (s.rhythm === 2) for (const e of [-1, 1]) w.box(x + e * (half - 0.05) - 0.012, 0.02, out - 0.012, x + e * (half - 0.05) + 0.012, y1, out + 0.012, 'ktb');
  }
  if (head) course(w, p, y1, h, -deep, out + 0.1, { left: f.endL, right: f.endR });
  for (const bay of bays) {
    const { x0: a, x1: b, i, what } = bay;
    infill(w, f, bay, -deep);
    if (through(f)) {
      metal(w, k);
      w.box(a, 0, -deep, b, 0.16, -deep + 0.12, 'klr');
      continue;
    }
    if (what === 'door') continue;
    const [u, v] = [a + (i ? half : 0) + 0.12, b - (i < bays.length - 1 ? half : 0) - 0.12];
    plane(w, k).rect(a, 0, b, sill, -0.3);
    if (v - u > 0.2) boss(cast(w, k.plane, k.planeColor, hash(c.cell, c.level, i, 742)), u, 0.12, v, sill - 0.12, -0.3, -0.25, 0.03);
    plane(w, k);
    w.quad([a, sill, -0.3], [b, sill, -0.3], [b, sill + 0.1, -deep], [a, sill + 0.1, -deep]);
    shelf(w, a, b, 0, -deep, -0.3, false);
  }
  if (c.frnd(c.wall.edge, 30 + c.level) < 0.35) w.decal('leak', x0 + 0.1, 0, Math.min(x1, x0 + 1.4), sill, -0.24, { seed: c.rnd(31), opacity: 0.8 });
}

/** Lower and upper edge of a ribbon of windows. */
const ribbon = (f: Front): readonly [number, number] => [[0.86, 1.3, 0.6][f.s.rhythm]! + 0.32 * f.s.v[1]!, [2.8, 2.66, 2.9][f.s.rhythm]! + 0.14 * f.s.v[2]!];

const BAND_DEEP = 0.56;

/** Ribbon windows between precast spandrels. Rhythms: plain, high spandrels under sun blades, low ones with thin fins. */
export const bands: Family = {
  plan(f) {
    const [y0, y1] = ribbon(f);
    const bays = row(f, lines(f, between(f, BAND_DEEP, 0.22), 1.5 * f.d.bay, f.s.rhythm === 0 ? 1 : 0), y0, y1 + 0.06);
    // On some floors the ribbon stops short: stores and wash rooms lie behind the rest.
    const { c, s } = f;
    const r = (i: number, level = 0) => wallRnd(c.cell, c.wall.edge, 93 + i, level);
    const shut = Math.round(bays.length * (0.25 + 0.5 * r(0, c.level)));
    // Never on two floors running.
    if (c.door || !shut || shut >= bays.length || r(1, c.level) > Math.min(r(1, c.level - 1), r(1, c.level + 1))) return bays;
    const left = r(2, s.zone) < 0.5;
    const gone = left ? bays.slice(0, shut) : bays.slice(-shut);
    const wall: Bay = { ...gone[0]!, what: 'blind', x1: gone[shut - 1]!.x1 };
    return left ? [wall, ...bays.slice(shut)] : [...bays.slice(0, -shut), wall];
  },
  draw: bandWall,
  face: 0.38,
};

function bandWall(w: MeshWriter, f: Front, bays: readonly Bay[]): void {
  const { k, h, c, p, s } = f;
  const [deep, out] = [BAND_DEEP, 0.12 + 0.26 * s.v[3]!];
  const [y0, y1] = ribbon(f);
  const ends = { left: f.endL, right: f.endR };
  plane(w, k);
  const [x0, x1] = piers(w, f, 0, deep, 0.22);
  const at = [x0, ...cuts(bays), x1];
  // Panels break on every other mullion, but not at the corners.
  const door = bays.findIndex((b) => b.what === 'door');
  const joints = at.filter((_, i) => i > 0 && i < at.length - 1 && (i % 2 === 0 || i === door || i === door + 1));
  const spans = [undefined, ...joints, undefined];
  for (let i = 0; i + 1 < spans.length; i++) {
    const [from, to] = [spans[i], spans[i + 1]];
    if (door >= 0 && from === (door ? at[door] : undefined) && to === (door + 1 < at.length - 1 ? at[door + 1] : undefined)) continue;
    const g = 0.009;
    const o = { ...(from !== undefined && { from: from + g }), ...(to !== undefined && { to: to - g }), left: from === undefined ? ends.left : door >= 0, right: to === undefined ? ends.right : door >= 0 };
    const tone = hash(c.cell * 4 + c.wall.edge, c.level, i, 743);
    cast(w, k.body, k.color, tone);
    course(w, p, 0, y0, -deep, out, { ...o, under: !f.down });
    cast(w, k.body, k.color, 1 - tone);
    course(w, p, y1, h - 0.012, -deep, out, { ...o, over: !f.up });
  }
  dark(w);
  if (door < 0) sweep(w, p, [[0, out - 0.05], [y0 - 0.06, out - 0.05]]);
  sweep(w, p, [[y1 + 0.07, out - 0.05], [h, out - 0.05]]);
  for (const b of bays) {
    if (b.what !== 'blind') infill(w, f, b, -deep);
    else {
      cast(w, k.body, k.color, hash(c.cell * 4 + c.wall.edge, c.level, 745));
      w.box(b.x0 + 0.01, y0, -deep, b.x1 - 0.01, y1 + 0.07, s.rhythm === 1 ? -0.15 : out - 0.02, 'tbk');
    }
  }
  // Metal sill with its upstand.
  metal(w, k);
  if (door < 0) bar(w, x0, x1, y0 - 0.005, y0 + 0.05, -deep, -deep + 0.12, 0.01);
  if (s.rhythm === 1) {
    for (const z of [-0.12, 0.08]) {
      w.quad([x0, y1 - 0.34, z + 0.14], [x1, y1 - 0.34, z + 0.14], [x1, y1 - 0.24, z], [x0, y1 - 0.24, z]).quad([x1, y1 - 0.36, z + 0.14], [x0, y1 - 0.36, z + 0.14], [x0, y1 - 0.26, z], [x1, y1 - 0.26, z]);
      w.rect(x0, y1 - 0.36, x1, y1 - 0.34, z + 0.14);
    }
    w.stream('detail');
    for (const x of at) w.box(x - 0.012, y1 - 0.38, -0.2, x + 0.012, y1 + 0.06, 0.2, 't');
    w.stream('core');
  } else for (const x of at.slice(1, -1)) rib(w, x - (s.rhythm ? 0.03 : 0.06), x + (s.rhythm ? 0.03 : 0.06), y0, y1 + 0.06, -deep, s.rhythm ? 0.05 : -0.3, 0.01);
  const q = c.frnd(c.wall.edge, 40 + c.level);
  if (q < 0.6) w.decal('leak', x0 + q * 2, 0.02, x0 + q * 2 + 0.9, y0 - 0.06, out, { seed: q, opacity: 0.9 });
}

const CRATE_DEEP = 0.55;

/** Measures of the boxes in a zone: front lip, splay at the sides, sill. */
const mould = (f: Front) => ({ lip: 0.05 + 0.06 * f.s.v[1]!, splay: (f.s.rhythm === 1 ? 0.09 : 0.16) + 0.14 * f.s.v[2]!, sill: (f.s.rhythm === 1 ? 0.42 : 0.62) + 0.34 * f.s.v[3]! });

/** Precast boxes, one per window. Rhythms: broad, slim, splayed to one side and back again on the next floor. */
export const crate: Family = {
  plan(f) {
    const { s, c, h, d } = f;
    const { lip, splay, sill } = mould(f);
    return row(f, lines(f, between(f, CRATE_DEEP, 0.13), [1.75, 1.18, 1.6][s.rhythm]! * d.bay, 0), sill, h - 0.36).map((b) => {
      const turn = s.rhythm === 2 ? ((c.level + b.i) % 2 ? 0.7 : -0.7) * splay : 0;
      return { ...b, what: b.what === 'unit' ? 'solid' : b.what, x0: b.x0 + lip + splay + turn, x1: b.x1 - lip - splay + turn };
    });
  },
  draw: crateWall,
  face: 0.29,
};

function crateWall(w: MeshWriter, f: Front, bays: readonly Bay[]): void {
  const { k, h, c } = f;
  const deep = CRATE_DEEP;
  body(w, k);
  const [x0, x1] = piers(w, f, 0.28, deep, 0.13);
  const n = bays.length;
  const { lip, splay } = mould(f);
  if (!f.down) shelf(w, x0, x1, 0, -deep, 0.28, false);
  dark(w).rect(x0, 0, x1, h, 0.2);
  for (const bay of bays) {
    const { what, i, x0: c0, x1: c1, y1: d1 } = bay;
    const d0 = what === 'door' ? 0.02 : bay.y0;
    const seed = hash(c.cell * 4 + c.wall.edge, c.level, i, 744);
    const out = 0.27 + 0.025 * seed;
    const mid = (c0 + c1) / 2;
    const half = (c1 - c0) / 2 + lip + splay;
    const shift = f.s.rhythm === 2 ? ((c.level + i) % 2 ? 0.7 : -0.7) * splay : 0;
    const [a, b] = [mid - shift - half + (i ? 0.01 : 0), mid - shift + half - (i < n - 1 ? 0.01 : 0)];
    const [e0, e1] = [0.012, h - 0.012];
    // The front lip is one frame, its splays fall back to a flat reveal around the pane.
    cast(w, k.body, k.color, seed, 0.18);
    w.rect(a, e0, a + lip, e1, out).rect(b - lip, e0, b, e1, out).rect(a + lip, e1 - lip, b - lip, e1, out).rect(a + lip, e0, b - lip, e0 + lip, out);
    const z = -deep + 0.14;
    w.quad([a + lip, e0 + lip, out], [b - lip, e0 + lip, out], [c1, d0, z], [c0, d0, z]);
    w.quad([c0, d1, z], [c1, d1, z], [b - lip, e1 - lip, out], [a + lip, e1 - lip, out]);
    w.quad([a + lip, e0 + lip, out], [c0, d0, z], [c0, d1, z], [a + lip, e1 - lip, out]);
    w.quad([c1, d0, z], [b - lip, e0 + lip, out], [b - lip, e1 - lip, out], [c1, d1, z]);
    if (what === 'door') {
      infill(w, f, bay, z - 0.125);
      continue;
    }
    cheek(w, c0, d0, d1, -deep, z, 1);
    cheek(w, c1, d0, d1, -deep, z, -1);
    shelf(w, c0, c1, d0, -deep, z, true);
    shelf(w, c0, c1, d1, -deep, z, false);
    infill(w, f, bay, -deep);
    // Sill flashing, turned down over the splay.
    w.stream('detail').surface(Mat.galvanised, 0x8f9496, { wear: 0.6 }).box(c0 - 0.03, d0 - 0.015, z - 0.05, c1 + 0.03, d0 + 0.012, z + 0.05, 'k').stream('core');
    if (seed < 0.4) w.decal('leak', a + 0.02, 0.02, a + 0.5, 0.5, out, { seed, opacity: 0.8 });
  }
}

const HOME_DEEP = 0.95;
const JAMB = 0.16;

/**
 * Balconies with upturned edges before deep glass. Rhythms: mostly all along, mostly halves, loggias behind the wall line.
 * From storey to storey some reach along part of the wall only, some were glazed in, some never built.
 */
export const terrace: Family = {
  plan(f) {
    const { s, c, h } = f;
    const at = lines(f, between(f, HOME_DEEP, 0.24), 1.55 * f.d.bay, s.rhythm === 0 ? 0 : 1);
    const n = at.length - 1;
    const [x0, x1] = [at[0]!, at[n]!];
    // Where there is no balcony, the bays are closed flush.
    const r = (i: number) => wallRnd(c.cell, c.wall.edge, 60 + i, c.level);
    const whole = c.door || r(0) < [0.42, 0.12, 0.8][s.rhythm]! || n < 2;
    const none = !whole && r(0) > 0.86;
    const left = c.level % 2 === 0;
    const share = 0.34 + 0.36 * r(1);
    const split = at[Math.max(1, Math.min(n - 1, Math.round(n * (left ? share : 1 - share))))]!;
    const [a, b] = whole ? [x0, x1] : none ? [x0, x0] : left ? [x0, split] : [split, x1];
    const kind = s.rhythm === 2 ? 'loggia' : !whole && r(2) < 0.4 ? 'garden' : 'balcony';
    const homes = row(f, at, 0.05, h - 0.24).map((o): Bay => {
      const shut = o.what !== 'door' && (o.x0 < a - 0.01 || o.x1 > b + 0.01);
      return shut ? { ...o, x0: o.x0 + JAMB, x1: o.x1 - JAMB, y0: 0.8 } : o;
    });
    return b - a > 0.4 ? [{ what: kind, i: -1, x0: a, x1: b, y0: 0, y1: 0.78 + 0.27 * s.v[1]! }, ...homes] : homes;
  },
  draw: terraceWall,
};

function terraceWall(w: MeshWriter, f: Front, all: readonly Bay[]): void {
  const { k, h, c, p } = f;
  const { edge } = c.wall;
  const deep = HOME_DEEP;
  const r = (i: number) => hash(c.cell * 4 + edge, c.level, i, 760);
  body(w, k);
  const [x0, x1] = piers(w, f, 0.04, deep, 0.24);
  const edgeOf = all.find((o) => o.i < 0);
  const bays = all.filter((o) => o.i >= 0);
  const [a, b] = edgeOf ? [edgeOf.x0, edgeOf.x1] : [x0, x0];
  const garden = edgeOf?.what === 'garden';
  const reach = edgeOf?.what === 'loggia' ? 0.1 : c.opposite < 5 ? 0.4 : 0.5 + 0.3 * f.s.v[2]! + 0.16 * r(8);
  const top = edgeOf?.y1 ?? 0.95;
  const [from, to] = [garden || a > x0 + 0.01, garden || b < x1 - 0.01];
  const o = { ...(from && { from: a }), ...(to && { to: b }), left: from || f.endL, right: to || f.endR };
  cast(w, k.body, k.color, r(0), 0.1);
  const rim = [[top - 0.05, reach], [top, reach - 0.05], [top, reach - 0.13], [top - 0.05, reach - 0.18]] as const;
  // The upstand's foot turns up in a cove, a deep one or a shallow one.
  const cove = 0.05 + 0.3 * f.s.v[3]!;
  if (!edgeOf) belt(w, p, 0, 0.2, -0.1, 0.02, { left: f.endL, right: f.endR });
  else if (reach > 0.2) sweep(w, p, [[-0.2, -0.02], [-0.2, reach - 0.12 - cove], [-0.2 + cove * 0.3, reach - cove * 0.4], [-0.2 + cove, reach], ...rim, [0.08, reach - 0.18], [0.03, reach - 0.24], [0.03, 0]], o);
  else sweep(w, p, [[0, -0.12], [0, reach], ...rim, [0.03, reach - 0.18]], o);
  w.surface(Mat.paving, 0x6a6a66, { wear: 0.8 });
  shelf(w, x0, x1, 0.03, -deep, reach > 0.2 ? 0 : reach - 0.18, true);
  plane(w, k);
  shelf(w, x0, x1, h - 0.22, -deep, 0.04, false);
  belt(w, p, h - 0.22, h, -0.05, 0.04, { left: f.endL, right: f.endR, under: false });
  if (garden) glazedIn(w, f, a, b, top, h - 0.22, reach - 0.12);
  // Steel tube above the edge.
  else if (edgeOf) rails(w, p.w, a, b, top, reach);
  for (const bay of bays) {
    if (bay.y0 < 0.8) {
      infill(w, f, bay, -deep);
      continue;
    }
    // Closed bay between two balconies: a boxed window over a panel.
    const [m0, m1] = [bay.x0, bay.x1];
    const [u, v] = [m0 - JAMB, m1 + JAMB];
    cast(w, k.plane, k.planeColor, r(20 + bay.i));
    w.rect(u, 0.03, v, 0.8, -0.1).rect(u, 0.8, m0, h - 0.22, -0.1).rect(m1, 0.8, v, h - 0.22, -0.1);
    cheek(w, m0, 0.8, h - 0.22, -0.32, -0.1, 1);
    cheek(w, m1, 0.8, h - 0.22, -0.32, -0.1, -1);
    shelf(w, m0, m1, 0.8, -0.32, -0.1, true);
    if (Math.abs(v - a) < 0.01) cheek(w, v, 0.03, h - 0.22, -deep, -0.1, 1);
    if (Math.abs(u - b) < 0.01) cheek(w, u, 0.03, h - 0.22, -deep, -0.1, -1);
    infill(w, f, bay, -0.32);
  }
  // Party walls between flats.
  body(w, k);
  cuts(bays.map((q) => (q.y0 < 0.8 ? q : { ...q, x0: q.x0 - JAMB }))).forEach((x, i) => {
    if (i % 2 === (c.crnd(65) < 0.5 ? 0 : 1) && x > a + 0.1 && x < b - 0.1) rib(w, x - 0.09, x + 0.09, 0.03, h - 0.22, -deep, Math.max(0.02, reach - 0.24), 0.03);
  });
  if (edgeOf && r(1) < 0.45) {
    // A lamp under the slab, on for some.
    const x = a + (b - a) * (0.25 + 0.5 * r(2));
    lit(w, r(3) < 0.6 ? 0xffd2a0 : COOL, r(4) < 0.5 ? 0.6 : 0).cylinder(x, h - 0.27, -deep + 0.4, h - 0.2, 0.1, 0.1, 10, 'both');
  }
  if (edgeOf && r(5) < 0.5) w.decal('leak', a + (b - a) * r(6) * 0.7, 0.04, a + (b - a) * r(6) * 0.7 + 0.8, top - 0.03, reach, { seed: r(7), opacity: 0.9 });
}

/** Steel tube on short posts above the edge of a balcony. */
function rails(w: MeshWriter, wide: number, a: number, b: number, top: number, reach: number): void {
  w.stream('detail').surface(Mat.steel, 0x8f9496, { wear: 0.5 });
  const [ra, rb] = [Math.max(a, 0.1), Math.min(b, wide - 0.1)];
  const posts = modules(ra, rb, 1.5);
  for (let i = 0; i <= posts; i++) w.box(ra + ((rb - ra) * i) / posts - 0.014, top - 0.01, reach - 0.105, ra + ((rb - ra) * i) / posts + 0.014, top + 0.17, reach - 0.077, 'tb');
  w.box(ra, top + 0.15, reach - 0.115, rb, top + 0.195, reach - 0.07, '').stream('core');
}

/** Balcony its owners closed with whatever windows they came by. */
function glazedIn(w: MeshWriter, f: Front, a: number, b: number, y0: number, y1: number, z: number): void {
  const { c, k } = f;
  const r = (i: number) => hash(c.cell * 4 + c.wall.edge, c.level, i, 761);
  const n = modules(a, b, 0.7 + 0.5 * r(0));
  for (let i = 0; i < n; i++) {
    const q = r(1 + i);
    if (q < 0.5) w.surface(Mat.window, 0x3a3e40, { seed: q * 2, wear: 0.6 });
    else if (q < 0.85) w.surface(Mat.glassFrosted, 0x7f8788, { seed: q, wear: 0.7 });
    else w.surface(Mat.metal, 0x8a8c88, { seed: q, wear: 0.8 });
    w.rect(a + ((b - a) * i) / n, y0, a + ((b - a) * (i + 1)) / n, y1, z, [0, 0, 1, 1]);
  }
  w.surface(Mat.glassFrosted, 0x6a7274, { seed: r(20), wear: 0.7 });
  cheek(w, a, y0, y1, -0.05, z, -1);
  cheek(w, b, y0, y1, -0.05, z, 1);
  frames(w, k, a, y0, b, y1, z, n);
}

/** Board-marked planes. Rhythms: one tall slot, a scatter of punched windows, a boxed-out oriel. */
export const blank: Family = {
  plan(f) {
    const { h, s, c } = f;
    const { edge } = c.wall;
    const r = (i: number) => hash(c.cell * 4 + edge, c.level, i, 770);
    const [x0, x1] = field(f);
    const room = x1 - x0;
    const m = (x0 + x1) / 2;
    if (c.door) return [{ what: 'door', i: 0, x0: m - 0.65, x1: m + 0.65, y0: 0, y1: 2.6 }];
    if (room < 1.1) return fitting(f, x0, x1, 1);
    const out: Bay[] = [];
    if (s.rhythm === 0) {
      const wide = Math.min(room - 0.3, 0.55 + 1.1 * s.v[1]!);
      const at = x0 + wide / 2 + 0.1 + (room - wide - 0.2) * wallRnd(c.cell, edge, 51);
      out.push({ what: fills(f, 1)[0]!, i: 0, x0: at - wide / 2, x1: at + wide / 2, y0: 0, y1: h });
      const small = at < m ? x1 - 0.9 : x0 + 0.2;
      if (room > 3 && r(1) < 0.6) out.push({ what: r(9) < 0.5 ? 'frost' : 'louvre', i: 1, x0: small, x1: small + 0.6, y0: 1.5, y1: 2.25 });
    } else if (s.rhythm === 2 && room > 2.2 && c.opposite > 4) {
      const wide = Math.min(room - 0.3, 1.7 + 0.9 * r(60));
      const a = x0 + 0.15 + (room - 0.3 - wide) * (c.level % 2 ? 0.1 + 0.25 * r(61) : 0.9 - 0.25 * r(61));
      const kind = fills(f, 1)[0]!;
      out.push({ what: 'oriel', i: -1, x0: a, x1: a + wide, y0: 0.34, y1: h - 0.38 });
      out.push({ what: kind === 'unit' ? 'room' : kind === 'louvre' ? 'frost' : kind, i: 5, x0: a + 0.13, x1: a + wide - 0.13, y0: 0.89, y1: h - 0.51 });
    } else {
      // Rooms of every size behind the wall, so windows of every size in it.
      const kinds = fills(f, 4);
      let x = x0 + 0.12 + 0.6 * r(2) * Math.min(1, room / 3);
      for (let i = 0; i < 4; i++) {
        const wide = 0.5 + 1.15 * r(10 + i) ** 1.6;
        if (x + wide > x1 - 0.1) break;
        const kind = kinds[i]!;
        if (kind !== 'solid') out.push({ what: wide < 0.7 && kind === 'unit' ? 'room' : kind, i, x0: x, x1: x + wide, y0: wide < 0.7 ? 1.4 + 0.3 * r(30 + i) : r(30 + i) < 0.3 ? 0.5 : 0.85 + 0.3 * r(30 + i), y1: 2.62 - (r(20 + i) < 0.25 ? 0.5 : 0) });
        x += wide + 0.45 + 1.1 * r(50 + i);
      }
      if (!out.length) out.push(...fitting(f, x0, x1, 1));
    }
    return out.sort((q, o) => q.x0 - o.x0);
  },
  draw: blankWall,
  face: 0.01,
};

/** The wall between its corners. */
const field = ({ p }: Front): readonly [number, number] => [0.3, p.w - 0.3];

function blankWall(w: MeshWriter, f: Front, bays: readonly Bay[]): void {
  const { k, h, c, p } = f;
  const r = (i: number) => hash(c.cell * 4 + c.wall.edge, c.level, i, 771);
  const [x0, x1] = field(f);
  // Corners in one piece, the field in panels.
  body(w, k);
  sweep(w, p, [[0, 0], [h - 0.012, 0]], { to: x0 });
  sweep(w, p, [[0, 0], [h - 0.012, 0]], { from: x1 });
  const box = bays.find((o) => o.what === 'oriel');
  const deep = 0.42;
  let x = x0;
  const seed = r(3);
  const small = bays.length === 1 && isFitting(bays[0]!);
  for (const o of [...(box || small ? [] : bays), null]) {
    pour(w, k.plane, k.planeColor, x, 0, o ? o.x0 : x1, h, 0, seed + x);
    if (!o) break;
    if (o.y0 > 0) pour(w, k.plane, k.planeColor, o.x0, 0, o.x1, o.y0, 0, seed + x + 0.3);
    if (o.y1 < h) pour(w, k.plane, k.planeColor, o.x0, o.y1, o.x1, h, 0, seed + x + 0.6);
    body(w, k);
    if (o.what === 'door') infill(w, f, o, -0.1);
    else {
      cheek(w, o.x0, o.y0, o.y1, -deep, 0, 1);
      cheek(w, o.x1, o.y0, o.y1, -deep, 0, -1);
      const lift = o.y0 ? 0.07 : 0.02;
      if (o.y0 > 0 || !f.down) w.quad([o.x0, o.y0, 0], [o.x1, o.y0, 0], [o.x1, o.y0 + lift, -deep], [o.x0, o.y0 + lift, -deep]);
      if (o.y1 < h || !f.up) shelf(w, o.x0, o.x1, o.y1, -deep, 0, false);
      infill(w, f, { ...o, y0: o.y0 ? o.y0 + 0.05 : 0 }, -deep);
      if (o.y0) w.decal('leak', o.x0 - 0.05, Math.max(0, o.y0 - 1.2), o.x1 + 0.05, o.y0, 0.008, { seed: r(4), opacity: 0.75 });
    }
    x = o.x1;
  }
  const pane = bays.find((o) => o.i === 5);
  if (box && pane) oriel(w, f, box, pane);
  if (small) fit(w, f, bays[0]!, 0.01);
  const e = r(5);
  if (e < 0.6) {
    const wide = 0.7 + r(6) * 1.4;
    const at = x0 + (x1 - x0 - wide) * r(7);
    w.decal('leak', at, h * 0.1, at + wide, h, 0.009, { seed: r(8), opacity: 0.55 + 0.4 * e });
  }
}

/** Concrete box hung on the wall, glazed in front. */
function oriel(w: MeshWriter, f: Front, { x0: a, x1: b, y0, y1 }: Bay, pane: Bay): void {
  const { k, c } = f;
  const r = (i: number) => hash(c.cell * 4 + c.wall.edge, c.level, i, 772);
  const z1 = 0.5 + 0.25 * r(62);
  const t = 0.13;
  cast(w, k.body, k.color, r(63));
  // Hood, cheeks and a sloping foot.
  w.box(a, y1 - t, 0, b, y1, z1, 'k').box(a, y0, 0.02, a + t, y1 - t, z1, 'tkb').box(b - t, y0, 0.02, b, y1 - t, z1, 'tkb');
  w.quad([a, y0 - 0.16, 0], [b, y0 - 0.16, 0], [b, y0, z1], [a, y0, z1]);
  w.quad([a, y0 - 0.16, 0], [a, y0, z1], [a, y0, 0], [a, y0, 0]).quad([b, y0, z1], [b, y0 - 0.16, 0], [b, y0, 0], [b, y0, 0]);
  w.rect(a + t, y0, b - t, pane.y0, z1 - 0.02);
  shelf(w, a + t, b - t, pane.y0, z1 - 0.2, z1 - 0.02, true);
  infill(w, f, pane, z1 - 0.2);
  w.stream('detail').surface(Mat.galvanised, 0x8f9496, { wear: 0.6 }).box(a - 0.03, y1, 0, b + 0.03, y1 + 0.025, z1 + 0.04, 'k').stream('core');
  w.decal('leak', a, 0.02, b, y0 - 0.02, 0.01, { seed: r(64), opacity: 0.8 });
}
