import { Mat, type MeshWriter } from '../../../../engine';
import { hash, type Town } from '../../../../model';
import type { RoofCtx, UnderCtx } from '../../context';
import { centreFrame, doorLight, edgeOut, type Form, formOf, houseRoof, type Laid } from '../common';
import { parasol } from '../common/parasol';
import { flood } from '../foundry/steelwork';
import { screenHeight } from './crown';
import { type Design, designOf } from './design';
import { isSpire, tower } from './form';
import { beacon, body, COOL, dark, lit, type Look, lookFor, metal, plane, white } from './look';
import { plan } from './outline';
import { cheek, louvres, shelf } from './solids';

type V3 = readonly [number, number, number];

/** What rises behind the screen round a roof; where it is flat, lift towers and coolers do. */
const FORMS: readonly Form[] = ['flat', 'slope', 'flat', 'barrel', 'steps', 'flat', 'ridge', 'slope', 'teeth'];
export function crownForm(town: Town, cell: number, level: number): Form {
  const { design, floors } = tower(town, cell, level);
  if (!design || floors < 3 || design.crown === 'frame') return 'flat';
  const form = formOf(design.b, FORMS);
  // Gables crown towers; low offices have north lights.
  return form === 'ridge' && floors < 7 ? 'teeth' : form;
}

/** Glass lit from within, as on most towers, copper gone green, or the metal of the walls. */
function laidOn(d: Design, k: Look, floors: number): Laid {
  const r = d.b.rnd(166) * (floors < 7 ? 1 : 0.7);
  if (r < 0.5) return { as: 'ribbed', mat: Mat.glassFrosted, color: white(d), glow: 0.16 + 0.12 * d.b.rnd(167) };
  if (r < 0.62) return { as: 'ribbed', mat: Mat.glassFrosted, color: k.glass };
  return { as: 'ribbed', mat: Mat.metal, color: r < 0.8 ? 0x5f8573 : k.metal };
}

export function roof(w: MeshWriter, c: RoofCtx): void {
  const t = tower(c.town, c.cell, c.level);
  const k = lookFor(t.design!, c.cell, c.level);
  w.surface(Mat.bitumen, 0x54575a, { wear: 0.7 }).slab(plan(c.town, c.cell, c.level), c.y);
  if (c.reserved || c.headroom < 5) return;
  const form = c.headroom > 12 ? crownForm(c.town, c.cell, c.level) : 'flat';
  if (form !== 'flat') {
    const [low, rise] = [screenHeight(c, c.cell, t) - 0.2, (t.floors >= 7 ? 2 : 1.2) * (1 + t.design!.b.rnd(165)) * (form === 'slope' ? 1 : 0.62)];
    const deck = houseRoof(w, c, form, { wall: { mat: k.plane, color: k.planeColor, wear: 0.5 }, slab: k.color, paint: k.metal, frame: 0x3a3f42, laid: laidOn(t.design!, k, t.floors), within: { low, rise }, joins: (n) => crownForm(c.town, n, c.level) === form });
    const { hx } = centreFrame(w, c.foot, c.y);
    if (t.floors >= 8 && leads(c)) aerial(w, c, k, hx * 0.3, deck ? deck.y - c.y : low + rise * 0.7, t.floors, t.design!.b.rnd(164));
    return;
  }
  const { hx, hz } = centreFrame(w, c.foot, c.y, c.crnd(53) < 0.5 ? 0 : 1);
  const [x, z] = [hx - 0.75, hz - 0.75];
  if (x < 0.9 || z < 0.9) return;
  const { b } = t.design!;
  if (t.floors >= 4 && leads(c)) {
    const [px, pz] = [Math.min(x, 1.1 + 1.1 * b.rnd(160)), Math.min(z, 1 + 1 * b.rnd(161))];
    const kind = b.rnd(162);
    const tall = (t.floors >= 9 ? 2.8 : 2.4) + (t.floors >= 9 ? 2.4 : 0.8) * b.rnd(163);
    const h = kind < 0.42 ? penthouse(w, c, k, px, pz, tall) : kind < 0.7 ? drum(w, c, k, Math.min(px, pz), tall) : coolers(w, c, k, px, pz);
    if (t.floors >= 8) aerial(w, c, k, px * 0.5, h, t.floors, b.rnd(164));
  } else if (t.floors >= 10 && c.crnd(50) < 0.3 && c.edges.every((e) => e !== 'abuts')) helipad(w, k, Math.min(hx, hz) - 0.2);
  else if (t.floors < 4) garden(w, c, k, x, z);
  else plant(w, c, x, z);
}

