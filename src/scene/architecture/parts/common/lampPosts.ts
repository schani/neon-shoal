import { Mat, type MatId, type MeshWriter } from '../../../../engine';
import type { StyleId } from '../../../../model';
import { type Footing, footingOf } from '../../floor';
import type { Character } from './character';
import { LACQUERS } from './colors';
import { AQUA_TUBE, downlight, FLUORESCENT, HALOGEN, nits, ROSE, ROSE_TUBE, SODIUM } from './lamps';
import { block } from './shapes';
import { pick } from './variety';

type V3 = readonly [number, number, number];

/** dead: the lens is dark and gives no light. */
export type LampState = 'lit' | 'flicker' | 'dead';

/** What sets one post apart from the next of its kind. */
export interface LampLook {
  seed: number;
  state: LampState;
  /** What the lamps of its street burn. */
  color: number;
  /** Brighter or dimmer than its kind usually is. */
  candela?: number;
  /** Times as bright as its kind usually is. */
  gain?: number;
  /** Under a shade, a glass that hangs out of it far enough to be seen from above. */
  glass?: true;
}

/** Drawn in a frame at its foot, x along the kerb and z out over the lane. */
interface LampPost {
  /** Cables may be strung from it at this height, 0.14 out. */
  hook?: number;
  /** Radius at eye level, for bills and stickers. */
  girth: number;
  /** Bolted or cast; timber and concrete poles lean further. */
  lean: number;
  draw(w: MeshWriter, look: LampLook): void;
}

/** Surface of the glowing part. */
export function lens(w: MeshWriter, { state, color }: LampLook, glow: number): void {
  if (state === 'dead') w.surface(Mat.plastic, 0x4b4d49, { wear: 0.9 });
  else w.surface(Mat.neon, color, { glow: state === 'flicker' ? glow * 0.55 : glow });
}

function shine(w: MeshWriter, { state, color, gain = 1 }: LampLook, x: number, y: number, z: number, candela: number, angle: number, wide: number, range = 15): void {
  if (state === 'dead' || candela <= 0) return;
  downlight(w, x, y, z, color, candela * gain, angle, { w: wide, shadow: 1, range, mode: state === 'flicker' ? 4 : 1 });
  w.anchor('lamp', x, y, z, 1, color);
}

/** Round mast on a flange with a service door. */
function mast(w: MeshWriter, high: number, r0: number, r1: number, tint: number, mat: MatId = Mat.galvanised): void {
  w.stream('core').surface(mat, tint, { wear: 0.7 });
  w.cylinder(0, 0, 0, 1.15, r0 * 1.5, r0 * 1.45, 10, 'none').cylinder(0, 1.15, 0, 1.24, r0 * 1.45, r0, 10, 'none').cylinder(0, 1.24, 0, high, r0, r1, 8, 'top');
  w.stream('detail').cylinder(0, 0, 0, 0.03, r0 * 2.4, r0 * 2.3, 10, 'top');
  w.surface(mat, tint, { wear: 0.95 }).box(-0.045, 0.45, r0 * 1.4, 0.045, 0.8, r0 * 1.4 + 0.014, 'k');
}

/** Flat lamp head at the end of an arm, `z` its near end. */
function flatHead(w: MeshWriter, look: LampLook, y: number, z: number, length: number, candela: number, tint: number, wide = 0.13): void {
  w.stream('core').surface(Mat.metal, tint, { wear: 0.5 });
  block(w, -wide, y, z, wide, y + 0.075, z + length, 0.02);
  lens(w, look, 0.95);
  w.quad([-wide + 0.03, y - 0.004, z + 0.1], [wide - 0.03, y - 0.004, z + 0.1], [wide - 0.03, y - 0.004, z + length - 0.05], [-wide + 0.03, y - 0.004, z + length - 0.05]);
  shine(w, look, 0, y - 0.03, z + length * 0.55, candela, 1.12, length * 0.6, 17);
}

