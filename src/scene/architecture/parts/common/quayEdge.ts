import { Mat, type MatId, type MeshWriter } from '../../../../engine';
import { DECK_Y, type StyleId } from '../../../../model';
import type { DeckCtx } from '../../context';
import { stretchAt } from './character';
import { stack } from './clutter';
import { shade } from './colors';
import { edgeIn } from './frames';
import { queue } from './gather';
import { LAMP_POSTS, LAMPS_IN, TIMBER_LAMP } from './lampPosts';
import { bulb, MERCURY, SODIUM, TUNGSTEN } from './lamps';
import { quayUse, stepsAt } from './quay';
import { block } from './shapes';
import { pick } from './variety';

/** Railing along x from x0 to x1, standing on y at depth z. Up to 1.1 m high. */
type Rail = (w: MeshWriter, x0: number, x1: number, y: number, z: number, r: (i: number) => number) => void;

const evenly = (x0: number, x1: number, step: number, draw: (x: number, i: number) => void): void => {
  const n = Math.max(1, Math.round((x1 - x0) / step));
  for (let i = 0; i <= n; i++) draw(x0 + ((x1 - x0) * i) / n, i);
};

/** Three pipes on posts. */
const pipes = (mat: MatId, tint: number): Rail => (w, x0, x1, y, z) => {
  w.surface(mat, tint, { wear: 0.8 });
  evenly(x0, x1, 1.8, (x) => w.cylinder(x, y, z, y + 1.08, 0.024, 0.024, 6, 'none').box(x - 0.06, y, z - 0.06, x + 0.06, y + 0.012, z + 0.06, 'b'));
  w.tube([[x0, y + 1.09, z], [x1, y + 1.09, z]], 0.026, 7).tube([[x0, y + 0.72, z], [x1, y + 0.72, z]], 0.018, 6).tube([[x0, y + 0.36, z], [x1, y + 0.36, z]], 0.018, 6);
};

/** Chains between iron posts, one of them slack. */
const chains: Rail = (w, x0, x1, y, z, r) => {
  const at: number[] = [];
  evenly(x0, x1, 1.6, (x) => at.push(x));
  w.surface(Mat.chippedPaint, 0x2f3437, { wear: 0.9 });
  for (const x of at) w.lathe(x, z, [[0.085, y], [0.085, y + 0.08], [0.05, y + 0.14], [0.042, y + 0.86], [0.066, y + 0.9], [0.06, y + 0.97], [0.02, y + 1.01]], 8);
  w.surface(Mat.rust, 0x5d4c42, { wear: 0.9 });
  for (let i = 0; i + 1 < at.length; i++) for (const h of [0.85, 0.48]) w.cable([at[i]!, y + h, z], [at[i + 1]!, y + h, z], 0.06 + r(i) * (r(i + 9) < 0.2 ? 0.45 : 0.08), 0.014, 4);
};

/** Flat bars between two rails. */
const bars = (tint: number): Rail => (w, x0, x1, y, z, r) => {
  w.surface(Mat.chippedPaint, tint, { wear: 0.8 });
  evenly(x0, x1, 2, (x) => w.box(x - 0.03, y, z - 0.03, x + 0.03, y + 1.1, z + 0.03, 'b'));
  for (const h of [0.12, 1.02]) w.box(x0, y + h, z - 0.02, x1, y + h + 0.04, z + 0.02, 'lr');
  evenly(x0 + 0.1, x1 - 0.1, 0.17, (x, i) => {
    if (r(20 + i) > 0.05) w.box(x - 0.005, y + 0.16, z - 0.014, x + 0.005, y + 1.02, z + 0.014, 'tb');
  });
};

/** Cast posts with two beams through them. */
const cast: Rail = (w, x0, x1, y, z, r) => {
  evenly(x0 + 0.08, x1 - 0.08, 1.7, (x, i) => {
    w.surface(Mat.concrete, shade(0x8a8880, (r(i) - 0.5) * 0.25), { wear: 0.9 });
    block(w, x - 0.09, y, z - 0.09, x + 0.09, y + 1.02, z + 0.09, 0.02);
  });
  w.surface(Mat.concrete, 0x7c7a73, { wear: 0.9 });
  for (const h of [0.42, 0.78]) w.box(x0, y + h, z - 0.045, x1, y + h + 0.12, z + 0.045, 'lr');
};