/** One cell of every joined roof carries the lift tower. */
function leads(c: RoofCtx): boolean {
  const mine = hash(c.cell, 72);
  return c.edges.every((e, k) => e !== 'joined' || !isSpire(c.town, c.town.neighbor(c.cell, k), c.level) || hash(c.town.neighbor(c.cell, k), 72) < mine);
}

/** Lift machinery and stairs: a concrete block with louvres, a door and a ladder. Returns its height. */
function penthouse(w: MeshWriter, c: RoofCtx, k: Look, x: number, z: number, h: number): number {
  plane(w, k).box(-x, 0, -z, x, h, z, 'tb');
  body(w, k).box(-x - 0.12, h - 0.32, -z - 0.12, x + 0.12, h, z + 0.12, 'b');
  w.surface(Mat.bitumen, 0x505356).quad([-x, h + 0.01, z], [x, h + 0.01, z], [x, h + 0.01, -z], [-x, h + 0.01, -z]);
  // Louvres on two sides, a door on the third.
  dark(w).rect(-x + 0.3, h * 0.45, x - 0.3, h - 0.6, z + 0.01);
  metal(w, k);
  louvres(w, -x + 0.3, x - 0.3, h * 0.45, h - 0.6, z + 0.12, 0.2);
  w.push().rotate('y', Math.PI);
  dark(w).rect(-x + 0.3, h * 0.5, x - 0.3, h - 0.6, z + 0.01);
  metal(w, k);
  louvres(w, -x + 0.3, x - 0.3, h * 0.5, h - 0.6, z + 0.12, 0.2);
  w.pop();
  w.push().rotate('y', Math.PI / 2);
  w.surface(Mat.metal, 0x4a4e50, { wear: 0.7 }).rect(-0.45, 0.05, 0.45, 2.1, x + 0.01);
  doorLight(w, c, 0, 2.35, x, c.rnd(8), 60);
  w.pop();
  w.decal('leak', -x + 0.2, h * 0.1, x - 0.2, h - 0.35, z + 0.005, { seed: c.crnd(58) });
  w.stream('detail').run('duct_rect', [[x + 0.45, 0.35, -z + 0.4], [x + 0.45, 0.35, z + 0.5], [-x * 0.2, 0.35, z + 0.5]], { wear: 0.6 });
  w.prop('ac_condenser', x * 0.45, h, z * 0.1, { seed: c.rnd(9), wear: 0.6 });
  return h;
}

/** Round tank room: ribs outside, a flat lid, a stair head leaning against it. */
function drum(w: MeshWriter, c: RoofCtx, k: Look, r: number, h: number): number {
  plane(w, k).cylinder(0, 0, 0, h, r, r, 16, 'top');
  body(w, k).cylinder(0, h - 0.4, 0, h + 0.06, r + 0.1, r + 0.1, 16, 'both');
  const n = 9 + Math.floor(c.crnd(59) * 7);
  for (let i = 0; i < n; i++) {
    w.push().rotate('y', (i / n) * Math.PI * 2).box(-0.07, 0, r - 0.05, 0.07, h - 0.4, r + 0.14, 'tbk').pop();
  }
  w.push().rotate('y', 0.6 + c.crnd(58) * 4);
  plane(w, k).box(-0.65, 0, r * 0.6, 0.65, 2.35, r + 0.75, 'bk');
  w.surface(Mat.metal, 0x4a4e50, { wear: 0.7 }).rect(-0.42, 0.05, 0.42, 2.02, r + 0.76);
  doorLight(w, c, 0, 2.2, r + 0.75, c.rnd(8), 60);
  w.pop();
  w.decal('leak', -r * 0.3, h * 0.3, r * 0.3, h - 0.4, r + 0.01, { seed: c.crnd(58) });
  return h + 0.06;
}

