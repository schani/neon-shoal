import { Mat, type MeshWriter } from '../../../../engine';
import type { WallCtx } from '../../context';
import { type Act, did, lerp, litness, type Opening } from '../../plan';
import { barsUp, batten, canvasAwning, cloth, doorUnit, glazing, type Hole, laundry, mixColor, nook, pick, roomBehind, shade, signSeed, TUNGSTEN, wallSign } from '../common';
import { pent } from './eaves';
import { casing, type Lot } from './house';
import type { Light } from './rules';
import { arch, caged, closed, curtain, deck, filmOf, gutted, joints, lettered, louvre, portal, shaft, slot } from './fronts';

export type Room = Opening<Light>;
type Draw = (w: MeshWriter, c: WallCtx, o: Room, lot: Lot) => void;

const REED = 0x8c7d56;
const BEDDING = [0xb8b2a2, 0x8a5a50, 0x6a7a88, 0xa8956a, 0x7a8a72] as const;
const STEEL = [0x85877f, 0x6f6a5e, 0x9a968c, 0x5f6a64] as const;

const FRAMES = [0x85877f, 0x3b3a38, 0x5f6a64, 0x8a7a62] as const;
/** Sashes as the house came with them; a third of the tenants have bought others since. */
const frameOf = (o: Room, lot: Lot): number => (o.tenant.r(20) < 0.3 ? pick(STEEL, o.tenant.taste) : lot.framed || lot.rnd(50) < 0.3 ? shade(lot.timber, 0.06 + 0.1 * o.r(31)) : pick(FRAMES, lot.rnd(51)));
const lookOf = (o: Room, lot: Lot) => ({ frame: frameOf(o, lot), seed: litness(o), wear: 0.4 + 0.5 * o.tenant.neglect });

/** Whoever left had it nailed shut: boards, a cross, tarred sheet. False if nobody did. */
function planked(w: MeshWriter, o: Room, lot: Lot): boolean {
  const a = did(o, 'planked');
  const tin = did(o, 'sheeted');
  if (tin) {
    const pad = (k: number) => 0.04 + 0.14 * tin.r(100 + k);
    const rust = tin.r(104) < 0.5;
    w.stream('core').surface(rust ? Mat.rustCorrugated : Mat.boxProfile, rust ? 0xffffff : mixColor(lot.paint, 0x7d8078, 0.6), { wear: 0.9 }).box(o.x0 - pad(0), o.y0 - pad(1), o.z, o.x1 + pad(2), o.y1 + pad(3), o.z + 0.02, 'k');
    return true;
  }
  if (!a) return false;
  const deep = o.z - o.reveal + 0.05;
  casing(w, o, o.z, frameOf(o, lot), 0.05, undefined, lot.joinery);
  if (a.r(100) < 0.25) w.surface(Mat.plywood, shade(0x9a8c74, -0.3 * a.r(101)), { wear: 0.9 }).rect(o.x0, o.y0, o.x1, o.y1, deep);
  else if (a.r(100) < 0.4) w.surface(Mat.boxProfile, 0x3a3b3c, { wear: 0.9 }).rect(o.x0, o.y0, o.x1, o.y1, deep);
  else {
    const n = Math.max(2, Math.round((o.y1 - o.y0) / (0.16 + 0.12 * a.r(102))));
    w.surface(Mat.darkMetal, 0x0e0e0e).rect(o.x0, o.y0, o.x1, o.y1, deep - 0.03);
    for (let i = 0; i < n; i++) w.surface(Mat.timber, shade(0xa89880, -0.4 * a.r(103 + i)), { wear: 0.9 }).rect(o.x0, o.y0 + ((o.y1 - o.y0) * i) / n + 0.012, o.x1, o.y0 + ((o.y1 - o.y0) * (i + 1)) / n, deep);
  }
  if (a.r(120) < 0.3) w.surface(Mat.wood, lot.timber).quad([o.x0, o.y0, o.z + 0.01], [o.x0 + 0.09, o.y0, o.z + 0.01], [o.x1, o.y1, o.z + 0.01], [o.x1 - 0.09, o.y1, o.z + 0.01]);
  return true;
}

