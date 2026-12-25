import { Mat, type MeshWriter } from '../../../../engine';
import { hash } from '../../../../model';
import type { WallCtx } from '../../context';
import { type Landmark, landmarkAt, leadOf, shade } from '../common';
import { clad } from './clad';
import { wallRnd } from './design';
import { type Tower, tower } from './form';
import { LOGOS, logo } from './logo';
import { beacon, body, COOL, dark, lit, metal, white } from './look';
import { sweep } from './outline';
import { type Bay, between, type Family, type Front, modules, piers } from './shaft';
import { bar, belt, cheek, course, louvres, rib, shelf, washed } from './solids';

const AMBER = 0xffb060;
/** Tall towers hide their machinery behind a screen. */
const TALL = 7;

/** Height of the wall around the roof. */
export function screenHeight(c: Pick<WallCtx, 'level' | 'isReserved'>, cell: number, t: Tower): number {
  if (t.floors < TALL || !t.design || c.isReserved(cell, c.level)) return 0.95;
  return 1.7 + 1.5 * t.design.b.rnd(77);
}

/** Whether the top floor is part of the cap instead of one more floor. */
export const closed = ({ t, d, p, c }: Front): boolean => t.floors >= TALL && d.crown !== 'frame' && !c.door && p.w >= 2;

const crownDeep = (f: Front): number => (f.d.crown === 'wall' ? 0.12 : 0.34);

/** Closed top floor: panels, ribs or louvres, some washed with light from a trough at their foot. */
export const crown: Family = {
  plan(f) {
    const [x0, x1] = between(f, crownDeep(f), 0.3);
    return [{ what: `crown ${f.d.crown}`, i: 0, x0, x1, y0: 0.36, y1: f.d.crown === 'wall' ? f.h - 0.5 : f.h }];
  },
  draw: crownWall,
};

function crownWall(w: MeshWriter, f: Front, [field]: readonly Bay[]): void {
  const { t, d, k, h, p, c } = f;
  const top = h + screenHeight(c, c.cell, t) - 0.2;
  const color = d.b.rnd(78) < 0.45 ? AMBER : COOL;
  // A bare wall needs less than ribs and louvres that stand before it.
  const strength = d.crown === 'wall' ? 0.4 : 1;
  const glow = (v: number) => strength * (0.045 + 0.3 * Math.exp(-v * 3.4));
  const deep = crownDeep(f);
  body(w, k);
  const [x0, x1] = piers(w, f, 0.3, deep, 0.3);
  const [wide, y1] = [x1 - x0, field!.y1];
  const on = d.gesture === 'crown';
  if (on) washed(w, Mat.plaster, shade(color, -0.45), Math.max(2, Math.round(wide / 0.8)), 6, (u, v) => [x0 + wide * u, y1 * v, -deep], [0, 0, 1], (u, v) => glow((y1 * v) / top) * (0.8 + 0.2 * Math.cos(u * Math.round(wide / 1.6) * Math.PI * 2)), [wide, y1]);
  else if (d.crown === 'wall') clad(w, f, [x0, 0, x1, y1], -deep, c.rnd(790));
  else dark(w).rect(x0, 0, x1, y1, -deep);
  if (on && d.crown === 'wall') {
    // Joints of the panels the light falls on.
    dark(w);
    for (const v of [0.34, 0.7]) w.rect(x0, y1 * v, x1, y1 * v + 0.03, -deep + 0.02);
    const n = modules(x0, x1, 1.3);
    for (let i = 1; i < n; i++) w.rect(x0 + (wide * i) / n - 0.015, 0.36, x0 + (wide * i) / n + 0.015, y1, -deep + 0.02);
  }
  // Set out by eye: no two fields between the uprights are equally wide.
  const upright = (n: number, i: number, half: number) => {
    const [r, s] = [wallRnd(c.cell, c.wall.edge, 680 + i), wallRnd(c.cell, c.wall.edge, 700 + i)];
    const x = x0 + (wide * (i + 0.7 * (r - 0.5))) / n;
    return [x - half * (0.6 + s), x + half * (0.6 + s)] as const;
  };
  if (d.crown === 'louvre') {
    metal(w, k);
    const n = modules(x0, x1, 1.1 + 0.8 * d.b.rnd(161));
    louvres(w, x0, x1, 0.4, y1, 0.12, 0.34);
    body(w, k);
    const half = 0.05 + 0.12 * d.b.rnd(162);
    for (let i = 1; i < n; i++) rib(w, ...upright(n, i, half), 0.3, y1, -deep, 0.2, 0.02);
  } else if (d.crown === 'ribs') {
    body(w, k);
    const n = modules(x0, x1, 1.05);
    for (let i = 1; i < n; i++) rib(w, ...upright(n, i, 0.09), 0.2, y1, -deep, 0.3, 0.025);
  }
  // Trough that hides the lamps.
  body(w, k);
  course(w, p, 0, 0.36, -deep, 0.44, { left: f.endL, right: f.endR });
  if (on && c.opposite > 9 && c.wall.edge % 2 === 0) w.light('rect', p.w / 2, 0.5, 0.5, { color, power: 160 * strength, w: wide * 0.8, h: 0.3, dir: [0, 0.8, -0.6], shadow: 0.5 });
}

