import { Mat, type MeshWriter } from '../../../../engine';
import type { WallCtx } from '../../context';
import { spanOf } from '../common/variety';
import { type End, type Panel, rail } from '../spire/outline';
import type { Bay, Part } from './halls';
import { BEACON, dark, lit, type Look, MERCURY, pipe, pipeLevel, sheet, SODIUM, steel, walkLevel, zinc } from './look';
import { bulkhead, cathead, flood, ladder, rainPipe, strut, walkway } from './steelwork';
import { isFoundry, shopOf } from './works';

type V3 = readonly [number, number, number];

/** Pipes of the district's racks, from the bracket up: height above it and radius. */
const RACK = [
  { y: 0.17, z: 0.44, r: 0.15 },
  { y: 0.44, z: 0.37, r: 0.075 },
  { y: 0.64, z: 0.37, r: 0.05 },
] as const;

/** The building goes on round the corner, and what runs along its walls with it. */
const carriesOn = (c: WallCtx, e: End): boolean =>
  isFoundry(c.town, e.cell, c.level) && Math.abs(e.half) < 1 && shopOf(c.town, e.cell, c.level).b.id === shopOf(c.town, c.cell, c.level).b.id;

/** End of a run at depth z: a turn into the next wall, or an elbow into this one. Listed outwards from the middle. */
function finish(c: WallCtx, p: Panel, right: boolean, y: number, z: number, r: number): V3[] {
  const e = right ? p.right : p.left;
  if (carriesOn(c, e)) {
    const pts = rail(p, z);
    const q = pts[right ? pts.length - 1 : 0]!;
    return [[q.x, y, q.z]];
  }
  const at = (x: number, zz: number): V3 => [right ? p.w - x : x, y, zz];
  const b = r * 1.6;
  return [at(0.42 + b, z), at(0.42 + b * 0.3, z - b * 0.3), at(0.42, z - b), at(0.42, -0.05)];
}

/** Two bolted plates on a pipe that runs along x. */
export function flange(w: MeshWriter, x: number, y: number, z: number, r: number): void {
  w.push().translate(x - 0.04, y, z).rotate('z', -Math.PI / 2);
  w.cylinder(0, 0, 0, 0.08, r + 0.055, r + 0.055, 10, 'both');
  w.pop();
}

/** Hand wheel facing out of the wall. */
export function wheel(w: MeshWriter, x: number, y: number, z: number, r = 0.13): void {
  w.surface(Mat.chippedPaint, 0x8a3226, { wear: 0.8 });
  w.tube(Array.from({ length: 9 }, (_, i) => [x + Math.cos((i / 4) * Math.PI) * r, y + Math.sin((i / 4) * Math.PI) * r, z] as const), 0.013, 4);
  w.box(x - r, y - 0.01, z - 0.008, x + r, y + 0.01, z + 0.008).box(x - 0.01, y - r, z - 0.008, x + 0.01, y + r, z + 0.008);
  dark(w).box(x - 0.018, y - 0.018, z - 0.22, x + 0.018, y + 0.018, z + 0.02);
}

/** Bundle of pipes on brackets, running from building to building at the district's pipe levels. */
function pipeRack(w: MeshWriter, c: WallCtx, p: Panel, k: Look, y: number): void {
  const e = c.wall.edge;
  RACK.forEach((q, i) => {
    const seed = (c.level * 0.37 + i * 0.29) % 1;
    w.stream(i ? 'detail' : 'core');
    pipe(w, seed).tube([...finish(c, p, false, y + q.y, q.z, q.r).reverse(), ...finish(c, p, true, y + q.y, q.z, q.r)], q.r, i ? 5 : 8);
    w.stream('detail');
    flange(w, p.w * (0.25 + 0.5 * ((seed * 5) % 1)), y + q.y, q.z, q.r);
  });
  steel(w, k);
  const n = Math.max(2, Math.round(p.w / 2.1));
  for (let i = 0; i < n; i++) {
    const x = (p.w * (i + 0.5)) / n;
    w.box(x - 0.035, y - 0.07, 0, x + 0.035, y, 0.62, '').box(x - 0.035, y, 0.02, x + 0.035, y + 0.78, 0.06).box(x - 0.03, y + 0.36, 0.05, x + 0.03, y + 0.385, 0.46, '');
  }
  if (c.frnd(e, 31) < 0.4) wheel(w, p.w * (0.3 + 0.4 * c.frnd(e, 32)), y + 0.17, 0.72);
  if (c.frnd(e, 33) < 0.5) w.decal('leak', p.w * 0.3, y - 2.2, p.w * 0.3 + 0.8, y, 0.001, { seed: c.frnd(e, 34) });
  w.stream('core');
}

