import { Mat, type MeshWriter } from '../../../../engine';
import type { WallCtx } from '../../context';
import { airCon, at, cage, clearSpan, cloth, dish, eyebrow, glazing, grille, type Hole, holedWall, hood, laundry, mixColor, sill } from '../common';
import { type Block, frameColor, worn } from './building';
import type { Bay } from './plan';

export const REVEAL = 0.2;
/** Raised a little, so that more than half of the homes are dark. */
export const waking = (r: number): number => r * r * 0.25 + r * 0.75;

const SHEETS = [Mat.rustCorrugated, Mat.galvanised, Mat.corrugated] as const;
const STEEL = [0x6f6a5e, 0x59615c, 0x7f7a6c, 0x4d4f4e] as const;
const TARPS = [0x3d5468, 0x5b5a48, 0x6b4a3a, 0x3f5f58] as const;
const pick = <T>(list: readonly T[], r: number): T => list[Math.floor(r * list.length)]!;

/** A window as its tenants left it, and what they hung around it. */
export function home(w: MeshWriter, c: WallCtx, b: Bay, f: Block): void {
  const { r } = b;
  const seed = waking(r(20));
  const reach = c.opposite >= 6 ? 0.4 + 0.22 * r(21) : 0.3;
  b.holes.forEach((h, i) => {
    const look = { frame: frameColor(r(22 + i)), seed: Math.max(0, seed - i * 0.01), wear: 0.45 + 0.5 * r(24) };
    const way = i ? 'none' : b.way;
    const m = (h.x0 + h.x1) / 2;
    if (way === 'brick') {
      w.stream('core').surface(r(25) < 0.6 ? Mat.brick : f.patch.mat, r(25) < 0.6 ? 0xc9beb2 : f.patch.color, { wear: 0.8 }).rect(h.x0, h.y0, h.x1, h.y1, -0.05);
      sill(w, h, 0, f.slab, r(26));
      return;
    }
    if (way === 'small') {
      // Filled in around whatever the bathroom or the machine behind it needed.
      const s = { x0: r(27) < 0.5 ? h.x0 + 0.08 : h.x1 - 0.5, x1: 0, y0: h.y1 - 0.62, y1: h.y1 - 0.1 };
      s.x1 = s.x0 + 0.42;
      w.stream('core').surface(f.patch.mat, f.patch.color, worn(f.patch));
      holedWall(w, h.x0, h.y0, h.x1, h.y1, [s], 0.1, -0.045);
      glazing(w, s, -0.14, { ...look, mat: Mat.glassFrosted });
      return;
    }
    if (way === 'board') {
      w.stream('core').surface(r(28) < 0.4 ? Mat.plywood : pick(SHEETS, r(29)), 0x9a9486, { wear: 0.85 }).rect(h.x0, h.y0, h.x1, h.y1, -0.06);
      if (r(30) < 0.5) w.prop('vent_fan', m, h.y1 - 0.36, -0.06, { seed: r(31), wear: 0.9 });
      sill(w, h, 0, f.slab, r(26));
      return;
    }
    if (way === 'fan') {
      const y = h.y1 - 0.5;
      w.stream('core').surface(Mat.plywood, 0x8f8a7c, { wear: 0.8 }).rect(h.x0, y, h.x1, h.y1, -REVEAL + 0.07);
      w.prop('vent_fan_box', r(32) < 0.5 ? h.x0 + 0.32 : h.x1 - 0.32, y + 0.24, -REVEAL + 0.07, { seed: r(31), wear: 0.8 });
      w.decal('grime', h.x0 - 0.1, h.y1 - 0.25, h.x1 + 0.1, Math.min(c.h, h.y1 + 0.7), 0, { seed: r(31) });
      glazing(w, { ...h, y1: y }, -REVEAL + 0.04, look);
    } else glazing(w, h, -REVEAL + 0.04, way === 'film' ? { ...look, mat: Mat.glassFrosted } : look);
    if (way === 'wide' && h.x1 - h.x0 > 1.2) w.stream('core').surface(Mat.metal, look.frame, { wear: 0.6 }).box(m - 0.03, h.y0, -REVEAL + 0.04, m + 0.03, h.y1, -REVEAL + 0.075, 'ktb');
    if (way !== 'box' && !b.down) sill(w, h, 0, f.slab, r(26));
    if (f.eyebrows && way !== 'hood' && way !== 'box' && !b.up) eyebrow(w, h.x0 - 0.2, h.x1 + 0.2, h.y1 + 0.12, 0.3, f.slab);
    if (seed > 0.8 && !i && c.level < 8) w.emit(m, (h.y0 + h.y1) / 2, 0.5, 0xffb070, 0.8);

    if (way === 'grille') grille(w, h, 0.02, pick(STEEL, r(33)), r(34));
    else if (way === 'hood') hood(w, h.x0 - 0.14, h.x1 + 0.14, h.y1 + 0.24, 0.34 + 0.2 * r(35), 0.12 + 0.12 * r(36), pick(SHEETS, r(37)), r(38) < 0.3 ? mixColor(f.paint, 0x8a867c, 0.4) : 0x8f8a7e);
    else if (way === 'shelf') shelf(w, h, r);
    else if (way === 'poles') poles(w, h, r);
    else if (way === 'sheet') {
      w.stream('core').surface(Mat.tarp, pick(TARPS, r(39)), { wear: 0.8 });
      cloth(w, h.x0 - 0.1, h.x1 + 0.1, h.y1 + 0.1, (h.y1 - h.y0) * (0.55 + 0.4 * r(40)), 0.06, { folds: 2.5, depth: 0.035, lean: 0.1, seed: r(41) });
    } else if (way === 'cage' || way === 'box') {
      const [lo, hi] = clearSpan(c, reach + 0.12, 0.1);
      const box = { x0: Math.max(lo, h.x0 - 0.12), x1: Math.min(hi, h.x1 + 0.12), y0: h.y0 - 0.14, y1: Math.min(2.86, h.y1 + (f.eyebrows ? 0.05 : 0.14)) };
      if (way === 'box') boxed(w, box, reach, f, r, look);
      else {
        cage(w, box, {
          reach,
          color: pick(STEEL, r(33)),
          gap: 0.1 + 0.06 * r(42),
          roof: r(43) < 0.62 ? { mat: pick(SHEETS, r(44)), color: 0xa7a294 } : null,
          apron: r(45) < 0.4 ? { mat: pick(SHEETS, r(46)), color: mixColor(f.paint, 0x8a867c, 0.4), height: 0.22 + 0.24 * r(47) } : null,
        });
        stowed(w, box, reach, r);
      }
    }
  });
  cooler(w, c, b);
}