/** Glass in its hole, with a fan in the upper part if a kitchen lies behind it. */
function glazed(w: MeshWriter, o: Room, lot: Lot, deep: number): void {
  const fan = did(o, 'fan');
  const dyed = did(o, 'dyed');
  const look = dyed ? { frame: filmOf(dyed, lot), seed: 0.95, mat: Mat.glassDyed } : { ...lookOf(o, lot), mat: did(o, 'film') || o.use === 'bath' ? Mat.glassFrosted : Mat.window };
  const y = fan ? o.y1 - 0.3 - 0.1 * fan.r(100) : o.y1;
  glazing(w, { ...o, y1: y }, deep, look);
  if (!fan) return;
  w.surface(Mat.plywood, 0x8f8a7c, { wear: 0.8 }).rect(o.x0, y, o.x1, o.y1, deep + 0.03);
  w.prop('vent_fan', lerp([o.x0 + 0.2, o.x1 - 0.2], fan.r(101)), (y + o.y1) / 2, deep + 0.03, { scale: 0.55 + 0.1 * fan.r(102), wear: 0.9, seed: fan.r(103) });
}

const wide: Draw = (w, c, o, lot) => {
  if (planked(w, o, lot)) return;
  const { frame, seed } = lookOf(o, lot);
  const span = o.x1 - o.x0;
  const deep = o.z - o.reveal + 0.02;
  casing(w, o, o.z, frame, lot.framed ? 0.055 : 0.035, undefined, lot.joinery);
  glazed(w, o, lot, deep);
  if (seed > 0.72 && c.level < 6) w.emit((o.x0 + o.x1) / 2, o.y0 + 0.5, o.z + 0.45, 0xffb878, 0.7);
  const shut = did(o, 'shuttered');
  if (shut) {
    // Storm boards partly drawn, the rest in their box.
    const left = shut.r(100) < 0.5;
    const part = span * (0.25 + 0.45 * shut.r(101));
    const [a, b] = left ? [o.x0, o.x0 + part] : [o.x1 - part, o.x1];
    const wood = shut.r(102) < 0.6;
    w.stream('core').surface(wood ? Mat.planks : Mat.corrugated, wood ? 0xc8b8a4 : 0x8f8d80, { wear: 0.9 }).rect(a, o.y0, b, o.y1, o.z - 0.03);
    const [u, v] = left ? [o.x0 - 0.05 - span * 0.36, o.x0 - 0.05] : [o.x1 + 0.05, o.x1 + 0.05 + span * 0.36];
    if (!o.acts.some((k) => k.at) && u > 0.1 && v < c.w - 0.1) w.box(u, o.y0 - 0.06, o.z, v, o.y1 + 0.06, o.z + 0.12, 'k');
    return;
  }
  if (lot.framed || lot.rnd(52) < 0.4) {
    w.stream('detail').surface(Mat.wood, frame, { wear: 0.7 });
    const n = Math.max(2, Math.round(span / (0.42 + 0.44 * lot.rnd(53))));
    for (let i = 1; i < n; i++) w.box(o.x0 + (span * i) / n - 0.02, o.y0, deep, o.x0 + (span * i) / n + 0.02, o.y1, deep + 0.03, 'ktb');
    const y = lerp([o.y0, o.y1], 0.3 + 0.35 * lot.rnd(54));
    if (lot.rnd(55) < 0.6) w.box(o.x0, y, deep, o.x1, y + 0.025, deep + 0.022, 'klr');
  }
};

const lattice: Draw = (w, _c, o, lot) => {
  if (planked(w, o, lot)) return;
  const { frame } = lookOf(o, lot);
  casing(w, o, o.z, frame, undefined, undefined, lot.joinery);
  glazed(w, o, lot, o.z - o.reveal + 0.02);
  const half = did(o, 'half') ?? did(o, 'shuttered');
  const top = half ? lerp([o.y0, o.y1], 0.4 + 0.35 * half.r(100)) : o.y1;
  w.stream('detail').surface(Mat.wood, frame, { wear: 0.7 });
  barsUp(w, o.x0 + 0.05, o.x1 - 0.05, o.y0, top, o.z + 0.025, 0.07 + 0.07 * lot.rnd(56), 0.022);
  for (const y of [lerp([o.y0, top], 0.12 + 0.1 * lot.rnd(57)), lerp([o.y0, top], 0.8 + 0.1 * lot.rnd(58))]) w.box(o.x0, y, o.z, o.x1, y + 0.035, o.z + 0.016, 'klr');
};

const small: Draw = (w, c, o, lot) => {
  if (planked(w, o, lot)) return;
  const { frame, seed } = lookOf(o, lot);
  casing(w, o, o.z, frame, 0.03 + 0.03 * o.tenant.r(21), undefined, lot.joinery);
  glazed(w, o, lot, o.z - o.reveal + 0.02);
  if (seed > 0.78 && c.level < 6) w.emit((o.x0 + o.x1) / 2, o.y0 + 0.3, o.z + 0.4, 0xffb878, 0.5);
};

