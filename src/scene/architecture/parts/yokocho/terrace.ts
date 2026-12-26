import { Mat, type MeshWriter } from '../../../../engine';
import type { Town } from '../../../../model';
import type { RoofCtx } from '../../context';
import { furnishRoof, type RoofRules, roofscape } from '../../plan';
import { buildingOf, bulb, centreFrame, type Deck, edgeOut, type Form, formOf, houseRoof, laundry, lantern, mixColor, openEdge, parapet, pitchOf, roofSign, shack, shade, stairHead, TUNGSTEN, wire } from '../common';
import { crownOf, houseAt, type Lot, lotOf, TALL } from './house';

const FORMS: readonly Form[] = ['ridge', 'flat', 'ridge', 'slope', 'ridge', 'steps', 'ridge', 'barrel', 'flat', 'slope'];
/** Over concrete. */
const TALLS: readonly Form[] = ['flat', 'steps', 'slope', 'flat', 'teeth', 'flat', 'barrel', 'steps'];
/** Ridges run on over the lane, from house to house; a tall one has them only over floors of timber. */
function roofOf(town: Town, cell: number, level: number): Form {
  const b = buildingOf(town, cell, level);
  if (level < TALL) return formOf(b, FORMS);
  const crown = crownOf(houseAt(town.grid, b, cell));
  return crown === 'timber' ? 'ridge' : crown === 'bar' ? 'flat' : formOf(b, TALLS);
}
export const isFlat = (town: Town, cell: number, level: number): boolean => roofOf(town, cell, level) !== 'ridge';
/** Height of the slopes that stop at the walls of their house. */
export const lonePitch = (town: Town, cell: number, level: number): number => pitchOf(buildingOf(town, cell, level), roofOf(town, cell, level));

const TIN = [[Mat.rustCorrugated, 0xffffff], [Mat.corrugated, 0x7c8078], [Mat.boxProfile, 0x5f7064], [Mat.corrugated, 0x6b5b52]] as const;

/** What a landlord puts on a roof that nobody but the lift engineer visits. */
const SUMMIT: RoofRules = {
  main: ['tower', 'units', 'stairs', 'mast', 'tower', 'annex', 'units', 'shelter'],
  rest: [['tank', 3], ['units', 3], ['extract', 2.4], ['stacks', 1.6], ['aerials', 1.4], ['washing', 0.6]],
  share: [0.2, 0.6],
};