/** Bell of enamelled steel with a bulb in it, its rim 0.18 below y. */
export function enamel(w: MeshWriter, look: LampLook, x: number, y: number, z: number, candela: number, tint = 0x2f3a36): void {
  w.stream('detail').surface(Mat.metal, tint, { wear: 0.6 }).cylinder(x, y - 0.1, z, y, 0.07, 0.035, 9, 'top').cylinder(x, y - 0.18, z, y - 0.1, 0.21, 0.07, 12, 'none');
  w.surface(Mat.metal, 0xd8d2c4, { wear: 0.4 }).push().translate(x, y - 0.14, z).rotate('x', Math.PI).cylinder(0, -0.035, 0, 0.04, 0.065, 0.205, 12, 'none').pop();
  lens(w, look, 0.95);
  if (look.glass) w.lathe(x, z, [[0.01, y - 0.34], [0.055, y - 0.325], [0.08, y - 0.28], [0.075, y - 0.22], [0.045, y - 0.16]], 10);
  else w.cylinder(x, y - 0.2, z, y - 0.12, 0.034, 0.03, 7, 'both');
  shine(w, look, x, y - (look.glass ? 0.35 : 0.2), z, candela, 1.15, 0.2, 13);
}

/** Opal globe on a collar; y is its middle. */
export function globe(w: MeshWriter, look: LampLook, x: number, y: number, z: number, r: number): void {
  w.stream('core');
  if (look.state === 'dead') w.surface(Mat.plastic, 0x9b9a90, { wear: 0.8 });
  else w.surface(Mat.neon, look.color, { glow: look.state === 'flicker' ? 0.22 : 0.4 });
  const ring = Array.from({ length: 7 }, (_, i): [number, number] => [Math.max(0.02, Math.sin(0.35 + (i / 6) * 2.79) * r), y - Math.cos(0.35 + (i / 6) * 2.79) * r]);
  w.lathe(x, z, ring, 12);
}

/** Dark tapered column with one straight arm, or two back to back at different heights. */
const column = (high: number, twin: boolean): LampPost => ({
  girth: 0.08,
  lean: 0.006,
  draw(w, look) {
    const tint = look.seed < 0.5 ? 0x2a2d30 : 0x4a4f4e;
    mast(w, high, 0.085, 0.055, tint, Mat.metal);
    w.stream('core').surface(Mat.metal, tint, { wear: 0.5 }).box(-0.03, high - 0.24, 0, 0.03, high - 0.17, 1.1, '');
    flatHead(w, look, high - 0.26, 1, 0.72, 2100, tint);
    if (!twin) return;
    w.surface(Mat.metal, tint, { wear: 0.5 }).box(-0.025, 4.3, -0.62, 0.025, 4.36, 0, '');
    block(w, -0.1, 4.26, -1, 0.1, 4.33, -0.56, 0.02);
    lens(w, look, 0.7);
    w.quad([-0.08, 4.256, -0.96], [0.08, 4.256, -0.96], [0.08, 4.256, -0.6], [-0.08, 4.256, -0.6]);
  },
});

/** Galvanised mast with a curved arm and a round-bellied head. */
const highway = (high: number, reach: number): LampPost => ({
  girth: 0.075,
  lean: 0.012,
  draw(w, look) {
    const tint = pick([0x9aa09f, 0x7f8a86, 0xa8a596], look.seed);
    mast(w, high, 0.08, 0.05, tint);
    w.stream('core').surface(Mat.galvanised, tint, { wear: 0.8 });
    w.tube([[0, high - 0.1, 0], [0, high + 0.35, reach * 0.06], [0, high + 0.62, reach * 0.27], [0, high + 0.72, reach * 0.6], [0, high + 0.76, reach]], 0.03, 7);
    w.push().translate(0, high + 0.74, reach - 0.05).rotate('x', look.state === 'dead' ? 0.55 : -0.08);
    w.surface(Mat.metal, 0x8b8f8c, { wear: 0.8 });
    block(w, -0.12, 0, 0, 0.12, 0.13, 0.7, 0.05);
    lens(w, look, 0.85);
    w.push().translate(0, 0.01, 0.42).rotate('x', Math.PI).cylinder(0, 0, 0, 0.1, 0.105, 0.05, 9, 'top').pop();
    shine(w, look, 0, -0.12, 0.42, 2300, 1.15, 0.3, 17);
    w.pop();
  },
});

