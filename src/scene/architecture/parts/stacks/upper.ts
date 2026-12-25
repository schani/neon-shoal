import { Mat, type MeshWriter } from '../../../../engine';
import type { WallCtx } from '../../context';
import {
  airCon,
  arrises,
  at,
  band,
  batten,
  branch,
  cableRun,
  cage,
  clearSpan,
  doorUnit,
  eyebrow,
  face,
  FLUORESCENT,
  flue,
  glazing,
  grille,
  type Hole,
  holedWall,
  hood,
  laundry,
  mixColor,
  shade,
  sill,
  standpipe,
  wire,
} from '../common';
import { type Bay, bays, family, type Family, frameColor, slabColor, worn } from './family';
import { signs } from './signs';

const REVEAL = 0.2;
/** Raised a little, so that more than half of the homes are dark. */
const waking = (r: number): number => r * r * 0.25 + r * 0.75;

interface Slot extends Bay {
  hole: Hole | null;
  /** Second, smaller opening. */
  extra?: Hole;
  door?: boolean;
}

/** Any storey above the shops. */
export function upper(w: MeshWriter, c: WallCtx): void {
  const f = family(c);
  const e = c.wall.edge;
  const slots = openings(c, bays(c, f));
  const holes = slots.flatMap((s) => (s.extra ? [s.hole!, s.extra] : s.hole ? [s.hole] : []));

  w.stream('core').surface(f.wall.mat, f.wall.color, worn(f.wall));
  const [x0, x1] = arrises(w, c, 0, c.h);
  holedWall(w, x0, 0, x1, c.h, holes, REVEAL);
  if (f.slabs) {
    w.surface(Mat.stainedConcrete, slabColor(c), { wear: 0.8 });
    band(w, c, c.h - 0.17, c.h, 0.055, 0.015);
  }

  slots.forEach((s, i) => {
    const seed = c.rnd(30 + i + e * 7);
    if (s.door) terraceDoor(w, s.hole!, f, seed);
    else if (s.kit === 'stair') stairwell(w, c, s);
    else if (s.kit === 'bath') bath(w, c, s, f, seed);
    else if (s.kit === 'blank' || !s.hole) blank(w, c, s, f, seed);
    else home(w, c, s, f, i, seed);
  });
  services(w, c, slots, f);
  signs(w, c);
}

/** Cut the openings, above anything that leans against this wall. */
function openings(c: WallCtx, all: readonly Bay[]): Slot[] {
  const e = c.wall.edge;
  const low = c.rise > 0 ? c.rise + 0.25 : 0;
  const doorAt = c.door ? Math.floor(c.frnd(e, 6) * all.length) : -1;
  return all.map((b, i): Slot => {
    const m = (b.x0 + b.x1) / 2;
    const width = b.x1 - b.x0;
    if (i === doorAt && width > 1.1) return { ...b, door: true, hole: { x0: m - 0.45, x1: m + 0.45, y0: 0.02, y1: 2.1 } };
    const kit = low > 0 && b.kit !== 'bath' && b.kit !== 'blank' ? 'window' : b.kit;
    if (kit === 'blank') return { ...b, kit, hole: null };
    const y = (v: number) => Math.max(v, low);
    if (kit === 'stair') return { ...b, kit, hole: { x0: m - 0.36, x1: m + 0.36, y0: 0.35, y1: 2.95 } };
    if (kit === 'bath') {
      const y0 = y(1.45);
      return { ...b, kit, hole: { x0: m - 0.27, x1: m + 0.27, y0, y1: Math.max(2.15, y0 + 0.55) } };
    }
    const r = c.frnd(e, 40 + i);
    const half = Math.min(width / 2 - 0.2, 0.5 + r * 0.42);
    const y0 = y(kit === 'poles' ? 1.05 : 0.92 - (r > 0.8 ? 0.25 : 0));
    const shift = (width / 2 - half - 0.15) * (c.frnd(e, 50 + i) - 0.5);
    return { ...b, kit, hole: { x0: m + shift - half, x1: m + shift + half, y0, y1: Math.max(2.25, y0 + 0.8) } };
  });
}

