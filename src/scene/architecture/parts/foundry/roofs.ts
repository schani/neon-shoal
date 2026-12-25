import { Mat, type MeshWriter } from '../../../../engine';
import { hash } from '../../../../model';
import type { RoomCtx, RoofCtx } from '../../context';
import { centreFrame, edgeOut } from '../common';
import { arc, plan, type Pt } from '../spire/outline';
import { dark, lit, type Look, lookAt, MERCURY, pipe, sheet, SODIUM, steel, zinc } from './look';
import { stack } from './services';
import { column, flood } from './steelwork';
import { flare, tankTop } from './tanks';
import { isFoundry, isTank, shopOf } from './works';

type V3 = readonly [number, number, number];

/** Height a hall roof reaches. */
export const RIDGE = 1.95;
const LOW = 0.2;

/** Saw-tooth over one building: glazed drops every `period` metres of world distance along a bearing, so that it runs through from cell to cell. */
interface Saw {
  period: number;
  ridge: number;
  cos: number;
  sin: number;
}

function sawOf(c: RoofCtx): Saw {
  const { b } = shopOf(c.town, c.cell, c.level);
  // Square to the walls of the building's first cell.
  const { quads, verts } = c.town.grid;
  const lead = Math.floor(b.id / 64);
  const k = b.rnd(380) < 0.5 ? 0 : 1;
  const [p, q] = [quads[lead * 4 + k]! * 2, quads[lead * 4 + k + 1]! * 2];
  const [dx, dz] = [verts[q]! - verts[p]!, verts[q + 1]! - verts[p + 1]!];
  const l = Math.hypot(dx, dz) || 1;
  const period = 2.6 + 2.6 * b.rnd(381);
  return { period, ridge: Math.min(RIDGE, LOW + period * (0.32 + 0.2 * b.rnd(382))), cos: dx / l, sin: dz / l };
}

const along = (s: Saw, q: Pt): number => q.x * s.cos + q.z * s.sin;
const across = (s: Saw, q: Pt): number => -q.x * s.sin + q.z * s.cos;
/** Roof height; at a ridge, `towards` picks the side. */
const rise = (s: Saw, u: number, towards: number): number => LOW + (s.ridge - LOW) * ((u - Math.floor(towards / s.period) * s.period) / s.period);

/** The others lie under flat decks. */
const sawtooth = (k: Look): boolean => k.works === 'mill' || k.works === 'brick';

/** Keep the part of a polygon with sign * (u - at) <= 0. */
function cut(s: Saw, poly: readonly Pt[], at: number, sign: number): Pt[] {
  const out: Pt[] = [];
  poly.forEach((q, i) => {
    const r = poly[(i + 1) % poly.length]!;
    const a = sign * (along(s, q) - at);
    const b = sign * (along(s, r) - at);
    if (a <= 0) out.push(q);
    if (a < 0 !== b < 0 && a !== b) out.push({ x: q.x + ((r.x - q.x) * a) / (a - b), z: q.z + ((r.z - q.z) * a) / (a - b) });
  });
  return out;
}

export function roof(w: MeshWriter, c: RoofCtx): void {
  if (isTank(c.town, c.cell, c.level)) {
    tankTop(w, c);
    return;
  }
  const k = lookAt(c.town, c.cell, c.level);
  const open = !c.reserved && c.headroom > 3;
  if (open && sawtooth(k)) {
    hall(w, c, k);
    if (c.headroom > 14 && c.crnd(92) < (c.above + c.under >= 3 ? 0.3 : 0.14)) {
      w.frame(c.cx, c.y, c.cz);
      stack(w, k, 0.5 + 0.2 * c.crnd(98), 6 + c.crnd(94) * 5, { brick: k.works === 'brick' });
    }
    return;
  }
  w.surface(Mat.bitumen, 0x565554, { wear: 0.8 }).slab(plan(c.town, c.cell, c.level), c.y);
  c.edges.forEach((e, i) => {
    if (e !== 'joined') edge(w, c, k, i, e === 'open');
  });
  if (open && c.headroom > 5) yard(w, c, k);
}