/** Pole with enamel shades on bent pipes. */
const shade = (high: number, timber: boolean, bells: 1 | 2): LampPost => ({
  girth: 0.09,
  lean: timber ? 0.03 : 0.01,
  draw(w, look) {
    const paint = pick([0x2f3a36, 0x5a2f2a, 0x33485a, 0x6b6a5e], look.seed);
    w.stream('core');
    if (timber) w.surface(Mat.timber, 0x6a6258, { wear: 0.9 }).cylinder(0, 0, 0, high, 0.1, 0.08, 9, 'top');
    else mast(w, high, 0.055, 0.045, 0x59605c, Mat.chippedPaint);
    for (const e of bells === 2 ? [1, -1] : [1]) {
      const y = high - (e > 0 ? 0.28 : 0.75);
      const out = e > 0 ? 1 : 0.7;
      w.stream('detail').surface(Mat.rust, 0x6b5a4c, { wear: 0.9 }).tube([[0, y - 0.26, 0.08 * e], [0, y + 0.1, 0.22 * out * e], [0, y + 0.16, 0.6 * out * e], [0, y + 0.02, 0.72 * out * e]], 0.016, 5);
      enamel(w, e > 0 ? look : { ...look, state: 'dead' }, 0, y, 0.72 * out * e, look.candela ?? 950, paint);
    }
  },
});

export const TIMBER_LAMP = shade(5.1, true, 1);

/** Slim mast with a shallow round head, as along a promenade. */
const disc: LampPost = {
  girth: 0.055,
  lean: 0.008,
  draw(w, look) {
    const tint = pick([0xb9b4aa, 0x8f9a98, 0x4c5250], look.seed);
    mast(w, 4.75, 0.055, 0.04, tint, Mat.metal);
    w.stream('core').surface(Mat.metal, tint, { wear: 0.5 }).cylinder(0, 4.98, 0, 5.05, 0.36, 0.1, 16, 'top').cylinder(0, 4.93, 0, 4.98, 0.37, 0.36, 16, 'none').cylinder(0, 4.75, 0, 4.9, 0.045, 0.1, 10, 'none');
    lens(w, look, 0.62);
    w.push().translate(0, 4.93, 0).rotate('x', Math.PI).cylinder(0, -0.01, 0, 0, 0.33, 0.33, 16, 'top').pop();
    shine(w, look, 0, 4.86, 0, 1250, 1.25, 0.6, 14);
  },
};

/** Chromed mast through two or three hoops of neon, the lamp itself under a small dish on top. */
const halo: LampPost = {
  girth: 0.05,
  lean: 0.004,
  draw(w, look) {
    const high = 4.2 + look.seed * 0.5;
    w.stream('core').surface(Mat.chrome, 0xb9b6ae, { wear: 0.6 }).cylinder(0, 0, 0, high, 0.05, 0.04, 10, 'none');
    w.surface(Mat.terrazzo, 0xc9b9b0, { wear: 0.6 }).lathe(0, 0, [[0.24, 0], [0.24, 0.3], [0.2, 0.36], [0.06, 0.38]], 14);
    w.surface(Mat.metal, 0xd8cfc4, { wear: 0.5 }).lathe(0, 0, [[0.1, high - 0.02], [0.34, high + 0.03], [0.34, high + 0.06], [0.05, high + 0.14]], 16);
    lens(w, look, 0.62);
    w.push().translate(0, high, 0).rotate('x', Math.PI).cylinder(0, -0.01, 0, 0.005, 0.27, 0.27, 14, 'top').pop();
    shine(w, look, 0, high - 0.08, 0, 900, 1.25, 0.5, 13);
    const [first, second] = look.color === ROSE ? [ROSE_TUBE, AQUA_TUBE] : [AQUA_TUBE, ROSE_TUBE];
    const n = look.seed < 0.5 ? 2 : 3;
    for (let i = 0; i < n; i++) {
      const [y, r] = [high - 0.42 - i * 0.3, 0.44 - i * 0.09];
      const hoop = Array.from({ length: 19 }, (_, j) => [Math.cos((j / 18) * 6.2832) * r, y, Math.sin((j / 18) * 6.2832) * r] as const);
      w.stream('detail').surface(Mat.chrome, 0xb9b6ae, { wear: 0.6 });
      for (const a of [0, 1.57]) w.push().rotate('y', a).box(-r, y - 0.012, -0.008, r, y + 0.012, 0.008, '').pop();
      w.stream('core').surface(look.state === 'dead' ? Mat.plastic : Mat.neon, look.state === 'dead' ? 0x8a8a84 : i ? second : first, { glow: look.state === 'dead' ? 0 : 0.42 }).tube(hoop, 0.017, 5);
    }
    if (look.state !== 'dead') w.light('point', 0, high - 0.5, 0.1, { color: first, power: 60, w: 0.5, shadow: 0.4, range: 8, mode: look.state === 'flicker' ? 4 : 1 });
  },
};

