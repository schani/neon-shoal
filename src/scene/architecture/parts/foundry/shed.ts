import { Mat, type MeshWriter } from '../../../../engine';
import type { WallCtx } from '../../context';
import { band, bulb, doorUnit, face, type Hole, holedWall, louvre, shutter, streetClutter, windowUnit } from '../common';
import { beam } from '../spire/solids';
import { type Panel, rail, sweep } from '../spire/outline';
import { catwalkLevel, gauge, hazard, isFoundry, MOLTEN, notice, numeral, sheet, SODIUM, sodiumLamp, steel } from './look';
import { pipeRack, riserMain } from './pipes';

type Bay = 'furnace' | 'dock' | 'shop' | 'sash' | 'strip' | 'fan' | 'louvre' | 'blank' | 'conveyor' | 'hoist' | 'flue';

/** What stands in the middle of this wall. */
function bayOf(c: WallCtx): Bay {
  const e = c.wall.edge;
  const r = c.frnd(e, 1);
  const big = climber(c);
  if (big) return big;
  if (c.door) return c.level > 1 ? 'shop' : r < 0.3 ? 'furnace' : r < 0.62 ? 'dock' : 'shop';
  if (c.w < 2.6) return 'louvre';
  // One floor of the facade carries the building's number.
  if (Math.floor(c.frnd(e, 19) * 5) + 2 === c.level && c.frnd(e, 18) < 0.6) return 'blank';
  if (c.level > 1 && c.w > 3.6 && c.opposite > 6 && !catwalkLevel(c.level) && c.rise === 0 && c.rnd(21 + e) < 0.1) return 'conveyor';
  const q = c.frnd(e, 20 + (c.level >> 1));
  return q < 0.52 ? 'sash' : q < 0.76 ? 'strip' : q < 0.88 ? 'fan' : 'louvre';
}

/** Something big climbs this facade from the ground to above the roof: a bucket elevator or a flue. */
function climber(c: WallCtx): 'hoist' | 'flue' | null {
  if (!c.grounded || c.above + c.under < 2 || c.w < 3.4 || c.opposite < 6) return null;
  const r = c.frnd(c.wall.edge, 17);
  return r < 0.12 ? 'hoist' : r < 0.26 ? 'flue' : null;
}