const LOGO: Landmark = { name: 'spire logo', kinds: LOGOS, lots: true, always: true };

/** Whether the owner's sign hangs on this wall: on one street front of the lead cell, or of the first beside it where the lead is not built. */
function signed({ c, d, t }: Front): boolean {
  if (d.gesture !== 'crown' && d.b.rnd(786) > 0.35) return false;
  const { town, cell, level, wall } = c;
  const { grid } = town;
  const lead = leadOf(grid, cell);
  const wing = () => [0, 1, 2, 3].map((k) => town.neighbor(lead, k)).find((o) => o >= 0 && leadOf(grid, o) === lead);
  if (cell !== lead && (tower(town, lead, level).design?.b.id === d.b.id || wing() !== cell)) return false;
  const { quads, verts } = grid;
  const long = (k: number) => {
    const [a, b] = [quads[cell * 4 + k]! * 2, quads[cell * 4 + ((k + 1) % 4)]! * 2];
    return Math.hypot(verts[b]! - verts[a]!, verts[b + 1]! - verts[a + 1]!);
  };
  const fit = (k: number) => (t.aspects[k] === 'front' && !town.has(town.neighbor(cell, k), level) && long(k) > 4 ? 1 + hash(cell, k, 787) : 0);
  const mine = fit(wall.edge);
  return mine > 0 && [0, 1, 2, 3].every((k) => fit(k) <= mine);
}

/** Heavy cornice and the wall around the roof. */
export function cap(w: MeshWriter, f: Front): void {
  const { c, t, d, k, h, p } = f;
  const ends = { left: f.endL, right: f.endR };
  const out = d.scheme === 'blank' || d.scheme === 'capsule' ? 0.08 : 0.38;
  const tall = screenHeight(c, c.cell, t);
  const high = tall > 1.2;
  // The neighbour's wall may stop lower or be of another tower.
  const lower = (cell: number) => {
    const o = tower(c.town, cell, c.level);
    return (o.zone !== 'crown' && o.zone !== 'pavilion') || screenHeight(c, cell, o) < tall;
  };
  const shut = { left: ends.left || lower(p.left.cell), right: ends.right || lower(p.right.cell) };
  const wall = high && d.crown === 'frame' ? 0.95 : tall;
  body(w, k);
  course(w, p, h - 0.5, h, -0.5, out, { ...ends, over: false });
  sweep(w, p, [[h, out - 0.03], [h + wall - 0.12, out - 0.03], [h + wall - 0.12, -0.24], [h - 0.02, -0.24], [h, out - 0.03]], shut);
  // Coping: a folded metal cap with a drip on both sides.
  metal(w, k);
  sweep(w, p, [[h + wall - 0.16, out + 0.02], [h + wall, out], [h + wall + 0.02, -0.25], [h + wall - 0.1, -0.3]], shut);
  if (high && d.crown === 'frame') openFrame(w, f, out, tall + 0.7, shut);
  else if (high) screen(w, f, out - 0.03, tall);
  const s = c.frnd(c.wall.edge, 470);
  w.decal('leak', p.w * s * 0.6, h - 0.45, p.w * s * 0.6 + 1.6, h + wall - 0.2, out - 0.025, { seed: s });
  if (high && signed(f)) {
    const frame = d.crown === 'frame';
    const y1 = h + (frame ? wall : tall) - 0.3;
    logo(w, f, landmarkAt(c.town.grid, c.cell, LOGO), { x: p.w / 2, y0: y1 - (frame ? 2 : 1.6 + tall), y1, wide: p.w * 0.66, z: out + 0.02, top: h + tall + (frame ? 0.7 : 0.02), on: d.gesture === 'crown' || d.b.rnd(788) < 0.5 });
  }
  if (!high && s < 0.5) rail(w, f, tall);
  // Obstruction lights on opposite corners.
  if (t.floors >= 9 && p.left.kind === 'convex' && c.wall.edge % 2 === 0) beacon(w, p.left.cut + 0.1, h + wall + 0.02, -0.12);
}

