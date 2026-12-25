import { Mat, type MatId, type MeshWriter } from '../../../../engine';
import { downlight, face } from './lamps';
import { block, raised, sheet } from './shapes';

export interface Hole {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/**
 * Wall rectangle at depth z with rectangular holes and reveals `deep` metres into the wall, in the current surface.
 * Holes must not overlap in x. Draw panes and doors at z - deep afterwards.
 */
export function holedWall(w: MeshWriter, x0: number, y0: number, x1: number, y1: number, holes: readonly Hole[], deep = 0.18, z = 0): void {
  let x = x0;
  for (const h of [...holes].sort((a, b) => a.x0 - b.x0)) {
    if (h.x0 > x + 1e-3) w.rect(x, y0, h.x0, y1, z);
    if (h.y0 > y0 + 1e-3) {
      w.rect(h.x0, y0, h.x1, h.y0, z);
      w.quad([h.x0, h.y0, z], [h.x1, h.y0, z], [h.x1, h.y0, z - deep], [h.x0, h.y0, z - deep]);
    }
    if (h.y1 < y1 - 1e-3) {
      w.rect(h.x0, h.y1, h.x1, y1, z);
      w.quad([h.x0, h.y1, z - deep], [h.x1, h.y1, z - deep], [h.x1, h.y1, z], [h.x0, h.y1, z]);
    }
    w.quad([h.x0, h.y0, z], [h.x0, h.y0, z - deep], [h.x0, h.y1, z - deep], [h.x0, h.y1, z]);
    w.quad([h.x1, h.y0, z - deep], [h.x1, h.y0, z], [h.x1, h.y1, z], [h.x1, h.y1, z - deep]);
    x = h.x1;
  }
  if (x1 > x + 1e-3) w.rect(x, y0, x1, y1, z);
}

/**
 * Interior-mapped glass with its frame. High seeds are lit first in the evening; `glow` > 0 keeps it lit day and night.
 * Lit rooms also light the street with `power`.
 */
export function pane(w: MeshWriter, h: Hole, z: number, seed: number, power = 0.8, frame = 0x55595c, glow = 0): void {
  w.surface(Mat.window, frame, { seed, glow }).rect(h.x0, h.y0, h.x1, h.y1, z, [0, 0, 1, 1]);
  if (glow > 0 && power > 0) face(w, h.x0, h.y0, h.x1, h.y1, z + 0.05, 0xffc890, 0.3, h.y0 < 1.2 ? 0.5 : 0.2, { shadow: h.y0 < 1.2 ? 0.6 : 0 });
  else if (power > 0 && seed > 0.4) w.emit((h.x0 + h.x1) / 2, (h.y0 + h.y1) / 2, z + 0.45, 0xffb070, power);
}

export interface WindowLook {
  frame: number;
  /** Extra glazing bars: panes across and down. */
  cols?: number;
  rows?: number;
  /** Colour of a projecting sill, if any. */
  sill?: number;
  deep?: number;
  power?: number;
  /** Always lit, 0..1. */
  glow?: number;
}

/** Glass, glazing bars and sill for a hole made by `holedWall`. */
export function windowUnit(w: MeshWriter, h: Hole, seed: number, look: WindowLook, z = 0): void {
  const back = z - (look.deep ?? 0.18);
  w.stream('core');
  pane(w, h, back, seed, look.power, look.frame, look.glow);
  const { cols = 1, rows = 1 } = look;
  w.surface(Mat.metal, look.frame);
  const t = 0.05;
  const f = back + 0.04;
  for (let i = 1; i < cols; i++) {
    const x = h.x0 + ((h.x1 - h.x0) * i) / cols;
    w.rect(x - t / 2, h.y0, x + t / 2, h.y1, f);
  }
  for (let i = 1; i < rows; i++) {
    const y = h.y0 + ((h.y1 - h.y0) * i) / rows;
    w.rect(h.x0, y - t / 2, h.x1, y + t / 2, f);
  }
  if (look.sill !== undefined) w.surface(Mat.concrete, look.sill).box(h.x0 - 0.1, h.y0 - 0.1, z, h.x1 + 0.1, h.y0, z + 0.12);
}

/** Door leaf for a hole reaching the ground, with a lamp above and an anchor for people. */
export function doorUnit(w: MeshWriter, h: Hole, color: number, lamp: number, z = 0, deep = 0.18): void {
  const back = z - deep;
  w.stream('core').surface(Mat.panel, color, { wear: 0.6 }).rect(h.x0, h.y0, h.x1, h.y1, back);
  w.stream('detail').surface(Mat.metal, 0xb8bcc0);
  w.box(h.x1 - 0.2, h.y0 + 0.95, back, h.x1 - 0.14, h.y0 + 1.25, back + 0.07);
  w.surface(Mat.darkMetal, 0x2a2d30).rect(h.x0 + 0.08, h.y0 + 0.08, h.x1 - 0.08, h.y0 + 0.4, back + 0.01);
  const x = (h.x0 + h.x1) / 2;
  w.surface(Mat.darkMetal, 0x24272a).box(x - 0.22, h.y1 + 0.1, z, x + 0.22, h.y1 + 0.2, z + 0.2);
  w.surface(Mat.neon, lamp, { glow: 0.42 }).box(x - 0.18, h.y1 + 0.05, z + 0.03, x + 0.18, h.y1 + 0.1, z + 0.16);
  downlight(w, x, h.y1 + 0.02, z + 0.16, lamp, 90, 1.15, { shadow: 0.5 });
  w.anchor('door', x, h.y0, z + 0.7);
}

/** Roller shutter with its housing; `open` 0..1 rolls it up. */
export function shutter(w: MeshWriter, h: Hole, color: number, open = 0, z = 0, deep = 0.18): void {
  const y0 = h.y0 + (h.y1 - h.y0) * open;
  w.stream('core').surface(Mat.corrugated, color, { wear: 0.7 });
  slats(w, h.x0, y0, h.x1, h.y1, z - deep + 0.05);
  w.surface(Mat.darkMetal, 0x3a3f44).box(h.x0 - 0.06, h.y1 - 0.02, z, h.x1 + 0.06, h.y1 + 0.26, z + 0.16);
}

/** Rectangle whose texture runs sideways, so that vertical corrugation becomes horizontal slats. */
export function slats(w: MeshWriter, x0: number, y0: number, x1: number, y1: number, z: number): void {
  const i = w.vertex(x0, y0, z, 0, 0, 1, y0, x0);
  w.vertex(x1, y0, z, 0, 0, 1, y0, x1);
  w.vertex(x1, y1, z, 0, 0, 1, y1, x1);
  w.vertex(x0, y1, z, 0, 0, 1, y1, x0);
  w.tri(i, i + 1, i + 2);
  w.tri(i, i + 2, i + 3);
}

/** Split-system condenser on brackets, origin at the bottom centre of its back. */
export function acUnit(w: MeshWriter, x: number, y: number, z: number, color = 0xb9bdb8): void {
  w.stream('detail').surface(Mat.plastic, color, { wear: 0.65 });
  raised(w, x - 0.42, y, x + 0.42, y + 0.6, z + 0.04, z + 0.42, 0.03);
  w.surface(Mat.grate, 0x2b2f31).rect(x - 0.34, y + 0.07, x + 0.14, y + 0.53, z + 0.425);
  w.surface(Mat.darkMetal, 0x3a3d40).box(x - 0.36, y - 0.07, z, x - 0.28, y, z + 0.4).box(x + 0.28, y - 0.07, z, x + 0.36, y, z + 0.4);
}

/** Rail along local x from x0 to x1 at depth z: posts and `bars` horizontal tubes. */
export function railing(w: MeshWriter, x0: number, x1: number, y: number, z: number, color: number, height = 1.05, bars = 2, mat: MatId = Mat.metal): void {
  const l = x1 - x0;
  if (l < 0.3) return;
  w.stream('detail').surface(mat, color);
  const n = Math.max(1, Math.round(l / 1.7));
  for (let i = 0; i <= n; i++) {
    const x = x0 + (l * i) / n;
    w.box(x - 0.03, y, z - 0.03, x + 0.03, y + height, z + 0.03, 'tb');
  }
  for (let i = 1; i <= bars; i++) {
    const h = y + (height * i) / bars;
    w.box(x0 - 0.03, h - 0.03, z - 0.035, x1 + 0.03, h + 0.03, z + 0.035, i === bars ? 'lr' : 'lrb');
  }
}

/** Vertical bars between two heights, thick enough to read from the air. */
export function bars(w: MeshWriter, x0: number, x1: number, y0: number, y1: number, z: number, gap = 0.3, t = 0.045): void {
  const n = Math.max(1, Math.round((x1 - x0) / gap));
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    w.quad([x - t / 2, y0, z], [x + t / 2, y0, z], [x + t / 2, y1, z], [x - t / 2, y1, z]);
    w.quad([x + t / 2, y0, z], [x - t / 2, y0, z], [x - t / 2, y1, z], [x + t / 2, y1, z]);
  }
}

