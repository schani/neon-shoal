import { Mat, type MatId, type MeshWriter } from '../../../../engine';
import type { Cluster } from './clutter';
import { shade } from './colors';
import { at } from './frames';
import { facing, ring } from './gather';
import { downlight, TUNGSTEN } from './lamps';
import { block } from './shapes';
import { crabPot, float, net, rope } from './tackle';
import { pick } from './variety';

type Rnd = (i: number) => number;
type V3 = readonly [number, number, number];

/*
 * What a harbour keeps on a platform where nobody lives. The water is behind z = 0.
 */

/** Paint of machines and boxes that have stood in salt air for years. */
const PAINTS = [0x8a6f3a, 0x35566a, 0x7a3c2c, 0x4f6a5a] as const;
const LEGS = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;

/** Square lattice from a to b, `half` as wide at each end. */
function lattice(w: MeshWriter, a: V3, b: V3, ha: number, hb: number, bays: number): void {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const [dy, dz] = [(b[1] - a[1]) / l, (b[2] - a[2]) / l];
  /** Leg q of the lattice at t: across x, and square to both in the plane that it leans in. */
  const on = (t: number, [p, q]: readonly [number, number]): V3 => {
    const h = ha + (hb - ha) * t;
    return [a[0] + (b[0] - a[0]) * t + p * h, a[1] + (b[1] - a[1]) * t - q * h * dz, a[2] + (b[2] - a[2]) * t + q * h * dy];
  };
  for (const q of LEGS) w.tube([on(0, q), on(1, q)], 0.045, 4);
  LEGS.forEach((q, f) => {
    const r = LEGS[(f + 1) & 3]!;
    for (let i = 0; i < bays; i++) w.tube([on(i / bays, i % 2 ? r : q), on((i + 1) / bays, i % 2 ? q : r)], 0.022, 3);
  });
}