/** Corrugated hall in an outside steel frame. */
export function shed(w: MeshWriter, c: WallCtx, p: Panel): void {
  const e = c.wall.edge;
  const { swatch: s, h } = c;
  const mid = c.w / 2;
  const bay = bayOf(c);
  const plinth = c.under === 0 && c.grounded ? 0.45 : 0;
  const low = Math.max(plinth + 0.5, c.rise + 0.25);
  const half = Math.min(c.w / 2 - 0.55, 1.7);

  let hole: Hole | null = null;
  if (bay === 'furnace') hole = { x0: mid - Math.min(half, 1.35), x1: mid + Math.min(half, 1.35), y0: 0, y1: 2.3 };
  else if (bay === 'dock') hole = { x0: mid - Math.min(half, 1.5), x1: mid + Math.min(half, 1.5), y0: 0, y1: 2.4 };
  else if (bay === 'sash') hole = { x0: mid - half, x1: mid + half, y0: low, y1: 2.75 };
  else if (bay === 'strip') hole = { x0: mid - half, x1: mid + half, y0: Math.max(low, 1.75), y1: 2.65 };
  const holes: Hole[] = hole ? [hole] : [];
  if (bay === 'shop') {
    holes.push({ x0: 0.5, x1: 1.5, y0: 0, y1: 2.15 });
    if (c.w > 3.4) holes.push({ x0: 1.95, x1: c.w - 0.5, y0: Math.max(0.9, low), y1: 2.4 });
  }
  sheet(w, s);
  holedWall(w, 0, 0, c.w, h, holes, 0.22);
  // Thresholds.
  w.surface(Mat.concrete, 0x5c5a55, { wear: 0.8 });
  for (const o of holes) if (o.y0 === 0) w.quad([o.x0, 0.01, 0.06], [o.x1, 0.01, 0.06], [o.x1, 0.01, -0.32], [o.x0, 0.01, -0.32]);

  if (plinth) {
    w.surface(Mat.concrete, 0x6c6e6a, { wear: 0.8 });
    const spans = bay === 'shop' ? [[1.5, c.w]] : bay === 'furnace' || bay === 'dock' ? [[0, hole!.x0], [hole!.x1, c.w]] : [[0, c.w]];
    for (const [a, b] of spans as [number, number][]) sweep(w, p, [[0, 0], [0, 0.1], [plinth, 0.1], [plinth + 0.06, 0]], { ...(a > 0 && { from: a, left: true }), ...(b < c.w && { to: b, right: true }) });
  }

  frameWork(w, c, p, bay);
  if (bay === 'furnace') furnace(w, c, hole!);
  else if (bay === 'dock') dock(w, c, hole!);
  else if (bay === 'shop') {
    doorUnit(w, holes[0]!, s.trim, SODIUM);
    if (holes[1]) windowUnit(w, holes[1], c.rnd(e + 3), { frame: 0x2c3032, cols: 3, rows: 2, deep: 0.22, power: 1.6 });
  } else if (hole) windowUnit(w, hole, c.rnd(e + 3), { frame: 0x2c3032, cols: bay === 'sash' ? 4 : 5, rows: bay === 'sash' ? 3 : 1, sill: s.trim, deep: 0.22, power: 1.4 });
  else if (bay === 'fan') extractor(w, mid, Math.max(1.7, c.rise + 1.05), 0.95, s.trim);
  else if (bay === 'hoist') hoist(w, c, mid);
  else if (bay === 'flue') flue(w, c, mid);
  else if (bay === 'blank') blank(w, c, p);
  else if (bay === 'conveyor') conveyor(w, c);
  else vents(w, c, p);

  const big = bay === 'hoist' || bay === 'flue';
  if (c.rise === 0 && !big) pipeRack(w, c, p, 2.86);
  if (c.frnd(e, 33) < 0.28 && c.opposite > 4 && bay !== 'shop') riserMain(w, c, c.w - 0.42, 0.17, c.frnd(e, 34));
  if (big) return;
  if (catwalkLevel(c.level) && !c.wall.walkOut && c.opposite > 4) catwalk(w, c, p);
  if (c.above + c.under >= 2 && c.frnd(e, 35) < 0.3 && c.opposite > 4 && !c.wall.walkOut) ladder(w, c, 0.45);
  if ((c.level === 1 && c.door) || c.frnd(e, 40 + c.level) < 0.14) sodiumLamp(w, bay === 'shop' ? 2.2 : mid, 2.62, c.door ? 7 : 4.5);
  if (c.door && c.level === 1) {
    const free: [number, number][] = bay === 'shop' ? [[1.7, c.w - 0.3]] : [[0.3, hole!.x0 - 0.15], [hole!.x1 + 0.15, c.w - 0.3]];
    streetClutter(w, free, { swatch: s, rnd: (i) => c.frnd(e, 500 + i) }, 0.6);
  }
}

