import { Mat, type MeshWriter } from '../../../engine';
import { bulb, downlight, FLUORESCENT, TUNGSTEN } from '../../architecture/parts/common/lamps';
import { cableRun } from '../../architecture/parts/common/services';
import type { Stage } from '../stage';
import { bar, lathe, stain } from './shapes';

export interface CabinLook {
  /** Width along x, depth along z. */
  sx: number;
  sz: number;
  high?: number;
  paint: number;
  seed: number;
  /** Ribbon of glass round the front and sides, for keeping watch. */
  lookout?: boolean;
}

/** Steel site cabin on skids, door and window towards +z. */
export function cabin(s: Stage, { sx, sz, high = 2.45, paint, seed, lookout = false }: CabinLook): void {
  const { w } = s;
  const [x, z] = [sx / 2, sz / 2];
  const [y0, y1] = [0.16, 0.16 + high];
  w.stream('core').surface(Mat.container, paint, { wear: 0.8 }).box(-x, y0, -z, x, y1, z, 'tb');
  w.surface(Mat.chippedPaint, paint, { wear: 0.85 });
  for (const e of [-1, 1]) {
    for (const f of [-1, 1]) w.bevelBox(e * x - 0.07, y0, f * z - 0.07, e * x + 0.07, y1, f * z + 0.07, 0.012);
    for (const y of [y0, y1 - 0.14]) {
      w.box(-x, y, e > 0 ? z - 0.02 : -z - 0.05, x, y + 0.14, e > 0 ? z + 0.05 : -z + 0.02, 'lr');
      w.box(e > 0 ? x - 0.02 : -x - 0.05, y, -z, e > 0 ? x + 0.05 : -x + 0.02, y + 0.14, z, 'kf');
    }
    w.box(-x, 0, e * z * 0.7 - 0.07, x, y0, e * z * 0.7 + 0.07, 't');
  }
  w.surface(Mat.bitumen, 0x9a968c, { wear: 0.8 }).box(-x - 0.05, y1 - 0.02, -z - 0.05, x + 0.05, y1 + 0.02, z + 0.05, 'b');
  // Door with its frame, step and lamp.
  const d = x - 0.62;
  w.surface(Mat.chippedPaint, 0x7a7c74, { wear: 0.7 }).box(d - 0.42, y0 + 0.02, z, d + 0.42, y0 + 2.05, z + 0.055, 'kb');
  w.stream('detail').surface(Mat.steel, 0xffffff).box(d - 0.34, y0 + 0.95, z + 0.055, d - 0.3, y0 + 1.12, z + 0.12, 'k');
  w.surface(Mat.diamondPlate, 0x9a9a96, { wear: 0.8 }).box(d - 0.45, 0, z + 0.05, d + 0.45, y0, z + 0.38, 'k');
  w.prop('wall_lamp_caged', d, y0 + 2.12, z + 0.05, { glow: 1, scale: 0.8 });
  downlight(w, d, y0 + 2.12, z + 0.32, TUNGSTEN, 190, 1.25, { w: 0.12, shadow: 0.8 });
  const pane = (x0: number, x1: number, h0: number, h1: number) => {
    w.stream('core').surface(Mat.window, 0x4c4f4c, { glow: 0.3, seed, wear: 0.7 }).rect(x0, h0, x1, h1, 0, [0, 0, 1, 1]);
    w.stream('detail').surface(Mat.chippedPaint, 0x55584f, { wear: 0.8 });
    for (const [a, b, c, e] of [[x0 - 0.05, h0 - 0.05, x1 + 0.05, h0], [x0 - 0.05, h1, x1 + 0.05, h1 + 0.05], [x0 - 0.05, h0, x0, h1], [x1, h0, x1 + 0.05, h1]] as const) w.box(a, b, 0, c, e, 0.035, 'k');
  };
  const [h0, h1] = lookout ? [y0 + 0.95, y0 + 2.0] : [y0 + 1.05, y0 + 1.75];
  w.push().translate(0, 0, z + 0.008);
  pane(-x + 0.2, lookout ? d - 0.6 : Math.min(d - 0.6, -x + 1.2), h0, h1);
  w.pop();
  w.light('rect', (-x + d) / 2, (h0 + h1) / 2, z + 0.06, { color: FLUORESCENT, power: 210, w: lookout ? d + x - 0.8 : 1, h: h1 - h0 });
  if (lookout)
    for (const e of [-1, 1]) {
      w.push().rotate('y', (e * Math.PI) / 2).translate(0, 0, x + 0.008);
      pane(-z + 0.2, z - 0.2, h0, h1);
      w.pop();
    }
  w.prop('ac_unit_rusty', -x + 0.75, y1 - 0.45, -z - 0.03, { yaw: Math.PI, seed }).prop('antenna_tv', -x + 0.4, y1, -z + 0.35, { yaw: seed * 6, scale: 0.9 });
  w.push().rotate('y', Math.PI / 2).translate(0, 0, x + 0.03);
  w.decal('rust', -0.4, y0 + 0.2, 0, y1 - 0.12, 0, { seed }).decal('leak', 0.2, y0, z - 0.1, y1 - 0.1, 0, { seed });
  w.prop('electric_box', -z * 0.45, y0 + 1.2, 0, { seed }).pop();
  w.decal('leak', -x + 0.1, y0, -x + 0.9, h0 - 0.05, z + 0.02, { seed });
}

