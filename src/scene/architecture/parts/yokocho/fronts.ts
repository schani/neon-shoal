import { Mat, type MeshWriter } from '../../../../engine';
import type { WallCtx } from '../../context';
import { type Act, balcony, did, lerp, litness, type Rect } from '../../plan';
import { barsUp, batten, bulb, cage, clearSpan, cloth, FLUORESCENT, glazing, laundry, mixColor, nook, roomBehind, shade, signSeed, TUNGSTEN, wallSign } from '../common';
import { FILM } from './claddings';
import { faceOf, type Lot, pick } from './house';
import type { Room } from './rooms';

type Draw = (w: MeshWriter, c: WallCtx, o: Room, lot: Lot) => void;

/** Film in the colour the house is known for, or in one of a tenant's own choice. */
export const filmOf = (a: Act, lot: Lot): number => (lot.tower && a.r(100) < 0.6 ? lot.tower.film : pick(FILM, a.r(101)));

/** Name on the glass or a banner that nobody has taken it, at depth z. */
export function lettered(w: MeshWriter, c: WallCtx, o: Room, z: number): void {
  const [named, tolet] = [did(o, 'named'), did(o, 'tolet')];
  if (o.on.l || c.opposite < 3) return;
  const at = (r: number, wide: number) => lerp([o.x0 + wide / 2 + 0.1, Math.max(o.x0 + wide / 2 + 0.1, o.x1 - wide / 2 - 0.1)], r);
  const span = Math.min(o.x1, c.w) - o.x0 - 0.3;
  if (tolet) wallSign(w, tolet.r(104) < 0.25 ? 'label' : 'wide', tolet.r(100), at(tolet.r(101), 1), o.y0 + 0.25 + 0.4 * tolet.r(102), 0.5 + 0.35 * tolet.r(103), Math.min(1.6, span), 0xffffff, 0, z, { kinds: ['banner'], color: undefined });
  if (named) wallSign(w, 'wide', signSeed(c, 120 + c.level * 4 + c.wall.edge), at(named.r(101), Math.min(span, 2)), lerp([o.y0 + 0.12, Math.max(o.y0 + 0.12, o.y1 - 0.8)], named.r(102)), 0.38 + 0.3 * named.r(103), span, c.swatch.neon, 0.36, z, { tags: ['drink', 'play', 'food', 'health', 'stay'], color: undefined });
}

/** Let to nobody since the last one tore everything out: bare slabs, a work lamp, a sheet against the rain. */
export function gutted(w: MeshWriter, c: WallCtx, o: Room, { r }: Act): void {
  const deep = Math.min(1.5, roomBehind(c, { x0: o.x0 - 0.25, x1: o.x1 + 0.25, y0: 0, y1: 1 }, 1.7) - o.reveal);
  if (deep < 0.5) return void w.stream('core').surface(Mat.plywood, 0x8a7c66, { wear: 0.9 }).rect(o.x0, o.y0, o.x1, o.y1, o.z - o.reveal);
  const front = o.z - o.reveal;
  nook(w, { ...o, z0: front, depth: deep, wall: Mat.brick, wallColor: 0x9a8a7c, floor: Mat.concreteFloor, floorColor: 0x5c5a55, ceiling: 0x55524c });
  w.stream('detail').surface(Mat.rust, 0xffffff);
  for (const y of [o.y0 + 0.5, o.y0 + 1]) w.tube([[o.x0, y, front - 0.04], [o.x1, y + 0.02, front - 0.04]], 0.022, 5);
  w.surface(Mat.rubber, 0x16171a);
  for (let i = 0, x = o.x0 + 0.4; x < o.x1 - 0.2 && i < 4; i++, x += 0.5 + 1.2 * r(101 + i)) w.tube([[x, o.y1, front - deep * 0.6], [x + 0.05, o.y1 - 0.3 - 0.8 * r(106 + i), front - deep * 0.6]], 0.008, 3);
  if (o.x1 - o.x0 > 1.6) w.prop('cement_bag', o.x1 - 0.5, o.y0, front - deep * 0.5, { yaw: 1.4, seed: r(111) }).prop('step_ladder', lerp([o.x0 + 0.6, o.x1 - 1], r(112)), o.y0, front - deep * 0.6, { yaw: 6 * r(113) });
  const wide = (o.x1 - o.x0) * (0.3 + 0.4 * r(114));
  const x = r(115) < 0.5 ? o.x0 : o.x1 - wide;
  w.stream('core').surface(Mat.tarp, r(116) < 0.5 ? 0x4c7fa6 : 0xd8d6cc, { wear: 0.7 });
  cloth(w, x, x + wide, o.y1, (o.y1 - o.y0) * 0.94, front - 0.02, { folds: wide * 1.4, depth: 0.05, seed: r(117) });
  if (r(118) > 0.55) return;
  w.prop('bulb_bare', (o.x0 + o.x1) / 2, o.y1, front - deep * 0.6, { glow: 0.9 });
  bulb(w, (o.x0 + o.x1) / 2, o.y1 - 0.4, front - deep * 0.6, TUNGSTEN, 60, { w: 0.1, range: 5, shadow: 0.3 });
}

