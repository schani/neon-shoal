import { Mat, type MeshWriter, SIGN_ART, SIGN_SLOTS } from '../../../../engine';
import { levelBase } from '../../../../model';
import type { RoomCtx, WallCtx } from '../../context';
import { band, barrel, bulb, downlight, face, type Hole, holedWall, pane, TUNGSTEN } from '../common';
import { mix } from '../vapor/outline';
import { boards, festoon } from './timber';
import { bonsai, bush, fern, flower, frond, green, GREENS, hedgeRow, ivyPatch, leafSurface, pot, smallTree, vineCurtain } from './plants';

export const TIMBER = 0x8f6b48;
export const STEEL = 0xdfe6de;
/** Grow-lamp colour of a column. */
export const growLight = (c: RoomCtx): number => (c.crnd(9) < 0.72 ? 0xff48c0 : 0x86ff6a);
/** Greenhouse glass: a breath of the lamp behind it. */
export const paneTint = (glow: number): number => mix(glow, 0xd8f0ee, 0.45);
export const timber = (c: RoomCtx): number => mix(TIMBER, c.swatch.trim, 0.25 + 0.3 * c.crnd(8));

export const isCanopy = (c: RoomCtx, cell: number, level = c.level): boolean => {
  const r = c.town.get(cell, level);
  return r > 0 && Math.floor((r - 1) / 8) === 4;
};

export type Skin = 'racks' | 'planks' | 'living';
/** What a facade is made of. Racks prefer the top floors, planks the street. */
export function skin(c: RoomCtx, edge: number): Skin {
  const t = c.frnd(edge, 1);
  const up = c.above === 0 ? 0.25 : c.under === 0 ? -0.22 : 0;
  return t < 0.36 + up ? 'racks' : t < 0.78 + up / 2 ? 'planks' : 'living';
}

/** Posts at both ends, beam under the next floor. Halves meet at joints. */
export function frame(w: MeshWriter, c: WallCtx, color: number): void {
  w.stream('core').surface(Mat.wood, color, { wear: 0.5 });
  band(w, c, c.h - 0.3, c.h - 0.02, 0.2);
  w.box(c.ml > 0 ? -0.14 : 0, 0, 0, 0.16, c.h - 0.3, 0.14, 'ktb');
  w.box(c.w - 0.16, 0, 0, c.mr > 0 ? c.w + 0.14 : c.w, c.h - 0.3, 0.14, 'ktb');
}

/** Hydroponic bay: three lit shelves of greens behind glass. */
export function racks(w: MeshWriter, c: WallCtx, x0: number, x1: number, y0: number, y1: number, color: number): void {
  const glow = growLight(c);
  const e = c.wall.edge;
  const deep = 0.55;
  w.surface(Mat.panel, c.swatch.wall, { wear: 0.4 });
  holedWall(w, 0, 0, c.w, c.h, [{ x0, y0, x1, y1 }], deep);
  w.surface(Mat.panel, mix(glow, 0x2a2a34, 0.7), { wear: 0.3 }).rect(x0, y0, x1, y1, -deep);
  const rows = 3;
  const step = (y1 - y0) / rows;
  for (let i = 0; i < rows; i++) {
    const y = y0 + i * step;
    w.stream('core').surface(Mat.plastic, 0xe8ece6, { wear: 0.3 }).box(x0, y + 0.02, -deep + 0.04, x1, y + 0.16, -0.16, 'klrb');
    w.surface(Mat.neon, glow, { glow: 0.42 }).quad([x0 + 0.1, y + step - 0.05, -0.3], [x1 - 0.1, y + step - 0.05, -0.3], [x1 - 0.1, y + step, -0.22], [x0 + 0.1, y + step, -0.22]);
    w.stream('foliage');
    const n = Math.max(2, Math.round((x1 - x0) / 0.55));
    for (let k = 0; k < n; k++) {
      const s = c.rnd(100 + e * 40 + i * 9 + k);
      leafSurface(w, s < 0.75 ? 'cluster' : 'blossom', s, s < 0.75 ? GREENS[Math.floor(s * 7) % 6]! : c.swatch.neon2, 0.09);
      const x = x0 + ((x1 - x0) * (k + 0.5)) / n;
      const h = (step - 0.2) * (0.75 + 0.35 * s);
      const m = w.vertex(x - 0.38, y + 0.12, -0.34, -0.3, 0.6, 0.7, 0, 0);
      w.vertex(x + 0.38, y + 0.12, -0.34, 0.3, 0.6, 0.7, 1, 0);
      w.vertex(x + 0.38, y + 0.12 + h, -0.24, 0.3, 0.8, 0.5, 1, 1);
      w.vertex(x - 0.38, y + 0.12 + h, -0.24, -0.3, 0.8, 0.5, 0, 1);
      w.tri(m, m + 1, m + 2);
      w.tri(m, m + 2, m + 3);
    }
  }
  w.stream('core').surface(Mat.metal, color, { wear: 0.3 });
  const n = Math.max(2, Math.round((x1 - x0) / 1.15));
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    w.box(x - 0.035, y0, -0.03, x + 0.035, y1, 0.05, 'ktb');
  }
  w.box(x0 - 0.08, y0 - 0.1, 0, x1 + 0.08, y0, 0.12, 'k').box(x0 - 0.08, y1, 0, x1 + 0.08, y1 + 0.08, 0.1, 'k');
  w.stream('holo').surface(Mat.glass, paneTint(glow), { glow: 0.015 }).rect(x0, y0, x1, y1, 0.01);
  face(w, x0, y0, x1, y1, 0.05, glow, 0.2, 0.7);
}