/** What climbs a wall over many floors: the main duct from its blower to the roof, or pipes from one floor to another. */
export function climber(f: Bay): { what: 'duct' | 'risers'; first: boolean; last: boolean } | null {
  const { c, p, shop } = f;
  const { b } = shop;
  if (p.w < 3.4 || c.opposite < 6 || c.rise > 0) return null;
  const tall = c.grounded && c.above + c.under >= 2;
  if (tall && f.col(17) < (shop.works === 'mill' || shop.works === 'brick' ? 0.2 : 0.08)) return { what: 'duct', first: c.under === 0, last: c.above === 0 };
  const s = spanOf(b, c.level, 3000 + c.cell * 4 + c.wall.edge, b.aspects[c.wall.edge] === 'front' ? 0.16 : 0.34, 2, 7);
  return s && { what: 'risers', first: c.level === s.from && c.under > 0, last: c.level === s.to };
}
const nearSide = (f: Bay): boolean => f.col(140) < 0.5;

/** Stretch of the wall that no duct or riser climbs. */
export function clear(f: Bay): readonly [x0: number, x1: number] {
  const big = climber(f);
  const near = nearSide(f);
  return [big && near ? 1.45 : 0.32, big && !near ? f.p.w - 1.45 : f.p.w - 0.32];
}

/** Control cabin hung on one wall of a building, on one floor. */
export function cabin(f: Bay): Part | null {
  const { c, p, shop } = f;
  const { b } = shop;
  if (b.rnd(320) > 0.6 || Math.floor(b.rnd(321) * 4) !== c.wall.edge || c.door || c.opposite < 6 || p.w < 3.2 || f.street || climber(f) || b.to - b.from < 3) return null;
  if (c.level !== b.from + 1 + Math.floor(b.rnd(322) * (b.to - b.from - 1))) return null;
  const wide = Math.min(p.w - 0.8, 1.7 + 1.3 * b.rnd(323));
  const x = 0.4 + (p.w - 0.8 - wide) * b.rnd(324);
  return { what: 'cabin', i: -1, x0: x, x1: x + wide, y0: 0.35, y1: 2.5 + 0.4 * b.rnd(325) };
}

/** All that is fixed to a wall besides its openings. */
export function fixtures(f: Bay): Part[] {
  const { c, p, h, col, own, shop } = f;
  const out: Part[] = [];
  const add = (what: string, x0: number, x1: number, y0: number, y1: number) => out.push({ what, i: -1, x0, x1, y0, y1 });
  const big = climber(f);
  const near = nearSide(f);
  if (big?.what === 'duct') add('duct', near ? 0.35 : p.w - 1.35, near ? 1.35 : p.w - 0.35, 0, h);
  if (big?.what === 'risers') add('risers', near ? 0.35 : p.w - 1.3, near ? 1.2 : p.w - 0.4, 0, h);
  const box = cabin(f);
  if (box) out.push(box);
  if (c.rise === 0 && !c.door && !big && !box && pipeLevel(shop, c.level) && c.opposite >= 4 && p.w >= 1.6) add('rack', 0, p.w, 2.2, 3.1);
  if (!f.street && walkLevel(shop, c.level) && !c.wall.walkOut && c.opposite > 4 && p.w > 2) add('walkway', 0, p.w, -0.1, 1.1);
  if (c.above + c.under >= 2 && col(35) < 0.2 && c.opposite > 4 && !c.wall.walkOut && !big && p.w > 3) add('ladder', 0.38, 0.86, 0, h);
  if (!big && p.w > 3 && col(91) < 0.42 && p.right.kind !== 'concave') add('rain', p.w - 0.38, p.w - 0.22, 0, h);
  if (c.under > 1 && c.above > 0 && own(92) < 0.1 && c.opposite > 7 && c.rise === 0 && !c.door && !big && !box && !pipeLevel(shop, c.level) && p.w > 3) add('hoist', p.w / 2 - 0.2, p.w / 2 + 0.2, h - 0.62, h);
  if (!f.street && p.w > 2 && c.opposite >= 4) {
    if (walkLevel(shop, c.level) && !c.wall.walkOut && col(43) < 0.45) add('lamp', p.w * 0.72 - 0.1, p.w * 0.72 + 0.1, 2, 2.3);
    else if (c.level === 3 && col(44) < 0.3 && c.grounded) add('flood', p.w * 0.3 - 0.2, p.w * 0.3 + 0.2, 0.5, 0.8);
  }
  return out;
}

