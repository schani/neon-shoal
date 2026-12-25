import { Mat, type MeshWriter } from '../../../../engine';
import { hash } from '../../../../model';
import type { RoofCtx, UnderCtx } from '../../context';
import { antenna, bulb, centreFrame, downlight, hvac, LED, tuft } from '../common';
import { lookFor } from './facade';
import { tower } from './form';
import { dark, frame, led, type Look, stone } from './look';
import { arc, plan } from './outline';

const BEACON = 0xff2a2a;

/** World-space polygon walls from ring a to ring b, outward-facing for counter-clockwise plans seen from below. */
function skirt(w: MeshWriter, a: readonly number[], ya: number, b: readonly number[], yb: number): void {
  const n = a.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    w.quad([a[j * 2]!, ya, a[j * 2 + 1]!], [a[i * 2]!, ya, a[i * 2 + 1]!], [b[i * 2]!, yb, b[i * 2 + 1]!], [b[j * 2]!, yb, b[j * 2 + 1]!]);
  }
}

const scaled = (poly: readonly number[], cx: number, cz: number, s: number): number[] => poly.map((v, i) => (i % 2 ? cz + (v - cz) * s : cx + (v - cx) * s));

export function roof(w: MeshWriter, c: RoofCtx): void {
  const k = lookFor(c);
  const t = tower(c.town, c.cell, c.level);
  const poly = plan(c.town, c.cell, c.level);
  stone(w, k).slab(poly, c.y);
  if (c.reserved || c.headroom < 5) return;
  if (t.floors >= 9 && leads(c)) pinnacle(w, c, k, poly, t.floors);
  else if (t.floors >= 4 && c.crnd(50) < 0.3) helipad(w, c, k);
  else if (t.floors === 1 || c.crnd(51) < 0.45) garden(w, c, k);
  else plant(w, c, k, t.floors);
}

/** One cell of every joined roof carries the needle. */
function leads(c: RoofCtx): boolean {
  const mine = hash(c.cell, 72);
  return c.edges.every((e, k) => e === 'open' || hash(c.town.neighbor(c.cell, k), 72) < mine);
}

/** A lit glass lantern stepping up into a needle: the tower's signature from across the bay. */
function pinnacle(w: MeshWriter, c: RoofCtx, k: Look, poly: readonly number[], floors: number): void {
  const { cx, cz } = c;
  const h = floors >= 14 ? 5.4 : 3.4;
  const a = scaled(poly, cx, cz, 0.62);
  const b = scaled(poly, cx, cz, 0.44);
  const tip = scaled(poly, cx, cz, 0.16);
  w.frame(0, c.y, 0);
  w.surface(Mat.glass, k.glass, { glow: 0.2, seed: c.crnd(52), wear: 0.05 });
  skirt(w, a, 0, b, h);
  frame(w, k);
  skirt(w, scaled(poly, cx, cz, 0.5), h, scaled(poly, cx, cz, 0.48), h + 0.22);
  skirt(w, scaled(poly, cx, cz, 0.48), h + 0.22, tip, h + 1.7);
  const n = a.length / 2;
  for (let i = 0; i < n; i++) w.tube([[a[i * 2]!, 0, a[i * 2 + 1]!], [b[i * 2]!, h, b[i * 2 + 1]!]], 0.09, 4);
  led(w, k.neon, 0.45);
  skirt(w, scaled(poly, cx, cz, 0.51), h + 0.06, scaled(poly, cx, cz, 0.51), h + 0.16);
  w.frame(cx, c.y, cz);
  w.emit(0, h * 0.5, 0, 0xffe0b8, 5);
  bulb(w, 0, h + 0.5, 0, k.neon, 300, { w: 1.5 });
  const y = h + 1.6;
  const l = floors >= 14 ? 10 : 6.5;
  frame(w, k).cylinder(0, y, 0, y + l * 0.55, 0.2, 0.12, 8, 'none').cylinder(0, y + l * 0.55, 0, y + l, 0.09, 0.04, 6, 'none');
  led(w, k.neon, 0.42).cylinder(0, y + l * 0.55 - 0.1, 0, y + l * 0.55 + 0.06, 0.19, 0.19, 8, 'top');
  led(w, BEACON, 0.6).cylinder(0, y + l, 0, y + l + 0.22, 0.09, 0.09, 6, 'top');
  bulb(w, 0, y + l + 0.3, 0, BEACON, 90, { mode: 2 });
  if (floors >= 11) hologram(w, c, k, y + l * 0.3, floors >= 14 ? 1.7 : 1.2);
}