/** Shutters rolled down over a front that is not let, one of them not quite. */
export function closed(w: MeshWriter, o: Room, { r }: Act, lot: Lot): void {
  const z = o.z - o.reveal + 0.03;
  const n = Math.max(1, Math.round((o.x1 - o.x0) / (1.7 + r(100))));
  const color = mixColor(lot.paint, 0x9a9a94, 0.5 + 0.4 * r(101));
  for (let i = 0; i < n; i++) {
    const [x0, x1] = [lerp([o.x0, o.x1], i / n), lerp([o.x0, o.x1], (i + 1) / n)];
    const y = o.y0 + (r(102 + i) < 0.25 ? 0.2 + 0.4 * r(110 + i) : 0);
    if (y > o.y0) w.stream('core').surface(Mat.darkMetal, 0x0e0e0e).rect(x0, o.y0, x1, y, z - 0.03);
    w.stream('core').surface(Mat.shutter, shade(color, 0.16 * (r(118 + i) - 0.5)), { wear: 0.8 }).rect(x0 + 0.03, y, x1 - 0.03, o.y1, z);
    w.surface(Mat.chippedPaint, shade(color, -0.3), { wear: 0.8 }).box(x1 - 0.03, o.y0, z - 0.03, x1 + 0.03, o.y1, z + 0.04, 'ktb');
  }
}

/** Light on the stairs, all night. */
export const slot: Draw = (w, _c, o, lot) => {
  const [block, dyed, sealed] = [lot.rnd(100) < 0.5, did(o, 'dyed'), did(o, 'sealed')];
  if (sealed) return closed(w, o, sealed, lot);
  if (dyed) return glazing(w, o, o.z - o.reveal + 0.02, { frame: filmOf(dyed, lot), seed: 0.95, mat: Mat.glassDyed });
  w.stream('core').surface(block ? Mat.glassBlock : Mat.glassFrosted, block ? 0xd8ffe6 : 0x9a978c, { seed: 0.99, glow: 0.1 + 0.06 * o.r(20), wear: 0.8 }).rect(o.x0, o.y0, o.x1, o.y1, o.z - o.reveal + 0.02);
};

/** Blades of metal before a window that nobody is to look into. */
export const louvre: Draw = (w, _c, o, lot) => {
  const { z, r } = o;
  const back = z - o.reveal;
  glazing(w, o, back, { frame: 0x2a2c2e, seed: litness(o), wear: 0.8, mat: Mat.glassFrosted });
  const color = mixColor(lot.paint, pick([0x8d8f8c, 0x4a4c4e, 0x9a8a6c], lot.rnd(101)), 0.7);
  w.stream('detail').surface(Mat.chippedPaint, color, { wear: 0.5 });
  const pitch = 0.13 + 0.09 * lot.rnd(102);
  const [part, shut] = [did(o, 'half') ?? did(o, 'split'), did(o, 'reduced')];
  const from = part ? lerp([o.y0, o.y1], 0.25 + 0.4 * part.r(100)) : o.y0;
  for (let y = from; y < o.y1 - 0.02; y += pitch) w.quad([o.x0, y, z + 0.01], [o.x1, y, z + 0.01], [o.x1, y + pitch * (shut ? 0.98 : 0.6), back + 0.05], [o.x0, y + pitch * (shut ? 0.98 : 0.6), back + 0.05]);
  const n = Math.max(1, Math.round((o.x1 - o.x0) / (0.9 + 0.6 * lot.rnd(103))));
  for (let i = 0; i <= n; i++) {
    const x = lerp([o.x0 + 0.02, o.x1 - 0.02], i / n);
    w.box(x - 0.02, o.y0, back + 0.02, x + 0.02, o.y1, z + 0.02, 'ktb');
  }
  if (r(21) < 0.3) w.decal('rust', o.x0 + 0.1, o.y0 - 0.8, o.x0 + 0.4, o.y0, z, { seed: r(22) });
};