export function fixture(w: MeshWriter, f: Bay, o: Part): void {
  const { c, p, k, h, col, shop } = f;
  const framed = shop.works !== 'box' && shop.works !== 'silo';
  const m = (o.x0 + o.x1) / 2;
  if (o.what === 'duct') duct(w, c, k, m);
  else if (o.what === 'risers') risers(w, f, o.x0);
  else if (o.what === 'cabin') hang(w, f, o);
  else if (o.what === 'rack') pipeRack(w, c, p, k, 2.3);
  else if (o.what === 'walkway') {
    walkway(w, p, k, -0.02, 0, 0.95, { left: !carriesOn(c, p.left), right: !carriesOn(c, p.right) });
  } else if (o.what === 'ladder') ladder(w, m, 0, c.above === 0 ? h + 1.1 : h, framed ? 0.36 : 0.24, c.under > 0);
  else if (o.what === 'rain') rainPipe(w, m, framed ? 0.27 : 0.18, h, f.street);
  else if (o.what === 'hoist') cathead(w, k, m, h - 0.62, 1.9, 2 + 4 * col(93));
  else if (o.what === 'lamp') bulkhead(w, m, 2.15, 0.2, 80);
  else if (o.what === 'flood') flood(w, m, 0.6, 0.18, 1300, col(45) < 0.12 ? MERCURY : SODIUM, 0.35);
}

/** Sheet-metal box on struts: windows on three sides, a man on nights. */
function hang(w: MeshWriter, f: Bay, { x0, x1, y0, y1 }: Part): void {
  const { k, shop } = f;
  const { b } = shop;
  const z = 0.75 + 0.35 * b.rnd(326);
  const [lo, hi] = [y0 + 0.85, y1 - 0.3];
  const on = b.rnd(327) < 0.6;
  sheet(w, { ...k, skin: Mat.boxProfile }, 0.8);
  w.box(x0, y0, 0, x1, lo, z, 'k').box(x0, hi, 0, x1, y1, z, 'k');
  const n = Math.max(2, Math.round((x1 - x0) / 0.75));
  w.surface(Mat.window, on ? 0xffc98e : 0x33383a, { seed: b.rnd(328), wear: 0.8, glow: on ? 0.12 : 0 }).rect(x0 + 0.05, lo, x1 - 0.05, hi, z - 0.04, [0, 0, 1, 1]);
  w.quad([x0 + 0.04, lo, 0], [x0 + 0.04, lo, z - 0.05], [x0 + 0.04, hi, z - 0.05], [x0 + 0.04, hi, 0], [0, 0, 1, 1]).quad([x1 - 0.04, lo, z - 0.05], [x1 - 0.04, lo, 0], [x1 - 0.04, hi, 0], [x1 - 0.04, hi, z - 0.05], [0, 0, 1, 1]);
  steel(w, k);
  for (let i = 0; i <= n; i++) {
    const x = x0 + 0.03 + ((x1 - x0 - 0.06) * i) / n;
    w.box(x - 0.03, lo, z - 0.06, x + 0.03, hi, z, 'tbk');
  }
  zinc(w).box(x0 - 0.08, y1, 0, x1 + 0.08, y1 + 0.05, z + 0.12, 'k');
  steel(w, k);
  for (const x of [x0 + 0.12, x1 - 0.12]) strut(w, [x, y0 - 0.75, 0], [x, y0 - 0.06, z - 0.08], 0.04);
  w.decal('leak', x0, Math.max(0, y0 - 0.1), x1, y0 + 0.75, z + 0.004, { seed: b.rnd(329), opacity: 0.8 });
  if (on) w.light('rect', (x0 + x1) / 2, (lo + hi) / 2, z + 0.06, { color: 0xffc98e, power: 45, w: x1 - x0, h: hi - lo });
}