/** Pillar crane, its jib out over the water with a sling or an empty hook. */
export const crane: Cluster = {
  wide: 1.9,
  deep: 1.9,
  draw(w, r) {
    const paint = pick(PAINTS, r(0));
    const high = 2.7 + r(1) * 1.3;
    const [long, up] = [6.2 + r(2) * 2.2, 0.6 + r(3) * 0.35];
    w.stream('core').surface(Mat.concrete, 0x77756e, { wear: 0.9 });
    block(w, 0, 0, 0, 1.9, 0.42, 1.9, 0.04);
    w.push().translate(0.95, 0, 0.95);
    w.surface(Mat.chippedPaint, paint, { wear: 0.95 }).cylinder(0, 0.42, 0, 0.5, 0.62, 0.62, 14, 'top').cylinder(0, 0.5, 0, high, 0.36, 0.3, 14, 'none');
    w.surface(Mat.rust, 0x4c4038, { wear: 1 }).cylinder(0, high, 0, high + 0.16, 0.56, 0.56, 18, 'both');
    w.rotate('y', (r(4) - 0.5) * 1.5);
    const y = high + 0.16;
    w.surface(Mat.chippedPaint, paint, { wear: 0.95 });
    block(w, -0.62, y, -0.55, 0.62, y + 0.2, 1.5, 0.02);
    // The driver in front, the winch behind under a lower lid, ballast in slabs behind that.
    block(w, -0.56, y + 0.2, -0.1, 0.2, y + 1.6, 0.75, 0.05);
    block(w, -0.6, y + 0.2, 0.75, 0.6, y + 1.12, 1.4, 0.06);
    w.surface(Mat.concrete, 0x5c5f5d, { wear: 1 });
    for (const i of [0, 1, 2]) block(w, -0.6 + i * 0.03, y - 0.12 + i * 0.29, 1.42, 0.6 - i * 0.03, y + 0.15 + i * 0.29, 1.82, 0.03);
    w.surface(Mat.darkMetal, 0x14181a, { wear: 0.3 }).box(-0.48, y + 0.85, -0.115, 0.12, y + 1.45, -0.1, 'f').box(-0.575, y + 0.85, 0, -0.56, y + 1.45, 0.45, 'r').box(0.2, y + 0.85, 0, 0.215, y + 1.45, 0.45, 'l');
    w.stream('detail').surface(Mat.rust, 0x5d4a3e, { wear: 1 });
    for (const e of [-0.61, 0.6]) for (let i = 0; i < 5; i++) w.box(e, y + 0.45 + i * 0.1, 0.85, e + 0.01, y + 0.5 + i * 0.1, 1.28, '');
    // Rail round the platform beside the driver.
    w.surface(Mat.galvanised, 0x8d9294, { wear: 1 }).tube([[0.58, y + 0.2, -0.5], [0.58, y + 1.1, -0.5], [0.58, y + 1.1, 0.7]], 0.017, 5).tube([[0.58, y + 0.65, -0.5], [0.58, y + 0.65, 0.7]], 0.014, 5).tube([[0.58, y + 0.2, 0.1], [0.58, y + 1.1, 0.1]], 0.017, 5);
    const foot: V3 = [0, y + 0.35, -0.5];
    const tip: V3 = [0, y + 0.35 + Math.sin(up) * long, -0.5 - Math.cos(up) * long];
    w.stream('core').surface(Mat.chippedPaint, paint, { wear: 0.95 });
    lattice(w, foot, tip, 0.3, 0.12, 8);
    for (const e of [-0.3, 0.3]) w.box(e - 0.05, y + 0.02, -0.72, e + 0.05, y + 0.5, -0.3, 'b');
    const mast: V3 = [0, y + 2.5, 0.75];
    for (const e of [-0.5, 0.5]) w.tube([[e, y + 0.2, 0.4], mast, [e, y + 1.1, 1.3]], 0.045, 5);
    w.stream('detail').surface(Mat.rubber, 0x17191a, { wear: 0.5 });
    for (const e of [-0.1, 0.1]) w.tube([[e, mast[1], mast[2]], [e, tip[1], tip[2]]], 0.014, 4);
    const load = r(5) < 0.4;
    const hook = load ? 3.6 : 2.2 + r(6) * (tip[1] - 3.4);
    w.tube([tip, [0, hook + 0.5, tip[2]]], 0.013, 4);
    w.surface(Mat.rust, 0x5d4a3e, { wear: 1 }).box(-0.12, hook + 0.2, tip[2] - 0.09, 0.12, hook + 0.5, tip[2] + 0.09, '').tube([[0, hook + 0.2, tip[2]], [0, hook + 0.05, tip[2]], [0.09, hook - 0.05, tip[2]], [0.15, hook + 0.06, tip[2]]], 0.026, 6);
    if (load) {
      // Pallet left hanging out of reach.
      w.surface(Mat.fabric, 0x8d8068, { wear: 0.8 });
      for (const [p, q] of LEGS) w.tube([[0, hook, tip[2]], [p * 0.55, 2.25, tip[2] + q * 0.36]], 0.012, 4);
      w.prop('pallet', 0, 2.1, tip[2], { seed: r(7), wear: 0.9 });
      for (const [i, e] of [-0.3, 0.3].entries()) w.prop('crate_wood', e, 2.25, tip[2], { yaw: Math.PI / 2, seed: r(8 + i), wear: 0.9 });
    }
    w.pop();
    w.stream('detail').surface(Mat.rust, 0x6f5a4b, { wear: 0.9 });
    for (const e of [-0.2, 0.2]) w.tube([[0.95 + e, 0.42, 1.42], [0.95 + e, high, 1.36]], 0.018, 5);
    for (let h = 0.7; h < high; h += 0.32) w.tube([[0.75, h, 1.4], [1.15, h, 1.4]], 0.012, 4);
  },
};

