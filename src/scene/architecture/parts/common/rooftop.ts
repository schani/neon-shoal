import { type DecalKind, type DecalOptions, Mat, type MatId, type MeshWriter, signSlot } from '../../../../engine';
import type { RoofCtx } from '../../context';
import { edgeOut } from './frames';
import { shade } from './colors';
import { bars, holedWall } from './facade';
import { block, sheet } from './shapes';
import { bulb, downlight, face } from './lamps';

/** Water tank on legs, centred at the frame origin. */
export function waterTank(w: MeshWriter, x: number, z: number, r: number, h: number, color: number, legs = 1): void {
  w.stream('core').surface(Mat.metal, color, { wear: 0.75 });
  w.cylinder(x, legs, z, legs + h, r, r, 10, 'none').cylinder(x, legs + h, z, legs + h + r * 0.35, r * 1.04, r * 0.15, 10, 'top');
  w.surface(Mat.rust, 0x5a4538).cylinder(x, legs + h * 0.45, z, legs + h * 0.52, r * 1.03, r * 1.03, 10, 'none');
  w.surface(Mat.darkMetal, 0x33373a);
  w.box(x - r * 0.9, legs - 0.12, z - r * 0.9, x + r * 0.9, legs, z + r * 0.9, '');
  for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
    const px = x + sx * r * 0.75;
    const pz = z + sz * r * 0.75;
    w.box(px - 0.06, 0, pz - 0.06, px + 0.06, legs - 0.12, pz + 0.06, 'tb');
  }
}

/** Rooftop air handler with fans on top. */
export function hvac(w: MeshWriter, x: number, z: number, sx: number, sz: number, h: number, color = 0x9aa0a2): void {
  w.stream('core').surface(Mat.panel, color, { wear: 0.6 });
  block(w, x - sx / 2, 0.15, z - sz / 2, x + sx / 2, h, z + sz / 2, 0.06);
  w.stream('detail').surface(Mat.darkMetal, 0x33373a).box(x - sx / 2 + 0.1, 0, z - sz / 2 + 0.1, x + sx / 2 - 0.1, 0.15, z + sz / 2 - 0.1, 'tb');
  const n = Math.max(1, Math.round(sx / 1.1));
  for (let i = 0; i < n; i++) {
    const fx = x - sx / 2 + (sx * (i + 0.5)) / n;
    const r = Math.min(sx / n, sz) * 0.38;
    w.surface(Mat.metal, 0x6f7678).cylinder(fx, h, z, h + 0.16, r, r, 9, 'none');
    w.surface(Mat.grate, 0x2a2e30).cylinder(fx, h + 0.1, z, h + 0.12, r, r, 9, 'top');
  }
  w.surface(Mat.grate, 0x2c3032).rect(x - sx / 2 + 0.12, 0.3, x + sx / 2 - 0.12, h * 0.75, z + sz / 2 + 0.01);
}

/** Mast with cross bars, or a bundle of whips. */
export function antenna(w: MeshWriter, x: number, z: number, h: number, seed: number, light?: number): void {
  w.stream('detail').surface(Mat.metal, 0x8c9295);
  w.cylinder(x, 0, z, h, 0.05, 0.035, 4, 'none');
  const n = 2 + Math.floor(seed * 3);
  for (let i = 0; i < n; i++) {
    const y = h * (0.55 + (0.42 * i) / n);
    const l = 0.75 - i * 0.12;
    const turned = i % 2 === Math.floor(seed * 7) % 2;
    if (turned) w.box(x - l, y - 0.025, z - 0.025, x + l, y + 0.025, z + 0.025, '');
    else w.box(x - 0.025, y - 0.025, z - l, x + 0.025, y + 0.025, z + l, '');
  }
  if (light !== undefined) {
    w.surface(Mat.neon, light, { glow: 0.6 }).cylinder(x, h, z, h + 0.14, 0.07, 0.07, 5, 'top');
    bulb(w, x, h + 0.2, z, light, 50, { mode: 2 });
  }
}