/** Lean-to glasshouse hung on the wall, 1.05 m deep, full of light and leaves. */
export function hangingHouse(w: MeshWriter, c: WallCtx, color: number): void {
  const glow = growLight(c);
  const e = c.wall.edge;
  const x0 = c.w / 2 - Math.min(1.9, c.w / 2 - 0.75);
  const x1 = c.w - x0;
  const d = 1.05;
  const y0 = 0.35;
  const eave = 2.25;
  const top = 2.95;
  w.stream('core').surface(Mat.panel, c.swatch.wall, { wear: 0.4 }).rect(0, 0, c.w, c.h);
  w.surface(Mat.wood, timber(c), { wear: 0.5 }).box(x0 - 0.06, y0 - 0.3, 0, x1 + 0.06, y0, d + 0.05);
  for (const x of [x0 + 0.25, x1 - 0.25]) w.quad([x - 0.08, y0 - 0.95, 0.02], [x + 0.08, y0 - 0.95, 0.02], [x + 0.08, y0 - 0.3, d], [x - 0.08, y0 - 0.3, d]);
  w.surface(Mat.panel, mix(glow, 0x2a2a34, 0.65), { wear: 0.3 }).rect(x0, y0, x1, top, 0.03);
  w.surface(Mat.neon, glow, { glow: 0.44 }).box(x0 + 0.15, 2.2, 0.4, x1 - 0.15, 2.28, 0.55, 't');
  w.surface(Mat.metal, color, { wear: 0.3 });
  const n = 4;
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    w.box(x - 0.035, y0, d - 0.05, x + 0.035, eave, d + 0.02, 'ktb');
    w.quad([x - 0.035, eave, d + 0.02], [x + 0.035, eave, d + 0.02], [x + 0.035, top, 0.04], [x - 0.035, top, 0.04]);
  }
  w.box(x0 - 0.04, eave - 0.05, d - 0.05, x1 + 0.04, eave + 0.05, d + 0.05, 'k').box(x0 - 0.04, 1.28, d - 0.03, x1 + 0.04, 1.34, d + 0.02, 'klrtb');
  w.stream('holo').surface(Mat.glass, paneTint(glow), { glow: 0.015 }).rect(x0, y0, x1, eave, d);
  w.quad([x0, eave, d], [x1, eave, d], [x1, top, 0.03], [x0, top, 0.03]);
  w.quad([x0, y0, 0], [x0, y0, d], [x0, eave, d], [x0, eave + 0.6, 0.1]).quad([x1, y0, d], [x1, y0, 0], [x1, eave + 0.6, 0.1], [x1, eave, d]);
  for (let i = 0; i < 4; i++) {
    const s = c.rnd(140 + e * 5 + i);
    const x = x0 + ((x1 - x0) * (i + 0.5)) / 4;
    if (s < 0.45) bush(w, x, y0, 0.52, s, 1 + s, green(s));
    else if (s < 0.75) fern(w, x, y0 + 0.1, 0.52, s, 1.3);
    else flower(w, x, y0, 0.52, s, 1.7);
  }
  vineCurtain(w, x0 + 0.2, y0 - 0.05, d + 0.06, (x1 - x0) * 0.6, 1.1, c.rnd(145 + e));
  bulb(w, c.w / 2, 1.7, d + 0.4, glow, 220, { w: 0.6 });
}

