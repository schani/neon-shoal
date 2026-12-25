import { Mat, type MeshWriter } from '../../../../engine';
import { hash } from '../../../../model';
import { type Fill, fills, infill, lines } from './fills';
import { body, cast, COOL, dark, lit, metal, plane } from './look';
import { sweep } from './outline';
import { type Front, modules, piers } from './shaft';
import { bar, belt, boss, cheek, course, pour, rib, shelf } from './solids';

/** Giant ribs over a whole zone, tied by a deep beam at its head. Rhythms: even, wide and narrow, broad with two-storey glass. */
export function finWall(w: MeshWriter, f: Front): void {
  const { k, h, p, s, d, c } = f;
  const deep = 0.62;
  const out = 0.36;
  body(w, k);
  const [x0, x1] = piers(w, f, out, deep, 0.26);
  const at = lines(x0, x1, 1.42 * d.bay, s.rhythm);
  const kinds = fills(f, at.length - 1);
  const head = s.at === s.of - 1 || !f.up;
  const y1 = head ? h - 0.62 : h;
  const half = [0.13, 0.11, 0.2][s.rhythm]!;
  body(w, k);
  for (const x of at.slice(1, -1)) {
    rib(w, x - half, x + half, 0.012, y1, -deep, out, 0.04);
    // Shuttered joint per lift.
    if (s.rhythm === 2) for (const e of [-1, 1]) w.box(x + e * (half - 0.05) - 0.012, 0.02, out - 0.012, x + e * (half - 0.05) + 0.012, y1, out + 0.012, 'ktb');
  }
  if (head) course(w, p, y1, h, -deep, out + 0.1, { left: f.endL, right: f.endR });
  // Glass runs through every other floor of a broad zone.
  const through = s.rhythm === 2 && s.of >= 3 && s.at % 2 === 1 && !c.door;
  kinds.forEach((kind, i) => {
    const [a, b] = [at[i]!, at[i + 1]!];
    if (through) {
      infill(w, f, kind === 'unit' ? 'swap' : kind, a, 0, b, y1, -deep, i);
      metal(w, k);
      w.box(a, 0, -deep, b, 0.16, -deep + 0.12, 'klr');
      return;
    }
    if (kind !== 'door') {
      const [u, v] = [a + (i ? half : 0) + 0.12, b - (i < kinds.length - 1 ? half : 0) - 0.12];
      plane(w, k).rect(a, 0, b, 0.74, -0.3);
      if (v - u > 0.2) boss(cast(w, k.plane, k.planeColor, hash(c.cell, c.level, i, 742)), u, 0.12, v, 0.62, -0.3, -0.25, 0.03);
      plane(w, k);
      w.quad([a, 0.74, -0.3], [b, 0.74, -0.3], [b, 0.84, -deep], [a, 0.84, -deep]);
      shelf(w, a, b, 0, -deep, -0.3, false);
    }
    infill(w, f, kind, a, 0.84, b, y1, -deep, i);
  });
  if (c.frnd(c.wall.edge, 30 + c.level) < 0.35) w.decal('leak', x0 + 0.1, 0, Math.min(x1, x0 + 1.4), 0.74, -0.24, { seed: c.rnd(31), opacity: 0.8 });
}

const SILL = [1.02, 1.42, 0.72] as const;
const HEAD = [2.88, 2.72, 2.98] as const;

