import { Mat, type MeshWriter } from '../../../../engine';
import { hash } from '../../../../model';
import type { DeckCtx, QuayCtx, RoomCtx, UnderCtx } from '../../context';
import { bulb, cable, centreFrame, downlight, edgeIn, edgeOut } from '../common';
import { mix } from '../vapor/outline';
import { festoon } from './timber';
import { growLight, STEEL, timber } from './facade';
import { bush, fern, flower, grassTuft, green, mushroom, mushroomPatch, smallTree, vineCurtain } from './plants';

const DECK = 1.6;
/** Neighbourhoods where moss has taken the boards. */
const mossy = (c: RoomCtx): boolean => hash(Math.round(c.cx / 11), Math.round(c.cz / 11), 63) < 0.5;

export function deck(w: MeshWriter, c: DeckCtx): void {
  const { foot, edges } = c;
  const wood = mix(0x9a7c5a, 0x6a6a60, 0.35);
  const moss = mossy(c);
  w.surface(moss ? Mat.soil : Mat.wood, moss ? 0x829a54 : wood, { wear: 0.8 }).slab(foot, DECK);
  if (moss) {
    // Stepping boards across the middle.
    const { hx } = centreFrame(w, foot, DECK);
    w.stream('detail').surface(Mat.wood, wood, { wear: 0.7 });
    for (let i = 0; i < 6; i++) {
      const x = -hx + (2 * hx * (i + 0.5)) / 6;
      const o = (c.rnd(20 + i) - 0.5) * 0.3;
      w.box(x - 0.32, 0, -0.62 + o, x + 0.32, 0.07, 0.62 + o, 'b');
    }
  }
  const shade = c.covered && c.headroom < 8;
  for (let k = 0; k < 4; k++) {
    if (edges[k] === 'joined') continue;
    const l = edgeIn(w, foot, k, DECK);
    if (edges[k] === 'open') {
      seaRail(w, c, l, k);
      continue;
    }
    // Along a building: green verges either side of the doorway.
    for (const [a, b] of [[0.3, l * 0.5 - 1], [l * 0.5 + 1, l - 0.3]] as const) {
      const n = Math.floor((b - a) / 0.6);
      for (let i = 0; i < n; i++) {
        const x = a + ((b - a) * (i + 0.5)) / n;
        const s = c.rnd(30 + k * 10 + i + (a > 1 ? 5 : 0));
        if (shade && s < 0.4) mushroomPatch(w, x, 0, 0.3, s, 1.2, 2);
        else if (s < 0.6) grassTuft(w, x, 0, 0.25, s, 1.1);
        else if (s < 0.8) fern(w, x, 0, 0.3, s, 0.9);
      }
    }
  }
  if (c.reserved) return;
  for (let k = 0; k < 4; k++) {
    if (edges[k] === 'joined' || edges[(k + 3) % 4] === 'joined') continue;
    const gx = c.cx - foot[k * 2]!;
    const gz = c.cz - foot[k * 2 + 1]!;
    const l = Math.hypot(gx, gz) || 1;
    w.frame(foot[k * 2]! + (gx / l) * 1.35, DECK, foot[k * 2 + 1]! + (gz / l) * 1.35, gz / l, -gx / l);
    const t = c.rnd(70 + k);
    if (shade) {
      mushroomPatch(w, 0, 0, 0, t, 2.2, 4);
      w.anchor('spores', 0, 1, 0, 1, 0x7dffc8);
    } else if (t < 0.4) {
      planterRing(w, 0.85, timber(c));
      smallTree(w, 0, 0.35, 0, t * 2, 1.15, green(t), t < 0.16 ? 0xffa8d8 : 0);
      for (let i = 0; i < 4; i++) flower(w, Math.cos(i * 1.6) * 0.55, 0.36, Math.sin(i * 1.6) * 0.55, t + i * 0.2, 0.9);
    } else if (t < 0.7) lampPost(w, c.swatch.neon2);
    else {
      bush(w, 0, 0, 0, t, 1.3);
      fern(w, 0.7, 0, 0.2, t, 1.1);
      flower(w, -0.6, 0, 0.3, t, 1.1);
    }
  }
  if (moss)
    for (let i = 0; i < 5; i++) {
      const a = c.rnd(80 + i) * 6.3;
      const d = 1.5 + c.rnd(90 + i);
      w.frame(c.cx, DECK, c.cz);
      if (i < 4) grassTuft(w, Math.cos(a) * d, 0, Math.sin(a) * d, c.rnd(100 + i), 1, 0x7c9a48);
      else flower(w, Math.cos(a) * d, 0, Math.sin(a) * d, c.rnd(100 + i));
    }
}

function planterRing(w: MeshWriter, r: number, color: number): void {
  w.stream('detail').surface(Mat.wood, color, { wear: 0.5 }).cylinder(0, 0, 0, 0.42, r, r, 9, 'none');
  w.surface(Mat.soil, 0x43382a).cylinder(0, 0.2, 0, 0.36, r - 0.04, r - 0.04, 8, 'top');
}