/** Posts, floor beam and, on tall facades, bracing that runs from the ground to the roof. */
function frameWork(w: MeshWriter, c: WallCtx, p: Panel, bay: Bay): void {
  const { h, swatch: s } = c;
  const e = c.wall.edge;
  steel(w, s);
  band(w, c, h - 0.3, h, 0.18, 0.04);
  for (const right of [false, true]) {
    const tan = Math.tan((right ? p.right : p.left).half);
    const X = (d: number, z: number) => (right ? c.w + tan * z - d : -tan * z + d);
    const [a, b] = right ? [0.2, 0] : [0, 0.2];
    w.quad([X(a, 0.16), 0, 0.16], [X(b, 0.16), 0, 0.16], [X(b, 0.16), h - 0.3, 0.16], [X(a, 0.16), h - 0.3, 0.16]);
    if (right) w.quad([X(0.2, 0), 0, 0], [X(0.2, 0.16), 0, 0.16], [X(0.2, 0.16), h - 0.3, 0.16], [X(0.2, 0), h - 0.3, 0]);
    else w.quad([X(0.2, 0.16), 0, 0.16], [X(0.2, 0), 0, 0], [X(0.2, 0), h - 0.3, 0], [X(0.2, 0.16), h - 0.3, 0.16]);
  }
  const tall = c.above + c.under >= 2;
  if ((tall && c.frnd(e, 36) < 0.36 && (bay === 'sash' || bay === 'strip')) || !c.grounded) {
    const y1 = h - 0.3;
    beam(w, 0.1, 0, c.w - 0.1, y1, 0.02, 0.13, false, 0.07);
    beam(w, 0.1, y1, c.w - 0.1, 0, 0.02, 0.17, false, 0.07);
    w.box(c.w / 2 - 0.22, y1 / 2 - 0.22, 0.02, c.w / 2 + 0.22, y1 / 2 + 0.22, 0.2);
  }
}

/** Open hearth behind a grille, spilling light over the street. */
function furnace(w: MeshWriter, c: WallCtx, o: Hole): void {
  const { x0, x1, y1 } = o;
  const d = -1.15;
  w.surface(Mat.rust, 0x5a3626, { wear: 0.9 });
  w.quad([x0, 0, 0], [x0, 0, d], [x0, y1, d], [x0, y1, 0]);
  w.quad([x1, 0, d], [x1, 0, 0], [x1, y1, 0], [x1, y1, d]);
  w.quad([x0, y1, d], [x1, y1, d], [x1, y1, 0], [x0, y1, 0]);
  w.surface(Mat.rust, 0x3a241a, { wear: 0.95 }).rect(x0, 0.7, x1, y1, d);
  // Nested arches of heat at the back, hotter towards the bed.
  const c0 = (x0 + x1) / 2;
  const arch = (half: number, top: number, z: number) => {
    const first = w.vertex(c0, 0.75, z, 0, 0, 1, 0, 0);
    for (let i = 0; i <= 8; i++) {
      const a = (i / 8) * Math.PI;
      w.vertex(c0 + Math.cos(a) * half, 0.75 + Math.sin(a) * top, z, 0, 0, 1, 0, 0);
      if (i) w.tri(first, first + i, first + i + 1);
    }
  };
  [0xc84a10, 0xe8781c, 0xffb048].forEach((heat, i) => {
    w.surface(Mat.rust, heat, { glow: [0.14, 0.2, 0.28][i]!, wear: 0.4 });
    arch((x1 - x0) / 2 - 0.12 - i * 0.28, y1 - 0.9 - i * 0.36, d + 0.02 + i * 0.02);
  });
  w.surface(Mat.rust, MOLTEN, { glow: 0.24, wear: 0.4 }).quad([x0, 0.74, -0.32], [x1, 0.74, -0.32], [x1, 0.74, d], [x0, 0.74, d]);
  w.surface(Mat.concrete, 0x4a3f38, { wear: 0.9 }).rect(x0, 0, x1, 0.74, -0.3);
  w.quad([x0, 0.75, -0.3], [x1, 0.75, -0.3], [x1, 0.75, -0.5], [x0, 0.75, -0.5]);
  // Lintel, hood and grille.
  steel(w, c.swatch);
  w.box(x0 - 0.2, y1 - 0.05, 0, x1 + 0.2, y1 + 0.25, 0.3);
  for (const x of [x0 - 0.2, x1]) w.box(x, 0, 0, x + 0.2, y1, 0.3, 'kb');
  const n = 5;
  for (let i = 1; i < n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    w.box(x - 0.045, 0.74, -0.22, x + 0.045, y1, -0.13, 'ktb');
  }
  w.box(x0, 1.45, -0.24, x1, 1.55, -0.11, 'klr');
  // Casting runner: a kerbed gutter of slag leading out of the hearth.
  const m = (x0 + x1) / 2;
  w.surface(Mat.neon, MOLTEN, { glow: 0.24 }).rect(m - 0.12, 0, m + 0.12, 0.74, -0.285);
  w.quad([m - 0.1, 0.03, 1.35], [m + 0.1, 0.03, 1.35], [m + 0.1, 0.03, -0.28], [m - 0.1, 0.03, -0.28]);
  w.surface(Mat.rust, 0x4a3024, { wear: 0.8 });
  for (const s of [-1, 1]) w.box(m + s * 0.17 - 0.07, 0, -0.28, m + s * 0.17 + 0.07, 0.09, 1.42, 'kb');
  w.box(m - 0.24, 0, 1.35, m + 0.24, 0.09, 1.5, 'b');
  bulb(w, m, 0.7, 0.35, MOLTEN, 1100, { w: 0.6, mode: 2, shadow: 1 });
  w.emit(m, 0.5, 1.6, MOLTEN, 3, 2);
  w.anchor('sparks', m, 1.3, 0.1, 0.8, 0xffa040);
}