/** Posts and a ring beam against the sky. */
function openFrame(w: MeshWriter, f: Front, out: number, tall: number, shut: { left: boolean; right: boolean }): void {
  const { p, h, k, c, d } = f;
  body(w, k);
  const [y0, y1] = [h + 0.95, h + tall - 0.45];
  belt(w, p, y1, h + tall, -0.3, out, { ...shut });
  sweep(w, p, [[h + tall, -0.3], [y1, -0.3]], shut);
  const n = modules(0.3, p.w - 0.3, 2.4);
  const at = Array.from({ length: n + 1 }, (_, i) => 0.35 + ((p.w - 0.7) * i) / n);
  for (const x of at) w.box(x - 0.13, y0, -0.2, x + 0.13, y1, 0.14, 'tb');
  // The tallest are to be seen from the sea.
  if (d.gesture !== 'halo' && f.t.floors < 14) return;
  // Tubes under the beam wash the posts on both sides and the roof between them.
  const color = white(d);
  const glow = (_: number, v: number) => 0.03 + 0.42 * Math.exp((v - 1) * 3);
  for (const x of at) {
    washed(w, Mat.plaster, color, 1, 4, (u, v) => [x - 0.13 + 0.26 * u, y0 + (y1 - y0) * v, 0.144], [0, 0, 1], glow, [0.26, y1 - y0]);
    washed(w, Mat.plaster, color, 1, 4, (u, v) => [x + 0.13 - 0.26 * u, y0 + (y1 - y0) * v, -0.204], [0, 0, -1], glow, [0.26, y1 - y0]);
  }
  lit(w, color, 0.6);
  shelf(w, at[0]! + 0.13, at[n]! - 0.13, y1 - 0.006, -0.16, 0.1, false);
  if (c.wall.edge % 2 === 0) w.light('rect', p.w / 2, y1 - 0.05, -0.1, { color, power: 170, w: p.w * 0.8, h: 0.3, dir: [0, -0.8, -0.6], shadow: 0.5 });
}

