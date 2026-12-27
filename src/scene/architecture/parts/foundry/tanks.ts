import { type DecalKind, Mat, type MatId, type MeshWriter } from '../../../../engine';
import { edgeNormal, FLOOR_H } from '../../../../model';
import type { RoomCtx, RoofCtx, WallCtx } from '../../context';
import { edgeOut, shrunk } from '../common';
import { arc } from '../spire/outline';
import { louvres } from '../spire/solids';
import type { Part } from './halls';
import { BEACON, dark, FIRE, grating, lit, type Look, lookAt, MERCURY, pipe, railing, sheet, SODIUM, steel, zinc } from './look';
import { pump } from './plant';
import { flange, wheel } from './services';
import { brace, bulkhead, column, flood, gusset, ladder } from './steelwork';
import { isFoundry, isTank } from './works';
import { plate } from './yard';

const FULL = Math.PI * 2;

/** Vessel that takes one to three storeys on the roof of the hall it serves. A single storey holds one lying on saddles, more an upright one in a steel frame. */
interface Vessel {
  lying: boolean;
  /** Lowest storey, how many there are, and the height of all. */
  from: number;
  n: number;
  high: number;
  r: number;
  /** Clear distance from the middle to the nearest side. */
  reach: number;
  finish: Finish;
}

/** Coat of a vessel. lagged: sheet-metal jackets over lagging, held by bands. */
interface Finish {
  mat: MatId;
  color: number;
  lagged?: boolean;
}
const FINISHES: readonly Finish[] = [
  { mat: Mat.galvanised, color: 0x92979a, lagged: true },
  { mat: Mat.metal, color: 0x5f6f69 },
  { mat: Mat.metal, color: 0x7a4436 },
  { mat: Mat.metal, color: 0x8b8775 },
  { mat: Mat.metal, color: 0x46525c },
];

function vesselOf(c: RoomCtx): Vessel {
  const { town, cell, level } = c;
  let [from, to] = [level, level];
  while (isTank(town, cell, from - 1)) from--;
  while (isTank(town, cell, to + 1)) to++;
  let reach = 99;
  for (let k = 0; k < 4; k++) {
    const j = (k + 1) % 4;
    const [dx, dz] = [c.foot[j * 2]! - c.foot[k * 2]!, c.foot[j * 2 + 1]! - c.foot[k * 2 + 1]!];
    reach = Math.min(reach, Math.abs((c.foot[k * 2]! - c.cx) * dz - (c.foot[k * 2 + 1]! - c.cz) * dx) / (Math.hypot(dx, dz) || 1));
  }
  const n = to - from + 1;
  // What somebody builds on top needs the frame.
  const lying = n === 1 && !c.isReserved(cell, to);
  return { lying, from, n, high: n * FLOOR_H, r: lying ? Math.min(1.12, reach * 0.42) : Math.min(1.9, reach - 1.05, reach * (0.5 + 0.12 * c.crnd(79))), reach, finish: FINISHES[Math.floor(c.crnd(80) * FINISHES.length)]! };
}

/** What stiffens a side of the frame, floor by floor, three or five places on at a time: rods, one or two, knees, sheets against the wind. */
const TIES = ['cross', 'knees', 'knees', 'rise', 'louvre', 'panel', 'bare'] as const;

export function frame(c: WallCtx): readonly Part[] {
  const e = c.wall.edge;
  if (vesselOf(c).lying) return [{ what: 'bund', i: 0, x0: 0, x1: c.w, y0: 0, y1: BUND }];
  const what = TIES[(Math.floor(c.frnd(e, 86) * 7) + c.level * 3 + Math.floor(c.level / 7) * 2) % 7]!;
  const share = what === 'panel' || what === 'louvre' ? 0.45 + 0.55 * c.frnd(e, 860 + c.level) : 1;
  const a = 0.3 + (c.w - 0.6) * (1 - share) * c.frnd(e, 880 + c.level);
  return [{ what, i: 0, x0: a, x1: a + (c.w - 0.6) * share, y0: 0.08, y1: what === 'panel' ? 1.1 + 0.8 * c.frnd(e, 900 + c.level) : c.h - 0.34 }];
}

