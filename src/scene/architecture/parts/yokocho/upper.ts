import { Mat, type MeshWriter } from '../../../../engine';
import type { WallCtx } from '../../context';
import { airCon, barsUp, bladeSign, cableRun, cloth, doorUnit, flue, glazing, type Hole, laundry, mixColor, overhead, shade, standpipe, TUNGSTEN } from '../common';
import { pent } from './eaves';
import { casing, family, type House, houses, REVEAL, shell, timberOf, timbers } from './house';

type Kind = 'wide' | 'lattice' | 'small' | 'boarded' | 'blank' | 'door';
/** Raised a little, so that more than half of the rooms are dark. */
const waking = (r: number): number => r * r * 0.25 + r * 0.75;

interface Front {
  h: House;
  kind: Kind;
  hole: Hole | null;
}

/** Any storey above the lane: rooms over the shop, and what later owners piled on top of them. */
export function upper(w: MeshWriter, c: WallCtx): void {
  const e = c.wall.edge;
  const timber = timberOf(c);
  const list = houses(c);
  const exit = c.door ? Math.floor(c.frnd(e, 50) * list.length) : -1;
  const fronts = list.map((h, i) => plan(c, h, i === exit));
  for (const f of fronts) shell(w, c, f.h, f.hole ? [f.hole] : [], timber);
  timbers(w, c, list, timber);
  for (const f of fronts) {
    if (f.hole) room(w, c, f, f.hole, timber);
    else bare(w, c, f.h);
    trim(w, c, f, timber);
  }

  if (c.rise < 0.5) {
    if (c.wall.right !== 'convex') standpipe(w, c.w - 0.08, 0.08, 0, c.h, 0.035, 0x7d7a70);
    if (c.level < 5 && c.crnd(51) < 0.6) cableRun(w, [[-c.ml * 0.07, c.h - 0.3, 0.07], [c.w * (0.3 + 0.4 * c.frnd(e, 52)), c.h - 0.42, 0.07], [c.w + c.mr * 0.07, c.h - 0.3, 0.07]], 3, c.crnd(53));
    if (c.level < 4 && c.opposite >= 3 && c.opposite < 14) overhead(w, c, 0x6a6458);
  }
  if (c.level === 2 && c.opposite >= 5 && c.rise === 0 && c.frnd(e, 54) < 0.4) {
    const i = Math.floor(c.frnd(e, 55) * (list.length + 1));
    const x = Math.min(c.w - 0.3, Math.max(0.3, i ? list[i - 1]!.x1 : 0));
    const warm = c.frnd(e, 56);
    bladeSign(w, c.frnd(e, 57), x, 0.2, 1.3 + 0.8 * c.frnd(e, 58), 0.85, warm < 0.5 ? 0xffe0b4 : warm < 0.8 ? c.swatch.neon : c.swatch.neon2, warm < 0.75 ? 0.36 : 0, 0, { tags: ['drink', 'food', 'play'] });
  }
}

function plan(c: WallCtx, h: House, exit: boolean): Front {
  const width = h.x1 - h.x0;
  const m = (h.x0 + h.x1) / 2;
  const low = c.rise > 0 ? c.rise + 0.25 : 0;
  if (exit) return { h, kind: 'door', hole: { x0: m - 0.42, x1: m + 0.42, y0: 0, y1: 2 } };
  const q = h.r(120) * 0.75 + h.s(120) * 0.25;
  const kind: Kind = width < 1.2 ? 'blank' : q < 0.36 ? 'wide' : q < 0.5 ? 'lattice' : q < 0.72 ? 'small' : q < 0.78 ? 'boarded' : 'blank';
  if (kind === 'blank' || low > 1.8) return { h, kind: 'blank', hole: null };
  const small = kind === 'small';
  const half = small ? 0.38 + 0.14 * h.r(121) : Math.min(1.05, width / 2 - 0.42);
  const x = m + (h.r(122) - 0.5) * Math.max(0, width - half * 2 - 0.5);
  const y0 = Math.max(low, small ? 1.15 : 0.72 + 0.12 * h.r(123));
  return { h, kind, hole: { x0: x - half, x1: x + half, y0, y1: Math.min(c.h - 0.45, y0 + (small ? 0.8 : 1.25)) } };
}

