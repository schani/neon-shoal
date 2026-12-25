import { Mat, type MeshWriter } from '../../../../engine';
import { hash } from '../../../../model';
import type { RoofCtx, UnderCtx } from '../../context';
import { centreFrame, edgeOut } from '../common';
import { designOf } from './design';
import { isSpire, tower } from './form';
import { BEACON, body, COOL, dark, lit, type Look, lookFor, metal, plane } from './look';
import { plan } from './outline';
import { cheek, louvres, shelf } from './solids';

type V3 = readonly [number, number, number];

export function roof(w: MeshWriter, c: RoofCtx): void {
  const t = tower(c.town, c.cell, c.level);
  const k = lookFor(t.design!, c.cell, c.level);
  w.surface(Mat.bitumen, 0x54575a, { wear: 0.7 }).slab(plan(c.town, c.cell, c.level), c.y);
  if (c.reserved || c.headroom < 5) return;
  const { hx, hz } = centreFrame(w, c.foot, c.y, c.crnd(53) < 0.5 ? 0 : 1);
  const [x, z] = [hx - 0.75, hz - 0.75];
  if (x < 0.9 || z < 0.9) return;
  if (t.floors >= 4 && leads(c)) {
    const h = penthouse(w, c, k, Math.min(x, 1.9), Math.min(z, 1.7), t.floors);
    if (t.floors >= 8) mast(w, -Math.min(x, 1.9) * 0.45, h, 0, t.floors >= 14 ? 11 : 6.5, c.crnd(56));
  } else if (t.floors >= 10 && c.crnd(50) < 0.4 && c.edges.every((e) => e !== 'abuts')) helipad(w, k, Math.min(hx, hz) - 0.2);
  else plant(w, c, x, z);
}

/** One cell of every joined roof carries the lift tower. */
function leads(c: RoofCtx): boolean {
  const mine = hash(c.cell, 72);
  return c.edges.every((e, k) => e !== 'joined' || !isSpire(c.town, c.town.neighbor(c.cell, k), c.level) || hash(c.town.neighbor(c.cell, k), 72) < mine);
}

/** Lift machinery and stairs: a concrete block with louvres, a door and a ladder. Returns its height. */
function penthouse(w: MeshWriter, c: RoofCtx, k: Look, x: number, z: number, floors: number): number {
  const h = floors >= 9 ? 4.6 : 2.9;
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
  w.prop('wall_lamp_bulkhead', 0, 2.35, x, { glow: 1, seed: c.rnd(8) });
  if (c.crnd(57) < 0.5) w.light('point', 0, 2.3, x + 0.3, { color: COOL, power: 60 });
  w.pop();
  w.decal('leak', -x + 0.2, h * 0.1, x - 0.2, h - 0.35, z + 0.005, { seed: c.crnd(58) });
  w.stream('detail').run('duct_rect', [[x + 0.45, 0.35, -z + 0.4], [x + 0.45, 0.35, z + 0.5], [-x * 0.2, 0.35, z + 0.5]], { wear: 0.6 });
  w.prop('ac_condenser', x * 0.45, h, z * 0.1, { seed: c.rnd(9), wear: 0.6 });
  return h;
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

/** Red obstruction light. */
function beacon(w: MeshWriter, x: number, y: number, z: number): void {
  lit(w, BEACON, 0.75).cylinder(x, y, z, y + 0.2, 0.075, 0.06, 8, 'top');
  w.light('point', x, y + 0.1, z, { color: BEACON, power: 28, w: 0.15, range: 9 });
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