/** Much netting in a small space, thrown over a rail: too dense to look through. */
function bunched(w: MeshWriter, x: number, y: number, z: number, wide: number, tint: number, seed: number): void {
  const n = Math.round(wide / 0.075);
  const at = (i: number, side: number, t: number): V3 => {
    const fold = Math.sin(i * 2.1 + seed * 9) * 0.045 + Math.sin(i * 0.9 + seed * 30) * 0.03;
    const drop = 1 + 0.32 * Math.sin(i * 0.47 + seed * 12 + side) + 0.08 * Math.sin(i * 1.7);
    return [x + (wide * i) / n + 0.03 * Math.sin(i * 1.3 + t * 3), y + 0.05 - drop * t, z + side * (0.045 + 0.07 * t) + fold * (0.4 + t)];
  };
  w.stream('foliage').surface(Mat.fabric, tint, { wear: 1, seed });
  for (const side of [-1, 1]) for (let i = 0; i < n; i++) for (const [t, u] of [[0, 0.5], [0.5, 1]] as const) w.quad(at(i, side, u), at(i + 1, side, u), at(i + 1, side, t), at(i, side, t));
  for (let i = 0; i < n; i++) w.quad(at(i, 1, 0), at(i + 1, 1, 0), at(i + 1, -1, 0), at(i, -1, 0));
}

/** Nets drying over two rails. */
export const nets: Cluster = {
  wide: 4,
  deep: 1.5,
  draw(w, r) {
    for (const [i, z] of [0.3, 1.15].entries()) {
      const [a, b] = [0.2 + r(i) * 0.3, 3.8 - r(2 + i) * 0.3];
      w.stream('detail').surface(Mat.timber, 0x6b5f4e, { wear: 1 });
      for (const x of [a, (a + b) / 2, b]) for (const e of [-1, 1]) w.tube([[x, 0, z + e * 0.24], [x, 1.72, z - e * 0.04]], 0.036, 5);
      w.tube([[a - 0.2, 1.66, z], [b + 0.2, 1.66, z]], 0.036, 5);
      const [c, d] = [a + 0.1, i ? b - 0.7 - r(4) : b - 0.1];
      bunched(w, c + r(12 + i) * 0.9, 1.7, z, 1.3 + r(14 + i) * 0.7, pick([0x6f9f88, 0x5f8d9c, 0xad8f58], r(16 + i)), r(18 + i));
      net(w, [c, 1.71, z + 0.05], [d, 1.71, z + 0.05], 1.35, r(5 + i));
      if (r(7 + i) < 0.7) net(w, [d, 1.71, z - 0.05], [c, 1.71, z - 0.05], 1, r(9 + i));
    }
    const heap = pick([0xa85a34, 0xb8b2a0, 0xa07a34], r(11));
    for (let i = 0; i < 5; i++) float(w, 3.2 + (i % 3) * 0.24, i > 2 ? 0.2 : 0, 0.65 + (i % 2) * 0.2, 0.12, i % 3 ? heap : 0xb8b2a0);
    facing(w, 'drop', 1.4, 1.75);
  },
};

/** The last catch on its pallets, some of it under a sheet. */
export const landed: Cluster = {
  wide: 3.6,
  deep: 1.15,
  draw(w, r) {
    const sheet = Math.floor(r(0) * 4);
    for (let i = 0; i < 3; i++) {
      const x = 0.62 + i * 1.2 + (r(1 + i) - 0.5) * 0.1;
      w.stream('detail').prop('pallet', x, 0, 0.55, { yaw: (r(4 + i) - 0.5) * 0.16, seed: r(4 + i), wear: 0.9 });
      const high = 1 + Math.floor(r(7 + i) * 3.2);
      if (i === sheet) {
        cover(w, x - 0.56, 0.12, x + 0.56, 0.96, 0.5 + high * 0.24, pick([0x3a5a78, 0x4f5a4a, 0x7a5a34], r(10)), r);
        continue;
      }
      const box = pick(['styrofoam_box', 'crate_plastic_yellow', 'container_plastic', 'crate_wood'] as const, r(11 + i));
      const [px, h] = box === 'crate_wood' ? [0, 0.35] : box === 'container_plastic' ? [0.27, 0.41] : box === 'styrofoam_box' ? [0.3, 0.31] : [0.28, 0.24];
      for (let l = 0; l < high; l++) for (const e of px ? [-px, px] : [0]) for (const z of [0.36, 0.76]) {
        const s = r(20 + i * 12 + l * 4 + (e > 0 ? 2 : 0) + (z > 0.5 ? 1 : 0));
        if (l === high - 1 && s < 0.3) continue;
        w.prop(box, x + e, 0.15 + l * h, z, { yaw: (box === 'container_plastic' ? Math.PI / 2 : 0) + (s - 0.5) * 0.12, seed: s, wear: 0.8 });
      }
    }
    facing(w, 'drop', 1.8, 1.45);
  },
};