/** Flat roof between the pitched ones: a bar in the open, a shed, somebody's garden, tanks. */
export function terrace(w: MeshWriter, c: RoofCtx): void {
  const lot = lotOf(c);
  const r = (k: number) => c.crnd(840 + k);
  const form = c.reserved ? 'flat' : roofOf(c.town, c.cell, c.level);
  if (form === 'flat' || form === 'steps') {
    w.surface(r(0) < 0.5 ? Mat.bitumen : Mat.galvanised, r(0) < 0.5 ? 0x84807a : 0x8b867a, { wear: 0.9 }).slab(c.foot, c.y);
    rim(w, c, lot);
  }
  if (form !== 'flat') {
    const [mat, color] = TIN[Math.floor(c.building.rnd(78) * TIN.length)]!;
    const deck = houseRoof(w, c, form, { wall: lot.second, slab: 0x8a857a, paint: lot.paint, frame: 0x6f6a60, laid: { as: 'sheet', mat, color }, joins: (n) => roofOf(c.town, n, c.level) === form });
    if (deck && c.headroom > 8) lid(w, c, deck, lot);
    return;
  }
  if (c.reserved || c.headroom < 5) return;
  const bar = lot.tower && crownOf(houseAt(c.town.grid, c.building, c.cell)) === 'bar';
  if (lot.tower && !bar) return summit(w, c, lot);
  const { hx, hz } = centreFrame(w, c.foot, c.y, Math.floor(r(1) * 4));
  const [ax, az] = [hx - 0.4, hz - 0.4];
  if (ax < 1.1 || az < 1.1) return;
  const use = bar ? 0 : r(2);
  if (use < 0.42) {
    stairHead(w, c, -ax + 0.9, -az + 0.95, 1.6, 1.8, 2.25, lot.second.mat, lot.second.color, lot.paint);
    for (let i = 0, n = 1 + Math.floor(r(3) * 2.5) + (bar ? 2 : 0); i < n; i++) {
      const [x, z] = [ax - 0.6 - 1.3 * (i % 2), az - 0.6 - 1.2 * Math.floor(i / 2)];
      w.prop(r(4) < 0.5 ? 'table_bistro' : 'barrel_steel', x, 0, z, { yaw: r(5 + i), wear: 0.8 }).prop('stool_plastic', x + 0.5, 0, z + 0.1, { yaw: i }).prop('stool_plastic', x - 0.4, 0, z - 0.3, { yaw: i + 1 });
    }
    w.stream('detail').surface(Mat.timber, lot.timber, { wear: 0.8 });
    const posts = [[-ax + 0.1, az], [ax, az], [ax, -az]] as const;
    for (const [x, z] of posts) w.tube([[x, 0, z], [x, 2.2, z]], 0.025, 5);
    for (let i = 0; i < 2; i++) {
      const [[x0, z0], [x1, z1]] = [posts[i]!, posts[i + 1]!];
      w.surface(Mat.rubber, 0x17181a);
      wire(w, [x0, 2.18, z0], [x1, 2.18, z1], 0.16, 0.007);
      for (let k = 1; k < 4; k++) lantern(w, x0 + ((x1 - x0) * k) / 4, 2.04, z0 + ((z1 - z0) * k) / 4, 0.1, 0.24, r(20 + i) < 0.6 ? 0xd2452a : 0xffcf94, k === 2 ? 0.8 : 0);
    }
  } else if (use < 0.62) {
    const [sx, sz] = [Math.min(3.2, ax * (1.1 + 0.6 * r(3))), Math.min(2.4, az * (0.9 + 0.4 * r(4)))];
    shack(w, -ax + sx / 2 + 0.1, -az + sz / 2 + 0.15, sx, sz, 2 + 0.4 * r(5), mixColor(lot.paint, 0x7f7c72, 0.5), (i) => r(30 + i));
    w.prop('antenna_tv', ax - 0.2, 0, -az + 0.2, { yaw: r(6) * 6, wear: 0.8 });
  } else if (use < 0.83) {
    // Everything green the lane has no room for.
    const plants = ['pachira', 'fern_large', 'potted_plant_tall', 'shrub', 'potted_plant_broad', 'planter_box_long'] as const;
    for (let i = 0; i < 7; i++) w.prop(plants[Math.floor(r(50 + i) * 6)]!, -ax + (i % 4) * ((2 * ax) / 3.4) + r(57 + i) * 0.3, 0, -az + Math.floor(i / 4) * 0.9 + r(64 + i) * 0.3, { yaw: r(71 + i) * 6, seed: r(64 + i) });
    w.prop('chair_bistro', ax - 0.6, 0, az - 0.6, { yaw: -2.2 });
    washing(w, ax, az, r);
  } else {
    w.prop('water_tank', -ax + 0.7, 0, -az + 0.7, { seed: r(7), wear: 0.8, yaw: r(8) * 6 }).prop('ac_condenser', ax - 0.6, 0, -az + 0.6, { seed: r(9), wear: 0.8 });
    if (r(10) < 0.5) w.prop('ac_condenser', ax - 1.8, 0, -az + 0.6, { seed: r(11), wear: 0.9 });
    washing(w, ax, az, r);
  }
}

function lid(w: MeshWriter, c: RoofCtx, deck: Deck, lot: Lot): void {
  const { hx, hz } = centreFrame(w, deck.foot, deck.y, Math.floor(4 * c.crnd(844)));
  if (hx > 0.9 && hz > 0.9) furnishRoof(w, roofscape(c, { ...SUMMIT, main: ['tank', 'aerials', 'units', 'stacks', 'extract', 'washing'], share: [0.1, 0.4] }, hx, hz), { wall: lot.second, slab: 0x8a857a, paint: lot.paint, frame: 0x85877f, roof: c });
}

