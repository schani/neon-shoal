import { Mat, type MatId, type MeshWriter, signSlot } from '../../../../engine';
import type { RoofCtx } from '../../context';
import { edgeOut } from './frames';
import { shade } from './colors';
import { holedWall } from './facade';
import { block } from './shapes';
import { downlight } from './lamps';
import { screen, signBody } from './signage';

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

const ROOF_FILMS = ['whisky', 'silk', 'jellyfish', 'gaze', 'koi', 'noodles', 'peony'] as const;

/** Sign or LED wall on a scaffold above an open roof edge, readable from the street and the air. */
export function roofSign(w: MeshWriter, foot: ArrayLike<number>, k: number, y: number, height: number, seed: number, color: number): void {
  const l = edgeOut(w, foot, k, y);
  const film = (seed * 7.3) % 1 < 0.4 && l > 4 ? ROOF_FILMS[Math.floor(seed * 91) % ROOF_FILMS.length]! : null;
  const slot = signSlot('wide', seed, { color, kinds: ['neon', 'channel', 'lightbox'] });
  const width = film ? Math.min(l - 0.7, 6.4) : Math.min(l - 0.9, height * slot.aspect);
  const h = film ? width * 0.58 : width / slot.aspect;
  const x0 = (l - width) / 2;
  const y0 = 0.95;
  const z = -0.45;
  w.stream('core').surface(Mat.rust, 0xffffff, { wear: 0.8 });
  const n = Math.max(2, Math.round(width / 1.6) + 1);
  for (let i = 0; i < n; i++) {
    const x = x0 + (width * i) / (n - 1);
    w.box(x - 0.05, 0, z - 0.14, x + 0.05, y0 + h + 0.12, z - 0.04, 'b');
    w.tube([[x, 0.02, z - 1.05], [x, y0 + h * 0.75, z - 0.14]], 0.035, 5).tube([[x, y0 + h * 0.3, z - 0.1], [x, 0.02, z - 1.05]], 0.022, 4);
  }
  for (const t of [0.2, 0.55, 0.9]) w.box(x0 - 0.12, y0 + h * t, z - 0.1, x0 + width + 0.12, y0 + h * t + 0.05, z - 0.03, 'k');
  if (film) screen(w, x0, y0, x0 + width, y0 + h, z, film, seed);
  else signBody(w, slot, l / 2, y0, width, { z: z - 0.03, seed });
  w.stream('core').surface(Mat.galvanised, 0x5a5e60, { wear: 0.8 });
  w.quad([x0 + width, y0, z - 0.03], [x0, y0, z - 0.03], [x0, y0 + h, z - 0.03], [x0 + width, y0 + h, z - 0.03]);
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

/** First open edge, or -1; `from` rotates the preference. */
export function openEdge(c: Pick<RoofCtx, 'edges'>, from: number): number {
  for (let i = 0; i < 4; i++) if (c.edges[(from + i) % 4] === 'open') return (from + i) % 4;
  return -1;
}