/** Tarpaulin roped down over something square. */
function cover(w: MeshWriter, x0: number, z0: number, x1: number, z1: number, h: number, tint: number, r: Rnd): void {
  const n = 6;
  const [mx, mz] = [(x0 + x1) / 2, (z0 + z1) / 2];
  // Round the hem and back: shoulders above, folds below.
  const hem = Array.from({ length: n * 4 + 1 }, (_, i): V3 => {
    const [side, t] = [Math.floor(i / n) & 3, (i % n) / n];
    const [px, pz] = [[x0 + (x1 - x0) * t, z1], [x1, z1 + (z0 - z1) * t], [x1 + (x0 - x1) * t, z0], [x0, z0 + (z1 - z0) * t]][side] as [number, number];
    const out = 1.03 + 0.05 * Math.sin((i % (n * 4)) * 2.3);
    return [mx + (px - mx) * out, 0.1 + 0.12 * r(60 + (i % (n * 4))), mz + (pz - mz) * out];
  });
  const top = hem.map(([x, , z], i): V3 => [mx + (x - mx) * 0.93, h - 0.06 * r(90 + (i % (n * 4))), mz + (z - mz) * 0.9]);
  w.stream('foliage').surface(Mat.tarp, tint, { wear: 0.9 });
  for (let i = 0; i < n * 4; i++) {
    w.quad(hem[i]!, hem[i + 1]!, top[i + 1]!, top[i]!);
    w.quad(top[i]!, top[i + 1]!, [mx, h + 0.05, mz], [mx, h + 0.05, mz]);
  }
  w.stream('detail').surface(Mat.fabric, 0x9a917c, { wear: 0.8 });
  for (const t of [0.3, 0.7]) {
    const x = x0 + (x1 - x0) * t;
    w.tube([[x, 0.1, z1 + 0.09], [x, h - 0.03, mz + (z1 - mz) * 0.92], [x, h + 0.04, mz], [x, h - 0.03, mz + (z0 - mz) * 0.92], [x, 0.1, z0 - 0.09]], 0.012, 4);
  }
}

