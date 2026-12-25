import { Mat, type MeshWriter } from '../../../../engine';
import type { WallCtx } from '../../context';
import { airCon, band, barsUp, batten, bladeSign, cableRun, canvasAwning, cloth, doorUnit, flue, glazing, type Hole, laundry, mixColor, nook, overhead, shade, signSeed, spanOf, standpipe, TUNGSTEN, wallSign } from '../common';
import { pent } from './eaves';
import { casing, type House, type Lot, REVEAL, shell, timbers } from './house';
import { type Bay, storeyOf, type Use, VERANDA } from './plan';

/** Raised a little, so that more than half of the rooms are dark. */
const waking = (r: number): number => r * r * 0.25 + r * 0.75;
const REED = 0x8c7d56;
const BEDDING = [0xb8b2a2, 0x8a5a50, 0x6a7a88, 0xa8956a] as const;

/** One bay: its hole `o`, the house it is in, and the wall it is cut into at `z`. */
interface Place {
  c: WallCtx;
  lot: Lot;
  h: House;
  b: Bay;
  o: Hole;
  z: number;
  frame: number;
  seed: number;
}
type Draw = (w: MeshWriter, p: Place) => void;

/** Any storey above the lane: rooms over the shop, and what later owners piled on top of them. */
export function upper(w: MeshWriter, c: WallCtx): void {
  const e = c.wall.edge;
  const { lot, parts } = storeyOf(c);
  for (const { h, bays } of parts) shell(w, c, h, bays.flatMap((b) => b.hole ?? []), lot.timber);
  timbers(w, c, parts.map((p) => p.h), lot);
  if (!lot.framed) ledges(w, c, lot);
  for (const { h, bays } of parts) {
    for (const b of bays) {
      const { r } = b;
      const frame = lot.framed ? shade(lot.timber, 0.06) : [0x85877f, 0x3b3a38, shade(lot.timber, 0.06), 0x5f6a64][Math.floor(lot.rnd(50) * 4)]!;
      if (b.hole) BAYS[b.use as Exclude<Use, 'blank'>](w, { c, lot, h, b, o: b.hole, z: h.z, frame, seed: waking(r(20)) });
      else bare(w, c, h, b);
      cooler(w, h, b);
    }
    // A strip of roof between two owners.
    if (lot.framed && c.above > 0 && c.opposite >= 4 && h.s(140) < (lot.kind === 'lattice' ? 0.6 : 0.26)) {
      const tiles = lot.rnd(51) < 0.55;
      pent(w, h.x0 + 0.04, h.x1 - 0.04, c.h - 0.08, 0.38 + 0.12 * h.r(142), 0.16 + 0.08 * h.r(141), tiles ? 'tiles' : 'tin', tiles ? 0x6a6e72 : 0xffffff, lot.timber, h.r(142), Math.max(0, h.z));
    }
  }

  if (c.rise < 0.5) {
    if (c.wall.right !== 'convex' && spanOf(c.building, c.level, 81 + e, 0.8, 2, 6)) standpipe(w, c.w - 0.08, 0.08, 0, c.h, 0.035, 0x7d7a70);
    const duct = spanOf(c.building, c.level, 85 + e, 0.3, 2, 4);
    if (duct && c.opposite >= 3 && c.frnd(e, 59) < 0.5) flue(w, c.wall.left === 'concave' ? 0.4 : 0.24, 0.17, c.level === duct.from ? 0.4 : 0, c.h, 0.26, c.level === duct.to || !c.above ? 'cowl' : 'through');
    if (c.level < 5 && c.crnd(51) < 0.6) cableRun(w, [[-c.ml * 0.07, c.h - 0.3, 0.07], [c.w * (0.3 + 0.4 * c.frnd(e, 52)), c.h - 0.42, 0.07], [c.w + c.mr * 0.07, c.h - 0.3, 0.07]], 3, c.crnd(53));
    if (c.level < 4 && c.opposite >= 3 && c.opposite < 14) overhead(w, c, 0x6a6458);
  }
  blade(w, c, lot, parts.map((p) => p.h));
}

