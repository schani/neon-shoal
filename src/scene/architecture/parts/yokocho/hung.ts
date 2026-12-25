import { Mat, type MeshWriter } from '../../../../engine';
import type { WallCtx } from '../../context';
import { type Act, type Feature, lerp } from '../../plan';
import { bulb, clearSpan, doorLamp, FLUORESCENT, mixColor, TUNGSTEN, wire } from '../common';
import { type Lot, pick } from './house';
import type { Room } from './rooms';
import type { Light } from './rules';

/** Oiled paper: red, cream, amber; faded each in its own way. */
const PAPER = [0xc83c26, 0xe0b274, 0xd2452a, 0xead2a0, 0xb8543a] as const;
/** Every house buys its lanterns from one shop. */
const paperOf = (lot: Lot, r: number): number => mixColor(pick(PAPER, lot.rnd(86)), 0xa89878, 0.25 * r);

/** Lanterns on a wire along the beam between two storeys. */
export function lanterns(w: MeshWriter, c: WallCtx, { x0, x1, r }: Feature<Light>, lot: Lot): void {
  const z = 0.34 + 0.24 * r(100);
  const [lo, hi] = clearSpan(c, z + 0.2, 0.15);
  const [a, b, y] = [Math.max(lo, x0), Math.min(hi, x1), c.h - 0.2];
  if (b - a < 0.8 || c.opposite < 3.4 || c.rise > 0 || c.wall.walkOut) return;
  w.stream('detail').surface(Mat.wood, lot.timber, { wear: 0.8 });
  for (const x of [a, b]) w.box(x - 0.025, y - 0.02, 0, x + 0.025, y + 0.03, z + 0.03, 'k');
  lanternRow(w, a, b, y, z, r, lot, c.level < 8);
}

/** Lanterns of one shop on a wire from a to b, some burnt out, now and then all of them. */
export function lanternRow(w: MeshWriter, a: number, b: number, y: number, z: number, r: (salt: number) => number, lot: Lot, light: boolean): void {
  w.stream('detail').surface(Mat.rubber, 0x15171a);
  wire(w, [a, y, z], [b, y, z], 0.06, 0.007);
  const n = Math.max(2, Math.round((b - a) / (0.42 + 0.4 * r(101))));
  const long = r(102) < 0.3;
  const dark = r(103) < 0.16;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const out = dark || r(110 + i) < 0.12;
    w.prop(long ? 'lantern_paper_long' : 'lantern_paper', lerp([a, b], t), y - 0.24 * t * (1 - t), z, { tint: paperOf(lot, r(130 + i)), glow: out ? 0 : 0.75 + 0.35 * r(150 + i), yaw: 6 * r(170 + i), scale: 0.86 + 0.2 * r(104), wear: 0.6 });
  }
  if (!dark && light) bulb(w, (a + b) / 2, y - 0.35, z, paperOf(lot, 0), 26 * n, { w: 0.4, range: 5, shadow: 0.2 });
}

/** One big lantern on a bracket of its own: a bar on an upper floor. Concrete walls have any lamp that throws light. */
export function lamp(w: MeshWriter, c: WallCtx, o: Room, a: Act, lot: Lot): void {
  const { x0, x1, y1 } = a.at!;
  const [x, z] = [(x0 + x1) / 2, o.z + 0.3 + 0.12 * a.r(20)];
  if (lot.tower && a.r(25) < (c.building.aspects[c.wall.edge] === 'front' ? 0.4 : 0.85)) return doorLamp(w, x, y1 - 0.2, o.z, a.r(26), pick([TUNGSTEN, FLUORESCENT, 0xffb070], a.r(27)), c.level < 8 ? 70 : 0);
  w.stream('detail').surface(Mat.darkMetal, 0x1c1a18, { wear: 0.8 });
  w.tube([[x, y1 - 0.2, o.z], [x, y1 - 0.02, o.z + 0.1], [x, y1 - 0.02, z]], 0.014, 4);
  w.prop(a.r(21) < 0.5 ? 'lantern_paper_long' : 'lantern_paper', x, y1 - 0.03, z, { tint: paperOf(lot, a.r(22)), glow: 1, yaw: 6 * a.r(23), wear: 0.5 });
  if (c.level < 8) bulb(w, x, y1 - 0.4, z, a.r(24) < 0.4 ? paperOf(lot, 0) : TUNGSTEN, 55, { w: 0.3, range: 5, shadow: 0.2 });
}

/** The meters of everybody behind this wall, on one board. */
export function meters(w: MeshWriter, o: Room, a: Act): void {
  const { x0, x1, y0, y1 } = a.at!;
  w.stream('detail').prop('meter_row', (x0 + x1) / 2, (y0 + y1) / 2, o.z, { seed: a.r(20), wear: 0.6 + 0.4 * a.r(21), scale: 0.85 });
}
