import { Mat, type MeshWriter } from '../../../../engine';
import type { RoofCtx } from '../../context';
import { centreFrame, cloth, edgeOut, FLUORESCENT, flue, laundry, mixColor, parapet, roofSign, shack, shade, SODIUM, stairHead, wire } from '../common';
import { type Block, blockOf } from './building';

/** What the edge of a roof is made of. */
const RIMS = ['coped', 'rail', 'breeze', 'screen', 'sheet', 'planted', 'eave'] as const;
/** What stands on it. */
const LOADS = ['stairs', 'shack', 'tanks', 'garden', 'tower', 'plant room'] as const;

/** Another street on top: stair heads, tin shacks, tanks, a wood of aerials, washing. */
export function stacksRoof(w: MeshWriter, c: RoofCtx): void {
  const f = blockOf(c);
  w.surface(Mat.bitumen, 0x8d8a82, { wear: 0.85 }).slab(c.foot, c.y);
  rim(w, c, f);
  if (c.reserved || c.headroom < 5) return;
  const r = (k: number) => c.crnd(700 + k);
  // The tall ones sell their skyline.
  if (c.under >= 3 && c.headroom > 12 && r(70) < 0.35) {
    const edge = [0, 1, 2, 3].map((k) => (k + Math.floor(r(71) * 4)) % 4).find((k) => c.edges[k] === 'open');
    if (edge !== undefined) {
      w.push();
      roofSign(w, c.foot, edge, c.y, 1.3 + r(72) * 0.7, r(73), r(74) < 0.5 ? c.swatch.neon : c.swatch.neon2);
      w.pop();
    }
  }
  const { hx, hz } = centreFrame(w, c.foot, c.y, Math.floor(r(0) * 4));
  const [ax, az] = [hx - 0.35, hz - 0.35];
  if (ax < 1.2 || az < 1.2) return;
  w.groundDecal('patch', -ax + r(1) * ax, -az + r(2) * az, -ax + r(1) * ax + 1.5, -az + r(2) * az + 1.1, 0, { seed: r(3), tint: 0x6a6a68, opacity: 0.7 });

  // Cells of one building share its stairs and its tanks.
  const load = LOADS[(c.building.family(LOADS.length) + Math.floor(r(4) * 2.2) * 3) % LOADS.length]!;
  if (load === 'stairs') {
    const [sx, sz, h] = [1.7 + 0.6 * r(12), Math.min(2.6, 1.9 + r(13)), 2.3 + 0.5 * r(14)];
    stairHead(w, -ax + sx / 2, -az + sz / 2, sx, sz, h, f.wall.mat, f.wall.color, f.paint, r(5) < 0.5 ? FLUORESCENT : SODIUM);
    if (r(6) < 0.6) w.prop('water_tank', -ax + sx / 2, h + 0.12, -az + sz / 2, { seed: r(7), wear: 0.7, yaw: r(8) * 6 });
    clutter(w, ax, az, r, sz - az + 0.3);
  } else if (load === 'shack') {
    const [sx, sz] = [Math.min(3.8, ax * (1.1 + 0.6 * r(12))), Math.min(2.6, az * (0.9 + 0.4 * r(13)))];
    shack(w, -ax + sx / 2 + 0.1, -az + sz / 2 + 0.15, sx, sz, 2.05 + r(9) * 0.5, mixColor(f.paint, 0x7f7c72, 0.5), (i) => r(200 + i));
    if (r(10) < 0.55 && ax > 1.9) w.prop('water_tank', ax - 0.75, 0, az - 0.75, { seed: r(7), wear: 0.7 });
    clutter(w, ax, az, r, sz - az + 0.4);
  } else if (load === 'tanks') {
    // On a slab carried by brick piers.
    const high = 0.7 + 1.5 * r(12);
    const two = ax > 1.35;
    const x1 = -ax + (two ? 2.6 : 1.5);
    w.stream('core').surface(Mat.brick, 0xffffff, { wear: 0.8 });
    for (const x of [-ax + 0.1, x1 - 0.4]) w.box(x, 0, -az + 0.1, x + 0.3, high, -az + 1.6, 'b');
    w.surface(Mat.stainedConcrete, 0x8a867c, { wear: 0.9 }).box(-ax, high, -az, x1, high + 0.14, -az + 1.7, '');
    for (const x of two ? [-ax + 0.68, -ax + 1.92] : [-ax + 0.75]) w.prop('water_tank', x, high + 0.14, -az + 0.85, { scale: 0.75, seed: r(x > -ax + 1 ? 7 : 11), wear: 0.7, yaw: x });
    clutter(w, ax, az, r, 0.1);
  } else if (load === 'garden') {
    // Pots, a sofa that was carried up once, a tarpaulin against the sun.
    const plants = ['potted_plant_tall', 'pachira', 'potted_plant_broad', 'shrub_dry', 'fern_large', 'planter_box_long'] as const;
    for (let i = 0; i < 6; i++) w.prop(plants[Math.floor(r(50 + i) * 6)]!, -ax + 0.3 + i * ((2 * ax - 0.6) / 5), 0, -az + 0.2 + r(56 + i) * 0.5, { yaw: r(62 + i) * 6, seed: r(56 + i) });
    w.prop('sofa', -ax + 1.2, 0, az - 0.6, { yaw: Math.PI, wear: 1 }).prop('table_bistro', -ax + 1.2, 0, az - 1.5, { yaw: r(12) });
    w.stream('detail').surface(Mat.timber, 0x6b5a44, { wear: 0.8 });
    const [p, q] = [-ax + 0.1, Math.min(ax - 0.1, -ax + 2.9)];
    for (const x of [p, q]) for (const [z, y] of [[az - 0.1, 2.05], [az - 2, 2.35]] as const) w.tube([[x, 0, z], [x, y, z]], 0.028, 4);
    w.stream('core').surface(Mat.tarp, [0x3d5468, 0x6b4a3a, 0x3f5f58][Math.floor(r(13) * 3)]!, { wear: 0.8 });
    w.quad([p, 2.05, az], [q, 2.05, az], [q, 2.35, az - 2.1], [p, 2.35, az - 2.1]).quad([q, 2.04, az], [p, 2.04, az], [p, 2.34, az - 2.1], [q, 2.34, az - 2.1]);
  } else if (load === 'tower') {
    if (ax > 1.45 && az > 1.45 && c.headroom > 9) w.prop('water_tank_wood', -ax + 1.35, 0, -az + 1.35, { seed: r(7), yaw: r(8) * 6, wear: 0.8 });
    else w.prop('water_tank', -ax + 0.75, 0, -az + 0.75, { seed: r(7), wear: 0.8 });
    clutter(w, ax, az, r, 0.3);
  } else {
    // Machines on sleepers with their duct.
    w.stream('detail').surface(Mat.timber, 0x4a4238, { wear: 0.9 });
    const n = Math.min(3, Math.floor((2 * ax) / 1.25));
    for (let i = 0; i < n; i++) w.prop('ac_condenser', -ax + 0.6 + i * 1.2, 0.08, -az + 0.65, { seed: r(60 + i), wear: 0.8 });
    for (const z of [-az + 0.3, -az + 0.95]) w.box(-ax, 0, z, -ax + n * 1.2, 0.08, z + 0.1, 'b');
    flue(w, ax - 0.4, -az + 0.4, 0, 1.6 + 1.6 * r(12), 0.4, 'cowl');
    clutter(w, ax, az, r, 0.3);
  }
}