/** Posts and boards, silver with age. */
const boards: Rail = (w, x0, x1, y, z, r) => {
  evenly(x0 + 0.06, x1 - 0.06, 1.7, (x, i) => {
    w.surface(Mat.timber, shade(0x6a5d50, (r(i) - 0.5) * 0.3), { wear: 1 }).box(x - 0.055, y, z - 0.055, x + 0.055, y + 1.02 + r(i) * 0.08, z + 0.055, 'b');
  });
  for (const [i, h] of [0.36, 0.86].entries()) w.surface(Mat.timber, 0x75685a, { wear: 1, seed: r(8 + i) }).box(x0, y + h, z - 0.085, x1, y + h + 0.13, z - 0.055, '');
};

/** Scaffold tubes and orange netting where a piece of the railing is gone. */
const netting: Rail = (w, x0, x1, y, z, r) => {
  w.surface(Mat.galvanised, 0x9a9f9d, { wear: 1 });
  for (const x of [x0 + 0.05, x1 - 0.05]) w.cylinder(x, y, z + 0.06, y + 1.25, 0.024, 0.024, 6, 'top');
  for (const h of [0.55, 1.05]) w.tube([[x0 - 0.12, y + h, z + 0.09], [x1 + 0.12, y + h + (r(0) - 0.5) * 0.12, z + 0.09]], 0.024, 6);
  w.stream('foliage').surface(Mat.tarp, 0xb5622c, { wear: 0.8 });
  const n = 6;
  for (let i = 0; i < n; i++) {
    const [a, b] = [i, i + 1].map((j) => x0 + ((x1 - x0) * j) / n);
    const low = (j: number) => y + 0.12 + Math.sin(j * 1.9 + r(1) * 6) * 0.06;
    w.quad([a!, low(i), z + 0.13], [b!, low(i + 1), z + 0.13], [b!, y + 1, z + 0.12], [a!, y + 1, z + 0.12]);
  }
  w.stream('detail');
};

const RAILS: Record<StyleId, readonly Rail[]> = {
  0: [pipes(Mat.galvanised, 0x8d9294), bars(0x3f5a52), cast, pipes(Mat.chippedPaint, 0x4a6a78), chains],
  1: [boards, chains, bars(0x2f3a36), cast],
  2: [bars(0x2c3033), pipes(Mat.steel, 0xa9adb0), chains, bars(0x59605f)],
  3: [pipes(Mat.chippedPaint, 0x9a7a30), pipes(Mat.rust, 0x7a5a48), cast, pipes(Mat.galvanised, 0x8d9294)],
  4: [boards, cast, pipes(Mat.rust, 0x7a6a58), chains],
  5: [bars(0xb0aaa0), pipes(Mat.chippedPaint, 0xa8b0ac), cast, chains],
};

/** Railing of the kind found on this stretch, now and then with a bay that was mended with something else. */
function railing(w: MeshWriter, c: DeckCtx, k: number, x0: number, x1: number, y: number): void {
  if (x1 - x0 < 0.5) return;
  const kinds = RAILS[c.style];
  const own = pick(kinds, stretchAt(c.cx, c.cz, 20, 2));
  const r = (i: number) => c.frnd(k, 600 + i);
  w.stream('detail');
  if (x1 - x0 < 3 || r(90) > 0.22) return own(w, x0, x1, y, 0.16, r);
  const a = x0 + 0.3 + r(91) * (x1 - x0 - 2.1);
  if (a - x0 > 0.5) own(w, x0, a, y, 0.16, r);
  const other = r(92) < 0.5 ? netting : kinds[(kinds.indexOf(own) + 1) % kinds.length]!;
  other(w, a + 0.08, a + 1.42, y, 0.16, r);
  if (x1 - a - 1.5 > 0.5) own(w, a + 1.5, x1, y, 0.16, r);
}

/** Coping: one material for a stretch, with stones that were replaced, have settled or are gone. */
function coping(w: MeshWriter, c: DeckCtx, k: number, l: number): void {
  const kind = stretchAt(c.cx, c.cz, 28, 3);
  const [mat, tint] = kind < 0.5 ? ([Mat.concrete, 0x7b7974] as const) : kind < 0.8 ? ([Mat.rock, 0x74736f] as const) : ([Mat.stainedConcrete, 0x85827a] as const);
  const n = Math.max(2, Math.round(l / (kind < 0.5 ? 1.3 : 0.95)));
  w.stream('core');
  for (let i = 0; i < n; i++) {
    const [a, b] = [(l * i) / n, (l * (i + 1)) / n];
    const [s, q] = [c.frnd(k, 120 + i), c.frnd(k, 145 + i)];
    const fresh = q < 0.12;
    const lost = q > 0.95;
    if (lost) w.surface(Mat.gravel, 0x6a675f, { wear: 1 });
    else w.surface(fresh ? Mat.concrete : mat, shade(fresh ? 0x96948c : tint, (s - 0.5) * 0.18), { wear: fresh ? 0.4 : 0.8 });
    const h = lost ? 0.004 : 0.03 + (q > 0.86 ? -0.018 : s * 0.008);
    const f = h + (q > 0.86 && !lost ? 0.014 : 0);
    w.quad([a, h - 0.03, -0.03], [a, h, 0], [b, h, 0], [b, h - 0.03, -0.03]);
    w.quad([a, h, 0], [a, f, 0.42], [b, f, 0.42], [b, h, 0]);
    w.quad([a, f, 0.42], [a, 0, 0.44], [b, 0, 0.44], [b, f, 0.42]);
    w.quad([a, -0.3, -0.03], [a, h - 0.03, -0.03], [b, h - 0.03, -0.03], [b, -0.3, -0.03]);
  }
}