function tie(w: MeshWriter, c: WallCtx, k: Look, { what, x0, x1, y0, y1 }: Part): void {
  const z = -0.14;
  steel(w, k);
  const falls = c.frnd(c.wall.edge, 940 + c.level) < 0.5;
  if (what === 'cross' || (what === 'rise' && !falls)) brace(w, [x0, y0], [x1, y1], z);
  if (what === 'cross' || (what === 'rise' && falls)) brace(w, [x0, y1], [x1, y0], z - 0.06);
  if (what === 'knees') {
    const s = Math.min(1.1, (x1 - x0) * 0.35);
    brace(w, [x0, y1 - s], [x0 + s, y1], z);
    brace(w, [x1 - s, y1], [x1, y1 - s], z);
  } else if (what === 'panel') {
    const t = c.frnd(c.wall.edge, 920 + c.level);
    (t < 0.5 ? w.surface(k.patch, k.patchColor, { wear: 0.95, seed: t }) : sheet(w, k)).box(x0, y0, z - 0.02, x1, y1, z + 0.01, 'tb');
  } else if (what === 'louvre') {
    zinc(w, 0.9);
    louvres(w, x0, x1, y0 + 0.2, y1, z + 0.05, 0.3);
    for (const x of [x0, (x0 + x1) / 2, x1]) w.box(x - 0.03, y0, z - 0.06, x + 0.03, y1, z + 0.06, 'tbk');
  }
  if (what === 'bare' || what === 'panel') return;
  w.stream('detail');
  steel(w, k);
  gusset(w, x0, y1, z + 0.01, 0.15);
  gusset(w, x1, y1, z + 0.01, 0.15);
  w.stream('core');
}

/** One storey of a vessel's frame. The first wall of the lowest one draws the vessel, all of it. */
export function tankWall(w: MeshWriter, c: WallCtx): void {
  const { level, h } = c;
  const e = c.wall.edge;
  const k = lookAt(c.town, c.cell, level);
  const v = vesselOf(c);
  const foot = level === v.from;
  if (e === 0 && foot) {
    w.surface(Mat.concrete, 0x5e5c57, { wear: 1 }).slab(c.foot, c.wall.y0 + 0.02);
    w.push().frame(c.cx, c.wall.y0, c.cz);
    for (let i = 0; i < 3; i++) {
      const [x, z] = [(c.crnd(140 + i) - 0.5) * v.reach * 1.5, (c.crnd(143 + i) - 0.5) * v.reach * 1.5];
      w.groundDecal('oil', x - 0.7, z - 0.7, x + 0.7, z + 0.7, 0.022, { seed: c.crnd(146 + i) });
    }
    if (v.lying) drawLying(w, c, k, v);
    else drawUpright(w, c, k, v);
    w.pop();
  }
  if (v.lying) {
    bund(w, c);
    return;
  }
  if (e === 0) stage(w, c, k, v);
  steel(w, k);
  w.box(0.05, h - 0.3, -0.34, c.w - 0.05, h, -0.08, 'lr');
  for (const o of frame(c)) tie(w, c, k, o);
  if (!foot) {
    w.stream('detail');
    railing(w);
    const z = -0.12;
    for (const y of [0.55, 1.08]) w.box(0.2, y - 0.018, z - 0.018, c.w - 0.2, y + 0.018, z + 0.018, 'lr');
    w.box(0.2, 0, z - 0.008, c.w - 0.2, 0.12, z + 0.008, 'lrb');
    const n = Math.max(1, Math.round(c.w / 1.5));
    for (let i = 1; i < n; i++) w.box((c.w * i) / n - 0.018, 0, z - 0.018, (c.w * i) / n + 0.018, 1.08, z + 0.018, 'tb');
    w.stream('core');
  }
  if (c.frnd(e, 88) < 0.55) bulkhead(w, 0.5, 2.2, -0.08, c.frnd(e, 88) < 0.35 ? 60 : 0, c.frnd(e, 89) < 0.3 ? MERCURY : SODIUM);
}