/** Slab edges and cornices of houses that hide their frame. */
function ledges(w: MeshWriter, c: WallCtx, lot: Lot): void {
  w.stream('core');
  if (lot.kind === 'front') {
    w.surface(lot.main.mat, shade(lot.main.color, 0.05), { wear: 0.8 });
    if (c.level === lot.to) band(w, c, c.h - 0.34, c.h, 0.16, 0.02), band(w, c, c.h - 0.46, c.h - 0.34, 0.08, 0.01);
    else band(w, c, c.h - 0.12, c.h, 0.05, 0.012);
  } else if (lot.kind === 'store') {
    // Whitewash gives way to square tiles at the foot, and swells under the eaves.
    w.surface(lot.main.mat, shade(lot.main.color, -0.06), { wear: 0.9 });
    if (c.level === lot.to) band(w, c, c.h - 0.42, c.h, 0.12, 0.05);
    if (c.level === lot.from) w.surface(Mat.grimyTile, 0x5c5e60, { wear: 0.8 }), band(w, c, 0, 0.62, 0.03, 0.01);
  } else if (lot.kind === 'block') w.surface(Mat.stainedConcrete, 0x8f8b82, { wear: 0.85 }), band(w, c, c.h - 0.2, c.h, 0.05, 0.015);
}

