import { Mat, type MeshWriter } from '../../../../engine';
import { hash } from '../../../../model';
import type { RoofCtx } from '../../context';
import { bulb, centreFrame, crateStack, hvac, parapet, ventPipe } from '../common';
import { plan, type Pt } from '../spire/outline';
import { clearOver, crane, facing } from './crane';
import { gauge, isFoundry, MOLTEN, pipe, sheet, SODIUM, steel } from './look';
import { stack } from './shed';
import { flare, isTank, tankTop } from './tank';

/** Height of a hall roof over one period of world distance: [u, height before, height after]. Jumps are glazed. */
interface Hall {
  period: number;
  steps: readonly (readonly [number, number, number])[];
}
const SAW: Hall = { period: 3.1, steps: [[0, 0.22, 0.22], [3.1, 1.36, 0.22]] };
const MONITOR: Hall = { period: 6.4, steps: [[0, 0.22, 0.22], [1.9, 0.62, 1.34], [3.2, 1.42, 1.42], [4.5, 1.34, 0.62], [6.4, 0.22, 0.22]] };
/** All halls of the district share one bearing, so roofs run through from cell to cell. */
const BEARING = 0.42;
const COS = Math.cos(BEARING);
const SIN = Math.sin(BEARING);

const hallOf = (hue: number): Hall => (hash(hue, 90) < 0.55 ? SAW : MONITOR);
const along = (q: Pt): number => q.x * COS + q.z * SIN;
const across = (q: Pt): number => -q.x * SIN + q.z * COS;

/** Keep the part of a polygon with sign * (u - at) <= 0. */
function cut(poly: readonly Pt[], at: number, sign: number): Pt[] {
  const out: Pt[] = [];
  poly.forEach((q, i) => {
    const r = poly[(i + 1) % poly.length]!;
    const a = sign * (along(q) - at);
    const b = sign * (along(r) - at);
    if (a <= 0) out.push(q);
    if (a < 0 !== b < 0 && a !== b) out.push({ x: q.x + ((r.x - q.x) * a) / (a - b), z: q.z + ((r.z - q.z) * a) / (a - b) });
  });
  return out;
}

/** Break points of the profile between two distances, with the height just before and after each. */
function breaks(hall: Hall, u0: number, u1: number): { u: number; before: number; after: number }[] {
  const out: { u: number; before: number; after: number }[] = [];
  for (let n = Math.floor(u0 / hall.period); n * hall.period <= u1; n++)
    hall.steps.forEach(([u, before, after], i) => {
      if (i) out.push({ u: n * hall.period + u, before, after });
      else if (n * hall.period < u0) out.push({ u: n * hall.period, before, after });
    });
  return out;
}

/** Saw-tooth or monitor roof cut out of one endless profile, closed with gables where no matching roof continues. */
function hallRoof(w: MeshWriter, c: RoofCtx): void {
  const hall = hallOf(c.hue);
  const flat = plan(c.town, c.cell, c.level, c.edges.map((e) => (e === 'abuts' ? 0.42 : 0)));
  const poly: Pt[] = [];
  for (let i = 0; i < flat.length; i += 2) poly.push({ x: flat[i]!, z: flat[i + 1]! });
  const us = poly.map(along);
  const list = breaks(hall, Math.min(...us), Math.max(...us));
  w.frame(0, c.y, 0);
  for (let i = 0; i < list.length - 1; i++) {
    const a = list[i]!;
    const b = list[i + 1]!;
    const piece = cut(cut(poly, a.u, -1), b.u, 1);
    if (piece.length < 3) continue;
    const k = (b.before - a.after) / (b.u - a.u);
    const n = Math.hypot(1, k);
    w.surface(Mat.corrugated, c.swatch.trim, { wear: 0.45 });
    const first = w.count;
    for (const q of piece) w.vertex(q.x, a.after + (along(q) - a.u) * k, q.z, (-k * COS) / n, 1 / n, (-k * SIN) / n, across(q), (along(q) - a.u) * n);
    for (let j = 1; j < piece.length - 1; j++) w.tri(first, first + j + 1, first + j);
  }
  for (const b of list) if (Math.abs(b.after - b.before) > 0.05) light(w, c, poly, b.u, b.before, b.after);
  c.edges.forEach((e, k) => {
    const n = c.town.neighbor(c.cell, k);
    const level = c.level;
    if (e === 'abuts') return;
    if (e === 'joined' && isFoundry(c.town, n, level) && !c.isReserved(n, level) && hallOf((c.town.get(n, level) - 1) % 8) === hall) return;
    gable(w, c, k, list, e === 'open');
  });
}