/** Posts of one storey, and the grated floor over it with its opening round the vessel. World axes about the centre. */
function stage(w: MeshWriter, c: WallCtx, k: Look, v: Vessel): void {
  const { h } = c;
  const posts = shrunk(c.foot, 0.21);
  w.push().frame(c.cx, c.wall.y0, c.cz);
  steel(w, k);
  for (let i = 0; i < 4; i++) column(w, posts[i * 2]! - c.cx, posts[i * 2 + 1]! - c.cz, 0, h);
  w.pop();
  if (c.above > 0) deck(w, c, v, c.wall.y0 + h);
}

function deck(w: MeshWriter, c: RoomCtx, v: Vessel, y: number): void {
  const edge = shrunk(c.foot, 0.3);
  const t = (v.r + 0.24) / v.reach;
  const inner = c.foot.map((q, i) => (i % 2 ? c.cz + (q - c.cz) * t : c.cx + (q - c.cx) * t));
  grating(w);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    const ring = [edge[i * 2]!, edge[i * 2 + 1]!, edge[j * 2]!, edge[j * 2 + 1]!, inner[j * 2]!, inner[j * 2 + 1]!, inner[i * 2]!, inner[i * 2 + 1]!];
    w.slab(ring, y).slab(ring, y - 0.05, false);
  }
}

/** Mark that follows the round of a shell of radius r about the y axis, `wide` metres across. */
function mark(w: MeshWriter, kind: DecalKind, r: number, a: number, wide: number, y0: number, y1: number, seed: number, opacity = 1): void {
  const n = Math.max(2, Math.ceil((wide / r) * 4));
  const P = (i: number, y: number) => [Math.sin(a + (wide / r) * (i / n - 0.5)) * r, y, Math.cos(a + (wide / r) * (i / n - 0.5)) * r] as const;
  w.marked(kind, { seed, opacity }, () => {
    for (let i = 0; i < n; i++) w.quad(P(i, y0), P(i + 1, y0), P(i + 1, y1), P(i, y1), [i / n, 0, (i + 1) / n, 1]);
  });
}

const toned = (color: number, t: number): number => [16, 8, 0].reduce((out, s) => out | (Math.min(255, Math.round(((color >> s) & 255) * t)) << s), 0);

/** Shell about the y axis from y0 to y1, plate upon plate: no two weathered alike, a weld or a band over every joint. */
function shell(w: MeshWriter, { mat, color, lagged }: Finish, r: number, y0: number, y1: number, rnd: (n: number) => number): void {
  const seg = 28;
  const n = Math.max(2, Math.round((y1 - y0) / (lagged ? 0.95 : 1.4)));
  const Y = (i: number) => y0 + ((y1 - y0) * i) / n;
  for (let i = 0; i < n; i++) arc(w.surface(mat, toned(color, 0.88 + 0.22 * rnd(i)), { wear: 0.7 + 0.3 * rnd(20 + i), seed: rnd(40 + i) }), FULL, 0, [[Y(i), r], [Y(i + 1), r]], seg);
  w.stream('detail');
  if (lagged) zinc(w, 0.7);
  else w.surface(mat, toned(color, 0.7), { wear: 1 });
  const [half, out] = lagged ? [0.03, 0.012] : [0.014, 0.014];
  for (let i = 0; i <= n; i++) arc(w, FULL, 0, [[Y(i) - half, r], [Y(i) - half * 0.6, r + out], [Y(i) + half * 0.6, r + out], [Y(i) + half, r]], seg);
  for (let i = 0; i < n; i++) {
    // Upright joints, staggered from course to course.
    w.push().rotate('y', rnd(60) * FULL + (i % 2) * 1.1);
    for (let j = 0; j < 2; j++) w.rotate('y', Math.PI * j).box(-half, Y(i), r - 0.02, half, Y(i + 1), r + out, 'tbk');
    w.pop();
  }
  w.stream('core');
}

/** Dished end of a vessel, from where its shell ends. */
const dish = (r: number, y: number, up: 1 | -1): (readonly [number, number])[] => {
  const all = Array.from({ length: 7 }, (_, i) => [y + up * r * 0.46 * Math.sin((i / 6) * (Math.PI / 2)), r * Math.cos((i / 6) * (Math.PI / 2))] as const);
  return up > 0 ? all : all.reverse();
};