/** Window, its shutters and rail, and the washing. */
function room(w: MeshWriter, c: WallCtx, { h, kind }: Front, o: Hole, timber: number): void {
  const { r, s } = h;
  const z = h.z;
  if (kind === 'door') {
    doorUnit(w, o, mixColor(family(c).paint, 0x5a5248, 0.4), TUNGSTEN, z, REVEAL);
    return;
  }
  const tin = h.skin.mat !== Mat.wood && r(124) < 0.45;
  const frame = tin ? 0x85877f : shade(timber, 0.06);
  casing(w, o, z, frame, tin ? 0.035 : 0.055);
  const deep = z - REVEAL + 0.02;
  if (kind === 'boarded') {
    w.surface(Mat.wood, shade(0xa89880, -0.3 * r(125)), { wear: 0.9 }).rect(o.x0, o.y0, o.x1, o.y1, deep + 0.03);
    w.surface(Mat.wood, timber).box(o.x0 + 0.1, o.y0 + 0.35, deep + 0.03, o.x1 - 0.1, o.y0 + 0.43, deep + 0.055, 'k').box(o.x0 + 0.1, o.y1 - 0.4, deep + 0.03, o.x1 - 0.1, o.y1 - 0.32, deep + 0.055, 'k');
    return;
  }
  const wide = o.x1 - o.x0;
  const seed = waking(s(121));
  glazing(w, o, deep, { frame, seed, wear: 0.5 + 0.4 * s(122), mat: kind === 'small' && r(126) < 0.6 ? Mat.glassFrosted : Mat.window });
  if (seed > 0.72 && c.level < 6) w.emit((o.x0 + o.x1) / 2, o.y0 + 0.5, z + 0.45, 0xffb878, 0.7);
  w.stream('detail').surface(Mat.wood, frame, { wear: 0.7 });
  if (kind === 'wide' && !tin) {
    const n = Math.max(2, Math.round(wide / 0.6));
    for (let i = 1; i < n; i++) w.box(o.x0 + (wide * i) / n - 0.02, o.y0, deep, o.x0 + (wide * i) / n + 0.02, o.y1, deep + 0.03, 'ktb');
    w.box(o.x0, o.y0 + 0.5, deep, o.x1, o.y0 + 0.525, deep + 0.022, 'klr');
  } else if (kind === 'lattice') {
    barsUp(w, o.x0 + 0.05, o.x1 - 0.05, o.y0, o.y1, z + 0.025, 0.1, 0.022);
    for (const y of [o.y0 + 0.3, o.y1 - 0.3]) w.box(o.x0, y, z, o.x1, y + 0.035, z + 0.016, 'klr');
  } else if (kind === 'small' && r(127) < 0.4) {
    w.surface(Mat.rust, 0xffffff, { wear: 0.8 });
    barsUp(w, o.x0 + 0.04, o.x1 - 0.04, o.y0 - 0.03, o.y1 + 0.03, z + 0.05, 0.11, 0.012);
  }

  if (kind !== 'wide') return;
  // Box for the storm shutters, handrail, something drying on it.
  const side = r(128) < 0.5;
  const room = side ? o.x0 - h.x0 : h.x1 - o.x1;
  if (room > 0.62) {
    const [a, b] = side ? [o.x0 - 0.6, o.x0 - 0.05] : [o.x1 + 0.05, o.x1 + 0.6];
    w.stream('core').surface(r(129) < 0.6 ? Mat.planks : Mat.corrugated, r(129) < 0.6 ? 0xc8b8a4 : 0x8f8d80, { wear: 0.9 }).box(a, o.y0 - 0.06, z, b, o.y1 + 0.06, z + 0.12, 'k');
  }
  const out = z + 0.24;
  if (r(130) < 0.7) {
    w.stream('detail').surface(Mat.wood, timber, { wear: 0.85 });
    for (const y of [o.y0 - 0.05, o.y0 + 0.17, o.y0 + 0.4]) w.box(o.x0 - 0.05, y, out - 0.018, o.x1 + 0.05, y + 0.032, out + 0.018, '');
    for (const x of [o.x0 - 0.03, (o.x0 + o.x1) / 2, o.x1 - 0.005]) w.box(x, o.y0 - 0.12, out - 0.03, x + 0.035, o.y0 + 0.46, out, 'k');
    for (const x of [o.x0 - 0.03, o.x1 - 0.005]) w.box(x, o.y0 - 0.1, z, x + 0.035, o.y0 - 0.05, out, 'kf');
    if (s(123) < 0.25) {
      w.surface(Mat.fabric, [0xb8b2a2, 0x8a5a50, 0x6a7a88, 0xa8956a][Math.floor(s(124) * 4)]!, { wear: 0.4 });
      const x = o.x0 + 0.1 + s(125) * Math.max(0, wide - 1.1);
      cloth(w, x, x + 0.9, o.y0 + 0.45, 0.62 + 0.2 * s(126), out + 0.035, { folds: 0.8, depth: 0.03, seed: s(127) });
    }
  }
  if (s(128) < 0.3) {
    // Reed blind let halfway down.
    w.stream('detail').surface(Mat.fabric, 0x8c7d56, { wear: 0.8 });
    cloth(w, o.x0 - 0.02, o.x1 + 0.02, o.y1 + 0.03, (o.y1 - o.y0) * (0.4 + 0.35 * s(129)), z + 0.06, { folds: 0.5, depth: 0.012, lean: 0.04, seed: s(130) });
  } else if (s(128) < 0.52 && c.opposite >= 4) {
    w.stream('detail').surface(Mat.timber, 0x8c7b52, { wear: 0.6 }).tube([[o.x0 - 0.15, o.y1 + 0.02, z + 0.5], [o.x1 + 0.15, o.y1 + 0.05, z + 0.5]], 0.014, 5);
    w.surface(Mat.rust, 0xffffff);
    for (const x of [o.x0, o.x1]) w.tube([[x, o.y1 - 0.05, z], [x, o.y1 + 0.02, z + 0.52]], 0.01, 4);
    laundry(w, o.x0, o.x1, o.y1 + 0.02, z + 0.5, (k) => s(140 + k), 0.75);
  }
}