/** Low sheet parapet with a folded coping, or a flashing against the taller wall. */
function edge(w: MeshWriter, c: RoofCtx, k: Look, i: number, free: boolean): void {
  const l = edgeOut(w, c.foot, i, c.y);
  if (!free) {
    zinc(w).quad([0, 0.01, -0.16], [l, 0.01, -0.16], [l, 0.2, -0.01], [0, 0.2, -0.01]);
    return;
  }
  sheet(w, k);
  w.rect(0, 0, l, 0.5, 0);
  w.quad([l, 0, -0.12], [0, 0, -0.12], [0, 0.5, -0.12], [l, 0.5, -0.12]);
  zinc(w);
  w.quad([-0.04, 0.42, 0.045], [l + 0.04, 0.42, 0.045], [l + 0.04, 0.53, 0.045], [-0.04, 0.53, 0.045]);
  w.quad([-0.04, 0.53, 0.045], [l + 0.04, 0.53, 0.045], [l + 0.04, 0.51, -0.16], [-0.04, 0.51, -0.16]);
  w.quad([l + 0.04, 0.42, -0.16], [-0.04, 0.42, -0.16], [-0.04, 0.51, -0.16], [l + 0.04, 0.51, -0.16]);
}

/** Piece of the building's saw-tooth over this cell, closed with gables where no hall continues. */
function hall(w: MeshWriter, c: RoofCtx, k: Look): void {
  const flat = plan(c.town, c.cell, c.level, c.edges.map((e) => (e === 'abuts' ? 0.42 : 0)));
  const poly: Pt[] = [];
  for (let i = 0; i < flat.length; i += 2) poly.push({ x: flat[i]!, z: flat[i + 1]! });
  const s = sawOf(c);
  const { period, cos, sin } = s;
  const us = poly.map((q) => along(s, q));
  const [u0, u1] = [Math.min(...us), Math.max(...us)];
  w.frame(0, c.y, 0);
  const slope = (s.ridge - LOW) / period;
  const n = Math.hypot(1, slope);
  for (let i = Math.floor(u0 / period); i * period < u1; i++) {
    const a = i * period;
    const piece = cut(s, cut(s, poly, a, -1), a + period, 1);
    if (piece.length < 3) continue;
    const odd = hash(c.cell, i, 95);
    if (odd < 0.25) w.surface(k.works === 'brick' ? Mat.rustCorrugated : k.patch, k.works === 'brick' ? 0xffffff : k.patchColor, { wear: 0.95 });
    else w.surface(Mat.corrugated, k.works === 'brick' ? 0x5a5a58 : k.color, { wear: 0.9 });
    const first = w.count;
    for (const q of piece) w.vertex(q.x, rise(s, along(s, q), a + 0.1), q.z, (-slope * cos) / n, 1 / n, (-slope * sin) / n, across(s, q), (along(s, q) - a) * n);
    for (let j = 1; j < piece.length - 1; j++) w.tri(first, first + j + 1, first + j);
  }
  for (let i = Math.ceil(u0 / period); i * period < u1; i++) northLight(w, c, k, s, poly, i);
  c.edges.forEach((e, j) => {
    const other = c.town.neighbor(c.cell, j);
    if (e === 'abuts') return;
    if (e === 'joined' && isFoundry(c.town, other, c.level) && !c.isReserved(other, c.level) && shopOf(c.town, other, c.level).b.id === shopOf(c.town, c.cell, c.level).b.id) return;
    gable(w, c, k, s, j, e === 'open');
  });
}