/** Cast-iron post of the harbour's first years, fluted at the foot. */
function ironPost(w: MeshWriter, high: number, tint: number): void {
  w.stream('core').surface(Mat.chippedPaint, tint, { wear: 0.8 });
  w.lathe(0, 0, [[0.19, 0], [0.19, 0.12], [0.14, 0.17], [0.115, 0.75], [0.15, 0.8], [0.15, 0.86], [0.065, 0.95], [0.05, high - 0.3], [0.09, high - 0.22], [0.05, high - 0.14], [0.05, high]], 10);
}

/** One opal globe on top, or three on scrolled arms. */
const globes = (n: 1 | 3): LampPost => ({
  girth: 0.06,
  lean: 0.012,
  draw(w, look) {
    const tint = pick([0x2c3a35, 0x24282b, 0x4a4038], look.seed);
    const high = n === 1 ? 3.7 : 4.1;
    ironPost(w, high, tint);
    globe(w, look, 0, high + 0.2, 0, 0.21);
    if (n === 3)
      for (const e of [-1, 1]) {
        w.stream('detail').surface(Mat.chippedPaint, tint, { wear: 0.8 }).tube([[0, high - 0.75, 0], [e * 0.22, high - 0.85, 0], [e * 0.46, high - 0.72, 0], [e * 0.5, high - 0.5, 0]], 0.018, 5);
        globe(w, look, e * 0.5, high - 0.32, 0, 0.17);
      }
    if (look.state === 'dead') return;
    w.light('point', 0, high + 0.1, 0.1, { color: look.color, power: n === 1 ? 260 : 420, w: 0.4, shadow: 1, range: 13, mode: look.state === 'flicker' ? 4 : 1 });
    w.anchor('lamp', 0, high + 0.1, 0, 0.9, look.color);
  },
});

/** Four-paned lantern with a hipped cap on an iron post. */
const lantern: LampPost = {
  girth: 0.06,
  lean: 0.014,
  draw(w, look) {
    const tint = look.seed < 0.6 ? 0x23272a : 0x33453c;
    const h = 3.35;
    ironPost(w, h, tint);
    w.stream('detail').surface(Mat.darkMetal, tint, { wear: 0.8 });
    const [a, b] = [0.11, 0.17];
    for (const [x, z] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) w.tube([[x * a, h, z * a], [x * b, h + 0.42, z * b]], 0.012, 4);
    const top = [[-b, b], [b, b], [b, -b], [-b, -b]].map(([x, z]) => [x! * 1.2, h + 0.42, z! * 1.2] as const);
    for (let i = 0; i < 4; i++) {
      const [p, q] = [top[i]!, top[(i + 1) & 3]!];
      w.quad(p, q, [q[0] * 0.25, h + 0.62, q[2] * 0.25], [p[0] * 0.25, h + 0.62, p[2] * 0.25]);
    }
    w.cylinder(0, h + 0.6, 0, h + 0.72, 0.045, 0.015, 6, 'top');
    w.stream('core');
    lens(w, look, 0.5);
    w.cylinder(0, h + 0.06, 0, h + 0.38, 0.085, 0.1, 8, 'both');
    if (look.state === 'dead') return;
    w.light('point', 0, h + 0.2, 0, { color: look.color, power: 230, w: 0.25, shadow: 1, range: 12, mode: look.state === 'flicker' ? 4 : 1 });
    w.anchor('lamp', 0, h + 0.2, 0, 0.8, look.color);
  },
};

/** Square post with a lit slot from knee height to the top. */
const lightColumn: LampPost = {
  girth: 0.08,
  lean: 0.003,
  draw(w, look) {
    const high = 3.6 + look.seed * 1.4;
    w.stream('core').surface(Mat.metal, look.seed < 0.5 ? 0x24272a : 0x6b7072, { wear: 0.4 });
    w.box(-0.08, 0, -0.08, 0.08, high, 0.05, 'b').box(-0.08, 0, 0.05, 0.08, 1, 0.08, 'kb').box(-0.08, high - 0.06, 0.05, 0.08, high, 0.08, 'k');
    lens(w, look, 0.42);
    w.box(-0.055, 1, 0.05, 0.055, high - 0.06, 0.072, 'ktb');
    if (look.state === 'dead') return;
    const long = high - 1.06;
    w.light('tube', 0, 1 + long / 2, 0.1, { color: look.color, power: nits(0.42) * 2.2, along: [0, 1, 0], w: long, h: 0.09, shadow: 0.8, range: 12, mode: look.state === 'flicker' ? 4 : 1 });
    w.anchor('lamp', 0, 1 + long / 2, 0.1, 0.8, look.color);
  },
};

