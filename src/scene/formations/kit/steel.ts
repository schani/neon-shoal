import { Mat, type MeshWriter } from '../../../engine';
import type { Stage } from '../stage';
import { bar, lathe, mix3, type V3 } from './shapes';

/** Faded aviation paint. */
const BANDS = [0x9a4030, 0xb9b4a8] as const;
export const OBSTRUCTION = 0xff2a16;

export interface MastLook {
  high: number;
  /** Side of the square at the foot and at the top. */
  wide: number;
  top: number;
  /** Banded in red and white, otherwise plain galvanised. */
  banded?: boolean;
}

/** Four-legged lattice mast standing on the frame's origin, with a caged ladder and its feeder cables. */
export function latticeMast(w: MeshWriter, { high, wide, top, banded = true }: MastLook): (t: number) => number {
  const half = (t: number): number => (wide + (top - wide) * t) / 2;
  const bays = Math.max(3, Math.round(high / (wide * 0.62 + 0.55)));
  const leg = (k: number, t: number): V3 => {
    const r = half(t);
    return [k === 0 || k === 3 ? -r : r, high * t, k < 2 ? -r : r];
  };
  const thick = 0.05 + high * 0.0035;
  for (let i = 0; i < bays; i++) {
    // Bays get shorter towards the top, as the mast narrows.
    const at = (j: number): number => 1 - (1 - j / bays) ** 1.18;
    const [a, b] = [at(i), at(i + 1)];
    const band = Math.floor(((a + b) / 2) * Math.max(3, Math.round(high / 2.6)));
    w.stream('core');
    if (banded) w.surface(Mat.chippedPaint, BANDS[band % 2]!, { wear: 0.75 });
    else w.surface(Mat.galvanised, 0xb8b6ae, { wear: 0.8 });
    for (let k = 0; k < 4; k++) {
      const j = (k + 1) & 3;
      bar(w, leg(k, a), leg(k, b), thick);
      bar(w, leg(k, b), leg(j, b), thick * 0.55);
      w.stream('detail');
      bar(w, leg(k, a), leg(j, b), thick * 0.3, thick * 0.55);
      bar(w, leg(j, a), leg(k, b), thick * 0.55, thick * 0.3);
      w.stream('core');
    }
  }
  w.stream('detail').surface(Mat.galvanised, 0xa9a79f, { wear: 0.8 });
  const rungs = Math.floor(high / 0.3);
  const face = (t: number): number => half(t) + 0.14;
  for (const e of [-0.2, 0.2]) bar(w, [e, 0.1, face(0)], [e, high, face(1)], 0.02, 0.045);
  for (let i = 1; i < rungs; i++) {
    const t = i / rungs;
    w.tube([[-0.2, high * t, face(t)], [0.2, high * t, face(t)]], 0.011, 4);
  }
  for (let y = 2.4; y < high - 0.2; y += 0.95) {
    const z = face(y / high);
    w.tube(Array.from({ length: 7 }, (_, i): V3 => [-0.36 * Math.cos((i / 6) * Math.PI), y, z + 0.62 * Math.sin((i / 6) * Math.PI)]), 0.014, 4);
  }
  for (const a of [0.25, 0.5, 0.75]) w.tube([[-0.36 * Math.cos(a * Math.PI), 2.4, face(2.4 / high) + 0.62 * Math.sin(a * Math.PI)], [-0.36 * Math.cos(a * Math.PI), high - 0.3, face(1) + 0.62 * Math.sin(a * Math.PI)]], 0.011, 4);
  w.surface(Mat.rubber, 0x1d1d1c, { wear: 0.5 });
  for (let i = 0; i < 4; i++) {
    const x = -half(0) * 0.55 + i * 0.055;
    w.tube([[x, 0, -half(0) + 0.06], [x * (top / wide) - 0.02, high * (0.7 + 0.08 * i), -half(0.75) + 0.06]], 0.02, 4);
  }
  return half;
}

/** Square grating walkway round a mast at height y, `r` metres from the axis, with rails and toe boards. */
export function gallery(w: MeshWriter, y: number, r: number, hole: number): void {
  w.stream('core').surface(Mat.grate, 0x8b8a84, { wear: 0.7 });
  for (let k = 0; k < 4; k++) {
    w.push().rotate('y', (k * Math.PI) / 2);
    w.surface(Mat.grate, 0x8b8a84, { wear: 0.7 }).box(-r, y - 0.05, hole, r, y, r, 'lrk');
    w.surface(Mat.galvanised, 0xa9a79f, { wear: 0.8 }).box(-r - 0.02, y - 0.14, r - 0.03, r + 0.02, y + 0.09, r + 0.02, '');
    w.stream('detail');
    for (const h of [0.55, 1.08]) w.tube([[-r, y + h, r], [r, y + h, r]], 0.022, 6);
    for (const x of [-r, -r / 3, r / 3]) w.tube([[x, y, r], [x, y + 1.08, r]], 0.02, 5);
    bar(w, [0, y - 0.1, r * 0.9], [0, y - r * 0.8, hole * 0.95], 0.05);
    w.stream('core').pop();
  }
}