/** Panes put in later, by one tenant or by the two who share the floor. */
function sashes(w: MeshWriter, o: Room, z: number, frame: number): void {
  const { r } = o.tenant;
  const n = Math.max(2, Math.round((o.x1 - o.x0) / (0.7 + 1.5 * r(26))));
  const joint = joints(o, n, 0.8 + 2.4 * r(29), (i) => r(40 + i));
  const next = 1 + Math.floor((n - 1) * r(23));
  for (let i = 0; i < n; i++) glazing(w, { ...o, x0: joint[i]!, x1: joint[i + 1]! }, z, { frame, seed: (i < next ? litness(o) : o.r(139)) * (0.7 + 0.3 * o.r(150 + i)), wear: 0.6 });
  w.stream('detail').surface(Mat.chippedPaint, frame, { wear: 0.7 });
  for (const x of joint.slice(1, -1)) w.box(x - 0.03, o.y0, z, x + 0.03, o.y1, z + 0.05, 'ktb');
}

/** A bar that has done without its front wall: parapet, stools, a string of lamps. */
export const deck: Draw = (w, c, o, lot) => {
  const { r, z } = o;
  const [span, DEEP] = [o.x1 - o.x0, 1 + 0.3 * lot.rnd(59)];
  const front = z - o.reveal;
  const seed = litness(o);
  const frame = shade(lot.paint, -0.2);
  const top = 0.88 + 0.2 * lot.rnd(62);
  const wall = () => w.stream('core').surface(lot.rnd(104) < 0.5 ? lot.main.mat : Mat.castConcrete, lot.rnd(104) < 0.5 ? lot.main.color : 0x9a968e, { wear: 0.8 });
  const shut = did(o, 'shut');
  if (shut || did(o, 'glassed') || roomBehind(c, { x0: o.x0 - 0.25, x1: o.x1 + 0.25, y0: 0, y1: 1 }, DEEP + o.reveal) < DEEP + o.reveal) {
    wall().rect(o.x0, o.y0, o.x1, top, z - 0.05);
    return shut ? closed(w, { ...o, y0: top }, shut, lot) : sashes(w, { ...o, y0: top }, z - 0.08, frame);
  }
  nook(w, { x0: o.x0, x1: o.x1, y0: o.y0, y1: o.y1, z0: front, depth: DEEP, wall: Mat.plaster, wallColor: mixColor(lot.paint, 0x7a6a58, 0.5), floor: Mat.concreteFloor, floorColor: 0x5d5a54 });
  const back = front - DEEP + 0.03;
  const n = Math.max(2, Math.round(span / (0.9 + 0.5 * lot.rnd(60))));
  for (let i = 0; i < n; i++) glazing(w, { x0: lerp([o.x0, o.x1], i / n) + 0.04, x1: lerp([o.x0, o.x1], (i + 1) / n) - 0.03, y0: 0.05, y1: 2.15 }, back, { frame, seed: Math.max(0, seed - (r(140 + i) < 0.3 ? 0.4 : 0)), wear: 0.5 });
  if (lot.rnd(105) < 0.55) {
    wall().box(o.x0, o.y0, z - 0.14, o.x1, top, z - 0.01, 'blr');
    if (r(23) < 0.6 && c.opposite >= 3) wallSign(w, 'wide', signSeed(c, 80 + c.level * 4 + c.wall.edge), lerp([o.x0, o.x1], 0.3 + 0.4 * r(24)), 0.2, top - 0.3, span - 0.3, c.swatch.neon, 0.36, z, { tags: ['drink', 'food', 'play'], color: undefined });
  } else {
    w.stream('detail').surface(Mat.chippedPaint, lot.paint, { wear: 0.8 });
    barsUp(w, o.x0 + 0.05, o.x1 - 0.05, o.y0 + 0.05, top, z - 0.06, 0.11 + 0.04 * lot.rnd(64), 0.014);
    w.box(o.x0, top, z - 0.1, o.x1, top + 0.045, z - 0.02, 'klr');
  }
  for (let i = 0, x = o.x0 + 0.35 + 0.5 * r(25); x < o.x1 - 0.3 && i < 6; i++, x += 0.55 + 0.9 * r(26 + i)) w.prop(r(32 + i) < 0.75 ? 'stool_plastic' : 'crate_plastic_red', x, o.y0, front - 0.32, { yaw: 6 * r(38 + i), seed: r(44 + i), wear: 0.7 });
  const rolled = did(o, 'rolled');
  if (rolled) {
    const m = Math.max(1, Math.round(span / (1 + 0.6 * rolled.r(100))));
    w.stream('core').surface(Mat.fabric, mixColor(0xa89a78, lot.paint, 0.4 * rolled.r(102)), { wear: 0.7 });
    for (let i = 0; i < m; i++) if (rolled.r(103 + i) < 0.8) w.box(lerp([o.x0, o.x1], i / m) + 0.03, lerp([top - 0.1, o.y1 - 0.3], rolled.r(111 + i) ** 1.5), z - 0.17, lerp([o.x0, o.x1], (i + 1) / m) - 0.03, o.y1, z - 0.15, 't');
  }
  if (seed < 0.4) return;
  if (r(27) < 0.35) return batten(w, lerp([o.x0, o.x1], 0.5), o.y1 - 0.01, front - DEEP * 0.5, Math.min(1.1, span - 0.3), { color: r(28) < 0.5 ? TUNGSTEN : FLUORESCENT, light: c.level < 10 });
  const k = Math.max(2, Math.round(span / (0.5 + 0.4 * r(29))));
  for (let i = 0; i < k; i++) w.prop('bulb_bare', lerp([o.x0, o.x1], (i + 0.5) / k), o.y1 - 0.01, front - 0.3, { glow: 0.85 });
  if (c.level < 10) bulb(w, lerp([o.x0, o.x1], 0.5), o.y1 - 0.35, front - 0.3, TUNGSTEN, 24 * k, { w: 0.5, range: 6, shadow: 0.3 });
};