/** Loading bay with a shutter that is rarely quite closed. */
function dock(w: MeshWriter, c: WallCtx, o: Hole): void {
  const { x0, x1, y1 } = o;
  const e = c.wall.edge;
  const open = c.frnd(e, 41) < 0.45 ? 0.35 + c.frnd(e, 42) * 0.4 : 0;
  if (open) {
    w.surface(Mat.window, 0xffffff, { seed: 0.93, glow: 0.12 }).rect(x0, 0, x1, y1, -0.21, [0, 0, 1, 1]);
    face(w, x0 + 0.1, 0.05, x1 - 0.1, y1 * open, -0.15, SODIUM, 0.3, 0.8, { shadow: 0.8 });
  }
  shutter(w, o, c.swatch.trim, open, 0, 0.22);
  hazard(w);
  for (const x of [x0 - 0.2, x1]) w.box(x, 0, 0, x + 0.2, y1, 0.2, 'kb');
  w.box(x0 - 0.2, y1, 0.05, x1 + 0.2, y1 + 0.24, 0.24);
  w.stream('detail').surface(Mat.plastic, 0x15181a, { wear: 0.7 });
  for (const x of [x0 + 0.25, x1 - 0.55]) w.box(x, 0.1, -0.05, x + 0.3, 0.55, 0.22);
}

/** Enclosed bucket elevator with a winch house standing over the roof. */
function hoist(w: MeshWriter, c: WallCtx, x: number): void {
  const { h, swatch: s } = c;
  const [a, b, z] = [x - 0.72, x + 0.72, 0.95];
  sheet(w.stream('core'), s, 0.4).box(a, 0, 0, b, h, z, 'ktb');
  steel(w, s);
  for (const q of [a, b]) w.box(q - 0.07, 0, z - 0.07, q + 0.07, h, z + 0.07, 'ktb');
  w.box(a - 0.08, h * 0.5 - 0.09, 0, b + 0.08, h * 0.5 + 0.09, z + 0.09);
  w.surface(Mat.window, 0x2c3032, { seed: c.rnd(46) }).rect(x - 0.3, 2.1, x + 0.3, 2.75, z + 0.01, [0, 0, 1, 1]);
  if (c.under === 0) {
    hazard(w).box(a - 0.1, 0, 0, b + 0.1, 0.5, z + 0.12, 'kb');
    firebox(w, x, 0.65, z + 0.13);
    bulb(w, x, 0.9, z + 0.45, MOLTEN, 320, { w: 0.5, mode: 2, shadow: 0.7 });
    if (c.door) sodiumLamp(w, x, 3, 6, z);
  }
  if (c.above > 0) return;
  const top = h + 2.6;
  sheet(w, s, 0.4).box(a - 0.25, h, -1.1, b + 0.25, top, z + 0.25, 'b');
  steel(w, s).box(a - 0.35, top, -1.2, b + 0.35, top + 0.16, z + 0.35, '');
  w.box(a - 0.27, h + 0.7, -1.12, b + 0.27, h + 0.86, z + 0.27, 'tb');
  w.surface(Mat.window, 0x2c3032, { seed: 0.95, glow: 0.04 }).rect(a, h + 1.1, b, h + 2, z + 0.26, [0, 0, 1, 1]);
  face(w, a, h + 1.1, b, h + 2, z + 0.3, SODIUM, 0.25);
}

