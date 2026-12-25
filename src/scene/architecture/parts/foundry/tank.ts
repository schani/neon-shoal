import { Mat, type MeshWriter } from '../../../../engine';
import { hash } from '../../../../model';
import type { RoomCtx, RoofCtx, WallCtx } from '../../context';
import { gauge, hazard, isFoundry, MOLTEN, notice, numeral, pipe, SODIUM, sodiumLamp, steel, valve } from './look';
import { beam } from '../spire/solids';
import { arc } from '../spire/outline';
import { bulb } from '../common';

/** A lone foundry column may be a silo instead of a hall. */
export function isTank(c: Pick<RoomCtx, 'town' | 'cell'>, level: number): boolean {
  if (!isFoundry(c.town, c.cell, level) || hash(c.cell, 80, 77) > 0.62) return false;
  for (let k = 0; k < 4; k++) if (c.town.has(c.town.neighbor(c.cell, k), level)) return false;
  return true;
}

/** Radius that fits inside the footprint. */
export function tankRadius(c: RoomCtx): number {
  let r = 99;
  for (let k = 0; k < 4; k++) {
    const j = (k + 1) % 4;
    const dx = c.foot[j * 2]! - c.foot[k * 2]!;
    const dz = c.foot[j * 2 + 1]! - c.foot[k * 2 + 1]!;
    r = Math.min(r, Math.abs((c.foot[k * 2]! - c.cx) * dz - (c.foot[k * 2 + 1]! - c.cz) * dx) / (Math.hypot(dx, dz) || 1));
  }
  return r - 0.14;
}

/** The tallest lone columns are cooling towers: one waisted shell over all floors. */
const isCooler = (c: RoomCtx): boolean => c.grounded && c.above + c.under >= 3 && c.crnd(90) < 0.5;

/** Shell radius of a cooling tower at a height above its foot. */
const waist = (r: number, y: number, total: number): number => r * (0.7 + 0.3 * Math.min(1, ((y / total - 0.72) / 0.72) ** 2));

/** One quarter of a silo: shell, hoops, the leg at the right-hand corner and a stair that winds up the whole tower. */
export function tankWall(w: MeshWriter, c: WallCtx): void {
  const { town, cell, level, foot, cx, cz, h, swatch: s } = c;
  const e = c.wall.edge;
  const y = c.wall.y0;
  const r = tankRadius(c);
  const topped = isTank(c, level + 1);
  const based = isTank(c, level - 1);
  const angle = (k: number) => Math.atan2(foot[k * 2 + 1]! - cz, foot[k * 2]! - cx);
  const a0 = angle((e + 1) % 4);
  let a1 = angle(e);
  while (a1 > a0) a1 -= Math.PI * 2;

  if (e === 0) {
    w.surface(Mat.grate, 0x4c5153, { wear: 0.6 });
    if (!based && town.has(cell, level - 1)) w.slab(foot, y + 0.01);
    if (!topped && town.has(cell, level + 1)) w.slab(foot, y + h, false);
  }

  if (isCooler(c)) {
    coolerWall(w, c, r, a0, a1, based);
    return;
  }

  // Braced frame around the shell.
  steel(w, s);
  const { w: l } = c;
  w.box(0, h - 0.22, -0.16, l, h, 0, 'lr').rect(l, h - 0.22, 0, h, -0.16);
  const livery = level % 3 === 2;
  if (!c.door && !livery) {
    beam(w, 0.1, 0, l - 0.1, h - 0.22, -0.12, -0.02, false, 0.05);
    beam(w, 0.1, h - 0.22, l - 0.1, 0, -0.16, -0.06, false, 0.05);
  }
  w.push().translate(l, 0, 0);
  w.box(-0.24, 0, -0.24, 0, h, 0, 'tb');
  w.pop();
  if (level === 1 && c.grounded) hazard(w).box(l - 0.27, 0, -0.27, l + 0.03, 0.9, 0.03, 'b');

  w.frame(cx, y, cz);
  w.surface(Mat.panel, s.wall, { wear: 0.6 });
  arc(w, a0, a1, [[0, r], [h, r]], 6);
  if (!based) {
    w.surface(Mat.concrete, 0x6c6e6a, { wear: 0.8 });
    arc(w, a0, a1, [[0, r + 0.12], [0.35, r + 0.12], [0.42, r]], 6);
  }

  const mid = (a0 + a1) / 2;
  // Frame on the shell facing outwards at angle a.
  const face = (a: number, draw: () => void) => {
    w.push().translate(Math.cos(a) * r, 0, Math.sin(a) * r).rotate('y', Math.PI / 2 - a);
    draw();
    w.pop();
  };
  if (c.crnd(81) < 0.7) stairs(w, a0, a1, r, h, e);
  if (livery) {
    // Livery: a pale belt with the silo's number.
    w.surface(Mat.plastic, 0xd8d2c2, { wear: 0.6 });
    arc(w, a0, a1, [[0.55, r + 0.02], [2.75, r + 0.02]], 6);
    if (e % 2 === 0) face(mid, () => numeral(w, String(1 + Math.floor(c.crnd(82) * 9)), -0.5, 0.75, 1.85, 0.16, 0x2a2622));
  } else {
    w.surface(Mat.metal, s.trim, { wear: 0.6 });
    arc(w, a0, a1, [[h * 0.5 - 0.09, r], [h * 0.5 - 0.09, r + 0.06], [h * 0.5 + 0.09, r + 0.06], [h * 0.5 + 0.09, r]], 6);
  }
  if (c.door) {
    face(mid, () => {
      pipe(w.stream('core'), c.crnd(83 + e)).tube([[-0.7, 0, 0.32], [-0.7, 1.15, 0.32], [-0.55, 1.3, 0.32], [0.7, 1.3, 0.32], [0.85, 1.3, 0.2], [0.85, 1.3, -0.1]], 0.14, 7);
      valve(w, 0.1, 1.3, 0.42, 0.24);
      gauge(w, 0.5, 1.7, 0.1, 0.17);
      notice(w, -0.3, 1.75, 0.13, c.rnd(84 + e));
      if (e % 2 === 0) sodiumLamp(w, 0, 2.7, 6);
      w.stream('core');
    });
  } else if (level % 3 === 0 || c.frnd(e, 85) < 0.2) face(mid, () => sodiumLamp(w, 0, 2.6, 5));
}