/** Glazed drop of the saw-tooth: bars, dirty panes, gutter at its foot. The hall behind is lit or not as a whole. */
function northLight(w: MeshWriter, c: RoofCtx, k: Look, s: Saw, poly: readonly Pt[], i: number): void {
  const u = i * s.period;
  const hits = poly.flatMap((q, j) => {
    const r = poly[(j + 1) % poly.length]!;
    const [a, b] = [along(s, q) - u, along(s, r) - u];
    return a < 0 === b < 0 ? [] : [{ x: q.x + ((r.x - q.x) * a) / (a - b), z: q.z + ((r.z - q.z) * a) / (a - b) }];
  });
  if (hits.length < 2) return;
  hits.sort((p, q) => across(s, q) - across(s, p));
  const [l, r] = [hits[0]!, hits[hits.length - 1]!];
  const width = Math.hypot(r.x - l.x, r.z - l.z);
  if (width < 0.3) return;
  // x along the light, z out of the glass, towards the low side of the next bay.
  w.push().frame(l.x, c.y, l.z, (r.x - l.x) / width, (r.z - l.z) / width);
  const [y0, y1] = [LOW, s.ridge];
  const [a, b] = [y0 + 0.24, y1 - 0.12];
  sheet(w, k).rect(0, y0, width, a, 0);
  steel(w, k).rect(0, b, width, y1, 0.02);
  const lamp = shopOf(c.town, c.cell, c.level).b.rnd(970 + (i & 7));
  const on = lamp < 0.42;
  const color = lamp < 0.14 ? MERCURY : SODIUM;
  if (width > 0.7) {
    if (on) w.surface(Mat.glassFrosted, color, { seed: c.rnd(97), wear: 1, glow: 0.12 + 0.05 * c.rnd(98) });
    else w.surface(Mat.glassFrosted, 0x3a3f40, { seed: c.rnd(97), wear: 1 });
    w.rect(0, a, width, b, -0.03, [0, 0, width / 2.4, 1]);
    dark(w);
    const n = Math.max(1, Math.round(width / 0.6));
    for (let j = 0; j <= n; j++) {
      const x = Math.min(width - 0.02, Math.max(0.02, (width * j) / n));
      w.box(x - 0.018, a, -0.03, x + 0.018, b, 0.025, 'ktb');
    }
    const m = (a + b) / 2;
    w.box(0, m - 0.02, -0.03, width, m + 0.02, 0.018, 'klr');
    if (on && width > 1.5) w.light('rect', width / 2, m, 0.05, { color, power: 70, w: width * 0.9, h: b - a });
  } else sheet(w, k).rect(0, a, width, b, 0);
  zinc(w);
  w.quad([0, y1 - 0.06, 0.12], [width, y1 - 0.06, 0.12], [width, y1 + 0.02, 0], [0, y1 + 0.02, 0]);
  w.quad([0, y0 + 0.02, 0.24], [width, y0 + 0.02, 0.24], [width, y0 + 0.16, 0.24], [0, y0 + 0.16, 0.24]);
  w.quad([width, y0 + 0.02, 0.24], [0, y0 + 0.02, 0.24], [0, y0 + 0.16, 0.24], [width, y0 + 0.16, 0.24]);
  w.pop();
}

/** End wall under the saw-tooth along edge j, with a bargeboard where it looks outside. */
function gable(w: MeshWriter, c: RoofCtx, k: Look, s: Saw, j: number, free: boolean): void {
  const len = edgeOut(w, c.foot, j, c.y);
  const i = (j + 1) % 4;
  const ul = along(s, { x: c.foot[i * 2]!, z: c.foot[i * 2 + 1]! });
  const ur = along(s, { x: c.foot[j * 2]!, z: c.foot[j * 2 + 1]! });
  const stops = [0, len];
  if (Math.abs(ur - ul) > 1e-3)
    for (let n = Math.ceil(Math.min(ul, ur) / s.period); n * s.period < Math.max(ul, ur); n++) {
      const x = ((n * s.period - ul) / (ur - ul)) * len;
      if (x > 0.01 && x < len - 0.01) stops.push(x);
    }
  stops.sort((a, b) => a - b);
  for (let n = 0; n < stops.length - 1; n++) {
    const [a, b] = [stops[n]!, stops[n + 1]!];
    const mid = ul + ((ur - ul) * (a + b)) / 2 / len;
    const ya = rise(s, ul + ((ur - ul) * a) / len, mid);
    const yb = rise(s, ul + ((ur - ul) * b) / len, mid);
    if (k.works === 'brick') w.surface(Mat.brick, k.brick, { wear: 0.85 });
    else sheet(w, k);
    w.quad([a, 0, 0], [b, 0, 0], [b, yb, 0], [a, ya, 0], [a, 0, b, 1]);
    if (!free) continue;
    zinc(w);
    w.quad([a, ya - 0.16, 0.08], [b, yb - 0.16, 0.08], [b, yb + 0.04, 0.08], [a, ya + 0.04, 0.08]);
    w.quad([a, ya + 0.04, 0.08], [b, yb + 0.04, 0.08], [b, yb + 0.04, -0.04], [a, ya + 0.04, -0.04]);
    w.quad([a, ya - 0.16, 0], [b, yb - 0.16, 0], [b, yb - 0.16, 0.08], [a, ya - 0.16, 0.08]);
  }
}