function home(w: MeshWriter, c: WallCtx, s: Slot, f: Family, i: number, seed: number): void {
  const h = s.hole!;
  const e = c.wall.edge;
  const r = (k: number) => c.rnd(100 + i * 20 + e * 90 + k);
  const slab = slabColor(c);
  const far = c.opposite >= 6;
  const free = c.rise === 0 && c.opposite >= 4.5;

  if (s.kit === 'balcony' && free && far) {
    balcony(w, c, s, f, r, seed);
    return;
  }
  if (r(0) < 0.05) {
    // Bricked up long ago.
    w.stream('core').surface(Mat.brick, 0xffffff, { wear: 0.8 }).rect(h.x0, h.y0, h.x1, h.y1, -0.05);
    sill(w, h, 0, slab, r(1));
    return;
  }
  glazing(w, h, -REVEAL + 0.04, { frame: frameColor(r(2)), seed: waking(seed), wear: 0.5 + r(3) * 0.5, mat: r(4) < 0.12 ? Mat.glassFrosted : Mat.window });
  if (seed > 0.8 && c.level < 8) w.emit((h.x0 + h.x1) / 2, (h.y0 + h.y1) / 2, 0.5, 0xffb070, 0.8);
  sill(w, h, 0, slab, r(1));
  if (f.eyebrows) eyebrow(w, h.x0 - 0.2, h.x1 + 0.2, h.y1 + 0.12, 0.32, slab);

  if (s.kit === 'cage' && free) {
    const [a, b] = clearSpan(c, 0.55, 0.12);
    const box = { x0: Math.max(a, h.x0 - 0.12), x1: Math.min(b, h.x1 + 0.12), y0: h.y0 - 0.14, y1: h.y1 + (f.eyebrows ? 0.06 : 0.12) };
    if (box.x1 - box.x0 > 0.8) {
      const reach = far ? 0.42 + r(5) * 0.22 : 0.3;
      const color = [0x6f6a5e, 0x59615c, 0x7f7a6c, 0x4d4f4e][Math.floor(r(6) * 4)]!;
      cage(w, box, {
        reach,
        color,
        roof: r(7) < 0.62 ? { mat: r(8) < 0.5 ? Mat.rustCorrugated : Mat.galvanised, color: 0xa7a294 } : null,
        apron: r(9) < 0.4 ? { mat: r(10) < 0.5 ? Mat.corrugated : Mat.galvanised, color: mixColor(f.paint, 0x8a867c, 0.4), height: 0.34 } : null,
      });
      stowed(w, box, reach, r);
      if (r(12) < 0.45) airCon(w, box.x0 + 0.42 + r(13) * Math.max(0, box.x1 - box.x0 - 0.84), box.y0 - 0.98 < 0.02 ? 0.02 : box.y0 - 0.98, 0.02, r(14));
      return;
    }
  }
  if (r(5) < 0.34) grille(w, h, 0.02, 0x5d5a52, r(6));
  if (!f.eyebrows && r(7) < 0.36) hood(w, h.x0 - 0.12, h.x1 + 0.12, h.y1 + 0.26, 0.45, 0.16, r(8) < 0.5 ? Mat.rustCorrugated : Mat.corrugated, r(8) < 0.25 ? 0x4d6a60 : 0x7f7a70);
  if (r(12) < 0.6 && c.opposite > 3) {
    if (h.y0 > 1 + c.rise && r(13) < 0.6) airCon(w, (h.x0 + h.x1) / 2 + (r(14) - 0.5) * 0.3, h.y0 - 0.99, 0, r(15));
    else if (s.x1 - h.x1 > 0.55) airCon(w, h.x1 + 0.12 + 0.42, Math.max(1.35, c.rise + 0.2), 0, r(15));
  }
  if (s.kit === 'poles' && free && far) poles(w, c, h, r);
}

/** Things kept in a cage. */
function stowed(w: MeshWriter, h: Hole, reach: number, r: (k: number) => number): void {
  const deep = reach * 0.5;
  const k = r(30);
  if (k < 0.34) laundry(w, h.x0 + 0.1, h.x1 - 0.06, h.y1 - 0.08, deep, (i) => r(40 + i), 0.75);
  else if (k < 0.62) {
    for (let i = 0, x = h.x0 + 0.2; x < h.x1 - 0.15 && i < 3; i++, x += 0.34 + r(60 + i) * 0.2)
      if (r(64 + i) < 0.75) w.prop(r(68 + i) < 0.5 ? 'potted_plant_small' : r(68 + i) < 0.8 ? 'fern' : 'plant_pot', x, h.y0, deep, { yaw: i * 2, seed: r(70 + i), scale: 1 + r(72 + i) * 0.4 });
  } else if (k < 0.85) {
    w.stream('detail');
    const kinds = [0x7a6248, 0x4a5a66, 0x8a8478, 0x5c4038];
    for (let i = 0, x = h.x0 + 0.06; x < h.x1 - 0.35 && i < 4; i++) {
      const width = 0.24 + r(60 + i) * 0.2;
      w.surface(i % 2 ? Mat.plastic : Mat.plywood, kinds[Math.floor(r(64 + i) * 4)]!, { wear: 0.7 }).box(x, h.y0, 0.05, x + width, h.y0 + 0.2 + r(68 + i) * 0.32, reach - 0.06, 'kb');
      x += width + 0.04 + r(72 + i) * 0.2;
    }
  }
}