/** Branch pointing out of a shell at the frame's height 0, towards z: a flange, and what is bolted to it. */
function branch(w: MeshWriter, k: Look, r: number, size: number, blind: boolean): void {
  w.push().rotate('x', Math.PI / 2);
  steel(w, k).cylinder(0, r - 0.06, 0, r + 0.2, size, size, 12, 'none');
  w.stream('detail').cylinder(0, r + 0.16, 0, r + 0.2, size + 0.06, size + 0.06, 14, 'both').cylinder(0, r + 0.21, 0, r + 0.25, size + 0.06, size + 0.06, 14, 'both');
  if (blind) for (let i = 0; i < 8; i++) w.cylinder(Math.cos(i * 0.785) * (size + 0.03), r + 0.25, Math.sin(i * 0.785) * (size + 0.03), r + 0.275, 0.014, 0.014, 5, 'top');
  w.stream('core').pop();
}

/** Bolted cover a person fits through, on its hinge. */
function manhole(w: MeshWriter, k: Look, r: number): void {
  branch(w, k, r, 0.27, true);
  w.stream('detail');
  steel(w, k).box(-0.42, -0.36, r + 0.1, -0.36, 0.36, r + 0.16, '').box(-0.42, -0.03, r + 0.16, 0.06, 0.03, r + 0.3, 'k');
  w.surface(Mat.darkMetal, 0x2a2826, { wear: 0.7 }).tube([[-0.1, -0.05, r + 0.27], [-0.1, -0.05, r + 0.33], [0.1, -0.05, r + 0.33], [0.1, -0.05, r + 0.27]], 0.012, 4);
  w.stream('core');
}

/** Sight glass between two cocks; the light behind it shows how full the vessel is. */
function gauge(w: MeshWriter, r: number, y0: number, y1: number, full: number): void {
  w.stream('detail');
  zinc(w, 0.6);
  for (const y of [y0, y1]) w.box(-0.02, y - 0.02, r - 0.03, 0.02, y + 0.02, r + 0.16, 'k').box(-0.035, y - 0.05, r + 0.09, 0.035, y + 0.05, r + 0.17, '');
  dark(w).box(-0.05, y0 + 0.05, r + 0.07, 0.05, y1 - 0.05, r + 0.11, '');
  const top = y0 + 0.08 + (y1 - y0 - 0.16) * full;
  lit(w, 0x9fe8b0, 0.4).rect(-0.016, y0 + 0.08, 0.016, top, r + 0.115);
  w.surface(Mat.glass, 0x1a2220, { glow: 0 }).rect(-0.016, top, 0.016, y1 - 0.08, r + 0.115);
  w.stream('core');
}

/** The hall a vessel serves: the tallest one next door. Which way it lies, how far its wall is, and how far down its roof. */
function served(c: WallCtx, from: number): { x: number; z: number; far: number; drop: number } {
  const { town, cell } = c;
  const near = [0, 1, 2, 3].map((k) => town.neighbor(cell, k));
  const top = (n: number) => (isFoundry(town, n, town.top(n)) ? town.top(n) : 0);
  const k = near.reduce((best, n, i) => (top(n) > top(near[best]!) ? i : best), 0);
  const { x, z } = edgeNormal(town.grid, cell, k);
  return { x, z, far: (c.foot[k * 2]! - c.cx) * x + (c.foot[k * 2 + 1]! - c.cz) * z, drop: (from - 1 - top(near[k]!)) * FLOOR_H };
}

/** Main from a vessel's outlet to the roof of the hall it serves: along z from z0 through a gate valve, over the edge at `far`, down through a collar. */
function main(w: MeshWriter, k: Look, y: number, z0: number, far: number, drop: number, seed: number): void {
  const [r, end] = [0.11, far + 0.75];
  pipe(w, seed).tube([[0, y, z0], [0, y, end - 0.2], [0, y - 0.06, end - 0.06], [0, y - 0.2, end], [0, -drop - 0.1, end]], r, 10);
  zinc(w, 0.9).cylinder(0, -drop, end, -drop + 0.22, r + 0.12, r + 0.05, 12, 'none');
  steel(w, k);
  const mid = Math.max(z0 + 0.35, far - 0.95);
  w.box(-0.05, 0, mid + 0.55, 0.05, y - r, mid + 0.65, 'b').box(-0.2, y - r - 0.05, mid + 0.52, 0.2, y - r, mid + 0.68, '');
  // Valve: body, bonnet, spindle and hand wheel.
  w.surface(Mat.metal, 0x39495a, { wear: 0.8 }).box(-0.16, y - 0.16, mid - 0.13, 0.16, y + 0.2, mid + 0.13, '');
  w.stream('detail');
  w.box(-0.07, y + 0.2, mid - 0.07, 0.07, y + 0.42, mid + 0.07, 'b');
  w.push().translate(0, 0, mid).rotate('y', Math.PI / 2);
  steel(w, k);
  for (const s of [-0.17, 0.25]) flange(w, s, y, 0, r);
  w.pop().push().translate(0, y + 0.52, mid).rotate('x', -Math.PI / 2);
  wheel(w, 0, 0, 0, 0.17);
  w.pop().stream('core');
}