/** What stands on a flat deck: the end of the process below. */
function yard(w: MeshWriter, c: RoofCtx, k: Look): void {
  const { hx, hz } = centreFrame(w, c.foot, c.y, Math.floor(c.crnd(95) * 4));
  const [x, z] = [hx - 0.6, hz - 0.6];
  if (x < 1 || z < 1) return;
  const tall = c.headroom > 14;
  const r = c.crnd(96);
  if (tall && r < 0.16 && c.edges.some((e, i) => e === 'open' && clearOver(c, i))) jib(w, c, k);
  else if (k.works === 'silo') gantry(w, k, c, x, z);
  else if (k.works === 'still') {
    if (tall && r < 0.5 && c.above + c.under >= 2) flare(w, k, 8 + 4 * c.crnd(94));
    else exchanger(w, k, c, x * 0.3, 0, z * 0.85);
  } else if (k.works === 'plant') {
    if (tall && r < 0.45) {
      w.push().translate(-x * 0.5, 0, -z * 0.4);
      stack(w, k, 0.42 + 0.2 * c.crnd(98), 6 + c.crnd(94) * 6);
      w.pop();
    } else cyclone(w, k, c, -x * 0.45, -z * 0.1);
    exchanger(w, k, c, x * 0.5, 0, z * 0.8);
  } else if (k.works === 'grid') monitor(w, k, c, x, z);
  else if (k.works === 'plate') cyclone(w, k, c, x * 0.3, 0);
  else {
    fans(w, k, c, x, z);
    if (tall && c.crnd(99) < 0.35) mast(w, k, -x * 0.85, z * 0.85, 5.5);
  }
}

/** Conveyor gallery over the cells of a silo: sheeted, on legs, with a hatch over every cell. */
function gantry(w: MeshWriter, k: Look, c: RoomCtx, x: number, z: number): void {
  const [y0, y1, half] = [0.9 + 0.5 * c.crnd(122), 3.1, 0.75];
  steel(w, k);
  for (const s of [-0.8, 0.1, 0.8]) for (const q of [-1, 1]) w.box(x * s - 0.06, 0, half * 0.8 * q - 0.06, x * s + 0.06, y0, half * 0.8 * q + 0.06, 'tb');
  w.surface(k.patch, k.patchColor, { wear: 0.9 });
  const profile = [[-half, y0], [half, y0], [half, y1 - 0.5], [0, y1], [-half, y1 - 0.5]] as const;
  for (let i = 0; i < 5; i++) {
    const [a, b] = [profile[i]!, profile[(i + 1) % 5]!];
    w.quad([x, a[1], a[0]], [-x, a[1], a[0]], [-x, b[1], b[0]], [x, b[1], b[0]]);
  }
  for (const s of [-1, 1]) {
    const at = (q: readonly [number, number]) => [x * s, q[1], q[0]] as const;
    const [a, b, d, e, f] = profile.map(at) as [V3, V3, V3, V3, V3];
    if (s > 0) w.quad(b, a, f, d).quad(d, f, e, e);
    else w.quad(a, b, d, f).quad(f, d, e, e);
  }
  const on = c.crnd(123) < 0.5;
  w.surface(Mat.window, on ? 0xffc98e : 0x33383a, { seed: c.crnd(124), wear: 0.9, glow: on ? 0.1 : 0 }).rect(-x * 0.8, y0 + 0.9, x * 0.8, y0 + 1.35, half + 0.006, [0, 0, 2, 1]);
  zinc(w);
  for (const s of [-0.5, 0.4]) w.box(x * s - 0.3, 0, half + 0.25, x * s + 0.3, 0.22, half + 0.85, 'b');
  pipe(w, c.crnd(125)).tube([[x * 0.5, y0, 0], [x * 0.5, 0.3, 0.2], [x * 0.5, 0, 0.2]], 0.16, 9);
}