/** A box of metal round one great window, a line of light inside it now and then. */
export function portal(w: MeshWriter, o: Room, lot: Lot): void {
  const v = (k: number) => lot.rnd(130 + k);
  const [t, out] = [0.08 + 0.16 * v(0), 0.08 + 0.34 * v(1) ** 1.5];
  const [z0, z1] = [o.z - o.reveal, o.z + out];
  const dark = v(2) < 0.4;
  w.stream('core').surface(Mat.metal, dark ? 0x1d1f21 : mixColor(lot.tower?.steel ?? lot.paint, 0x8a8a84, 0.25), { wear: 0.45 });
  const [a, b] = [o.x0 - (o.on.l ? 0 : t), o.x1 + (o.on.r ? 0 : t)];
  const ends = (o.on.l ? 'l' : '') + (o.on.r ? 'r' : '');
  w.box(a, o.y1, o.z, b, o.y1 + t, z1, `k${ends}`).box(a, o.y0 - Math.min(t, o.y0), o.z, b, o.y0, z1, `k${ends}`);
  // Linings, from the frame back to the glass.
  w.quad([o.x0, o.y0, z1], [o.x1, o.y0, z1], [o.x1, o.y0, z0], [o.x0, o.y0, z0]).quad([o.x0, o.y1, z0], [o.x1, o.y1, z0], [o.x1, o.y1, z1], [o.x0, o.y1, z1]);
  if (!o.on.l) w.box(o.x0 - t, o.y0, o.z, o.x0, o.y1, z1, 'ktb');
  if (!o.on.r) w.box(o.x1, o.y0, o.z, o.x1 + t, o.y1, z1, 'ktb');
  if (v(3) > 0.5 || !lot.tower || litness(o) < 0.4) return;
  w.surface(Mat.neon, lot.tower.film, { glow: 0.4 }).box(o.x0 + 0.02, o.y1 - 0.045, z1 - 0.06, o.x1 - 0.02, o.y1 - 0.02, z1 - 0.03, 'kt');
  w.emit((o.x0 + o.x1) / 2, o.y1 - 0.2, z1 + 0.1, lot.tower.film, 1.4);
}

