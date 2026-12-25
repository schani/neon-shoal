import { Mat, type MeshWriter } from '../../../../engine';
import { hash, KEEL_Y } from '../../../../model';
import type { QuayCtx } from '../../context';
import { neonTube } from './signage';
import { band, boulder } from './shapes';
import { bulb, downlight } from './lamps';

export interface QuayLook {
  wall: number;
  coping: number;
  light: number;
  /** Hazard paint on the coping. */
  hazard?: boolean;
}

/** Sea level in the quay wall's frame. */
const SEA = -KEEL_Y;

/** Harbour wall: caisson, coping, waterline stains, and one of piles, fenders, ladder, steps, outfall or rock armour. */
export function standardQuay(w: MeshWriter, c: QuayCtx, custom: Partial<QuayLook> = {}): void {
  const look: QuayLook = { wall: 0x5a6166, coping: 0x7d8486, light: c.swatch.neon, ...custom };
  const k = c.wall.edge;
  const { w: l, h } = c;
  w.stream('core').surface(Mat.concrete, 0x2f3a38, { wear: 0.95 }).rect(0, 0, l, SEA + 0.35);
  w.surface(Mat.concrete, look.wall, { wear: 0.7 }).rect(0, SEA + 0.35, l, h);
  w.surface(look.hazard ? Mat.hazard : Mat.concrete, look.hazard ? 0xffc21e : look.coping, { wear: 0.5 });
  band(w, c, h - 0.34, h, 0.16, 0.05);
  // Buttresses break the wall into caissons.
  w.surface(Mat.concrete, look.wall, { wear: 0.8 });
  const n = Math.max(1, Math.round(l / 3));
  for (let i = 0; i < n; i++) {
    const x = (l * (i + 0.5)) / n + (c.frnd(k, 3 + i) - 0.5) * 0.4;
    w.quad([x - 0.22, SEA - 2.5, 0.42], [x + 0.22, SEA - 2.5, 0.42], [x + 0.22, h - 0.5, 0.14], [x - 0.22, h - 0.5, 0.14]);
    w.quad([x - 0.22, SEA - 2.5, 0], [x - 0.22, SEA - 2.5, 0.42], [x - 0.22, h - 0.5, 0.14], [x - 0.22, h - 0.5, 0]);
    w.quad([x + 0.22, SEA - 2.5, 0.42], [x + 0.22, SEA - 2.5, 0], [x + 0.22, h - 0.5, 0], [x + 0.22, h - 0.5, 0.14]);
  }
  if (c.frnd(k, 9) < 0.45) {
    const x = l * (0.2 + 0.6 * c.frnd(k, 10));
    w.surface(Mat.neon, look.light, { glow: 0.45 }).box(x - 0.16, SEA + 0.75, 0.1, x + 0.16, SEA + 0.83, 0.24);
    downlight(w, x, SEA + 0.74, 0.2, look.light, 90, 1.25);
  }

  if (rocky(c)) {
    armour(w, c);
    return;
  }
  const r = c.frnd(k, 11);
  if (r < 0.2) piles(w, l, h, c);
  else if (r < 0.4) fenders(w, l, h, c);
  else if (r < 0.52) ladder(w, l * (0.3 + 0.4 * c.frnd(k, 12)), h);
  else if (r < 0.66) steps(w, l, h, look.wall);
  else if (r < 0.78) outfall(w, l * (0.3 + 0.4 * c.frnd(k, 13)), c.swatch.neon2);
}

/** Rock armour comes in stretches a few cells long. */
function rocky(c: QuayCtx): boolean {
  const { centers } = c.town.grid;
  const x = Math.floor(centers[c.cell * 2]! / 14);
  const z = Math.floor(centers[c.cell * 2 + 1]! / 14);
  return hash(x, z, 311) < 0.34 && c.frnd(c.wall.edge, 14) < 0.85;
}

function armour(w: MeshWriter, c: QuayCtx): void {
  const n = Math.max(3, Math.round(c.w / 1.15));
  const k = c.wall.edge;
  w.stream('core');
  for (let i = 0; i < n; i++) {
    const r = 0.65 + c.frnd(k, 60 + i) * 0.75;
    const tone = 0x3c + Math.floor(c.frnd(k, 70 + i) * 0x1c);
    w.surface(Mat.rock, (tone << 16) | ((tone + 4) << 8) | (tone + 7), { wear: 0.6 });
    boulder(w, (c.w * (i + 0.5)) / n, SEA - 0.1 + c.frnd(k, 80 + i) * 0.35, 0.45 + c.frnd(k, 90 + i) * 0.7, r, c.frnd(k, 100 + i));
  }
}