/** A balcony its tenant has walled in: masonry apron, patched glazing on three sides, tin on top. */
function balcony(w: MeshWriter, c: WallCtx, s: Slot, f: Family, r: (k: number) => number, seed: number): void {
  const reach = 0.86 + 0.14 * c.frnd(c.wall.edge, 60);
  const [a, b] = clearSpan(c, reach, 0.2);
  const [x0, x1] = [Math.max(a, s.x0 + 0.03), Math.min(b, s.x1 - 0.03)];
  const h = s.hole!;
  const slab = slabColor(c);
  if (x1 - x0 < 1.2) {
    glazing(w, h, -REVEAL + 0.04, { frame: frameColor(r(2)), seed: waking(seed) });
    return;
  }
  const open = r(16) < 0.2;
  const [rail, head, top] = [1.0, open ? 2.72 : 2.42, c.h - 0.2];
  // Slab with a drip edge, stained underneath.
  w.stream('core').surface(Mat.stainedConcrete, slab, { wear: 0.85 });
  w.box(x0 - 0.03, -0.14, 0, x1 + 0.03, 0.02, reach + 0.03, 'k');
  // Apron and the beam above, in whatever was at hand.
  const own = r(17);
  const finish = own < 0.45 ? f.wall : own < 0.8 ? f.patch : { mat: Mat.corrugated, color: mixColor(f.paint, DUSTY, 0.4), wear: 0.8 };
  const skin = () => w.stream('core').surface(finish.mat, finish.color, { wear: finish.wear + 0.12 });
  const wall = 0.1;
  skin().box(x0, 0.02, 0, x1, rail, reach, 'ktb');
  w.rect(x0, head, x1, top, reach).box(x0, head, 0, x1, top, reach, 'kft');
  w.surface(Mat.concrete, slab, { wear: 0.8 }).box(x0 - 0.02, rail, reach - wall, x1 + 0.02, rail + 0.05, reach + 0.025, '');
  for (const [p, q] of [[x0 - 0.02, x0 + wall], [x1 - wall, x1 + 0.02]] as const) w.box(p, rail, 0, q, rail + 0.05, reach - wall, 'kf');
  const g: Hole = { x0: x0 + 0.03, x1: x1 - 0.03, y0: rail + 0.05, y1: head };
  if (open) {
    // Still a balcony: rail, washing, the room behind.
    skin().rect(x0, 0.02, x1, rail, reach - wall - 0.001);
    w.surface(f.wall.mat, f.wall.color, worn(f.wall));
    glazing(w, h, -REVEAL + 0.04, { frame: frameColor(r(2)), seed: waking(seed) });
    w.stream('detail').surface(Mat.galvanised, 0xffffff, { wear: 0.8 }).tube([[x0 + 0.05, 2.3, reach * 0.6], [x1 - 0.05, 2.3, reach * 0.6]], 0.012, 4);
    laundry(w, x0 + 0.12, x1 - 0.1, 2.29, reach * 0.6, (i) => r(40 + i), 0.85);
    return;
  }
  const frame = frameColor(r(2));
  const n = x1 - x0 > 1.9 && r(18) < 0.5 ? 2 : 1;
  for (let i = 0; i < n; i++) {
    const [p, q] = [g.x0 + ((g.x1 - g.x0) * i) / n, g.x0 + ((g.x1 - g.x0) * (i + 1)) / n];
    // One light in six is boarded over.
    if (n > 1 && r(20 + i) < 0.3) w.stream('core').surface(r(22) < 0.5 ? Mat.corrugated : Mat.plywood, 0x8a8478, { wear: 0.8 }).rect(p, g.y0, q, g.y1, reach - 0.02);
    else glazing(w, { ...g, x0: p, x1: q }, reach - 0.045, { frame, seed: waking(seed), wear: 0.5 + r(3) * 0.5 });
  }
  w.stream('core').surface(Mat.window, frame, { seed: waking(seed), wear: 0.7 });
  const [i0, i1] = [x0 + 0.03, x1 - 0.03];
  w.quad([i0, g.y0, 0], [i0, g.y0, reach - 0.04], [i0, g.y1, reach - 0.04], [i0, g.y1, 0], [0, 0, 1, 1]);
  w.quad([i1, g.y0, reach - 0.04], [i1, g.y0, 0], [i1, g.y1, 0], [i1, g.y1, reach - 0.04], [0, 0, 1, 1]);
  if (seed > 0.8 && c.level < 8) w.emit((x0 + x1) / 2, 1.8, reach + 0.4, 0xffc890, 0.8);
  if (r(24) < 0.42) grille(w, { ...g, x0: g.x0 + 0.02, x1: g.x1 - 0.02 }, reach + 0.03, 0x67635a, r(25));
  if (r(12) < 0.4) airCon(w, x0 + 0.5 + r(13) * Math.max(0, x1 - x0 - 1), 0.02, reach, r(14));
  else w.decal('leak', x0 + r(26) * (x1 - x0 - 0.7), 0.05, x0 + 0.7 + r(26) * (x1 - x0 - 0.7), rail - 0.02, reach, { seed: r(27) });
  if (c.above === 0) hood(w, x0 - 0.1, x1 + 0.1, c.h + 0.1, reach + 0.14, 0.22, Mat.rustCorrugated, 0xffffff);
}
const DUSTY = 0x8a867c;