function coolerWall(w: MeshWriter, c: WallCtx, r: number, a0: number, a1: number, based: boolean): void {
  const { h } = c;
  const total = (c.above + c.under + 1) * h;
  const y0 = c.under * h;
  const at = (y: number): [number, number] => [y, waist(r, y0 + y, total)];
  const grow = (y: number, d: number): [number, number] => [y, waist(r, y0 + y, total) + d];
  w.frame(c.cx, c.wall.y0, c.cz);
  w.surface(Mat.concrete, 0x9a948a, { wear: 0.75 });
  arc(w, a0, a1, [at(based ? 0 : 1.1), at(h * 0.55), at(h)], 7);
  // Every third floor wears the works' colour.
  if (c.under % 3 === 1) {
    w.surface(Mat.plastic, c.swatch.wall, { wear: 0.7 });
    arc(w, a0, a1, [grow(0.9, 0.02), grow(2.4, 0.02)], 7);
  }
  if (!based) {
    // Air inlet: slanted legs in front of a glowing basin.
    w.surface(Mat.neon, c.swatch.neon2, { glow: 0.2 });
    arc(w, a0, a1, [[0.05, r * 0.72], [1.2, r * 0.72]], 7);
    w.surface(Mat.concrete, 0x86807a, { wear: 0.8 });
    arc(w, a0, a1, [[1.1, r * 0.8], [1.1, waist(r, 1.1, total)]], 7);
    const n = 5;
    for (let i = 0; i < n; i++) {
      const p = (k: number, y: number): [number, number, number] => {
        const a = a0 + ((a1 - a0) * k) / n;
        const q = waist(r, y, total) - 0.08;
        return [Math.cos(a) * q, y, Math.sin(a) * q];
      };
      w.tube([p(i, 0), p(i + 0.5, 1.15)], 0.1, 4).tube([p(i + 1, 0), p(i + 0.5, 1.15)], 0.1, 4);
    }
    const m = (a0 + a1) / 2;
    w.emit(Math.cos(m) * (r + 0.4), 0.6, Math.sin(m) * (r + 0.4), c.swatch.neon2, 2);
  }
  if (c.above === 0) {
    steel(w, c.swatch);
    const rim = waist(r, total, total);
    arc(w, a0, a1, [[h - 0.3, rim], [h - 0.3, rim + 0.14], [h + 0.12, rim + 0.14], [h + 0.12, rim - 0.12]], 7);
    w.surface(Mat.neon, 0xff2a1a, { glow: 0.55 });
    const [x, z] = [Math.cos(a0) * (rim + 0.12), Math.sin(a0) * (rim + 0.12)];
    w.cylinder(x, h + 0.12, z, h + 0.34, 0.1, 0.07, 6, 'top');
    bulb(w, x, h + 0.4, z, 0xff2a1a, 60, { mode: 2 });
  }
}