/** Stoking door: fire behind three slits. */
function firebox(w: MeshWriter, x: number, y: number, z: number): void {
  w.surface(Mat.darkMetal, 0x1f1a17, { wear: 0.7 }).rect(x - 0.5, y - 0.1, x + 0.5, y + 0.6, z);
  w.surface(Mat.neon, MOLTEN, { glow: 0.26 });
  for (let i = 0; i < 3; i++) w.rect(x - 0.38, y + i * 0.19, x + 0.38, y + 0.1 + i * 0.19, z + 0.01);
}

/** Outside chimney, strapped to the wall on every floor. */
function flue(w: MeshWriter, c: WallCtx, x: number): void {
  const { h } = c;
  const r = 0.52;
  const z = r + 0.16;
  w.stream('core').surface(Mat.metal, 0x8d8a84, { wear: 0.45 }).cylinder(x, 0, z, h, r, r, 12, 'none');
  steel(w, c.swatch).cylinder(x, h * 0.5 - 0.1, z, h * 0.5 + 0.1, r + 0.06, r + 0.06, 12, 'none').box(x - r - 0.06, h * 0.5 - 0.1, 0, x + r + 0.06, h * 0.5 + 0.1, z, 'kf');
  if (c.under === 0) {
    w.surface(Mat.rust, 0x5a3626, { wear: 0.7 }).box(x - 0.95, 0, 0, x + 0.95, 1.25, z + 0.55, 'kb');
    w.quad([x - 0.95, 1.25, z + 0.55], [x + 0.95, 1.25, z + 0.55], [x + 0.5, 1.9, z + 0.1], [x - 0.5, 1.9, z + 0.1]);
    firebox(w, x, 0.4, z + 0.56);
    bulb(w, x, 0.75, z + 0.95, MOLTEN, 420, { w: 0.5, mode: 2, shadow: 0.8 });
  }
  if (c.above > 0) return;
  w.push().translate(x, h, z);
  stack(w, r, 4.4 + c.crnd(48) * 2.6);
  w.pop();
}

/** Free-standing top of a chimney at the frame's origin: painted bands, lip, aircraft light, smoke. */
export function stack(w: MeshWriter, r: number, h: number, taper = 0.12): void {
  const at = (y: number) => r * (1 - (taper * y) / h);
  w.cylinder(0, 0, 0, h, r, at(h), 12, 'none');
  w.surface(Mat.plastic, 0x0a0a0a).cylinder(0, h - 0.12, 0, h - 0.1, at(h) * 0.96, at(h) * 0.96, 10, 'top');
  w.surface(Mat.metal, 0xb8402c, { wear: 0.35 });
  for (const y of [h - 0.75, h - 1.85]) w.cylinder(0, y, 0, y + 0.55, at(y) + 0.025, at(y + 0.55) + 0.025, 12, 'none');
  w.surface(Mat.darkMetal, 0x2b2826, { wear: 0.4 }).cylinder(0, h - 0.1, 0, h + 0.06, at(h) + 0.1, at(h) + 0.1, 12, 'none');
  w.cylinder(0, h * 0.42, 0, h * 0.42 + 0.1, at(h * 0.42) + 0.05, at(h * 0.42) + 0.05, 12, 'none');
  w.surface(Mat.neon, 0xff2a1a, { glow: 0.55 }).cylinder(at(h) + 0.1, h, 0, h + 0.18, 0.08, 0.06, 6, 'top');
  bulb(w, at(h) + 0.1, h + 0.25, 0, 0xff2a1a, 60, { mode: 2 });
  w.anchor('smoke', 0, h + 0.15, 0, 1.2, 0x8a8078);
}