/** Row of north lights along a jump of the profile. */
function light(w: MeshWriter, c: RoofCtx, poly: readonly Pt[], u: number, before: number, after: number): void {
  const hits = poly.flatMap((q, i) => {
    const r = poly[(i + 1) % poly.length]!;
    const [a, b] = [along(q) - u, along(r) - u];
    return a < 0 === b < 0 ? [] : [{ x: q.x + ((r.x - q.x) * a) / (a - b), z: q.z + ((r.z - q.z) * a) / (a - b) }];
  });
  if (hits.length < 2) return;
  hits.sort((p, q) => across(p) - across(q));
  // Seen from the low side, left first.
  const [l, r] = before > after ? [hits[hits.length - 1]!, hits[0]!] : [hits[0]!, hits[hits.length - 1]!];
  const width = Math.hypot(r.x - l.x, r.z - l.z);
  if (width < 0.3) return;
  const y0 = Math.min(before, after);
  const y1 = Math.max(before, after);
  w.push().translate(l.x, 0, l.z);
  const [dx, dz] = [(r.x - l.x) / width, (r.z - l.z) / width];
  const P = (x: number, y: number, z: number) => [dx * x - dz * z, y, dz * x + dx * z] as const;
  steel(w, c.swatch).quad(P(0, y0, 0), P(width, y0, 0), P(width, y1, 0), P(0, y1, 0));
  if (width > 0.9) {
    const [a, b] = [y0 + 0.14, y1 - 0.1];
    w.surface(Mat.window, 0x3a3f42, { seed: 0.7 + 0.3 * c.rnd(Math.round(u)), glow: 0.03 }).quad(P(0.12, a, 0.03), P(width - 0.12, a, 0.03), P(width - 0.12, b, 0.03), P(0.12, b, 0.03), [0, 0, 1, 1]);
    w.light('rect', ...P(width / 2, (a + b) / 2, 0.06), { color: SODIUM, power: 110, dir: P(0, 0, 1), along: P(1, 0, 0), w: width - 0.24, h: b - a });
  }
  steel(w, c.swatch).quad(P(0, y1 - 0.08, 0.16), P(width, y1 - 0.08, 0.16), P(width, y1 + 0.02, 0.02), P(0, y1 + 0.02, 0.02));
  w.pop();
}

/** End wall under the profile along edge k, with a verge board when it looks outside. */
function gable(w: MeshWriter, c: RoofCtx, k: number, list: readonly { u: number; before: number; after: number }[], verge: boolean): void {
  const j = (k + 1) % 4;
  const l = { x: c.foot[j * 2]!, z: c.foot[j * 2 + 1]! };
  const r = { x: c.foot[k * 2]!, z: c.foot[k * 2 + 1]! };
  const len = Math.hypot(r.x - l.x, r.z - l.z);
  if (len < 0.2) return;
  const [ul, ur] = [along(l), along(r)];
  const [rx, rz] = [(r.x - l.x) / len, (r.z - l.z) / len];
  const height = (u: number, towards: number): number => {
    for (let i = 0; i < list.length - 1; i++) {
      const [a, b] = [list[i]!, list[i + 1]!];
      if (towards >= a.u && towards <= b.u) return a.after + ((b.before - a.after) * (u - a.u)) / (b.u - a.u);
    }
    return 0.22;
  };
  const stops = [0, len];
  if (Math.abs(ur - ul) > 1e-3)
    for (const b of list) {
      const x = ((b.u - ul) / (ur - ul)) * len;
      if (x > 0.01 && x < len - 0.01) stops.push(x);
    }
  stops.sort((a, b) => a - b);
  w.push().translate(l.x, 0, l.z);
  const P = (x: number, y: number, z: number) => [rx * x - rz * z, y, rz * x + rx * z] as const;
  for (let i = 0; i < stops.length - 1; i++) {
    const [a, b] = [stops[i]!, stops[i + 1]!];
    const m = ul + ((ur - ul) * (a + b)) / 2 / len;
    const ya = height(ul + ((ur - ul) * a) / len, m);
    const yb = height(ul + ((ur - ul) * b) / len, m);
    sheet(w, c.swatch).quad(P(a, 0, 0), P(b, 0, 0), P(b, yb, 0), P(a, ya, 0), [a, 0, b, 1]);
    if (!verge) continue;
    steel(w, c.swatch);
    w.quad(P(a, ya - 0.16, 0.12), P(b, yb - 0.16, 0.12), P(b, yb + 0.05, 0.12), P(a, ya + 0.05, 0.12));
    w.quad(P(a, ya + 0.05, 0.12), P(b, yb + 0.05, 0.12), P(b, yb + 0.05, -0.04), P(a, ya + 0.05, -0.04));
    w.quad(P(a, ya - 0.16, 0), P(b, yb - 0.16, 0), P(b, yb - 0.16, 0.12), P(a, ya - 0.16, 0.12));
  }
  w.pop();
}

export function roof(w: MeshWriter, c: RoofCtx): void {
  if (isTank(c, c.level)) {
    tankTop(w, c);
    return;
  }
  const joined = c.edges.some((e, k) => e === 'joined' && isFoundry(c.town, c.town.neighbor(c.cell, k), c.level));
  if (!c.reserved && (joined || c.crnd(91) < 0.3)) {
    hallRoof(w, c);
    if (c.headroom > 14 && c.crnd(92) < (c.above + c.under >= 3 ? 0.5 : 0.22)) {
      w.frame(c.cx, c.y, c.cz);
      if (c.crnd(93) < 0.72) chimney(w, c, 0, 0, 4.5 + c.crnd(94) * 3.5);
      else flare(w, 0, 0, 1, 5 + c.crnd(94) * 2);
    }
    return;
  }
  w.surface(Mat.metal, 0x565b5c, { wear: 0.8 }).slab(plan(c.town, c.cell, c.level, c.edges.map((e) => (e === 'abuts' ? 0.42 : 0))), c.y);
  parapet(w, c, c.y, { height: 0.55, thick: 0.14, mat: Mat.corrugated, color: c.swatch.wall, cap: c.swatch.trim });
  if (c.reserved || c.headroom < 5) return;
  yard(w, c);
}