/** Pipes climbing side by side from one floor to another: out of the wall at the foot, into it or over the roof at the head. */
function risers(w: MeshWriter, f: Bay, x: number): void {
  const { c, k } = f;
  const { h } = c;
  const e = c.wall.edge;
  const { first, last } = climber(f)!;
  const roof = last && c.above === 0;
  const n = 2 + Math.floor(f.col(141) * 3);
  let at = x;
  for (let i = 0; i < n; i++) {
    const r = 0.035 + 0.11 * c.frnd(e, 130 + i) ** 1.5;
    at += r;
    const z = 0.08 + r;
    pipe(w, c.frnd(e, 135 + i));
    const foot: V3[] = first ? [[at, 0.5 + i * 0.16, -0.05], [at, 0.5 + i * 0.16, z - 0.06], [at, 0.58 + i * 0.16, z]] : [[at, 0, z]];
    const top = 2.5 - i * 0.16;
    const head: V3[] = roof ? [[at, h + 0.5 + i * 0.12, z], [at, h + 0.62 + i * 0.12, z - 0.12], [at, h + 0.62 + i * 0.12, -0.7]] : last ? [[at, top - 0.08, z], [at, top, z - 0.06], [at, top, -0.05]] : [[at, h, z]];
    if (foot.length + head.length > 2) w.tube([...foot, ...head], r, 8);
    else w.cylinder(at, 0, z, h, r, r, 8, 'none');
    w.stream('detail');
    if ((c.level + i) % 3 === 0) w.cylinder(at, 1.2 + i * 0.1, z, 1.28 + i * 0.1, r + 0.05, r + 0.05, 9, 'both');
    if (c.under === 0 && i === 0) wheel(w, at, 1.15, z + r + 0.2, 0.11);
    w.stream('core');
    at += r + 0.06;
  }
  w.stream('detail');
  steel(w, k);
  for (const y of [0.95, 1.9]) w.box(x - 0.08, y, 0, at + 0.03, y + 0.05, 0.05, '');
  w.stream('core');
}

/** Wide sheet-metal duct with a collar at every joint: a blower at its foot, a cowl over the roof. */
function duct(w: MeshWriter, c: WallCtx, k: Look, x: number): void {
  const { h } = c;
  const r = 0.4;
  const z = r + 0.18;
  const first = c.under === 0;
  const y0 = first ? 1.15 : 0;
  const top = c.above === 0 ? h + 2.4 + c.crnd(48) * 1.4 : h;
  zinc(w, 0.9).cylinder(x, y0, z, top, r, r, 14, 'none');
  for (let y = y0 + 0.4; y < top; y += 1.6) w.cylinder(x, y, z, y + 0.05, r + 0.035, r + 0.035, 14, 'both');
  steel(w, k);
  for (const y of [y0 + 0.5, h - 0.7]) w.box(x - r - 0.05, y, 0, x + r + 0.05, y + 0.07, z, 'k');
  if (first) {
    // Blower on its stand: a flat drum against the wall, the motor beside it.
    w.push().translate(x, y0, 0.12).rotate('x', Math.PI / 2);
    steel(w, k).cylinder(0, 0, 0, z + 0.2, r + 0.2, r + 0.2, 18, 'both').cylinder(0, z + 0.2, 0, z + 0.32, r * 0.62, r * 0.5, 14, 'none');
    dark(w).cylinder(0, z + 0.24, 0, z + 0.25, r * 0.56, r * 0.56, 14, 'top');
    w.pop();
    steel(w, k);
    for (const s of [-0.42, 0.34]) w.box(x + s, 0, 0.16, x + s + 0.08, y0 - 0.3, 0.24, 'b').box(x + s, 0, z + 0.14, x + s + 0.08, y0 - 0.3, z + 0.22, 'b').box(x + s, 0.3, 0.24, x + s + 0.08, 0.38, z + 0.14, 'kf');
    w.push().translate(x, y0 - 0.02, z + 0.32);
    w.stream('detail');
    for (let i = 0; i < 3; i++) w.rotate('z', Math.PI / 3).box(-r * 0.55, -0.008, 0, r * 0.55, 0.008, 0.014, 'k');
    w.stream('core').pop();
  }
  if (c.above > 0) return;
  dark(w).cylinder(x, top - 0.02, z, top, r - 0.02, r - 0.02, 12, 'top');
  zinc(w, 0.9).cylinder(x, top + 0.28, z, top + 0.55, r + 0.2, 0.05, 14, 'both');
  w.stream('detail');
  for (let i = 0; i < 4; i++) {
    const [dx, dz] = [Math.cos(i * 1.57) * (r - 0.03), Math.sin(i * 1.57) * (r - 0.03)];
    w.box(x + dx - 0.015, top - 0.1, z + dz - 0.015, x + dx + 0.015, top + 0.3, z + dz + 0.015, 'tb');
  }
  w.stream('core');
  if (c.crnd(49) < 0.5) w.anchor('steam', x, top + 0.6, z, 1.1, 0xd0d4d2);
}