/** Cooling towers side by side in a louvred pen, steam on a cold night. */
function coolers(w: MeshWriter, c: RoofCtx, k: Look, x: number, z: number): number {
  const h = 1.9 + 0.7 * c.crnd(59);
  const n = x > 1.5 ? 2 : 1;
  for (let i = 0; i < n; i++) {
    const m = n > 1 ? (i - 0.5) * x : 0;
    const r = Math.min(z, x / n) * 0.8;
    w.surface(Mat.galvanised, 0x8f9394, { wear: 0.75 }).cylinder(m, 0.3, 0, h + 0.1, r * 0.94, r * 0.86, 20, 'none').cylinder(m, h + 0.1, 0, h + 0.75, r * 0.72, r * 0.8, 20, 'none').cylinder(m, h + 0.05, 0, h + 0.1, r * 0.86, r * 0.72, 20, 'top');
    dark(w).cylinder(m, h + 0.4, 0, h + 0.42, r * 0.74, r * 0.74, 16, 'top');
  }
  for (const turn of [0, 1, 2, 3]) {
    const [half, d] = turn % 2 ? [z, x] : [x, z];
    w.push().rotate('y', (turn * Math.PI) / 2);
    metal(w, k);
    louvres(w, -half, half, 0.25, h, d + 0.1, 0.3);
    for (const s of [-half, 0, half - 0.08]) w.box(s, 0, d - 0.06, s + 0.08, h + 0.05, d + 0.1, 'b');
    w.pop();
  }
  if (c.headroom > 20 && c.crnd(60) < 0.4) w.anchor('steam', 0, h + 0.8, 0, 1.1, 0xdfe6ea);
  return 0;
}

/** What the top is let for: a lattice mast, whips, dishes, or nothing but a rod with a light. */
function aerial(w: MeshWriter, c: RoofCtx, k: Look, x: number, y: number, floors: number, r: number): void {
  if (y === 0) x = Math.max(1.2, x * 2.6);
  if (r < 0.26) mast(w, -x, y, 0, 3.5 + 0.45 * floors * (0.6 + 0.8 * c.crnd(56)), c.crnd(56));
  else if (r < 0.5) {
    const n = 2 + Math.floor(c.crnd(55) * 3);
    for (let i = 0; i < n; i++) {
      const [px, pz, h] = [(i - (n - 1) / 2) * 0.55, (c.crnd(61 + i) - 0.5) * 0.9, 2.2 + 3.4 * c.crnd(64 + i)];
      w.surface(Mat.galvanised, 0x9a9d9e, { wear: 0.5 }).cylinder(px, y, pz, y + h, 0.035, 0.012, 6, 'top').cylinder(px, y, pz, y + 0.3, 0.09, 0.07, 8, 'top');
      if (i === 0) beacon(w, px, y + h, pz);
    }
  } else if (r < 0.74) {
    const n = c.crnd(69) < 0.5 ? 2 : 3;
    for (let i = 0; i < n; i++) {
      const s = 0.45 + 0.35 * c.crnd(67 + i);
      w.push().translate((i - 1) * 0.95, y, (c.crnd(70 + i) - 0.5) * 0.8).rotate('y', c.crnd(73) * 6.3 + i * 0.25);
      metal(w, k).cylinder(0, 0, 0, 0.9, 0.05, 0.05, 8, 'none');
      w.translate(0, 0.95, 0).rotate('x', 0.95).surface(Mat.plastic, 0xa9acab, { wear: 0.6 });
      w.cylinder(0, 0.05, 0, 0.22, s * 0.35, s, 12, 'none').cylinder(0, 0.22, 0, 0.221, s, s * 0.3, 12, 'none').cylinder(0, 0.1, 0, 0.11, s * 0.4, s * 0.4, 8, 'both');
      metal(w, k).cylinder(0, 0.1, 0, 0.6, 0.015, 0.03, 5, 'top');
      w.pop();
    }
    beacon(w, 0, y, 0);
  } else {
    metal(w, k).cylinder(0, y, 0, y + 1.6, 0.03, 0.02, 6, 'top');
    beacon(w, 0, y + 1.6, 0);
  }
}