/** The company's emblem as a projection round the needle: a globe with an orbit, a gem or a nest of rings. */
function hologram(w: MeshWriter, c: RoofCtx, k: Look, y: number, r: number): void {
  const full = Math.PI * 2;
  const shape = Math.floor(c.crnd(9) * 3);
  const hoop = (q: number, tilt: number, half: number) => {
    w.push().rotate('x', tilt).rotate('z', tilt * 0.6);
    arc(w, full, 0, [[-half, q], [half, q]], 24);
    w.pop();
  };
  w.stream('holo').surface(Mat.neon, k.neon, { glow: 0.4, seed: c.crnd(9) }).push().translate(0, y, 0);
  if (shape === 0) {
    arc(w, full, 0, Array.from({ length: 9 }, (_, i) => [-Math.cos((i / 8) * Math.PI) * r, Math.sin((i / 8) * Math.PI) * r] as const), 16);
    w.surface(Mat.neon, k.neon2, { glow: 0.5 });
    hoop(r * 1.5, 0.35, 0.07);
  } else if (shape === 1) {
    arc(w, full, 0, [[-r * 1.4, 0], [0, r]], 6);
    arc(w, full, 0, [[0, r], [r * 1.4, 0]], 6);
    w.surface(Mat.neon, k.neon2, { glow: 0.5 });
    arc(w, full, 0, [[-r * 0.7, 0], [0, r * 0.5]], 6);
    arc(w, full, 0, [[0, r * 0.5], [r * 0.7, 0]], 6);
  } else {
    hoop(r * 1.45, 0.5, 0.16);
    hoop(r * 1.1, -0.7, 0.14);
    w.surface(Mat.neon, k.neon2, { glow: 0.5 });
    hoop(r * 0.75, 1.3, 0.12);
  }
  w.pop().stream('core');
  bulb(w, 0, y, 0, k.neon, 300, { w: 2 });
}

function helipad(w: MeshWriter, c: RoofCtx, k: Look): void {
  const { hx, hz } = centreFrame(w, c.foot, c.y);
  const r = Math.min(hx, hz) - 0.45;
  dark(w).cylinder(0, 0, 0, 0.32, r + 0.18, r + 0.05, 20, 'top');
  const ring = (r0: number, r1: number, y: number, seg: number) => {
    for (let i = 0; i < seg; i++) {
      const [a, b] = [(i / seg) * Math.PI * 2, ((i + 1) / seg) * Math.PI * 2];
      const p = (q: number, s: number) => [Math.cos(q) * s, y, Math.sin(q) * s] as const;
      w.quad(p(b, r1), p(a, r1), p(a, r0), p(b, r0));
    }
  };
  led(w, k.neon, 0.3);
  ring(r - 0.2, r - 0.08, 0.335, 20);
  w.surface(Mat.plastic, 0xf2f5f7, { wear: 0.3 });
  const flat = (x0: number, z0: number, x1: number, z1: number) => w.quad([x0, 0.34, z1], [x1, 0.34, z1], [x1, 0.34, z0], [x0, 0.34, z0]);
  flat(-0.75, -0.95, -0.45, 0.95);
  flat(0.45, -0.95, 0.75, 0.95);
  flat(-0.45, -0.15, 0.45, 0.15);
  w.stream('detail');
  for (let i = 0; i < 4; i++) {
    const a = ((i + 0.5) / 4) * Math.PI * 2;
    led(w, i % 2 ? 0xffffff : 0x38ff9a, 0.5).cylinder(Math.cos(a) * (r + 0.02), 0.32, Math.sin(a) * (r + 0.02), 0.44, 0.09, 0.07, 6, 'top');
  }
  bulb(w, 0, 0.9, 0, k.neon, 120, { w: 1.5 });
}