/** Halogen flood on a short stand, throwing light along local z. */
export function floodlight(s: Stage, x: number, y: number, z: number, turn: number, up: number, color: number, candela: number, angle = 0.62): void {
  const { w } = s;
  w.push().translate(x, y, z).rotate('y', turn);
  w.stream('detail').surface(Mat.galvanised, 0x9a988f, { wear: 0.8 });
  bar(w, [-0.22, 0, 0], [-0.22, 0.42, 0], 0.03, 0.05);
  bar(w, [0.22, 0, 0], [0.22, 0.42, 0], 0.03, 0.05);
  bar(w, [-0.24, 0.02, -0.18], [-0.24, 0.02, 0.18], 0.04);
  bar(w, [0.24, 0.02, -0.18], [0.24, 0.02, 0.18], 0.04);
  w.translate(0, 0.4, 0).rotate('x', -up);
  w.surface(Mat.darkMetal, 0x4a4a46, { wear: 0.7 }).bevelBox(-0.2, -0.14, -0.1, 0.2, 0.14, 0.05, 0.03);
  for (let i = -2; i <= 2; i++) w.box(i * 0.07 - 0.006, -0.11, -0.16, i * 0.07 + 0.006, 0.11, -0.1, 'f');
  w.stream('core').surface(Mat.neon, color, { glow: 0.85 }).rect(-0.17, -0.11, 0.17, 0.11, 0.052);
  w.light('spot', 0, 0, 0.08, { color, power: candela, dir: [0, 0, 1], angle, w: 0.32, range: 20, shadow: 1 });
  w.pop();
}

/** Lamp bulb in the open with its small socket, hanging `drop` metres. */
export function bareBulb(w: MeshWriter, x: number, y: number, z: number, drop: number, candela: number, color = TUNGSTEN): void {
  w.stream('detail').surface(Mat.rubber, 0x1b1b1a).tube([[x, y, z], [x, y - drop, z]], 0.008, 4);
  w.prop('bulb_bare', x, y - drop + 0.38, z, { glow: 1 });
  bulb(w, x, y - drop - 0.1, z, color, candela, { w: 0.1, shadow: 0.7 });
}

/** Large-format projector on a scaffold stand under a rain hood, aimed over local +z. */
export function projector(s: Stage, x: number, z: number, up: number, color: number, candela: number, seed: number): void {
  const { w } = s;
  w.push().translate(x, 0, z);
  w.stream('detail').surface(Mat.galvanised, 0x9a988f, { wear: 0.8 });
  for (const dx of [-0.36, 0.36]) {
    for (const dz of [-0.42, 0.42]) w.tube([[dx, 0, dz], [dx, 0.95, dz]], 0.024, 8);
    for (const y of [0.18, 0.9]) w.tube([[dx, y, -0.5], [dx, y, 0.5]], 0.024, 8);
    w.tube([[dx, 0.2, -0.4], [dx, 0.86, 0.4]], 0.02, 7);
  }
  for (const dz of [-0.42, 0.42]) for (const y of [0.24, 0.96]) w.tube([[-0.44, y, dz], [0.44, y, dz]], 0.024, 8);
  w.stream('core').surface(Mat.diamondPlate, 0x8f8f8a, { wear: 0.8 }).box(-0.4, 0.985, -0.5, 0.4, 1.0, 0.5, '');
  w.push().translate(0, 1.36, 0);
  lampHouse(s, up, color, candela);
  w.pop();
  w.prop(seed > 0.5 ? 'crate_metal' : 'crate_wood', 0.95, 0, -0.1, { yaw: 1.4 + seed, wear: 0.8 }).prop('generator', -1.05, 0, -0.15, { yaw: 0.3 * seed, wear: 0.7 });
  cableRun(w, [[-0.8, 0.12, -0.2], [-0.6, 0.02, -0.5], [-0.2, 0.02, -0.62], [0, 0.6, -0.55], [0, 1.2, -0.5]], 3, seed);
  stain(w, 'grime', 0, 0, 2.4, 1.8, 0.004, { seed });
  w.pop();
}