/** Lattice mast with obstruction lights, on the frame's x, y. */
function mast(w: MeshWriter, x: number, y: number, z: number, h: number, seed: number): void {
  w.stream('core').push().translate(x, y, z).surface(Mat.galvanised, 0x9a9d9e, { wear: 0.6 });
  const leg = (i: number, t: number): V3 => {
    const a = (i / 3) * Math.PI * 2;
    const r = 0.34 * (1 - t) + 0.1 * t;
    return [Math.cos(a) * r, h * 0.72 * t, Math.sin(a) * r];
  };
  const n = Math.round(h * 0.72);
  for (let i = 0; i < 3; i++) {
    w.tube([leg(i, 0), leg(i, 1)], 0.03, 4);
    w.stream('detail');
    for (let j = 0; j < n; j++) w.tube([leg(j % 2 ? i : i + 1, j / n), leg(j % 2 ? i + 1 : i, (j + 1) / n)], 0.014, 3);
    w.stream('core');
  }
  w.cylinder(0, h * 0.7, 0, h, 0.045, 0.03, 6, 'top');
  // Panels and dishes for whoever pays for the height.
  w.stream('detail').surface(Mat.plastic, 0xa9acab, { wear: 0.5 });
  for (let i = 0; i < 4; i++) {
    const a = seed * 6 + i * 1.7;
    w.push().translate(Math.cos(a) * 0.3, h * (0.38 + 0.09 * i), Math.sin(a) * 0.3).rotate('y', -a + Math.PI / 2);
    if (i % 2) w.box(-0.13, 0, 0, 0.13, 1.1, 0.1, '');
    else w.rotate('x', Math.PI / 2).cylinder(0, 0, 0, 0.22, 0.42, 0.44, 14, 'both');
    w.pop();
  }
  w.stream('core');
  beacon(w, 0, h, 0);
  if (h > 9) beacon(w, 0.2, h * 0.45, 0);
  w.pop();
}

/** Steel deck on legs with worn markings and flush edge lights. */
function helipad(w: MeshWriter, k: Look, r: number): void {
  const y = 1.25;
  const seg = 12;
  dark(w).cylinder(0, y - 0.3, 0, y - 0.02, r, r, seg, 'both');
  w.surface(Mat.diamondPlate, 0x5c6063, { wear: 0.6 }).cylinder(0, y - 0.02, 0, y, r - 0.02, r - 0.02, seg, 'top');
  metal(w, k);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    w.cylinder(Math.cos(a) * r * 0.75, 0, Math.sin(a) * r * 0.75, y - 0.3, 0.09, 0.09, 8, 'none');
  }
  w.push().translate(0, y, 0).rotate('x', -Math.PI / 2);
  const s = r * 0.36;
  const tint = 0xb8b4a6;
  w.decal('line', -s, -s * 1.2, -s * 0.55, s * 1.2, 0, { tint }).decal('line', s * 0.55, -s * 1.2, s, s * 1.2, 0, { tint }).decal('line', -s * 0.55, -s * 0.2, s * 0.55, s * 0.2, 0, { tint });
  w.pop();
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * Math.PI * 2;
    lit(w, 0x58ff9c, 0.6).cylinder(Math.cos(a) * (r - 0.12), y, Math.sin(a) * (r - 0.12), y + 0.05, 0.05, 0.04, 6, 'top');
  }
  w.light('point', 0, y + 0.35, 0, { color: 0x58ff9c, power: 14, w: 1, range: 5 });
}