/** Edges of n panes in an opening: of one width, or the more `uneven` the less like the pane beside it. */
export function joints({ x0, x1 }: Pick<Rect, 'x0' | 'x1'>, n: number, uneven: number, r: (i: number) => number): number[] {
  const sums = [0];
  for (let i = 0; i < n; i++) sums.push(sums[i]! + 1 + uneven * ((r(0) + 0.62 * i + 0.24 * r(i)) % 1));
  return sums.map((s) => x0 + ((x1 - x0) * s) / sums[n]!);
}

/** Glass with a coat of metal from floor to floor, parted by upright fins or by long rails. Whoever opened it up again did not match it. */
const COATS = [0x8a5a24, 0x1f6a56, 0x24568a, 0xa8b0b4, 0x5a3a6a] as const;
export const curtain: Draw = (w, c, o, lot) => {
  const refaced = did(o, 'refaced');
  const v = (k: number) => (refaced ? refaced.r(140 + k) : lot.rnd(140 + k));
  const span = o.whole.x1 - o.whole.x0;
  const lying = v(5) < 0.4;
  const n = Math.max(1, Math.round(span / (lying ? 1.5 + 1.3 * v(0) : 0.62 + 1.1 * v(0))));
  const joint = joints(o.whole, n, 1 + 1.6 * v(9), (i) => v(10 + i));
  const at = (i: number) => joint[i]!;
  const z = o.z - o.reveal;
  const out = did(o, 'gutted') ?? did(o, 'shut');
  if (out) return did(o, 'shut') ? closed(w, o, out, lot) : gutted(w, c, o, out);
  if (did(o, 'screened')) return louvre(w, c, { ...o, y0: o.y0 + 0.02 }, lot);
  const sill = refaced ? o.y0 : o.y0 + 1.05 * (o.tenant.r(33) < 0.4 ? v(1) : o.tenant.r(34)) ** 1.4;
  const some = did(o, 'dyed') ?? did(o, 'film') ?? did(o, 'split');
  const [p, q] = some ? [Math.floor(some.r(110) * n * 0.6), Math.ceil(n * (0.5 + 0.5 * some.r(111)))] : [n, n];
  const coat = pick(COATS, v(2));
  w.stream('core').surface(Mat.glass, coat, { seed: o.r(35), glow: litness(o) > 0.72 ? 0.01 : 0, wear: 0.4 });
  // One module of the coated glass to a pane, its upper part only.
  for (let i = 0; i < n; i++) {
    const [a, b] = [Math.max(o.x0, at(i)), Math.min(o.x1, at(i + 1))];
    const u = (x: number) => (i + (x - at(i)) / (at(i + 1) - at(i))) * 1.5;
    if ((i < p || i >= q) && b - a > 0.02) w.rect(a, sill, b, o.y1, z, [u(a), 0.64, u(b), 3.39]);
  }
  // Broken panes were never ordered again: sheet metal, film, a panel up to the counter behind it, or clear glass that shows the blinds.
  const broken = 0.3 + 0.6 * o.tenant.r(31);
  for (let i = 0; i < n; i++) {
    const [a, b, patch] = [Math.max(o.x0, at(i)), Math.min(o.x1, at(i + 1)), o.r(60 + i)];
    if (patch > broken || (i >= p && i < q) || b - a < 0.02) continue;
    const y = patch < broken * 0.2 ? o.y1 : lerp([sill, o.y1], 0.25 + 0.5 * o.r(76 + i));
    if (patch < broken * 0.5) w.surface(Mat.chippedPaint, mixColor(shade(faceOf(c, lot).color, 0.3 * (o.r(92 + i) - 0.5)), lot.paint, 0.5 * o.r(108 + i)), { wear: 0.6 }).rect(a, sill, b, y, z + 0.006);
    else if (patch < broken * 0.8) glazing(w, { x0: a, x1: b, y0: y, y1: o.y1 }, z + 0.006, { frame: 0x6a6c6a, seed: litness(o), mat: Mat.glassFrosted });
    else glazing(w, { x0: a, x1: b, y0: sill, y1: o.y1 }, z + 0.006, { frame: 0x6a6c6a, seed: 0.7 * litness(o) + 0.3 * o.r(124 + i) });
  }
  for (let i = p; i < q; i++) {
    const [a, b] = [Math.max(o.x0, at(i)), Math.min(o.x1, at(i + 1))];
    if (b - a > 0.02) glazing(w, { x0: a, x1: b, y0: sill, y1: o.y1 }, z, did(o, 'dyed') ? { frame: filmOf(some!, lot), seed: Math.max(0.8, litness(o)), mat: Mat.glassDyed } : { frame: 0x6a6c6a, seed: litness(o), mat: did(o, 'film') ? Mat.glassFrosted : Mat.window });
  }
  const steel = () => w.stream('core').surface(Mat.metal, shade(faceOf(c, lot).color, 0.12), { wear: 0.5 });
  // Below the sill the first builder's glass goes on, painted from behind; later ones took sheet metal.
  if (sill > o.y0 + 0.05 && refaced) steel().rect(o.x0, o.y0, o.x1, sill, z + 0.012);
  else if (sill > o.y0 + 0.05) w.stream('core').surface(Mat.glass, coat, { seed: o.r(35), wear: 0.5 }).rect(o.x0, o.y0, o.x1, sill, z + 0.012, [0, 0.04, o.x1 - o.x0, 0.6]);
  steel();
  const [fin, half] = [lying ? 0.02 : 0.05 + 0.2 * v(3) ** 2, 0.02 + 0.02 * v(4)];
  const rails = lying ? 2 + Math.floor(2 * v(6)) : o.tenant.r(35) < 0.6 ? 1 : 0;
  for (let i = 0; i < rails; i++) {
    const y = lerp([sill, o.y1], lying ? i / rails : 0.2 + 0.6 * o.tenant.r(36));
    w.box(o.x0, y - half, z, o.x1, y + half, z + (lying ? 0.06 + 0.14 * v(3) : 0.04), 'klr');
  }
  for (let i = 0; i <= n; i++) if (at(i) > o.x0 - 0.01 && at(i) < o.x1 + 0.01) w.box(at(i) - half, o.y0, z, at(i) + half, o.y1, z + fin, 'ktb');
  lettered(w, c, o, z + 0.02);
};

