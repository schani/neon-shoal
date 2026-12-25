import { Mat, type MeshWriter } from '../../../../engine';
import type { WallCtx } from '../../context';
import { type End, type Panel, rail } from '../spire/outline';
import { BEACON, dark, isFoundry, lit, type Look, pipe, pipeLevel, steel, zinc } from './look';

type V3 = readonly [number, number, number];

/** Pipes of the district's racks, from the bracket up: height above it and radius. */
const RACK = [
  { y: 0.17, z: 0.44, r: 0.15 },
  { y: 0.44, z: 0.37, r: 0.075 },
  { y: 0.64, z: 0.37, r: 0.05 },
] as const;

const carriesOn = (c: WallCtx, e: End): boolean => isFoundry(c.town, e.cell, c.level) && Math.abs(e.half) < 1;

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
export function pipeRack(w: MeshWriter, c: WallCtx, p: Panel, k: Look, y: number): void {
  if (!pipeLevel(c.level) || c.opposite < 4 || p.w < 1.6) return;
  const e = c.wall.edge;
  RACK.forEach((q, i) => {
    const seed = (c.level * 0.37 + i * 0.29) % 1;
    w.stream(i ? 'detail' : 'core');
    pipe(w, seed).tube([...finish(c, p, false, y + q.y, q.z, q.r).reverse(), ...finish(c, p, true, y + q.y, q.z, q.r)], q.r, i ? 6 : 9);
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

/** Pipes climbing a facade side by side, over all its floors. */
export function risers(w: MeshWriter, c: WallCtx, k: Look, x: number, n: number): void {
  const { h } = c;
  const e = c.wall.edge;
  let at = x;
  for (let i = 0; i < n; i++) {
    const r = [0.055, 0.09, 0.14, 0.04][Math.floor(c.frnd(e, 130 + i) * 4)]!;
    at += r;
    const z = 0.08 + r;
    pipe(w, c.frnd(e, 135 + i));
    if (c.above === 0) w.tube([[at, 0, z], [at, h + 0.5 + i * 0.12, z], [at, h + 0.62 + i * 0.12, z - 0.12], [at, h + 0.62 + i * 0.12, -0.7]], r, 8);
    else w.cylinder(at, 0, z, h, r, r, 8, 'none');
    w.stream('detail');
    if ((c.level + i) % 3 === 0) w.cylinder(at, 1.2 + i * 0.1, z, 1.28 + i * 0.1, r + 0.05, r + 0.05, 9, 'both');
    if (c.under === 0 && i === 0) wheel(w, at, 1.15, z + r + 0.2, 0.11);
    w.stream('core');
    at += r + 0.06;
  }
  w.stream('detail');
  steel(w, k);
  for (const y of [0.7, 2.4]) w.box(x - 0.08, y, 0, at + 0.03, y + 0.05, 0.05, '');
  w.stream('core');
}

/** Wide sheet-metal duct with a collar at every joint: a blower at its foot, a cowl over the roof. */
export function duct(w: MeshWriter, c: WallCtx, k: Look, x: number): void {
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