/** Boarded wall with square windows and shutters. A hole that reaches the floor is left for a door. */
export function planks(w: MeshWriter, c: WallCtx, holes: readonly Hole[], color: number): void {
  w.stream('core').surface(Mat.wood, c.swatch.wall, { wear: 0.45 });
  boards(w, c.w, c.h, holes, c.crnd(17) < 0.55);
  holes.forEach((h, i) => {
    if (h.y0 === 0) return;
    const seed = c.rnd(20 + c.wall.edge * 5 + i);
    pane(w, h, -0.12, seed);
    w.surface(Mat.wood, color, { wear: 0.4 });
    const m = (h.x0 + h.x1) / 2;
    w.box(m - 0.03, h.y0, -0.12, m + 0.03, h.y1, -0.05, 'ktb');
    w.box(h.x0 - 0.1, h.y1, 0, h.x1 + 0.1, h.y1 + 0.12, 0.1);
    w.box(h.x0 - 0.1, h.y0 - 0.1, 0, h.x1 + 0.1, h.y0, 0.16);
    w.surface(Mat.wood, mix(c.swatch.neon2, c.swatch.trim, 0.62), { wear: 0.5 });
    for (const s of [-1, 1]) {
      const a = s < 0 ? h.x0 - 0.46 : h.x1 + 0.04;
      w.quad([a + 0.42, h.y0, 0.05], [a + 0.42, h.y1, 0.05], [a, h.y1, 0.05], [a, h.y0, 0.05]).box(a, h.y0, 0, a + 0.42, h.y1, 0.05, 'kbf');
    }
  });
}

/** Wall grown over from a felt backing, with small windows left clear. */
export function living(w: MeshWriter, c: WallCtx, holes: readonly Hole[], color: number): void {
  const e = c.wall.edge;
  w.stream('core').surface(Mat.soil, mix(0x44583a, c.swatch.wall, 0.3), { wear: 0.8 });
  holedWall(w, 0, 0, c.w, c.h, holes, 0.2);
  w.surface(Mat.wood, color);
  for (const h of holes) {
    if (h.y0 === 0) continue;
    pane(w, h, -0.18, c.rnd(26 + e));
    w.surface(Mat.wood, color);
    w.box(h.x0 - 0.1, h.y0 - 0.08, 0, h.x1 + 0.1, h.y0, 0.2);
    w.box(h.x0 - 0.1, h.y1, 0, h.x1 + 0.1, h.y1 + 0.1, 0.2);
  }
  const seed = c.rnd(30 + e);
  let x = 0;
  for (const h of [...holes, { x0: c.w, x1: c.w }].sort((a, b) => a.x0 - b.x0)) {
    if (h.x0 - x > 0.7) ivyPatch(w, x, 0.1, h.x0, c.h - 0.3, 0, seed + x, Math.round((h.x0 - x) * 4.2));
    x = h.x1;
  }
  for (let i = 0; i < 5; i++) {
    const s = c.rnd(130 + e * 8 + i);
    fernOnWall(w, 0.4 + (c.w - 0.8) * s, 0.5 + 2.3 * c.rnd(170 + e * 8 + i), s);
  }
}

function fernOnWall(w: MeshWriter, x: number, y: number, seed: number): void {
  w.stream('foliage');
  leafSurface(w, 'frond', 0.6 * ((seed * 7) % 1), green(seed));
  for (const a of [-0.8, 0, 0.8]) frond(w, x, y, 0.02, a, 0.7, 0.32, 0.3);
}