/** Tall lattice-free mast with floodlights on a cross-bar, over yards and through roads. */
const flood: LampPost = {
  girth: 0.1,
  lean: 0.01,
  draw(w, look) {
    const high = 8.4 + look.seed;
    mast(w, high, 0.11, 0.075, 0x8f9694);
    w.stream('core').surface(Mat.galvanised, 0x8f9694, { wear: 0.9 }).box(-0.75, high - 0.25, -0.04, 0.75, high - 0.17, 0.04, '');
    const n = look.seed < 0.45 ? 2 : 3;
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * (n === 2 ? 1.1 : 0.62);
      const own: LampLook = i === 1 && look.seed > 0.7 ? { ...look, state: 'dead' } : look;
      w.push().translate(x, high - 0.2, 0.05).rotate('y', (i - (n - 1) / 2) * 0.45).rotate('x', 0.95);
      w.surface(Mat.metal, 0x4b5052, { wear: 0.8 }).box(-0.17, -0.12, 0, 0.17, 0.12, 0.13, 'k');
      lens(w, own, 0.9);
      w.rect(-0.14, -0.09, 0.14, 0.09, 0.133);
      w.pop();
    }
    shine(w, look, 0, high - 0.35, 0.25, 3300, 1.05, 0.9, 20);
  },
};

/** What is left of a lamp somebody drove into, with a work light lashed to it. */
const stump: LampPost = {
  girth: 0.085,
  lean: 0.05,
  draw(w, look) {
    mast(w, 3.1, 0.085, 0.075, 0x8b9190);
    w.stream('detail').surface(Mat.rust, 0x6a4c3a, { wear: 1 }).cylinder(0, 3.1, 0, 3.14, 0.082, 0.06, 8, 'top');
    w.surface(Mat.rubber, 0x141516).tube([[0.03, 3.1, 0], [0.12, 3.24, 0.03], [0.2, 3.08, 0.05], [0.16, 2.7, 0.04]], 0.011, 5);
    w.surface(Mat.fabric, 0xc07a32, { wear: 0.6 }).cylinder(0, 2.52, 0, 2.6, 0.084, 0.084, 9, 'none').cylinder(0, 2.72, 0, 2.77, 0.083, 0.083, 9, 'none');
    w.prop('flood_light_wall', 0, 2.62, 0.1, { glow: look.state === 'dead' ? 0 : 1, mode: look.state === 'flicker' ? 2 : 1, seed: look.seed, wear: 0.9 });
    w.surface(Mat.rubber, 0x1a1c1d).tube([[0.05, 2.6, 0.08], [0.13, 1.7, 0.06], [0.11, 0.6, 0.13], [0.2, 0.02, 0.2]], 0.009, 4);
    if (look.state !== 'dead') downlight(w, 0, 2.62, 0.32, HALOGEN, 620, 1, { dir: [0, -0.8, 0.6], w: 0.25, shadow: 1, range: 12, mode: look.state === 'flicker' ? 4 : 1 });
  },
};

/** Bamboo pole with paper lanterns on a cord. */
const bamboo: LampPost = {
  girth: 0.05,
  lean: 0.05,
  draw(w, look) {
    const high = 3.9 + look.seed * 0.7;
    w.stream('core').surface(Mat.timber, 0x8f7f55, { wear: 0.7 });
    for (let y = 0, i = 0; y < high - 0.01; y += 0.45, i++) w.cylinder(0, y, 0, Math.min(high, y + 0.44), 0.048 - i * 0.002, 0.044 - i * 0.002, 7, 'top');
    w.stream('detail').surface(Mat.timber, 0x7a6c48, { wear: 0.8 }).tube([[0, high - 0.35, -0.12], [0, high - 0.3, 0.85]], 0.018, 5);
    const n = 2 + Math.floor(look.seed * 2.9);
    const color = pick([0xff6a3c, 0xffb45a, 0xffe0b0], (look.seed * 5.7) % 1);
    for (let i = 0; i < n; i++) w.prop(look.seed > 0.5 ? 'lantern_paper_long' : 'lantern_paper', 0, high - 0.78 - i * 0.5 - (look.seed > 0.5 ? i * 0.36 : 0), 0.7, { yaw: i, tint: color, glow: look.state === 'dead' ? 0 : 1, mode: look.state === 'flicker' ? 2 : 1, seed: look.seed, scale: 0.95 });
    if (look.state !== 'dead') w.light('point', 0, high - 0.9, 0.7, { color, power: 130, w: 0.35, shadow: 0.8, range: 10, mode: look.state === 'flicker' ? 4 : 1 });
  },
};