/** Three poles socketed below the sill, washing over the street. */
function poles(w: MeshWriter, c: WallCtx, h: Hole, r: (k: number) => number): void {
  const length = Math.min(1.9, c.opposite * 0.24);
  const y = h.y0 - 0.22;
  w.stream('detail').surface(Mat.rust, 0xffffff, { wear: 0.8 }).box(h.x0 + 0.1, y - 0.05, 0, h.x1 - 0.1, y + 0.03, 0.05, 'k');
  for (let i = 0; i < 3; i++) {
    const x = h.x0 + 0.18 + ((h.x1 - h.x0 - 0.36) * i) / 2;
    if (r(30 + i) > 0.75) continue;
    w.stream('detail').surface(Mat.timber, 0x8c7b52, { wear: 0.6 }).tube([[x, y, 0], [x, y + 0.1 + r(33 + i) * 0.08, length]], 0.014, 5);
    if (r(36 + i) < 0.55) at(w, x, y + 0.05, 0, -Math.PI / 2, () => laundry(w, 0.35, length - 0.05, 0.02, 0, (k) => r(40 + i * 9 + k), 0.9));
  }
}

function bath(w: MeshWriter, c: WallCtx, s: Slot, f: Family, seed: number): void {
  const h = s.hole!;
  glazing(w, h, -REVEAL + 0.06, { frame: frameColor(c.rnd(70)), seed: waking(seed), mat: Mat.glassFrosted, wear: 0.9 });
  sill(w, h, 0, slabColor(c), seed);
  if (seed < 0.4) w.prop('vent_fan', (h.x0 + h.x1) / 2, h.y1 + 0.42, 0, { seed, wear: 0.9 }).decal('grime', h.x0 - 0.1, h.y1 - 0.1, h.x1 + 0.1, h.y1 + 0.8, 0, { seed });
  if (seed > 0.75) w.stream('core').surface(f.patch.mat, f.patch.color, worn(f.patch)).rect(s.x0 + 0.02, 0.5, h.x0 - 0.02, 1.3, 0.006);
}

/** Wall nobody touched for decades. */
function blank(w: MeshWriter, c: WallCtx, s: Slot, f: Family, seed: number): void {
  const width = s.x1 - s.x0;
  if (c.rise > 1) return;
  if (seed < 0.3) w.decal('patch', s.x0 + 0.2, 0.6, s.x0 + Math.min(1.6, width), 1.7 + seed, 0, { seed, tint: f.patch.color });
  else if (seed < 0.6) w.decal('crack', s.x0, 0.4, s.x1, 2.9, 0, { seed });
  w.decal('leak', s.x0 + width * 0.2, 0.2, s.x0 + width * 0.8, c.h - 0.18, 0, { seed: 1 - seed });
}