/** Planted trough along the foot of a wall, spilling over its edge. */
export function trough(w: MeshWriter, c: WallCtx, color: number, reach = 0.5): void {
  const seed = c.rnd(40 + c.wall.edge);
  w.stream('core').surface(Mat.wood, color, { wear: 0.6 });
  band(w, c, -0.12, 0.36, reach);
  w.surface(Mat.soil, 0x3a3226);
  const l = -c.ml * reach;
  const r = c.w + c.mr * reach;
  hedgeRow(w, Math.max(0.1, l), Math.min(c.w - 0.1, r), 0.34, reach * 0.52, seed, 0.95);
  if (c.under > 0 || !c.grounded) {
    const a = 0.3 + 2 * seed;
    vineCurtain(w, a, 0.3, reach, Math.min(2.6, c.w - a - 0.3), 1.5 + seed, seed);
  }
}

/** Ivy falling from the crown, thinning out over the floors below it. */
export function climber(w: MeshWriter, c: WallCtx): void {
  if (c.above > 3 || c.frnd(c.wall.edge, 5) > 0.42) return;
  const x = c.w * (0.15 + 0.4 * c.frnd(c.wall.edge, 6));
  const wide = Math.min(c.w - x - 0.2, 2.6 - c.above * 0.55);
  if (wide > 0.5) vineCurtain(w, x, c.h - 0.28, 0.2, wide, 3 - c.above * 0.35, c.rnd(50 + c.wall.edge), green(c.crnd(51)));
}

/** Gutter pipe down one corner; at the street it ends in a rain barrel. */
export function downpipe(w: MeshWriter, c: WallCtx): void {
  const e = c.wall.edge;
  if (c.frnd(e, 7) > 0.35) return;
  const x = c.w - 0.42;
  w.stream('detail').surface(Mat.metal, 0xb07a4a, { wear: 0.6 });
  if (c.door && c.level === 1) {
    w.tube([[x, c.h, 0.28], [x, 1.45, 0.28], [x - 0.08, 1.2, 0.46], [x - 0.1, 0.86, 0.5]], 0.06, 5);
    barrel(w, x - 0.1, 0, 0.52, mix(c.swatch.trim, 0x6a5038, 0.5));
    if (c.frnd(e, 8) < 0.6) fern(w, x - 0.75, 0, 0.45, c.rnd(58), 1);
  } else w.box(x - 0.055, 0, 0.2, x + 0.055, c.h, 0.31, 'ktb');
}

/** Strangler-fig roots climbing a facade over all its floors. */
export function figRoots(w: MeshWriter, c: WallCtx): boolean {
  if (!hasFig(c, c.wall.edge)) return false;
  const base = levelBase(c.level);
  const m = c.w * 0.5 + (c.frnd(c.wall.edge, 12) - 0.5) * 1.6;
  const thin = 1 - 0.5 * (c.under / (c.under + c.above + 1));
  w.stream('detail').surface(Mat.bark, 0x75624c, { wear: 0.7 });
  for (let i = 0; i < 3; i++) {
    const path: [number, number, number][] = [];
    for (let k = 0; k <= 4; k++) {
      const y = (c.h * k) / 4;
      const a = (base + y) * (0.55 + i * 0.13) + i * 2.1 + c.crnd(13) * 6;
      const flare = c.level === 1 ? 1 + 1.4 * (1 - k / 4) ** 2 : 1;
      path.push([m + Math.sin(a) * 0.5 * flare, y, 0.24 + 0.1 * Math.cos(a * 1.3) + 0.22 * (flare - 1)]);
    }
    w.tube(path, (0.19 - i * 0.035) * thin, 5);
  }
  ivyPatch(w, m - 0.9, 0.3, m + 0.9, c.h, 0.42, c.rnd(59), 3);
  return true;
}
export const hasFig = (c: RoomCtx, edge: number): boolean => c.grounded && c.under + c.above >= 2 && Math.floor(c.crnd(10) * 9) === edge;

