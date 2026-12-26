import { Mat, type MeshWriter } from '../../../../engine';
import type { Rect } from '../../plan';
import { type Landmark, landmarkAt } from '../common/landmarks';
import { louvres } from '../spire/solids';
import type { Bay, Part } from './halls';
import { dark, steel, zinc } from './look';

type Draw = (w: MeshWriter, f: Bay, o: Rect, z: number, r: (n: number) => number) => void;

/** Round hole of radius `r` in its steel plate, a rim round it. Leaves the frame in its middle. */
function hole(w: MeshWriter, f: Bay, { x0, y0, x1, y1 }: Rect, z: number): number {
  const r = Math.min(x1 - x0, y1 - y0, 1.24) / 2 - 0.06;
  steel(w, f.k).rect(x0, y0, x1, y1, z + 0.02);
  w.push().translate((x0 + x1) / 2, (y0 + y1) / 2, z + 0.02).rotate('x', Math.PI / 2);
  dark(w).cylinder(0, 0, 0, 0.01, r, r, 16, 'top');
  steel(w, f.k).cylinder(0, 0, 0, 0.14, r + 0.02, r + 0.03, 16, 'none').cylinder(0, 0.14, 0, 0.141, r + 0.03, r - 0.02, 16, 'none');
  w.pop().push().translate((x0 + x1) / 2, (y0 + y1) / 2, z + 0.06);
  return r;
}
const hub = (w: MeshWriter, r: number, out: number): void => void w.push().rotate('x', Math.PI / 2).cylinder(0, 0, 0, out, r, r * 0.8, 9, 'top').pop();

/** `n` blades that lean, each `from` to 1 of the radius, `wide` at the tip. */
function blades(w: MeshWriter, r: number, n: number, wide: number, lean: number, skip = -1): void {
  for (let i = 0; i < n; i++) {
    if (i === skip) continue;
    w.push().rotate('z', (i / n) * Math.PI * 2);
    const [a, b] = [wide * 0.3, wide / 2];
    w.quad([r * 0.12, -a, lean * 0.3], [r * 0.9, -b, lean], [r * 0.94, b, -lean], [r * 0.12, a, -lean * 0.3]);
    w.pop();
  }
}

/** Big wheels, which people remember. */
const WHEELS: readonly Draw[] = [
  // Two bars across.
  (w, f, o, z, r) => {
    const q = hole(w, f, o, z);
    zinc(w, 0.9).rotate('z', r(1) * 3);
    for (let j = 0; j < 2; j++) w.rotate('z', Math.PI / 2).box(-q * 0.92, -0.09, 0, q * 0.92, 0.09, 0.014, 'k');
    hub(w, 0.1, 0.05);
    w.pop();
  },
  // Six blades behind rings of wire.
  (w, f, o, z, r) => {
    const q = hole(w, f, o, z);
    w.push().rotate('z', r(1) * 3).surface(Mat.rust, 0x6d5245, { wear: 1 });
    blades(w, q, 6, q * 0.5, 0.03);
    w.pop();
    w.stream('detail').surface(Mat.galvanised, 0x8b8f8c, { wear: 0.9 });
    for (const s of [0.35, 0.65, 0.95]) w.tube(Array.from({ length: 15 }, (_, i) => [Math.cos((i / 14) * Math.PI * 2) * q * s, Math.sin((i / 14) * Math.PI * 2) * q * s, 0.12] as const), 0.008, 3);
    for (let i = 0; i < 4; i++) w.push().rotate('z', (i / 4) * Math.PI).box(-q, -0.007, 0.115, q, 0.007, 0.125, 'k').pop();
    w.stream('core').pop();
  },
  // Three like a ship's screw, brass under the soot.
  (w, f, o, z, r) => {
    const q = hole(w, f, o, z);
    w.push().rotate('z', r(1) * 3).surface(Mat.metal, 0x7d5f30, { wear: 1 });
    blades(w, q, 3, q * 1.05, 0.05);
    hub(w, 0.12, 0.09);
    w.pop().pop();
  },
  // A turbine of a dozen vanes.
  (w, f, o, z) => {
    const q = hole(w, f, o, z);
    w.surface(Mat.galvanised, 0x6f7371, { wear: 0.8 });
    blades(w, q, 13, q * 0.34, 0.04);
    dark(w);
    hub(w, q * 0.36, 0.1);
    w.pop();
  },
  // Spokes and a belt wheel, one blade long gone.
  (w, f, o, z, r) => {
    const q = hole(w, f, o, z);
    w.surface(Mat.chippedPaint, 0x7a3228, { wear: 1 }).rotate('z', r(1) * 3);
    blades(w, q, 5, q * 0.42, 0.03, 2);
    hub(w, 0.2, 0.05);
    w.rotate('z', 0.7).box(-q, -0.03, 0.1, q, 0.03, 0.13, 'k');
    w.pop();
  },
];

