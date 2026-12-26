import { Mat, type MeshWriter, screenLight, screenSeed, signSlot } from '../../../../engine';
import type { WallCtx } from '../../context';
import { type Feature, lerp, type Rect, type Slice } from '../../plan';
import { bladeSign, fadedAd, leadOf, listedSign, mixColor, nits, pick, signCase, signFace, signGlow, signSeed, signStack, swanNeck, wallSign } from '../common';
import { drumAt } from './drum';
import { joints } from './fronts';
import type { Lot } from './house';
import type { Light } from './rules';

const NIGHT = ['food', 'drink', 'play', 'health', 'stay'] as const;

/** Where the names of a house stand out from its front: at one end of one front, if that end is free from top to bottom. */
export function signsAt(c: WallCtx, lot: Lot, features: readonly Feature<Light>[]): number | null {
  const e = c.wall.edge;
  if (!lot.tower || lot.tower.signs === 'none' || lot.tower.signs === 'roof' || c.opposite < 4.5 || c.rise > 0 || c.offset < 0) return null;
  const { aspects } = c.building;
  const fronts = ([0, 1, 2, 3] as const).filter((k) => aspects[k] === 'front');
  if (aspects[e] !== 'front' || pick(fronts, lot.rnd(28)) !== e) return null;
  const left = lot.rnd(24) < 0.5;
  for (const side of left ? ([0, 1] as const) : ([1, 0] as const)) {
    const x = side ? c.w - 0.22 : 0.22;
    const name = side ? 'right' : 'left';
    if (c.beside[side] || c.wall[name] === 'concave' || drumAt(c, lot, name)) continue;
    if (!features.some((g) => (g.z || g.rule.clears || g.what === 'escape') && g.x0 < x + 0.3 && g.x1 > x - 0.3)) return x;
  }
  return null;
}

/** This storey's share of them. */
export function signs(w: MeshWriter, { c, features }: Slice<Light>, lot: Lot): void {
  const x = signsAt(c, lot, features);
  if (x === null) return;
  const seed = signSeed(c, c.wall.edge * 31 + c.level);
  const s = (k: number) => lot.rnd(440 + c.level * 16 + k);
  const reach = Math.min(1.5, c.opposite * 0.22) * (0.75 + 0.25 * lot.rnd(27));
  const kind = lot.tower!.signs;
  if (kind === 'column') return column(w, c, lot, x, reach + 0.1, seed);
  if (kind === 'fins') {
    if (s(0) < 0.12) return;
    const high = 0.9 + 1.9 * s(1);
    bladeSign(w, seed, x, 0.2 + (c.h - high - 0.4) * s(2), high, reach * (0.7 + 0.5 * s(3)), c.swatch.neon, 0.42, 0, { color: undefined });
    return;
  }
  if (c.level % 3 !== 2 || s(0) > 0.9 - 0.03 * c.level) return;
  const top = Math.min(lot.to - c.level + 1, 3) * c.h - 0.5;
  // One case for the whole house, or a blade from each tenant, or both.
  const tall = s(1) < 0.6 ? signCase(w, seed, x, 0.3, Math.min(Math.floor((top - 0.3) / 0.36), 5 + Math.floor(6 * lot.rnd(26))), reach, 0.05, { tags: NIGHT }) + 0.3 : 0;
  if (top - tall > 1.2) signStack(w, (seed + 0.31) % 1, x, 0.25 + tall, top, reach, c.swatch.neon, 0.05);
}