/** The open edges of the roof, with whatever keeps people from falling off. */
function rim(w: MeshWriter, c: RoofCtx, f: Block): void {
  const kind = RIMS[c.building.family(RIMS.length)]!;
  const tone = shade(f.wall.color, -0.08);
  const u = f.rnd(90);
  const height = { coped: 0.68 + 0.4 * u, rail: 0.22, breeze: 0.34, screen: 1.45 + 0.5 * u, sheet: 0.3, planted: 0.62, eave: 0.24 }[kind];
  parapet(w, c, c.y, { height, thick: kind === 'eave' ? 0.12 : 0.16, mat: f.wall.mat, color: tone, cap: f.slab });
  for (let k = 0; k < 4; k++) {
    if (c.edges[k] !== 'open') continue;
    w.push();
    const l = edgeOut(w, c.foot, k, c.y);
    const r = (i: number) => c.frnd(k, 730 + i);
    // Rain off the coping has streaked what is below it.
    const at = r(0) * l * 0.5;
    if (kind !== 'eave') w.decal('leak', at, -0.9 - r(1), at + l * 0.45, height, 0, { seed: r(2) });
    const y = height + 0.1;
    if (kind === 'rail') {
      w.stream('detail').surface(Mat.rust, 0xffffff, { wear: 0.8 });
      const n = Math.max(2, Math.round(l / 1.5));
      for (let i = 0; i <= n; i++) w.tube([[0.1 + ((l - 0.2) * i) / n, y, -0.08], [0.1 + ((l - 0.2) * i) / n, 1.12, -0.08]], 0.02, 4);
      for (const h of [0.72, 1.12]) w.tube([[0.1, h, -0.08], [l - 0.1, h, -0.08]], 0.018, 4);
    } else if (kind === 'breeze') {
      // Pierced blocks under a second coping.
      w.stream('detail').surface(Mat.concrete, mixColor(tone, 0xb0a998, 0.3), { wear: 0.8 });
      const n = Math.round(l / 0.4);
      for (let i = 0; i <= n; i++) w.box((l * i) / n - 0.045, y, -0.13, (l * i) / n + 0.045, 1.02, -0.03, 'tb');
      w.box(0, 0.68, -0.13, l, 0.75, -0.03, 'lr').box(-0.02, 1.02, -0.16, l + 0.02, 1.12, 0.02, '');
    } else if (kind === 'sheet') {
      // Uneven sheets wired to posts.
      const n = Math.max(2, Math.round(l / 0.85));
      for (let i = 0; i < n; i++) {
        const top = 1 + 0.55 * r(10 + i);
        if (r(20 + i) < 0.12) continue;
        const [p, q] = [(l * i) / n, (l * (i + 1)) / n + 0.04];
        const z = -0.05 - 0.02 * (i % 2);
        w.stream('core').surface(r(30 + i) < 0.5 ? Mat.rustCorrugated : Mat.galvanised, 0xa7a294, { wear: 0.8 }).rect(p, y - 0.05, q, top, z).quad([q, y - 0.05, z - 0.01], [p, y - 0.05, z - 0.01], [p, top, z - 0.01], [q, top, z - 0.01]);
        w.stream('detail').surface(Mat.rust, 0xffffff).box(p + 0.02, y, -0.12, p + 0.06, 1.3, -0.08, 'b');
      }
    } else if (kind === 'planted') {
      for (let i = 0, x = 0.7; x < l - 0.5; i++, x += 0.7 + 0.8 * r(40 + i)) {
        const v = r(50 + i);
        if (v < 0.45) w.prop('ivy_hanging', x, height + 0.12, 0.09, { seed: v, scale: 0.6 + r(60 + i) });
        w.prop(v < 0.3 ? 'fern' : v < 0.6 ? 'potted_plant_broad' : v < 0.8 ? 'potted_plant_tall' : 'grass_tall', x, 0, -0.55, { yaw: v * 20, seed: v });
      }
    } else if (kind === 'eave') {
      const reach = 0.55 + 0.3 * u;
      w.stream('core').surface(Mat.stainedConcrete, f.slab, { wear: 0.9 });
      const [a, b] = [c.edges[(k + 1) % 4] === 'open' ? -0.3 : 0, c.edges[(k + 3) % 4] === 'open' ? l + 0.3 : l];
      w.box(a, -0.2, -0.1, b, -0.02 - 0.004 * k, reach, 'k');
    }
    w.pop();
  }
}