/** Ribbon windows between precast spandrels. Rhythms: plain, high spandrels under sun blades, low ones with thin fins. */
export function bandWall(w: MeshWriter, f: Front): void {
  const { k, h, c, p, s, d } = f;
  const [deep, out] = [0.56, [0.26, 0.34, 0.18][s.rhythm]!];
  const [y0, y1] = [SILL[s.rhythm]!, HEAD[s.rhythm]!];
  const ends = { left: f.endL, right: f.endR };
  plane(w, k);
  const [x0, x1] = piers(w, f, 0, deep, 0.22);
  const at = lines(x0, x1, 1.5 * d.bay, s.rhythm === 0 ? 1 : 0);
  const kinds = fills(f, at.length - 1);
  // Panels break on every other mullion, but not at the corners.
  const door = kinds.indexOf('door');
  const cuts = at.filter((_, i) => i > 0 && i < at.length - 1 && (i % 2 === 0 || i === door || i === door + 1));
  const spans = [undefined, ...cuts, undefined];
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
  metal(w, k);
  kinds.forEach((kind, i) => infill(w, f, kind, at[i]!, y0, at[i + 1]!, y1 + 0.06, -deep, i));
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

/** Precast boxes, one per window. Rhythms: broad, slim, splayed to one side and back again on the next floor. */
export function crateWall(w: MeshWriter, f: Front): void {
  const { k, h, s, d, c } = f;
  const deep = 0.55;
  body(w, k);
  const [x0, x1] = piers(w, f, 0.28, deep, 0.13);
  const at = lines(x0, x1, [1.75, 1.18, 1.6][s.rhythm]! * d.bay, 0);
  const n = at.length - 1;
  const kinds = fills(f, n);
  const lip = 0.075;
  if (!f.down) shelf(w, x0, x1, 0, -deep, 0.28, false);
  dark(w).rect(x0, 0, x1, h, 0.2);
  kinds.forEach((was, i) => {
    const kind: Fill = was === 'unit' ? 'solid' : was;
    const seed = hash(c.cell * 4 + c.wall.edge, c.level, i, 744);
    const out = 0.27 + 0.025 * seed;
    const [a, b] = [at[i]! + (i ? 0.01 : 0), at[i + 1]! - (i < n - 1 ? 0.01 : 0)];
    const turn = s.rhythm === 2 ? ((c.level + i) % 2 ? 0.17 : -0.17) : 0;
    const side = s.rhythm === 1 ? 0.13 : 0.24;
    const [c0, c1] = [a + lip + side + turn, b - lip - side + turn];
    const [d0, d1] = [kind === 'door' ? 0.02 : s.rhythm === 1 ? 0.5 : 0.8, h - 0.36];
    const [e0, e1] = [0.012, h - 0.012];
    const pourOf = () => cast(w, k.body, k.color, seed, 0.18);
    // The front lip is one frame, its splays fall back to a flat reveal around the pane.
    pourOf();
    w.rect(a, e0, a + lip, e1, out).rect(b - lip, e0, b, e1, out).rect(a + lip, e1 - lip, b - lip, e1, out).rect(a + lip, e0, b - lip, e0 + lip, out);
    const z = -deep + 0.14;
    w.quad([a + lip, e0 + lip, out], [b - lip, e0 + lip, out], [c1, d0, z], [c0, d0, z]);
    w.quad([c0, d1, z], [c1, d1, z], [b - lip, e1 - lip, out], [a + lip, e1 - lip, out]);
    w.quad([a + lip, e0 + lip, out], [c0, d0, z], [c0, d1, z], [a + lip, e1 - lip, out]);
    w.quad([c1, d0, z], [b - lip, e0 + lip, out], [b - lip, e1 - lip, out], [c1, d1, z]);
    if (kind === 'door') {
      infill(w, f, kind, c0, d0, c1, d1, z - 0.125, i);
      return;
    }
    cheek(w, c0, d0, d1, -deep, z, 1);
    cheek(w, c1, d0, d1, -deep, z, -1);
    shelf(w, c0, c1, d0, -deep, z, true);
    shelf(w, c0, c1, d1, -deep, z, false);
    infill(w, f, kind, c0, d0, c1, d1, -deep, i);
    // Sill flashing, turned down over the splay.
    w.stream('detail').surface(Mat.galvanised, 0x8f9496, { wear: 0.6 }).box(c0 - 0.03, d0 - 0.015, z - 0.05, c1 + 0.03, d0 + 0.012, z + 0.05, 'k').stream('core');
    if (seed < 0.4) w.decal('leak', a + 0.02, 0.02, a + 0.5, 0.5, out, { seed, opacity: 0.8 });
  });
}

/** Balconies with upturned edges before deep glass. Rhythms: all along, half and half with bays, loggias behind the wall line. */
export function terraceWall(w: MeshWriter, f: Front): void {
  const { k, h, s, d, c, p } = f;
  const { edge } = c.wall;
  const deep = 0.95;
  const narrow = c.opposite < 5;
  const reach = s.rhythm === 2 ? 0.1 : narrow ? 0.4 : 0.74;
  const r = (i: number) => hash(c.cell * 4 + edge, c.level, i, 760);
  body(w, k);
  const [x0, x1] = piers(w, f, 0.04, deep, 0.24);
  const at = lines(x0, x1, 1.55 * d.bay, s.rhythm === 0 ? 0 : 1);
  const n = at.length - 1;
  const kinds = fills(f, n);
  // A balcony may be missing: its bays are closed flush instead.
  const half = s.rhythm === 1 && n > 1 && !c.door;
  const left = c.level % 2 === 0;
  const split = at[Math.max(1, Math.min(n - 1, Math.round(n * (left ? 0.62 : 0.38))))]!;
  const [a, b] = half ? (left ? [x0, split] : [split, x1]) : [x0, x1];
  const o = { ...(a > x0 && { from: a }), ...(b < x1 && { to: b }), left: a > x0 || f.endL, right: b < x1 || f.endR };
  cast(w, k.body, k.color, r(0), 0.1);
  if (reach > 0.2) sweep(w, p, [[-0.2, -0.02], [-0.2, reach - 0.28], [-0.15, reach - 0.12], [0.02, reach], [0.9, reach], [0.95, reach - 0.05], [0.95, reach - 0.13], [0.9, reach - 0.18], [0.08, reach - 0.18], [0.03, reach - 0.24], [0.03, 0]], o);
  else sweep(w, p, [[0, -0.12], [0, reach], [0.9, reach], [0.95, reach - 0.05], [0.95, reach - 0.13], [0.9, reach - 0.18], [0.03, reach - 0.18]], o);
  w.surface(Mat.paving, 0x6a6a66, { wear: 0.8 });
  shelf(w, x0, x1, 0.03, -deep, reach > 0.2 ? 0 : reach - 0.18, true);
  plane(w, k);
  shelf(w, x0, x1, h - 0.22, -deep, 0.04, false);
  belt(w, p, h - 0.22, h, -0.05, 0.04, { left: f.endL, right: f.endR, under: false });
  // Steel tube above the edge.
  w.stream('detail').surface(Mat.steel, 0x8f9496, { wear: 0.5 });
  const [ra, rb] = [Math.max(a, 0.1), Math.min(b, p.w - 0.1)];
  const posts = modules(ra, rb, 1.5);
  for (let i = 0; i <= posts; i++) w.box(ra + ((rb - ra) * i) / posts - 0.014, 0.94, reach - 0.105, ra + ((rb - ra) * i) / posts + 0.014, 1.12, reach - 0.077, 'tb');
  w.box(ra, 1.1, reach - 0.115, rb, 1.145, reach - 0.07, '');
  w.stream('core');
  kinds.forEach((kind, i) => {
    const [u, v] = [at[i]!, at[i + 1]!];
    const out = half && (u + v) / 2 > a !== (u + v) / 2 < b;
    const bay = out && kind !== 'door';
    const home: Fill = kind === 'glass' || kind === 'open' ? (r(10 + i) < 0.7 ? 'room' : kind) : kind;
    if (!bay) {
      infill(w, f, home, u, 0.05, v, h - 0.24, -deep, i);
      return;
    }
    // Closed bay between two balconies: a boxed window over a panel.
    cast(w, k.plane, k.planeColor, r(20 + i));
    const m = 0.16;
    w.rect(u, 0.03, v, 0.8, -0.1).rect(u, 0.8, u + m, h - 0.22, -0.1).rect(v - m, 0.8, v, h - 0.22, -0.1);
    cheek(w, u + m, 0.8, h - 0.22, -0.32, -0.1, 1);
    cheek(w, v - m, 0.8, h - 0.22, -0.32, -0.1, -1);
    shelf(w, u + m, v - m, 0.8, -0.32, -0.1, true);
    if (Math.abs((left ? u : v) - split) < 0.01) cheek(w, left ? u : v, 0.03, h - 0.22, -deep, -0.1, left ? -1 : 1);
    infill(w, f, home, u + m, 0.8, v - m, h - 0.24, -0.32, i);
  });
  // Party walls between flats.
  body(w, k);
  const party = at.filter((x, i) => i > 0 && i < n && i % 2 === (c.crnd(65) < 0.5 ? 0 : 1) && x > a + 0.1 && x < b - 0.1);
  for (const x of party) rib(w, x - 0.09, x + 0.09, 0.03, h - 0.22, -deep, Math.max(0.02, reach - 0.24), 0.03);
  if (r(1) < 0.45) {
    // A lamp under the slab, on for some.
    const x = a + (b - a) * (0.25 + 0.5 * r(2));
    lit(w, r(3) < 0.6 ? 0xffd2a0 : COOL, r(4) < 0.5 ? 0.6 : 0).cylinder(x, h - 0.27, -deep + 0.4, h - 0.2, 0.1, 0.1, 10, 'both');
  }
  if (r(5) < 0.5) w.decal('leak', a + (b - a) * r(6) * 0.7, 0.04, a + (b - a) * r(6) * 0.7 + 0.8, 0.92, reach, { seed: r(7), opacity: 0.9 });
}

/** Board-marked planes. Rhythms: one tall slot, a scatter of punched windows, a boxed-out oriel. */
export function blankWall(w: MeshWriter, f: Front): void {
  const { k, h, s, d, c, p } = f;
  const { edge } = c.wall;
  const r = (i: number) => hash(c.cell * 4 + edge, c.level, i, 770);
  const [l, q] = [Math.max(0.3, p.left.cut + 0.1), Math.max(0.3, p.right.cut + 0.1)];
  const [x0, x1] = [l, p.w - q];
  // Corners in one piece, the field in panels.
  body(w, k);
  sweep(w, p, [[0, 0], [h - 0.012, 0]], { to: x0 });
  sweep(w, p, [[0, 0], [h - 0.012, 0]], { from: x1 });
  const room = x1 - x0;
  const kinds = fills(f, 3);
  const holes: { a: number; b: number; y0: number; y1: number; kind: Fill }[] = [];
  if (c.door || room < 1.5) {
    if (c.door) holes.push({ a: (x0 + x1) / 2 - 0.65, b: (x0 + x1) / 2 + 0.65, y0: 0, y1: 2.6, kind: 'door' });
  } else if (s.rhythm === 0) {
    const wide = [0.62, 0.95, 1.5][Math.floor(d.bay * 7) % 3]!;
    const m = x0 + wide / 2 + 0.1 + (room - wide - 0.2) * c.frnd(edge, 51);
    holes.push({ a: m - wide / 2, b: m + wide / 2, y0: 0, y1: h, kind: kinds[0]! });
    if (room > 3.6) {
      const small = m < (x0 + x1) / 2 ? x1 - 0.75 : x0 + 0.2;
      if (r(1) < 0.55) holes.push({ a: small, b: small + 0.55, y0: 1.5, y1: 2.25, kind: 'frost' });
    }
  } else if (s.rhythm === 1) {
    // Rooms of every size behind the wall, so windows of every size in it.
    let x = x0 + 0.15 + 0.7 * r(2);
    for (let i = 0; i < 4; i++) {
      const wide = [0.55, 0.95, 1.5, 0.75, 1.15][Math.floor(r(10 + i) * 5)]!;
      if (x + wide > x1 - 0.1) break;
      const top = 2.62 - (r(20 + i) < 0.25 ? 0.5 : 0);
      const y0 = wide < 0.7 ? 1.55 : r(30 + i) < 0.3 ? 0.5 : 1.0;
      if (r(40 + i) > 0.18) holes.push({ a: x, b: x + wide, y0, y1: top, kind: kinds[i % 3]! });
      x += wide + 0.45 + 1.1 * r(50 + i);
    }
  }
  const flat = holes.sort((a, b) => a.a - b.a);
  const deep = 0.42;
  let x = x0;
  const seed = r(3);
  for (const o of [...flat, null]) {
    pour(w, k.plane, k.planeColor, x, 0, o ? o.a : x1, h, 0, seed + x);
    if (!o) break;
    if (o.y0 > 0) pour(w, k.plane, k.planeColor, o.a, 0, o.b, o.y0, 0, seed + x + 0.3);
    if (o.y1 < h) pour(w, k.plane, k.planeColor, o.a, o.y1, o.b, h, 0, seed + x + 0.6);
    body(w, k);
    if (o.kind === 'door') infill(w, f, 'door', o.a, 0, o.b, o.y1, -0.1);
    else {
      cheek(w, o.a, o.y0, o.y1, -deep, 0, 1);
      cheek(w, o.b, o.y0, o.y1, -deep, 0, -1);
      if (o.y0 > 0 || !f.down) w.quad([o.a, o.y0, 0], [o.b, o.y0, 0], [o.b, o.y0 + (o.y0 ? 0.07 : 0.02), -deep], [o.a, o.y0 + (o.y0 ? 0.07 : 0.02), -deep]);
      if (o.y1 < h || !f.up) shelf(w, o.a, o.b, o.y1, -deep, 0, false);
      infill(w, f, o.b - o.a < 0.7 && o.kind === 'unit' ? 'room' : o.kind, o.a, o.y0 ? o.y0 + 0.05 : 0, o.b, o.y1, -deep, Math.round(o.a * 10));
      if (o.y0) w.decal('leak', o.a - 0.05, Math.max(0, o.y0 - 1.2), o.b + 0.05, o.y0, 0.008, { seed: r(4), opacity: 0.75 });
    }
    x = o.b;
  }
  if (s.rhythm === 2 && !c.door && room > 2.2 && c.opposite > 4) oriel(w, f, x0, x1, kinds, r);
  const e = r(5);
  if (e < 0.6) {
    const wide = 0.7 + r(6) * 1.4;
    const at = x0 + (room - wide) * r(7);
    w.decal('leak', at, h * 0.1, at + wide, h, 0.009, { seed: r(8), opacity: 0.55 + 0.4 * e });
  }
}

/** Concrete box hung on the wall, glazed in front or to the side the view is. */
function oriel(w: MeshWriter, f: Front, x0: number, x1: number, kinds: readonly Fill[], r: (i: number) => number): void {
  const { k, h, c } = f;
  const wide = Math.min(x1 - x0 - 0.3, 1.7 + 0.9 * r(60));
  const a = x0 + 0.15 + (x1 - x0 - 0.3 - wide) * (c.level % 2 ? 0.1 + 0.25 * r(61) : 0.9 - 0.25 * r(61));
  const b = a + wide;
  const [y0, y1, z1] = [0.34, h - 0.38, 0.5 + 0.25 * r(62)];
  const t = 0.13;
  cast(w, k.body, k.color, r(63));
  // Hood, cheeks and a sloping foot.
  w.box(a, y1 - t, 0, b, y1, z1, 'k').box(a, y0, 0.02, a + t, y1 - t, z1, 'tkb').box(b - t, y0, 0.02, b, y1 - t, z1, 'tkb');
  w.quad([a, y0 - 0.16, 0], [b, y0 - 0.16, 0], [b, y0, z1], [a, y0, z1]);
  w.quad([a, y0 - 0.16, 0], [a, y0, z1], [a, y0, 0], [a, y0, 0]).quad([b, y0, z1], [b, y0 - 0.16, 0], [b, y0, 0], [b, y0, 0]);
  w.rect(a + t, y0, b - t, y0 + 0.55, z1 - 0.02);
  shelf(w, a + t, b - t, y0 + 0.55, z1 - 0.2, z1 - 0.02, true);
  infill(w, f, kinds[1] === 'unit' || kinds[1] === 'louvre' ? 'room' : kinds[1]!, a + t, y0 + 0.55, b - t, y1 - t, z1 - 0.2, 5);
  w.stream('detail').surface(Mat.galvanised, 0x8f9496, { wear: 0.6 }).box(a - 0.03, y1, 0, b + 0.03, y1 + 0.025, z1 + 0.04, 'k').stream('core');
  w.decal('leak', a, 0.02, b, y0 - 0.02, 0.01, { seed: r(64), opacity: 0.8 });
}
