import { Mat, type MeshWriter } from '../../../../engine';
import { hash } from '../../../../model';
import { wallSign } from '../common';
import { type Piece, spanOf } from '../common/variety';
import { wallRnd } from './design';
import { infill } from './fills';
import { cast, COOL, dark, metal } from './look';
import { type Bay, type Front, modules } from './shaft';
import { boss, louvres } from './solids';

/** What was hung on the wall later and runs over several storeys. */
const RUNS = ['pipes', 'tray', 'ladder', 'duct', 'cables'] as const;

/** Runs at either end of a wall, each from its own foot to its own head; one building in seven is being repaired. */
export function runs(f: Front): Piece[] {
  const { c, t, d, p, h } = f;
  const { edge } = c.wall;
  const { b } = d;
  if (b.rnd(130) < 0.16 && b.rnd(131 + edge) < 0.5 && c.opposite > 4 && t.above > 0 && t.under > 1 && spanOf(b, c.level, 13, 0.4, 3, 5))
    return [{ what: 'scaffold', x0: 0, x1: p.w, y0: 0, y1: h }];
  if (t.floors < 3 || p.w < 3.2) return [];
  const share = b.aspects[edge] === 'front' ? 0.1 : d.care > 0.5 ? 0.22 : 0.42;
  return [0, 1].flatMap((side) => {
    const salt = 2000 + (c.cell * 4 + edge) * 2 + side;
    const s = spanOf(b, c.level, salt, share, 2, 6);
    if (!s) return [];
    const x = side ? p.w - p.right.cut - 0.35 : p.left.cut + 0.35;
    return [{ what: RUNS[Math.floor(b.rnd(salt * 40 + 41 + s.index) * RUNS.length)]!, x0: x - 0.24, x1: x + 0.24, y0: 0, y1: h }];
  });
}

export function addition(w: MeshWriter, f: Front, { what: kind, x0, x1 }: Piece, z: number): void {
  const { h } = f;
  if (kind === 'scaffold') {
    scaffold(w, f);
    return;
  }
  const x = (x0 + x1) / 2;
  w.stream('detail');
  if (kind === 'pipes') {
    [0.055, 0.035, 0.045].forEach((q, i) => {
      w.surface(Mat.metal, [0x74787a, 0x6a4a3e, 0x8d8f8c][i]!, { wear: 0.8 }).cylinder(x - 0.14 + i * 0.14, 0, z + 0.1, h, q, q, 7, 'none');
    });
    w.surface(Mat.galvanised, 0x8f9496, { wear: 0.7 });
    for (const y of [0.7, 2.4]) w.box(x - 0.24, y, z, x + 0.24, y + 0.05, z + 0.05, 'k');
  } else if (kind === 'tray') {
    w.surface(Mat.galvanised, 0x7f8486, { wear: 0.7 }).box(x - 0.16, 0, z + 0.03, x + 0.16, h, z + 0.05, 'ktb').box(x - 0.175, 0, z + 0.03, x - 0.16, h, z + 0.11, 'ktb').box(x + 0.16, 0, z + 0.03, x + 0.175, h, z + 0.11, 'ktb');
    w.surface(Mat.rubber, 0x15171a, { wear: 0.6 });
    for (const [o, q] of [[-0.1, 0.022], [-0.05, 0.016], [0.0, 0.026], [0.06, 0.014], [0.1, 0.02]] as const) w.tube([[x + o, 0, z + 0.075], [x + o + 0.012, h / 2, z + 0.08], [x + o, h, z + 0.075]], q, 4);
  } else if (kind === 'ladder') {
    w.surface(Mat.metal, 0x8a8578, { wear: 0.85 });
    for (const s of [-0.21, 0.21]) w.box(x + s - 0.018, 0, z + 0.17, x + s + 0.018, h, z + 0.21, 'tb');
    for (let y = 0.16; y < h; y += 0.31) w.box(x - 0.2, y, z + 0.18, x + 0.2, y + 0.025, z + 0.2, 'lrk');
    // Hoops of the cage.
    for (const y of [0.5, 1.6, 2.7]) w.tube([[x - 0.22, y, z + 0.2], [x - 0.33, y, z + 0.5], [x, y, z + 0.82], [x + 0.33, y, z + 0.5], [x + 0.22, y, z + 0.2]], 0.014, 4);
    for (const [a, b] of [[-0.33, 0.5], [0, 0.82], [0.33, 0.5]] as const) w.box(x + a - 0.015, 0, z + b - 0.006, x + a + 0.015, h, z + b + 0.006, 'tb');
  } else if (kind === 'cables') {
    // Nobody pulled a tray for these.
    [0x15171a, 0x202326, 0x3a3630, 0x15171a].forEach((color, i) => {
      const [a, b] = [Math.sin(f.c.level * 2.1 + i * 1.7) * 0.07, Math.sin((f.c.level + 1) * 2.1 + i * 1.7) * 0.07];
      w.surface(Mat.rubber, color, { wear: 0.6 }).tube([[x + a, 0, z + 0.03], [x + (a + b) / 2 + 0.03, h * 0.4, z + 0.05], [x + b, h, z + 0.03]], 0.014 + 0.004 * i, 4);
    });
    w.surface(Mat.galvanised, 0x8f9496, { wear: 0.7 });
    for (const y of [0.9, 2.5]) w.box(x - 0.11, y, z, x + 0.11, y + 0.03, z + 0.075, 'k');
  } else {
    w.surface(Mat.galvanised, 0x8b9092, { wear: 0.75 }).box(x - 0.24, 0, z, x + 0.24, h, z + 0.36, 'ktb');
    for (const y of [0.55, 1.75, 2.95]) w.box(x - 0.265, y, z, x + 0.265, y + 0.045, z + 0.385, 'k');
  }
  w.stream('core');
}