/** Satellite dish tilted to the sky, facing local z. */
export function dish(w: MeshWriter, x: number, y: number, z: number, r: number, turn: number, color = 0xc9cdcf): void {
  w.stream('detail').surface(Mat.metal, 0x5a6064).cylinder(x, y, z, y + r * 0.9, 0.05, 0.05, 4, 'none');
  w.push().translate(x, y + r, z).rotate('y', turn).rotate('x', 0.95);
  w.surface(Mat.plastic, color, { wear: 0.5 });
  w.cylinder(0, 0, 0, r * 0.3, r * 0.25, r, 9, 'none');
  // The bowl's inside, seen from the front.
  w.push().rotate('x', Math.PI).cylinder(0, -r * 0.29, 0, -0.01, r * 0.98, r * 0.25, 9, 'top');
  w.pop();
  w.surface(Mat.darkMetal, 0x3a3f42).box(-0.03, 0.02, -0.03, 0.03, r * 0.75, 0.03, 'b');
  w.pop();
}

/** Goose-neck or mushroom vent; marks a steam source on demand. */
export function ventPipe(w: MeshWriter, x: number, z: number, h: number, r: number, steam: boolean, color = 0x7d8487): void {
  w.stream('detail').surface(Mat.metal, color, { wear: 0.6 });
  w.cylinder(x, 0, z, h, r, r, 7, 'none').cylinder(x, h + 0.08, z, h + 0.26, r * 1.7, r * 0.4, 7, 'both');
  if (steam) w.anchor('steam', x, h + 0.35, z, r * 3, 0xdfe6ea);
}

/** Washing between two posts. */
export function clothesline(w: MeshWriter, x0: number, x1: number, z: number, h: number, seed: (i: number) => number, colors: readonly number[]): void {
  w.stream('detail').surface(Mat.metal, 0x7c8184);
  for (const x of [x0, x1]) w.box(x - 0.035, 0, z - 0.035, x + 0.035, h, z + 0.035, 'tb');
  w.box(x0, h - 0.06, z - 0.02, x1, h - 0.02, z + 0.02, '');
  let x = x0 + 0.15;
  for (let i = 0; x < x1 - 0.4; i++) {
    const width = 0.35 + seed(i) * 0.6;
    if (x + width > x1 - 0.1) break;
    if (seed(i + 20) > 0.18) {
      w.surface(Mat.fabric, colors[Math.floor(seed(i + 40) * colors.length)]!, { wear: 0.4 });
      sheet(w, x, h - 0.06 - 0.5 - seed(i + 60) * 0.7, x + width, h - 0.05, z, (seed(i + 80) - 0.5) * 0.3);
    }
    x += width + 0.12;
  }
}

/** Neon sign on a scaffold above an open roof edge, readable from the street and the air. */
export function roofSign(w: MeshWriter, foot: ArrayLike<number>, k: number, y: number, height: number, seed: number, color: number): void {
  const l = edgeOut(w, foot, k, y);
  const slot = signSlot('wide', seed);
  const width = Math.min(l - 0.9, height * slot.aspect);
  const h = width / slot.aspect;
  const x0 = (l - width) / 2;
  const y0 = 0.95;
  const z = -0.45;
  w.stream('core').surface(Mat.darkMetal, 0x2b2f33);
  const n = Math.max(2, Math.round(width / 1.6) + 1);
  for (let i = 0; i < n; i++) {
    const x = x0 + (width * i) / (n - 1);
    w.box(x - 0.05, 0, z - 0.14, x + 0.05, y0 + h + 0.12, z - 0.04, 'tb');
    w.quad([x - 0.04, 0, z - 1.05], [x + 0.04, 0, z - 1.05], [x + 0.04, y0 + h * 0.75, z - 0.14], [x - 0.04, y0 + h * 0.75, z - 0.14]);
    w.quad([x + 0.04, 0, z - 1.05], [x - 0.04, 0, z - 1.05], [x - 0.04, y0 + h * 0.75, z - 0.14], [x + 0.04, y0 + h * 0.75, z - 0.14]);
  }
  w.box(x0 - 0.12, y0 - 0.1, z - 0.04, x0 + width + 0.12, y0, z + 0.06, '').box(x0 - 0.12, y0 + h, z - 0.04, x0 + width + 0.12, y0 + h + 0.1, z + 0.06, '');
  w.surface(Mat.sign, color, { glow: 0.46, seed }).rect(x0, y0, x0 + width, y0 + h, z + 0.05, [...slot.uv]);
  w.surface(Mat.darkMetal, 0x202326).quad([x0 + width, y0, z - 0.03], [x0, y0, z - 0.03], [x0, y0 + h, z - 0.03], [x0 + width, y0 + h, z - 0.03]);
  face(w, x0, y0, x0 + width, y0 + h, z + 0.1, color, 0.46, 0.4);
}