/** Tall window under an arch, stones or tiles on end around it. */
export const arch: Draw = (w, c, o, lot) => {
  const v = (k: number) => lot.rnd(150 + k);
  const [m, half] = [(o.x0 + o.x1) / 2, (o.x1 - o.x0) / 2];
  const high = Math.min(half, o.y1 - o.y0 - 0.5) * (v(0) < 0.6 ? 1 : 0.36);
  const spring = o.y1 - high;
  const back = o.z - o.reveal;
  const n = 8;
  const on = (i: number, r = 0): [number, number] => [m - (half + r) * Math.cos((Math.PI * i) / n), spring + (high + r) * Math.sin((Math.PI * i) / n)];
  const { mat, color, wear } = faceOf(c, lot);
  w.stream('core').surface(mat, color, { wear });
  for (let i = 0; i < n; i++) {
    const [[xa, ya], [xb, yb]] = [on(i), on(i + 1)];
    w.quad([xa, ya, o.z], [xb, yb, o.z], [xb, o.y1, o.z], [xa, o.y1, o.z]);
  }
  const ring = 0.1 + 0.12 * v(1);
  const front = o.z + 0.03 + 0.03 * v(2);
  w.surface(v(3) < 0.5 ? Mat.concrete : mat, v(3) < 0.5 ? 0xcfc4ac : shade(color, -0.25), { wear: 0.8 });
  for (let i = 0; i < n; i++) {
    const [[xa, ya], [xb, yb], [xc, yc], [xd, yd]] = [on(i), on(i + 1), on(i + 1, ring), on(i, ring)];
    w.quad([xa, ya, front], [xb, yb, front], [xc, yc, front], [xd, yd, front]).quad([xd, yd, front], [xc, yc, front], [xc, yc, o.z], [xd, yd, o.z]);
    w.quad([xa, ya, back], [xb, yb, back], [xb, yb, front], [xa, ya, front]);
  }
  for (const [a, b] of [[o.x0 - ring, o.x0], [o.x1, o.x1 + ring]] as const) w.box(a, o.y0, o.z, b, spring, front, 'kt');
  w.box(o.x0 - ring - 0.05, o.y0 - 0.12, o.z, o.x1 + ring + 0.05, o.y0, front + 0.06, 'k');
  const [shut, tolet, dyed] = [did(o, 'shut'), did(o, 'tolet'), did(o, 'dyed')];
  const mats = dyed ? Mat.glassDyed : did(o, 'film') ? Mat.glassFrosted : Mat.window;
  const frame = dyed ? filmOf(dyed, lot) : pick([0x23262a, 0xd8d2c2, 0x3a5a4c, 0x5a2420], v(4));
  if (shut) closed(w, o, shut, lot);
  else glazing(w, o, back, { frame, seed: tolet ? 0 : dyed ? Math.max(0.8, litness(o)) : litness(o), wear: 0.5, mat: mats });
  w.stream('detail').surface(Mat.chippedPaint, dyed ? 0x23262a : frame, { wear: 0.6 });
  w.box(o.x0, spring - 0.03, back, o.x1, spring + 0.04, back + 0.05, 'klr');
  lettered(w, c, o, back + 0.02);
};