/** Small things on blank walls, in the order they turn up from floor to floor. */
const FITTINGS = ['slit', 'vent', 'patch', 'lamp', 'hatch', 'cooler', 'grille'] as const;

/** Up to `n` of them between x0 and x1, never the same as on the floor below. */
export function fitting(f: Front, x0: number, x1: number, n: number): Bay[] {
  const { c } = f;
  const { edge } = c.wall;
  if (x1 - x0 < 0.3) return [];
  const base = Math.floor(wallRnd(c.cell, edge, 790) * 7);
  return Array.from({ length: n }, (_, i) => {
    const what = FITTINGS[(base + c.level * 3 + i * 2) % 7]!;
    const [wide, high] = SIZES[what];
    const [w2, r] = [Math.min(wide, x1 - x0), (j: number) => wallRnd(c.cell, edge, 791 + i * 3 + j, c.level)];
    const slot = (x1 - x0) / n;
    const x = x0 + slot * i + Math.max(0, slot - w2) * r(0);
    const y = 0.6 + (2.7 - high - 0.6) * r(1);
    return { what, i, x0: x, x1: x + w2, y0: y, y1: y + high };
  });
}
export const isFitting = (o: Bay): boolean => o.what in SIZES;
const SIZES: Record<(typeof FITTINGS)[number], readonly [w: number, h: number]> = { slit: [0.5, 1.1], vent: [0.45, 0.45], patch: [1.1, 0.8], lamp: [0.3, 0.3], hatch: [0.7, 1], cooler: [0.95, 0.7], grille: [0.9, 0.7] };

