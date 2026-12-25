import { Mat, type MeshWriter } from '../../../../engine';
import { hash } from '../../../../model';
import { did, type Feature, jambs, type Opening, pierced, type Rect, stain } from '../../plan';
import { choose } from '../common/variety';
import { fit, fitting } from './additions';
import { clad } from './clad';
import { wallRnd } from './design';
import { cuts, infill, tiles } from './fills';
import { body, cast, COOL, dark, lit, metal, plane } from './look';
import { type End, sweep } from './outline';
import { rect } from './planned';
import { fillOf, type Kind } from './rules';
import { type Bay, between, type Family, type Front, frames, modules, piers } from './shaft';
import { bar, belt, boss, cheek, course, rib, shelf } from './solids';

const FIN_DEEP = 0.62;
const capped = (f: Front): boolean => f.s.at === f.s.of - 1 || !f.up;
/** Glass runs through every other floor of a broad zone. */
const through = (f: Front): boolean => f.rhythm === 2 && f.s.of >= 3 && f.s.at % 2 === 1 && !f.c.door;

/** Spandrel, and how far the ribs stand out: less towards the top of the tower. */
const breast = (f: Front): number => Math.max(0.3, 0.45 + 0.4 * f.s.v[1]! + 0.4 * f.d.b.rnd(1500 + f.c.level) + f.lift);
const ribs = (f: Front): number => (0.22 + 0.34 * f.d.b.rnd(151)) * (1.15 - 0.45 * (f.t.under / f.t.floors));