/** Machinery on a flat roof. */
function yard(w: MeshWriter, c: RoofCtx): void {
  const { hx, hz } = centreFrame(w, c.foot, c.y, Math.floor(c.crnd(95) * 4));
  const r = c.crnd(96);
  if (r < 0.34 && c.headroom > 12) {
    chimney(w, c, -hx * 0.4, -hz * 0.35, 5 + c.crnd(94) * 4);
    boiler(w, c, hx * 0.35, hz * 0.2, Math.min(0.85, hx * 0.4), hz * 0.62);
  } else if (r < 0.6 && c.headroom > 12) jib(w, c, hx);
  else if (r < 0.8) {
    boiler(w, c, -hx * 0.4, 0, Math.min(0.9, hx * 0.42), hz * 0.7);
    ventPipe(w, hx * 0.5, -hz * 0.5, 1.7, 0.24, true, 0x8f3b2a);
    crateStack(w, hx * 0.45, 0, hz * 0.05, (i) => c.crnd(120 + i));
  } else {
    hvac(w, 0, -hz * 0.3, Math.min(3, hx * 1.4), 1.4, 1.25, 0x7c8382);
    ventPipe(w, -hx * 0.6, hz * 0.5, 1.3, 0.2, true);
    pipe(w.stream('core'), c.crnd(97)).tube([[-hx * 0.6, 0.35, hz * 0.2], [hx * 0.6, 0.35, hz * 0.2], [hx * 0.75, 0.35, hz * 0.1], [hx * 0.75, 0.35, -hz * 0.8]], 0.16, 7);
  }
}

/** Brick stack with a ladder. */
function chimney(w: MeshWriter, c: RoofCtx, x: number, z: number, h: number): void {
  const r = 0.5 + c.crnd(98) * 0.18;
  w.stream('core').surface(Mat.concrete, 0x6f5a4e, { wear: 0.6 }).push().translate(x, 0, z);
  stack(w, r, h, 0.3);
  w.stream('detail').surface(Mat.metal, 0xc8962c, { wear: 0.5 });
  const at = (y: number) => r * (1 - (0.3 * y) / h) + 0.1;
  for (const s of [-0.18, 0.18]) w.quad([s - 0.025, 0, at(0)], [s + 0.025, 0, at(0)], [s + 0.025, h, at(h)], [s - 0.025, h, at(h)]);
  for (let y = 0.4; y < h; y += 0.5) w.box(-0.18, y, at(y) - 0.02, 0.18, y + 0.045, at(y) + 0.02, 'lrk');
  w.pop();
}

/** Horizontal drum on saddles, stoked at one end. */
function boiler(w: MeshWriter, c: RoofCtx, x: number, z: number, r: number, half: number): void {
  w.stream('core').push().translate(x, r + 0.35, z).rotate('x', Math.PI / 2);
  w.surface(Mat.metal, c.swatch.wall, { wear: 0.65 }).cylinder(0, -half, 0, half, r, r, 12, 'none');
  w.cylinder(0, half, 0, half + 0.22, r, r * 0.55, 12, 'top').push().rotate('x', Math.PI).cylinder(0, half, 0, half + 0.22, r, r * 0.55, 12, 'top').pop();
  steel(w, c.swatch);
  for (const y of [-half * 0.55, half * 0.45]) w.cylinder(0, y, 0, y + 0.14, r + 0.05, r + 0.05, 12, 'none');
  w.pop();
  for (const s of [-half * 0.55, half * 0.55]) w.box(x - r * 0.8, 0, z + s - 0.12, x + r * 0.8, r * 0.7, z + s + 0.12, 'tb');
  const front = z + half + 0.23;
  w.surface(Mat.neon, MOLTEN, { glow: 0.26 }).rect(x - 0.2, r + 0.1, x + 0.2, r + 0.4, front);
  bulb(w, x, r + 0.25, front + 0.3, MOLTEN, 160, { w: 0.4, mode: 2 });
  gauge(w, x, r + 0.62, front + 0.02, 0.13);
}

/** Jib crane reaching over an open edge. */
function jib(w: MeshWriter, c: RoofCtx, hx: number): void {
  const k = [0, 1, 2, 3].find((k) => c.edges[k] === 'open' && clearOver(c, k));
  if (k === undefined) {
    hvac(w, 0, 0, Math.min(3, hx * 1.4), 1.4, 1.25, 0x7c8382);
    return;
  }
  crane(w, c, 3.6, facing(w, c, k, c.y) + 2.6, 1.2 + c.crnd(99) * 2.2);
}
