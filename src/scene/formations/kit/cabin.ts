import { Mat, type MeshWriter } from '../../../engine';
import { bulb, downlight, FLUORESCENT, TUNGSTEN } from '../../architecture/parts/common/lamps';
import type { Stage } from '../stage';
import { bar } from './shapes';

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