/** Quarter turn of a helical stair; four edges make one storey. */
function stairs(w: MeshWriter, a0: number, a1: number, r: number, h: number, edge: number): void {
  // Edges are met clockwise from corner to corner, so the climb runs from the right end to the left.
  const y0 = (edge / 4) * h;
  const rise = h / 4;
  const n = 5;
  const inner = r + 0.03;
  const outer = r + 0.72;
  w.stream('detail').surface(Mat.grate, 0x6a7072, { wear: 0.6 });
  const at = (a: number, q: number, y: number) => [Math.cos(a) * q, y, Math.sin(a) * q] as const;
  for (let i = 0; i < n; i++) {
    const b0 = a1 + ((a0 - a1) * i) / n;
    const b1 = a1 + ((a0 - a1) * (i + 1)) / n;
    const y = y0 + (rise * (i + 1)) / n;
    w.quad(at(b1, outer, y), at(b0, outer, y), at(b0, inner, y), at(b1, inner, y));
    w.quad(at(b0, outer, y - 0.09), at(b1, outer, y - 0.09), at(b1, inner, y - 0.09), at(b0, inner, y - 0.09));
    w.quad(at(b1, outer, y - 0.09), at(b0, outer, y - 0.09), at(b0, outer, y), at(b1, outer, y));
  }
  w.surface(Mat.metal, 0xc8962c, { wear: 0.5 });
  const rail = (dy: number) => w.tube(Array.from({ length: 4 }, (_, i) => at(a1 + ((a0 - a1) * i) / 3, outer - 0.03, y0 + (rise * i) / 3 + dy)), 0.035, 4);
  rail(1.05);
  rail(0.6);
  for (let i = 0; i < 3; i++) {
    const a = a1 + ((a0 - a1) * (i + 0.5)) / 3;
    const y = y0 + (rise * (i + 0.5)) / 3;
    const [x, , z] = at(a, outer - 0.03, 0);
    w.box(x - 0.03, y, z - 0.03, x + 0.03, y + 1.05, z + 0.03, 'tb');
  }
  w.stream('core');
}

/** Lid of a silo: shallow cone, rail, and a vent or a flare. */
export function tankTop(w: MeshWriter, c: RoofCtx): void {
  const r = tankRadius(c);
  const full = Math.PI * 2;
  if (isCooler(c)) {
    // Looking down the throat: the far wall, then darkness.
    const rim = waist(r, 1, 1) - 0.12;
    w.surface(Mat.concrete, 0x4a4642, { wear: 0.8 });
    arc(w, full, 0, [[0.12, rim], [-1.6, rim * 0.96]], 16);
    w.surface(Mat.plastic, 0x101010).cylinder(0, -1.62, 0, -1.6, rim, rim, 16, 'top');
    if (c.headroom > 9) w.anchor('smoke', 0, 0.1, 0, 2.6, 0xc8ccd0);
    return;
  }
  w.surface(Mat.metal, c.swatch.trim, { wear: 0.6 });
  arc(w, full, 0, [[-0.02, r], [-0.02, r + 0.14], [0.12, r + 0.14], [0.12, r]], 20);
  w.surface(Mat.panel, c.swatch.wall, { wear: 0.65 });
  arc(w, full, 0, [[0.12, r], [0.62, r * 0.3], [0.7, 0]], 20);
  if (c.reserved) return;
  const n = 10;
  w.stream('detail').surface(Mat.metal, 0xc8962c, { wear: 0.5 });
  for (const y of [0.62, 1.08]) w.tube(Array.from({ length: n + 1 }, (_, i) => [Math.cos((i / n) * full) * (r + 0.05), y, Math.sin((i / n) * full) * (r + 0.05)] as const), 0.035, 3);
  for (let i = 0; i < n; i++) {
    const [x, z] = [Math.cos((i / n) * full) * (r + 0.05), Math.sin((i / n) * full) * (r + 0.05)];
    w.box(x - 0.03, 0.1, z - 0.03, x + 0.03, 1.08, z + 0.03, 'tb');
  }
  if (c.headroom < 9) return;
  if (c.under >= 2 && c.crnd(86) < 0.5) flare(w, 0, 0, 0.6, 4.6 + c.crnd(87) * 2.4);
  else {
    pipe(w.stream('core'), c.crnd(88)).cylinder(0, 0.5, 0, 1.6, 0.24, 0.24, 8, 'none').cylinder(0, 1.68, 0, 1.95, 0.46, 0.12, 8, 'both');
    if (c.crnd(89) < 0.6) w.anchor('steam', 0, 2, 0, 0.9, 0xd8dcdc);
  }
}

/** Flare stack: slim lattice of three legs round a pipe, burning at the tip. */
export function flare(w: MeshWriter, x: number, z: number, y0: number, h: number): void {
  const y1 = y0 + h;
  w.stream('core').surface(Mat.metal, 0x8f3b2a, { wear: 0.6 }).cylinder(x, y0, z, y1, 0.13, 0.13, 7, 'none');
  w.surface(Mat.darkMetal, 0x33302c, { wear: 0.7 });
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    w.tube([[x + Math.cos(a) * 0.75, y0 - 0.3, z + Math.sin(a) * 0.75], [x + Math.cos(a) * 0.16, y0 + h * 0.72, z + Math.sin(a) * 0.16]], 0.05, 4);
  }
  w.cylinder(x, y1 - 0.15, z, y1 + 0.3, 0.17, 0.27, 9, 'none');
  w.surface(Mat.neon, 0xffb050, { glow: 0.6 }).cylinder(x, y1 + 0.18, z, y1 + 0.24, 0.24, 0.24, 9, 'top');
  w.surface(Mat.neon, MOLTEN, { glow: 0.5 }).cylinder(x, y1 + 0.2, z, y1 + 0.95, 0.2, 0.02, 7, 'none');
  bulb(w, x, y1 + 0.7, z, MOLTEN, 1500, { w: 0.5, mode: 2 });
  w.anchor('flame', x, y1 + 0.25, z, 1.3, SODIUM);
}