/** Timber door under a small mossy hood, flanked by pots. */
export function gardenDoor(w: MeshWriter, c: WallCtx, h: Hole, color: number): void {
  const e = c.wall.edge;
  const m = (h.x0 + h.x1) / 2;
  w.stream('core').surface(Mat.wood, mix(c.swatch.neon, color, 0.72), { wear: 0.4 });
  w.quad([h.x1, 0, -0.12], [h.x1, h.y1, -0.12], [h.x0, h.y1, -0.12], [h.x0, 0, -0.12], [0, -h.x1, 0.7, -h.x0]);
  w.surface(Mat.window, 0xffffff, { seed: 0.96 }).rect(m - 0.28, 1.25, m + 0.28, 1.85, -0.1, [0, 0, 1, 1]);
  w.surface(Mat.wood, color).box(h.x0, -0.02, -0.12, h.x1, 0.05, 0.22, 'kb');
  w.quad([h.x0 - 0.35, 2.32, 0.75], [h.x1 + 0.35, 2.32, 0.75], [h.x1 + 0.35, 2.72, 0], [h.x0 - 0.35, 2.72, 0]);
  w.quad([h.x0 - 0.35, 2.62, 0], [h.x1 + 0.35, 2.62, 0], [h.x1 + 0.35, 2.22, 0.75], [h.x0 - 0.35, 2.22, 0.75]);
  w.rect(h.x0 - 0.35, 2.22, h.x1 + 0.35, 2.32, 0.75);
  hedgeRow(w, h.x0 - 0.25, h.x1 + 0.25, 2.5, 0.38, c.rnd(52 + e), 0.7, 0.15);
  w.stream('detail').surface(Mat.neon, 0xffd9a0, { glow: 0.32 }).cylinder(m, 2.02, 0.5, 2.2, 0.1, 0.07, 6, 'both');
  downlight(w, m, 2.02, 0.5, TUNGSTEN, 200, 1.2, { shadow: 0.8 });
  if (c.wall.walkOut) w.anchor('door', m, 0, 0.3);
  if (c.level === 1) {
    if (c.crnd(54) < 0.45) nurserySign(w, m, 2.7, 0.7, c.frnd(e, 10), c.swatch.neon);
    pot(w, h.x0 - 0.42, 0, 0.42, 1);
    bush(w, h.x0 - 0.42, 0.36, 0.42, c.rnd(53 + e), 0.72);
    if (c.frnd(e, 9) < 0.4) bonsai(w, h.x1 + 0.45, 0.0, 0.4, c.rnd(54 + e), 1.2);
  }
}

/** Signs of people who sell plants. */
const NURSERY = (['wide', 'icon'] as const).flatMap((shape) =>
  SIGN_ART.filter((s) => s.shape === shape).flatMap((s, i) => (s.icon === 'plant' || s.icon === 'mushroom' ? [SIGN_SLOTS[shape][i]!] : [])),
);

/** Lit board on the front edge of a door hood, bottom centre at (x, y, z). */
function nurserySign(w: MeshWriter, x: number, y: number, z: number, seed: number, color: number): void {
  const slot = NURSERY[Math.floor(seed * NURSERY.length)]!;
  const tall = slot.aspect > 2 ? 0.62 : 0.85;
  const half = (tall * slot.aspect) / 2;
  w.stream('core').surface(Mat.wood, TIMBER, { wear: 0.5 });
  w.box(x - half - 0.08, y - 0.08, z, x + half + 0.08, y + tall + 0.08, z + 0.1, '');
  w.surface(Mat.sign, color, { glow: 0.42, seed }).rect(x - half, y, x + half, y + tall, z + 0.115, [...slot.uv]);
  face(w, x - half, y, x + half, y + tall, z + 0.15, color, 0.42, 0.4);
}