/** Face of the roof screen: slots between ribs, steel blades or a plain wall with its joints. */
function screen(w: MeshWriter, f: Front, z: number, tall: number): void {
  const { p, h, k, d } = f;
  const [x0, x1] = [p.left.cut + 0.45, p.w - p.right.cut - 0.45];
  if (x1 - x0 < 1) return;
  const [y0, y1] = [h + 0.22, h + tall - 0.28];
  if (d.crown === 'wall') {
    w.stream('detail');
    dark(w);
    const n = modules(x0, x1, 1.5);
    for (let i = 0; i <= n; i++) w.rect(x0 + ((x1 - x0) * i) / n - 0.01, h + 0.02, x0 + ((x1 - x0) * i) / n + 0.01, h + tall - 0.16, z + 0.004);
    w.stream('core');
    return;
  }
  const n = modules(x0, x1, d.crown === 'ribs' ? 1.05 : 2);
  const s = (x1 - x0) / n;
  dark(w);
  for (let i = 0; i < n; i++) w.rect(x0 + s * i + 0.09, y0, x0 + s * (i + 1) - 0.09, y1, z + 0.004);
  if (d.crown === 'ribs') {
    body(w, k);
    for (let i = 0; i <= n; i++) rib(w, x0 + s * i - 0.09, x0 + s * i + 0.09, h, h + tall - 0.14, z, z + 0.08, 0.02);
    return;
  }
  metal(w, k);
  for (let i = 0; i < n; i++) louvres(w, x0 + s * i + 0.09, x0 + s * (i + 1) - 0.09, y0, y1, z + 0.12, 0.26);
  bar(w, x0, x1, y1, y1 + 0.06, z, z + 0.14, 0.01);
  for (let i = 0; i <= n; i++) {
    cheek(w, x0 + s * i - 0.07, y0, y1, z, z + 0.12, -1);
    cheek(w, x0 + s * i + 0.07, y0, y1, z, z + 0.12, 1);
    w.rect(x0 + s * i - 0.07, y0, x0 + s * i + 0.07, y1, z + 0.12);
  }
}

/** Track of the window-cleaning machine on the parapet. */
function rail(w: MeshWriter, f: Front, tall: number): void {
  const { p, h } = f;
  w.stream('detail');
  dark(w);
  sweep(w, p, [[h + tall + 0.22, -0.02], [h + tall + 0.22, 0.05], [h + tall + 0.3, 0.05], [h + tall + 0.3, -0.02], [h + tall + 0.22, -0.02]], { left: true, right: true });
  const n = modules(0, p.w, 1.6);
  for (let i = 0; i < n; i++) {
    const x = (p.w * (i + 0.5)) / n;
    w.box(x - 0.025, h + tall, -0.01, x + 0.025, h + tall + 0.22, 0.04, 'tb');
  }
  w.stream('core');
}

/** Obstruction light on a corner bracket, every few floors up a tall tower. */
export function midway(w: MeshWriter, { c, t, p, h, k }: Front): void {
  if (t.floors < 11 || t.above < 3 || t.under % 5 !== 4 || p.left.kind !== 'convex' || c.wall.edge % 2) return;
  const x = p.left.cut + 0.2;
  metal(w, k).box(x - 0.05, h - 0.36, 0, x + 0.05, h - 0.3, 0.58, 'k');
  beacon(w, x, h - 0.3, 0.5);
}

/** Window-cleaning cradle left hanging on two ropes. The ropes pass every floor above it. */
export function cradle(w: MeshWriter, f: Front): void {
  const { c, t, p, h } = f;
  const e = c.wall.edge;
  if (t.floors < 9 || c.frnd(e, 15) > 0.3 || c.opposite < 6 || p.w < 4) return;
  const at = 4 + Math.floor(c.frnd(e, 16) * (t.floors - 7));
  // Setbacks would part the ropes from the roof they hang from.
  if (t.under < at || t.under - at > 5 || !f.down) return;
  const x = p.w * 0.5;
  const z = 0.85;
  w.stream('detail');
  dark(w);
  for (const s of [-1.05, 1.05]) w.tube([[x + s, t.under === at ? 1 : 0, z], [x + s, h, z]], 0.008, 3);
  if (t.under === at) {
    metal(w, f.k).box(x - 1.2, 0.1, z - 0.32, x + 1.2, 0.16, z + 0.32, '');
    for (const d of [-0.31, 0.28]) {
      for (const y of [0.6, 1.08]) w.box(x - 1.2, y, z + d, x + 1.2, y + 0.04, z + d + 0.03, '');
      for (const s of [-1.2, -0.4, 0.37, 1.17]) w.box(x + s, 0.16, z + d, x + s + 0.03, 1.1, z + d + 0.03, 'tb');
    }
    w.box(x - 1.18, 0.16, z + 0.29, x + 1.18, 0.55, z + 0.3, '');
  }
  w.stream('core');
}
