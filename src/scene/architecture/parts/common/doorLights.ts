import { Mat, type MeshWriter, type PropName } from '../../../../engine';
import type { StyleId } from '../../../../model';
import type { RoomCtx } from '../../context';
import { AQUA_TUBE, downlight, FLUORESCENT, HALOGEN, LED, MERCURY, NEUTRAL, nits, ROSE_TUBE, SODIUM, tubeLight, TUNGSTEN } from './lamps';
import { enamel, globe, type LampLook, lens } from './lampPosts';
import { perDistrict, spread } from './spread';

type Look = LampLook & { candela: number };

/** Drawn on a wall, the origin in the middle of the lamp, z outwards. */
interface DoorLight {
  colors: readonly number[];
  draw(w: MeshWriter, look: Look): void;
}

const mode = (l: Look): 1 | 2 => (l.state === 'flicker' ? 2 : 1);
/** Whether it throws light; high up a lamp only glows. */
const shines = (l: Look): boolean => l.state !== 'dead' && l.candela > 0;

function down(w: MeshWriter, l: Look, y: number, z: number, angle = 1.2): void {
  if (shines(l)) downlight(w, 0, y, z, l.color, l.candela, angle, { shadow: 0.5, range: 7, mode: mode(l) });
}
function round(w: MeshWriter, l: Look, y: number, z: number, share = 0.6): void {
  if (shines(l)) w.light('point', 0, y, z, { color: l.color, power: l.candela * share, w: 0.18, shadow: 0.5, range: 7, mode: mode(l) });
}

const scanned = (name: PropName, color: number, y: number, z: number, scale = 1): DoorLight => ({
  colors: [color],
  draw(w, l) {
    w.prop(name, 0, 0, 0, { glow: l.state === 'dead' ? 0 : 1, mode: mode(l), scale, seed: l.seed, wear: 0.5 + 0.5 * l.seed });
    down(w, l, y, z);
  },
});

const zinc = (w: MeshWriter): MeshWriter => w.stream('detail').surface(Mat.galvanised, 0x8d9291, { wear: 0.9 });
const dark = (w: MeshWriter, seed: number): MeshWriter => w.stream('detail').surface(Mat.darkMetal, seed < 0.6 ? 0x2c2f30 : 0x55594f, { wear: 0.8 });

/** Conduit up the wall to wherever the power comes from. */
const feed = (w: MeshWriter, y: number, high = 0.5): MeshWriter => zinc(w).box(-0.011, y, 0, 0.011, y + high, 0.022, '');