/** Whatever fits in front of `from`: aerials, washing, condensers, chairs. */
function clutter(w: MeshWriter, ax: number, az: number, r: (k: number) => number, from: number): void {
  const n = 1 + Math.floor(r(20) * 3);
  for (let i = 0; i < n; i++) w.prop('antenna_tv', (i % 2 ? -1 : 1) * (ax - r(21 + i) * 0.8), 0, i < 1 ? az - 0.1 : -az + 0.1 + r(24 + i), { yaw: r(27 + i) * 1.2, scale: 0.9 + r(30 + i) * 0.5, wear: 0.8 });
  if (r(33) < 0.5 && ax > 1.5) {
    const z = Math.min(az - 0.2, Math.max(from + 0.5, az * 0.45));
    w.stream('detail').surface(Mat.rust, 0xffffff, { wear: 0.8 });
    for (const x of [-ax + 0.2, ax - 0.2]) w.tube([[x, 0, z], [x, 1.95, z]], 0.022, 5);
    w.surface(Mat.galvanised, 0xffffff);
    for (const d of [0, 0.35]) wire(w, [-ax + 0.2, 1.9, z + d - 0.17], [ax - 0.2, 1.9, z + d - 0.17], 0.09, 0.005);
    laundry(w, -ax + 0.4, ax - 0.4, 1.86, z - 0.17, (i) => r(40 + i), 0.8);
  }
  if (r(34) < 0.4) w.prop('ac_condenser', ax - 0.7, 0, Math.max(from, 0) + 0.1, { seed: r(35), wear: 0.8, yaw: Math.PI });
  if (r(36) < 0.35) w.prop('chair_plastic', 0.2, 0, az - 0.5, { yaw: 3 + r(37), wear: 0.8 }).prop('cardboard_box', 0.9, 0, az - 0.45, { yaw: r(38) });
  if (r(39) < 0.3) {
    w.stream('core').surface(Mat.tarp, 0x3d5468, { wear: 0.8 });
    cloth(w, -ax + 0.1, -ax + 1.7, 0.75, 0.72, az - 0.02, { folds: 3, depth: 0.05 });
  }
}