/** Raised strip of glass along the middle of a daylight factory, beside its water tank. */
function monitor(w: MeshWriter, k: Look, c: RoomCtx, x: number, z: number): void {
  const [h, d] = [1.1 + 0.5 * c.crnd(126), z * 0.45];
  const on = c.crnd(127) < 0.45;
  w.surface(Mat.stainedConcrete, 0x7f7c74, { wear: 0.8 }).box(-x, 0, -d, x * 0.5, 0.35, d, 'b');
  for (const s of [0, 1]) {
    w.push().rotate('y', Math.PI * s);
    const [a, b] = s ? [-x * 0.5, x] : [-x, x * 0.5];
    w.surface(Mat.glassFrosted, on ? SODIUM : 0x3a3f40, { seed: c.crnd(128), wear: 1, glow: on ? 0.12 : 0 }).rect(a, 0.35, b, h, d - 0.05, [0, 0, 3, 1]);
    dark(w);
    const n = Math.max(2, Math.round((b - a) / 0.7));
    for (let i = 0; i <= n; i++) w.box(a + ((b - a) * i) / n - 0.02, 0.35, d - 0.06, a + ((b - a) * i) / n + 0.02, h, d, 'ktb');
    w.pop();
  }
  zinc(w, 0.9).box(-x - 0.1, h, -d - 0.15, x * 0.5 + 0.1, h + 0.1, d + 0.15, '');
  sheet(w, k).box(-x, 0.35, -d + 0.02, -x + 0.02, h, d - 0.02, '').box(x * 0.5 - 0.02, 0.35, -d + 0.02, x * 0.5, h, d - 0.02, '');
  // Tank on legs for the sprinklers.
  const q = Math.min(0.75, z * 0.5);
  steel(w, k);
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) column(w, x * 0.78 + sx * q * 0.6, sz * q * 0.6, 0, 1.9, 0.06);
  w.surface(Mat.chippedPaint, 0x6f6a5c, { wear: 0.95 }).cylinder(x * 0.78, 1.9, 0, 3.5, q, q, 18, 'none').cylinder(x * 0.78, 3.5, 0, 3.9, q + 0.06, 0.08, 18, 'both');
}

/** Two drums over each other in a frame. */
function exchanger(w: MeshWriter, k: Look, c: RoomCtx, x: number, z: number, half: number): void {
  const r = 0.42;
  [0.75, 1.75].forEach((y, i) => {
    w.push().translate(x, y, z).rotate('x', Math.PI / 2);
    pipe(w, c.crnd(110 + i));
    arc(w, Math.PI * 2, 0, [[-half, 0], [-half + 0.06, r * 0.75], [-half + 0.2, r], [half - 0.2, r], [half - 0.06, r * 0.75], [half, 0]], 14);
    steel(w, k);
    for (const s of [-half + 0.25, half - 0.3]) w.cylinder(0, s, 0, s + 0.06, r + 0.06, r + 0.06, 14, 'both');
    w.pop();
  });
  for (const s of [-half * 0.5, half * 0.5]) {
    w.box(x - r - 0.14, 0, z + s - 0.05, x - r - 0.04, 1.8, z + s + 0.05, 'b').box(x + r + 0.04, 0, z + s - 0.05, x + r + 0.14, 1.8, z + s + 0.05, 'b');
    w.box(x - r - 0.14, 0.28, z + s - 0.05, x + r + 0.14, 0.38, z + s + 0.05).box(x - r - 0.14, 1.27, z + s - 0.05, x + r + 0.14, 1.37, z + s + 0.05);
  }
  pipe(w, c.crnd(112)).tube([[x, 2.1, z - half * 0.3], [x, 2.55, z - half * 0.3], [x, 2.7, z - half * 0.3 - 0.15], [x, 2.7, z - half * 0.9], [x - 0.15, 2.7, z - half * 1.02], [x - 0.7, 2.7, z - half * 1.02], [x - 0.8, 2.6, z - half * 1.02], [x - 0.8, 0, z - half * 1.02]], 0.1, 8);
}