/** Hut of boards or tin where a watchman or a net-maker sits. */
export const hut: Cluster = {
  wide: 2.7,
  deep: 1.95,
  draw(w, r) {
    const [x0, z0, x1, z1, h] = [0.1, 0.05, 2.6, 1.75, 2.15 + r(0) * 0.25];
    const tin = r(1) < 0.5;
    const paint = pick(tin ? [0x6d7f7c, 0x7c5a48, 0x8a8676] : [0x6e6252, 0x4c5f63, 0x75604a], r(2));
    const [door, pane] = r(3) < 0.5 ? [0.35, 1.55] : [1.5, 0.35];
    w.stream('core').surface(Mat.concrete, 0x74726b, { wear: 0.9 }).box(x0 - 0.06, 0, z0 - 0.04, x1 + 0.06, 0.12, z1 + 0.06, 'b');
    const skin: [MatId, number] = tin ? [Mat.corrugated, paint] : [Mat.planks, paint];
    w.surface(...skin, { wear: 0.95 }).box(x0, 0.12, z0, x1, h, z1, 'tb');
    // The roof falls towards the water.
    w.surface(...skin, { wear: 0.95 });
    for (const x of [x0, x1]) w.quad([x, h, x === x0 ? z0 : z1], [x, h, x === x0 ? z1 : z0], [x, h + (x === x0 ? 0.42 : 0), x === x0 ? z1 : z0], [x, h + (x === x0 ? 0 : 0.42), x === x0 ? z0 : z1]);
    w.quad([x0, h, z1], [x1, h, z1], [x1, h + 0.42, z1], [x0, h + 0.42, z1]);
    const [a, b]: [V3, V3] = [[x0 - 0.15, h - 0.02, z0 - 0.2], [x1 + 0.15, h + 0.52, z1 + 0.25]];
    w.surface(Mat.corrugated, tin ? 0x7a6a5c : 0x5f6664, { wear: 1 });
    w.quad([a[0], b[1], b[2]], [b[0], b[1], b[2]], [b[0], a[1], a[2]], [a[0], a[1], a[2]]);
    w.quad([a[0], a[1] - 0.05, a[2]], [b[0], a[1] - 0.05, a[2]], [b[0], b[1] - 0.05, b[2]], [a[0], b[1] - 0.05, b[2]]);
    w.quad([a[0], b[1] - 0.05, b[2]], [b[0], b[1] - 0.05, b[2]], [b[0], b[1], b[2]], [a[0], b[1], b[2]]);
    w.stream('detail').surface(Mat.timber, 0x4d443a, { wear: 0.9 });
    for (const x of [x0, x1]) w.box(x - 0.05, 0.12, z1 - 0.03, x + 0.05, h + 0.38, z1 + 0.05, 'b');
    w.surface(Mat.planks, shade(paint, -0.35), { wear: 1 }).box(door, 0.12, z1, door + 0.8, 2.02, z1 + 0.035, 'kb');
    w.surface(Mat.rust, 0x4c3f37, { wear: 1 }).box(door + 0.66, 1.02, z1 + 0.035, door + 0.72, 1.16, z1 + 0.07, 'k');
    // Somebody is in, one time out of two.
    const lit = r(4) < 0.5;
    w.stream('core').surface(lit ? Mat.neon : Mat.darkMetal, lit ? TUNGSTEN : 0x1a2022, lit ? { glow: 0.34 } : { wear: 0.3 }).rect(pane, 1.1, pane + 0.72, 1.72, z1 + 0.012);
    w.stream('detail').surface(Mat.timber, 0x4d443a, { wear: 0.9 });
    for (const x of [pane - 0.03, pane + 0.34, pane + 0.7]) w.box(x, 1.07, z1, x + 0.05, 1.75, z1 + 0.045, 'k');
    for (const y of [1.05, 1.4, 1.72]) w.box(pane - 0.03, y, z1, pane + 0.75, y + 0.045, z1 + 0.05, 'k');
    if (lit) downlight(w, pane + 0.36, 1.5, z1 + 0.15, TUNGSTEN, 90, 1.2, { dir: [0, -0.7, 1], range: 6 });
    w.surface(Mat.rust, 0x5c4c42, { wear: 0.9 }).cylinder(x1 - 0.5, h, z0 + 0.5, h + 1.1, 0.07, 0.07, 8, 'none').cylinder(x1 - 0.5, h + 1.16, z0 + 0.5, h + 1.26, 0.14, 0.02, 8, 'both');
    if (lit) w.anchor('mist', x1 - 0.5, h + 1.25, z0 + 0.5, 0.5, 0xd8dcdc);
    if (r(5) < 0.6) w.prop('lifebuoy', pane + 0.36, 0.62, z1 + 0.03, { seed: r(6), wear: 0.7 });
    if (r(7) < 0.5) rope(w, [x0 + 0.1, 1.9, z1 + 0.06], [x0 + 0.2, 0.7, z1 + 0.08], 0);
    w.prop(r(8) < 0.5 ? 'barrel_plastic' : 'crate_wood', x1 - 0.3, 0, z1 + 0.42 - (r(8) < 0.5 ? 0.05 : 0), { yaw: r(9) * 0.4, seed: r(9), wear: 0.9 });
  },
};