/** Glazed box of sheet metal pushed out through a window: a kitchen gained. */
function boxed(w: MeshWriter, h: Hole, reach: number, f: Block, r: (k: number) => number, look: { frame: number; seed: number; wear: number }): void {
  const y = h.y0 + 0.34 + 0.3 * r(48);
  const mat = pick(SHEETS, r(44));
  w.stream('core').surface(mat, mat === Mat.corrugated ? mixColor(f.paint, 0x8a867c, 0.45) : 0xa7a294, { wear: 0.85 });
  w.box(h.x0, h.y0, 0, h.x1, y, reach, 'kt').box(h.x0, h.y1 - 0.12, 0, h.x1, h.y1, reach, 'ktb');
  const [a, b] = [h.x0 - 0.06, h.x1 + 0.06];
  w.quad([a, h.y1, reach + 0.1], [b, h.y1, reach + 0.1], [b, h.y1 + 0.14, 0], [a, h.y1 + 0.14, 0]).rect(a, h.y1 - 0.02, b, h.y1, reach + 0.1);
  panes(w, h.x0, h.x1, y, h.y1 - 0.12, reach, look);
  w.stream('detail').surface(Mat.rust, 0xffffff, { wear: 0.8 });
  for (const x of [h.x0 + 0.1, h.x1 - 0.1]) w.tube([[x, h.y0 - reach * 0.8, 0], [x, h.y0, reach * 0.85]], 0.013, 4);
  w.decal('leak', h.x0, h.y0 - 1.2, h.x0 + 0.6, h.y0, 0, { seed: r(49) });
}

/** Glass on the front and both flanks of something `reach` deep. */
export function panes(w: MeshWriter, x0: number, x1: number, y0: number, y1: number, reach: number, look: { frame: number; seed: number; wear: number }): void {
  glazing(w, { x0, x1, y0, y1 }, reach - 0.01, look);
  w.quad([x0 + 0.01, y0, 0], [x0 + 0.01, y0, reach - 0.01], [x0 + 0.01, y1, reach - 0.01], [x0 + 0.01, y1, 0], [0, 0, 1, 1]);
  w.quad([x1 - 0.01, y0, reach - 0.01], [x1 - 0.01, y0, 0], [x1 - 0.01, y1, 0], [x1 - 0.01, y1, reach - 0.01], [0, 0, 1, 1]);
}

/** Bamboo stuck straight out over the street with a week's washing on it. */
function poles(w: MeshWriter, h: Hole, r: (k: number) => number): void {
  const y = h.y0 + 0.25 + 0.4 * r(57);
  for (let i = 0, n = r(58) < 0.6 ? 2 : 1; i < n; i++) {
    const [x, long] = [h.x0 + 0.12 + (i * (h.x1 - h.x0 - 0.24)) / Math.max(1, n - 1), 1.3 + 0.7 * r(59 + i)];
    w.stream('detail').surface(Mat.timber, 0x9a8656, { wear: 0.6 }).tube([[x, y - 0.06, -0.1], [x, y + 0.12, long]], 0.017, 5);
    w.surface(Mat.rust, 0xffffff).box(x - 0.03, y - 0.09, 0, x + 0.03, y - 0.03, 0.12, 'k');
    at(w, x, y + 0.02, 0, -Math.PI / 2, () => laundry(w, 0.3, long - 0.05, 0.02, 0, (k) => r(80 + i * 30 + k), 0.85));
  }
}