/** Dust cyclone on four legs with its inlet duct. */
function cyclone(w: MeshWriter, k: Look, c: RoomCtx, x: number, z: number): void {
  const r = 0.7;
  steel(w, k);
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) column(w, x + sx * 0.62, z + sz * 0.62, 0, 2.5, 0.06);
  w.push().translate(x, 0, z);
  w.surface(Mat.chippedPaint, 0x7b7f7a, { wear: 0.85 });
  arc(w, Math.PI * 2, 0, [[0.7, 0.14], [2.3, r], [3.9, r], [3.98, r * 0.5], [3.98, 0.3], [4.6, 0.3]], 16);
  zinc(w).cylinder(0, 4.6, 0, 4.62, 0.3, 0.3, 14, 'top').cylinder(0, 4.8, 0, 5.05, 0.5, 0.05, 14, 'both');
  for (const y of [2.32, 3.8]) w.cylinder(0, y, 0, y + 0.06, r + 0.04, r + 0.04, 16, 'both');
  w.tube([[0.3, 3.5, r - 0.25], [1.4, 3.5, r - 0.25], [1.75, 3.2, r - 0.25], [1.75, 0, r - 0.25]], 0.26, 10);
  w.pop();
  if (c.crnd(113) < 0.35) w.anchor('steam', x, 5, z, 0.8, 0xd8d4cc);
}

/** Extract fans in a row, a pipe rack, drums. */
function fans(w: MeshWriter, k: Look, c: RoomCtx, x: number, z: number): void {
  const n = Math.max(1, Math.min(3, Math.floor(x / 0.75)));
  for (let i = 0; i < n; i++) {
    const fx = -x * 0.7 + 0.5 + i * 1.45;
    zinc(w, 0.9).cylinder(fx, 0, -z * 0.5, 0.75, 0.42, 0.42, 14, 'none').cylinder(fx, 0.75, -z * 0.5, 0.85, 0.42, 0.62, 14, 'none').cylinder(fx, 0.95, -z * 0.5, 1.15, 0.62, 0.2, 14, 'both');
  }
  steel(w, k);
  for (const s of [-0.75, 0, 0.75]) w.box(x * s - 0.04, 0, z * 0.5 - 0.5, x * s + 0.04, 0.3, z * 0.5 + 0.5, 'b');
  [0.13, 0.08, 0.055, 0.08].forEach((r, i) => pipe(w, c.crnd(114 + i)).tube([[-x, 0.3 + r, z * 0.5 - 0.36 + i * 0.24], [x * 0.9, 0.3 + r, z * 0.5 - 0.36 + i * 0.24], [x, 0.24 + r, z * 0.5 - 0.36 + i * 0.24], [x, 0, z * 0.5 - 0.36 + i * 0.24]], r, 7));
  w.stream('detail').prop('barrel_rusty', x * 0.7, 0, -z * 0.7, { seed: c.crnd(118) }).prop('barrel_steel', x * 0.7 - 0.66, 0, -z * 0.62, { seed: c.crnd(119), wear: 0.8 }).stream('core');
}