/** Patches, stains and machines on a wall without a window. */
function bare(w: MeshWriter, c: WallCtx, h: House): void {
  const { r, s } = h;
  const width = h.x1 - h.x0;
  w.decal('leak', h.x0 + width * 0.15, 0.2, h.x0 + width * 0.85, c.h - 0.2, h.z, { seed: s(121) });
  if (c.rise > 1 || width < 1.2) return;
  if (r(131) < 0.45) {
    // Sheet nailed over a hole.
    const x = h.x0 + 0.25 + r(132) * (width - 1.3);
    const y = 0.7 + s(122) * 0.8;
    w.stream('core').surface(r(133) < 0.5 ? Mat.rustCorrugated : Mat.boxProfile, r(133) < 0.5 ? 0xffffff : 0x7d8078, { wear: 0.9 }).box(x, y, h.z, x + 0.85, y + 1.2, h.z + 0.02, 'k');
    w.decal('rust', x + 0.05, y - 1, x + 0.3, y, h.z, { seed: s(123) });
  }
}

/** Tin over the window, a strip of roof between two owners, machines and ducts. */
function trim(w: MeshWriter, c: WallCtx, { h, hole, kind }: Front, timber: number): void {
  const { r, s } = h;
  const z = Math.max(0, h.z);
  const width = h.x1 - h.x0;
  const strip = c.above > 0 && c.opposite >= 4 && r(140) < 0.34;
  if (strip) pent(w, h.x0 + 0.04, h.x1 - 0.04, c.h - 0.08, 0.42, 0.2, r(141) < 0.55 ? 'tiles' : 'tin', r(141) < 0.55 ? 0x6a6e72 : 0xffffff, timber, r(142), z);
  else if (hole && kind !== 'door' && r(143) < 0.6) pent(w, hole.x0 - 0.12, hole.x1 + 0.12, hole.y1 + 0.3, 0.36, 0.13, 'tin', r(144) < 0.5 ? 0xffffff : 0x7a7d74, timber, r(144), h.z);
  if (c.rise > 0) return;
  if (kind !== 'door' && s(141) < (c.level === 2 ? 0.5 : 0.3)) {
    const x = hole ? (hole.x0 - h.x0 > h.x1 - hole.x1 ? h.x0 + 0.5 : h.x1 - 0.5) : h.x0 + 0.5 + s(142) * Math.max(0, width - 1);
    const clash = hole && x > hole.x0 - 0.4 && x < hole.x1 + 0.4;
    airCon(w, x, clash ? -0.28 : 0.05 + s(143) * 0.5, z, s(144), s(145) < 0.7);
  } else if (!hole && width > 1.4 && s(146) < 0.4) {
    const x = h.x0 + 0.4 + s(147) * (width - 0.8);
    flue(w, x, z + 0.17, 0.5, 1.6 + s(148) * 0.8, 0.22, 'cowl');
    w.prop('vent_fan', x, 0.4, z, { wear: 1 }).decal('grime', x - 0.5, 0.1, x + 0.5, 1.6, h.z, { seed: s(149) });
  }
}