/** Coping stones, then a railing for walkers or bollards for boats. */
export function quayside(w: MeshWriter, c: DeckCtx, k: number): void {
  const l = edgeIn(w, c.foot, k, DECK_Y);
  coping(w, c, k, l);
  if (c.reserved) return;
  const use = quayUse(c, k);
  const y = 0.035;
  if (use === 'steps' && l > 4.5) {
    // The landing lies between stepsAt(l) − 1.1 and stepsAt(l) from the other end.
    const gap = l - stepsAt(l);
    railing(w, c, k, 0.1, gap, y);
    railing(w, c, k, gap + 1.1, l - 0.1, y);
    w.push().translate(gap + 0.55, 0, 0).rotate('y', Math.PI).anchor('landing', 0, 0, 0).pop();
    // For the ferry, or whoever rows across.
    for (const e of [-1, 1]) w.push().translate(gap + 0.55 + e * 0.95, 0, 0.6 + 0.3 * c.frnd(k, 139 + e)).rotate('y', Math.PI + e * 0.35).anchor('stop', 0, 0, 0).pop();
    if (c.frnd(k, 135) < 0.7) landing(w, gap - 0.35, (i) => c.frnd(k, 136 + i));
  } else if (use === 'mooring' || use === 'tyres' || use === 'piles') {
    berth(w, c, k, l, y);
  } else if (use === 'ladder') {
    const x = l * (0.7 - 0.4 * c.frnd(k, 12));
    railing(w, c, k, 0.1, x - 0.4, y);
    railing(w, c, k, x + 0.4, l - 0.1, y);
  } else railing(w, c, k, 0.1, l - 0.1, y);
  quayLamp(w, c, k, l, use === 'steps' ? 0.18 : 0.5);
}

/**
 * Lamps along the water, all of a kind for a stretch: without them whoever walks there is a black shape before the shop fronts.
 * A small place has one on a timber pole at a corner, to find home by.
 */
function quayLamp(w: MeshWriter, c: DeckCtx, k: number, l: number, at: number): void {
  const corner = c.covered || c.crnd(862) >= c.homely ? undefined : [0, 1, 2, 3].find((i) => c.edges[i] === 'open' && c.edges[(i + 3) & 3] === 'open');
  if (corner !== undefined) {
    if (k !== corner) return;
    w.push().translate(0.55, 0, 0.55).rotate('y', Math.PI / 4).anchor('block', 0, 0, 0, 0.12);
    TIMBER_LAMP.draw(w, { seed: c.crnd(863), state: 'lit', color: TUNGSTEN, candela: 1800, glass: true });
    w.pop();
    return;
  }
  if (l <= 3 || c.homely >= 1 || c.frnd(k, 141) >= 0.6) return;
  const lamp = LAMP_POSTS[pick(LAMPS_IN[c.style].wide, stretchAt(c.cx, c.cz, 40, 9))]!;
  w.push().translate(l * at, 0, 0.55).anchor('block', 0, 0, 0, 0.12);
  // Stronger than in a lane: from the water, everybody has the shop fronts behind them.
  lamp.draw(w, { seed: c.frnd(k, 142), state: c.frnd(k, 143) < 0.08 ? 'flicker' : 'lit', color: SODIUM, gain: 3 });
  w.pop();
}