/** One-room shack of sheet iron, plywood and salvaged windows, centred at (x, z); the door faces local +z. */
export function shack(w: MeshWriter, x: number, z: number, sx: number, sz: number, h: number, paint: number, rnd: (i: number) => number): void {
  const [x0, x1, z0, z1] = [x - sx / 2, x + sx / 2, z - sz / 2, z + sz / 2];
  const back = h + 0.32;
  w.stream('core').surface(Mat.corrugated, paint, { wear: 0.85 });
  w.quad([x1, 0, z0], [x0, 0, z0], [x0, back, z0], [x1, back, z0]);
  const side = (k: number, a: number, b: number) => {
    w.surface(rnd(k) < 0.5 ? Mat.rustCorrugated : Mat.corrugated, rnd(k) < 0.5 ? 0xffffff : paint, { wear: 0.85 });
    if (a < b) w.quad([x1, 0, z1], [x1, 0, z0], [x1, back, z0], [x1, h, z1]);
    else w.quad([x0, 0, z0], [x0, 0, z1], [x0, h, z1], [x0, back, z0]);
  };
  side(1, 0, 1);
  side(2, 1, 0);
  // Front: door, window over a plywood apron, odd sheets around them.
  const door = rnd(3) < 0.5 ? x0 + 0.12 : x1 - 0.92;
  const [a, b] = door < x ? [door + 0.95, x1 - 0.12] : [x0 + 0.12, door - 0.15];
  w.surface(Mat.corrugated, paint, { wear: 0.8 }).rect(x0, h - 0.28, x1, h, z1).rect(x0, 0, x1, h - 0.28, z1 - 0.03);
  w.surface(Mat.plywood, 0x8a7f6c, { wear: 0.85 }).rect(a, 0, b, 0.85, z1);
  w.surface(Mat.paintedWood, 0x4f5f5a, { wear: 0.8 }).rect(door, 0, door + 0.8, h - 0.3, z1);
  w.surface(Mat.window, 0x77746a, { seed: rnd(4), wear: 1 }).rect(a, 0.85, b, h - 0.3, z1 - 0.01, [0, 0, 1, 1]);
  if (rnd(4) > 0.6) w.emit((a + b) / 2, 1.3, z1 + 0.4, 0xffb070, 1);
  // Roof weighed down with whatever was up here.
  const o = 0.24;
  const at = (zz: number) => h + ((z1 - zz) / sz) * 0.32;
  const [f, r] = [z1 + o + 0.1, z0 - o];
  w.surface(Mat.rustCorrugated, 0xffffff, { wear: 0.9 });
  w.quad([x0 - o, at(f), f], [x1 + o, at(f), f], [x1 + o, at(r), r], [x0 - o, at(r), r]);
  w.quad([x1 + o, at(f) - 0.03, f], [x0 - o, at(f) - 0.03, f], [x0 - o, at(r) - 0.03, r], [x1 + o, at(r) - 0.03, r]);
  w.stream('detail').surface(Mat.timber, 0x5c5348, { wear: 0.8 });
  for (const zz of [z1 + 0.05, z0]) w.box(x0 - o, at(zz) - 0.1, zz - 0.03, x1 + o, at(zz) - 0.03, zz + 0.03, '');
  w.surface(Mat.brick, 0xffffff, { wear: 0.8 });
  for (let i = 0; i < 4; i++) {
    const [bx, bz] = [x0 + rnd(10 + i) * sx, z0 + rnd(20 + i) * sz];
    w.box(bx, at(bz) + 0.01, bz, bx + 0.22, at(bz) + 0.09, bz + 0.11, 'b');
  }
  if (rnd(5) < 0.5) w.prop('tyre', x + (rnd(6) - 0.5) * sx * 0.5, at(z) + 0.02, z, { yaw: rnd(7) * 6 });
}