/** Depth to be had behind an opening, clear of the reveals round the corner. */
const behind = (c: WallCtx, o: Room, most: number): number => roomBehind(c, { x0: o.x0 - 0.25, x1: o.x1 + 0.25, y0: 0, y1: 1 }, most);

/** Passage behind a rail, sliding doors along it. */
const veranda: Draw = (w, c, o, lot) => {
  const { frame, seed } = lookOf(o, lot);
  const { r, z } = o;
  const span = o.x1 - o.x0;
  const DEEP = 0.8 + 0.2 * lot.rnd(59);
  const shut = did(o, 'glazed');
  if (shut || behind(c, o, DEEP + o.reveal) < DEEP + o.reveal) {
    // Closed off with whatever sashes were left from another house.
    const t = (k: number) => (shut ? shut.r(100 + k) : r(60 + k));
    const y = 0.6 + 0.4 * t(0);
    w.stream('core').surface(t(1) < 0.6 ? Mat.planks : Mat.corrugated, t(1) < 0.6 ? 0xc0b098 : 0x8a877a, { wear: 0.85 }).rect(o.x0, o.y0, o.x1, y, z - 0.05);
    const n = Math.max(2, Math.round(span / (0.7 + 0.6 * t(2))));
    for (let i = 0; i < n; i++) glazing(w, { x0: o.x0 + (span * i) / n, x1: o.x0 + (span * (i + 1)) / n, y0: y, y1: o.y1 }, z - 0.06, { frame, seed: Math.max(0, seed - (t(3 + i) < 0.3 ? 0.4 : 0.01 * i)), wear: 0.7, mat: t(20 + i) < 0.3 ? Mat.glassFrosted : Mat.window });
    return;
  }
  const front = z - o.reveal;
  nook(w, { x0: o.x0, x1: o.x1, y0: o.y0, y1: o.y1, z0: front, depth: DEEP, wall: Mat.planks, wallColor: 0xb0a088, floor: Mat.planks, floorColor: 0x8a7a66, ceiling: 0x6a5e4e });
  const back = front - DEEP + 0.03;
  const n = Math.max(2, Math.round(span / (0.8 + 0.35 * lot.rnd(60))));
  for (let i = 0; i < n; i++) {
    const [a, b] = [o.x0 + (span * i) / n + 0.04, o.x0 + (span * (i + 1)) / n - 0.02];
    if (r(130 + i) < 0.2) w.surface(Mat.planks, 0xa89880, { wear: 0.8 }).rect(a, 0.08, b, 2.05, back + 0.02);
    else glazing(w, { x0: a, x1: b, y0: 0.2 + 0.3 * lot.rnd(61), y1: 2.05 }, back, { frame, seed: Math.max(0, seed - (r(140 + i) < 0.35 ? 0.5 : 0)), glow: seed > 0.8 && r(140 + i) >= 0.35 ? 0.06 : 0, wear: 0.6, mat: Mat.glassFrosted });
  }
  w.stream('detail').surface(Mat.wood, lot.timber, { wear: 0.85 });
  const top = 0.74 + 0.26 * lot.rnd(62);
  for (const y of [0.16, top]) w.box(o.x0, y, z - 0.075, o.x1, y + 0.045, z - 0.025, 'klr');
  if (lot.rnd(63) < 0.5) barsUp(w, o.x0 + 0.05, o.x1 - 0.05, 0.18, top, z - 0.05, 0.11 + 0.07 * lot.rnd(64), 0.022);
  else for (const y of [lerp([0.16, top], 0.33), lerp([0.16, top], 0.66)]) w.box(o.x0, y, z - 0.065, o.x1, y + 0.03, z - 0.035, 'klr');
  w.stream('core').surface(Mat.wood, lot.timber, { wear: 0.8 });
  for (let i = 1, k = Math.round(span / (1.4 + 1 * lot.rnd(65))); i < k; i++) w.box(o.x0 + (span * i) / k - 0.05, o.y0, z - 0.1, o.x0 + (span * i) / k + 0.05, o.y1, z, 'tb');
  const [wash, blinds, part] = [did(o, 'washing'), did(o, 'blinds'), did(o, 'part')];
  if (wash) laundry(w, o.x0 + 0.15 + span * 0.3 * wash.r(100), o.x1 - 0.15 - span * 0.3 * wash.r(101), o.y1 - 0.08, z - 0.3, (k) => wash.r(20 + k), 0.6 + 0.3 * wash.r(102));
  if (blinds) {
    const k = Math.max(2, Math.round(span / (0.9 + 0.5 * blinds.r(100))));
    for (let i = 0; i < k; i++) if (blinds.r(101 + i) < 0.72) reed(w, { x0: o.x0 + (span * i) / k + 0.06, x1: o.x0 + (span * (i + 1)) / k - 0.06, y0: 0.4, y1: o.y1 - 0.06 }, z - 0.07, 0.2 + 0.8 * blinds.r(110 + i), blinds.r(120 + i));
  }
  if (part) {
    const size = span * (0.28 + 0.26 * part.r(100));
    const a = part.r(101) < 0.5 ? o.x0 : o.x1 - size;
    w.stream('core').surface(part.r(102) < 0.5 ? Mat.corrugated : Mat.planks, 0x9a9484, { wear: 0.9 }).rect(a, o.y0, a + size, o.y1, z - 0.02);
  }
  if (seed > 0.45 && c.level < 9) {
    const x = lerp([o.x0, o.x1], 0.3 + 0.4 * r(70));
    w.prop('bulb_bare', x, o.y1, z - 0.5, { glow: 0.9 });
    if (c.level % 2 === 0) w.light('point', x, o.y1 - 0.5, z - 0.5, { color: TUNGSTEN, power: 45, w: 0.1, shadow: 0.4, range: 5 });
  }
};