/** Public stairs behind a concrete screen, lit all night by a tube on each landing. */
function stairwell(w: MeshWriter, c: WallCtx, s: Slot): void {
  const h = s.hole!;
  const glass = c.frnd(c.wall.edge, 61) < 0.4;
  const flicker = c.rnd(62) < 0.12;
  if (glass) {
    w.stream('core').surface(Mat.glassBlock, 0xd8ffe6, { seed: 0.99, glow: 0.12, wear: 0.8 }).rect(h.x0, h.y0, h.x1, h.y1, -0.08);
    face(w, h.x0, h.y0, h.x1, h.y1, -0.04, FLUORESCENT, 0.2, 0.5, { mode: 0, range: 7 });
  } else {
    w.stream('core').surface(Mat.plaster, 0xa9b0a2, { wear: 0.9 }).rect(h.x0 - 0.2, h.y0, h.x1 + 0.2, h.y1, -0.55);
    for (const [x, q] of [[h.x0 - 0.2, 1], [h.x1 + 0.2, -1]] as const) {
      if (q > 0) w.quad([x, h.y0, -REVEAL], [x, h.y0, -0.55], [x, h.y1, -0.55], [x, h.y1, -REVEAL]);
      else w.quad([x, h.y0, -0.55], [x, h.y0, -REVEAL], [x, h.y1, -REVEAL], [x, h.y1, -0.55]);
    }
    // Precast screen.
    w.surface(Mat.concrete, 0x86837a, { wear: 0.8 });
    const rows = 9;
    for (let i = 1; i < rows; i++) {
      const y = h.y0 + ((h.y1 - h.y0) * i) / rows;
      w.box(h.x0, y - 0.03, -0.14, h.x1, y + 0.03, -0.04, 'klr');
    }
    for (const x of [h.x0 + 0.24, h.x1 - 0.24]) w.box(x - 0.025, h.y0, -0.13, x + 0.025, h.y1, -0.05, 'ktb');
    batten(w, (h.x0 + h.x1) / 2, h.y1 - 0.04, -0.36, 0.6, { glow: 0.42, mode: flicker ? 2 : 0 });
  }
}

function terraceDoor(w: MeshWriter, h: Hole, f: Family, seed: number): void {
  doorUnit(w, h, mixColor(f.paint, 0x6a6a64, 0.3), seed < 0.5 ? 0xffd2a0 : FLUORESCENT, 0, REVEAL);
}

/** Pipes, cables and ducts that run from floor to floor and house to house. */
function services(w: MeshWriter, c: WallCtx, slots: readonly Slot[], f: Family): void {
  const e = c.wall.edge;
  const tone = [0x8d8a80, 0x6b6f6a, 0x7a6a58][c.hue % 3]!;
  const baths = slots.filter((s) => s.kit === 'bath');
  for (const s of baths) {
    const h = s.hole!;
    const x = h.x0 - 0.2 > 0.1 ? h.x0 - 0.2 : h.x1 + 0.2;
    standpipe(w, x, 0.11, 0, c.h, 0.055, tone);
    standpipe(w, x - 0.15 * Math.sign(h.x0 - x || 1), 0.08, 0, c.h, 0.032, shade(tone, -0.2), Mat.rust);
    if (c.rise < 0.5) branch(w, x, 0.11, h.x0 + 0.12, 1.1, 0.032, tone);
  }
  const corner = (kind: string) => kind === 'concave';
  if (corner(c.wall.left)) standpipe(w, 0.2, 0.12, 0, c.h, 0.06, tone);
  if (corner(c.wall.right) || (!baths.length && c.wall.right === 'straight' && c.frnd(e, 63) < 0.55)) {
    standpipe(w, c.w - 0.14, 0.1, 0, c.h, 0.05, tone);
    if (c.frnd(e, 64) < 0.6) standpipe(w, c.w - 0.29, 0.08, 0, c.h, 0.03, shade(tone, -0.25), Mat.rust);
  }
  if (c.crnd(65) < 0.62 && c.level < 7) {
    const y = c.h - 0.34;
    const z = 0.07;
    const mid = c.w * (0.35 + 0.3 * c.frnd(e, 66));
    cableRun(w, [[-c.ml * z, y, z], [mid, y - 0.03, z], [c.w + c.mr * z, y, z]], 2 + Math.floor(c.crnd(67) * 3), c.crnd(68));
    if (c.rnd(69 + e) < 0.3) {
      w.stream('detail').surface(Mat.rubber, 0x1b1d1f);
      const x = mid + 0.12;
      const drop = Math.max(c.rise + 0.1, y - 1.1 - c.rnd(72) * 1.4);
      w.tube([[x, y - 0.05, z], [x + 0.02, y - 0.12, 0.03], [x + 0.02, drop, 0.03]], 0.009, 4);
      if (c.rise < 1) w.prop('junction_box', x + 0.02, drop - 0.08, 0, { wear: 0.8 });
    }
  }
  const last = slots.at(-1)!;
  if (c.wall.right !== 'concave' && c.under > 0 && c.opposite > 4 && last.kit !== 'balcony' && c.frnd(e, 73) < 0.13) flue(w, c.w - 0.42, 0.3, 0, c.above ? c.h : c.h + 1.2, 0.4, c.above ? 'through' : 'cowl');
  if (c.opposite <= 9 && c.level < 6) across(w, c, f);
}