/** Balcony closed with whatever the flat could afford: bars, tin, sashes, or grown over. */
export const caged: Draw = (w, c, o, lot) => {
  const { reach, tenant, r } = o;
  const seed = litness(o);
  glazing(w, o, o.z - o.reveal, { frame: pick([0x8d9290, 0x4a4d4c, 0xb0a894], tenant.r(22)), seed, wear: 0.6 });
  const steel = tenant.r(23) < 0.6 ? (lot.tower?.steel ?? lot.paint) : pick([0x3f7a5c, 0xb8b4a8, 0x7a4a34, 0x4a6a8c], tenant.r(24));
  const tin = { mat: pick([Mat.corrugated, Mat.boxProfile, Mat.rustCorrugated], tenant.r(25)), color: mixColor(steel, 0xb8b4a8, 0.45) };
  const apron = tenant.r(28) < 0.5 ? { mat: lot.main.mat, color: shade(lot.main.color, 0.08), wear: 0.7 } : { ...tin, wear: 0.8 };
  const closed_ = did(o, 'boarded') ?? did(o, 'paned');
  const [bare, grown, hung] = [did(o, 'bare'), did(o, 'grown'), did(o, 'hung')];
  if (closed_ || bare) return balcony(w, c, o, { slab: 0x9a968c, paint: steel, apron, guard: tenant.r(32) < 0.4 ? 'solid' : tenant.r(32) < 0.7 ? 'low' : 'bars', frame: 0x9a9c98 }, closed_);
  const [lo, hi] = clearSpan(c, reach, 0.06);
  const box: Rect = { x0: Math.max(lo, o.x0 - 0.12 - 0.3 * r(80)), x1: Math.min(hi, o.x1 + 0.12 + 0.3 * r(81)), y0: 0.02, y1: Math.min(c.h - 0.3, 2 + 0.95 * tenant.r(26)) };
  w.push().translate(0, 0, o.z);
  w.stream('core').surface(Mat.stainedConcrete, 0x9a968c, { wear: 0.85 }).box(box.x0, -0.13, 0, box.x1, 0.015, reach + 0.03, 'k');
  cage(w, box, { reach, color: steel, gap: 0.1 + 0.08 * tenant.r(31), roof: tenant.r(27) < 0.6 ? tin : null, apron: tenant.r(29) < 0.7 ? { ...apron, height: 0.3 + 0.8 * tenant.r(30) } : null });
  if (hung) laundry(w, box.x0 + 0.1, box.x1 - 0.1, box.y1 - 0.1, reach * 0.6, (k) => hung.r(110 + k), 0.7);
  if (grown) {
    for (let i = 0, x = box.x0 + 0.3; x < box.x1 - 0.2 && i < 4; i++, x += 0.4 + 0.4 * grown.r(100 + i)) w.stream('detail').prop(pick(['potted_plant_tall', 'fern_large', 'pachira', 'shrub'], grown.r(104 + i)), x, 0.03, reach * 0.55, { yaw: 6 * grown.r(108 + i), scale: 0.7 + 0.4 * grown.r(112 + i), seed: grown.r(116 + i) });
    w.prop('ivy_hanging', lerp([box.x0 + 0.4, box.x1 - 0.4], grown.r(120)), 0.3, reach + 0.03, { seed: grown.r(121) });
  }
  w.pop();
};