/** Window of a storehouse: plaster shutters a hand thick, stepped like the door of a safe. */
const vault: Draw = (w, _c, o, lot) => {
  if (planked(w, o, lot)) return;
  const span = o.x1 - o.x0;
  const { z } = o;
  const deep = z - o.reveal;
  const [shut, half] = [did(o, 'shut'), did(o, 'half')];
  w.stream('core').surface(lot.main.mat, shade(lot.main.color, 0.06), { wear: 0.7 });
  const t = 0.07 + 0.06 * lot.rnd(66);
  w.box(o.x0 - t, o.y0 - t, z, o.x0, o.y1 + t, z + 0.06, 'k').box(o.x1, o.y0 - t, z, o.x1 + t, o.y1 + t, z + 0.06, 'k').box(o.x0, o.y1, z, o.x1, o.y1 + t, z + 0.06, 'klr').box(o.x0 - t - 0.03, o.y0 - t, z, o.x1 + t + 0.03, o.y0, z + 0.1, 'k');
  const leaf = (hinge: number, s: number, open: boolean) => {
    w.surface(lot.main.mat, shade(lot.main.color, -0.05), { wear: 0.85 });
    const [a, b] = open ? (s < 0 ? [hinge - t - span / 2, hinge - t] : [hinge + t, hinge + t + span / 2]) : s < 0 ? [o.x0, o.x0 + span / 2 - 0.01] : [o.x1 - span / 2 + 0.01, o.x1];
    const y = open ? z + 0.075 : z - 0.02;
    w.box(a, o.y0 + 0.01, open ? z : deep, b, o.y1 - 0.01, y, 'k').box(a + 0.05, o.y0 + 0.06, y, b - 0.05, o.y1 - 0.06, y + 0.025, 'k');
    w.stream('detail').surface(Mat.rust, 0xffffff).box((a + b) / 2 - 0.02, (o.y0 + o.y1) / 2 - 0.05, y, (a + b) / 2 + 0.02, (o.y0 + o.y1) / 2 + 0.05, y + 0.05, 'k').stream('core');
  };
  if (!shut) glazing(w, o, deep + 0.02, { ...lookOf(o, lot), frame: 0x2f2c2a });
  const beside = o.acts.some((a) => a.at);
  if (!beside || shut) leaf(o.x0, -1, !shut && (!half || half.r(100) < 0.5));
  if (!beside || shut) leaf(o.x1, 1, !shut && (!half || half.r(100) >= 0.5));
};