/** Tall vessel, plate upon plate. World axes about the middle of the roof it stands on. */
function drawUpright(w: MeshWriter, c: WallCtx, k: Look, v: Vessel): void {
  const { r, high, finish } = v;
  const { x, z, far, drop } = served(c, v.from);
  const side = Math.atan2(x, z);
  const rnd = (i: number) => c.crnd(150 + i);
  // A silo narrows to its gate, a column stands on a skirt.
  const cone = rnd(0) < 0.4;
  const low = cone ? 2.5 : 1.15;
  shell(w, finish, r, low, high - 0.1, rnd);
  w.surface(Mat.concrete, 0x74726c, { wear: 0.9 });
  if (cone) {
    w.surface(finish.mat, toned(finish.color, 0.9), { wear: 0.95 });
    arc(w, FULL, 0, [[1.25, 0.2], [low, r]], 24);
    steel(w, k);
    arc(w, FULL, 0, [[1.1, 0.2], [1.1, 0.3], [1.25, 0.3], [1.25, 0.2]], 14);
    arc(w, FULL, 0, [[low - 0.09, r], [low - 0.09, r + 0.1], [low + 0.09, r + 0.1], [low + 0.09, r]], 28);
    for (let i = 0; i < 4; i++) {
      const a = side + Math.PI / 4 + i * (Math.PI / 2);
      w.push().rotate('y', a);
      column(w, 0, r - 0.02, 0, low, 0.09);
      w.box(-0.22, 0, r - 0.24, 0.22, 0.03, r + 0.2, 'b').pop();
    }
  } else {
    arc(w, FULL, 0, [[0, r + 0.26], [0.24, r + 0.26], [0.28, r + 0.22], [0.28, r - 0.1]], 24);
    steel(w, k);
    arc(w, FULL, 0, [[0.28, r + 0.14], [0.32, r + 0.14], [0.32, r - 0.02], [low, r - 0.02]], 28);
    w.stream('detail');
    for (let i = 0; i < 16; i++) w.cylinder(Math.cos((i / 16) * FULL) * (r + 0.07), 0.32, Math.sin((i / 16) * FULL) * (r + 0.07), 0.4, 0.022, 0.022, 6, 'top');
    w.stream('core');
    w.push().rotate('y', side + 2.2);
    dark(w).box(-0.26, 0.4, r - 0.05, 0.26, 1.02, r + 0.004, 'k');
    w.pop();
  }
  w.push().rotate('y', side);
  main(w, k, cone ? 1 : 0.72, cone ? 0.1 : r - 0.1, far, drop, rnd(1));
  w.pop();
  // Way up on the far side, caged above the first landing.
  w.push().rotate('y', side + Math.PI * (0.8 + 0.4 * rnd(2))).translate(0, 0, r);
  ladder(w, 0, 0, 2.3, 0.24, false);
  ladder(w, 0, 2.3, high + 1.05, 0.24, true);
  w.pop();
  w.push().rotate('y', side + 0.95).translate(0, low + 0.75, 0);
  manhole(w, k, r);
  w.pop();
  w.push().rotate('y', side - 0.6);
  gauge(w, r, low + 0.35, low + 2, 0.2 + 0.7 * rnd(3));
  w.rotate('y', -0.4);
  plate(w, 0, low + 1.3, r + 0.012, 0.34, rnd(4));
  w.pop();
  w.push().rotate('y', side - 1.35);
  pump(w, k, 0, r + 0.72, rnd(5));
  w.pop();
  for (let i = 0; i < 3; i++) {
    const a = side - 2 - i * 0.2;
    const [size, top] = [[0.1, 0.06, 0.045][i]!, high - 0.7 - i * 1.1];
    const [px, pz] = [Math.sin(a) * (r + 0.28), Math.cos(a) * (r + 0.28)];
    pipe(w, rnd(6 + i)).tube([[px, 0, pz], [px, top - 0.12, pz], [px * 0.97, top - 0.03, pz * 0.97], [Math.sin(a) * r, top, Math.cos(a) * r]], size, 9);
    w.stream('detail');
    for (let y = 1.2 + i * 0.3; y < top - 0.5; y += 2.6) w.cylinder(px, y, pz, y + 0.05, size + 0.04, size + 0.04, 9, 'both');
    w.stream('core');
  }
  for (let i = 0; i < 7; i++) {
    const top = i < 3 ? high - 0.12 : low + (high - low) * (0.35 + 0.6 * rnd(20 + i));
    const long = Math.min(top - low, 1.2 + 2.4 * rnd(30 + i));
    mark(w, i % 2 ? 'rust' : 'leak', r + 0.003, rnd(40 + i) * FULL, i % 2 ? 0.25 + 0.3 * rnd(50 + i) : 0.5 + 0.8 * rnd(50 + i), top - long, top, rnd(60 + i), 0.9);
  }
}

