import { Mat, type MeshWriter } from '../../../../engine';
import type { WallCtx } from '../../context';
import { type Act, build, coolerAt, type Feature, type Opening, painted, pierced, type Rect, riser, type Slice } from '../../plan';
import { bladeSign, cableRun, escape, fadedAd, flue, mixColor, overhead, pick, shade, signSeed, standpipe } from '../common';
import { clearRuns, ledge } from '../common/ledges';
import { pent } from './eaves';
import { CLADDING } from './claddings';
import { drum } from './drum';
import { faceOf, LATER, type Lot, lotOf, type Skin, slopeOf, stepAt } from './house';
import { lamp, lanterns, meters } from './hung';
import { HUNG, type Room, ROOMS } from './rooms';
import { storey } from './plans';
import type { Light } from './rules';
import { battery, bill, board, signs } from './signs';
import { spiral } from './stairs';

type V3 = readonly [number, number, number];
type Storey = Slice<Light>;
type Part = Feature<Light>;
const TILES = [0x6a6e72, 0x5a5650, 0x6e5a50] as const;

/** Any storey above the lane: rooms over the shop, and what later owners piled on top of them. */
export function upper(w: MeshWriter, c: WallCtx): void {
  const lot = lotOf(c);
  const by = slopeOf(c, lot);
  if (!by) return flat(w, c, lot);
  w.push().translate(0, 0, by).rotate('x', -Math.atan(by / c.h));
  flat(w, c, lot);
  const { mat, color, wear } = tinted(faceOf(c, lot), lot.rnd(5));
  w.stream('core').surface(mat, color, { wear }).rect(0, c.h, c.w, Math.hypot(c.h, by), 0);
  w.pop();
  // Its ends: a hip where the wall round the corner leans too, or a cheek in line with that wall.
  for (const side of [0, 1] as const) {
    const kind = side ? c.wall.right : c.wall.left;
    if (kind === 'concave' || c.beside[side]) continue;
    const turn = 2 * Math.atan(side ? c.mr : c.ml);
    const hip = kind === 'convex' && c.building.aspects[((c.wall.edge + (side ? 3 : 1)) % 4) as 0 | 1 | 2 | 3] === 'front';
    const more = kind === 'convex' ? ((hip ? by : 0) - by * Math.cos(turn)) / Math.sin(turn) : 0;
    const [x, foot] = side ? [c.w, c.w + more] : [0, -more];
    const three = (p: V3, q: V3, r: V3) => (side ? w.quad(p, q, r, r) : w.quad(q, p, r, r));
    // Overlaps the wall by a finger, or daylight shows in the joint.
    const lap = x + (side ? -0.03 : 0.03);
    if (Math.abs(more) > 0.01) three([lap, 0, by], [foot, 0, by], [x, c.h, 0]), three([lap, 0, by], [x, c.h, 0], [lap, c.h, 0]);
    if (!hip) three([foot, 0, by], [x, 0, 0], [x, c.h, 0]);
  }
}