/** Upright sash in a rendered front. */
const tall: Draw = (w, _c, o, lot) => {
  if (planked(w, o, lot)) return;
  const { z } = o;
  const { frame } = lookOf(o, lot);
  const deep = z - o.reveal;
  glazed(w, o, lot, deep);
  const y = lerp([o.y0, o.y1], 0.56 + 0.18 * lot.rnd(67));
  w.stream('core').surface(Mat.wood, frame, { wear: 0.6 }).box(o.x0, y, deep, o.x1, y + 0.06, deep + 0.05, 'klr');
  // Moulded surround and a sill on brackets.
  w.surface(lot.main.mat, shade(lot.main.color, 0.1), { wear: 0.8 });
  const t = 0.04 + 0.08 * lot.rnd(68);
  w.box(o.x0 - t, o.y0, z, o.x0, o.y1 + t, z + 0.035, 'kb').box(o.x1, o.y0, z, o.x1 + t, o.y1 + t, z + 0.035, 'kb').box(o.x0, o.y1, z, o.x1, o.y1 + t, z + 0.035, 'klr').box(o.x0 - t - 0.03, o.y0 - 0.09, z, o.x1 + t + 0.03, o.y0, z + 0.12, 'k');
  if (lot.rnd(69) < 0.4) w.box(o.x0 - t - 0.04, o.y1 + t + 0.08, z, o.x1 + t + 0.04, o.y1 + t + 0.16, z + 0.14, 'k');
};

/** Steel windows of a bar that would rather not be looked into. */
const strip: Draw = (w, c, o, lot) => {
  if (planked(w, o, lot)) return;
  const [shut, bare] = [did(o, 'shut'), did(o, 'gutted')];
  if (shut) return closed(w, o, shut, lot);
  if (bare) return gutted(w, c, o, bare);
  const { whole, r, z } = o;
  const span = whole.x1 - whole.x0;
  // Every other bar has put in sashes of its own.
  const n = Math.max(o.kind === 'stage' ? 1 : 2, Math.round(span / (o.tenant.r(25) < (lot.tower ? 0.7 : 0.5) ? 0.6 + 1.9 * o.tenant.r(26) : 0.65 + 0.6 * lot.rnd(70))));
  const joint = joints(whole, n, lot.tower ? 0.8 + 3 * o.tenant.r(29) : 1.6 * o.tenant.r(29), (i) => o.tenant.r(40 + i));
  const { frame, seed, wear } = lookOf(o, lot);
  // Behind one long window in two lie two rooms.
  const next = o.tenant.r(24) < 0.5 ? 1 + Math.floor((n - 1) * o.tenant.r(23)) : n;
  const [dyed, tolet] = [did(o, 'dyed'), did(o, 'tolet')];
  const shop = lot.tower && o.y0 < 0.7 && o.tenant.r(27) < 0.5;
  const [film, posters, split, fan] = [did(o, 'film'), did(o, 'posters'), did(o, 'split'), did(o, 'fan')];
  for (let i = 0; i < n; i++) {
    const q = { ...o, x0: Math.max(o.x0, joint[i]!), x1: Math.min(o.x1, joint[i + 1]!) };
    if (q.x1 - q.x0 < 0.01) continue;
    const frosted = film || (posters && posters.r(100 + i) < 0.8) || (split && (split.r(100) < 0.5 ? i < n * split.r(101) : i > n * split.r(101)));
    if (fan && i === Math.floor(fan.r(100) * n)) {
      w.stream('core').surface(Mat.plywood, 0x8f8a7c, { wear: 0.8 }).rect(q.x0, q.y0, q.x1, q.y1, z - o.reveal + 0.03);
      w.prop('vent_fan', (q.x0 + q.x1) / 2, lerp([q.y0, q.y1], 0.4 + 0.3 * fan.r(101)), z - o.reveal + 0.03, { seed: fan.r(102), wear: 0.9, scale: 0.8 });
    } else if (dyed) glazing(w, q, z - o.reveal, { frame: filmOf(dyed, lot), seed: Math.max(0.75, seed), wear, mat: Mat.glassDyed });
    else glazing(w, q, z - o.reveal, { frame, seed: tolet ? 0 : (i < next ? seed : o.r(139)) * (0.6 + 0.4 * r(130 + i)), wear, mat: frosted ? Mat.glassFrosted : shop ? Mat.shopWindow : Mat.window });
    if (posters && posters.r(110 + i) < 0.6 && q.x1 - q.x0 > 0.4) w.decal('poster', q.x0 + 0.05 + 0.1 * posters.r(120 + i), q.y0 + 0.1, q.x1 - 0.05 - 0.1 * posters.r(130 + i), q.y1 - 0.1 - 0.4 * posters.r(140 + i), z - o.reveal + 0.012, { seed: posters.r(150 + i) });
  }
  w.stream('detail').surface(Mat.chippedPaint, frame, { wear: 0.7 });
  for (let i = 1; i < n; i++) {
    const x = joint[i]!;
    if (x > o.x0 + 0.02 && x < o.x1 - 0.02) w.box(x - 0.025, o.y0, z - o.reveal, x + 0.025, o.y1, z - o.reveal + 0.07, 'ktb');
  }
  if (lot.tower && o.tenant.r(38) < 0.5) {
    const y = lerp([o.y0, o.y1], o.tenant.r(39) < 0.6 ? 0.7 + 0.12 * o.tenant.r(37) : 0.25 + 0.15 * o.tenant.r(37));
    w.box(o.x0, y - 0.025, z - o.reveal, o.x1, y + 0.025, z - o.reveal + 0.06, 'klr');
  }
  lettered(w, c, o, z - o.reveal + 0.02);
  if (dyed) w.emit((o.x0 + o.x1) / 2, (o.y0 + o.y1) / 2, z + 0.4, filmOf(dyed, lot), 1.2);
  if (o.kind !== 'stage') w.stream('core').surface(Mat.concrete, 0x8f8b82, { wear: 0.8 }).box(o.x0 - (o.on.l ? 0 : 0.05), o.y0 - 0.07, z, o.x1 + (o.on.r ? 0 : 0.05), o.y0, z + 0.05 + 0.07 * lot.rnd(71), 'k');
};