/** Microwave drum on a bracket, looking along local z turned by `turn`. */
export function drum(w: MeshWriter, x: number, y: number, z: number, r: number, turn: number, tint = 0xc6c3b8): void {
  w.push().translate(x, y, z).rotate('y', turn).rotate('x', Math.PI / 2);
  w.stream('core').surface(Mat.metal, tint, { wear: 0.75 });
  lathe(w, 0, 0, 0, [[0.06, -r * 0.55], [r * 0.7, -r * 0.42], [r, -r * 0.1], [r, r * 0.35], [r * 0.985, r * 0.37]], 18);
  w.surface(Mat.tarp, 0xb5b1a4, { wear: 0.8 });
  lathe(w, 0, 0, 0, [[r * 0.985, r * 0.37], [r * 0.6, r * 0.42], [0.005, r * 0.44]], 18);
  w.stream('detail').surface(Mat.galvanised, 0x9a988f, { wear: 0.8 }).cylinder(0, -r * 0.55 - 0.28, 0, -r * 0.5, 0.05, 0.05, 8, 'none');
  w.pop();
  w.stream('detail').surface(Mat.galvanised, 0x9a988f, { wear: 0.8 });
  const [ex, ez] = [x - Math.sin(turn) * (r * 0.55 + 0.26), z - Math.cos(turn) * (r * 0.55 + 0.26)];
  w.cylinder(ex, y - r * 0.9, ez, y + r * 0.9, 0.055, 0.055, 8, 'both');
}

/** Red glass beacon that ships and flyers steer clear of. */
export function obstructionLight(s: Stage, x: number, y: number, z: number, blink = true, size = 1.6): void {
  const { w } = s;
  w.stream('detail').surface(Mat.galvanised, 0x9a988f, { wear: 0.8 }).cylinder(x, y, z, y + 0.1, 0.07, 0.06, 10, 'top');
  w.stream('core').surface(Mat.neon, OBSTRUCTION, { glow: blink ? 0.28 : 0.45 });
  lathe(w, x, y + 0.1, z, [[0.055, 0], [0.065, 0.05], [0.06, 0.13], [0.03, 0.17], [0.004, 0.18]], 10);
  w.light('point', x, y + 0.2, z, { color: OBSTRUCTION, power: 50, w: 0.14 });
  s.glow(x, y + 0.2, z, OBSTRUCTION, size * 0.6, blink ? 2.2 : 0.7, blink ? 'strobe' : 'lamp');
}

/** Tall white panel aerials on a pole, one per side of a triangle. */
export function panels(w: MeshWriter, y: number, r: number): void {
  for (let k = 0; k < 3; k++) {
    w.push().rotate('y', k * 2.0944 + 0.4);
    w.stream('core').surface(Mat.plastic, 0xc4c1b7, { wear: 0.7 }).bevelBox(-0.13, y, r, 0.13, y + 1.9, r + 0.11, 0.03);
    w.stream('detail').surface(Mat.galvanised, 0x9a988f, { wear: 0.8 }).cylinder(0, y - 0.15, r - 0.12, y + 2.05, 0.035, 0.035, 7, 'both');
    for (const h of [0.35, 1.5]) {
      bar(w, [0, y + h, 0], [0, y + h, r - 0.1], 0.05);
      w.box(-0.05, y + h - 0.04, r - 0.14, 0.05, y + h + 0.04, r + 0.01, '');
    }
    w.surface(Mat.rubber, 0x1d1d1c).tube([[0.05, y, r + 0.05], [0.05, y - 0.35, r - 0.1], [0.02, y - 0.6, r * 0.4]], 0.014, 4);
    w.pop();
  }
}

/** Wire stay from a mast to its anchor, with insulators and a turnbuckle. */
export function stay(w: MeshWriter, a: V3, b: V3): void {
  w.stream('detail').surface(Mat.darkMetal, 0x4a4a48, { wear: 0.7 });
  w.cable(a, b, 0.12, 0.011, 4);
  const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  bar(w, mix3(a, b, 1 - 0.75 / l), mix3(a, b, 1 - 0.3 / l), 0.06, 0.03);
  w.surface(Mat.plastic, 0x5a3a2a, { wear: 0.4 });
  for (const t of [0.12, 0.45]) bar(w, mix3(a, b, t), mix3(a, b, t + 0.16 / l), 0.075);
  w.surface(Mat.concrete, 0x9c988e, { wear: 0.8 }).bevelBox(b[0] - 0.22, b[1] - 0.22, b[2] - 0.22, b[0] + 0.22, b[1] + 0.1, b[2] + 0.22, 0.03);
}