function flat(w: MeshWriter, c: WallCtx, lot: Lot): void {
  const s = storey(c, lot);
  const set = (k: Skin) => w.stream('core').surface(k.mat, k.color, { wear: k.wear });
  /** What an overlay must leave open. */
  const holes: Rect[] = [...s.openings.filter((o) => !o.z), ...s.features.filter((g) => g.z)];
  const fill = (kind: Light) => (o: Room) => ROOMS[kind](w, c, o, lot);
  const main = tinted(faceOf(c, lot), lot.rnd(5));
  build<Light>(w, s, {
    skin: (part, g) => set(part === 'slab' ? { mat: Mat.wood, color: lot.timber, wear: 0.8 } : part === 'push' ? cloak(g!, lot, 0.6) : main),
    fill: {
      wide: fill('wide'), lattice: fill('lattice'), small: fill('small'), vault: fill('vault'), tall: fill('tall'),
      strip: fill('strip'), band: fill('band'), veranda: fill('veranda'), landing: fill('landing'), door: fill('door'),
      glass: fill('glass'), slot: fill('slot'), louvre: fill('louvre'), deck: fill('deck'),
      stage: fill('stage'), curtain: fill('curtain'), arch: fill('arch'), cage: fill('cage'), shaft: fill('shaft'),
    },
    acts: {
      ...Object.fromEntries(Object.entries(HUNG).map(([what, draw]) => [what, (a: Act, o: Opening) => draw(w, o as Room, a, lot)])),
      painted: (a, o) => painted(w, c, o, a, tinted(a.r(100) < 0.4 ? lot.second : { mat: Mat.plaster, color: mixColor(lot.main.color, 0xa89c84, 0.3 + 0.5 * a.r(101)), wear: 0.9 }, a.r(102))),
      cooler: (a, o) => coolerAt(w, o, a),
      lamp: (a, o) => lamp(w, c, o as Room, a, lot),
      meters: (a, o) => meters(w, o as Room, a),
      vent: (a, o) => void w.stream('detail').prop('vent_fan_box', (a.at!.x0 + a.at!.x1) / 2, (a.at!.y0 + a.at!.y1) / 2, o.z, { seed: a.r(20), wear: 0.7 + 0.3 * a.r(21), scale: 0.7 + 0.35 * a.r(22) }),
    },
    features: {
      riser: (g) => riser(w, c, g, s.openings, 0x7d7a70),
      duct: (g) => duct(w, c, g, lot),
      box: (g) => jutting(w, g, lot),
      eave: (g) => eave(w, c, g, lot),
      lanterns: (g) => lanterns(w, c, g, lot),
      escape: (g) => escape(w, c, g, lot.tower?.steel ?? lot.paint),
      spiral: (g) => spiral(w, c, g, lot),
      bill: (g) => bill(w, c, g, lot),
      battery: (g) => battery(w, c, g),
      board: (g) => board(w, c, g, lot),
      mural: (g) => fadedAd(w, c, g),
      parcel(g) {
        set(cloak(g, lot, 0.35));
        pierced(w, g, holes, 0.008);
        w.stream('detail').surface(Mat.wood, lot.timber, { wear: 0.85 });
        for (const [x, on] of [[g.x0, g.on.l], [g.x1, g.on.r]] as const) if (!on) for (const [a, b] of upright(s, x - 0.03, x + 0.03)) w.box(x - 0.03, a, 0, x + 0.03, b, 0.026, 'ktb');
      },
      mantle(g) {
        // Half the height of a house in new tin: the storm took what was there.
        set(tinted(pick(CLADDING, g.r(100)), g.r(101)));
        pierced(w, g, holes, 0.03);
        const [t, tone] = [0.05, mixColor(lot.tower?.steel ?? lot.paint, 0x8a8a84, 0.4)];
        w.surface(Mat.metal, tone, { wear: 0.6 });
        if (!g.on.d) w.box(g.x0, g.y0 - t, 0, g.x1, g.y0, 0.06, 'k');
        if (!g.on.u) w.box(g.x0, g.y1, 0, g.x1, g.y1 + t, 0.06, 'k');
        for (const [x, on] of [[g.x0, g.on.l], [g.x1, g.on.r]] as const) if (!on) for (const [a, b] of upright(s, x - 0.04, x + 0.04)) w.box(x - 0.04, Math.max(a, g.y0), 0, x + 0.04, Math.min(b, g.y1), 0.045, 'ktb');
      },
      sheet(g) {
        const rusty = g.r(100) < 0.5;
        set({ mat: rusty ? Mat.rustCorrugated : pick([Mat.boxProfile, Mat.plywood, Mat.corrugated], g.r(101)), color: rusty ? 0xffffff : mixColor(lot.paint, 0x7d8078, 0.4 + 0.5 * g.r(102)), wear: 0.55 });
        pierced(w, g, holes, 0.016);
        w.rect(g.x0, g.y0 - 0.004, g.x1, g.y0, 0.016);
        if (!g.on.d) w.decal('rust', g.x0 + 0.05, Math.max(0, g.y0 - 0.9), Math.min(g.x1, g.x0 + 0.4), g.y0, 0, { seed: g.r(103) });
      },
    },
  });
  if (lot.tower) {
    slabs(w, s, lot);
    signs(w, s, lot);
    drum(w, c, lot);
    terraceRail(w, c, lot);
  } else {
    if (lot.framed) timbers(w, s, lot);
    else ledges(w, s, lot);
    blade(w, s, lot);
  }
  runs(w, c);
}

const tinted = (k: Skin, r: number): Skin => ({ ...k, color: k.color === 0xffffff ? shade(k.color, -0.14 * r) : shade(mixColor(k.color, 0x807a70, 0.12), (r - 0.55) * 0.24) });
/** What an owner clad a piece of the house in: the house's own second choice, or whatever could be had. */
const cloak = ({ r }: Part, lot: Lot, own: number): Skin => tinted(r(100) < own ? (r(101) < 0.5 ? lot.main : lot.second) : pick(LATER, r(102)), r(103));