/** Lawn, clipped trees and a bench behind the parapet. */
function garden(w: MeshWriter, c: RoofCtx, k: Look): void {
  const { hx, hz } = centreFrame(w, c.foot, c.y, c.crnd(53) < 0.5 ? 0 : 1);
  const x = hx - 0.75;
  const z = hz - 0.75;
  if (x < 0.8 || z < 0.8) return;
  frame(w, k).box(-x, 0, -z, x, 0.3, z, 'tb');
  w.surface(Mat.soil, 0x3f5a36).quad([-x, 0.3, z], [x, 0.3, z], [x, 0.3, -z], [-x, 0.3, -z]);
  led(w, k.neon, 0.3).box(-x - 0.02, 0.03, -z - 0.02, x + 0.02, 0.1, z + 0.02, 'tb');
  w.emit(0, 0.6, z + 0.4, k.neon, 1.6);
  for (let i = 0; i < 5; i++) {
    const s = c.crnd(54 + i);
    const tx = (((i * 0.382 + s * 0.3) % 1) * 2 - 1) * (x - 0.4);
    const tz = (c.crnd(60 + i) * 2 - 1) * (z - 0.4);
    if (i < 2) {
      w.stream('detail').surface(Mat.wood, 0x5a4636).cylinder(tx, 0.3, tz, 1.5, 0.07, 0.05, 5, 'none');
      tuft(w, tx, 1.05, tz, 1.9 + s * 0.5, 0x5fa566, s, 4);
    } else tuft(w, tx, 0.28, tz, 0.8 + s * 0.4, 0x4f9a62, s, 3);
  }
}

/** Machinery, kept tidy behind louvres. */
function plant(w: MeshWriter, c: RoofCtx, k: Look, floors: number): void {
  const { hx, hz } = centreFrame(w, c.foot, c.y, c.crnd(53) < 0.5 ? 0 : 1);
  const x = Math.min(1.5, hx - 0.7);
  hvac(w, 0, -hz * 0.25, x * 2, Math.min(1.6, hz), 1.15, k.stone);
  if (c.crnd(55) < 0.6) antenna(w, x * 0.8, hz - 0.8, 2.5 + Math.min(4, floors * 0.4), c.crnd(56), BEACON);
  if (floors >= 4) {
    w.stream('detail');
    led(w, k.neon, 0.34).box(-x, 1.2, -hz * 0.25 + Math.min(1.6, hz) / 2 - 0.02, x, 1.27, -hz * 0.25 + Math.min(1.6, hz) / 2 + 0.05, '');
  }
}

/** Hull of a hanging room: chamfered in, a light panel in the middle and a line round the edge. */
export function under(w: MeshWriter, c: UnderCtx): void {
  const k = lookFor(c);
  const poly = plan(c.town, c.cell, c.level);
  const { cx, cz, y } = c;
  const drop = Math.min(0.55, c.gap * 0.12);
  const lip = scaled(poly, cx, cz, 0.94);
  const belly = scaled(poly, cx, cz, 0.6);
  w.frame(0, 0, 0);
  dark(w);
  skirt(w, lip, y, poly, y);
  skirt(w, belly, y - drop, lip, y);
  w.slab(belly, y - drop, false);
  led(w, k.neon, 0.36);
  skirt(w, scaled(poly, cx, cz, 0.86), y - drop * 0.27, scaled(poly, cx, cz, 0.91), y - drop * 0.12);
  w.surface(Mat.neon, 0xf2f7ff, { glow: 0.34 }).slab(scaled(poly, cx, cz, 0.26), y - drop - 0.03, false);
  frame(w, k);
  skirt(w, scaled(poly, cx, cz, 0.3), y - drop - 0.05, scaled(poly, cx, cz, 0.32), y - drop);
  w.slab(scaled(poly, cx, cz, 0.3), y - drop - 0.02, false);
  w.frame(cx, y, cz).emit(0, -drop - 0.2, 0, k.neon, 2.5);
  downlight(w, 0, -drop - 0.06, 0, LED, 1400, 0.95, { w: 0.9, shadow: 1 });
}