/** One steel case from the first floor to above the roof, a panel or two to a floor. */
function column(w: MeshWriter, c: WallCtx, lot: Lot, x: number, reach: number, seed: number): void {
  const v = (k: number) => lot.rnd(230 + k);
  const [z0, z1, t] = [0.24, 0.24 + reach * (0.7 + 0.3 * v(0)), 0.12 + 0.08 * v(1)];
  const [a, b] = [c.level === 2 ? 0.25 : 0, c.h];
  w.stream('core').surface(Mat.metal, pick([0x2a2d30, 0xb4b2a8, lot.tower!.steel], v(2)), { wear: 0.5 });
  const k = 0.05;
  w.box(x - t, a, z0 - k, x + t, b, z0, 'tb').box(x - t, a, z1, x + t, b, z1 + k, 'tb').box(x - 0.04, 1.6, 0, x + 0.04, 1.68, z0 - k, 'kf');
  if (a) w.box(x - t, a - 0.04, z0 - k, x + t, a, z1 + k, 't');
  if (c.level === lot.to) w.box(x - t, b, z0 - k, x + t, b + 0.05, z1 + k, 'b');
  const tall = v(3) < 0.5;
  // Whoever pays more has the larger panel.
  const f = (k: number) => lot.rnd(500 + c.level * 16 + k);
  const n = tall ? 1 : 2 + Math.floor(3 * f(15));
  const edges = joints({ x0: a, x1: b }, n, 1.6, f);
  for (let i = 0; i < n; i++) {
    const vacant = f(8 + i) < 0.16;
    const [lo, hi] = [edges[i]! + 0.025, edges[i + 1]! - 0.025];
    const slot = vacant ? null : tall ? listedSign(c, 'tall', c.level - 2) : listedSign(c, 'wide', (c.level - 2) * 4 + i);
    w.surface(Mat.plastic, slot ? (slot.board ?? 0x1b1d20) : 0xb8b5aa, { wear: 0.6 }).box(x - t + 0.012, lo - 0.02, z0, x + t - 0.012, hi + 0.02, z1, 'tbkf');
    if (!slot) continue;
    // Letters keep their shape.
    const wide = Math.min(z1 - z0, (hi - lo) * slot.aspect);
    const tallness = Math.min(hi - lo, wide / slot.aspect);
    const [m, mid] = [(z0 + z1) / 2, (lo + hi) / 2];
    const [p, q, y0, y1] = [m - wide / 2, m + wide / 2, mid - tallness / 2, mid + tallness / 2];
    for (const e of [-1, 1]) {
      const side = x + e * t;
      signFace(w, slot, (h, v) => [side, lerp([y0, y1], v), lerp(e < 0 ? [p, q] : [q, p], h)], { seed: (seed + i * 0.37) % 1 });
      if (i === 0 && c.level % 2 === 0) signGlow(w, slot, side + e * 0.03, c.h / 2, m, wide, c.h, 0.42, [e, 0, 0]);
    }
  }
}

/** Panel under the windows of the next floor, as wide as its bar, with the name on it. */
export function board(w: MeshWriter, c: WallCtx, { x0, x1, r }: Feature<Light>, lot: Lot): void {
  const [y0, y1] = [c.h - 0.5 - 0.16 * lot.rnd(106), c.h + 0.06];
  if (c.opposite < 3.4 || c.rise > 0 || !c.above || !c.flush.up || x1 - x0 < 1.5) return;
  w.stream('core').surface(pick([Mat.metal, Mat.chippedPaint, Mat.boxProfile], r(100)), mixColor(pick([0x2c2f33, 0x8d8a82, 0x5a3a34, 0x30434a], r(101)), lot.tower?.steel ?? lot.paint, 0.25), { wear: 0.55 }).box(x0, y0, 0, x1, y1, 0.07, 'k');
  wallSign(w, 'wide', signSeed(c, 90 + c.level * 3 + c.wall.edge), lerp([x0, x1], 0.32 + 0.36 * r(102)), y0 + 0.05, y1 - y0 - 0.1, (x1 - x0) * 0.92, c.swatch.neon, r(103) < 0.85 ? 0.38 : 0, 0.075, { tags: ['drink', 'food', 'play', 'stay'], color: undefined });
}