/** Crooked wooden post with a hanging glow-gourd over the path (local +z). */
function lampPost(w: MeshWriter, color: number): void {
  w.stream('detail').surface(Mat.wood, 0x6e553e, { wear: 0.6 }).tube([[0, 0, -0.2], [0.05, 1.5, -0.25], [0, 2.5, -0.1], [0, 2.85, 0.5]], 0.07, 5);
  w.surface(Mat.wood, 0x3a3026).box(-0.02, 2.5, 0.48, 0.02, 2.85, 0.52, 'tb');
  w.surface(Mat.neon, color, { glow: 0.32 }).cylinder(0, 2.1, 0.5, 2.38, 0.19, 0.17, 7, 'both').cylinder(0, 2.38, 0.5, 2.52, 0.17, 0.05, 7, 'none');
  bulb(w, 0, 2.24, 0.5, color, 240, { w: 0.36, shadow: 1 });
  w.anchor('lamp', 0, 2.2, 0.5, 1, color);
}

/** Posts and slack rope on the sea side, planted here and there. */
function seaRail(w: MeshWriter, c: DeckCtx, l: number, k: number): void {
  w.stream('core').surface(Mat.wood, 0x7a6248, { wear: 0.7 }).box(0, 0, 0, l, 0.14, 0.3, 'b');
  if (c.rnd(40 + k) < 0.75) {
    w.stream('detail').surface(Mat.wood, 0x6e553e, { wear: 0.7 });
    const n = 3;
    const post = (i: number) => 0.2 + ((l - 0.4) * i) / n;
    for (let i = 0; i <= n; i++) w.cylinder(post(i), 0.1, 0.15, 1, 0.07, 0.055, 5, 'top');
    w.surface(Mat.fabric, 0xc8b488, { wear: 0.5 });
    for (let i = 0; i < n; i++) cable(w, [post(i), 0.9, 0.15], [post(i + 1), 0.9, 0.15], 0.16, 0.035, 3);
    if (c.rnd(48 + k) < 0.4 && c.headroom > 4) {
      w.surface(Mat.wood, 0x6e553e, { wear: 0.7 });
      for (const x of [post(0), post(n)]) w.box(x - 0.05, 0.9, 0.1, x + 0.05, 2.6, 0.2, 'b');
      festoon(w, [post(0), 2.55, 0.15], [post(n), 2.55, 0.15], 0.35, 0xffc070, 6);
    }
  }
  for (let i = 0; i < 3; i++) {
    const s = c.rnd(44 + k * 4 + i);
    const x = 0.5 + (l - 1) * s;
    if (s < 0.4) fern(w, x, 0.1, 0.1, s, 1);
    else grassTuft(w, x, 0.1, 0.1, s, 1.2);
  }
}

/** Log piles and mangrove roots holding back an earth bank; fungus glows at the waterline. */
export function quay(w: MeshWriter, c: QuayCtx): void {
  const { h } = c;
  const e = c.wall.edge;
  w.stream('core').surface(Mat.rock, 0x5a5644, { wear: 0.9 }).rect(0, 0, c.w, h);
  const wood = 0x6a5640;
  w.surface(Mat.wood, wood, { wear: 0.9 });
  const n = Math.max(2, Math.round(c.w / 1.5));
  for (let i = 0; i < n; i++) {
    const x = (c.w * (i + 0.5)) / n;
    const s = c.rnd(20 + e * 6 + i);
    w.cylinder(x, 3, 0.16 + 0.1 * s, h - 0.35 * s, 0.24, 0.2, 7, 'top');
  }
  w.box(0, h - 0.62, 0.2, c.w, h - 0.4, 0.48, 'lr');
  w.box(0, h - 0.16, 0, c.w, h + 0.02, 0.3, 'lrk');
  const s = c.rnd(30 + e);
  if (s < 0.6) mangrove(w, c.w * (0.25 + 0.5 * s), h, s);
  const m = c.w * c.rnd(31 + e);
  vineCurtain(w, m * 0.7, h, 0.36, 1.3, 1.1, s);
  for (let i = 0; i < 3; i++) {
    const t = c.rnd(34 + e * 3 + i);
    mushroom(w, 0.4 + (c.w - 0.8) * t, h - 0.42, 0.38, t, 1.5, i % 2 ? 0x4affc8 : 0x5ab4ff, 0.26);
  }
  bulb(w, c.w * 0.5, h - 0.4, 0.7, 0x4adfd0, 70, { w: 0.5 });
}

