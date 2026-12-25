import { Mat, type MatId, type MeshWriter } from '../../../../engine';
import type { Hole } from './facade';
import { downlight } from './lamps';

/** Paint on window frames: raw and bronze aluminium, green and brown enamel, yellowed white. */
export const FRAMES = [0x7d827f, 0x4a3d31, 0x3f5a4c, 0x99948a, 0x5b6468, 0x2d2f30] as const;

export interface PaneLook {
  frame: number;
  seed: number;
  /** Above 0 the light never goes out. */
  glow?: number;
  wear?: number;
  mat?: MatId;
}

/** Glass and frame filling a hole, at depth z. */
export function glazing(w: MeshWriter, h: Hole, z: number, { frame, seed, glow = 0, wear = 0.6, mat = Mat.window }: PaneLook): void {
  w.stream('core').surface(mat, frame, { seed, glow, wear }).rect(h.x0, h.y0, h.x1, h.y1, z, [0, 0, 1, 1]);
}

/** Sloping sill with a drip edge. Water runs off its ends, so the wall below is streaked. */
export function sill(w: MeshWriter, h: Hole, z: number, color: number, seed = 0.5, mat: MatId = Mat.concrete): void {
  const [a, b, y] = [h.x0 - 0.07, h.x1 + 0.07, h.y0];
  w.stream('core').surface(mat, color, { wear: 0.8 });
  w.quad([a, y - 0.02, z + 0.085], [b, y - 0.02, z + 0.085], [b, y + 0.012, z], [a, y + 0.012, z]);
  w.box(a, y - 0.075, z, b, y - 0.02, z + 0.085, 'kt');
  const at = seed < 0.5 ? a : b;
  w.decal('leak', at - 0.2, y - 0.9 - seed * 0.7, at + 0.22, y - 0.05, z, { seed, opacity: 0.8 });
}

/** Concrete eyebrow over an opening. */
export function eyebrow(w: MeshWriter, x0: number, x1: number, y: number, reach: number, color: number, z = 0): void {
  w.stream('core').surface(Mat.stainedConcrete, color, { wear: 0.8 });
  w.box(x0, y, z, x1, y + 0.08, z + reach, 'kt');
  w.quad([x0, y + 0.08, z + reach], [x1, y + 0.08, z + reach], [x1, y + 0.13, z], [x0, y + 0.13, z]);
}

/** Bent sheet or corrugated hood on two struts. */
export function hood(w: MeshWriter, x0: number, x1: number, y: number, reach: number, drop: number, mat: MatId, color: number, z = 0): void {
  w.stream('core').surface(mat, color, { wear: 0.85 });
  const [a, b] = [y - drop, z + reach];
  w.quad([x0, a, b], [x1, a, b], [x1, y, z], [x0, y, z]);
  w.quad([x0, y - 0.02, z], [x1, y - 0.02, z], [x1, a - 0.02, b], [x0, a - 0.02, b]);
  w.rect(x0, a - 0.03, x1, a, b + 0.002);
  w.stream('detail').surface(Mat.rust, 0xffffff, { wear: 0.8 });
  for (const x of [x0 + 0.1, x1 - 0.1]) w.tube([[x, a - 0.28, z], [x, a - 0.01, b - 0.04]], 0.011, 4);
}

/** Flat or square bars. The far side is left out. */
export function barsUp(w: MeshWriter, x0: number, x1: number, y0: number, y1: number, z: number, gap: number, t: number): void {
  const n = Math.max(1, Math.round((x1 - x0) / gap));
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    w.box(x - t / 2, y0, z - t / 2, x + t / 2, y1, z + t / 2, 'ktb');
  }
}

/** Steel grille lying over an opening. */
export function grille(w: MeshWriter, h: Hole, z: number, color: number, seed: number): void {
  w.stream('detail').surface(Mat.chippedPaint, color, { wear: 0.8 });
  const m = (h.y0 + h.y1) / 2;
  barsUp(w, h.x0 + 0.02, h.x1 - 0.02, h.y0, h.y1, z, 0.12, 0.013);
  for (const y of seed < 0.5 ? [h.y0 + 0.05, m, h.y1 - 0.05] : [h.y0 + 0.05, h.y1 - 0.3, h.y1 - 0.05]) w.box(h.x0, y - 0.012, z - 0.012, h.x1, y + 0.012, z + 0.012, 'klr');
}

export interface CageLook {
  reach: number;
  color: number;
  /** Sheet over the top. */
  roof?: { mat: MatId; color: number } | null;
  /** Solid lower part. */
  apron?: { mat: MatId; color: number; height: number } | null;
  gap?: number;
}