/** Axial fan behind a ring, blades still. */
function extractor(w: MeshWriter, x: number, y: number, r: number, color: number): void {
  w.stream('core').push().translate(x, y, 0).rotate('x', Math.PI / 2);
  w.surface(Mat.metal, color, { wear: 0.6 }).cylinder(0, 0, 0, 0.36, r, r * 0.94, 14, 'none');
  w.surface(Mat.plastic, 0x0b0d0e).cylinder(0, 0.02, 0, 0.05, r * 0.93, r * 0.93, 12, 'top');
  w.surface(Mat.metal, 0x767d7e, { wear: 0.5 });
  for (let i = 0; i < 5; i++) {
    w.push().rotate('y', (i / 5) * Math.PI * 2);
    w.quad([-0.1, 0.12, -0.12], [-0.22, 0.26, -r * 0.88], [0.22, 0.12, -r * 0.88], [0.1, 0.2, -0.12]);
    w.pop();
  }
  w.cylinder(0, 0, 0, 0.32, 0.17, 0.12, 8, 'top');
  w.pop();
  w.stream('detail').surface(Mat.darkMetal, 0x25282a);
  for (const a of [0, Math.PI / 2]) {
    w.push().translate(x, y, 0.36).rotate('z', a + 0.4).box(-r, -0.03, 0, r, 0.03, 0.05).pop();
  }
}

/** Closed bay with the building's number, big enough to read from the water. */
function blank(w: MeshWriter, c: WallCtx, p: Panel): void {
  const size = Math.min(1.7, 2.45 - c.rise);
  const n = String(1 + Math.floor(c.crnd(44) * 98));
  if (size > 1) numeral(w, n, p.w / 2 - (n.length * size * 0.7 - size * 0.16) / 2, 2.5 - size, size, 0.025);
}

/** Enclosed belt climbing across the bay between two transfer houses. */
function conveyor(w: MeshWriter, c: WallCtx): void {
  const { swatch: s } = c;
  const up = c.crnd(47) < 0.5;
  const z = 0.92;
  const [xa, xb] = [0.95, c.w - 0.95];
  const [ya, yb] = up ? [0.62, 1.95] : [1.95, 0.62];
  w.surface(Mat.corrugated, s.trim, { wear: 0.5 });
  w.quad([xa, ya - 0.4, z], [xb, yb - 0.4, z], [xb, yb + 0.4, z], [xa, ya + 0.4, z], [0, 0, xb - xa, 0.8]);
  w.quad([xa, ya + 0.4, z], [xb, yb + 0.4, z], [xb, yb + 0.55, 0], [xa, ya + 0.55, 0]);
  w.quad([xa, ya - 0.4, 0], [xb, yb - 0.4, 0], [xb, yb - 0.4, z], [xa, ya - 0.4, z]);
  const n = 4;
  for (let i = 0; i < n; i++) {
    const [t0, t1] = [(i + 0.28) / n, (i + 0.72) / n];
    const at = (t: number, d: number) => [xa + (xb - xa) * t, ya + (yb - ya) * t + d, z + 0.012] as const;
    w.surface(Mat.neon, SODIUM, { glow: 0.2 }).quad(at(t0, -0.1), at(t1, -0.1), at(t1, 0.18), at(t0, 0.18));
  }
  w.emit(c.w / 2, 1.3, z + 0.5, SODIUM, 3);
  for (const [x, y] of [[xa, ya], [xb, yb]] as const) {
    sheet(w, s, 0.5).box(x - 0.55, y - 0.6, 0, x + 0.55, y + 0.7, z + 0.16, 'k');
    steel(w, s).box(x - 0.62, y + 0.7, 0, x + 0.62, y + 0.8, z + 0.24, 'k');
  }
}