/** Pieces of an upright line that no opening or pushed part interrupts. */
function upright({ c, features, openings }: Storey, x0: number, x1: number): [number, number][] {
  const out: [number, number][] = [];
  let y = 0;
  for (const r of [...openings, ...features.filter((g) => g.z)].filter((o) => o.x0 < x1 && o.x1 > x0).sort((a, b) => a.y0 - b.y0)) {
    if (r.y0 - y > 0.1) out.push([y, r.y0]);
    y = Math.max(y, r.y1);
  }
  if (c.h - y > 0.1) out.push([y, c.h]);
  return out;
}

/** Posts and beams where they were left to show, rails and battens as this carpenter liked them. */
function timbers(w: MeshWriter, s: Storey, lot: Lot): void {
  const { c, bays, u, zone } = s;
  const out = 0.028 + 0.034 * lot.rnd(80);
  const t = 0.045 + 0.035 * lot.rnd(81);
  const deep = 0.12 + 0.1 * lot.rnd(82);
  const free = (x: number) => !s.features.some((g) => (g.z || g.rule.clears) && x > g.x0 - 0.08 && x < g.x1 + 0.08);
  /** Stable along the façade, throughout a zone. */
  const at = (x: number, k: number) => lot.rnd(200 + (zone.index % 8) * 512 + k * 128 + (Math.round((x + u) * 3) % 128));
  w.stream('core').surface(Mat.wood, lot.timber, { wear: 0.8 });
  const shown = lot.rnd(83) < 0.6 ? 0.95 : 0.55;
  bays.slice(1).forEach((b, i) => {
    const x = (bays[i]!.x1 + b.x0) / 2;
    if (x < 0.2 || x > c.w - 0.2 || at(x, 0) > shown || !free(x)) return;
    for (const [p, q] of upright(s, x - t, x + t)) w.box(x - t, p, 0, x + t, q, out, 'ktb');
  });
  if (c.wall.left !== 'concave' && free(0.05)) w.box(c.wall.left === 'convex' ? -c.ml * out : 0, 0, 0, t * 2, c.h, out, 'ktbl');
  if (c.wall.right !== 'concave' && free(c.w - 0.05)) w.box(c.w - t * 2, 0, 0, c.w + (c.wall.right === 'convex' ? c.mr * out : 0), c.h, out, 'ktbr');
  // Boards and sheets were nailed over some of the beams.
  if (c.frnd(c.wall.edge, 160 + c.level) < 0.72) ledge(w, s, c.h - deep, c.h, out - 0.006);
  const trim = lot.rnd(84);
  if (trim < 0.35) {
    const y = 0.5 + 0.7 * lot.rnd(85);
    for (const [a, b] of clearRuns(s, y, y + 0.07)) w.box(a, y, 0, b, y + 0.07, out - 0.012, 'klr');
  } else if (trim < 0.6) {
    const pitch = 0.36 + 0.3 * lot.rnd(85);
    w.stream('detail');
    for (let x = pitch - (((u % pitch) + pitch) % pitch); x < c.w; x += pitch) if (x > 0.15 && x < c.w - 0.15 && free(x)) for (const [p, q] of upright(s, x - 0.05, x + 0.05)) w.box(x - 0.018, p, 0, x + 0.018, q, 0.02, 'ktb');
  }
}

/** Slab edges and cornices of houses that hide their frame. */
function ledges(w: MeshWriter, s: Storey, lot: Lot): void {
  const { c } = s;
  const v = (k: number) => lot.rnd(90 + k);
  w.stream('core');
  if (lot.kind === 'front') {
    w.surface(lot.main.mat, shade(lot.main.color, 0.05), { wear: 0.8 });
    if (c.level !== lot.to) return v(0) < 0.6 ? ledge(w, s, c.h - 0.08 - 0.1 * v(1), c.h, 0.03 + 0.05 * v(2), 0.012) : undefined;
    const y = c.h - 0.22 - 0.24 * v(3);
    ledge(w, s, y, c.h, 0.12 + 0.12 * v(4), 0.02);
    ledge(w, s, y - 0.12, y, 0.06 + 0.04 * v(4), 0.01);
  } else if (lot.kind === 'store') {
    // Whitewash gives way to square tiles at the foot, and swells under the eaves.
    w.surface(lot.main.mat, shade(lot.main.color, -0.06), { wear: 0.9 });
    if (c.level === lot.to) ledge(w, s, c.h - 0.3 - 0.2 * v(0), c.h, 0.09 + 0.07 * v(1), 0.04);
    if (c.level === lot.from) w.surface(Mat.grimyTile, 0x5c5e60, { wear: 0.8 }), ledge(w, s, 0, 0.4 + 0.45 * v(2), 0.03, 0.01);
  } else if (lot.kind === 'block' && v(0) < 0.75) w.surface(Mat.stainedConcrete, 0x8f8b82, { wear: 0.85 }), ledge(w, s, c.h - 0.12 - 0.2 * v(1), c.h, 0.03 + 0.12 * v(2) ** 2, 0.015);
}