/** Stilt roots arching from the bank into the water. */
function mangrove(w: MeshWriter, x: number, h: number, seed: number): void {
  w.stream('detail').surface(Mat.bark, 0x5c4a38, { wear: 0.8 });
  for (let i = 0; i < 4; i++) {
    const a = (i - 1.5) * 0.55 + (seed - 0.5) * 0.3;
    const d = 1 + 0.35 * ((i * 0.37 + seed) % 1);
    w.tube([[x, h - 0.1, 0.2], [x + Math.sin(a) * d * 0.6, h - 0.35, 0.3 + d * 0.5], [x + Math.sin(a) * d * 1.1, h - 1.2, 0.3 + d * 0.85], [x + Math.sin(a) * d * 1.25, h - 2.6, 0.3 + d * 0.95]], 0.075, 4);
  }
  bush(w, x, h - 0.1, 0.35, seed, 1.25, 0x4f7f48);
}

/** Joists, struts to the building, hanging moss and a lamp; high up, a slung deck. */
export function underside(w: MeshWriter, c: UnderCtx): void {
  const wood = timber(c);
  w.surface(Mat.wood, mix(wood, 0x2a241c, 0.35), { wear: 0.6 }).slab(c.foot, c.y, false);
  for (let k = 0; k < 4; k++) {
    const l = edgeOut(w, c.foot, k, c.y);
    if (c.edges[k] === 'open') {
      w.stream('core').surface(Mat.wood, wood, { wear: 0.5 }).box(0, -0.3, -0.24, l, 0, 0, 't');
      const s = c.rnd(20 + k);
      vineCurtain(w, 0.3 + s * 0.8, -0.24, -0.05, l * 0.4 + s, Math.min(c.gap * 0.55, 1 + 1.6 * s), s);
      if (s > 0.55) vineCurtain(w, l * 0.62, -0.24, -0.3, l * 0.3, Math.min(c.gap * 0.5, 1.2), s + 0.3, 0x5fae8a, 0.12);
    } else if (c.edges[k] === 'abuts') {
      w.stream('core').surface(Mat.wood, wood, { wear: 0.5 });
      for (const x of [l * 0.18, l * 0.82]) w.tube([[x, -2.1, 0.3], [x, -0.1, -2.1]], 0.12, 4);
      w.box(l * 0.1, -2.3, 0.1, l * 0.9, -2.05, 0.34, '');
    }
  }
  const { hx, hz } = centreFrame(w, c.foot, c.y);
  w.stream('core').surface(Mat.wood, wood, { wear: 0.5 });
  for (let i = 0; i < 4; i++) {
    const x = -hx + (2 * hx * (i + 0.5)) / 4;
    w.box(x - 0.09, -0.24, -hz, x + 0.09, 0, hz, 'tkf');
  }
  const glow = growLight(c);
  if (c.gap > 6 && c.rnd(24) < 0.55 && c.edges.includes('abuts')) slungDeck(w, c, Math.min(hx, 1.7), Math.min(hz, 1.5), glow);
  else {
    const drop = Math.min(1.1, c.gap * 0.25);
    w.stream('detail').surface(Mat.darkMetal, 0x2c2a26).box(-0.02, -drop, -0.02, 0.02, 0, 0.02, 'tb').cylinder(0, -drop, 0, -drop + 0.2, 0.34, 0.08, 8, 'none');
    w.surface(Mat.neon, glow, { glow: 0.36 }).cylinder(0, -drop - 0.16, 0, -drop, 0.14, 0.24, 7, 'both');
    downlight(w, 0, -drop - 0.17, 0, glow, 420, 1.2, { w: 0.4, shadow: 0.9 });
  }
}

/** Platform on ropes under a hanging room: planks, cushions of green, a lantern. */
function slungDeck(w: MeshWriter, c: UnderCtx, hx: number, hz: number, glow: number): void {
  const y = -2.55;
  w.stream('core').surface(Mat.wood, 0x9c7d58, { wear: 0.7 });
  for (let i = 0; i < 5; i++) {
    const x = -hx + (2 * hx * i) / 5;
    w.box(x + 0.03, y - 0.06, -hz, x + (2 * hx) / 5 - 0.03, y + 0.04 - 0.05 * Math.abs(i - 2), hz, '');
  }
  w.stream('detail').surface(Mat.fabric, 0xc8b488, { wear: 0.5 });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) w.tube([[sx * hx, y, sz * hz], [sx * hx * 1.1, 0, sz * hz * 1.1]], 0.035, 3);
    cable(w, [sx * hx, y + 0.95, -hz], [sx * hx, y + 0.95, hz], 0.12, 0.03, 3);
  }
  bush(w, hx * 0.6, y + 0.05, -hz * 0.6, c.rnd(25), 0.9);
  fern(w, -hx * 0.7, y + 0.05, hz * 0.6, c.rnd(26), 1.1);
  vineCurtain(w, -hx, y, hz + 0.02, 2 * hx, 1.1, c.rnd(27));
  w.stream('detail').surface(Mat.metal, STEEL).box(-0.02, -0.8, -0.02, 0.02, 0, 0.02, 'tb');
  w.surface(Mat.neon, glow, { glow: 0.34 }).cylinder(0, -1.12, 0, -0.8, 0.17, 0.13, 7, 'both');
  bulb(w, 0, -0.96, 0, glow, 220, { w: 0.34, shadow: 0.6 });
}