export interface StackLook {
  /** Share of the radius lost towards the top. */
  taper?: number;
  brick?: boolean;
}

/** Chimney at the frame's origin: bands, soot towards the mouth, a ladder, a red lamp, smoke. */
export function stack(w: MeshWriter, k: Look, r: number, h: number, { taper = 0.15, brick = false }: StackLook = {}): void {
  const at = (y: number) => r * (1 - (taper * y) / h);
  const seg = 16;
  const parts = [0, 0.34, 0.62, 0.82, 0.93, 1];
  const soot = [1, 0.95, 0.8, 0.5, 0.26];
  for (let i = 0; i < 5; i++) {
    const [a, b] = [h * parts[i]!, h * parts[i + 1]!];
    const tone = (hex: number) => [16, 8, 0].reduce((v, s) => v | (Math.round(((hex >> s) & 255) * soot[i]!) << s), 0);
    if (brick) w.surface(Mat.brick, tone(k.brick), { wear: 0.8 });
    else w.surface(i > 2 ? Mat.darkMetal : Mat.chippedPaint, tone(0x77706a), { wear: 0.85 });
    w.cylinder(0, a, 0, b, at(a), at(b), seg, 'none');
  }
  dark(w).cylinder(0, h - 0.5, 0, h - 0.48, at(h) * 0.95, at(h) * 0.95, seg, 'top');
  for (const t of brick ? [0.9, 0.97] : [0.2, 0.4, 0.6, 0.8, 0.985]) w.cylinder(0, h * t, 0, h * t + (brick ? 0.16 : 0.07), at(h * t) + 0.05, at(h * t) + 0.05, seg, 'both');
  w.stream('detail');
  const [z0, z1] = [at(0) + 0.14, at(h) + 0.14];
  for (const s of [-0.2, 0.2]) w.quad([s - 0.02, 0, z0], [s + 0.02, 0, z0], [s + 0.02, h, z1], [s - 0.02, h, z1]);
  for (let y = 0.3; y < h; y += 0.34) w.box(-0.2, y, z0 + ((z1 - z0) * y) / h - 0.01, 0.2, y + 0.022, z0 + ((z1 - z0) * y) / h + 0.012, 'lrkb');
  w.stream('core');
  lit(w, BEACON, 0.75).cylinder(at(h) + 0.1, h - 0.3, 0, h - 0.1, 0.07, 0.06, 8, 'both');
  w.light('point', at(h) + 0.2, h - 0.2, 0, { color: BEACON, power: 26, w: 0.15, range: 9 });
  w.anchor('smoke', 0, h + 0.1, 0, 1.2, 0x8a8078);
}