/** Edges of the slabs, where this builder let them show. */
function slabs(w: MeshWriter, s: Storey, lot: Lot): void {
  const v = (k: number) => lot.rnd(110 + k);
  const deep = lot.kind === 'decks' || lot.kind === 'pods';
  if (!deep && !((lot.kind === 'flights' || lot.kind === 'shafts' || lot.kind === 'spirals') && v(0) < 0.6)) return;
  w.stream('core').surface(Mat.stainedConcrete, mixColor(0x8f8b82, lot.main.color, 0.3 * v(3)), { wear: 0.85 });
  ledge(w, s, s.c.h - 0.1 - 0.2 * v(1), s.c.h, deep ? 0.1 + 0.2 * v(2) : 0.03 + 0.06 * v(2), 0.015);
}

/** Where the next floor lies back, its tenant got a terrace. */
function terraceRail(w: MeshWriter, c: WallCtx, lot: Lot): void {
  const by = c.level < lot.to && c.building.aspects[c.wall.edge] === 'front' && !slopeOf({ ...c, level: c.level + 1, offset: -1, flush: { up: false, down: false } }, lot) ? stepAt(c.town.grid, c.building, c.cell, c.level + 1) : 0;
  if (!by || c.flush.up) return;
  const v = (k: number) => lot.rnd(240 + k);
  const [y, high] = [c.h, 0.95 + 0.2 * v(0)];
  if (v(1) < 0.4) {
    const { mat, color, wear } = faceOf(c, lot);
    w.stream('core').surface(mat, color, { wear }).box(0, y, -0.12, c.w, y + high, 0, 'b');
    w.surface(Mat.concrete, 0x9a958a, { wear: 0.8 }).box(0, y + high, -0.15, c.w, y + high + 0.06, 0.03, '');
    return;
  }
  w.stream('detail').surface(Mat.chippedPaint, lot.tower!.steel, { wear: 0.6 });
  for (const k of v(2) < 0.5 ? [high, high * 0.5] : [high, high * 0.72, high * 0.45, high * 0.2]) w.tube([[0, y + k, -0.05], [c.w, y + k, -0.05]], 0.02, 5);
  for (let i = 0, n = Math.max(2, Math.round(c.w / (0.9 + 0.7 * v(3)))); i <= n; i++) w.tube([[(c.w * i) / n, y, -0.05], [(c.w * i) / n, y + high, -0.05]], 0.02, 5);
}

/** Corner boards of a room pushed out over the lane, the beams that carry it, the tin on its top. */
function jutting(w: MeshWriter, { x0, x1, y0, y1, z, on, r }: Part, lot: Lot): void {
  const t = 0.045 + 0.05 * r(110);
  w.stream('core').surface(Mat.wood, lot.timber, { wear: 0.8 });
  if (!on.l) w.box(x0 - 0.012, y0, z - t, x0 + t, y1, z + 0.014, 'ktb');
  if (!on.r) w.box(x1 - t, y0, z - t, x1 + 0.012, y1, z + 0.014, 'ktb');
  if (!on.d) {
    w.box(x0 - 0.012, y0 - 0.1, z - 0.1, x1 + 0.012, y0 + 0.04, z + 0.02, 'k').stream('detail');
    for (let i = 0, n = Math.max(2, Math.round((x1 - x0) / (0.6 + 0.5 * r(111)))); i < n; i++) {
      const x = x0 + 0.1 + ((x1 - x0 - 0.2) * i) / (n - 1);
      if (r(112) < 0.6) w.box(x - 0.05, y0 - 0.2, 0, x + 0.05, y0 - 0.02, z - 0.08, 'kt');
      else w.tube([[x, y0 - z - 0.1, 0.02], [x, y0 - 0.08, z - 0.08]], 0.03, 4);
    }
  }
  if (on.u) return;
  const [lip, rise] = [0.08 + 0.14 * r(113), 0.12 + 0.22 * r(114)];
  w.stream('core');
  for (const [x, s] of [[x0, -1], [x1, 1]] as const) {
    const q = [[x, y1, z], [x, y1, 0], [x, y1 + rise - 0.03, 0], [x, y1 + (rise * lip) / (z + lip), z]] as const;
    if (s > 0) w.quad(q[0], q[1], q[2], q[3]);
    else w.quad(q[1], q[0], q[3], q[2]);
  }
  pent(w, x0 - 0.06 - 0.12 * r(115), x1 + 0.06 + 0.12 * r(116), y1 + rise + 0.03, z + lip, rise, 'tin', r(117) < 0.5 ? 0xa8a090 : mixColor(lot.paint, 0x7a7d74, 0.6), lot.timber, r(118));
}