/** Steel cage hung in front of a window: frame, bars, tray and a tin roof. Origin on the wall plane. */
export function cage(w: MeshWriter, h: Hole, { reach, color, roof, apron, gap = 0.125 }: CageLook): void {
  const { x0, x1, y0, y1 } = h;
  const t = 0.016;
  const z = reach;
  w.stream('detail').surface(Mat.chippedPaint, color, { wear: 0.85 });
  const low = y0 + (apron?.height ?? 0);
  barsUp(w, x0 + gap, x1 - gap, low, y1, z, gap, t);
  const f = 0.03;
  for (const x of [x0, x1]) {
    w.box(x - f / 2, y0, z - f / 2, x + f / 2, y1, z + f / 2, 'tb');
    for (let i = 1, n = Math.max(2, Math.round(z / 0.15)); i < n; i++) w.box(x - t / 2, low, (z * i) / n - t / 2, x + t / 2, y1, (z * i) / n + t / 2, 'tb');
  }
  const rails = [y0, low > y0 ? low : y0 + (y1 - y0) * 0.36, y0 + (y1 - y0) * 0.72, y1];
  for (const y of rails) {
    w.box(x0, y - f / 2, z - f / 2, x1, y + f / 2, z + f / 2, 'klr');
    for (const x of [x0, x1]) w.box(x - f / 2, y - f / 2, 0, x + f / 2, y + f / 2, z, 'kf');
  }
  w.stream('core').surface(Mat.galvanised, 0x8d8a80, { wear: 0.9 }).box(x0, y0 - 0.02, 0, x1, y0, z, 'k');
  if (apron) {
    w.surface(apron.mat, apron.color, { wear: 0.85 }).box(x0 + 0.01, y0, 0, x1 - 0.01, low, z - 0.02, 'ktb');
  }
  if (roof) {
    w.surface(roof.mat, roof.color, { wear: 0.9 });
    const [a, b, up, down] = [x0 - 0.08, x1 + 0.08, y1 + 0.16, y1 + 0.02];
    w.quad([a, down, z + 0.12], [b, down, z + 0.12], [b, up, 0], [a, up, 0]);
    w.quad([a, up - 0.015, 0], [b, up - 0.015, 0], [b, down - 0.015, z + 0.12], [a, down - 0.015, z + 0.12]);
    w.rect(a, down - 0.022, b, down, z + 0.121);
  }
  w.decal('rust', x0 - 0.1, y0 - 1.1, x0 + 0.12, y0, 0, { seed: x0 % 1 }).decal('rust', x1 - 0.12, y0 - 0.8, x1 + 0.1, y0, 0, { seed: x1 % 1 });
}

/** Roller shutter in its guides, `gap` metres off the ground. */
export function roller(w: MeshWriter, h: Hole, gap: number, color: number, seed: number): void {
  const z = -0.2;
  w.stream('core').surface(Mat.shutter, color, { wear: 0.55 + seed * 0.35 }).rect(h.x0, gap, h.x1, h.y1 - 0.24, z);
  w.surface(Mat.galvanised, 0x9a968a, { wear: 0.85 }).box(h.x0, h.y1 - 0.26, z - 0.02, h.x1, h.y1, -0.02, 'klrt');
  for (const x of [h.x0, h.x1 - 0.07]) w.box(x, 0, z - 0.02, x + 0.07, h.y1 - 0.26, z + 0.05, 'ktb');
  w.box(h.x0 + 0.07, gap, z - 0.02, h.x1 - 0.07, gap + 0.07, z + 0.03, 'klr');
  if (gap > 0.3) w.surface(Mat.shutter, color, { wear: 0.8 }).quad([h.x1, gap, z - 0.012], [h.x0, gap, z - 0.012], [h.x0, h.y1 - 0.24, z - 0.012], [h.x1, h.y1 - 0.24, z - 0.012]);
}

/** Lamp over a door, at (x, y) on the wall plane z, as somebody found one: no two doors of a street have the same. */
export function doorLamp(w: MeshWriter, x: number, y: number, z: number, r: number, color: number, candela: number): void {
  const kind = Math.floor(r * 6);
  const bare = (glow = 0.55) => w.stream('core').surface(Mat.neon, color, { glow });
  let [out, drop] = [0.16, 0.12];
  if (kind < 3) w.prop((['wall_lamp_bulkhead', 'wall_lamp_caged', 'wall_lamp_shade'] as const)[kind]!, x, y, z, { glow: 1, seed: r * 7 % 1, wear: 0.7 });
  else if (kind === 3) {
    // Glass globe on a bent pipe.
    out = 0.24;
    w.stream('detail').surface(Mat.darkMetal, 0x26282a, { wear: 0.7 }).box(x - 0.05, y - 0.02, z, x + 0.05, y + 0.12, z + 0.02, 'k').tube([[x, y + 0.05, z], [x, y + 0.1, z + 0.12], [x, y + 0.03, z + out]], 0.013, 5);
    bare(0.45).cylinder(x, y - 0.13, z + out, y - 0.05, 0.045, 0.075, 9, 'both').cylinder(x, y - 0.05, z + out, y + 0.03, 0.075, 0.04, 9, 'top');
    drop = 0.2;
  } else if (kind === 4) {
    // Tube standing beside a painted batten.
    w.stream('detail').surface(Mat.metal, 0xa9a79c, { wear: 0.8 }).box(x - 0.34, y - 0.025, z, x + 0.34, y + 0.025, z + 0.045, 'k');
    bare().tube([[x - 0.29, y, z + 0.065], [x + 0.29, y, z + 0.065]], 0.014, 6);
  } else {
    // Bulb under an enamel plate.
    out = 0.3;
    w.stream('detail').surface(Mat.rust, 0xffffff, { wear: 0.7 }).tube([[x, y + 0.02, z], [x, y + 0.16, z + 0.12], [x, y + 0.16, z + out]], 0.012, 4);
    w.surface(Mat.chippedPaint, r * 91 % 1 < 0.5 ? 0x3f5a50 : 0xb8b2a0, { wear: 0.7 }).cylinder(x, y + 0.06, z + out, y + 0.12, 0.15, 0.05, 10, 'none').cylinder(x, y + 0.055, z + out, y + 0.06, 0.15, 0.15, 10, 'both');
    bare(0.7).cylinder(x, y - 0.02, z + out, y + 0.055, 0.032, 0.02, 7, 'both');
    drop = 0.05;
  }
  downlight(w, x, y - drop, z + out, color, candela, 1.25, { shadow: 0.45, range: 5.5 });
}