/** Boards, green things in troughs, a table and a string of bulbs: whoever lives in a small house sits up here after work. */
function garden(w: MeshWriter, c: RoofCtx, k: Look, x: number, z: number): void {
  const r = (i: number) => c.crnd(340 + i);
  w.surface(Mat.wood, [0x8a735a, 0x7a6a58, 0x94805f][Math.floor(r(0) * 3)]!, { wear: 0.8 }).box(-x, 0, -z, x, 0.07, z, 'b');
  metal(w, k).box(-x, 0.07, -z, x, 0.5, -z + 0.42, 'b').box(-x, 0.07, -z + 0.42, -x + 0.42, 0.5, z * r(1), 'b');
  w.surface(Mat.soil, 0x4a3f34).box(-x + 0.03, 0.5, -z + 0.03, x - 0.03, 0.505, -z + 0.39, 'b');
  w.stream('detail');
  const green = ['fern_large', 'pachira', 'shrub', 'calathea', 'pachira_small'] as const;
  const n = Math.max(2, Math.round(x * 1.5));
  for (let i = 0; i < n; i++) w.prop(green[Math.floor(r(2 + i) * 5)]!, -x + 0.3 + ((2 * x - 0.6) * i) / (n - 1), 0.48, -z + 0.21, { seed: r(8 + i), yaw: 6.28 * r(14 + i), scale: 0.75 + 0.3 * r(20 + i) });
  const [tx, tz] = [x * (0.25 + 0.3 * r(26)), z * 0.35];
  w.prop('table_bistro', tx, 0.07, tz, { yaw: r(27), seed: r(27), wear: 0.5 });
  for (const s of [-1, 1]) w.push().translate(tx + s * 0.72, 0.07, tz + 0.15 * s).rotate('y', -s * 1.57 + r(28) - 0.5).prop('chair_bistro', 0, 0, 0, { seed: r(29), wear: 0.5 }).anchor('seat', 0, 0.45, 0).pop();
  w.prop('ac_condenser', x - 0.5, 0.07, -z + 1, { seed: r(30), wear: 0.6, yaw: Math.PI / 2 });
  w.push().translate(0, 0.07, 0);
  if (r(31) < 0.6) parasol(w, tx, tz, r(32), 0xc8b8a0, [0xc8b8a0, 0x8fb0ac, 0x9a5a4c][Math.floor(r(33) * 3)]!);
  w.pop();
  metal(w, k);
  const posts = [[-x, z], [x, z], [x, -z + 0.5]] as const;
  for (const [px, pz] of posts) w.cylinder(px, 0, pz, 2.5, 0.028, 0.028, 6, 'top');
  for (const [i, [bx, bz]] of posts.slice(1).entries()) {
    const [ax, az] = posts[i]!;
    metal(w, k).cable([ax, 2.45, az], [bx, 2.45, bz], 0.22);
    for (let j = 1; j < 6; j++) {
      const t = j / 6;
      lit(w, 0xffc48a, 0.6).cylinder(ax + (bx - ax) * t, 2.33 - 0.88 * t * (1 - t), az + (bz - az) * t, 2.42 - 0.88 * t * (1 - t), 0.035, 0.02, 6, 'both');
    }
  }
  w.light('point', x * 0.6, 2.2, z * 0.6, { color: 0xffc48a, power: 260, w: 0.8, range: 8 }).stream('core');
}

/** Condensers on rails, ducts, vents and the arm of the window-cleaning machine. */
function plant(w: MeshWriter, c: RoofCtx, x: number, z: number): void {
  const r = (i: number) => c.crnd(300 + i);
  const n = Math.max(1, Math.min(3, Math.floor((x * 2) / 1.25)));
  w.stream('detail').surface(Mat.galvanised, 0x8c9092, { wear: 0.7 });
  for (const d of [-0.35, 0.35]) w.box(-n * 0.62, 0.05, -z * 0.45 + d - 0.05, n * 0.62, 0.17, -z * 0.45 + d + 0.05, 'b');
  for (let i = 0; i < n; i++) if (r(i) < 0.8) w.prop('ac_condenser', (i - (n - 1) / 2) * 1.22, 0.17, -z * 0.45, { seed: r(i + 5), wear: 0.4 + 0.5 * r(i + 9), yaw: r(i + 12) < 0.5 ? 0 : Math.PI });
  if (r(20) < 0.6) {
    w.run('duct_rect', [[-x * 0.8, 0.5, z * 0.35], [x * 0.55, 0.5, z * 0.35], [x * 0.55, 0.5, -z * 0.2]], { wear: 0.6 });
    w.surface(Mat.galvanised, 0x7d8183, { wear: 0.7 });
    for (const s of [-0.6, 0.1]) w.box(x * s - 0.04, 0, z * 0.35 - 0.35, x * s + 0.04, 0.24, z * 0.35 + 0.35, 'b');
  }
  for (let i = 0; i < 2; i++) {
    const [vx, vz] = [(r(22 + i) * 2 - 1) * x * 0.9, z * (0.7 + 0.25 * r(24 + i))];
    w.surface(Mat.galvanised, 0x8f9394, { wear: 0.7 }).cylinder(vx, 0, vz, 0.75 + r(26 + i) * 0.5, 0.09, 0.09, 8, 'none').cylinder(vx, 0.8 + r(26 + i) * 0.5, vz, 0.95 + r(26 + i) * 0.5, 0.17, 0.05, 8, 'both');
    if (i && c.headroom > 20 && r(28) < 0.12) w.anchor('steam', vx, 1.2, vz, 0.8, 0xdfe6ea);
  }
  const k = [0, 1, 2, 3].find((i) => c.edges[i] === 'open' && c.town.top(c.town.neighbor(c.cell, i)) < c.level);
  if (k !== undefined && r(30) < 0.4) davit(w, c, k);
  // A flood on a mast for whoever mends all this at night, switched on by dusk like the street.
  if (r(31) < (leads(c) ? 0.9 : 0.3)) {
    const high = 2.9 + 0.7 * r(32);
    w.push().translate(x * (r(33) < 0.5 ? -0.85 : 0.85), 0, z * 0.8).rotate('y', Math.PI).anchor('block', 0, 0, 0, 0.16);
    w.surface(Mat.galvanised, 0x7d8183, { wear: 0.8 }).box(-0.16, 0, -0.16, 0.16, 0.03, 0.16, 'b').cylinder(0, 0.03, 0, high + 0.12, 0.045, 0.035, 8, 'top');
    flood(w, 0, high, 0, 900, r(34) < 0.45 ? COOL : 0xffd9a8, 0.4, 0.6);
    w.pop();
  }
  w.stream('core');
}