/** Landing of the open stairs: a steel door, a lit name, crates nobody took down. */
const landing: Draw = (w, c, o, lot) => {
  const { r, z } = o;
  const span = o.x1 - o.x0;
  const room = behind(c, o, 1);
  const DEEP = Math.min(room - o.reveal, 0.75 + 0.2 * lot.rnd(59));
  const front = z - o.reveal;
  const paint = mixColor(lot.paint, pick([0x7a3a34, 0x3a4a5c, 0x6a6a60, 0x40544a, 0x7a6a40], r(1)), 0.6);
  if (DEEP < 0.4) {
    const rail = o.y0 + 0.9 + 0.3 * r(11);
    w.stream('core').surface(Mat.chippedPaint, paint, { wear: 0.6 }).rect(o.x0, o.y0, o.x1, rail, front + 0.03);
    return glazing(w, { ...o, y0: rail }, front + 0.03, { frame: paint, seed: did(o, 'dark') ? 0 : litness(o), wear: 0.8, mat: Mat.glassFrosted });
  }
  nook(w, { x0: o.x0, x1: o.x1, y0: o.y0, y1: o.y1, z0: front, depth: DEEP, wall: Mat.plaster, wallColor: 0x8d8a7c, floor: Mat.concreteFloor, floorColor: 0x6d6a62 });
  const wide = Math.min(0.72 + 0.12 * r(2), span - 0.16);
  const a = r(3) < 0.5 ? o.x0 + 0.08 : o.x1 - wide - 0.08;
  w.stream('core').surface(r(4) < 0.5 ? Mat.chippedPaint : Mat.paintedWood, paint, { wear: 0.6 }).rect(a, o.y0, a + wide, 2.02, front - DEEP + 0.02);
  const [caged, crates, dark] = [did(o, 'caged'), did(o, 'crates'), did(o, 'dark')];
  const top = 0.92 + 0.14 * lot.rnd(72);
  w.stream('detail').surface(Mat.chippedPaint, lot.paint, { wear: 0.85 });
  for (const y of [0.12, top]) w.box(o.x0, y, z - 0.07, o.x1, y + 0.04, z - 0.03, 'klr');
  barsUp(w, o.x0 + 0.05, o.x1 - 0.05, 0.14, caged ? o.y1 : top, z - 0.05, 0.11 + 0.05 * lot.rnd(73), 0.014);
  if (crates) for (let i = 0; i < 1 + crates.r(100) * 3; i++) w.prop(crates.r(101 + i) < 0.5 ? 'crate_plastic_yellow' : 'crate_plastic_red', o.x1 - 0.3, 0.02 + 0.26 * i, front - 0.24, { yaw: (crates.r(104 + i) - 0.5) * 0.3, seed: crates.r(107 + i) });
  if (dark) return;
  batten(w, (o.x0 + o.x1) / 2, o.y1, front - DEEP * 0.5, Math.min(0.6, span - 0.2), { glow: 0.42, color: r(5) < 0.5 ? 0xffe0b0 : 0xeafff0, light: c.level < 9, mode: r(6) < 0.1 ? 2 : 1 });
  if (r(7) < 0.75 && c.opposite >= 3) wallSign(w, 'wide', signSeed(c, c.level * 4 + c.wall.edge), (o.x0 + o.x1) / 2, 0.36 + 0.1 * r(8), 0.36 + 0.1 * r(9), span - 0.1, r(10) < 0.5 ? 0xffd9a8 : r(10) < 0.75 ? c.swatch.neon : c.swatch.neon2, 0.36, z - 0.02, { tags: ['drink', 'play', 'food'], color: undefined });
};