/** Concrete head of a staircase, centred at (x, z), its steel door facing local +z under a lamp. */
export function stairHead(w: MeshWriter, x: number, z: number, sx: number, sz: number, h: number, mat: MatId, color: number, paint: number, lamp: number): void {
  const [x0, x1, z0, z1] = [x - sx / 2, x + sx / 2, z - sz / 2, z + sz / 2];
  w.stream('core').surface(mat, color, { wear: 0.8 }).box(x0, 0, z0, x1, h, z1, 'btf');
  w.push().translate(x0, 0, z1);
  const m = sx / 2;
  holedWall(w, 0, 0, sx, h, [{ x0: m - 0.42, x1: m + 0.42, y0: 0.05, y1: 2 }], 0.12);
  w.surface(Mat.chippedPaint, paint, { wear: 0.8 }).rect(m - 0.42, 0.05, m + 0.42, 2, -0.1);
  w.decal('leak', 0.1, 0.4, sx - 0.1, h, 0, { seed: 0.3 });
  w.prop('wall_lamp_bulkhead', m, 2.22, 0, { glow: 1 });
  downlight(w, m, 2.1, 0.16, lamp, 80, 1.3, { range: 6 });
  w.pop();
  w.surface(Mat.stainedConcrete, shade(color, -0.1), { wear: 0.9 }).box(x0 - 0.1, h, z0 - 0.1, x1 + 0.1, h + 0.12, z1 + 0.22, '');
}

/** Mark the horizontal plane at height y: x and z are the corner of the mark in the current frame. */
export function floorDecal(w: MeshWriter, kind: DecalKind, x: number, z: number, sx: number, sz: number, y = 0, opt: DecalOptions = {}): void {
  w.push().translate(x, y, z + sz).rotate('x', -Math.PI / 2);
  w.decal(kind, 0, 0, sx, sz, 0, opt).pop();
}

/** Tarpaulin or corrugated canopy on four posts. */
export function canopy(w: MeshWriter, x: number, z: number, sx: number, sz: number, h: number, color: number): void {
  w.stream('detail').surface(Mat.metal, 0x6d7376);
  for (const [px, pz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
    const ax = x + (px * sx) / 2;
    const az = z + (pz * sz) / 2;
    w.box(ax - 0.04, 0, az - 0.04, ax + 0.04, h, az + 0.04, 'tb');
  }
  w.surface(Mat.fabric, color, { wear: 0.6 });
  const s = 0.2;
  w.quad([x - sx / 2 - s, h, z + sz / 2 + s], [x + sx / 2 + s, h, z + sz / 2 + s], [x + sx / 2 + s, h + 0.25, z - sz / 2 - s], [x - sx / 2 - s, h + 0.25, z - sz / 2 - s]);
  w.quad([x + sx / 2 + s, h - 0.02, z + sz / 2 + s], [x - sx / 2 - s, h - 0.02, z + sz / 2 + s], [x - sx / 2 - s, h + 0.23, z - sz / 2 - s], [x + sx / 2 + s, h + 0.23, z - sz / 2 - s]);
}

/** Raised glass light well. */
export function skylight(w: MeshWriter, x: number, z: number, sx: number, sz: number, seed: number, color: number): void {
  w.stream('core').surface(Mat.metal, color).box(x - sx / 2, 0, z - sz / 2, x + sx / 2, 0.35, z + sz / 2, 'tb');
  w.surface(Mat.window, 0x55595c, { seed });
  w.quad([x - sx / 2, 0.35, z + sz / 2], [x + sx / 2, 0.35, z + sz / 2], [x + sx / 2, 0.8, z], [x - sx / 2, 0.8, z], [0, 0, 1, 1]);
  w.quad([x + sx / 2, 0.35, z - sz / 2], [x - sx / 2, 0.35, z - sz / 2], [x - sx / 2, 0.8, z], [x + sx / 2, 0.8, z], [0, 0, 1, 1]);
  w.emit(x, 1.1, z, 0xffc890, 1.2);
}

/** Security cage or mesh screen along x on a roof. */
export function meshFence(w: MeshWriter, x0: number, x1: number, y: number, z: number, h: number, color = 0x7a8084): void {
  w.stream('detail').surface(Mat.metal, color);
  bars(w, x0, x1, y, y + h, z, 0.45, 0.05);
  w.box(x0, y + h - 0.05, z - 0.025, x1, y + h, z + 0.025, 'lr').box(x0, y + h * 0.45, z - 0.025, x1, y + h * 0.45 + 0.05, z + 0.025, 'lrb');
}

/** First open edge, or -1; `from` rotates the preference. */
export function openEdge(c: Pick<RoofCtx, 'edges'>, from: number): number {
  for (let i = 0; i < 4; i++) if (c.edges[(from + i) % 4] === 'open') return (from + i) % 4;
  return -1;
}