/** Height of the lower cross-arm of a utility pole. */
const ARM = 7.5;

/** Concrete pole with cross-arms and whatever lamp was clamped on last. */
const utility = (head: 'flat' | 'bell' | 'tube'): LampPost => ({
  hook: ARM + 0.27,
  girth: 0.14,
  lean: 0.022,
  draw(w, look) {
    const { seed } = look;
    w.stream('core').surface(Mat.concrete, pick([0x8a8883, 0x77756f, 0x96938b], seed), { wear: 0.8 }).cylinder(0, 0, 0, 8.6, 0.155, 0.1, 10, 'top');
    w.surface(Mat.galvanised, 0x8d9291, { wear: 0.9 });
    const arms = (seed * 9.1) % 1 < 0.6 ? [ARM, ARM + 0.65] : [ARM];
    for (const y of arms) {
      w.box(-0.85, y, 0.1, 0.85, y + 0.08, 0.18, '');
      for (const x of [-0.72, -0.3, 0.72]) w.cylinder(x, y + 0.08, 0.14, y + 0.16, 0.012, 0.012, 5, 'none');
    }
    w.surface(Mat.tile, 0xcfd2cf, { wear: 0.4 });
    for (const y of arms) for (const x of [-0.72, -0.3, 0.72]) w.cylinder(x, y + 0.14, 0.14, y + 0.19, 0.055, 0.045, 7, 'top').cylinder(x, y + 0.21, 0.14, y + 0.27, 0.045, 0.02, 7, 'top');
    w.stream('detail').surface(Mat.galvanised, 0x7d8180, { wear: 0.9 });
    // Steps start out of a child's reach.
    for (let i = 0; i < 9; i++) w.box(i % 2 ? -0.26 : 0.1, 2.3 + i * 0.45, -0.012, i % 2 ? -0.1 : 0.26, 2.324 + i * 0.45, 0.012, '');
    if (seed < 0.4) {
      w.stream('core').surface(Mat.metal, 0x8f9694, { wear: 0.7 }).cylinder(0.42, 6.15, 0, 6.95, 0.25, 0.25, 12, 'both').cylinder(0.42, 6.95, 0, 7.02, 0.27, 0.2, 12, 'top');
      w.stream('detail').box(0.1, 6.3, -0.04, 0.2, 6.36, 0.04, '').box(0.1, 6.75, -0.04, 0.2, 6.81, 0.04, '');
      for (const x of [0.33, 0.51]) w.surface(Mat.tile, 0xbfc4c0).cylinder(x, 7.02, 0, 7.16, 0.03, 0.02, 6, 'top');
    } else if (seed < 0.75) {
      // Slack cable coiled up for the next customer.
      w.surface(Mat.rubber, 0x141516, { wear: 0.5 });
      for (let i = 0; i < 3; i++) w.tube(Array.from({ length: 11 }, (_, j): V3 => [Math.sin(j * 0.6283) * (0.24 + i * 0.02), 5.9 + Math.cos(j * 0.6283) * (0.3 + i * 0.02), 0.14 + i * 0.02]), 0.012, 4);
    }
    if (seed > 0.3) w.surface(Mat.metal, 0x8f9694, { wear: 0.8 }).box(-0.17, 2.6, -0.32, 0.17, 3.1 + (seed > 0.7 ? 0.25 : 0), -0.13, '');
    w.surface(Mat.galvanised, 0x74797a, { wear: 0.9 }).tube([[-0.12, 0, -0.12], [-0.12, 3, -0.11], [-0.1, 6.9, -0.08]], 0.028, 6);
    const y = 4.7 + seed * 0.9;
    w.tube([[0, y - 0.22, 0.1], [0, y, 0.35], [0, y + 0.04, 0.78]], 0.018, 6);
    if (head === 'flat') flatHead(w, look, y, 0.72, 0.46, 1500, 0xa9adab, 0.1);
    else if (head === 'bell') enamel(w, look, 0, y + 0.05, 0.8, 1050, pick([0x2f3a36, 0x7a3a30, 0xb8b2a2], (seed * 3.3) % 1));
    else {
      // Two bare tubes under a tin roof; there are none that burn sodium.
      const color = look.color === SODIUM ? FLUORESCENT : look.color;
      w.surface(Mat.galvanised, 0x9ba09e, { wear: 0.9 }).box(-0.65, y + 0.02, 0.66, 0.65, y + 0.04, 0.94, '').box(-0.62, y - 0.03, 0.76, 0.62, y + 0.02, 0.84, 't');
      w.stream('core');
      lens(w, { ...look, color }, 0.62);
      for (const z of [0.72, 0.88]) w.tube([[-0.58, y - 0.03, z], [0.58, y - 0.03, z]], 0.016, 6);
      if (look.state !== 'dead') w.light('tube', 0, y - 0.06, 0.8, { color, power: nits(0.62) * 4.5, along: [1, 0, 0], w: 1.16, h: 0.08, shadow: 1, range: 13, mode: look.state === 'flicker' ? 4 : 1 });
      if (look.state !== 'dead') w.anchor('lamp', 0, y - 0.06, 0.8, 0.8, color);
    }
  },
});