/** Cables and washing lines to the building opposite. */
function across(w: MeshWriter, c: WallCtx, f: Family): void {
  const e = c.wall.edge;
  const r = c.rnd(90 + e);
  const far = c.opposite + 0.7;
  const x = c.w * (0.25 + 0.5 * c.rnd(91 + e));
  if (c.rise > 0) return;
  if (r < 0.42) {
    w.stream('detail').surface(Mat.rubber, 0x15181a);
    const n = 2 + Math.floor(c.rnd(92 + e) * 4);
    for (let i = 0; i < n; i++) {
      const s = c.rnd(93 + i + e);
      wire(w, [x + i * 0.05, 2.7 - i * 0.04, 0.05], [x + (s - 0.5) * 2.4, 2.4 + s * 0.7, far], 0.2 + s * 0.6, 0.007 + s * 0.007, 8);
    }
  } else if (r < 0.6 && c.level > 1) {
    w.stream('detail').surface(Mat.galvanised, f.paint);
    wire(w, [x, 2.45, 0], [x, 2.45, far], 0.08, 0.006, 6);
    at(w, x, 2.4, 0, -Math.PI / 2, () => laundry(w, 0.7, far - 0.9, 0, 0, (i) => c.rnd(110 + i + e * 60), 0.7));
  }
}

/** Bamboo and netting on a building under repair. */
export function scaffold(w: MeshWriter, c: WallCtx): void {
  const z = 1.05;
  const [a, b] = [c.wall.left === 'convex' ? -c.ml * z * 0.4 : 0.05, c.wall.right === 'convex' ? c.w + c.mr * z * 0.4 : c.w - 0.05];
  const n = Math.max(2, Math.round((b - a) / 1.35));
  w.stream('detail').surface(Mat.timber, 0x9a8656, { wear: 0.6 });
  for (let i = 0; i <= n; i++) {
    const x = a + ((b - a) * i) / n + (c.frnd(c.wall.edge, 80 + i) - 0.5) * 0.12;
    w.tube([[x, -0.1, z], [x + 0.02, c.h + 0.15, z]], 0.038, 5);
    if (i % 2) w.tube([[x, 1.9, z], [x, 1.94, 0]], 0.028, 4);
  }
  for (const y of [0.25, 1.95]) w.tube([[a - 0.25, y, z + 0.05], [b + 0.25, y + 0.03, z + 0.05]], 0.033, 5);
  w.tube([[a, 0.1, z + 0.08], [b, c.h, z + 0.08]], 0.03, 4);
  w.surface(Mat.plywood, 0x8a7a5c, { wear: 0.9 }).box(a, 0.27, z - 0.5, b, 0.31, z - 0.04, '');
  w.stream('core').surface(Mat.tarp, 0x2f4f42, { wear: 0.9 });
  for (let i = 0; i < n; i++) {
    if (c.rnd(82 + i + c.wall.edge * 9) < 0.45) continue;
    const [p, q] = [a + ((b - a) * i) / n, a + ((b - a) * (i + 1)) / n];
    const y0 = c.rnd(86 + i) < 0.3 ? 1.2 : 0;
    w.rect(p, y0, q, c.h, z + 0.09).quad([q, y0, z + 0.085], [p, y0, z + 0.085], [p, c.h, z + 0.085], [q, c.h, z + 0.085]);
  }
}