/** Rowing boat hauled up for the winter: on trestles, or keel up. */
export const hauled: Cluster = {
  wide: 4.3,
  deep: 1.6,
  draw(w, r) {
    const over = r(0) < 0.5;
    const tint = pick([0xffffff, 0x8fa8b0, 0xb0806a, 0x7c8a78], r(1));
    w.stream('detail').surface(Mat.timber, 0x5c5045, { wear: 1 });
    for (const x of [1.1, 3.2]) {
      block(w, x - 0.08, 0.42, 0.1, x + 0.08, 0.56, 1.5, 0.01);
      for (const z of [0.3, 1.3]) for (const e of [-1, 1]) w.tube([[x + e * 0.22, 0, z + (z > 1 ? 0.08 : -0.08)], [x, 0.48, z]], 0.035, 4);
    }
    if (over) w.push().translate(2.15, 1.18, 0.8).rotate('x', Math.PI).prop('boat', 0, 0, 0, { yaw: Math.PI / 2, tint, seed: r(2), wear: 1 }).pop();
    else w.prop('boat', 2.15, 0.82, 0.8, { yaw: Math.PI / 2, tint, seed: r(2), wear: 1 });
    w.prop('bucket', 3.9, 0, 1.35, { yaw: r(3) * 6, seed: r(3), wear: 0.9 });
    if (r(4) < 0.6) w.prop('jerrycan', 0.35, 0, 1.2, { yaw: r(5) * 6, seed: r(5), wear: 0.8 });
    facing(w, 'drop', 2.3, 1.85);
  },
};

/** Steel box off a coaster, ten feet long. */
export const container: Cluster = {
  wide: 3.1,
  deep: 2.1,
  draw(w, r) {
    const paint = pick([0x7a3a2c, 0x2f4f6a, 0x4a5f52, 0x8a8a82, 0x8a6a34], r(0));
    const [x0, x1, z0, z1, h] = [0.05, 3.04, 0.05, 2.05, 2.3];
    w.stream('core').surface(Mat.container, paint, { wear: 0.95, seed: r(1) }).box(x0 + 0.04, 0.16, z0 + 0.04, x1 - 0.04, h - 0.1, z1 - 0.04, 'b');
    w.surface(Mat.chippedPaint, shade(paint, -0.2), { wear: 1 });
    for (const x of [x0, x1 - 0.12]) for (const z of [z0, z1 - 0.12]) w.box(x, 0, z, x + 0.12, h, z + 0.12, 'b');
    for (const z of [z0, z1 - 0.09]) for (const y of [0.06, h - 0.12]) w.box(x0 + 0.12, y, z, x1 - 0.12, y + 0.12, z + 0.09, 'lr');
    for (const x of [x0, x1 - 0.09]) for (const y of [0.06, h - 0.12]) w.box(x, y, z0 + 0.12, x + 0.09, y + 0.12, z1 - 0.12, 'kf');
    // Doors at one end, with their rods.
    const e = r(2) < 0.5 ? 0 : Math.PI;
    at(w, (x0 + x1) / 2, 0, (z0 + z1) / 2, Math.PI / 2 + e, () => {
      const z = (x1 - x0) / 2 + 0.01;
      w.surface(Mat.chippedPaint, paint, { wear: 1 });
      for (const x of [-0.46, 0.46]) w.box(x - 0.44, 0.2, z - 0.05, x + 0.44, h - 0.14, z, 'k');
      w.stream('detail').surface(Mat.galvanised, 0x8b8f8c, { wear: 1 });
      for (const x of [-0.72, -0.22, 0.22, 0.72]) w.tube([[x, 0.14, z + 0.03], [x, h - 0.12, z + 0.03]], 0.017, 5);
      for (const x of [-0.5, 0.45]) w.box(x - 0.24, 1.02, z + 0.02, x + 0.24, 1.07, z + 0.05, 'k');
    });
    for (let i = 0; i < 3; i++) w.decal('rust', x0 + 0.2 + r(3 + i) * 2, 0.2, x0 + 0.7 + r(3 + i) * 2, 1 + r(6 + i), z1 - 0.034, { seed: r(6 + i) });
    if (r(9) < 0.4) w.prop('pallet', 1.4 + r(10) * 0.4, h, 1, { yaw: r(10), seed: r(10), wear: 1 });
    ring(w, 'smokers', 1.5, 3, 0.7, 2, r(11));
  },
};