/** Pair of davits that carry the cleaning cradle over the parapet of edge k. */
function davit(w: MeshWriter, c: RoofCtx, k: number): void {
  const l = edgeOut(w, c.foot, k, c.y);
  dark(w);
  for (const s of [-1.05, 1.05]) {
    const x = l / 2 + s;
    w.box(x - 0.2, 0, -1.5, x + 0.2, 0.2, -1, 'b').box(x - 0.06, 0.2, -1.32, x + 0.06, 1.75, -1.18, 'b');
    w.tube([[x, 1.7, -1.25], [x, 1.95, -0.6], [x, 1.95, 0.85]], 0.05, 6);
    w.tube([[x, 0.25, -1.25], [x, 1.9, -0.35]], 0.03, 5);
  }
}

/** Underside of a hanging block: a coffered slab between deep edge beams, two lamps, no more. */
export function under(w: MeshWriter, c: UnderCtx): void {
  const k = lookFor(designOf(c.town, c.cell, c.level), c.cell, c.level);
  const { y } = c;
  plane(w, k).slab(plan(c.town, c.cell, c.level), y, false);
  const drop = Math.min(0.5, c.gap * 0.12);
  body(w, k);
  for (let e = 0; e < 4; e++) {
    if (c.edges[e] === 'abuts') continue;
    const l = edgeOut(w, c.foot, e, y);
    const joined = c.edges[e] === 'joined';
    const [z0, z1] = joined ? [-0.16, 0] : [-0.45, -0.02];
    shelf(w, 0, l, -drop, z0, z1, false);
    w.rect(0, -drop, l, 0, z1);
    w.quad([l, -drop, z0], [0, -drop, z0], [0, 0, z0], [l, 0, z0]);
    cheek(w, 0, -drop, 0, z0, z1, -1);
    cheek(w, l, -drop, 0, z0, z1, 1);
  }
  const { hx, hz } = centreFrame(w, c.foot, y, c.crnd(61) < 0.5 ? 0 : 1);
  const d = drop * 0.75;
  for (const s of [-0.5, 0, 0.5]) w.box(s * hx * 1.3 - 0.11, -d, -hz, s * hx * 1.3 + 0.11, 0, hz, 'tfk');
  w.stream('detail').run('conduit', [[-hx * 0.9, -0.03, hz * 0.3], [hx * 0.9, -0.03, hz * 0.3]], { wear: 0.6 });
  w.stream('core');
  for (const s of [-0.33, 0.33]) {
    dark(w).box(s * hx * 1.95 - 0.09, -0.12, -0.6, s * hx * 1.95 + 0.09, 0, 0.6, 't');
    lit(w, COOL, 0.5);
    shelf(w, s * hx * 1.95 - 0.05, s * hx * 1.95 + 0.05, -0.125, -0.55, 0.55, false);
  }
  w.light('spot', 0, -d - 0.05, 0, { color: COOL, power: c.gap < 12 ? 900 : 350, angle: 1.05, w: 0.6, shadow: 0.8 });
}