/** Where the ferry calls: a post with its name, times behind glass, a lamp, and people waiting for the next one. */
function landing(w: MeshWriter, x: number, r: (i: number) => number): void {
  const tint = pick([0x2f4f86, 0x8a3a2a, 0x2f5a45], r(0));
  w.stream('detail').surface(Mat.metal, 0x5b6062, { wear: 0.8 }).cylinder(x, 0, 0.5, 3.1, 0.045, 0.04, 9, 'top').box(x - 0.04, 2.98, 0.5, x + 0.04, 3.04, 0.95, '');
  w.surface(Mat.metal, tint, { wear: 0.6 }).cylinder(x, 2.36, 0.5, 2.4, 0.26, 0.26, 16, 'both').box(x - 0.36, 2.5, 0.475, x + 0.36, 2.76, 0.525, '');
  w.surface(Mat.metal, 0xd8d6cc, { wear: 0.6 });
  for (const e of [-1, 1]) w.box(x - 0.28, 2.58, 0.5 + e * 0.026 - 0.001, x + 0.1 + r(1) * 0.18, 2.68, 0.5 + e * 0.026 + 0.001, 'lrtb');
  w.surface(Mat.metal, 0x3a3f42, { wear: 0.7 }).box(x - 0.26, 1.05, 0.545, x + 0.26, 1.75, 0.6, '');
  w.decal('flyers', x - 0.22, 1.1, x + 0.22, 1.7, 0.602, { seed: r(2) });
  w.stream('core').surface(Mat.neon, MERCURY, { glow: 0.6 }).cylinder(x, 2.9, 0.88, 2.98, 0.06, 0.03, 8, 'both');
  bulb(w, x, 2.86, 0.88, MERCURY, 70, { range: 9 });
  w.anchor('block', x, 0, 0.5, 0.12).anchor('lamp', x, 2.92, 0.88, 0.8, MERCURY);
  queue(w, x + 0.25, 0.95, 5, -1);
}

/** Things to make a line fast to, 0.55 in from the edge. Each returns the radius the rope lies round. */
const FAST: readonly ((w: MeshWriter, x: number, y: number, s: number) => number)[] = [
  (w, x, y, s) => {
    w.prop('bollard', x, y, 0.55, { yaw: s * 6, tint: s < 0.5 ? 0x5a5d5e : 0x8a7a40, wear: 0.9, seed: s });
    return 0.15;
  },
  // Horned cleat.
  (w, x, y) => {
    w.surface(Mat.rust, 0x4f4640, { wear: 0.9 }).box(x - 0.2, y, 0.47, x + 0.2, y + 0.03, 0.63, 'b').cylinder(x - 0.08, y + 0.03, 0.55, y + 0.17, 0.045, 0.04, 8, 'none').cylinder(x + 0.08, y + 0.03, 0.55, y + 0.17, 0.045, 0.04, 8, 'none');
    w.tube([[x - 0.34, y + 0.25, 0.55], [x - 0.2, y + 0.2, 0.55], [x + 0.2, y + 0.2, 0.55], [x + 0.34, y + 0.25, 0.55]], 0.04, 7);
    return 0.13;
  },
  // Timber post with an iron pin through it.
  (w, x, y, s) => {
    w.surface(Mat.timber, shade(0x5c5045, (s - 0.5) * 0.3), { wear: 1 });
    block(w, x - 0.13, y, 0.42, x + 0.13, y + 0.75, 0.68, 0.03);
    w.surface(Mat.rust, 0x4f4640, { wear: 1 }).tube([[x - 0.3, y + 0.52, 0.55], [x + 0.3, y + 0.52, 0.55]], 0.022, 6);
    return 0.19;
  },
  // Mushroom of cast iron.
  (w, x, y) => {
    w.surface(Mat.chippedPaint, 0x33383a, { wear: 0.9 }).lathe(x, 0.55, [[0.2, y], [0.2, y + 0.04], [0.12, y + 0.09], [0.11, y + 0.33], [0.19, y + 0.38], [0.19, y + 0.45], [0.1, y + 0.5], [0.01, y + 0.51]], 12);
    return 0.14;
  },
];

/** Working edge: a timber kerb and something to moor to with its lines. */
function berth(w: MeshWriter, c: DeckCtx, k: number, l: number, y: number): void {
  const s = c.frnd(k, 140);
  w.stream('detail').surface(Mat.timber, 0x5b5046, { wear: 1 });
  block(w, 0.2, y + 0.05, 0.05, l - 0.2, y + 0.2, 0.2, 0.015);
  for (let x = 0.5; x < l - 0.4; x += 1.6) w.box(x, y, 0.07, x + 0.22, y + 0.06, 0.18, 'tb');
  const fast = pick(FAST, c.frnd(k, 139));
  for (const t of l > 5 ? [0.24, 0.76] : [0.5]) {
    const x = l * t;
    const r = fast(w, x, y, (s + t) % 1);
    if (c.frnd(k, 141 + Math.round(t * 9)) > 0.55) continue;
    w.surface(Mat.fabric, s < 0.7 ? 0x8d8068 : 0x3f5f78, { wear: 0.8 });
    for (const h of [0.11, 0.145, 0.18]) w.tube(Array.from({ length: 9 }, (_, i) => [x + Math.cos(i * 0.785) * r, y + h, 0.55 + Math.sin(i * 0.785) * r] as const), 0.016, 4);
    w.tube([[x + r * 0.7, y + 0.15, 0.44], [x + 0.25, y + 0.21, 0.1], [x + 0.3, y - 0.1, -0.14], [x + 0.34, y - 0.7, -0.16]], 0.015, 5);
  }
}