/** Lift motor, tanks, the ducts of every kitchen below, and a sign that pays for them. */
function summit(w: MeshWriter, c: RoofCtx, lot: Lot): void {
  const r = (k: number) => c.crnd(840 + k);
  const edge = openEdge(c, Math.max(0, c.building.aspects.indexOf('front')));
  if (edge >= 0 && c.headroom > 12 && (lot.tower?.signs === 'roof' || r(0) < 0.12)) {
    w.push();
    roofSign(w, c, edge, c.y, 1.4 + 0.8 * r(1), r(2), r(3) < 0.5 ? c.swatch.neon : c.swatch.neon2);
    w.pop();
  }
  const { hx, hz } = centreFrame(w, c.foot, c.y, Math.floor(r(4) * 4));
  if (hx > 1.5 && hz > 1.5) furnishRoof(w, roofscape(c, SUMMIT, hx - 0.25, hz - 0.25), { wall: lot.second, slab: 0x8a857a, paint: lot.paint, frame: 0x85877f, roof: c });
}

function washing(w: MeshWriter, ax: number, az: number, r: (k: number) => number): void {
  if (ax < 1.3) return;
  w.stream('detail').surface(Mat.timber, 0x8c7b52, { wear: 0.7 });
  const z = az * (0.3 + 0.4 * r(12));
  for (const x of [-ax + 0.2, ax - 0.2]) w.tube([[x, 0, z], [x, 1.95, z]], 0.024, 5);
  w.tube([[-ax + 0.1, 1.9, z], [ax - 0.1, 1.9, z]], 0.014, 5);
  laundry(w, -ax + 0.4, ax - 0.4, 1.89, z, (i) => r(80 + i), 0.8);
  if (r(13) > 0.6) return;
  // Somebody left the light on.
  const x = ax - 0.2;
  w.stream('detail').surface(Mat.timber, 0x8c7b52, { wear: 0.7 }).tube([[x, 1.9, z], [x, 2.3, z], [x - 0.3, 2.3, z]], 0.018, 4);
  w.prop('bulb_bare', x - 0.28, 2.29, z, { glow: 1 });
  bulb(w, x - 0.28, 1.78, z, TUNGSTEN, 60, { w: 0.1, range: 6, shadow: 0.3 });
}

/** Its edge: a wall under a course of tiles, a timber rail, or a front that pretends to be a storey higher. */
function rim(w: MeshWriter, c: RoofCtx, lot: Lot): void {
  const kind = lot.tower ? 'coped' : lot.kind === 'front' ? 'false' : (['tiled', 'rail', 'coped'] as const)[Math.floor(c.building.rnd(75) * 3)]!;
  const wall = lot.kind === 'tin' ? lot.second : lot.main;
  const height = kind === 'rail' ? 0.2 : (lot.tower ? 0.6 : 0.5) + (lot.tower ? 0.8 : 0.35) * c.building.rnd(76);
  parapet(w, c, c.y, { height, thick: 0.14, mat: wall.mat, color: shade(wall.color, -0.06), cap: kind === 'tiled' ? 0x5c6064 : 0x8a857a });
  for (let k = 0; k < 4; k++) {
    if (c.edges[k] !== 'open') continue;
    w.push();
    const l = edgeOut(w, c.foot, k, c.y);
    if (kind === 'rail') {
      w.stream('detail').surface(Mat.wood, lot.timber, { wear: 0.9 });
      const n = Math.max(2, Math.round(l / 1.3));
      for (let i = 0; i <= n; i++) w.box((l * i) / n - 0.04, 0.3, -0.12, (l * i) / n + 0.04, 1.12, -0.04, 'b');
      for (const y of [0.62, 1.06]) w.box(0, y, -0.1, l, y + 0.06, -0.06, 'lr');
    } else if (kind === 'false' && c.building.aspects[k] === 'front' && l > 2) {
      // Stepped gable of render on a timber back.
      const [m, a, b] = [l / 2, l * (0.2 + 0.1 * lot.rnd(61)), height + 0.7 + 0.7 * lot.rnd(62)];
      w.stream('core').surface(wall.mat, wall.color, { wear: 0.85 }).box(m - a * 1.5, height + 0.08, -0.13, m + a * 1.5, height + (b - height) * 0.5, -0.01, 'b').box(m - a, height + (b - height) * 0.5, -0.13, m + a, b, -0.01, 'b');
      w.surface(Mat.concrete, 0x8a857a, { wear: 0.8 }).box(m - a - 0.05, b, -0.17, m + a + 0.05, b + 0.08, 0.05, '');
      w.stream('detail').surface(Mat.wood, lot.timber, { wear: 0.9 });
      for (const x of [m - a * 0.6, m + a * 0.6]) w.tube([[x, 0, -1], [x, b - 0.2, -0.14]], 0.03, 4);
    }
    w.pop();
  }
}