/** The same lamp house on a pole `high` metres over a roof that belongs to others. */
export function poleProjector(s: Stage, high: number, up: number, color: number, candela: number): void {
  const { w } = s;
  w.stream('core').surface(Mat.galvanised, 0xa3a199, { wear: 0.8 }).cylinder(0, 0, 0, high - 0.3, 0.07, 0.06, 10, 'top');
  w.stream('detail').cylinder(0, 0, 0, 0.03, 0.2, 0.2, 10, 'top');
  for (let i = 0; i < 3; i++) {
    const [c, d] = [Math.cos(i * 2.09 + 0.5), Math.sin(i * 2.09 + 0.5)];
    bar(w, [c * 0.06, high * 0.5, d * 0.06], [c * 0.75, 0.02, d * 0.75], 0.03);
  }
  for (let y = 0.6; y < high - 0.6; y += 0.32) w.tube([[-0.16, y, 0], [0.16, y, 0]], 0.012, 6);
  for (const e of [-0.34, 0.34]) bar(w, [0, high - 0.36, 0], [e, high, 0], 0.045);
  cableRun(w, [[0.02, high - 0.1, -0.45], [0.05, high - 0.7, -0.2], [0.07, high * 0.4, -0.08], [0.08, 0.05, -0.1]], 2, high);
  w.push().translate(0, high, 0);
  lampHouse(s, up, color, candela);
  w.pop();
}

/** Housing, lens and hood of a projector tilted `up` from local +z. */
function lampHouse(s: Stage, up: number, color: number, candela: number): void {
  const { w } = s;
  w.push().rotate('x', -up);
  w.stream('core').surface(Mat.darkMetal, 0x4a4b49, { wear: 0.6 }).bevelBox(-0.31, -0.24, -0.5, 0.31, 0.24, 0.42, 0.04);
  w.stream('detail').surface(Mat.steel, 0x9a988f, { wear: 0.7 });
  for (let i = 0; i < 9; i++) w.box(0.31, -0.16, -0.42 + i * 0.05, 0.322, 0.16, -0.4 + i * 0.05, 'l').box(-0.322, -0.16, -0.42 + i * 0.05, -0.31, 0.16, -0.4 + i * 0.05, 'r');
  w.push().translate(0.05, 0, 0.4).rotate('x', Math.PI / 2);
  w.surface(Mat.darkMetal, 0x2c2c2b);
  lathe(w, 0, 0, 0, [[0.17, 0], [0.17, 0.12], [0.145, 0.14], [0.145, 0.34], [0.165, 0.36], [0.165, 0.42], [0.13, 0.42], [0.12, 0.3]], 16);
  w.stream('core').surface(Mat.neon, 0xd6ecf0, { glow: 0.8 });
  lathe(w, 0, 0, 0, [[0.122, 0.33], [0.07, 0.365], [0.004, 0.375]], 14);
  w.pop();
  w.light('spot', 0.05, 0, 0.9, { color, power: candela, dir: [0, 0, 1], angle: 0.24, w: 0.2, range: 26, shadow: 1 });
  // Hood of folded sheet and a red light that says it is running.
  w.stream('core').surface(Mat.galvanised, 0x8b8880, { wear: 0.8 }).box(-0.38, 0.3, -0.56, 0.38, 0.315, 0.86, '');
  w.stream('detail').surface(Mat.neon, 0xff3a24, { glow: 0.35 }).box(0.2, 0.05, -0.505, 0.23, 0.08, -0.5, 'k');
  w.pop();
}