const BAYS: Record<Exclude<Use, 'blank'>, Draw> = {
  wide(w, p) {
    const { lot, h, b, o, z, frame, seed, c } = p;
    const { r, way } = b;
    const wide = o.x1 - o.x0;
    casing(w, o, z, frame, lot.framed ? 0.055 : 0.035);
    const deep = z - REVEAL + 0.02;
    glazing(w, o, deep, { frame, seed, wear: 0.5 + 0.4 * r(22), mat: way === 'film' ? Mat.glassFrosted : Mat.window });
    if (seed > 0.72 && c.level < 6) w.emit((o.x0 + o.x1) / 2, o.y0 + 0.5, z + 0.45, 0xffb878, 0.7);
    if (lot.framed) {
      w.stream('detail').surface(Mat.wood, frame, { wear: 0.7 });
      const n = Math.max(2, Math.round(wide / (0.5 + 0.35 * h.r(125))));
      for (let i = 1; i < n; i++) w.box(o.x0 + (wide * i) / n - 0.02, o.y0, deep, o.x0 + (wide * i) / n + 0.02, o.y1, deep + 0.03, 'ktb');
      if (h.r(126) < 0.6) w.box(o.x0, o.y0 + 0.5, deep, o.x1, o.y0 + 0.525, deep + 0.022, 'klr');
    }
    if (way === 'rail' || way === 'futon') {
      const out = z + 0.24;
      const high = 0.3 + 0.24 * r(23);
      w.stream('detail').surface(Mat.wood, lot.timber, { wear: 0.85 });
      for (const y of [o.y0 - 0.05, o.y0 + high / 2 - 0.03, o.y0 + high]) w.box(o.x0 - 0.05, y, out - 0.018, o.x1 + 0.05, y + 0.032, out + 0.018, '');
      for (const x of [o.x0 - 0.03, (o.x0 + o.x1) / 2, o.x1 - 0.005]) w.box(x, o.y0 - 0.12, out - 0.03, x + 0.035, o.y0 + high + 0.06, out, 'k');
      for (const x of [o.x0 - 0.03, o.x1 - 0.005]) w.box(x, o.y0 - 0.1, z, x + 0.035, o.y0 - 0.05, out, 'kf');
      if (way === 'futon') {
        w.surface(Mat.fabric, BEDDING[Math.floor(r(24) * 4)]!, { wear: 0.4 });
        const x = o.x0 + 0.05 + r(25) * Math.max(0, wide - 1.05);
        cloth(w, x, x + 0.75 + 0.25 * r(26), o.y0 + high + 0.04, 0.62 + 0.2 * r(26), out + 0.035, { folds: 0.8, depth: 0.03, seed: r(27) });
      }
    } else if (way === 'blind') reed(w, o, z, 0.35 + 0.6 * r(28), r(29));
    else if (way === 'pole') {
      w.stream('detail').surface(Mat.timber, 0x8c7b52, { wear: 0.6 }).tube([[o.x0 - 0.15, o.y1 + 0.02, z + 0.5], [o.x1 + 0.15, o.y1 + 0.05, z + 0.5]], 0.014, 5);
      w.surface(Mat.rust, 0xffffff);
      for (const x of [o.x0, o.x1]) w.tube([[x, o.y1 - 0.05, z], [x, o.y1 + 0.02, z + 0.52]], 0.01, 4);
      laundry(w, o.x0, o.x1, o.y1 + 0.02, z + 0.5, (k) => r(40 + k), 0.75);
    } else if (way === 'shutters') {
      // Storm boards half drawn, the rest in their box.
      const left = r(30) < 0.5;
      const part = wide * (0.3 + 0.35 * r(31));
      const [a, q] = left ? [o.x0, o.x0 + part] : [o.x1 - part, o.x1];
      w.stream('core').surface(r(32) < 0.6 ? Mat.planks : Mat.corrugated, r(32) < 0.6 ? 0xc8b8a4 : 0x8f8d80, { wear: 0.9 }).rect(a, o.y0, q, o.y1, z - 0.03);
      const [u, v] = left ? [Math.max(b.x0 + 0.02, o.x0 - 0.62), o.x0 - 0.05] : [o.x1 + 0.05, Math.min(b.x1 - 0.02, o.x1 + 0.62)];
      if (v - u > 0.3) w.box(u, o.y0 - 0.06, z, v, o.y1 + 0.06, z + 0.12, 'k');
    } else if (way === 'tin') tin(w, p);
  },

  lattice(w, p) {
    const { b, o, z, frame, seed, lot } = p;
    const { r, way } = b;
    casing(w, o, z, frame);
    glazing(w, o, z - REVEAL + 0.02, { frame, seed, wear: 0.7, mat: way === 'curtain' ? Mat.glassFrosted : Mat.window });
    const gap = 0.075 + 0.06 * lot.rnd(52);
    const top = way === 'half' ? o.y0 + (o.y1 - o.y0) * 0.55 : o.y1;
    w.stream('detail').surface(Mat.wood, frame, { wear: 0.7 });
    barsUp(w, o.x0 + 0.05, o.x1 - 0.05, o.y0, top, z + 0.025, gap, 0.022);
    for (const y of [o.y0 + 0.2, top - 0.2]) w.box(o.x0, y, z, o.x1, y + 0.035, z + 0.016, 'klr');
    if (way === 'blind') reed(w, o, z + 0.03, 0.3 + 0.5 * r(28), r(29));
    if (way === 'tin') tin(w, p);
  },

  small(w, p) {
    const { b, o, z, seed, c, lot } = p;
    const { r, way } = b;
    const steel = r(21) < 0.6;
    const frame = steel ? [0x85877f, 0x6f6a5e, 0x9a968c][Math.floor(r(22) * 3)]! : p.frame;
    casing(w, o, z, frame, steel ? 0.035 : 0.055);
    const deep = z - REVEAL + 0.02;
    if (way === 'plywood') {
      w.surface(Mat.plywood, shade(0x9a8c74, -0.3 * r(23)), { wear: 0.9 }).rect(o.x0, o.y0, o.x1, o.y1, deep + 0.04);
      return;
    }
    const y = way === 'fan' ? o.y1 - 0.34 : o.y1;
    glazing(w, { ...o, y1: y }, deep, { frame, seed, wear: 0.5 + 0.4 * r(24), mat: way === 'film' ? Mat.glassFrosted : Mat.window });
    if (seed > 0.78 && c.level < 6) w.emit((o.x0 + o.x1) / 2, o.y0 + 0.3, z + 0.4, 0xffb878, 0.5);
    if (way === 'fan') {
      w.surface(Mat.plywood, 0x8f8a7c, { wear: 0.8 }).rect(o.x0, y, o.x1, o.y1, deep + 0.03);
      w.prop('vent_fan', (o.x0 + o.x1) / 2, y + 0.17, deep + 0.03, { scale: 0.6, wear: 0.9, seed: r(25) }).decal('grime', o.x0 - 0.1, o.y1 - 0.2, o.x1 + 0.1, Math.min(c.h, o.y1 + 0.6), z, { seed: r(25) });
    } else if (way === 'barred') {
      w.stream('detail').surface(Mat.rust, 0xffffff, { wear: 0.8 });
      barsUp(w, o.x0 + 0.04, o.x1 - 0.04, o.y0 - 0.03, o.y1 + 0.03, z + 0.05, 0.09 + 0.05 * lot.rnd(53), 0.012);
      for (const v of [o.y0 + 0.1, o.y1 - 0.12]) w.box(o.x0 - 0.02, v, z + 0.03, o.x1 + 0.02, v + 0.02, z + 0.05, 'k');
    } else if (way === 'tin') tin(w, p);
  },

  boarded(w, { b, o, z, frame, lot }) {
    const { r, way } = b;
    casing(w, o, z, frame);
    const deep = z - REVEAL + 0.05;
    const n = Math.max(2, Math.round((o.y1 - o.y0) / 0.2));
    if (way === 'tarred') w.surface(Mat.boxProfile, 0x3a3b3c, { wear: 0.9 }).rect(o.x0, o.y0, o.x1, o.y1, deep);
    else {
      w.surface(Mat.darkMetal, 0x0e0e0e).rect(o.x0, o.y0, o.x1, o.y1, deep - 0.03);
      for (let i = 0; i < n; i++) w.surface(Mat.timber, shade(0xa89880, -0.4 * r(30 + i)), { wear: 0.9 }).rect(o.x0 - 0.02 * r(40 + i), o.y0 + ((o.y1 - o.y0) * i) / n + 0.012, o.x1, o.y0 + ((o.y1 - o.y0) * (i + 1)) / n, deep);
    }
    if (way === 'cross') w.surface(Mat.wood, lot.timber).quad([o.x0, o.y0, z + 0.01], [o.x0 + 0.09, o.y0, z + 0.01], [o.x1, o.y1, z + 0.01], [o.x1 - 0.09, o.y1, z + 0.01]);
  },

  door: (w, { lot, o, z }) => doorUnit(w, o, mixColor(lot.paint, 0x5a5248, 0.4), TUNGSTEN, z, REVEAL),

  /** Passage behind a rail, sliding doors along it. */
  veranda(w, { c, lot, b, o, z, seed, frame }) {
    const { r, way } = b;
    const wide = o.x1 - o.x0;
    if (way === 'glazed') {
      // Closed off with whatever sashes were left from another house.
      const y = 0.75;
      w.stream('core').surface(Mat.planks, 0xc0b098, { wear: 0.85 }).rect(o.x0, o.y0, o.x1, y, z - 0.05);
      const n = Math.max(2, Math.round(wide / (0.8 + 0.4 * r(21))));
      for (let i = 0; i < n; i++) glazing(w, { x0: o.x0 + (wide * i) / n, x1: o.x0 + (wide * (i + 1)) / n, y0: y, y1: o.y1 }, z - 0.06, { frame, seed: Math.max(0, seed - (r(30 + i) < 0.3 ? 0.4 : 0.01 * i)), wear: 0.7, mat: r(40 + i) < 0.3 ? Mat.glassFrosted : Mat.window });
      return;
    }
    nook(w, { x0: o.x0, x1: o.x1, y0: o.y0, y1: o.y1, z0: z - REVEAL, depth: VERANDA, wall: Mat.planks, wallColor: 0xb0a088, floor: Mat.planks, floorColor: 0x8a7a66, ceiling: 0x6a5e4e });
    const back = z - REVEAL - VERANDA + 0.03;
    const n = Math.max(2, Math.round(wide / 0.95));
    for (let i = 0; i < n; i++) {
      const [a, q] = [o.x0 + (wide * i) / n + 0.04, o.x0 + (wide * (i + 1)) / n - 0.02];
      if (r(30 + i) < 0.2) w.surface(Mat.planks, 0xa89880, { wear: 0.8 }).rect(a, 0.08, q, 2.05, back + 0.02);
      else glazing(w, { x0: a, x1: q, y0: 0.35, y1: 2.05 }, back, { frame, seed: Math.max(0, seed - (r(40 + i) < 0.35 ? 0.5 : 0)), glow: seed > 0.8 && r(40 + i) >= 0.35 ? 0.06 : 0, wear: 0.6, mat: Mat.glassFrosted });
    }
    w.stream('detail').surface(Mat.wood, lot.timber, { wear: 0.85 });
    const top = 0.78 + 0.2 * lot.rnd(54);
    for (const y of [0.16, top]) w.box(o.x0, y, z - 0.075, o.x1, y + 0.045, z - 0.025, 'klr');
    if (lot.rnd(55) < 0.5) barsUp(w, o.x0 + 0.05, o.x1 - 0.05, 0.18, top, z - 0.05, 0.12 + 0.05 * lot.rnd(56), 0.022);
    else for (const y of [0.36, 0.56]) w.box(o.x0, y, z - 0.065, o.x1, y + 0.03, z - 0.035, 'klr');
    w.stream('core').surface(Mat.wood, lot.timber, { wear: 0.8 });
    for (let i = 1, k = Math.round(wide / (1.6 + 0.6 * lot.rnd(57))); i < k; i++) w.box(o.x0 + (wide * i) / k - 0.05, o.y0, z - 0.1, o.x0 + (wide * i) / k + 0.05, o.y1, z, 'tb');
    if (way === 'washing') laundry(w, o.x0 + 0.15 + wide * 0.25 * r(22), o.x1 - 0.15 - wide * 0.25 * r(23), o.y1 - 0.08, z - 0.3, (k) => r(50 + k), 0.8);
    else if (way === 'blinds') {
      const k = Math.max(2, Math.round(wide / 1.1));
      for (let i = 0; i < k; i++) if (r(60 + i) < 0.72) reed(w, { x0: o.x0 + (wide * i) / k + 0.06, x1: o.x0 + (wide * (i + 1)) / k - 0.06, y0: 0.4, y1: o.y1 - 0.06 }, z - 0.07, 0.25 + 0.75 * r(66 + i), r(72 + i));
    } else if (way === 'part') {
      const a = r(24) < 0.5 ? o.x0 : o.x1 - wide * 0.4;
      w.stream('core').surface(r(25) < 0.5 ? Mat.corrugated : Mat.planks, 0x9a9484, { wear: 0.9 }).rect(a, o.y0, a + wide * 0.4, o.y1, z - 0.02);
    }
    if (seed > 0.45 && c.level < 9) {
      w.prop('bulb_bare', (o.x0 + o.x1) / 2, o.y1, z - 0.5, { glow: 0.9 });
      if (c.level % 2 === 0) w.light('point', (o.x0 + o.x1) / 2, o.y1 - 0.5, z - 0.5, { color: TUNGSTEN, power: 45, w: 0.1, shadow: 0.4, range: 5 });
    }
  },

  /** Window of a storehouse: plaster shutters a hand thick, stepped like the door of a safe. */
  vault(w, { b, o, z, seed, lot }) {
    const { r, way } = b;
    const wide = o.x1 - o.x0;
    const deep = z - REVEAL;
    w.stream('core').surface(lot.main.mat, shade(lot.main.color, 0.06), { wear: 0.7 });
    const t = 0.1;
    w.box(o.x0 - t, o.y0 - t, z, o.x0, o.y1 + t, z + 0.06, 'k').box(o.x1, o.y0 - t, z, o.x1 + t, o.y1 + t, z + 0.06, 'k').box(o.x0, o.y1, z, o.x1, o.y1 + t, z + 0.06, 'klr').box(o.x0 - t - 0.03, o.y0 - t, z, o.x1 + t + 0.03, o.y0, z + 0.1, 'k');
    const leaf = (hinge: number, s: number, open: boolean) => {
      w.surface(lot.main.mat, shade(lot.main.color, -0.05), { wear: 0.85 });
      const [a, q] = open ? (s < 0 ? [hinge - t - wide / 2, hinge - t] : [hinge + t, hinge + t + wide / 2]) : s < 0 ? [o.x0, o.x0 + wide / 2 - 0.01] : [o.x1 - wide / 2 + 0.01, o.x1];
      const y = open ? z + 0.075 : z - 0.02;
      w.box(a, o.y0 + 0.01, open ? z : deep, q, o.y1 - 0.01, y, 'k').box(a + 0.05, o.y0 + 0.06, y, q - 0.05, o.y1 - 0.06, y + 0.025, 'k');
      w.stream('detail').surface(Mat.rust, 0xffffff).box((a + q) / 2 - 0.02, (o.y0 + o.y1) / 2 - 0.05, y, (a + q) / 2 + 0.02, (o.y0 + o.y1) / 2 + 0.05, y + 0.05, 'k').stream('core');
    };
    if (way !== 'shut') glazing(w, o, deep + 0.02, { frame: 0x2f2c2a, seed, wear: 0.7 });
    leaf(o.x0, -1, way !== 'shut');
    leaf(o.x1, 1, way === 'open' || way === 'barred');
    if (way === 'barred') barsUp(w.stream('detail').surface(Mat.darkMetal, 0x2a2826), o.x0 + 0.03, o.x1 - 0.03, o.y0, o.y1, z - 0.03, 0.09, 0.016);
    w.decal('leak', o.x0 - 0.05, Math.max(0, o.y0 - 1), o.x1 + 0.05, o.y0 - t, z, { seed: r(26) });
  },

  /** Upright sash in a rendered front. */
  tall(w, { b, o, z, seed, frame, lot, c }) {
    const { r, way } = b;
    const deep = z - REVEAL;
    const light = o.y0 + (o.y1 - o.y0) * 0.68;
    if (way === 'boarded') w.stream('core').surface(Mat.plywood, 0x8f8876, { wear: 0.9 }).rect(o.x0, o.y0, o.x1, o.y1, deep + 0.05);
    else if (way === 'cooler') {
      const y = o.y0 + 0.55;
      glazing(w, { ...o, y0: y }, deep, { frame, seed, wear: 0.6 });
      w.surface(Mat.plywood, 0x8a8576, { wear: 0.8 }).rect(o.x0, o.y0, o.x1, y, deep + 0.03);
      const m = (o.x0 + o.x1) / 2;
      w.stream('detail').surface(Mat.galvanised, 0xb8b2a2, { wear: 0.8 }).box(m - 0.3, o.y0 + 0.06, deep, m + 0.3, y - 0.06, z + 0.22, 'k').surface(Mat.grate, 0x3a3c3a).rect(m - 0.26, o.y0 + 0.1, m + 0.26, y - 0.1, z + 0.222);
      w.decal('leak', m - 0.3, Math.max(0, o.y0 - 0.9), m + 0.3, o.y0, z, { seed: r(26) });
    } else glazing(w, o, deep, { frame, seed, wear: 0.6, mat: way === 'film' ? Mat.glassFrosted : Mat.window });
    w.stream('core').surface(Mat.wood, frame, { wear: 0.6 }).box(o.x0, light, deep, o.x1, light + 0.06, deep + 0.05, 'klr');
    // Moulded surround and a sill on brackets.
    w.surface(lot.main.mat, shade(lot.main.color, 0.1), { wear: 0.8 });
    const t = 0.05 + 0.05 * lot.rnd(58);
    w.box(o.x0 - t, o.y0, z, o.x0, o.y1 + t, z + 0.035, 'kb').box(o.x1, o.y0, z, o.x1 + t, o.y1 + t, z + 0.035, 'kb').box(o.x0, o.y1, z, o.x1, o.y1 + t, z + 0.035, 'klr').box(o.x0 - t - 0.03, o.y0 - 0.09, z, o.x1 + t + 0.03, o.y0, z + 0.12, 'k');
    if (lot.rnd(59) < 0.4) w.box(o.x0 - t - 0.04, o.y1 + t + 0.08, z, o.x1 + t + 0.04, o.y1 + t + 0.16, z + 0.14, 'k');
    if (way === 'awning' && c.opposite >= 3) canvasAwning(w, o.x0 - 0.1, o.x1 + 0.1, o.y1 + 0.05, 0.55 + 0.2 * r(27), 0.14, mixColor([0x6b2f28, 0x2f3d55, 0x3f5148, 0x7a5a34][Math.floor(r(28) * 4)]!, 0x807868, 0.25), 0.9);
    else if (way === 'sill') for (let i = 0, x = o.x0 + 0.12; x < o.x1 - 0.05; i++, x += 0.26) w.prop(r(30 + i) < 0.5 ? 'fern' : 'potted_plant_small', x, o.y0, z + 0.05, { yaw: r(34 + i) * 6, scale: r(30 + i) < 0.5 ? 0.45 : 0.9, seed: r(38 + i) });
  },

  /** Steel windows of a bar that would rather not be looked into. */
  strip(w, { b, o, z, seed, frame, lot }) {
    const { r, way } = b;
    const wide = o.x1 - o.x0;
    const n = Math.max(2, Math.round(wide / (0.7 + 0.5 * lot.rnd(60))));
    const odd = Math.floor(r(21) * n);
    for (let i = 0; i < n; i++) {
      const q = { ...o, x0: o.x0 + (wide * i) / n, x1: o.x0 + (wide * (i + 1)) / n };
      const film = way === 'filmed' || way === 'posters' || (way === 'split' && i <= odd);
      if (way === 'boarded' && i === odd) w.stream('core').surface(Mat.plywood, 0x8f8a7c, { wear: 0.8 }).rect(q.x0, q.y0, q.x1, q.y1, z - REVEAL + 0.03);
      else glazing(w, q, z - REVEAL, { frame, seed: Math.max(0, seed - i * 0.003), wear: 0.6, mat: film ? Mat.glassFrosted : Mat.window });
      if (way === 'posters' && r(30 + i) < 0.7) w.decal('poster', q.x0 + 0.08, q.y0 + 0.1, q.x1 - 0.08, q.y1 - 0.12 - 0.3 * r(36 + i), z - REVEAL + 0.012, { seed: r(42 + i) });
    }
    w.stream('detail').surface(Mat.chippedPaint, frame, { wear: 0.7 });
    for (let i = 1; i < n; i++) w.box(o.x0 + (wide * i) / n - 0.025, o.y0, z - REVEAL, o.x0 + (wide * i) / n + 0.025, o.y1, z - 0.03, 'ktb');
    w.stream('core').surface(Mat.concrete, 0x8f8b82, { wear: 0.8 }).box(o.x0 - 0.05, o.y0 - 0.07, z, o.x1 + 0.05, o.y0, z + 0.08, 'k');
  },

  /** Landing of the open stairs: a steel door, a lit name, crates nobody took down. */
  landing(w, { c, lot, b, o, z }) {
    const { r, way } = b;
    const wide = o.x1 - o.x0;
    nook(w, { x0: o.x0, x1: o.x1, y0: o.y0, y1: o.y1, z0: z - REVEAL, depth: VERANDA, wall: Mat.plaster, wallColor: 0x8d8a7c, floor: Mat.concreteFloor, floorColor: 0x6d6a62 });
    const back = z - REVEAL - VERANDA;
    const a = r(21) < 0.5 ? o.x0 + 0.1 : o.x1 - 0.88;
    w.stream('core').surface(r(22) < 0.5 ? Mat.chippedPaint : Mat.paintedWood, mixColor(lot.paint, [0x7a3a34, 0x3a4a5c, 0x6a6a60, 0x40544a][Math.floor(r(23) * 4)]!, 0.6), { wear: 0.6 }).rect(a, o.y0, a + 0.78, 2.02, back + 0.02);
    w.stream('detail').surface(Mat.chippedPaint, lot.paint, { wear: 0.85 });
    for (const y of [0.12, 0.98]) w.box(o.x0, y, z - 0.07, o.x1, y + 0.04, z - 0.03, 'klr');
    barsUp(w, o.x0 + 0.05, o.x1 - 0.05, 0.14, way === 'caged' ? o.y1 : 0.98, z - 0.05, 0.13, 0.014);
    if (way === 'crates') w.prop('crate_plastic_yellow', o.x1 - 0.3, 0.02, z - 0.35, { yaw: 0.1, seed: r(24) }).prop('crate_plastic_red', o.x1 - 0.28, 0.27, z - 0.35, { yaw: -0.1, seed: r(25) });
    if (way === 'dark') return;
    batten(w, (o.x0 + o.x1) / 2, o.y1, z - 0.5, Math.min(0.6, wide - 0.2), { glow: 0.42, color: r(26) < 0.5 ? 0xffe0b0 : 0xeafff0, light: c.level < 9, mode: r(27) < 0.1 ? 2 : 1 });
    if (r(28) < 0.75 && c.opposite >= 3) wallSign(w, 'wide', signSeed(c, c.level * 4 + c.wall.edge), (o.x0 + o.x1) / 2, 0.42, 0.42, wide - 0.1, r(30) < 0.5 ? 0xffd9a8 : r(30) < 0.75 ? c.swatch.neon : c.swatch.neon2, 0.36, z - 0.02, { tags: ['drink', 'play', 'food'], color: undefined });
  },

  /** Low latticed slot under the ceiling of the storey, as long as the house. */
  band(w, { b, o, z, seed, lot, frame }) {
    const { r, way } = b;
    casing(w, o, z, lot.timber, 0.05);
    const deep = z - REVEAL + 0.02;
    const wide = o.x1 - o.x0;
    const n = Math.max(2, Math.round(wide / 1.1));
    for (let i = 0; i < n; i++) glazing(w, { ...o, x0: o.x0 + (wide * i) / n, x1: o.x0 + (wide * (i + 1)) / n }, deep, { frame, seed: Math.max(0, seed - (r(30 + i) < 0.4 ? 0.45 : 0)), wear: 0.7, mat: r(40 + i) < 0.5 ? Mat.glassFrosted : Mat.window });
    w.stream('detail').surface(Mat.wood, lot.timber, { wear: 0.8 });
    const gap = 0.09 + 0.07 * lot.rnd(52);
    if (way === 'bars') barsUp(w, o.x0 + 0.05, o.x1 - 0.05, o.y0, o.y1, z, gap, 0.034);
    else if (way === 'half') {
      const left = r(21) < 0.5;
      barsUp(w, left ? o.x0 + 0.05 : (o.x0 + o.x1) / 2, left ? (o.x0 + o.x1) / 2 : o.x1 - 0.05, o.y0, o.y1, z, gap, 0.034);
    } else for (let i = 1; i < n * 2; i++) w.box(o.x0 + (wide * i) / (n * 2) - 0.018, o.y0, deep, o.x0 + (wide * i) / (n * 2) + 0.018, o.y1, deep + 0.03, 'ktb');
  },
};