/** Channel buoys ashore for a coat of paint, their chain beside them. */
export const buoys: Cluster = {
  wide: 3.8,
  deep: 1.7,
  draw(w, r) {
    const tints = r(0) < 0.5 ? [0xffffff, 0x6fae8a] : [0x6fae8a, 0xc8b060];
    w.stream('detail').surface(Mat.timber, 0x5c5045, { wear: 1 });
    for (const x of [0.3, 0.95]) w.box(x - 0.09, 0, 0.15, x + 0.09, 0.14, 1.25, 'b');
    w.prop('buoy', 0.62, 0.55, 0.7, { yaw: r(1) * 6, tint: tints[0]!, seed: r(1), wear: 0.6 + r(2) * 0.4 });
    // The other lies on its side.
    w.push().translate(1.75, 0.5, 0.75).rotate('z', -Math.PI / 2).prop('buoy', 0, 0, 0, { yaw: r(3) * 6, tint: tints[1]!, seed: r(3), wear: 1 }).pop();
    w.surface(Mat.rust, 0x5a463a, { wear: 1 });
    for (let i = 0; i < 26; i++) {
      const a = i * 0.9 + r(4) * 6;
      const R = 0.5 - i * 0.012;
      const [x, y, z] = [1.6 + Math.cos(a) * R * 1.3, 0.05 + (i % 9) * 0.012 + Math.floor(i / 9) * 0.05, 1.35 + Math.sin(a) * R * 0.5];
      w.push().translate(x, y, z).rotate('y', a * 1.7).rotate('x', i % 2 ? 0.3 : 1.2);
      w.tube([[-0.09, 0, -0.05], [0.09, 0, -0.05], [0.13, 0, 0], [0.09, 0, 0.05], [-0.09, 0, 0.05], [-0.13, 0, 0], [-0.09, 0, -0.05]], 0.022, 4).pop();
    }
    w.prop('bucket', 3.55, 0, 1.5, { yaw: r(5) * 6, seed: r(5), wear: 1 });
    facing(w, 'drop', 3, 1.95);
  },
};

/** Breakwater armour that waits for the next typhoon. */
export const tetrapods: Cluster = {
  wide: 4.1,
  deep: 1.85,
  draw(w, r) {
    const n = 3;
    for (let i = 0; i < n; i++) {
      w.push().translate(0.8 + i * 1.25, 0.56, 0.92 + (r(i) - 0.5) * 0.1).rotate('y', r(3 + i) * 6.3);
      w.stream('core').surface(Mat.concrete, shade(0x86847c, (r(6 + i) - 0.5) * 0.25), { wear: 0.95, seed: r(6 + i) });
      const leg = () => w.cylinder(0, 0, 0, 0.92, 0.3, 0.2, 10, 'top');
      leg();
      for (let k = 0; k < 3; k++) w.push().rotate('y', (k * Math.PI * 2) / 3).rotate('x', 1.911), leg(), w.pop();
      w.pop();
    }
  },
};

/** Pots of steel rod, stacked for the season, with their lines and floats. */
export const crabPots: Cluster = {
  wide: 2.6,
  deep: 1.2,
  draw(w, r) {
    const rows = [3, 2 + Math.floor(r(0) * 2), 1];
    rows.forEach((n, l) => {
      for (let i = 0; i < n; i++) crabPot(w, 0.42 + l * 0.32 + i * 0.78 + (r(l * 4 + i) - 0.5) * 0.06, l * 0.355, 0.4 + (r(20 + l * 4 + i) - 0.5) * 0.08, (r(30 + l * 4 + i) - 0.5) * 0.14, r(l * 4 + i));
    });
    for (let i = 0; i < 4; i++) float(w, 0.3 + i * 0.27 + r(40 + i) * 0.08, 0, 0.88, 0.1 + 0.03 * r(41 + i), pick([0xa85a34, 0xb8b2a0, 0xa07a34, 0x3f5f78], r(42 + i)));
    w.prop('rope_coil', 2.1, 0, 0.88, { yaw: r(50) * 6, scale: 1.1, seed: r(50), wear: 0.8 });
    facing(w, 'drop', 1.2, 1.5);
  },
};