/** Louvres, a notice nobody reads and a dial nobody trusts. */
function vents(w: MeshWriter, c: WallCtx, p: Panel): void {
  const y = Math.max(1.1, c.rise + 0.2);
  if (p.w < 1.8) return;
  louvre(w, p.w / 2 - 0.7, y, p.w / 2 + 0.7, 2.4, 0, c.swatch.trim);
  if (y > 1.2) return;
  notice(w, p.w / 2 - 0.45, 0.6, 0.03, c.rnd(45));
  gauge(w, p.w / 2 + 0.55, 0.82, 0.12, 0.17);
}

/** Grated walkway with a rail, wrapping round the building. */
function catwalk(w: MeshWriter, c: WallCtx, p: Panel): void {
  const reach = 0.85;
  const caps = { left: !isFoundry(c.town, p.left.cell, c.level), right: !isFoundry(c.town, p.right.cell, c.level) };
  w.stream('core').surface(Mat.grate, 0x565c5e, { wear: 0.6 });
  sweep(w, p, [[-0.02, 0], [-0.02, reach], [0.05, reach], [0.05, 0]], caps);
  w.stream('detail').surface(Mat.metal, 0xc8962c, { wear: 0.5 });
  for (const y of [0.55, 1.05]) sweep(w, p, [[y - 0.03, reach - 0.07], [y - 0.03, reach - 0.01], [y + 0.03, reach - 0.01], [y + 0.03, reach - 0.07], [y - 0.03, reach - 0.07]], caps);
  const line = rail(p, reach - 0.04);
  const a = line[0]!.x;
  const b = line[line.length - 1]!.x;
  const n = Math.max(1, Math.round((b - a) / 1.5));
  for (let i = 0; i < n; i++) {
    const x = a + ((b - a) * (i + 0.5)) / n;
    w.box(x - 0.03, 0.05, reach - 0.07, x + 0.03, 1.05, reach - 0.01, 'tb');
  }
  steel(w, c.swatch);
  for (const x of [0.5, p.w - 0.5]) beam3(w, [x, -0.75, 0], [x, -0.04, reach - 0.1], 0.05);
}

/** Square strut between two points, in the plane x = const. */
function beam3(w: MeshWriter, a: readonly [number, number, number], b: readonly [number, number, number], half: number): void {
  w.quad([a[0] - half, a[1], a[2]], [a[0] + half, a[1], a[2]], [b[0] + half, b[1], b[2]], [b[0] - half, b[1], b[2]]);
  const t = half * 2;
  w.quad([a[0] - half, a[1], a[2]], [b[0] - half, b[1], b[2]], [b[0] - half, b[1] + t, b[2]], [a[0] - half, a[1] + t, a[2]]);
  w.quad([b[0] + half, b[1], b[2]], [a[0] + half, a[1], a[2]], [a[0] + half, a[1] + t, a[2]], [b[0] + half, b[1] + t, b[2]]);
}

/** Caged ladder, continuous over all floors of a facade. */
function ladder(w: MeshWriter, c: WallCtx, x: number): void {
  const z = 0.32;
  const top = c.above === 0 ? c.h + 0.9 : c.h;
  w.stream('detail').surface(Mat.metal, 0xc8962c, { wear: 0.6 });
  for (const s of [-0.24, 0.24]) w.box(x + s - 0.03, 0, z - 0.03, x + s + 0.03, top, z + 0.03, 'b');
  for (let y = 0.28; y < top; y += 0.42) w.box(x - 0.22, y - 0.025, z - 0.02, x + 0.22, y + 0.025, z + 0.02, 'lrk');
  if (c.under === 0) return;
  for (let y = 0.6; y < c.h; y += 1.1) w.tube([[x - 0.32, y, z], [x - 0.3, y, z + 0.45], [x, y, z + 0.66], [x + 0.3, y, z + 0.45], [x + 0.32, y, z]], 0.03, 3);
}