/** Sloping fabric awning over a shopfront with a valance. */
export function awning(w: MeshWriter, x0: number, x1: number, y: number, reach: number, color: number, drop = 0.45, z = 0): void {
  w.stream('core').surface(Mat.fabric, color, { wear: 0.5 });
  const y0 = y - drop;
  const z1 = z + reach;
  w.quad([x0, y0, z1], [x1, y0, z1], [x1, y, z], [x0, y, z]);
  w.quad([x0, y - 0.03, z], [x1, y - 0.03, z], [x1, y0 - 0.03, z1], [x0, y0 - 0.03, z1]);
  sheet(w, x0, y0 - 0.22, x1, y0, z1);
  w.stream('detail').surface(Mat.metal, 0x8a8f94);
  for (const x of [x0 + 0.04, x1 - 0.04]) w.tube([[x, y - drop - 0.35, z], [x, y0 - 0.02, z1 - 0.05]], 0.025, 3);
}

/** Downpipe or riser from y0 to y1 with brackets. */
export function riser(w: MeshWriter, x: number, z: number, y0: number, y1: number, r: number, color: number, mat: MatId = Mat.metal): void {
  w.stream('detail').surface(mat, color, { wear: 0.6 }).cylinder(x, y0, z, y1, r, r, 6, 'none');
  w.box(x - r - 0.03, y1 - 0.35, 0, x + r + 0.03, y1 - 0.27, z + r + 0.02);
}

/** Louvred vent. */
export function louvre(w: MeshWriter, x0: number, y0: number, x1: number, y1: number, z = 0, color = 0x4a4f52): void {
  w.stream('detail').surface(Mat.darkMetal, color);
  raised(w, x0, y0, x1, y1, z, z + 0.08, 0.02);
  w.surface(Mat.grate, 0x25282a).rect(x0 + 0.07, y0 + 0.07, x1 - 0.07, y1 - 0.07, z + 0.085);
}

/** Shallow balcony tray: slab plus solid front and sides, open at the top. */
export function tray(w: MeshWriter, x0: number, x1: number, y: number, reach: number, height: number, mat: MatId, color: number, z = 0): void {
  w.box(x0, y - 0.14, z, x1, y, z + reach);
  w.surface(mat, color, { wear: 0.6 });
  block(w, x0, y, z + reach - 0.08, x1, y + height, z + reach, 0.02);
  w.box(x0, y, z, x0 + 0.07, y + height, z + reach - 0.08, 'kfb').box(x1 - 0.07, y, z, x1, y + height, z + reach - 0.08, 'kfb');
}