/** Squared timber on bearers, half of it under a sheet. */
export const timber: Cluster = {
  wide: 4.2,
  deep: 1.3,
  draw(w, r) {
    const rows = 3 + Math.floor(r(0) * 2);
    w.stream('core');
    for (let l = 0; l < rows; l++) {
      const y = 0.12 + l * 0.27;
      w.surface(Mat.timber, 0x4f463b, { wear: 1 });
      for (const x of [0.6, 2.1, 3.6]) w.box(x - 0.05, y - (l ? 0.05 : 0.12), 0.12, x + 0.05, y, 1.12, 'b');
      for (let i = 0; i < 4; i++) {
        const s = r(1 + l * 4 + i);
        if (l === rows - 1 && s < 0.35) continue;
        const [a, b] = [0.12 + s * 0.22, 4.08 - ((s * 7) % 1) * 0.25];
        w.surface(Mat.timber, shade(pick([0x8a7558, 0x776a58, 0x94846a], s), (s - 0.5) * 0.25), { wear: 0.7 + s * 0.3, seed: s }).box(a, y, 0.13 + i * 0.25, b, y + 0.21, 0.34 + i * 0.25, '');
      }
    }
    if (r(30) < 0.6) cover(w, r(31) < 0.5 ? 0.05 : 2.2, 0.08, r(31) < 0.5 ? 2 : 4.15, 1.18, rows * 0.27 + 0.2, pick([0x3f5a46, 0x3a5a78, 0x6a6458], r(32)), r);
  },
};

/** Hawsers in coils as thick as an arm, an anchor against its stock. */
export const hawsers: Cluster = {
  wide: 3.2,
  deep: 1.35,
  draw(w, r) {
    for (let i = 0; i < 2; i++) {
      const [x, R] = [0.62 + i * 1.2, 0.5 - i * 0.08];
      const n = 4 + Math.floor(r(i) * 3);
      w.stream('detail').surface(Mat.fabric, pick([0x8d8068, 0x6f6a5c, 0x3f5f78, 0xa39878], r(2 + i)), { wear: 0.9, seed: r(4 + i) });
      const path = Array.from({ length: n * 14 + 1 }, (_, j): V3 => {
        const a = (j / 14) * Math.PI * 2;
        return [x + Math.cos(a) * R * (1 + 0.02 * Math.sin(j)), 0.05 + (j / 14) * 0.092, 0.66 + Math.sin(a) * R];
      });
      w.tube([...path, [x + R + 0.15, 0.06, 0.8 + i * 0.1], [x + R + 0.35, 0.05, 1.1]], 0.048, 6);
    }
    const [x, z] = [2.65, 0.5];
    w.surface(Mat.rust, 0x54443a, { wear: 1 }).tube([[x, 0.06, z + 0.7], [x, 1.32, z - 0.28]], 0.055, 7);
    w.tube([[x - 0.62, 0.34, z + 0.86], [x - 0.42, 0.12, z + 0.8], [x, 0.03, z + 0.72], [x + 0.42, 0.12, z + 0.8], [x + 0.62, 0.34, z + 0.86]], 0.06, 7);
    for (const e of [-1, 1]) w.box(x + e * 0.62 - 0.11, 0.3, z + 0.78, x + e * 0.62 + 0.11, 0.52, z + 0.83, '');
    w.surface(Mat.timber, 0x574c40, { wear: 1 }).tube([[x - 0.55, 1.14, z - 0.16], [x + 0.55, 1.14, z - 0.16]], 0.06, 6);
  },
};