const plate = (w: MeshWriter, f: Bay, { x0, y0, x1, y1 }: Rect, z: number): MeshWriter => steel(w, f.k).rect(x0, y0, x1, y1, z + 0.02);

/** Everything else air leaves a works by. */
const VENTS: readonly Draw[] = [
  // Flaps that open by the draught, no two as far.
  (w, _, { x0, y0, x1, y1 }, z, r) => {
    dark(w).rect(x0, y0, x1, y1, z);
    const n = Math.max(3, Math.round((y1 - y0) / 0.2));
    for (let i = 0; i < n; i++) {
      const [y, t] = [y0 + ((y1 - y0) * (i + 1)) / n, 0.02 + 0.13 * r(10 + i) ** 2];
      zinc(w, 0.9).quad([x0, y - 0.19, z + t], [x1, y - 0.19, z + t], [x1, y, z + 0.03], [x0, y, z + 0.03]);
    }
  },
  // A hood that breathes downwards.
  (w, f, o, z, r) => {
    plate(w, f, o, z);
    const [m, a, y1] = [(o.x0 + o.x1) / 2, Math.min(0.42, (o.x1 - o.x0) / 2 - 0.05), o.y1 - 0.08];
    const [y0, out] = [Math.max(o.y0 + 0.05, y1 - 0.8), 0.34 + 0.12 * r(10)];
    zinc(w, 0.9).quad([m - a, y0, z + out], [m + a, y0, z + out], [m + a, y1 - 0.25, z + out], [m - a, y1 - 0.25, z + out]).quad([m - a, y1 - 0.25, z + out], [m + a, y1 - 0.25, z + out], [m + a, y1, z + 0.02], [m - a, y1, z + 0.02]);
    for (const s of [-1, 1]) {
      const c = [[m + s * a, y0, z + 0.02], [m + s * a, y0, z + out], [m + s * a, y1 - 0.25, z + out], [m + s * a, y1, z + 0.02]] as const;
      if (s > 0) w.quad(c[1], c[0], c[3], c[2]);
      else w.quad(c[0], c[1], c[2], c[3]);
    }
    dark(w).quad([m - a, y0, z + 0.02], [m + a, y0, z + 0.02], [m + a, y0, z + out], [m - a, y0, z + out]);
  },
  // Rows of holes in a plate, soot below them.
  (w, f, { x0, y0, x1, y1 }, z, r) => {
    plate(w, f, { x0, y0, x1, y1 }, z).decal('rust', x0, y0, x1, y1, z + 0.021, { seed: r(10) });
    dark(w);
    const [nx, ny] = [Math.max(2, Math.floor((x1 - x0) / 0.32)), Math.max(2, Math.floor((y1 - y0) / 0.32))];
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      w.push().translate(x0 + ((x1 - x0) * (i + 0.5)) / nx, y0 + ((y1 - y0) * (j + 0.5)) / ny, z + 0.024).rotate('x', Math.PI / 2).cylinder(0, 0, 0, 0.003, 0.12, 0.12, 8, 'top').pop();
    }
  },
  // Mesh in a frame that stands out, full of lint.
  (w, f, { x0, y0, x1, y1 }, z, r) => {
    dark(w).rect(x0, y0, x1, y1, z);
    const out = z + 0.2 + 0.1 * r(10);
    w.surface(Mat.grate, 0x2b2c29, { wear: 1 }).box(x0 + 0.05, y0 + 0.05, z, x1 - 0.05, y1 - 0.05, out - 0.02, 'k');
    steel(w, f.k);
    const n = Math.max(1, Math.round((x1 - x0) / 0.6));
    for (let i = 0; i <= n; i++) w.box(x0 + ((x1 - x0 - 0.05) * i) / n, y0, z, x0 + ((x1 - x0 - 0.05) * i) / n + 0.05, y1, out, 'k');
    for (const y of [y0, y1 - 0.05]) w.box(x0, y, z, x1, y + 0.05, out + 0.005, 'k');
  },
  // A round duct, turned down.
  (w, f, o, z, r) => {
    plate(w, f, o, z);
    const [m, y, q] = [(o.x0 + o.x1) / 2, (o.y0 + o.y1) / 2 + 0.1, Math.min(0.24, (o.x1 - o.x0) / 2 - 0.08)];
    zinc(w, 0.9).tube([[m, y, z + 0.02], [m, y, z + 0.28], [m, y - 0.08, z + 0.42], [m, y - 0.35 - 0.3 * r(10), z + 0.46]], q, 10);
    w.push().translate(m, y, z + 0.02).rotate('x', Math.PI / 2).cylinder(0, 0, 0, 0.03, q + 0.07, q + 0.07, 10, 'top').pop();
  },
  // Two small fans where one was meant to be.
  (w, f, o, z, r) => {
    plate(w, f, o, z);
    const [m, y, s] = [(o.x0 + o.x1) / 2, (o.y0 + o.y1) / 2, Math.min(0.9, (o.x1 - o.x0) / 1.3)];
    for (const q of [-1, 1]) w.prop('vent_fan_box', m + q * 0.02, y + q * 0.24 * s, z + 0.03, { seed: r(10 + q), wear: 0.9, scale: 0.8 * s });
  },
  // Upright fins beside the motor's box.
  (w, f, { x0, y0, x1, y1 }, z, r) => {
    dark(w).rect(x0, y0, x1, y1, z);
    const m = x0 + (x1 - x0) * 0.68;
    steel(w, f.k);
    for (let x = x0 + 0.05; x < m; x += 0.11) w.quad([x, y0, z + 0.02], [x + 0.09, y0, z + 0.13], [x + 0.09, y1, z + 0.13], [x, y1, z + 0.02]);
    w.surface(Mat.chippedPaint, [0x4c5a54, 0x6a5a30, 0x45505a][Math.floor(r(10) * 3)]!, { wear: 0.9 }).box(m, y0 + 0.06, z, x1, y1 - 0.1, z + 0.24, 'k');
    w.stream('detail').surface(Mat.rubber, 0x17191a).tube([[x1 - 0.1, y0 + 0.08, z + 0.1], [x1 - 0.08, y0 - 0.15, 0.03], [x1 + 0.1, y0 - 0.3, 0.02]], 0.014, 4).stream('core');
  },
  // Three slots, each under its own lid.
  (w, f, { x0, y0, x1, y1 }, z) => {
    plate(w, f, { x0, y0, x1, y1 }, z);
    const step = (y1 - y0) / 3;
    for (let i = 0; i < 3; i++) {
      const y = y0 + step * i;
      dark(w).rect(x0 + 0.08, y + step * 0.2, x1 - 0.08, y + step * 0.6, z + 0.024);
      zinc(w, 0.9).quad([x0 + 0.05, y + step * 0.45, z + 0.17], [x1 - 0.05, y + step * 0.45, z + 0.17], [x1 - 0.05, y + step * 0.78, z + 0.02], [x0 + 0.05, y + step * 0.78, z + 0.02]);
    }
  },
  // Plain louvres, close together.
  (w, _, { x0, y0, x1, y1 }, z) => {
    dark(w).rect(x0, y0, x1, y1, z);
    zinc(w, 0.9);
    louvres(w, x0, x1, y0, y1, z + 0.09, 0.1);
  },
];