/** What crews leave behind on a working edge. */
export function leftBehind(w: MeshWriter, c: DeckCtx, k: number): void {
  if (!['mooring', 'tyres', 'piles'].includes(quayUse(c, k))) return;
  const l = edgeIn(w, c.foot, k, DECK_Y);
  const y = 0.035;
  const s = c.frnd(k, 140);
  const q = (i: number) => c.frnd(k, 150 + i);
  w.stream('detail');
  if (s < 0.25) w.prop('rope_coil', l * 0.5, y, 0.75, { yaw: s * 9, scale: 1.1, seed: s, wear: 0.7 });
  else if (s < 0.42) {
    w.surface(Mat.galvanised, 0x8d9294, { wear: 0.8 }).cylinder(l * 0.5, 0, 0.6, 1.5, 0.028, 0.028, 7, 'top');
    w.prop('lifebuoy', l * 0.5, 1.05, 0.63, { seed: s, wear: 0.6 });
  } else if (s < 0.6) {
    // The catch waits for a van.
    stack(w, ['styrofoam_box', 'styrofoam_box', 'styrofoam_box'], l * 0.5 - 0.32, 0, 0.8, q, 0);
    stack(w, q(4) < 0.5 ? ['styrofoam_box'] : ['crate_plastic_red', 'crate_plastic_red'], l * 0.5 + 0.34, 0, 0.85, q, 5);
  } else if (s < 0.75) {
    // Heap of net with its floats.
    w.surface(Mat.fabric, 0x3f5a52, { wear: 0.9 });
    for (let i = 0; i < 9; i++) {
      const a = i * 0.7 + q(i) * 0.5;
      const R = 0.42 - i * 0.035;
      w.tube([0, 1, 2, 3, 4].map((j) => [l * 0.5 + Math.cos(a + j * 0.8) * R, 0.05 + i * 0.035 + Math.sin(j * 1.7 + i) * 0.02, 0.85 + Math.sin(a + j * 0.8) * R] as const), 0.05, 5);
    }
    w.surface(Mat.plastic, 0xa8673c, { wear: 0.8 });
    for (let i = 0; i < 4; i++) w.cylinder(l * 0.5 + Math.cos(i * 1.9) * 0.4, 0.12, 0.85 + Math.sin(i * 1.9) * 0.35, 0.22, 0.05, 0.05, 7, 'both');
  } else if (s < 0.86) w.prop('barrel_plastic', l * 0.47, 0, 0.8, { yaw: q(1) * 6, seed: q(1), wear: 0.8 }).prop('bucket', l * 0.47 + 0.5, 0, 0.75, { yaw: q(2) * 6, seed: q(2), scale: 0.8 });
}

/** Mast on a corner of the quay with a red or green lamp for the boats. */
export function harbourLight(w: MeshWriter, c: DeckCtx): void {
  const k = [0, 1, 2, 3].find((i) => c.edges[i] === 'open' && c.edges[(i + 3) & 3] === 'open');
  if (k === undefined || c.frnd(k, 175) > 0.3 * (1 - c.homely)) return;
  const color = c.frnd(k, 176) < 0.6 ? 0xff2416 : 0x28ff7a;
  const high = 2.3 + c.frnd(k, 177) * 1.4;
  edgeIn(w, c.foot, k, DECK_Y);
  const [x, z] = [0.55, 0.55];
  w.stream('detail').surface(Mat.metal, color === 0x28ff7a ? 0x2f5a45 : 0x7a2f26, { wear: 1 });
  w.cylinder(x, 0, z, 0.35, 0.16, 0.14, 10, 'top').cylinder(x, 0.35, z, high, 0.05, 0.045, 8, 'none').cylinder(x, high, z, high + 0.05, 0.12, 0.12, 10, 'both').cylinder(x, high + 0.27, z, high + 0.35, 0.12, 0.03, 10, 'both');
  w.stream('core').surface(Mat.neon, color, { glow: 0.45 }).cylinder(x, high + 0.05, z, high + 0.27, 0.08, 0.08, 9, 'none');
  w.light('point', x, high + 0.16, z, { color, power: 14, w: 0.2 });
}