/** Low latticed slot under the ceiling of the storey, as long as the house. */
const band: Draw = (w, _c, o, lot) => {
  const { r, z } = o;
  const { frame, seed } = lookOf(o, lot);
  casing(w, o, z, lot.timber, 0.05);
  const deep = z - o.reveal + 0.02;
  const span = o.x1 - o.x0;
  const n = Math.max(2, Math.round(span / (0.9 + 0.5 * lot.rnd(74))));
  for (let i = 0; i < n; i++) glazing(w, { ...o, x0: o.x0 + (span * i) / n, x1: o.x0 + (span * (i + 1)) / n }, deep, { frame, seed: Math.max(0, seed - (r(130 + i) < 0.4 ? 0.45 : 0)), wear: 0.7, mat: r(140 + i) < 0.5 ? Mat.glassFrosted : Mat.window });
  w.stream('detail').surface(Mat.wood, lot.timber, { wear: 0.8 });
  const gap = 0.08 + 0.09 * lot.rnd(56);
  const part = did(o, 'half') ?? did(o, 'split');
  if (did(o, 'unbarred')) for (let i = 1; i < n * 2; i++) w.box(o.x0 + (span * i) / (n * 2) - 0.018, o.y0, deep, o.x0 + (span * i) / (n * 2) + 0.018, o.y1, deep + 0.03, 'ktb');
  else {
    const m = part ? lerp([o.x0, o.x1], 0.3 + 0.4 * part.r(100)) : o.x1 - 0.05;
    const right = part && part.r(101) < 0.5;
    barsUp(w, right ? m : o.x0 + 0.05, right ? o.x1 - 0.05 : m, o.y0, o.y1, z, gap, 0.028 + 0.012 * lot.rnd(75));
  }
};

export const ROOMS: Record<Light, Draw> = {
  wide, lattice, small, veranda, vault, tall, strip, landing, band, slot, louvre, deck,
  glass: strip, curtain, arch, cage: caged, shaft,
  stage(w, c, o, lot) {
    strip(w, c, o, lot);
    portal(w, o, lot);
  },
  door: (w, c, o, lot) => doorUnit(w, c, o, mixColor(lot.paint, 0x5a5248, 0.4), o.r(90), o.z, o.reveal),
};

/** Reed blind let down over part of an opening. */
function reed(w: MeshWriter, o: Hole, z: number, share: number, seed: number): void {
  w.stream('detail').surface(Mat.fabric, shade(REED, (seed - 0.5) * 0.4), { wear: 0.8 });
  cloth(w, o.x0 - 0.02, o.x1 + 0.02, o.y1 + 0.03, (o.y1 - o.y0) * share, z + 0.06, { folds: 0.5, depth: 0.012, lean: 0.04, seed });
}

