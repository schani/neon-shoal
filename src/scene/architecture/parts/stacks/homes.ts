import { Mat, type MeshWriter } from '../../../../engine';
import type { WallCtx } from '../../context';
import { type Act, closed, did, frameOf, litness, lerp, type Opening, pierced, type Rect, window as glass } from '../../plan';
import { at, batten, cloth, eyebrow, face, FLUORESCENT, FRAMES, glazing, holedWall, laundry, mixColor, sill, TUNGSTEN } from '../common';
import { type Block, PAINTS, worn } from './building';
import type { Kind } from './rules';

export type Home = Opening<Kind>;
export const DUST = 0x8a867c;
export const SHEETS = [Mat.rustCorrugated, Mat.galvanised, Mat.corrugated] as const;
export const STEEL = [0x6f6a5e, 0x59615c, 0x7f7a6c, 0x4d4f4e, 0x5d5148] as const;
/** Tarpaulin and awning canvas, some summers old. */
export const TARPS = [0x2f5f94, 0x6f6a4c, 0xa04a34, 0x2f7a68, 0x7a4a62, 0xb88a3c, 0x4f86a0, 0x5f7a48] as const;
export const pick = <T>(list: readonly T[], r: number): T => list[Math.min(list.length - 1, Math.floor(r * list.length))]!;

/** Paint of the house, or what a tenant had left over. */
export const ownPaint = (f: Block, r: (k: number) => number): number => (r(60) < 0.35 ? f.paint : pick(PAINTS, r(61)));

/** How the glass of an opening looks tonight. */
export const lookOf = (o: Home, f: Block) => ({ frame: frameOf(o, pick(FRAMES, f.rnd(53))), seed: litness(o), wear: 0.35 + 0.6 * o.tenant.neglect });

/** Tubes come from the market: cold, green, or the colour of tea. */
const TUBES = [FLUORESCENT, 0xd6f0e4, TUNGSTEN, 0xffd2a0, 0xe4ecff] as const;
/** Tube over whatever a household does out of doors. */
export function tubeAt(w: MeshWriter, c: WallCtx, x: number, y: number, z: number, length: number, r: number): void {
  batten(w, x, y, z, length, { color: pick(TUBES, r), glow: 0.7, light: c.level < 10 });
}
/** Tube close to a wall, under a bent sheet that throws its light down and away. */
export function shadedTube(w: MeshWriter, c: WallCtx, x: number, y: number, z: number, length: number, r: number): void {
  const [l, color] = [length / 2, pick(TUBES, r)];
  batten(w, x, y, z, length, { color, glow: 0.6, light: false });
  w.stream('detail').surface(Mat.galvanised, 0x8d8a80, { wear: 0.8 }).box(x - l - 0.05, y, z - 0.08, x + l + 0.05, y + 0.012, z + 0.09);
  w.quad([x - l - 0.05, y - 0.1, z - 0.08], [x + l + 0.05, y - 0.1, z - 0.08], [x + l + 0.05, y, z - 0.05], [x - l - 0.05, y, z - 0.05]);
  if (c.level < 10) face(w, x - l, y - 0.15, x + l, y - 0.03, z, color, 0.5, 0.6, { dir: [0, -1, 0.5], shadow: 0.5 });
}
/** Whether this household has its lamps on for most of the night. */
export const awake = (o: Home): boolean => litness(o) > 0.64;

/** Board or sheet over a hole, as whoever closed it had it lying around. */
export const boards = (r: number) => ({ mat: pick([Mat.plywood, Mat.galvanised, Mat.rustCorrugated, Mat.corrugated], r), color: 0x9a9486, wear: 0.8 });