/** The stairs themselves show as shadows on the glass. */
export const shaft: Draw = (w, c, o, lot) => {
  const v = (k: number) => lot.rnd(170 + k);
  const z = o.z - o.reveal;
  const [lo, hi] = [o.on.d ? 0 : o.y0, o.on.u ? c.h : o.y1];
  const film = lot.tower?.film ?? TUNGSTEN;
  const shy = c.building.aspects[c.wall.edge] !== 'front';
  const look = v(shy ? 4 : 0);
  const block = look < 0.4;
  const tone = look < 0.55 && !shy ? mixColor(film, 0xffffff, 0.35) : pick([0xffd9a0, 0xd8ffe6, 0xffffff], v(1));
  const wide = o.x1 - o.x0;
  const n = Math.max(1, Math.round(wide / (0.7 + 0.5 * v(2))));
  const m = 2 + Math.floor(2 * v(3));
  if (block) w.stream('core').surface(Mat.glassBlock, tone, { seed: 0.99, glow: 0.12, wear: 0.6 }).rect(o.x0, lo, o.x1, hi, z);
  else for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) glazing(w, { x0: o.x0 + (wide * i) / n, x1: o.x0 + (wide * (i + 1)) / n, y0: lerp([lo, hi], j / m), y1: lerp([lo, hi], (j + 1) / m) }, z, { frame: tone, seed: 0.99, glow: 0.04 + 0.05 * o.r(120 + i * 4 + j), mat: Mat.glassDyed });
  // Two flights to a storey, one behind the other, and the landing between them.
  w.stream('core').surface(Mat.darkMetal, 0x0c0d0e);
  const flight = (xa: number, ya: number, xb: number, yb: number) => w.quad(xa < xb ? [xa, ya, z + 0.008] : [xb, yb, z + 0.008], xa < xb ? [xb, yb, z + 0.008] : [xa, ya, z + 0.008], xa < xb ? [xb, yb + 0.26, z + 0.008] : [xa, ya + 0.26, z + 0.008], xa < xb ? [xa, ya + 0.26, z + 0.008] : [xb, yb + 0.26, z + 0.008]);
  if (o.on.u && !shy && v(5) < 0.45) flight(o.x0 + 0.1, 0.02, o.x1 - 0.1, c.h * 0.5 - 0.2), flight(o.x1 - 0.1, c.h * 0.5 - 0.16, o.x0 + 0.1, c.h - 0.28);
  else if (!shy) for (const y of [0.02, c.h * (0.42 + 0.16 * v(6))]) if (y > lo && y + 0.3 < hi) w.rect(o.x0, y, lerp([o.x0, o.x1], v(7) < 0.5 ? 1 : 0.45), y + 0.24, z + 0.008);
  w.surface(Mat.metal, lot.tower?.steel ?? lot.paint, { wear: 0.6 });
  if (block) for (const t of [0.5]) w.box(o.x0, c.h * t - 0.05, z, o.x1, c.h * t + 0.05, z + 0.05, 'klr');
  else {
    for (let i = 1; i < n; i++) w.box(o.x0 + (wide * i) / n - 0.025, lo, z, o.x0 + (wide * i) / n + 0.025, hi, z + 0.06, 'ktb');
    for (let j = 1; j < m; j++) w.box(o.x0, lerp([lo, hi], j / m) - 0.02, z, o.x1, lerp([lo, hi], j / m) + 0.02, z + 0.05, 'klr');
  }
  if (c.level % 2 === 0) w.light('rect', (o.x0 + o.x1) / 2, c.h / 2, z + 0.05, { color: tone, power: 40, w: wide, h: c.h * 1.6, range: 9 });
};