/** Height of the wall that would hold what leaks from a vessel lying down. */
const BUND = 0.55;

function bund(w: MeshWriter, c: WallCtx): void {
  const l = c.w;
  w.surface(Mat.stainedConcrete, 0x7c7a72, { wear: 0.9 }).box(0, 0, -0.2, l, BUND, 0, 'lrkb');
  w.quad([l, 0, -0.2], [0, 0, -0.2], [0, BUND, -0.2], [l, BUND, -0.2]);
  zinc(w, 0.9).box(-0.04, BUND, -0.24, l + 0.04, BUND + 0.03, 0.04, 'k');
  w.quad([l, BUND, -0.24], [0, BUND, -0.24], [0, BUND + 0.03, -0.24], [l, BUND + 0.03, -0.24]);
  if (c.frnd(c.wall.edge, 88) < 0.6) w.decal('leak', l * 0.3, 0, l * 0.3 + 0.8, BUND, 0.003, { seed: c.frnd(c.wall.edge, 89) });
}

/** Drum on two saddles with a walkway to its manhole. World axes about the middle of the roof. */
function drawLying(w: MeshWriter, c: WallCtx, k: Look, v: Vessel): void {
  const { r, reach, finish } = v;
  const { x, z, far, drop } = served(c, v.from);
  const side = Math.atan2(x, z);
  const rnd = (i: number) => c.crnd(150 + i);
  const half = Math.min(2.5, reach - 0.45);
  const body = half - r * 0.46;
  const y = 0.5 + r;
  // The hall lies along z; the drum across, so that its outlet looks there.
  w.push().rotate('y', side);
  w.push().translate(0, y, 0).rotate('z', -Math.PI / 2);
  shell(w, finish, r, -body, body, rnd);
  w.surface(finish.mat, toned(finish.color, 0.95), { wear: 0.8 });
  arc(w, FULL, 0, dish(r, body, 1), 28);
  arc(w, FULL, 0, dish(r, -body, -1), 28);
  for (let i = 0; i < 6; i++) {
    // Streaks run down the round, and so across the shell's axis.
    const [at, front, wide, n] = [-body + 2 * body * rnd(20 + i), i % 2 ? 1 : -1, 0.12 + 0.3 * rnd(30 + i), 5];
    const P = (j: number, q: number) => {
      const a = 0.45 + (1.5 * j) / n;
      return [-Math.cos(a) * (r + 0.004), at + q * front, Math.sin(a) * front * (r + 0.004)] as const;
    };
    w.marked(i % 3 ? 'leak' : 'rust', { seed: rnd(40 + i), opacity: 0.9 }, () => {
      for (let j = 0; j < n; j++) w.quad(P(j + 1, -wide), P(j + 1, wide), P(j, wide), P(j, -wide), [0, 1 - (j + 1) / n, 1, 1 - j / n]);
    });
  }
  w.pop();
  for (const s of [-1, 1]) {
    const m = s * body * 0.62;
    w.surface(Mat.concrete, 0x74726c, { wear: 0.9 }).box(m - 0.17, 0, -r * 0.92, m + 0.17, y - r * 0.55, r * 0.92, 'b');
    steel(w, k);
    w.push().translate(m, y, 0).rotate('z', -Math.PI / 2);
    arc(w, FULL, 0, [[-0.06, r + 0.004], [-0.06, r + 0.022], [0.06, r + 0.022], [0.06, r + 0.004]], 28);
    w.pop();
  }
  // Manhole and relief valve on the crown, a landing beside them.
  const top = y + r;
  w.push().translate(-body * 0.35, y, 0).rotate('x', -Math.PI / 2);
  manhole(w, k, r);
  w.pop();
  steel(w, k).cylinder(body * 0.45, top - 0.05, 0, top + 0.5, 0.07, 0.07, 10, 'none').cylinder(body * 0.45, top + 0.24, 0, top + 0.28, 0.14, 0.14, 12, 'both');
  zinc(w, 0.8).tube([[body * 0.45, top + 0.5, 0], [body * 0.45, top + 1.25, 0], [body * 0.45 + 0.08, top + 1.37, 0], [body * 0.45 + 0.26, top + 1.37, 0]], 0.05, 8);
  const [a, b, d] = [-body * 0.95, body * 0.2, -r - 0.62];
  grating(w).box(a, top - 0.14, d, b, top - 0.08, -r * 0.35, '');
  steel(w, k);
  for (const px of [a + 0.06, b - 0.06]) w.box(px - 0.05, 0, d + 0.02, px + 0.05, top - 0.14, d + 0.12, 'b');
  w.stream('detail');
  railing(w);
  for (const q of [0.45, 0.95]) w.box(a, top - 0.08 + q - 0.018, d, b, top - 0.08 + q + 0.018, d + 0.036, '').box(a, top - 0.08 + q - 0.018, d, a + 0.036, top - 0.08 + q + 0.018, -r * 0.35, '');
  for (const px of [a + 0.018, (a + b) / 2, b - 0.018]) w.box(px - 0.018, top - 0.08, d, px + 0.018, top + 0.87, d + 0.036, 'b');
  w.stream('core');
  w.push().translate(b + 0.02, 0, d + 0.34).rotate('y', Math.PI / 2);
  ladder(w, 0, 0, top + 0.85, 0.1, false);
  w.pop();
  main(w, k, 0.42, r * 0.2, far, drop, rnd(1));
  w.push().translate(body * 0.8, 0, 0);
  gauge(w, r + 0.02, y - r * 0.55, y + r * 0.55, 0.2 + 0.7 * rnd(3));
  w.pop();
  plate(w, -body * 0.2, y + 0.05, r + 0.015, 0.42, rnd(4));
  w.push().translate(-body * 0.62, 0, 0);
  bulkhead(w, 0, y - r * 0.75, r * 0.92, 70, rnd(5) < 0.4 ? MERCURY : SODIUM);
  w.pop().pop();
}