const POSTS = {
  column: column(7.1, false),
  twin: column(6.3, true),
  highway: highway(5.9, 1.25),
  boom: highway(7.4, 2),
  timber: TIMBER_LAMP,
  bells: shade(4.5, false, 2),
  disc,
  halo,
  poleFlat: utility('flat'),
  poleBell: utility('bell'),
  poleTube: utility('tube'),
  globe: globes(1),
  globes: globes(3),
  lantern,
  lightColumn,
  flood,
  stump,
  bamboo,
} as const satisfies Record<string, LampPost>;

type Kind = keyof typeof POSTS;
const NAMES = Object.keys(POSTS) as Kind[];
/** Every lamp post; the tables below hold indices into it. */
export const LAMP_POSTS: readonly LampPost[] = NAMES.map((n) => POSTS[n]);

const of = (...names: Kind[]): number[] => names.map((n) => NAMES.indexOf(n));

/** Lamps found in each district and kind of street. */
export const LAMPS_IN: Record<StyleId, Record<Character, readonly number[]>> = {
  0: { living: of('poleFlat', 'poleBell', 'poleTube', 'highway', 'globe', 'bells'), market: of('poleBell', 'poleTube', 'bamboo', 'poleFlat', 'bells'), service: of('poleTube', 'poleFlat', 'stump', 'highway', 'poleBell'), wide: of('highway', 'boom', 'column', 'flood', 'poleFlat') },
  1: { living: of('poleBell', 'lantern', 'timber', 'poleTube', 'globe', 'bamboo'), market: of('bamboo', 'poleBell', 'lantern', 'poleTube', 'timber'), service: of('poleTube', 'poleBell', 'stump', 'timber', 'poleFlat'), wide: of('poleFlat', 'poleBell', 'highway', 'lantern') },
  2: { living: of('column', 'lightColumn', 'disc', 'twin', 'globes'), market: of('lightColumn', 'globes', 'disc', 'twin'), service: of('column', 'lightColumn', 'boom', 'highway'), wide: of('twin', 'column', 'boom', 'lightColumn') },
  3: { living: of('highway', 'bells', 'flood', 'poleTube', 'stump'), market: of('poleTube', 'bells', 'bamboo', 'highway'), service: of('highway', 'flood', 'stump', 'poleTube', 'bells'), wide: of('flood', 'highway', 'boom', 'column') },
  4: { living: of('timber', 'globe', 'lantern', 'bells', 'disc', 'bamboo'), market: of('bamboo', 'timber', 'lantern', 'bells'), service: of('timber', 'stump', 'bells', 'globe'), wide: of('disc', 'timber', 'globe', 'highway') },
  5: { living: of('halo', 'disc', 'globe', 'globes', 'lightColumn'), market: of('halo', 'globes', 'disc', 'globe'), service: of('disc', 'highway', 'lightColumn', 'bells'), wide: of('halo', 'twin', 'globes', 'boom', 'disc') },
};

/** Those of a dock where nobody lives. */
export const DOCK_LAMPS: Record<StyleId, readonly number[]> = {
  0: of('timber', 'highway', 'bells', 'boom'),
  1: of('timber', 'lantern', 'bells', 'highway'),
  2: of('column', 'boom', 'disc', 'highway'),
  3: of('flood', 'highway', 'bells', 'boom'),
  4: of('timber', 'disc', 'bells', 'globe'),
  5: of('disc', 'globe', 'twin', 'highway'),
};