/** Kitchen air on its way to the roof. */
function duct(w: MeshWriter, c: WallCtx, { x0, x1, y0, y1, on, r }: Part, lot: Lot): void {
  if (c.opposite < 3 || c.rise > y0) return;
  const x = (x0 + x1) / 2;
  const [down, up] = [on.d && c.flush.down, on.u && c.flush.up];
  flue(w, x, 0.2, down ? 0 : y0 + 0.1, up ? c.h : y1 - 0.5, 0.2 + 0.1 * r(100), up ? 'through' : 'cowl', true, r(103) < 0.35 ? undefined : r(103) < 0.75 ? shade(faceOf(c, lot).color, -0.1) : 0x4c4e4c);
  if (!down) w.prop('vent_fan', x, y0 + 0.02, 0, { wear: 1, seed: r(101) }).decal('grime', x - 0.4, y0 + 0.2, x + 0.4, Math.min(c.h, y0 + 1.3), 0, { seed: r(102) });
}

/** A strip of roof between two storeys. */
function eave(w: MeshWriter, c: WallCtx, { x0, x1, r }: Part, lot: Lot): void {
  if (!c.above || c.opposite < 4 || c.rise > 0 || !c.flush.up) return;
  const tiles = lot.rnd(51) < 0.55;
  pent(w, x0, x1, c.h - 0.06, 0.32 + 0.3 * r(100), 0.13 + 0.14 * r(101), tiles ? 'tiles' : 'tin', tiles ? pick(TILES, lot.rnd(52)) : 0xa8a298, lot.timber, r(102));
}

function runs(w: MeshWriter, c: WallCtx): void {
  if (c.rise >= 0.5) return;
  const e = c.wall.edge;
  if (c.wall.right === 'concave') standpipe(w, c.w - 0.08, 0.08, 0, c.h, 0.035, 0x7d7a70);
  if (c.level < 5 && c.crnd(51) < 0.6) cableRun(w, [[-c.ml * 0.07, c.h - 0.3, 0.07], [c.w * (0.3 + 0.4 * c.frnd(e, 52)), c.h - 0.42, 0.07], [c.w + c.mr * 0.07, c.h - 0.3, 0.07]], 3, c.crnd(53));
  if (c.level < 4 && c.opposite >= 3 && c.opposite < 14) overhead(w, c, 0x6a6458);
}

/** Names on brackets over the lane. A block of bars has one for each floor. */
function blade(w: MeshWriter, s: Storey, lot: Lot): void {
  const { c } = s;
  const e = c.wall.edge;
  if (c.opposite < 5 || c.rise > 0) return;
  const share = lot.kind === 'block' ? 0.7 : c.level === 2 ? 0.4 : c.level < 5 ? 0.16 : 0;
  const v = c.frnd(e, 540 + c.level);
  if (v > share) return;
  const height = 1.1 + 1.1 * c.frnd(e, 580 + c.level);
  // On the first strip of wall that is free, from the corner this house hangs them at.
  const spots = clearRuns(s, 0.15, height + 0.6).filter(([a, b]) => b - a > 0.3);
  const spot = lot.kind === 'block' ? (lot.rnd(24) < 0.5 ? spots[0] : spots.at(-1)) : spots[Math.floor(c.frnd(e, 550 + c.level) * spots.length)];
  if (!spot) return;
  const x = Math.min(c.w - 0.3, Math.max(0.3, (spot[0] + spot[1]) / 2));
  const warm = c.frnd(e, 560 + c.level);
  bladeSign(w, signSeed(c, e * 31 + c.level), x, 0.15 + 0.3 * v, height, 0.85, warm < 0.5 ? 0xffe0b4 : warm < 0.8 ? c.swatch.neon : c.swatch.neon2, warm < 0.75 ? 0.36 : 0, 0, { color: undefined });
}