/** Lattice mast with flood lamps. */
function mast(w: MeshWriter, k: Look, x: number, z: number, h: number): void {
  w.push().translate(x, 0, z);
  steel(w, k);
  for (const [sx, sz] of [[-1, -1], [1, -1], [0, 1]] as const) w.tube([[sx * 0.24, 0, sz * 0.24], [sx * 0.13, h, sz * 0.13]], 0.028, 5);
  w.stream('detail');
  for (let i = 0; i < h * 1.6; i++) {
    const [y0, y1] = [i / 1.6, Math.min(h, (i + 1) / 1.6)];
    const s = 0.23 - (0.11 * y0) / h;
    w.tube([[i % 2 ? -s : s, y0, -s], [i % 2 ? s : -s, y1, -s]], 0.012, 3).tube([[i % 2 ? -s : 0, y0, i % 2 ? -s : s], [i % 2 ? 0 : -s, y1, i % 2 ? s : -s]], 0.012, 3);
  }
  w.stream('core');
  steel(w, k).box(-0.75, h, -0.05, 0.75, h + 0.08, 0.05, '');
  for (const s of [-0.5, 0.5]) flood(w, s, h - 0.12, -0.45, s < 0 ? 2600 : 0, SODIUM, 0.55);
  w.pop();
}

/** Nothing stands or hangs above this level across edge k. */
const clearOver = (c: Pick<RoomCtx, 'town' | 'cell' | 'level'>, k: number): boolean => c.town.top(c.town.neighbor(c.cell, k)) <= c.level;