function piles(w: MeshWriter, l: number, h: number, c: QuayCtx): void {
  const n = Math.max(2, Math.round(l / 1.7));
  w.stream('core');
  for (let i = 0; i < n; i++) {
    const x = (l * (i + 0.5)) / n;
    const top = h - 0.45 + c.frnd(c.wall.edge, 30 + i) * 0.9;
    w.surface(Mat.wood, 0x4a3b30, { wear: 0.9 }).cylinder(x, SEA - 2, 0.42, top, 0.2, 0.17, 7, 'top');
  }
  w.stream('detail').surface(Mat.wood, 0x5b4a3c, { wear: 0.8 }).box(0.2, SEA + 0.85, 0.55, l - 0.2, SEA + 1.05, 0.68, '');
}

function fenders(w: MeshWriter, l: number, h: number, c: QuayCtx): void {
  const n = Math.max(2, Math.round(l / 1.9));
  for (let i = 0; i < n; i++) {
    const x = (l * (i + 0.5)) / n;
    const y = SEA + 0.55 + c.frnd(c.wall.edge, 40 + i) * 0.25;
    w.stream('detail').push().translate(x, y, 0.02).rotate('x', Math.PI / 2);
    w.surface(Mat.plastic, 0x17191a, { wear: 0.7 }).cylinder(0, 0.1, 0, 0.32, 0.42, 0.36, 10, 'top');
    w.surface(Mat.plastic, 0x060707).cylinder(0, 0.3, 0, 0.33, 0.17, 0.17, 7, 'top');
    w.pop();
    w.surface(Mat.metal, 0x6a5648, { wear: 0.9 }).box(x - 0.03, y + 0.35, 0.16, x + 0.03, h - 0.2, 0.22, 'tbk');
  }
}

function ladder(w: MeshWriter, x: number, h: number): void {
  w.stream('detail').surface(Mat.metal, 0xb58a2a, { wear: 0.7 });
  const y0 = SEA - 0.8;
  for (const s of [-0.24, 0.24]) w.box(x + s - 0.03, y0, 0.24, x + s + 0.03, h + 0.75, 0.3, 'b');
  for (let y = y0 + 0.2; y < h; y += 0.36) w.box(x - 0.24, y - 0.025, 0.25, x + 0.24, y + 0.025, 0.29, 'lr');
}

/** Flight along the wall down to a landing at the waterline. */
function steps(w: MeshWriter, l: number, h: number, color: number): void {
  const n = 7;
  const reach = 0.95;
  const x0 = l * 0.12;
  const run = Math.min(0.42, (l * 0.62) / n);
  w.stream('core').surface(Mat.concrete, color, { wear: 0.6 });
  for (let i = 0; i < n; i++) {
    const y = h - ((h - SEA - 0.12) * (i + 1)) / n;
    w.box(x0 + run * i, SEA - 1.2, 0, x0 + run * (i + 1), y, reach, i === 0 ? 'kb' : 'kbl');
  }
  const x1 = x0 + run * n;
  w.box(x1, SEA - 1.2, 0, Math.min(l * 0.92, x1 + 1.3), SEA + 0.12, reach, 'kbl');
}

function outfall(w: MeshWriter, x: number, glow: number): void {
  const y = SEA + 0.95;
  const r = 0.42;
  w.stream('core').push().translate(x, y, 0).rotate('x', Math.PI / 2);
  w.surface(Mat.concrete, 0x767c7c, { wear: 0.8 }).cylinder(0, 0, 0, 0.45, r + 0.1, r + 0.1, 10, 'top');
  w.surface(Mat.plastic, 0x060808).cylinder(0, 0.44, 0, 0.455, r, r, 10, 'top');
  w.pop();
  w.surface(Mat.neon, glow, { glow: 0.3 });
  w.quad([x - 0.2, SEA - 0.05, 0.85], [x + 0.2, SEA - 0.05, 0.85], [x + 0.24, y - r + 0.14, 0.47], [x - 0.24, y - r + 0.14, 0.47]);
  bulb(w, x, SEA + 0.35, 1, glow, 90, { w: 0.4 });
}

/** Continuous tube along the coping, for districts that outline everything in light. */
export function quayTube(w: MeshWriter, c: QuayCtx, color: number): void {
  neonTube(w, [[-c.ml * 0.2, c.h - 0.42, 0.2], [c.w + c.mr * 0.2, c.h - 0.42, 0.2]], color, 1.4);
}