const LIGHTS = {
  cage: scanned('wall_lamp_bulkhead', HALOGEN, -0.05, 0.16),
  jar: scanned('wall_lamp_caged', TUNGSTEN, -0.1, 0.18),
  jars: scanned('wall_lamp_caged_triple', TUNGSTEN, -0.1, 0.25, 0.8),
  shade: scanned('wall_lamp_shade', TUNGSTEN, -0.12, 0.2),
  yard: scanned('security_light', MERCURY, -0.2, 0.3, 0.8),
  flood: {
    colors: [HALOGEN],
    draw(w, l) {
      w.prop('flood_light_wall', 0, 0, 0, { glow: l.state === 'dead' ? 0 : 1, mode: mode(l), seed: l.seed, wear: 0.9 });
      w.stream('detail').surface(Mat.rubber, 0x17191a).tube([[0.05, 0.02, 0.05], [0.16, 0.1, 0.03], [0.3, 0.02, 0.012], [0.46, 0.13, 0.012]], 0.007, 4);
      if (shines(l)) downlight(w, 0, 0, 0.3, l.color, l.candela * 1.6, 1, { dir: [0, -0.85, 0.5], shadow: 0.6, range: 8, mode: mode(l) });
    },
  },
  /** Bare bulb hung from a bent pipe. */
  bulb: {
    colors: [TUNGSTEN],
    draw(w, l) {
      zinc(w).tube([[0, 0.1, 0], [0, 0.34, 0.03], [0, 0.42, 0.16], [0, 0.42, 0.34]], 0.011, 5);
      w.prop('bulb_bare', 0, 0.42, 0.33, { glow: l.state === 'dead' ? 0 : 1, mode: mode(l), seed: l.seed });
      round(w, l, 0.02, 0.33);
    },
  },
  paper: {
    colors: [0xff9a5a, 0xffc48a],
    draw(w, l) {
      dark(w, 0).tube([[0, 0.3, 0], [0, 0.42, 0.12], [0, 0.4, 0.32]], 0.009, 4);
      w.prop('lantern_paper', 0, 0.4, 0.3, { glow: l.state === 'dead' ? 0 : 1, mode: mode(l), seed: l.seed, tint: l.color, scale: 0.85, wear: 0.7 });
      round(w, l, 0.15, 0.3);
    },
  },
  /** Enamel bell on a swan neck. */
  swan: {
    colors: [TUNGSTEN, HALOGEN, MERCURY, SODIUM],
    draw(w, l) {
      const out = 0.38 + 0.2 * l.seed;
      zinc(w).tube([[0, 0.02, 0], [0, 0.26, out * 0.12], [0, 0.35, out * 0.5], [0, 0.29, out * 0.9], [0, 0.16, out]], 0.013, 5);
      w.push().rotate('x', Math.PI / 2).cylinder(0, 0, -0.02, 0.025, 0.05, 0.05, 9, 'top').pop();
      enamel(w, l, 0, 0.17, out, l.candela, [0x2f3a36, 0x6a2f29, 0x33485a, 0xb8b2a2][Math.floor(l.seed * 3.99)]);
    },
  },
  /** Bare tube on a tin batten, or two of them. */
  batten: {
    colors: [FLUORESCENT, LED, MERCURY],
    draw(w, l) {
      const half = l.seed < 0.5 ? 0.31 : 0.46;
      zinc(w).box(-half, -0.035, 0, half, 0.035, 0.045, 'k');
      feed(w, 0.035);
      for (const y of l.seed > 0.75 ? [-0.022, 0.022] : [0]) {
        w.surface(Mat.plastic, 0xc8c6bb, { wear: 0.8 }).box(-half + 0.01, y - 0.015, 0.045, -half + 0.035, y + 0.015, 0.085, 'k').box(half - 0.035, y - 0.015, 0.045, half - 0.01, y + 0.015, 0.085, 'k');
        lens(w, y > 0 ? { ...l, state: 'dead' } : l, 0.55);
        w.tube([[-half + 0.03, y, 0.07], [half - 0.03, y, 0.07]], 0.013, 6);
      }
      if (shines(l)) tubeLight(w, [-half, 0, 0.12], [half, 0, 0.12], l.color, 0.55, 0.04 * (l.candela / 60), { shadow: 0.5, range: 7, mode: mode(l) });
    },
  },
  globe: {
    colors: [TUNGSTEN, NEUTRAL, HALOGEN],
    draw(w, l) {
      const [r, z] = [0.09 + 0.05 * l.seed, 0.2];
      dark(w, l.seed).box(-0.05, -0.09, 0, 0.05, 0.07, 0.018, 'k').tube([[0, -0.05, 0.01], [0, -0.07, z * 0.6], [0, -0.02, z]], 0.012, 5).cylinder(0, -0.03, z, 0.02, 0.035, 0.05, 8, 'none');
      globe(w, l, 0, r + 0.01, z, r);
      round(w, l, r, z + 0.02);
    },
  },
  /** Round bulkhead, its upper half under a lid. */
  eyelid: {
    colors: [MERCURY, SODIUM, NEUTRAL, LED],
    draw(w, l) {
      const r = 0.115 + 0.03 * l.seed;
      feed(w, r * 0.8);
      w.push().rotate('x', Math.PI / 2);
      dark(w, l.seed).cylinder(0, 0, 0, 0.055, r, r, 16, 'none');
      lens(w, l, 0.42);
      w.cylinder(0, 0.055, 0, 0.09, r * 0.93, r * 0.72, 16, 'none').cylinder(0, 0.09, 0, 0.1, r * 0.72, 0.03, 14, 'top');
      w.pop();
      dark(w, l.seed);
      const at = (i: number, reach: number, z: number) => [Math.cos((i / 8) * Math.PI) * reach, Math.sin((i / 8) * Math.PI) * reach, z] as const;
      for (let i = 0; i < 8; i++) w.quad(at(i, r + 0.004, 0.13), at(i, r + 0.004, 0.02), at(i + 1, r + 0.004, 0.02), at(i + 1, r + 0.004, 0.13)).quad(at(i, r - 0.002, 0.02), at(i, r - 0.002, 0.13), at(i + 1, r - 0.002, 0.13), at(i + 1, r - 0.002, 0.02));
      down(w, l, -0.06, 0.13, 1.3);
    },
  },
  /** Short cylinder that washes the wall above and below. */
  updown: {
    colors: [LED, NEUTRAL, HALOGEN],
    draw(w, l) {
      const [r, h] = [0.045, 0.11 + 0.08 * l.seed];
      w.stream('detail').surface(Mat.metal, l.seed < 0.5 ? 0x24272a : 0xa9a59b, { wear: 0.4 }).cylinder(0, -h, 0.1, h, r, r, 12, 'none').box(-0.02, -0.03, 0, 0.02, 0.03, 0.06, '');
      lens(w, l, 0.8);
      w.cylinder(0, h - 0.02, 0.1, h - 0.012, r * 0.95, r * 0.95, 10, 'top').push().translate(0, -h + 0.02, 0.1).rotate('x', Math.PI).cylinder(0, -0.008, 0, 0, r * 0.95, r * 0.95, 10, 'top').pop();
      if (l.state === 'dead') return;
      down(w, l, -h - 0.02, 0.1, 0.75);
      w.emit(0, h + 0.25, 0.14, l.color, 0.4);
    },
  },
  /** Strip of light under a steel lip as wide as the door. */
  slot: {
    colors: [LED, NEUTRAL],
    draw(w, l) {
      const half = 0.4 + 0.15 * l.seed;
      w.stream('detail').surface(Mat.steel, l.seed < 0.5 ? 0x54595c : 0x9da2a5, { wear: 0.4 }).box(-half, 0, 0, half, 0.03, 0.24, '').box(-half, -0.03, 0.22, half, 0, 0.24, 't');
      lens(w, l, 0.6);
      w.box(-half + 0.04, -0.012, 0.03, half - 0.04, 0, 0.06, 'kt');
      if (shines(l)) tubeLight(w, [-half, -0.03, 0.07], [half, -0.03, 0.07], l.color, 0.6, 0.03 * (l.candela / 60), { shadow: 0.5, range: 7, mode: mode(l) });
    },
  },
  /** Neon hoop round a chromed dish. */
  ring: {
    colors: [ROSE_TUBE, AQUA_TUBE, 0xffb45a],
    draw(w, l) {
      const r = 0.13 + 0.06 * l.seed;
      w.push().rotate('x', Math.PI / 2).stream('detail').surface(Mat.chrome, 0xb9b6ae, { wear: 0.6 }).cylinder(0, 0, 0, 0.05, r * 1.25, r * 0.8, 18, 'top');
      lens(w, l, 0.42);
      w.tube(Array.from({ length: 17 }, (_, i) => [Math.cos((i / 16) * 6.2832) * r, 0.075, Math.sin((i / 16) * 6.2832) * r] as const), 0.011, 5).pop();
      round(w, l, 0, 0.2, 0.5);
    },
  },
  /** Opal box with the number of the house. */
  number: {
    colors: [NEUTRAL, TUNGSTEN, FLUORESCENT],
    draw(w, l) {
      const [a, b, z] = [0.17, 0.11, 0.08];
      dark(w, l.seed).box(-a - 0.012, b, 0, a + 0.012, b + 0.015, z + 0.02, '').box(-a - 0.012, -b - 0.012, 0, a + 0.012, -b, z + 0.006, '');
      lens(w, l, 0.3);
      w.box(-a, -b, 0, a, b, z, 'ktb');
      w.surface(Mat.plastic, 0x17181a, { wear: 0.4 });
      const n = 1 + Math.floor(l.seed * 98);
      for (const [i, d] of [...String(n)].entries()) digit(w, Number(d), (i - (String(n).length - 1) / 2) * 0.12, z + 0.002);
      if (shines(l)) w.light('rect', 0, 0, z + 0.03, { color: l.color, power: nits(0.3) * (l.candela / 60), w: 2 * a, h: 2 * b, range: 6, mode: mode(l) });
    },
  },
} as const satisfies Record<string, DoorLight>;

