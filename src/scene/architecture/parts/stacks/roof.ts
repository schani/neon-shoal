import { Mat, type MeshWriter } from '../../../../engine';
import type { RoofCtx } from '../../context';
import { centreFrame, cloth, edgeOut, FLUORESCENT, laundry, mixColor, parapet, roofSign, shack, shade, SODIUM, stairHead, wire } from '../common';
import { family, slabColor } from './family';

/** Another street on top: stair heads, tin shacks, tanks, a wood of aerials, washing. */
export function stacksRoof(w: MeshWriter, c: RoofCtx): void {
  const f = family(c);
  w.surface(Mat.bitumen, 0x8d8a82, { wear: 0.85 }).slab(c.foot, c.y);
  const height = 0.72 + 0.25 * (c.hue % 2);
  parapet(w, c, c.y, { height, thick: 0.16, mat: f.wall.mat, color: shade(f.wall.color, -0.08), cap: slabColor(c) });
  // Rain off the coping has streaked the parapet and the storey below it.
  for (let k = 0; k < 4; k++) {
    if (c.edges[k] !== 'open') continue;
    w.push();
    const l = edgeOut(w, c.foot, k, c.y);
    const at = c.frnd(k, 730) * l * 0.5;
    w.decal('leak', at, -0.9 - c.frnd(k, 731), at + l * 0.45, height, 0, { seed: c.frnd(k, 732) }).pop();
  }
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

  const plan = r(4);
  if (plan < 0.3) {
    stairHead(w, -ax + 1, -az + 1.15, 1.8, 2.2, 2.35, f.wall.mat, f.wall.color, f.paint, r(5) < 0.5 ? FLUORESCENT : SODIUM);
    if (r(6) < 0.6) w.prop('water_tank', -ax + 1, 2.47, -az + 1.05, { seed: r(7), wear: 0.7, yaw: r(8) * 6 });
    clutter(w, ax, az, r, 0.2);
  } else if (plan < 0.66) {
    const [sx, sz] = [Math.min(3.4, ax * 1.35), Math.min(2.5, az * 1.15)];
    shack(w, -ax + sx / 2 + 0.1, -az + sz / 2 + 0.15, sx, sz, 2.05 + r(9) * 0.3, mixColor(f.paint, 0x7f7c72, 0.5), (i) => r(200 + i));
    if (r(10) < 0.55 && ax > 1.9) w.prop('water_tank', ax - 0.75, 0, az - 0.75, { seed: r(7), wear: 0.7 });
    clutter(w, ax, az, r, sz - az + 0.4);
  } else if (plan < 0.84) {
    // Tanks on a slab carried by brick piers.
    w.stream('core').surface(Mat.brick, 0xffffff, { wear: 0.8 });
    for (const x of [-ax + 0.15, -ax + 2.15]) w.box(x, 0, -az + 0.1, x + 0.3, 0.7, -az + 1.6, 'b');
    w.surface(Mat.stainedConcrete, 0x8a867c, { wear: 0.9 }).box(-ax, 0.7, -az, -ax + 2.6, 0.84, -az + 1.7, '');
    for (const x of [-ax + 0.72, -ax + 1.95]) w.prop('water_tank', x, 0.84, -az + 0.85, { scale: 0.75, seed: r(x > -ax + 1 ? 7 : 11), wear: 0.7, yaw: x });
    clutter(w, ax, az, r, 0.1);
  } else clutter(w, ax, az, r, -az + 0.4);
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