/** Angle-iron shelf below a window with whatever does not mind the rain. */
function shelf(w: MeshWriter, h: Hole, r: (k: number) => number): void {
  const [y, z] = [h.y0 - 0.12, 0.34];
  w.stream('detail').surface(Mat.rust, 0xffffff, { wear: 0.7 }).box(h.x0 - 0.05, y - 0.02, 0, h.x1 + 0.05, y, z, 'k');
  for (const x of [h.x0, h.x1]) w.tube([[x, y - 0.3, 0], [x, y - 0.02, z - 0.03]], 0.011, 4);
  w.box(h.x0 - 0.05, y + 0.14, z - 0.012, h.x1 + 0.05, y + 0.16, z, 'k');
  potted(w, h.x0 + 0.1, h.x1, y, z / 2, r);
}

function potted(w: MeshWriter, x0: number, x1: number, y: number, z: number, r: (k: number) => number): void {
  for (let i = 0, x = x0; x < x1 && i < 4; i++, x += 0.3 + r(60 + i) * 0.26) {
    const k = r(64 + i);
    if (k < 0.8) w.prop(k < 0.3 ? 'potted_plant_small' : k < 0.5 ? 'fern' : k < 0.66 ? 'plant_pot' : 'bucket', x, y, z, { yaw: i * 2 + k, seed: r(68 + i), scale: k > 0.66 ? 0.6 : 0.9 + r(72 + i) * 0.4 });
  }
}

const BOXES = [0x7a6248, 0x4a5a66, 0x8a8478, 0x5c4038] as const;

/** Things kept in a cage or behind a rail. */
export function stowed(w: MeshWriter, h: Hole, reach: number, r: (k: number) => number): void {
  const k = r(50);
  if (k < 0.36) laundry(w, h.x0 + 0.1, h.x1 - 0.06, h.y1 - 0.08, reach * 0.5, (i) => r(80 + i), 0.75);
  else if (k < 0.6) potted(w, h.x0 + 0.2, h.x1 - 0.15, h.y0, reach * 0.5, r);
  else if (k < 0.85) {
    w.stream('detail');
    for (let i = 0, x = h.x0 + 0.06; x < h.x1 - 0.35 && i < 4; i++) {
      const width = 0.24 + r(60 + i) * 0.2;
      w.surface(i % 2 ? Mat.plastic : Mat.plywood, pick(BOXES, r(64 + i)), { wear: 0.7 }).box(x, h.y0, 0.05, x + width, h.y0 + 0.2 + r(68 + i) * 0.32, reach - 0.06, 'kb');
      x += width + 0.04 + r(72 + i) * 0.2;
    }
  }
}

/** Air conditioner where there was room for it, and now and then a dish. */
function cooler(w: MeshWriter, c: WallCtx, b: Bay): void {
  const { r } = b;
  const h = b.holes.at(-1)!;
  const low = c.rise > 0 ? c.rise + 0.15 : 0.04;
  const m = (h.x0 + h.x1) / 2;
  const out = b.way === 'cage' || b.way === 'box';
  if (b.ac === 'below') airCon(w, m + (r(52) - 0.5) * 0.4, Math.max(low, h.y0 - (out ? 1.16 : 1)), 0, r(53));
  else if (b.ac === 'side') {
    const right = b.x1 - h.x1 >= h.x0 - b.x0;
    const room = right ? b.x1 - h.x1 : h.x0 - b.x0;
    airCon(w, right ? h.x1 + room / 2 : h.x0 - room / 2, Math.max(low, 0.5 + r(54) * 1.1), 0, r(53));
  } else if (b.ac === 'above') airCon(w, m, h.y1 + 0.02, 0, r(53), false);
  else if (b.ac === 'in') {
    // Through the top light, on two bits of angle iron.
    w.stream('core').surface(Mat.plywood, 0x8a8576, { wear: 0.8 }).rect(h.x0, h.y1 - 0.62, h.x1, h.y1, -0.09);
    w.stream('detail').surface(Mat.galvanised, 0xb8b2a2, { wear: 0.8 }).box(m - 0.33, h.y1 - 0.54, -0.09, m + 0.33, h.y1 - 0.12, 0.3, 'k');
    w.surface(Mat.grate, 0x3a3c3a).rect(m - 0.29, h.y1 - 0.5, m + 0.29, h.y1 - 0.16, 0.302);
    w.decal('leak', m - 0.3, Math.max(0, h.y0 - 0.9), m + 0.3, h.y0 - 0.08, 0, { seed: r(53) });
  }
  if (r(55) < 0.06 && c.opposite > 7 && c.level > 2 && b.x1 - h.x1 > 0.3) dish(w, h.x1 + 0.2, h.y1 - 0.4, 0.05, 0.34, (r(56) - 0.5) * 1.2);
}