/** What tenants put up around their windows. */
export const HUNG: Readonly<Record<string, (w: MeshWriter, o: Room, a: Act, lot: Lot) => void>> = {
  rail(w, o, a, lot) {
    const out = o.z + 0.16 + 0.14 * a.r(20);
    const top = o.y0 + 0.26 + 0.3 * a.r(21);
    const [x0, x1] = [o.x0 - 0.03 - 0.12 * a.r(22), o.x1 + 0.03 + 0.12 * a.r(23)];
    w.stream('detail').surface(a.r(24) < 0.7 ? Mat.wood : Mat.chippedPaint, a.r(24) < 0.7 ? lot.timber : lot.paint, { wear: 0.85 });
    for (const y of [o.y0 - 0.05, (o.y0 + top) / 2, top]) w.box(x0, y, out - 0.018, x1, y + 0.032, out + 0.018, '');
    for (const x of [x0 + 0.01, (x0 + x1) / 2, x1 - 0.045]) w.box(x, o.y0 - 0.12, out - 0.03, x + 0.035, top + 0.06, out, 'k');
    for (const x of [x0 + 0.01, x1 - 0.045]) w.box(x, o.y0 - 0.1, o.z, x + 0.035, o.y0 - 0.05, out, 'kf');
  },
  futon(w, o, a, lot) {
    HUNG.rail!(w, o, a, lot);
    w.surface(Mat.fabric, pick(BEDDING, a.r(30)), { wear: 0.4 });
    const size = Math.min(o.x1 - o.x0, 0.7 + 0.4 * a.r(31));
    const x = lerp([o.x0, o.x1 - size], a.r(32));
    cloth(w, x, x + size, o.y0 + 0.3 + 0.3 * a.r(21), 0.55 + 0.35 * a.r(33), o.z + 0.2 + 0.14 * a.r(20), { folds: 0.8, depth: 0.03, seed: a.r(34) });
  },
  blind: (w, o, a) => reed(w, o, o.z + (o.kind === 'lattice' ? 0.03 : 0), 0.25 + 0.75 * a.r(20), a.r(21)),
  pole(w, o, a) {
    const [out, y] = [0.36 + 0.24 * a.r(20), o.y1 + 0.1 * a.r(21)];
    const [x0, x1] = [o.x0 - 0.05 - 0.3 * a.r(22), o.x1 + 0.05 + 0.3 * a.r(23)];
    w.stream('detail').surface(Mat.timber, 0x8c7b52, { wear: 0.6 }).tube([[x0, y, o.z + out], [x1, y + 0.04 * (a.r(24) - 0.3), o.z + out]], 0.014, 5);
    w.surface(Mat.rust, 0xffffff);
    for (const x of [x0 + 0.12, x1 - 0.12]) w.tube([[x, y - 0.07, o.z], [x, y, o.z + out + 0.02]], 0.01, 4);
    laundry(w, x0 + 0.15, x1 - 0.1, y, o.z + out, (k) => a.r(30 + k), 0.45 + 0.45 * a.r(25));
  },
  tin(w, o, a, lot) {
    const v = a.r(20);
    pent(w, o.x0 - 0.05 - 0.25 * a.r(21), o.x1 + 0.05 + 0.25 * a.r(22), o.y1 + 0.18 + 0.16 * a.r(23), 0.26 + 0.28 * a.r(24), 0.08 + 0.14 * v, 'tin', v < 0.5 ? 0x9a9488 : mixColor(lot.paint, 0x7a7d74, 0.5), lot.timber, v, o.z);
  },
  bars(w, o, a) {
    const z = o.z + 0.03 + 0.04 * a.r(20);
    w.stream('detail').surface(a.r(21) < 0.6 ? Mat.rust : Mat.chippedPaint, a.r(21) < 0.6 ? 0xffffff : pick(STEEL, a.r(22)), { wear: 0.8 });
    barsUp(w, o.x0 + 0.04, o.x1 - 0.04, o.y0 - 0.03, o.y1 + 0.03, z, 0.09 + 0.07 * a.r(23), 0.012);
    for (const y of [o.y0 + 0.1, o.y1 - 0.12]) w.box(o.x0 - 0.02, y, z - 0.02, o.x1 + 0.02, y + 0.02, z, 'k');
  },
  awning(w, o, a) {
    canvasAwning(w, o.x0 - 0.06 - 0.12 * a.r(20), o.x1 + 0.06 + 0.12 * a.r(21), o.y1 + 0.05 + 0.08 * a.r(22), 0.45 + 0.36 * a.r(23), 0.1 + 0.1 * a.r(24), mixColor(pick([0x6b2f28, 0x2f3d55, 0x3f5148, 0x7a5a34, 0x8a8272], a.r(25)), 0x807868, 0.15 + 0.3 * a.r(26)), 0.9);
  },
  pots(w, o, a) {
    const y = o.kind === 'tall' ? o.y0 : o.y0 - 0.03;
    if (o.kind !== 'tall') w.stream('detail').surface(Mat.timber, 0x6b5a44, { wear: 0.8 }).box(o.x0 - 0.05, y - 0.03, o.z, o.x1 + 0.05, y, o.z + 0.2, 'k');
    for (let i = 0, x = o.x0 + 0.05 + 0.25 * a.r(20); x < o.x1 - 0.03 && i < 5; i++, x += 0.18 + 0.4 * a.r(21 + i)) {
      const t = a.r(30 + i);
      w.prop(t < 0.4 ? 'fern' : t < 0.8 ? 'potted_plant_small' : 'plant_pot', x, y, o.z + 0.09, { yaw: t * 20, scale: (t < 0.4 ? 0.4 : 0.8) * (0.8 + 0.5 * a.r(36 + i)), seed: a.r(42 + i) });
    }
  },
};