/** Timber balcony on struts with a rope rail, a tree in a tub and a lantern. */
export function veranda(w: MeshWriter, c: WallCtx, color: number): void {
  const e = c.wall.edge;
  const x0 = c.w / 2 - Math.min(2, c.w / 2 - 0.55);
  const x1 = c.w - x0;
  const d = 1.35;
  w.stream('core').surface(Mat.wood, mix(color, 0xb09468, 0.3), { wear: 0.6 }).box(x0, -0.14, 0, x1, 0.04, d, 'k');
  w.stream('detail').surface(Mat.wood, color, { wear: 0.5 });
  for (const x of [x0 + 0.15, x1 - 0.15]) {
    w.tube([[x, -1.05, 0.05], [x, -0.1, d - 0.15]], 0.07, 4);
    w.box(x - 0.05, 0, d - 0.14, x + 0.05, 1.05, d - 0.04, 'b');
  }
  w.box(x0, 0.95, d - 0.13, x1, 1.03, d - 0.05, '');
  const n = Math.round((x1 - x0) / 0.36);
  for (let i = 1; i < n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    w.box(x - 0.025, 0.04, d - 0.11, x + 0.025, 0.95, d - 0.07, 'tb');
  }
  for (const x of [x0 + 0.05, x1 - 0.05]) w.box(x - 0.03, 0.5, 0, x + 0.03, 0.56, d - 0.1, 'kf').box(x - 0.03, 0.95, 0, x + 0.03, 1.01, d - 0.1, 'kf');
  w.stream('core').surface(Mat.window, 0xffffff, { seed: c.rnd(150 + e) }).rect(c.w / 2 - 0.6, 0.04, c.w / 2 + 0.6, 2.3, 0.02, [0, 0, 1, 1]);
  w.surface(Mat.wood, color);
  const m = c.w / 2;
  for (const s of [-0.65, 0.65]) w.box(m + s - 0.05, 0.04, 0, m + s + 0.05, 2.4, 0.1, 'kb');
  w.box(m - 0.7, 2.3, 0, m + 0.7, 2.4, 0.1);
  w.box(m - 0.03, 0.04, 0, m + 0.03, 2.3, 0.07, 'ktb');
  const s = c.rnd(151 + e);
  pot(w, x0 + 0.42, 0.04, 0.8, 1.15, mix(0xa8684a, c.swatch.trim, 0.3));
  smallTree(w, x0 + 0.42, 0.45, 0.8, s, 0.62, green(s), s < 0.35 ? 0xffa8d0 : 0);
  bush(w, x1 - 0.4, 0.04, 0.9, s, 0.8);
  vineCurtain(w, x0 + 0.3, 0.02, d + 0.02, x1 - x0 - 0.8, 1.3, s);
  w.surface(Mat.wood, color).box(x1 - 0.2, 0, d - 0.14, x1 - 0.1, 2.35, d - 0.04, 'b');
  festoon(w, [x1 - 0.15, 2.3, d - 0.09], [x0 + 0.1, c.h - 0.35, 0.22], 0.3, c.rnd(153) < 0.7 ? 0xffc070 : c.swatch.neon2);
  w.anchor('seat', c.w / 2, 0.5, 0.7);
}

/** Shelves of glowing bracket fungus on a wall that never sees the sun. */
export function fungus(w: MeshWriter, c: WallCtx): void {
  const e = c.wall.edge;
  const color = c.rnd(155) < 0.5 ? 0x4affc8 : 0x6ab0ff;
  const x0 = 0.4 + c.rnd(156 + e) * (c.w - 1.8);
  w.stream('detail').surface(Mat.neon, color, { glow: 0.26 });
  for (let i = 0; i < 6; i++) {
    const s = c.rnd(160 + e * 6 + i);
    const x = x0 + i * 0.22;
    const y = 0.5 + 2 * s;
    const r = 0.14 + 0.16 * c.rnd(190 + i);
    const m = w.vertex(x, y + 0.07, 0.16, 0, 1, 0, 0, 0);
    for (let k = 0; k <= 5; k++) {
      const a = (k / 5) * Math.PI;
      w.vertex(x + Math.cos(a) * r, y, 0.16 + Math.sin(a) * r, Math.cos(a) * 0.5, 0.7, Math.sin(a) * 0.5, 0, 1);
      if (k) w.tri(m, m + k + 1, m + k);
      if (k) w.tri(m, m + k, m + k + 1);
    }
  }
  bulb(w, x0 + 0.6, 1.4, 0.6, color, 60, { w: 0.5 });
}

/** Diagonal lattice of battens between two heights, for vines to hold on to. */
export function lattice(w: MeshWriter, x0: number, x1: number, y0: number, y1: number, z: number, color: number): void {
  w.stream('detail').surface(Mat.wood, color, { wear: 0.5 });
  const n = Math.max(2, Math.round((x1 - x0) / 0.6));
  const s = (x1 - x0) / n;
  const b = 0.04;
  for (let i = 0; i < n; i++)
    for (const d of [0, 1]) {
      const a = x0 + s * (i + d);
      const e = x0 + s * (i + 1 - d);
      w.quad([a - b, y0, z], [a + b, y0, z], [e + b, y1, z], [e - b, y1, z]);
    }
}