/** Reed blind let down over part of an opening. */
function reed(w: MeshWriter, o: Hole, z: number, share: number, seed: number): void {
  w.stream('detail').surface(Mat.fabric, shade(REED, (seed - 0.5) * 0.4), { wear: 0.8 });
  cloth(w, o.x0 - 0.02, o.x1 + 0.02, o.y1 + 0.03, (o.y1 - o.y0) * share, z + 0.06, { folds: 0.5, depth: 0.012, lean: 0.04, seed });
}

/** A bent sheet over the window. */
function tin(w: MeshWriter, { lot, b, o, z }: Place): void {
  const v = b.r(33);
  pent(w, o.x0 - 0.12, o.x1 + 0.12, o.y1 + 0.26, 0.3 + 0.18 * b.r(34), 0.1 + 0.08 * v, 'tin', v < 0.5 ? 0xffffff : mixColor(lot.paint, 0x7a7d74, 0.5), lot.timber, v, z);
}

/** Patches, stains and machines on a wall without a window. */
function bare(w: MeshWriter, c: WallCtx, h: House, b: Bay): void {
  const { r, way } = b;
  const width = b.x1 - b.x0;
  const z = h.z;
  w.decal('leak', b.x0 + width * 0.15, 0.2, b.x0 + width * 0.85, c.h - 0.2, z, { seed: r(21) });
  if (c.rise > 1 || width < 0.7) return;
  const m = b.x0 + 0.45 + r(22) * Math.max(0, width - 0.9);
  if (way === 'sheet') {
    // Nailed over a hole.
    const [half, y, high] = [Math.min(width / 2 - 0.05, 0.3 + 0.25 * r(23)), 0.5 + r(24) * 0.9, 0.7 + 0.7 * r(25)];
    const x = Math.min(b.x1 - half - 0.05, Math.max(b.x0 + half + 0.05, m));
    w.stream('core').surface(r(26) < 0.5 ? Mat.rustCorrugated : Mat.boxProfile, r(26) < 0.5 ? 0xffffff : 0x7d8078, { wear: 0.9 }).box(x - half, y, z, x + half, y + high, z + 0.02, 'k');
    w.decal('rust', x - half + 0.05, y - 0.9, x - half + 0.3, y, z, { seed: r(27) });
  } else if (way === 'vent' && c.opposite >= 2.5) {
    if (width > 1) flue(w, m, Math.max(0, z) + 0.17, 0.5, 1.6 + r(28) * 0.8, 0.22, 'cowl');
    w.prop('vent_fan', m, 0.4, z, { wear: 1, seed: r(29) }).decal('grime', m - 0.5, 0.1, m + 0.5, 1.6, z, { seed: r(29) });
  } else if (way === 'patch') w.stream('core').surface(r(24) < 0.4 ? Mat.plywood : Mat.plaster, shade(h.skin.color, 0.14 * r(25)), { wear: 0.9 }).rect(b.x0 + 0.1, 0.4 + r(23), b.x0 + 0.1 + (width - 0.2) * (0.5 + 0.5 * r(26)), 1.2 + r(23) + 0.6 * r(27), z + 0.006);
  else if (way === 'ladder' && width > 0.9) w.prop('ladder', m, 0.3, Math.max(0, z) + 0.12, { wear: 0.9 });
}