/** A window as its tenants left it. */
export function home(w: MeshWriter, c: WallCtx, o: Home, f: Block): void {
  const frame = pick(FRAMES, f.rnd(53));
  const under = f.rnd(9) < 0.75 ? f.slab : undefined;
  const over = f.eyebrows && !did(o, 'hood') && !did(o, 'boxed') ? f.slab : undefined;
  const brick = did(o, 'bricked');
  const board = did(o, 'boarded');
  const filled = did(o, 'filled');
  const fan = did(o, 'fan');
  if (brick || board) {
    closed(w, o, brick ? (brick.r(100) < 0.5 ? { mat: Mat.brick, color: 0xb9ab9c, wear: 0.7 } : f.patch) : boards(board!.r(100)));
    if (board && board.r(101) < 0.4 && o.x1 - o.x0 > 0.7) w.prop('vent_fan', lerp([o.x0 + 0.35, o.x1 - 0.35], board.r(102)), o.y1 - 0.4, o.z - 0.02, { seed: board.r(103), wear: 0.9, scale: 0.8 + 0.3 * board.r(104) });
    if (under && !o.on.d) sill(w, o, o.z, under, o.r(35));
    return;
  }
  const wide = o.x1 - o.x0;
  if (filled && o.y1 - o.y0 > 0.9 && wide > 0.65) {
    // Walled in around whatever the bathroom behind it needed.
    const [a, b] = [0.34 + 0.24 * filled.r(100), 0.42 + 0.4 * filled.r(101)];
    const x = lerp([o.x0 + 0.06, o.x1 - 0.06 - a], filled.r(102));
    const y = lerp([(o.y0 + o.y1) / 2 - 0.1, o.y1 - 0.08 - b], filled.r(103));
    const hole = { x0: x, x1: x + a, y0: y, y1: y + b };
    const skin = filled.r(104) < 0.3 ? { mat: Mat.brick, color: 0xb9ab9c, wear: 0.8 } : f.patch;
    w.stream('core').surface(skin.mat, skin.color, worn(skin));
    holedWall(w, o.x0, o.y0, o.x1, o.y1, [hole], 0.1, o.z - 0.03 - 0.03 * filled.r(105));
    glazing(w, hole, o.z - 0.13, { ...lookOf(o, f), mat: Mat.glassFrosted });
    return;
  }
  const look = { frame, sill: under, hood: over, hoodReach: 0.18 + 0.26 * f.rnd(54), rows: f.rnd(55) < 0.4 ? 2 : 1, cols: wide > 1.45 ? 2 + Math.round(f.rnd(56)) : 1, mat: did(o, 'film') ? Mat.glassFrosted : undefined };
  if (fan && o.y1 - o.y0 > 0.95 && wide > 0.6) {
    const y = o.y1 - 0.42 - 0.2 * fan.r(100);
    const z = o.z - o.reveal + 0.07;
    glass(w, c, { ...o, y1: y }, { ...look, hood: undefined });
    w.stream('core').surface(Mat.plywood, 0x8f8a7c, { wear: 0.8 }).rect(o.x0, y, o.x1, o.y1, z);
    w.prop('vent_fan_box', o.x0 + 0.3 + fan.r(101) * Math.max(0, wide - 0.6), (y + o.y1) / 2, z, { seed: fan.r(102), wear: 0.8, scale: 0.9 });
    if (over && !o.on.u) eyebrow(w, o.x0 - 0.12, o.x1 + 0.12, o.y1 + 0.1, look.hoodReach, over, o.z);
  } else glass(w, c, o, look);
}

/** Lights over two or three floors of one opening, with panels where the slabs pass. */
export function through(w: MeshWriter, c: WallCtx, o: Home, f: Block): void {
  const n = Math.max(1, Math.round((o.x1 - o.x0) / (0.7 + 0.5 * f.rnd(57))));
  const bars = { frame: pick(FRAMES, f.rnd(53)), cols: n, rows: 2, sill: f.slab };
  const [y0, y1] = [Math.max(o.y0, o.on.d ? 0.42 : 0), Math.min(o.y1, o.on.u ? c.h - 0.34 : 9)];
  w.stream('core').surface(f.patch.mat, f.patch.color, worn(f.patch));
  pierced(w, o, [{ ...o, y0, y1 }], o.z - o.reveal + 0.04);
  glass(w, c, { ...o, y0, y1 }, bars);
}

/** Glazed box of sheet metal pushed out through a window: a kitchen gained. */
export function boxed(w: MeshWriter, c: WallCtx, o: Home, a: Act, f: Block): void {
  const reach = lerp([0.32, a.reach], a.r(20));
  const h: Rect = { x0: o.x0 - 0.05 - 0.12 * a.r(21), x1: o.x1 + 0.05 + 0.12 * a.r(22), y0: o.y0 - 0.08 - 0.12 * a.r(23), y1: Math.min(c.h - 0.3, o.y1 + 0.05 + 0.12 * a.r(24)) };
  const y = h.y0 + 0.3 + 0.36 * a.r(25);
  const mat = pick(SHEETS, a.r(26));
  w.push().translate(0, 0, o.z);
  w.stream('core').surface(mat, mat === Mat.corrugated ? mixColor(ownPaint(f, a.r), DUST, 0.1 + 0.4 * a.r(27)) : 0xa7a294, { wear: 0.85 });
  w.box(h.x0, h.y0, 0, h.x1, y, reach, 'kt').box(h.x0, h.y1 - 0.12, 0, h.x1, h.y1, reach, 'ktb');
  const [p, q] = [h.x0 - 0.06, h.x1 + 0.06];
  w.quad([p, h.y1, reach + 0.1], [q, h.y1, reach + 0.1], [q, h.y1 + 0.14, 0], [p, h.y1 + 0.14, 0]).rect(p, h.y1 - 0.02, q, h.y1, reach + 0.1);
  panes(w, h.x0, h.x1, y, h.y1 - 0.12, reach, lookOf(o, f));
  w.stream('detail').surface(Mat.rust, 0xffffff, { wear: 0.8 });
  for (const x of [h.x0 + 0.1, h.x1 - 0.1]) w.tube([[x, h.y0 - reach * 0.8, 0], [x, h.y0, reach * 0.85]], 0.013, 4);
  w.pop();
}