/** Strokes of the ten digits: top, upper left, upper right, middle, lower left, lower right, bottom. */
const STROKES = [0b1110111, 0b0010010, 0b1011101, 0b1011011, 0b0111010, 0b1101011, 0b1101111, 0b1010010, 0b1111111, 0b1111011] as const;

function digit(w: MeshWriter, d: number, x: number, z: number): void {
  const [a, h, t] = [0.032, 0.062, 0.007];
  const bars = [[-a, h, a, h], [-a, 0, -a, h], [a, 0, a, h], [-a, 0, a, 0], [-a, -h, -a, 0], [a, -h, a, 0], [-a, -h, a, -h]] as const;
  for (const [i, [x0, y0, x1, y1]] of bars.entries()) if (STROKES[d]! & (64 >> i)) w.rect(x + x0 - t, y0 - t, x + x1 + t, y1 + t, z);
}

type Kind = keyof typeof LIGHTS;
const IN: Record<StyleId, readonly Kind[]> = {
  0: ['cage', 'jar', 'batten', 'bulb', 'swan', 'shade', 'eyelid', 'number', 'flood', 'globe'],
  1: ['shade', 'paper', 'bulb', 'globe', 'jar', 'number', 'swan', 'batten', 'eyelid'],
  2: ['slot', 'updown', 'eyelid', 'number', 'cage', 'globe', 'batten', 'flood'],
  3: ['yard', 'jar', 'jars', 'cage', 'swan', 'batten', 'eyelid', 'flood', 'bulb'],
  4: ['bulb', 'jar', 'globe', 'shade', 'paper', 'swan', 'eyelid', 'batten'],
  5: ['ring', 'globe', 'updown', 'number', 'eyelid', 'slot', 'shade', 'batten'],
};

/** The lamp over the doors of each cell as an index into the district's list; like ones keep their distance. */
export const doorLightsOf = perDistrict((grid, style) => spread(grid.centers, () => IN[style].map((_, i) => i), 870, 30));

/** Whichever lamp somebody screwed over the door at (x, y) on a wall at z; r in 0..1 tells one from the next, `nth` asks for another kind. */
export function doorLight(w: MeshWriter, c: Pick<RoomCtx, 'town' | 'style' | 'cell' | 'level'>, x: number, y: number, z: number, r: number, candela = 80, nth = 0): void {
  const kinds = IN[c.style];
  const { colors, draw } = LIGHTS[kinds[(doorLightsOf(c.town.grid, c.style)[c.cell]! + c.level - 1 + nth) % kinds.length]!] as DoorLight;
  const s = (r * 7.31 + 0.17) % 1;
  w.push().translate(x, y, z);
  draw(w, { seed: r, state: s < (c.level === 1 ? 0.05 : 0.15) ? 'dead' : s < 0.26 ? 'flicker' : 'lit', color: colors[Math.floor(((r * 3.7) % 1) * colors.length)]!, candela });
  w.pop();
}