/** Top of a vessel. Frame: world axes at the middle of the roof. */
export function tankTop(w: MeshWriter, c: RoofCtx): void {
  const v = vesselOf(c);
  if (v.lying) return;
  if (c.reserved) {
    grating(w).slab(c.foot, c.y + 0.02).slab(c.foot, c.y - 0.05, false);
    return;
  }
  deck(w, c, v, c.y + 0.02);
  const k = lookAt(c.town, c.cell, c.level);
  for (let e = 0; e < 4; e++) {
    const l = edgeOut(w, c.foot, e, c.y);
    w.stream('detail');
    railing(w);
    for (const y of [0.55, 1.08]) w.box(0.1, y - 0.018, -0.14, l - 0.1, y + 0.018, -0.1, 'lr');
    w.box(0.1, 0.02, -0.124, l - 0.1, 0.14, -0.116, 'lrb');
    const n = Math.max(2, Math.round(l / 1.4));
    for (let i = 0; i <= n; i++) w.box(0.12 + ((l - 0.24) * i) / n - 0.018, 0, -0.138, 0.12 + ((l - 0.24) * i) / n + 0.018, 1.08, -0.102, 'tb');
    w.stream('core');
    if (e !== Math.floor(c.crnd(88) * 4)) continue;
    steel(w, k).box(l * 0.15 - 0.03, 0, -0.16, l * 0.15 + 0.03, 1.5, -0.1, 'b');
    flood(w, l * 0.15, 1.3, -0.1, 900, SODIUM, 0.4);
  }
  w.frame(c.cx, c.y, c.cz);
  const { r, finish } = v;
  w.surface(finish.mat, toned(finish.color, 0.95), { wear: 0.85 });
  arc(w, FULL, 0, dish(r, -0.1, 1), 28);
  steel(w, k);
  arc(w, FULL, 0, [[-0.13, r], [-0.13, r + 0.05], [-0.07, r + 0.05], [-0.07, r]], 28);
  if (c.headroom < 7) return;
  const crown = r * 0.46 - 0.1;
  const turn = c.crnd(82) * FULL;
  w.cylinder(0, crown - 0.05, 0, crown + 0.22, 0.17, 0.17, 12, 'none').cylinder(0, crown + 0.18, 0, crown + 0.26, 0.25, 0.25, 14, 'both');
  // Vapour line over the head and down through the grating.
  const [dx, dz, s] = [Math.cos(turn), Math.sin(turn), r + 0.5];
  const y = crown + 1.05;
  pipe(w, c.crnd(84)).tube([[0, crown + 0.2, 0], [0, y - 0.3, 0], [dx * 0.09, y - 0.09, dz * 0.09], [dx * 0.3, y, dz * 0.3], [dx * (s - 0.3), y, dz * (s - 0.3)], [dx * (s - 0.09), y - 0.09, dz * (s - 0.09)], [dx * s, y - 0.3, dz * s], [dx * s, -1.2, dz * s]], 0.12, 10);
  w.stream('detail');
  for (const q of [0.35, -0.6]) w.cylinder(dx * s, q, dz * s, q + 0.07, 0.18, 0.18, 12, 'both');
  w.stream('core');
  w.push().rotate('y', turn);
  zinc(w, 0.8).cylinder(0, crown * 0.6, r * 0.55, crown + 0.7, 0.06, 0.06, 9, 'none').cylinder(0, crown + 0.76, r * 0.55, crown + 0.92, 0.15, 0.03, 10, 'both').pop();
  // Mast with a red lamp at a corner of the rail.
  const [mx, mz] = [(c.foot[0]! - c.cx) * 0.9, (c.foot[1]! - c.cz) * 0.9];
  steel(w, k).cylinder(mx, 0, mz, 2.3, 0.03, 0.025, 6, 'none');
  lit(w, BEACON, 0.75).cylinder(mx, 2.3, mz, 2.5, 0.07, 0.055, 8, 'both');
  w.light('point', mx, 2.6, mz, { color: BEACON, power: 26, w: 0.15, range: 9 });
  if (c.crnd(93) < 0.35) w.anchor('steam', 0, crown + 1, 0, 1, 0xd4d8d6);
}

/** Flare stack at the frame's origin: a guyed pipe burning at its tip. */
export function flare(w: MeshWriter, k: Look, h: number): void {
  steel(w, k).cylinder(0, 0, 0, h, 0.13, 0.11, 9, 'none');
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    w.tube([[Math.cos(a) * 1.1, 0, Math.sin(a) * 1.1], [Math.cos(a) * 0.1, h * 0.75, Math.sin(a) * 0.1]], 0.035, 5);
  }
  w.push().translate(0, 0, 0.14);
  ladder(w, 0, 0, h - 0.8, 0.12, false);
  w.pop();
  dark(w).cylinder(0, h - 0.7, 0, h, 0.2, 0.24, 10, 'none');
  lit(w, 0xffb060, 0.8).cylinder(0, h - 0.06, 0, h - 0.04, 0.2, 0.2, 10, 'top');
  w.light('point', 0, h + 0.6, 0, { color: FIRE, power: 1300, w: 0.6, mode: 2 });
  w.anchor('flame', 0, h, 0, 1.3, FIRE);
}