function cooler(w: MeshWriter, h: House, b: Bay): void {
  const o = b.hole;
  if (!o || b.ac === 'none') return;
  const { r } = b;
  const z = Math.max(0, h.z);
  if (b.ac === 'below') airCon(w, (o.x0 + o.x1) / 2 + (r(35) - 0.5) * 0.3, o.y0 - 1.02, z, r(36), r(37) < 0.7);
  else {
    const right = b.x1 - o.x1 > o.x0 - b.x0;
    airCon(w, right ? (o.x1 + b.x1) / 2 : (b.x0 + o.x0) / 2, 0.05 + r(38), z, r(36), r(37) < 0.7);
  }
}

/** Names on brackets over the lane. A block of bars has one for each floor. */
function blade(w: MeshWriter, c: WallCtx, lot: Lot, list: readonly House[]): void {
  const e = c.wall.edge;
  if (c.opposite < 5 || c.rise > 0) return;
  const share = lot.kind === 'block' ? 0.7 : c.level === 2 ? 0.4 : c.level < 5 ? 0.16 : 0;
  const v = c.frnd(e, 540 + c.level);
  if (v > share) return;
  const i = lot.kind === 'block' ? (lot.rnd(24) < 0.5 ? 0 : list.length) : Math.floor(c.frnd(e, 550 + c.level) * (list.length + 1));
  const x = Math.min(c.w - 0.3, Math.max(0.3, i ? list[i - 1]!.x1 : 0));
  const warm = c.frnd(e, 560 + c.level);
  bladeSign(w, signSeed(c, e * 31 + c.level), x, 0.15 + 0.3 * v, 1.1 + 1.1 * c.frnd(e, 580 + c.level), 0.85, warm < 0.5 ? 0xffe0b4 : warm < 0.8 ? c.swatch.neon : c.swatch.neon2, warm < 0.75 ? 0.36 : 0, 0, { color: undefined });
}