const BANDS = [0xb9a03a, 0xa8a59a, 0x8a3a30] as const;

/** What the years have hung on a post, or left at its foot if `put` finds room for it. */
export function dress(w: MeshWriter, post: LampPost, seed: number, tidy: boolean, put: (f: Footing) => boolean): void {
  const r = (i: number) => (seed * (11.3 + i * 5.7) + i * 0.37) % 1;
  const g = post.girth;
  const half = Math.min(0.17, g * 0.95);
  if (!tidy) {
    if (r(0) < 0.6) w.decal(r(1) < 0.5 ? 'stickers' : 'flyers', -half, 1.25 + r(2) * 0.3, half, 1.25 + r(2) * 0.3 + half * 2.6, g * 1.02 + 0.004, { seed: r(1) });
    if (g > 0.07 && r(3) < 0.35) {
      const tint = pick(BANDS, r(4));
      w.stream('detail').surface(Mat.chippedPaint, tint, { wear: 1 });
      for (let i = 0; i < 3; i++) w.cylinder(0, 1.26 + i * 0.28, 0, 1.4 + i * 0.28, g + 0.012, g + 0.011, 10, 'none');
    }
  }
  const extra = r(5);
  const leave = (draw: (w: MeshWriter) => void): void => {
    if (put(footingOf(w, draw))) draw(w);
  };
  w.stream('detail');
  if (extra < 0.16) {
    // No parking.
    w.push().translate(0, 2.55, g + 0.02).rotate('x', Math.PI / 2);
    w.surface(Mat.metal, 0x9c2f28, { wear: 0.7 }).cylinder(0, 0, 0, 0.012, 0.24, 0.24, 16, 'both');
    w.surface(Mat.metal, 0x2f4f86, { wear: 0.7 }).cylinder(0, 0.012, 0, 0.015, 0.19, 0.19, 16, 'top');
    w.surface(Mat.metal, 0x9c2f28, { wear: 0.7 }).push().translate(0, 0.016, 0).rotate('y', 0.785).box(-0.19, 0, -0.022, 0.19, 0.003, 0.022, 'b').pop();
    w.pop();
  } else if (extra < 0.3) w.prop('cctv_small', 0, 3.3, g, { yaw: (r(6) - 0.5) * 1.6, seed: r(6), wear: 0.7 });
  else if (extra < 0.42 && !tidy) leave((o) => o.prop('trash_bag', 0.34, 0, -0.12, { yaw: r(6) * 6, seed: r(6), tint: r(6) < 0.4 ? 0x9fb4c0 : 0xffffff }).prop('trash_bag', 0.05, 0, -0.38, { yaw: r(7) * 6, scale: 0.8, seed: r(7) }));
  else if (extra < 0.54) leave((o) => o.prop('bicycle', 0.1, 0, -g - 0.24, { yaw: Math.PI / 2 + (r(6) - 0.5) * 0.3, seed: r(6), wear: 0.9, tint: pick(LACQUERS, r(7)) }));
  else if (extra < 0.64) {
    // Loudspeakers for typhoon warnings.
    for (const e of [-1, 1]) {
      w.push().translate(e * 0.06, 3.6, 0).rotate('z', e * -1.75).surface(Mat.metal, 0xa8a99c, { wear: 0.8 });
      w.cylinder(0, 0.05, 0, 0.18, 0.05, 0.06, 9, 'none').cylinder(0, 0.18, 0, 0.42, 0.06, 0.19, 12, 'none');
      w.surface(Mat.metal, 0x55564f, { wear: 0.8 }).cylinder(0, 0.22, 0, 0.3, 0.05, 0.075, 9, 'top').pop();
    }
  } else if (extra < 0.72) {
    w.surface(Mat.metal, pick([0x2f4f86, 0x2f5a45, 0xb8b4a6], r(6)), { wear: 0.7 }).box(0.02 + g, 2.5, -0.012, 0.62 + g, 2.68, 0.012, '');
    w.surface(Mat.metal, 0xd8d6cc, { wear: 0.5 }).box(0.08 + g, 2.55, -0.014, 0.5 + g, 2.575, 0.014, 'tblr').box(0.08 + g, 2.6, -0.014, 0.4 + g, 2.64, 0.014, 'tblr');
  }
}