/** Draw a fitting on a wall at depth z. */
export function fit(w: MeshWriter, f: Front, o: Bay, z: number): void {
  const { what, x0, y0, x1, y1 } = o;
  const [m, seed] = [(x0 + x1) / 2, wallRnd(f.c.cell, f.c.wall.edge, 799 + o.i, f.c.level)];
  if (what === 'slit') infill(w, f, { ...o, what: 'frost' }, z + 0.02);
  else if (what === 'vent') w.prop(seed < 0.5 ? 'vent_fan' : 'vent_grille', m, (y0 + y1) / 2, z, { wear: 0.7, seed });
  else if (what === 'patch') boss(cast(w, Mat.concrete, 0x9a9a94, seed, 0.3), x0, y0, x1, y1, z - 0.02, z + 0.025, 0.012);
  else if (what === 'lamp') {
    w.prop('wall_lamp_bulkhead', m, (y0 + y1) / 2, z, { glow: seed < 0.6 ? 0.8 : 0, seed });
    if (seed < 0.3) w.light('point', m, (y0 + y1) / 2, z + 0.25, { color: COOL, power: 40 });
  } else if (what === 'hatch') {
    boss(w.surface(Mat.metal, 0x6c7072, { wear: 0.8 }), x0, y0, x1, y1, z - 0.02, z + 0.05, 0.015);
    w.stream('detail').surface(Mat.steel, 0x9aa0a4, { wear: 0.5 }).box(x1 - 0.12, (y0 + y1) / 2 - 0.09, z + 0.05, x1 - 0.08, (y0 + y1) / 2 + 0.09, z + 0.08, 'k').stream('core');
  } else if (what === 'cooler') w.prop('ac_unit_rusty', m, y0 + 0.2, z, { seed, wear: 0.8 });
  else {
    dark(w).rect(x0, y0, x1, y1, z + 0.01);
    metal(w, f.k);
    louvres(w, x0, x1, y0, y1, z + 0.11, 0.13);
    w.box(x0 - 0.05, y0 - 0.05, z, x0, y1 + 0.05, z + 0.12, 'k').box(x1, y0 - 0.05, z, x1 + 0.05, y1 + 0.05, z + 0.12, 'k').box(x0, y1, z, x1, y1 + 0.05, z + 0.12, 'klr');
  }
  if (what === 'cooler' || what === 'grille' || what === 'vent') w.decal('leak', x0, Math.max(0, y0 - 1), x1, y0 + 0.1, z + 0.006, { seed, opacity: 0.8 });
}

/** Tube scaffold with boards and torn netting. */
function scaffold(w: MeshWriter, f: Front): void {
  const { c, h, p } = f;
  const [z0, z1] = [0.55, 1.25];
  const n = modules(0.2, p.w - 0.2, 2);
  const X = (i: number) => 0.2 + ((p.w - 0.4) * i) / n;
  w.stream('detail').surface(Mat.galvanised, 0x9a9da0, { wear: 0.7 });
  for (let i = 0; i <= n; i++) for (const z of [z0, z1]) w.cylinder(X(i), 0, z, h, 0.024, 0.024, 6, 'none');
  for (const y of [0.1, 1.05, 1.9]) for (const z of [z1, ...(y < 1 ? [z0] : [])]) w.box(0.05, y - 0.022, z - 0.022, p.w - 0.05, y + 0.022, z + 0.022, '');
  for (let i = 0; i <= n; i++) w.box(X(i) - 0.02, 0.08, 0, X(i) + 0.02, 0.12, z1, '');
  w.tube([[X(0), 0.1, z1 + 0.03], [X(n), h + 0.1, z1 + 0.03]], 0.022, 5);
  w.surface(Mat.planks, 0x8a7a62, { wear: 0.8 });
  for (let i = 0; i < 3; i++) w.box(0.1, 0.13, z0 + 0.02 + i * 0.22, p.w - 0.1, 0.17, z0 + 0.22 + i * 0.22, '');
  w.stream('foliage').surface(Mat.tarp, 0x5f7468, { wear: 0.9 });
  for (let i = 0; i < n; i++) {
    const r = hash(c.cell * 4 + c.wall.edge, c.level, i, 785);
    if (r < 0.3) continue;
    const sag = r < 0.5 ? 0.8 + r : 0;
    w.quad([X(i), sag, z1 + 0.06], [X(i + 1), 0, z1 + 0.05], [X(i + 1), h, z1 + 0.06], [X(i), h, z1 + 0.05]);
  }
  w.stream('core');
}

/** The owner's name, once, near the top of a tall tower. */
export function crownSign(w: MeshWriter, f: Front, y: number, z: number, height: number): boolean {
  const { c, t, d, p } = f;
  const { b } = d;
  if (t.floors < 8 || b.rnd(786) > 0.4 || hash(c.cell, 787) > 0.5 || Math.floor(b.rnd(788) * 4) !== c.wall.edge || p.w < 3.5) return false;
  dark(w);
  wallSign(w, 'wide', b.rnd(789), p.w / 2, y, height, p.w - 1, b.id % 2 ? 0xffffff : 0xdfe9ff, 0.45, z);
  return true;
}