/** Giant ribs over a whole zone, tied by a deep beam at its head. Rhythms: even, wide and narrow, broad with two-storey glass. */
export const fins: Family = {
  plan: (f) => tiles(f, between(f, FIN_DEEP, 0.26), through(f) ? 0 : breast(f) + 0.1, capped(f) ? f.h - 0.62 : f.h),
  draw: finWall,
  face: 0.3,
  deep: FIN_DEEP,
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
  const half = [0.09, 0.08, 0.15][f.rhythm]! + 0.07 * s.v[2]!;
  body(w, k);
  for (const x of cuts(bays)) {
    rib(w, x - half, x + half, 0.012, y1, -deep, out, 0.04);
    // Shuttered joint per lift.
    if (f.rhythm === 2) for (const e of [-1, 1]) w.box(x + e * (half - 0.05) - 0.012, 0.02, out - 0.012, x + e * (half - 0.05) + 0.012, y1, out + 0.012, 'ktb');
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

/** Lower and upper edge of a ribbon of windows; no floor is quite as open as the next. */
function ribbon({ rhythm, s, d, c, lift }: Front): readonly [number, number] {
  const head = [2.8, 2.66, 2.9][rhythm]! + 0.14 * s.v[2]! - 0.45 * d.b.rnd(1540 + c.level) ** 2;
  return [Math.max(0.3, Math.min(head - 0.6, [0.86, 1.2, 0.6][rhythm]! + 0.2 * s.v[1]! + 0.6 * d.b.rnd(1500 + c.level) + lift)), head];
}

const BAND_DEEP = 0.56;

/** Ribbon windows between precast spandrels. Rhythms: plain, high spandrels under sun blades, low ones with thin fins. */
export const bands: Family = {
  plan(f) {
    const [y0, y1] = ribbon(f);
    const bays = tiles(f, between(f, BAND_DEEP, 0.22), y0, y1 + 0.06, { stray: 0.7 });
    // On some storeys the ribbon stops short of a corner.
    const r = wallRnd(f.c.cell, f.c.wall.edge, 80, f.c.level);
    const end = r < 0.22 ? 0 : r < 0.44 ? bays.length - 1 : -1;
    return bays.length < 2 ? bays : bays.map((b) => (b.i === end && b.what !== 'door' ? { ...b, what: 'blind' } : b));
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
  // Castings of many years: where one was replaced it shows.
  const spread = k.skin === 'cast' ? 0.36 : undefined;
  for (let i = 0; i + 1 < spans.length; i++) {
    const [from, to] = [spans[i], spans[i + 1]];
    if (door >= 0 && from === (door ? at[door] : undefined) && to === (door + 1 < at.length - 1 ? at[door + 1] : undefined)) continue;
    const g = 0.009;
    const o = { ...(from !== undefined && { from: from + g }), ...(to !== undefined && { to: to - g }), left: from === undefined ? ends.left : door >= 0, right: to === undefined ? ends.right : door >= 0 };
    const tone = hash(c.cell * 4 + c.wall.edge, c.level, i, 743);
    cast(w, k.body, k.color, tone, spread);
    course(w, p, 0, y0, -deep, out, { ...o, under: !f.down });
    cast(w, k.body, k.color, 1 - tone, spread);
    course(w, p, y1, h - 0.012, -deep, out, { ...o, over: !f.up });
  }
  dark(w);
  if (door < 0) sweep(w, p, [[0, out - 0.05], [y0 - 0.06, out - 0.05]]);
  sweep(w, p, [[y1 + 0.07, out - 0.05], [h, out - 0.05]]);
  for (const b of bays) {
    if (b.what !== 'blind') infill(w, f, b, -deep);
    else {
      cast(w, k.body, k.color, hash(c.cell * 4 + c.wall.edge, c.level, 745));
      w.box(b.x0 + 0.01, y0, -deep, b.x1 - 0.01, y1 + 0.07, f.rhythm === 1 ? -0.15 : out - 0.02, 'tbk');
    }
  }
  // Metal sill with its upstand.
  metal(w, k);
  if (door < 0) bar(w, x0, x1, y0 - 0.005, y0 + 0.05, -deep, -deep + 0.12, 0.01);
  if (f.rhythm === 1) {
    for (const z of [-0.12, 0.08]) {
      w.quad([x0, y1 - 0.34, z + 0.14], [x1, y1 - 0.34, z + 0.14], [x1, y1 - 0.24, z], [x0, y1 - 0.24, z]).quad([x1, y1 - 0.36, z + 0.14], [x0, y1 - 0.36, z + 0.14], [x0, y1 - 0.26, z], [x1, y1 - 0.26, z]);
      w.rect(x0, y1 - 0.36, x1, y1 - 0.34, z + 0.14);
    }
    w.stream('detail');
    for (const x of at) w.box(x - 0.012, y1 - 0.38, -0.2, x + 0.012, y1 + 0.06, 0.2, 't');
    w.stream('core');
  } else for (const x of at.slice(1, -1)) rib(w, x - (f.rhythm ? 0.03 : 0.06), x + (f.rhythm ? 0.03 : 0.06), y0, y1 + 0.06, -deep, f.rhythm ? 0.05 : -0.3, 0.01);
  // In some zones uprights tie the bands together.
  if (f.d.b.rnd(1560 + s.zone) < 0.5) {
    body(w, k);
    const half = 0.05 + 0.1 * s.v[4]!;
    for (const x of joints) rib(w, x - half, x + half, 0, h, -deep, out + 0.06 + 0.2 * s.v[0]!, 0.02);
  }
  const q = c.frnd(c.wall.edge, 40 + c.level);
  if (q < 0.6) w.decal('leak', x0 + q * 2, 0.02, x0 + q * 2 + 0.9, y0 - 0.06, out, { seed: q, opacity: 0.9 });
}

const CRATE_DEEP = 0.55;
const CLOSED = [['loggia', 0.36], ['louvre', 0.26], ['blocks', 0.2], ['solid', 0.18]] as const;

/** Measures of the boxes in a zone: front lip, splay at the sides, sill. */
const mould = (f: Front) => ({ lip: 0.05 + 0.06 * f.s.v[1]!, splay: (f.rhythm === 1 ? 0.09 : 0.16) + 0.14 * f.s.v[2]!, sill: Math.max(0.3, (f.rhythm === 1 ? 0.42 : 0.62) + 0.2 * f.s.v[3]! + 0.36 * f.d.b.rnd(1500 + f.c.level) + f.lift) });

/** A box that fills its wall may go on over the next storey. */
const joined = ({ s }: Front, { o }: Bay, alone: boolean) => ({ u: alone && !!o?.on.u && s.at < s.of - 1, d: alone && !!o?.on.d && s.at > 0 });

/** Precast boxes, one per window. Rhythms: broad, slim, splayed to one side and back again on the next floor. */
export const crate: Family = {
  plan(f) {
    const { c, h } = f;
    const { lip, splay, sill } = mould(f);
    return tiles(f, between(f, CRATE_DEEP, 0.13), sill, h - 0.36, { wall: 1 }).map((b, _, all) => {
      const on = joined(f, b, all.length < 2);
      const long = on.u || on.d;
      const turn = !long && f.rhythm === 2 && b.x1 - b.x0 > 1 ? ((c.level + b.i) % 2 ? 0.7 : -0.7) * splay : 0;
      const side = lip + Math.min(splay, Math.max(0, (b.x1 - b.x0 - 0.3) / 2 - lip));
      const [x0, x1] = [b.x0 + side + turn, b.x1 - side + turn];
      // Some boxes narrow to one side, or have a high sill; floors at work after dark keep all their glass.
      const r = (i: number) => wallRnd(c.cell, c.wall.edge, 70 + b.i * 3 + i, c.level);
      const free = !long && b.what !== 'door' && !f.late;
      const by = free && x1 - x0 > 1.1 && r(0) < 0.4 ? (x1 - x0) * (0.25 + 0.25 * r(1)) : 0;
      const y0 = on.d ? 0 : free && r(0) > 0.72 ? b.y0 + 0.3 + 0.4 * r(1) : b.y0;
      // Boxes are deep: what closes one is set back, or left out.
      const what = b.what === 'unit' ? 'louvre' : b.what === 'solid' || b.what === 'blind' ? choose(CLOSED, b.o?.r(103) ?? r(1)) : b.what;
      return { ...b, what, x0: r(2) < 0.5 ? x0 + by : x0, x1: r(2) < 0.5 ? x1 : x1 - by, y0, y1: on.u ? h : b.y1 };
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
  const { lip } = mould(f);
  const cells = tiles(f, [x0, x1], 0, h);
  if (!f.down) shelf(w, x0, x1, 0, -deep, 0.28, false);
  for (const bay of bays) {
    const { what, i, x0: c0, x1: c1, y1: d1 } = bay;
    const d0 = what === 'door' ? 0.02 : bay.y0;
    const seed = hash(c.cell * 4 + c.wall.edge, c.level, i, 744);
    const out = 0.27 + 0.025 * seed;
    const cell = cells[i]!;
    const [a, b] = [cell.x0 + (i ? 0.01 : 0), cell.x1 - (i < n - 1 ? 0.01 : 0)];
    const on = joined(f, bay, n < 2);
    const [e0, e1] = [on.d ? 0 : 0.012, on.u ? h : h - 0.012];
    const [foot, head] = [on.d ? 0 : lip, on.u ? 0 : lip];
    // Shadow in the joints; the front lip is one frame, its splays fall back to a flat reveal around the pane.
    pierced(dark(w), { x0: i ? a - 0.01 : a, y0: 0, x1: i < n - 1 ? b + 0.01 : b, y1: h }, [{ x0: a + lip / 2, y0: e0 + foot / 2, x1: b - lip / 2, y1: e1 - head / 2 }], out - 0.03);
    cast(w, k.body, k.color, seed, 0.18);
    w.rect(a, e0, a + lip, e1, out).rect(b - lip, e0, b, e1, out);
    const z = -deep + 0.14;
    if (!on.d) w.rect(a + lip, e0, b - lip, e0 + lip, out).quad([a + lip, e0 + lip, out], [b - lip, e0 + lip, out], [c1, d0, z], [c0, d0, z]);
    if (!on.u) w.rect(a + lip, e1 - lip, b - lip, e1, out).quad([c0, d1, z], [c1, d1, z], [b - lip, e1 - lip, out], [a + lip, e1 - lip, out]);
    w.quad([a + lip, e0 + foot, out], [c0, d0, z], [c0, d1, z], [a + lip, e1 - head, out]);
    w.quad([c1, d0, z], [b - lip, e0 + foot, out], [b - lip, e1 - head, out], [c1, d1, z]);
    if (what === 'door') {
      infill(w, f, bay, z - 0.125);
      continue;
    }
    cheek(w, c0, d0, d1, -deep, z, 1);
    cheek(w, c1, d0, d1, -deep, z, -1);
    if (!on.d) shelf(w, c0, c1, d0, -deep, z, true);
    if (!on.u) shelf(w, c0, c1, d1, -deep, z, false);
    infill(w, f, bay, -deep);
    // Sill flashing, turned down over the splay.
    if (!on.d) w.stream('detail').surface(Mat.galvanised, 0x8f9496, { wear: 0.6 }).box(c0 - 0.03, d0 - 0.015, z - 0.05, c1 + 0.03, d0 + 0.012, z + 0.05, 'k').stream('core');
    if (seed < 0.4) w.decal('leak', a + 0.02, 0.02, a + 0.5, 0.5, out, { seed, opacity: 0.8 });
  }
}

const HOME_DEEP = 0.95;
const JAMB = 0.16;

/**
 * Balconies with upturned edges before deep glass. Rhythms: mostly all along, mostly halves, loggias behind the wall line.
 * From storey to storey some reach along part of the wall only, some have a balustrade instead, some were glazed in or never built.
 */
export const terrace: Family = {
  plan(f) {
    const { s, c, h } = f;
    const flats = tiles(f, between(f, HOME_DEEP, 0.24), 0.05, h - 0.24, { usual: 'room', stray: 0.6 });
    const n = flats.length;
    if (!n) return [];
    const at = [flats[0]!.x0, ...flats.map((o) => o.x1)];
    const [x0, x1] = [at[0]!, at[n]!];
    // Where there is no balcony, the bays are closed flush.
    const r = (i: number) => wallRnd(c.cell, c.wall.edge, 60 + i, c.level);
    const whole = c.door || r(0) < [0.42, 0.12, 0.8][f.rhythm]! || n < 2;
    const none = !whole && r(0) > 0.86;
    const left = c.level % 2 === 0;
    const share = 0.34 + 0.36 * r(1);
    const split = at[Math.max(1, Math.min(n - 1, Math.round(n * (left ? share : 1 - share))))]!;
    const [a, b] = whole ? [x0, x1] : none ? [x0, x0] : left ? [x0, split] : [split, x1];
    const kind = !c.door && r(2) < (whole ? 0.18 : 0.4) ? 'garden' : r(4) < 0.36 ? 'slab' : f.rhythm === 2 ? 'loggia' : 'balcony';
    const homes = flats.map((o): Bay => {
      if (o.what === 'door') return o;
      if (o.x0 < a - 0.01 || o.x1 > b + 0.01) return { ...o, x0: o.x0 + JAMB, x1: o.x1 - JAMB, y0: 0.8 };
      // Next to the way out, a room may have a window over a low wall.
      return n > 1 && wallRnd(c.cell, c.wall.edge, 64 + o.i, c.level) < 0.4 ? { ...o, y0: 0.45 + 0.3 * r(3) } : o;
    });
    return b - a > 0.4 ? [{ what: kind, i: -1, x0: a, x1: b, y0: 0, y1: kind === 'slab' ? 0.16 : 0.62 + 0.27 * s.v[1]! + 0.28 * r(5) }, ...homes] : homes;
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
  const reach = f.rhythm === 2 ? 0.1 : c.opposite < 5 ? 0.4 : 0.45 + 0.25 * f.s.v[2]! + 0.32 * r(8);
  const top = edgeOf?.y1 ?? 0.95;
  const [from, to] = [garden || a > x0 + 0.01, garden || b < x1 - 0.01];
  const o = { ...(from && { from: a }), ...(to && { to: b }), left: from || f.endL, right: to || f.endR };
  cast(w, k.body, k.color, r(0), 0.1);
  const rim = [[top - 0.05, reach], [top, reach - 0.05], [top, reach - 0.13], [top - 0.05, reach - 0.18]] as const;
  // The upstand's foot turns up in a cove, a deep one or a shallow one.
  const cove = 0.05 + (edgeOf?.what === 'slab' ? 0.15 : 0.3) * f.s.v[3]!;
  if (!edgeOf) belt(w, p, 0, 0.2, -0.1, 0.02, { left: f.endL, right: f.endR });
  else if (reach > 0.2) sweep(w, p, [[-0.2, -0.02], [-0.2, reach - 0.12 - cove], [-0.2 + cove * 0.3, reach - cove * 0.4], [-0.2 + cove, reach], ...rim, [0.08, reach - 0.18], [0.03, reach - 0.24], [0.03, 0]], o);
  else sweep(w, p, [[0, -0.12], [0, reach], ...rim, [0.03, reach - 0.18]], o);
  if (edgeOf) edging(w, f, a, b, reach > 0.2 ? cove - 0.19 : 0.02, top - 0.06, reach);
  w.surface(Mat.paving, 0x6a6a66, { wear: 0.8 });
  shelf(w, x0, x1, 0.03, -deep, reach > 0.2 ? 0 : reach - 0.18, true);
  plane(w, k);
  shelf(w, x0, x1, h - 0.22, -deep, 0.04, false);
  belt(w, p, h - 0.22, h, -0.05, 0.04, { left: f.endL, right: f.endR, under: false });
  if (garden) glazedIn(w, f, a, b, top, h - 0.22, reach - 0.12);
  else if (edgeOf?.what === 'slab') balustrade(w, f, a, b, top, reach - 0.09);
  // Steel tube above the edge.
  else if (edgeOf) rails(w, p.w, a, b, top, reach);
  for (const bay of bays) {
    if (bay.y0 < 0.8) {
      if (bay.y0 > 0.1) boss(cast(w, k.plane, k.planeColor, r(40 + bay.i)), bay.x0, 0.03, bay.x1, bay.y0, -deep, -deep + 0.09, 0.02);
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

/** Joints between the castings of a balcony's edge, spouts that drain it, and what ran down below them. */
function edging(w: MeshWriter, f: Front, a: number, b: number, y0: number, y1: number, z: number): void {
  const r = (i: number) => hash(f.c.cell * 4 + f.c.wall.edge, f.c.level, i, 762);
  w.stream('detail');
  dark(w);
  const n = modules(a, b, 1.3 + 0.9 * f.s.v[0]!);
  for (let i = 1; i < n; i++) w.rect(a + ((b - a) * i) / n - 0.012, y0, a + ((b - a) * i) / n + 0.012, y1, z + 0.003);
  for (let i = 0; i < Math.min(2, n); i++) {
    if (r(i) < 0.3 || b - a < 1) continue;
    const x = a + 0.3 + (b - a - 0.6) * ((i + r(2 + i)) / 2);
    w.surface(Mat.metal, 0x6f7476, { wear: 0.8 }).tube([[x, y0 + 0.22, z - 0.03], [x, y0 + 0.2, z + 0.17]], 0.035, 6);
    w.decal('leak', x - 0.22, y0, x + 0.22, y0 + 0.24, z, { seed: r(4 + i), opacity: 0.9 });
  }
  w.stream('core');
}

/** Steel tube on short posts above the edge of a balcony. */
function rails(w: MeshWriter, wide: number, a: number, b: number, top: number, reach: number): void {
  w.stream('detail').surface(Mat.steel, 0x8f9496, { wear: 0.5 });
  const [ra, rb] = [Math.max(a, 0.1), Math.min(b, wide - 0.1)];
  const posts = modules(ra, rb, 1.5);
  for (let i = 0; i <= posts; i++) w.box(ra + ((rb - ra) * i) / posts - 0.014, top - 0.01, reach - 0.105, ra + ((rb - ra) * i) / posts + 0.014, top + 0.17, reach - 0.077, 'tb');
  w.box(ra, top + 0.15, reach - 0.115, rb, top + 0.195, reach - 0.07, '').stream('core');
}

/** Handrail on flat bars, or on sheets of etched glass. */
function balustrade(w: MeshWriter, { d, p }: Front, a: number, b: number, y0: number, z: number): void {
  const [x0, x1, y1] = [Math.max(a, 0.1), Math.min(b, p.w - 0.1), 1.08];
  const both = (l: number, r: number, foot: number) => w.rect(l, foot, r, y1, z).quad([r, foot, z - 0.012], [l, foot, z - 0.012], [l, y1, z - 0.012], [r, y1, z - 0.012]);
  w.stream('detail');
  if (d.b.rnd(192) < 0.5) {
    const n = modules(x0, x1, 1.1);
    w.surface(Mat.glassFrosted, 0x76827f, { seed: d.b.rnd(193), wear: 0.5 });
    for (let i = 0; i < n; i++) both(x0 + ((x1 - x0) * i) / n + 0.02, x0 + ((x1 - x0) * (i + 1)) / n - 0.02, y0 + 0.06);
  } else {
    const n = modules(x0, x1, 0.15);
    dark(w);
    for (let i = 0; i <= n; i++) both(x0 + ((x1 - x0) * i) / n - 0.012, x0 + ((x1 - x0) * i) / n + 0.012, y0);
  }
  w.surface(Mat.steel, 0x8f9496, { wear: 0.5 }).box(x0 - 0.02, y1, z - 0.035, x1 + 0.02, y1 + 0.04, z + 0.025, '').stream('core');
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

/** Board-marked planes with windows cast into them where the rooms behind wanted one; slots, boxed-out rooms and recesses over several floors. */
export const blank: Family = {
  plan(f) {
    const { drafted: s } = f;
    const [x0, x1] = field(f);
    const cut = <T extends Rect>(q: T): T => ({ ...q, x0: Math.max(q.x0, x0), x1: Math.min(q.x1, x1) });
    const parts = s.features.filter((q) => q.z).map(cut).filter((q) => q.x1 - q.x0 > 0.9);
    const wide = (q: Rect) => q.x1 - q.x0 > 0.36;
    const holes = s.openings.filter((o) => !o.z || parts.some((q) => q.z === o.z)).map(cut).filter(wide);
    const out: Bay[] = [
      ...parts.map((part): Bay => ({ what: part.what, i: -1, part, ...rect(part) })),
      ...holes.map((o, i): Bay => ({ what: fillOf(o, 'glass'), i, o, ...rect(o), ...(o.kind === 'door' && { y0: 0 }) })),
      ...holes.flatMap((o, i): Bay[] => {
        const at = did(o, 'cooler')?.at;
        return at && at.x0 > x0 && at.x1 < x1 ? [{ what: 'cooler', i: 20 + i, ...rect(at) }] : [];
      }),
    ];
    return out.length ? out : fitting(f, x0, x1, 1);
  },
  draw: blankWall,
  face: 0.01,
};

/** The wall between its corners. */
const field = ({ p }: Front): readonly [number, number] => {
  const corner = (e: End) => (e.kind === 'straight' && !e.cut ? 0 : 0.3);
  return [corner(p.left), p.w - corner(p.right)];
};

function blankWall(w: MeshWriter, f: Front, bays: readonly Bay[]): void {
  const { k, h, c, p, drafted } = f;
  const r = (i: number) => hash(c.cell * 4 + c.wall.edge, c.level, i, 771);
  const [x0, x1] = field(f);
  body(w, k);
  sweep(w, p, [[0, 0], [h - 0.012, 0]], { to: x0 });
  sweep(w, p, [[0, 0], [h - 0.012, 0]], { from: x1 });
  const holes = bays.filter((b) => b.o);
  const parts = bays.filter((b) => b.part);
  clad(w, f, [x0, 0, x1, h], 0, r(3), [...holes.filter((b) => !b.o!.z), ...parts]);
  for (const b of parts) pushed(w, f, b, b.part!, holes.filter((q) => q.o!.z === b.part!.z));
  for (const b of holes) hole(w, f, b, b.o!);
  for (const b of bays) if (!b.o && !b.part) fit(w, f, b, 0.01);
  for (const m of drafted.marks) stain(w, m);
  const e = r(5);
  if (e < 0.6) {
    const wide = 0.7 + r(6) * 1.4;
    const at = x0 + (x1 - x0 - wide) * r(7);
    w.decal('leak', at, h * 0.1, at + wide, h, 0.009, { seed: r(8), opacity: 0.55 + 0.4 * e });
  }
}

/** Reveal with a sill that sheds water, and what stands behind it. */
function hole(w: MeshWriter, f: Front, b: Bay, { z, reveal, on }: Opening<Kind>): void {
  const { x0, y0, x1, y1 } = b;
  if (b.what === 'door') return infill(w, f, b, z - 0.1);
  const back = z - reveal;
  body(w, f.k);
  if (!on.l) cheek(w, x0, y0, y1, back, z, 1);
  if (!on.r) cheek(w, x1, y0, y1, back, z, -1);
  if (!on.u) shelf(w, x0, x1, y1, back, z, false);
  const lift = on.d ? 0 : 0.07;
  if (!on.d) {
    w.quad([x0, y0, z], [x1, y0, z], [x1, y0 + lift, back], [x0, y0 + lift, back]);
    // Lead over the sill, turned down at its nose.
    w.stream('detail').surface(Mat.galvanised, 0x858a8c, { wear: 0.7 }).box(x0 - 0.04, y0 - 0.03, z - 0.02, x1 + 0.04, y0 + 0.012, z + 0.045, 'k').stream('core');
  }
  infill(w, f, { ...b, y0: y0 + lift }, back);
}

/** Part of the wall cast further out, on a sloping foot and under a lead hood, or further in. */
function pushed(w: MeshWriter, f: Front, { x0, y0, x1, y1 }: Bay, { z, on, r }: Feature<Kind>, holes: readonly Bay[]): void {
  const { k } = f;
  clad(w, f, [x0, y0, x1, y1], z, r(110), holes);
  body(w, k);
  if (z < 0) return jambs(w, { x0, y0, x1, y1 }, 0, z, on);
  if (!on.l) cheek(w, x0, y0, y1, 0, z, -1);
  if (!on.r) cheek(w, x1, y0, y1, 0, z, 1);
  if (!on.u) {
    shelf(w, x0, x1, y1, 0, z, true);
    w.stream('detail').surface(Mat.galvanised, 0x8f9496, { wear: 0.6 }).box(x0 - 0.03, y1, 0, x1 + 0.03, y1 + 0.035, z + 0.04, 'k').stream('core');
  }
  if (on.d) return;
  const foot = y0 - Math.min(0.24, y0);
  w.quad([x0, foot, 0], [x1, foot, 0], [x1, y0, z], [x0, y0, z]);
  w.quad([x0, foot, 0], [x0, y0, z], [x0, y0, 0], [x0, y0, 0]).quad([x1, y0, z], [x1, foot, 0], [x1, y0, 0], [x1, y0, 0]);
}