/** Glass on the front and both flanks of something `reach` deep. */
export function panes(w: MeshWriter, x0: number, x1: number, y0: number, y1: number, reach: number, look: { frame: number; seed: number; wear: number }, open = { l: false, r: false }): void {
  glazing(w, { x0, x1, y0, y1 }, reach - 0.01, look);
  if (!open.l) w.quad([x0 + 0.01, y0, 0], [x0 + 0.01, y0, reach - 0.01], [x0 + 0.01, y1, reach - 0.01], [x0 + 0.01, y1, 0], [0, 0, 1, 1]);
  if (!open.r) w.quad([x1 - 0.01, y0, reach - 0.01], [x1 - 0.01, y0, 0], [x1 - 0.01, y1, 0], [x1 - 0.01, y1, reach - 0.01], [0, 0, 1, 1]);
}

/** Bamboo stuck straight out over the street with a week's washing on it. */
export function poles(w: MeshWriter, o: Home, a: Act): void {
  const y = o.y0 + 0.25 + 0.4 * a.r(20);
  for (let i = 0, n = a.r(21) < 0.6 ? 2 : 1; i < n; i++) {
    const [x, long] = [lerp([o.x0 + 0.1, o.x1 - 0.1], n > 1 ? i * 0.7 + 0.3 * a.r(22 + i) : a.r(22)), 1.15 + 0.7 * a.r(24 + i)];
    w.stream('detail').surface(Mat.timber, 0x9a8656, { wear: 0.6 }).tube([[x, y - 0.06, o.z - 0.1], [x, y + 0.04 + 0.16 * a.r(26 + i), o.z + long]], 0.017, 5);
    w.surface(Mat.rust, 0xffffff).box(x - 0.03, y - 0.09, o.z, x + 0.03, y - 0.03, o.z + 0.12, 'k');
    at(w, x, y + 0.02, o.z, -Math.PI / 2, () => laundry(w, 0.3, long - 0.05, 0.02, 0, (k) => a.r(30 + i * 40 + k), 0.6 + 0.35 * a.r(28 + i)));
  }
}

/** Angle-iron shelf below a window with whatever does not mind the rain. */
export function shelf(w: MeshWriter, o: Home, a: Act): void {
  const [y, z] = [o.y0 - 0.1 - 0.06 * a.r(20), 0.24 + 0.16 * a.r(21)];
  const [x0, x1] = [o.x0 - 0.2 * a.r(22), o.x1 + 0.2 * a.r(23)];
  w.push().translate(0, 0, o.z);
  w.stream('detail').surface(Mat.rust, 0xffffff, { wear: 0.7 }).box(x0, y - 0.02, 0, x1, y, z, 'k');
  for (const x of [x0 + 0.05, x1 - 0.05]) w.tube([[x, y - 0.3, 0], [x, y - 0.02, z - 0.03]], 0.011, 4);
  w.box(x0, y + 0.14, z - 0.012, x1, y + 0.16, z, 'k');
  for (let i = 0, x = x0 + 0.12 + 0.2 * a.r(24); x < x1 - 0.05 && i < 4; i++, x += 0.26 + 0.34 * a.r(26 + i)) {
    const k = a.r(30 + i);
    if (k < 0.8) w.prop(k < 0.3 ? 'potted_plant_small' : k < 0.5 ? 'fern' : k < 0.66 ? 'plant_pot' : 'bucket', x, y, z / 2, { yaw: k * 9, seed: a.r(34 + i), scale: k > 0.66 ? 0.6 : 0.7 + 0.6 * a.r(38 + i) });
  }
  w.pop();
}

/** Tarpaulin hung over a window against the sun, once. */
export function sheet(w: MeshWriter, o: Home, a: Act): void {
  w.stream('core').surface(Mat.tarp, pick(TARPS, a.r(20)), { wear: 0.8 });
  cloth(w, o.x0 - 0.3 * a.r(21), o.x1 + 0.3 * a.r(22), o.y1 + 0.06 + 0.1 * a.r(23), (o.y1 - o.y0) * (0.5 + 0.55 * a.r(24)), o.z + 0.06, { folds: 1.5 + 2 * a.r(25), depth: 0.035, lean: 0.06 + 0.1 * a.r(26), seed: a.r(27) });
}
