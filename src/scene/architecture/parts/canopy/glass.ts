import { Mat, type MatId, type MeshWriter } from '../../../../engine';
import { face } from '../common';
import { bush } from './plants';
import { DARK, rust } from './look';

/** The pane the glazing shader draws. */
export const PANE = [0.62, 1.15] as const;
/** Of the lit panes. */
export const GLOW = 0.7;
/** Metres the lamps of a glasshouse carry. */
const CARRY = 5;
/** Its lamp, from above the panes; `candela` is what the glass lets out. */
export const within = (w: MeshWriter, y: number, color: number, candela: number): MeshWriter => w.light('point', 0, y, 0, { color, power: candela, w: 1.2, range: CARRY });

export interface GlassLook {
  /** Lamp behind the glass; dark houses have none. */
  lamp: number | null;
  /** 0..1 values, stable. */
  rnd(i: number): number;
  /** Panes lost, 0..1. */
  broken?: number;
  /** Width of a pane, metres. */
  pane?: number;
  /** Which glass and which crop, 0..1; `rnd` decides where a house has nothing in common. */
  sort?: number;
  /** What the bars are made of; rust without. */
  frame?: readonly [MatId, number];
  /** Throws its light on the street. */
  shine?: boolean;
}

/**
 * Old greenhouse glazing in the plane z = 0 of the current frame, from (x0, y0) to (x1, y1): small panes in rusted
 * T-bars, some boarded, some gone with a branch growing out.
 */
export function glazing(w: MeshWriter, x0: number, y0: number, x1: number, y1: number, { lamp, rnd, broken = 0.12, shine = true, pane = PANE[0], sort = rnd(1), frame }: GlassLook): void {
  const [pw, ph] = [(x1 - x0) / Math.max(1, Math.round((x1 - x0) / pane)), (y1 - y0) / Math.max(1, Math.round(((y1 - y0) / PANE[1]) * (0.7 + (0.3 * PANE[0]) / pane)))];
  const [nx, ny] = [Math.round((x1 - x0) / pw), Math.round((y1 - y0) / ph)];
  w.stream('core').surface(Mat.glasshouse, lamp ?? DARK, { wear: 0.9, seed: sort, glow: lamp === null ? 0 : GLOW }).rect(x0, y0, x1, y1, 0, [0, 0, nx * PANE[0], ny * PANE[1]]);
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const s = rnd(10 + j * 17 + i);
      if (s > broken) continue;
      const [a, b] = [x0 + i * pw, y0 + j * ph];
      const t = s / broken;
      if (t < 0.35) w.surface(Mat.plywood, 0x857862, { wear: 0.95 }).rect(a + 0.02, b + 0.02, a + pw - 0.02, b + ph - 0.02, 0.012);
      else if (t < 0.55) w.surface(Mat.rustCorrugated, 0xffffff, { wear: 0.9 }).rect(a, b, a + pw, b + ph, 0.014);
      else {
        w.surface(Mat.rubber, 0x0b0d0b, { wear: 1 }).rect(a + 0.02, b + 0.02, a + pw - 0.02, b + ph - 0.02, 0.008);
        bush(w, a + pw / 2, b + 0.1, -0.12, s * 31 + i, 0.75);
        w.stream('core');
      }
    }
  if (frame) w.stream('detail').surface(frame[0], frame[1], { wear: 0.9 });
  else rust(w.stream('detail'));
  const t = 0.022;
  for (let i = 0; i <= nx; i++) {
    const x = x0 + i * pw;
    const deep = i % 2 ? 0.03 : 0.07;
    w.box(x - t / 2, y0, 0, x + t / 2, y1, deep, 'ktb');
  }
  for (let j = 0; j <= ny; j++) {
    const y = y0 + j * ph;
    w.box(x0, y - t / 2, 0, x1, y + t / 2, j === 0 || j === ny ? 0.08 : 0.035, 'klr');
  }
  if (lamp !== null && shine) face(w, x0, y0, x1, y1, 0.12, lamp, 0.3, 0.4, { shadow: 0.4, range: CARRY });
}