/** A party wall is worth money: paint that has faded, a poster under lamps, a wall of LEDs. */
export function bill(w: MeshWriter, c: WallCtx, g: Feature<Light>, lot: Lot): void {
  const { whole, on, r } = g;
  const use = r(100);
  if (use < 0.4 || c.opposite < 6) return fadedAd(w, c, g);
  const lit = use > 0.75;
  const out = lit ? 0.24 : 0.12;
  const slot = signSlot('poster', signSeed({ town: c.town, cell: leadOf(c.town.grid, c.cell) }, 7 + c.wall.edge));
  const rim = 0.1;
  const face: Rect = { x0: whole.x0 + rim, x1: whole.x1 - rim, y0: whole.y0 + rim, y1: whole.y1 - rim };
  const cut: Rect = { x0: Math.max(g.x0, face.x0), x1: Math.min(g.x1, face.x1), y0: Math.max(g.y0, face.y0), y1: Math.min(g.y1, face.y1) };
  w.stream('core').surface(Mat.darkMetal, lit ? 0x141618 : mixColor(0x4a4c4a, lot.tower?.steel ?? 0x4a4c4a, 0.4), { wear: 0.6 });
  if (!on.l) w.box(g.x0, g.y0, 0, g.x0 + rim, g.y1, out + 0.03, 'ktb');
  if (!on.r) w.box(g.x1 - rim, g.y0, 0, g.x1, g.y1, out + 0.03, 'ktb');
  if (!on.d) w.box(g.x0, g.y0, 0, g.x1, g.y0 + rim, out + 0.03, 'k');
  if (!on.u) w.box(g.x0, g.y1 - rim, 0, g.x1, g.y1, out + 0.03, 'k');
  if (cut.x1 - cut.x0 < 0.05 || cut.y1 - cut.y0 < 0.05) return;
  const [u, t] = [(x: number) => (x - face.x0) / (face.x1 - face.x0), (y: number) => (y - face.y0) / (face.y1 - face.y0)];
  const programme = c.film(c.wall.edge);
  if (lit) {
    w.surface(Mat.screen, 0xffffff, { glow: 0.36, seed: screenSeed(programme, r(102)) }).rect(cut.x0, cut.y0, cut.x1, cut.y1, out, [u(cut.x0), t(cut.y0), u(cut.x1), t(cut.y1)]);
    w.light('rect', (cut.x0 + cut.x1) / 2, (cut.y0 + cut.y1) / 2, out + 0.05, { color: screenLight(programme, Math.min(face.x1 - face.x0, face.y1 - face.y0)), power: nits(0.36) * 0.25, w: cut.x1 - cut.x0, h: cut.y1 - cut.y0, range: 11, shadow: 0.4 });
    return;
  }
  // A poster keeps its proportions and fills the frame.
  const [wide, high] = [face.x1 - face.x0, face.y1 - face.y0];
  const part = Math.min(1, high / (wide / slot.aspect));
  const [ku, kv] = [Math.min(1, wide / (high * slot.aspect)), part];
  const uv = (x: number, y: number): [number, number] => [lerp([slot.uv[0], slot.uv[2]], 0.5 + (u(x) - 0.5) * ku), lerp([slot.uv[1], slot.uv[3]], 0.5 + (t(y) - 0.5) * kv)];
  w.surface(Mat.sign, 0xffffff, { glow: 0.12, seed: 0.4, wear: 0.7 }).rect(cut.x0, cut.y0, cut.x1, cut.y1, out, [...uv(cut.x0, cut.y0), ...uv(cut.x1, cut.y1)]);
  if (on.u) return;
  for (let i = 0, n = Math.max(1, Math.round((g.x1 - g.x0) / 1.6)); i < n; i++) swanNeck(w, lerp([g.x0, g.x1], (i + 0.5) / n), g.y1 + 0.05, 0, 0.8);
}

/** Coolers of every floor over one another, their pipes in a tray beside them. */
export function battery(w: MeshWriter, c: WallCtx, { x0, x1, y0, y1, r }: Feature<Light>): void {
  const m = (x0 + x1) / 2;
  const s = (k: number) => r(200 + (c.level % 32) * 16 + k);
  w.stream('core').surface(Mat.galvanised, 0xb9b8b2, { wear: 0.8 }).box(x1 - 0.1, y0, 0, x1 - 0.02, y1, 0.05, 'ktb');
  const n = s(0) < 0.14 ? 0 : s(0) < 0.5 ? 1 : s(0) < 0.88 ? 2 : 3;
  for (let i = 0; i < n; i++) {
    const y = y0 + 0.2 + ((y1 - y0 - 0.2) * i) / n + Math.max(0, (y1 - y0 - 0.2) / n - 0.85) * s(10 + i);
    if (y + 0.8 < y1) w.prop('ac_unit', m - 0.05 + 0.12 * (s(2 + i) - 0.5), y + 0.4, 0, { seed: s(3 + i), wear: 0.5 + 0.5 * s(4 + i) });
  }
  w.decal('leak', x0 + 0.1, Math.max(0, y0), x0 + 0.6, y0 + 0.9, 0, { seed: r(110) });
}