/** Two of one kind of wheel are never seen at once. */
const WHEEL: Landmark = { name: 'wheel', kinds: WHEELS.length };
const VENT: Landmark = { name: 'vent', kinds: VENTS.length, apart: 60, slots: 4, always: true };

/** Whether the opening holds a big wheel: one on a building, a storey above the street. */
export function hasWheel({ c, shop }: Bay, o: Part): boolean {
  const { town, cell, level, wall } = c;
  return !shop.low && level === 2 && o.i === 0 && o.what !== 'door' && Math.min(o.x1 - o.x0, o.y1 - o.y0) > 0.85 && landmarkAt(town.grid, cell, WHEEL) >= 0 && [0, 1, 2, 3].find((e) => !town.has(town.neighbor(cell, e), level)) === wall.edge;
}

/** Air out of the building, in the opening `o` at depth z. */
export function extractor(w: MeshWriter, f: Bay, o: Part, z: number): void {
  const { town, cell, level, wall } = f.c;
  const r = (n: number) => f.own(230 + n + o.i * 20);
  const draw = hasWheel(f, o) ? WHEELS[landmarkAt(town.grid, cell, WHEEL)]! : VENTS[(landmarkAt(town.grid, cell, VENT, wall.edge) + level * 4 + o.i) % VENTS.length]!;
  draw(w, f, o, z, r);
}