/** Slewing crane on a mast reaching over an open edge: lattice boom, trolley, block and hook. */
function jib(w: MeshWriter, c: RoofCtx, k: Look): void {
  const e = [0, 1, 2, 3].find((i) => c.edges[i] === 'open' && clearOver(c, i))!;
  const j = (e + 1) % 4;
  const [mx, mz] = [(c.foot[e * 2]! + c.foot[j * 2]!) / 2 - c.cx, (c.foot[e * 2 + 1]! + c.foot[j * 2 + 1]!) / 2 - c.cz];
  const l = Math.hypot(mx, mz) || 1;
  w.frame(c.cx, c.y, c.cz, mx / l, mz / l);
  const [h, reach] = [6.2, l + 3.2];
  w.surface(Mat.concrete, 0x6c6a64, { wear: 0.9 }).box(-0.7, 0, -0.7, 0.7, 0.4, 0.7, 'b');
  w.surface(Mat.chippedPaint, 0x9a7a34, { wear: 0.9 });
  const legs = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;
  const s = 0.38;
  for (const [sx, sz] of legs) w.box(sx * s - 0.07, 0.4, sz * s - 0.07, sx * s + 0.07, h, sz * s + 0.07, 'tb');
  // Boom: two lower chords, one upper.
  const tail = -2.4;
  for (const sz of [-0.34, 0.34]) w.box(tail, h + 0.35, sz - 0.05, reach, h + 0.45, sz + 0.05, '');
  w.box(tail + 0.3, h + 1.2, -0.05, reach - 0.8, h + 1.3, 0.05, '');
  w.tube([[-0.3, h + 0.4, 0], [0.2, h + 2.5, 0]], 0.06, 6).tube([[0.5, h + 0.4, 0], [0.2, h + 2.5, 0]], 0.06, 6);
  w.stream('detail');
  for (const [sx, sz] of legs) for (let i = 0; i < 5; i++) {
    const [y0, y1] = [0.4 + ((h - 0.4) * i) / 5, 0.4 + ((h - 0.4) * (i + 1)) / 5];
    // Each leg braces the face it starts.
    const [tx, tz] = [-sz * (sx * sz > 0 ? 1 : -1), sx * (sx * sz > 0 ? 1 : -1)];
    w.tube([[sx * s, i % 2 ? y0 : y1, sz * s], [tx * s, i % 2 ? y1 : y0, tz * s]], 0.025, 3);
  }
  const n = Math.round((reach - tail) / 0.8);
  for (let i = 0; i < n; i++) {
    const [a, b] = [tail + 0.3 + ((reach - tail - 1.1) * i) / n, tail + 0.3 + ((reach - tail - 1.1) * (i + 1)) / n];
    for (const sz of [-0.32, 0.32]) w.tube([[a, i % 2 ? h + 1.24 : h + 0.4, i % 2 ? 0 : sz], [b, i % 2 ? h + 0.4 : h + 1.24, i % 2 ? sz : 0]], 0.02, 3);
  }
  dark(w).tube([[0.2, h + 2.5, 0], [reach - 0.9, h + 1.25, 0]], 0.018, 4).tube([[0.2, h + 2.5, 0], [tail + 0.4, h + 1.25, 0]], 0.018, 4);
  w.stream('core');
  w.surface(Mat.concrete, 0x5c5f5d, { wear: 0.8 }).box(tail - 0.1, h - 0.2, -0.45, tail + 0.75, h + 0.34, 0.45, '');
  // Slewing ring; the cab hangs from the boom, its glass leaning out over the drop.
  dark(w).cylinder(0, h, 0, h + 0.3, 0.52, 0.52, 14, 'both');
  const [y, t] = [h - 1.35, h + 0.34];
  const [z0, z1] = [0.42, 1.34];
  steel(w, k).box(0.55, t, z0 - 0.4, 1.75, t + 0.06, z1 + 0.06, '');
  w.box(0.6, y, z0, 1.35, y + 0.55, z1, '');
  w.quad([1.35, y, z1], [1.35, y, z0], [1.62, y + 0.55, z0], [1.62, y + 0.55, z1]);
  w.quad([1.35, y, z1], [1.62, y + 0.55, z1], [1.35, y + 0.55, z1], [1.35, y + 0.55, z1]);
  w.quad([1.35, y, z0], [1.35, y + 0.55, z0], [1.62, y + 0.55, z0], [1.62, y + 0.55, z0]);
  for (const z of [z0, z1 - 0.05]) w.box(0.6, y + 0.55, z, 0.66, t, z + 0.05, 'tb').box(1.57, y + 0.55, z, 1.62, t, z + 0.05, 'tb');
  w.surface(Mat.window, 0x2a3032, { seed: c.crnd(120), wear: 0.7 });
  w.quad([1.6, y + 0.55, z1], [1.6, y + 0.55, z0], [1.6, t, z0], [1.6, t, z1], [0, 0, 1, 1]);
  w.quad([0.66, y + 0.55, z1 - 0.02], [1.57, y + 0.55, z1 - 0.02], [1.57, t, z1 - 0.02], [0.66, t, z1 - 0.02], [0, 0, 1, 1]);
  w.quad([1.57, y + 0.55, z0 + 0.02], [0.66, y + 0.55, z0 + 0.02], [0.66, t, z0 + 0.02], [1.57, t, z0 + 0.02], [0, 0, 1, 1]);
  const hook = reach - 1.3;
  const drop = 2 + 4 * c.crnd(121);
  dark(w).box(hook - 0.35, h + 0.2, -0.4, hook + 0.35, h + 0.36, 0.4, '');
  for (const sz of [-0.09, 0.09]) w.box(hook - 0.012, h - drop, sz - 0.012, hook + 0.012, h + 0.22, sz + 0.012, 'tb');
  w.surface(Mat.chippedPaint, 0x8a6c28, { wear: 0.95 }).box(hook - 0.12, h - drop - 0.45, -0.16, hook + 0.12, h - drop, 0.16, '');
  dark(w).tube([[hook, h - drop - 0.45, 0], [hook, h - drop - 0.62, 0], [hook + 0.13, h - drop - 0.78, 0], [hook + 0.24, h - drop - 0.62, 0]], 0.035, 6);
  lit(w, 0xff2418, 0.75).cylinder(0.2, h + 2.5, 0, h + 2.66, 0.06, 0.05, 8, 'both');
  w.push().translate(reach * 0.55, h + 0.3, 0);
  flood(w, 0, 0, -0.52, 1500, SODIUM, 0.05);
  w.pop();
}
