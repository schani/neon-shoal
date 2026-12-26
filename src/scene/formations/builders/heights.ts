import { Mat, screenLight, screenSeed } from '../../../engine';
import { FLOOR_H, levelBase, levelTop } from '../../../model';
import { edgeOut } from '../../architecture/parts/common/frames';
import { downlight, HALOGEN, LED, nits, SODIUM } from '../../architecture/parts/common/lamps';
import { FILMS } from '../../architecture/uniques';
import { cabin, floodlight, poleProjector, projector } from '../kit/cabin';
import { bar, lathe, stain, type V3 } from '../kit/shapes';
import { drum, gallery, latticeMast, OBSTRUCTION, obstructionLight, panels, stay } from '../kit/steel';
import { corners, openPoints, Region } from '../region';
import type { Builder, Stage } from '../stage';

/** Height of the lamp room's tower. */
const BEACON_Y = 6.2;
/** The light of a giant projection. */
const GIANT = 0xd565c6;
const GIANT_H = 30;
/** Metres from there to the roofs that light it. */
const THROW = 24;
const CABINS = [0x7d8478, 0x8a7a62, 0x66737a, 0x8c8a80] as const;

/** The tallest roof carries a broadcast mast; one in town, near enough to the streets, has a filmed giant to itself. */
export const crown: Builder = (s) => {
  const { w, formation: f } = s;
  const region = new Region(s.town.grid, f.cells);
  const y = levelTop(f.level);
  const pad = s.shared('skyport');
  const lamp = s.shared('relay');
  const points = openPoints(region);
  // The pad needs the air, so the mast steps aside; a lamp tower stands beside it.
  const from = pad ?? lamp;
  const spot = (from && points.filter((p) => p.clear > 1.3).sort((a, b) => Math.hypot(b.x - from.x, b.z - from.z) - Math.hypot(a.x - from.x, a.z - from.z))[0]) || points[0]!;
  const seed = s.rnd(spot.cell, 5);
  const filmed = s.lowest('crown', (o) => s.rnd(o.cells[0]!, 90) < 0.6) === f;
  const wide = Math.min(2, spot.clear * 0.7);
  // A hut at the foot, for the transmitter or the projectionist.
  const side = points.filter((q) => Math.hypot(q.x - spot.x, q.z - spot.z) > wide * 0.5 + 2.1 && q.clear > 1.5 && (!pad || Math.hypot(q.x - pad.x, q.z - pad.z) > 6) && (!lamp || Math.hypot(q.x - lamp.x, q.z - lamp.z) > 3))[0];
  if (side) {
    const face = Math.atan2(spot.x - side.x, spot.z - side.z);
    s.beat(0.3, side.x, y, side.z);
    w.frame(side.x, y, side.z, Math.cos(face), -Math.sin(face));
    cabin(s, { sx: 3, sz: 2.1, paint: CABINS[Math.floor(seed * 4)]!, seed });
    w.prop('fire_extinguisher', -1.1, 0, 1.4, { wear: 0.6 }).prop('tool_chest', 0.1, 0, 1.45, { yaw: 0.4, wear: 0.7 });
  }
  if (filmed) return giant(s, spot.x, y, spot.z);

  const high = Math.min(19, 11 + f.level * 0.4) * (from ? 0.8 : 1);
  const turn = seed * 1.5;
  w.frame(spot.x, y, spot.z, Math.cos(turn), Math.sin(turn));

  s.beat(0.05, spot.x, y, spot.z);
  w.stream('core').surface(Mat.castConcrete, 0xb0aca2, { wear: 0.8 });
  const p = wide / 2;
  for (const [a, b] of [[-p, -p], [p, -p], [p, p], [-p, p]] as const) w.bevelBox(a - 0.32, 0, b - 0.32, a + 0.32, 0.42, b + 0.32, 0.04);
  w.push().translate(0, 0.42, 0);
  s.beat(0.15, spot.x, y, spot.z);
  latticeMast(w, { high, wide, top: 0.42 });
  s.beat(0.4, spot.x, y + high * 0.45, spot.z);
  gallery(w, high * 0.46, wide * 0.42 + 0.75, wide * 0.36);
  drum(w, 0.7, high * 0.46 + 1.1, 0.75, 0.62, 0.7);
  drum(w, -0.75, high * 0.46 + 1.2, -0.55, 0.46, 3.9, 0xa9a79c);
  drum(w, wide * 0.5, high * 0.27, -0.1, 0.8, 1.7);
  s.beat(0.6, spot.x, y + high * 0.7, spot.z);
  panels(w, high * 0.7, 0.62);
  w.stream('core').surface(Mat.galvanised, 0xb8b6ae, { wear: 0.7 }).cylinder(0, high - 0.1, 0, high + 2.6, 0.055, 0.025, 8, 'top');
  w.stream('detail');
  for (let i = 0; i < 4; i++) for (const e of [-1, 1]) bar(w, [0, high + 0.5 + i * 0.5, 0], [e * 0.55 * Math.cos(i * 1.57), high + 0.5 + i * 0.5, e * 0.55 * Math.sin(i * 1.57)], 0.025);
  obstructionLight(s, 0, high + 2.6, 0, true, 3);
  const r = wide * 0.5 * 0.62;
  for (const [a, b] of [[r + 0.55, r + 0.55], [-r - 0.55, -r - 0.55]] as const) obstructionLight(s, a, high * 0.46 + 1.05, b, false, 1.3);
  w.pop();

  // Stays to the corners of the roof.
  const top = high * 0.72 + 0.42;
  const feet = points.filter((q) => q.clear < 1.4 && q.clear > 0.35 && Math.hypot(q.x - spot.x, q.z - spot.z) > 3).sort((a, b) => Math.hypot(b.x - spot.x, b.z - spot.z) - Math.hypot(a.x - spot.x, a.z - spot.z));
  const used: number[] = [];
  w.frame(0, 0, 0);
  for (const q of feet) {
    const a = Math.atan2(q.z - spot.z, q.x - spot.x);
    if (used.length > 3 || used.some((u) => Math.abs(Math.atan2(Math.sin(a - u), Math.cos(a - u))) < 1.1)) continue;
    if (pad && Math.hypot(q.x - pad.x, q.z - pad.z) < 5.5) continue;
    used.push(a);
    stay(w, [spot.x, y + top, spot.z], [q.x, y + 0.1, q.z]);
  }

  // Cables from the hut, floods washing the steel from below.
  if (side) {
    const face = Math.atan2(spot.x - side.x, spot.z - side.z);
    w.frame(side.x, y, side.z, Math.cos(face), -Math.sin(face));
    w.stream('detail').surface(Mat.galvanised, 0xa9a79f, { wear: 0.8 });
    const d = Math.hypot(spot.x - side.x, spot.z - side.z);
    for (const e of [-0.16, 0.16]) bar(w, [-0.9 + e, 2.9, 1], [-0.9 + e, 2.9, d - wide * 0.4], 0.03, 0.06);
    for (let z = 1.1; z < d - wide * 0.4; z += 0.45) bar(w, [-1.06, 2.9, z], [-0.74, 2.9, z], 0.03);
    w.surface(Mat.rubber, 0x1d1d1c);
    for (const e of [-0.08, 0, 0.08]) w.tube([[-0.9 + e, 2.95, 0.9], [-0.9 + e, 2.95, d - wide * 0.4]], 0.022, 5);
  }
  w.frame(spot.x, y, spot.z, Math.cos(turn), Math.sin(turn));
  const back = p + 1.5;
  floodlight(s, -back * 0.75, 0, back * 0.75, 2.36, 1.02, SODIUM, 5200, 0.5);
  floodlight(s, back * 0.8, 0, -back * 0.65, -0.86, 1.12, SODIUM, 3600, 0.46);
  stain(w, 'puddle', 0, 0.4, 3.4, 2.6, 0.01, { seed });
  w.frame(0, 0, 0);
};

/** A filmed person over the roofs, turned to where the view is widest. */
function giant(s: Stage, x: number, y: number, z: number): void {
  const { w, formation: f } = s;
  const { grid } = s.town;
  const roofs = (a: number) =>
    [8, 16, 26, 40, 60].reduce((sum, d) => {
      const c = grid.cellAt(x + Math.sin(a) * d, z + Math.cos(a) * d);
      return sum + Math.max(0, c >= 0 ? s.town.top(c) : 0) / Math.sqrt(d);
    }, 0);
  const yaw = Array.from({ length: 12 }, (_, i) => (i / 12) * Math.PI * 2).reduce((a, b) => (roofs(b) < roofs(a) ? b : a));
  const lenses: V3[] = [];
  // Projectors on poles, on roofs below that lie to different sides.
  const sites = Array.from({ length: grid.cellCount }, (_, c) => {
    const [cx, cz] = [grid.centers[c * 2]!, grid.centers[c * 2 + 1]!];
    return { c, x: cx, z: cz, far: Math.hypot(cx - x, cz - z), face: Math.atan2(x - cx, z - cz) };
  })
    .filter((q) => q.far > 7 && q.far < THROW && s.town.top(q.c) >= 0)
    .map((q) => ({ ...q, roof: levelTop(s.town.top(q.c)) }))
    .filter((q) => q.roof < y - 3 && q.roof > y - 24)
    .sort((a, b) => Math.abs(a.far - 13) - Math.abs(b.far - 13) + s.rnd(a.c, 90) * 5 - s.rnd(b.c, 90) * 5);
  const taken: number[] = [];
  for (const q of sites) {
    if (taken.length > 2) break;
    if (taken.some((t) => Math.cos(t - q.face) > 0.2)) continue;
    taken.push(q.face);
    const lens = q.roof + 3.1;
    s.beat(0.2 + taken.length * 0.15, q.x, q.roof, q.z);
    w.frame(q.x, q.roof, q.z, Math.cos(q.face), -Math.sin(q.face));
    poleProjector(s, 3.1, Math.atan2(y + GIANT_H * 0.5 - lens, q.far), GIANT, 1400);
    lenses.push([q.x, lens, q.z]);
  }
  for (let e = -1; lenses.length < 2; e += 2) {
    const [px, pz] = [x + Math.cos(yaw) * e * 1.6, z - Math.sin(yaw) * e * 1.6];
    w.frame(px, y, pz, Math.cos(yaw), -Math.sin(yaw));
    projector(s, 0, 0, 1.25, GIANT, 1400, s.rnd(f.cells[0]!, 91 + e));
    lenses.push([px, y + 1.4, pz]);
  }
  w.frame(0, 0, 0);
  s.lives.push({ kind: 'figure', x, y, z, yaw, height: GIANT_H, hue: GIANT, lenses });
}

/** Aeronautical beacon on a lattice tower, its keeper's hut beside it. */
export const relay: Builder = (s) => {
  const { w, formation: f } = s;
  const c = f.cells[0]!;
  const y = levelTop(f.level);
  const seed = s.rnd(c, 7);
  const foot = corners(s.town.grid, c);
  const l = edgeOut(w, foot, 0, y);
  const [ax, , az] = w.point(1, 0, 0);
  const [bx, , bz] = w.point(0, 0, 0);
  const [ux, uz] = [ax - bx, az - bz];
  s.beat(0.05, f.x, y, f.z);
  w.frame(f.x, y, f.z, ux, uz);
  w.stream('core').surface(Mat.castConcrete, 0xb0aca2, { wear: 0.8 }).bevelBox(-0.95, 0, -0.95, 0.95, 0.24, 0.95, 0.04);
  w.push().translate(0, 0.24, 0);
  const deck = BEACON_Y - 1.5;
  s.beat(0.15, f.x, y, f.z);
  latticeMast(w, { high: deck, wide: 1.5, top: 1 });
  s.beat(0.35, f.x, y + deck, f.z);
  gallery(w, deck, 1.1, 0.3);
  // The lamp: a drum of glass on a gearbox under a sheet-metal hat.
  s.beat(0.5, f.x, y + deck, f.z);
  w.translate(0, deck, 0);
  w.stream('core').surface(Mat.chippedPaint, 0x8c8a7e, { wear: 0.8 });
  lathe(w, 0, 0, 0, [[0.42, 0], [0.42, 0.12], [0.3, 0.2], [0.26, 0.62], [0.36, 0.7], [0.5, 0.74], [0.5, 0.86]], 18);
  w.surface(Mat.neon, 0xffdca6, { glow: 0.62 });
  lathe(w, 0, 0, 0, [[0.4, 0.9], [0.44, 1.0], [0.4, 1.06], [0.46, 1.16], [0.41, 1.22], [0.47, 1.34], [0.41, 1.46], [0.46, 1.52], [0.4, 1.62], [0.44, 1.68], [0.4, 1.78]], 20);
  w.stream('detail').surface(Mat.darkMetal, 0x3d3d3a, { wear: 0.8 });
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    bar(w, [Math.cos(a) * 0.52, 0.8, Math.sin(a) * 0.52], [Math.cos(a) * 0.52, 1.86, Math.sin(a) * 0.52], 0.03);
  }
  w.stream('core').surface(Mat.galvanised, 0x9d9a90, { wear: 0.9 });
  lathe(w, 0, 0, 0, [[0.6, 1.8], [0.62, 1.86], [0.5, 1.98], [0.24, 2.16], [0.1, 2.2], [0.1, 2.34], [0.16, 2.38], [0.02, 2.46]], 18);
  if (!s.shared('crown')) {
    w.stream('detail').cylinder(0, 2.4, 0, 3.7, 0.025, 0.014, 6, 'top');
    obstructionLight(s, 0.98, 1.08, 0.98, true, 2.4);
  }
  // The lit lens spills over its own gallery.
  w.light('point', 0, 1.35, 0, { color: 0xffdca6, power: 420, w: 0.9 });
  w.pop();
  s.lives.push({ kind: 'beam', x: f.x, y: y + 0.24 + deck + 1.34, z: f.z, color: 0xffe2b4, length: 95 });

  // Hut, tank and clutter on what is left of the roof.
  const room = l / 2 - 1.2;
  s.beat(0.3, f.x, y, f.z);
  w.frame(f.x, y, f.z, ux, uz);
  if (!s.shared('crown') && !s.shared('skyport')) {
    w.push().translate(-room * 0.62, 0, -room * 0.62);
    drum(w, 0.4, 3.35, 0.2, 0.38, 2.4);
    w.stream('detail').surface(Mat.galvanised, 0x9a988f, { wear: 0.8 }).cylinder(0.24, 2.6, 0.62, 3.7, 0.04, 0.04, 7, 'top');
    cabin(s, { sx: 2.3, sz: 1.7, high: 2.3, paint: CABINS[Math.floor(seed * 4)]!, seed });
    w.pop();
    w.prop('generator', room * 0.75, 0, -room * 0.55, { yaw: 1.2, wear: 0.7 }).prop('jerrycan', room * 0.75, 0, -room * 0.05, { yaw: 0.6 }).prop('gas_bottle', room * 0.95, 0, 0.35);
    w.prop('chair_plastic', -room * 0.3, 0, room * 0.75, { yaw: 2.6, wear: 0.8 });
  }
  floodlight(s, room * 0.75, 0, room * 0.75, -2.36, 0.85, HALOGEN, 1500, 0.6);
  stain(w, 'puddle', 0.8, 0.9, 2.2, 1.8, 0.01, { seed });
  w.frame(0, 0, 0);
};

/** Rooftop landing pad with its lookout cabin. */
export const skyport: Builder = (s) => {
  const { w, formation: f } = s;
  const { grid } = s.town;
  const y = levelTop(f.level);
  const v = grid.quads.subarray(f.cells[0]! * 4, f.cells[0]! * 4 + 4).find((q) => f.cells.every((c) => [0, 1, 2, 3].some((k) => grid.quads[c * 4 + k] === q)))!;
  const [x, z] = [grid.verts[v * 2]!, grid.verts[v * 2 + 1]!];
  const region = new Region(grid, f.cells);
  const room = Math.min(...f.cells.map((c) => region.clearance(c, x, z)));
  const r = Math.max(2.6, Math.min(4.1, room - 1));
  const lift = 0.7;
  // Approach from where the roofs around are lowest.
  let into = 0;
  let low = Infinity;
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * 6.28319;
    let h = 0;
    for (const d of [11, 17, 24]) {
      const c = grid.cellAt(x + Math.cos(a) * d, z + Math.sin(a) * d);
      if (c >= 0) h += Math.max(0, s.town.top(c));
    }
    if (h < low) [low, into] = [h, a];
  }
  const seed = s.rnd(f.cells[0]!, 3);
  w.frame(x, y, z, Math.cos(into), Math.sin(into));

  // Steel grillage on stub columns, a concrete-topped octagon on it.
  s.beat(0.05, x, y, z);
  w.stream('core').surface(Mat.chippedPaint, 0x6a6e68, { wear: 0.9 });
  for (const a of [-0.62, 0.62]) for (const b of [-0.62, 0.62]) {
    w.box(a * r - 0.09, 0, b * r - 0.09, a * r + 0.09, lift - 0.38, b * r + 0.09, 'tb');
    w.bevelBox(a * r - 0.2, 0, b * r - 0.2, a * r + 0.2, 0.05, b * r + 0.2, 0.01);
  }
  for (const a of [-0.62, 0, 0.62]) {
    const reach = r * (a ? 0.76 : 0.97);
    w.box(-reach, lift - 0.24, a * r - 0.08, reach, lift - 0.18, a * r + 0.08, '').box(-reach, lift - 0.42, a * r - 0.08, reach, lift - 0.38, a * r + 0.08, '').box(-reach, lift - 0.4, a * r - 0.012, reach, lift - 0.2, a * r + 0.012, 'tb');
  }
  s.beat(0.12, x, y + lift, z);
  const n = 8;
  const corner = (k: number, d: number): [number, number] => [Math.cos(((k + 0.5) / n) * 6.28319) * d, Math.sin(((k + 0.5) / n) * 6.28319) * d];
  const R = r / Math.cos(Math.PI / n);
  const ring = Array.from({ length: n }, (_, k) => corner(k, R));
  for (let k = 0; k < n; k++) {
    const [[ax, az], [bx, bz]] = [ring[k]!, ring[(k + 1) % n]!];
    w.stream('core').surface(Mat.chippedPaint, 0x9b8a45, { wear: 0.9 });
    w.quad([bx, lift - 0.18, bz], [ax, lift - 0.18, az], [ax, lift, az], [bx, lift, bz]);
    // Net of steel mesh leans out from the edge to catch what falls.
    const [[cx, cz], [dx, dz]] = [corner(k, R + 1.05), corner(k + 1, R + 1.05)];
    w.stream('detail').surface(Mat.galvanised, 0x9a988f, { wear: 0.8 });
    const [ny, fy] = [lift - 0.16, lift + 0.04];
    bar(w, [cx, fy, cz], [dx, fy, dz], 0.045);
    bar(w, [ax, ny, az], [cx, fy, cz], 0.045);
    const m = 9;
    for (let i = 1; i < m; i++) {
      const t = i / m;
      w.tube([[ax + (bx - ax) * t, ny, az + (bz - az) * t], [cx + (dx - cx) * t, fy, cz + (dz - cz) * t]], 0.006, 3);
    }
    for (const t of [0.2, 0.4, 0.6, 0.8]) w.tube([[ax + (cx - ax) * t, ny + (fy - ny) * t, az + (cz - az) * t], [bx + (dx - bx) * t, ny + (fy - ny) * t, bz + (dz - bz) * t]], 0.006, 3);
  }
  w.stream('core').surface(Mat.concreteFloor, 0x767b74, { wear: 0.8 });
  const mid = w.vertex(0, lift, 0, 0, 1, 0, 0, 0);
  const top = ring.map(([px, pz]) => w.vertex(px, lift, pz, 0, 1, 0, px, pz));
  for (let k = 0; k < n; k++) w.tri(mid, top[(k + 1) % n]!, top[k]!);
  w.surface(Mat.darkMetal, 0x4a4a46, { wear: 0.8 });
  const under = w.vertex(0, lift - 0.18, 0, 0, -1, 0, 0, 0);
  const low8 = ring.map(([px, pz]) => w.vertex(px, lift - 0.18, pz, 0, -1, 0, px, pz));
  for (let k = 0; k < n; k++) w.tri(under, low8[k]!, low8[(k + 1) % n]!);

  // Paint, driven thin in the middle: touchdown ring, H, edge line; rubber, oil and rain over it.
  const YELLOW = 0xc9a02c;
  const WHITE = 0xcfccc0;
  const arc = (d: number, wide: number, tint: number, parts: number) => {
    for (let i = 0; i < parts; i++) {
      const a = ((i + 0.5) / parts) * Math.PI * 2;
      const len = 2 * d * Math.tan(Math.PI / parts) + 0.02;
      w.push().translate(Math.cos(a) * d, lift, Math.sin(a) * d).rotate('y', -a);
      stain(w, 'line', 0, 0, wide, len, 0, { tint, seed: (seed + i * 0.13) % 1, opacity: 0.85 });
      w.pop();
    }
  };
  arc(r * 0.68, 0.22, YELLOW, 26);
  const u = r * 0.34;
  for (const e of [-1, 1]) stain(w, 'line', 0, e * u * 0.72, u * 2, 0.24, lift, { tint: WHITE, seed: seed + e * 0.1, opacity: 0.9 });
  stain(w, 'line', 0, 0, 0.24, u * 1.44, lift, { tint: WHITE, seed, opacity: 0.9 });
  for (let k = 0; k < n; k++) {
    const [px, pz] = [Math.cos(((k + 1) / n) * 6.28319) * (r - 0.16), Math.sin(((k + 1) / n) * 6.28319) * (r - 0.16)];
    w.push().translate(px, lift, pz).rotate('y', -((k + 1) / n) * 6.28319);
    stain(w, 'line', 0, 0, 0.13, 2 * r * Math.tan(Math.PI / n) * 0.96, 0, { tint: WHITE, seed: k / n, opacity: 0.85 });
    w.pop();
  }
  stain(w, 'oil', 0.5, -0.3, 1.5, 1.2, lift + 0.002, { seed });
  stain(w, 'oil', -0.9, 0.8, 0.8, 0.7, lift + 0.002, { seed: 1 - seed });
  stain(w, 'puddle', r * 0.35, r * 0.3, 2.4, 1.7, lift, { seed });
  stain(w, 'crack', -r * 0.4, -r * 0.3, 1.8, 1.4, lift, { seed });

  // Green edge lights, one or two dead.
  s.beat(0.3, x, y + lift, z);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + 0.2;
    const d = r / Math.cos(((a / (Math.PI * 2)) * n - Math.floor((a / (Math.PI * 2)) * n) - 0.5) * ((Math.PI * 2) / n)) - 0.02;
    const [px, pz] = [Math.cos(a) * (d + 0.02), Math.sin(a) * (d + 0.02)];
    w.stream('detail').surface(Mat.galvanised, 0x9a988f, { wear: 0.8 }).cylinder(px, lift - 0.02, pz, lift + 0.05, 0.075, 0.065, 9, 'top');
    const dead = i === Math.floor(seed * 16);
    w.stream('core').surface(dead ? Mat.plastic : Mat.neon, dead ? 0x24402c : 0x5cff8c, { glow: dead ? 0 : 0.42 });
    lathe(w, px, lift + 0.05, pz, [[0.05, 0], [0.052, 0.05], [0.03, 0.085], [0.004, 0.09]], 8);
    if (!dead && i % 2 === 0) w.light('point', px, lift + 0.14, pz, { color: 0x5cff8c, power: 26, w: 0.1, range: 4 });
  }
  w.push().translate(0, lift, 0);
  s.spot('pad', 0, 0, 0, r, Math.PI / 2);
  w.pop();
  // Steps up on the lee side.
  w.stream('detail').surface(Mat.grate, 0x8b8a84, { wear: 0.8 });
  for (let i = 0; i < 3; i++) w.box(-r - 1 + i * 0.3, (i + 1) * 0.18 - 0.04, -0.6, -r - 0.68 + i * 0.3, (i + 1) * 0.18, 0.6, '');
  for (const e of [-0.62, 0.62]) {
    bar(w, [-r - 1.05, 0.02, e], [-r, lift - 0.06, e], 0.03, 0.18);
    w.tube([[-r - 1, 0.95, e], [-r + 0.02, lift + 0.95, e]], 0.022, 6);
    for (const [px, py] of [[-r - 1, 0], [-r, lift - 0.1]] as const) w.tube([[px, py, e], [px, py + 0.98, e]], 0.022, 6);
  }

  // Corners of the roof: lookout, fuel, windsock.
  const berths = f.cells
    .map((c) => {
      const far = [0, 1, 2, 3].find((k) => grid.quads[c * 4 + ((k + 2) & 3)] === v)!;
      const foot = region.inset(c, 1.45);
      const [px, pz] = [foot[far * 2]!, foot[far * 2 + 1]!];
      const a = Math.atan2(pz - z, px - x);
      return { c, px, pz, a, off: Math.cos(a - into), d: Math.hypot(px - x, pz - z) };
    })
    .filter((b) => b.off < 0.85)
    .sort((a, b) => b.d - a.d);
  for (const [i, b] of berths.slice(0, 4).entries()) {
    const back = Math.max(b.d, r + 1.7);
    const [px, pz] = [x + Math.cos(b.a) * back, z + Math.sin(b.a) * back];
    s.beat(0.4 + i * 0.12, px, y, pz);
    // z points at the pad.
    w.frame(px, y, pz, -Math.sin(b.a), Math.cos(b.a)).push();
    if (i === 0 && !s.shared('crown')) {
      w.translate(0, 0, -0.15);
      cabin(s, { sx: 2.9, sz: 1.9, paint: CABINS[Math.floor(seed * 4)]!, seed, lookout: true });
      floodlight(s, -1.1, 2.6, 0.6, 0.25, -0.38, LED, 3400, 0.7);
      floodlight(s, 1.1, 2.6, 0.6, -0.25, -0.4, LED, 2600, 0.7);
      w.stream('detail').surface(Mat.galvanised, 0x9a988f).cylinder(1.25, 2.6, -0.7, 4.4, 0.025, 0.02, 6, 'top');
      obstructionLight(s, 1.25, 4.4, -0.7, true, 1.8);
    } else if (i === 1) {
      fuelPoint(s, seed);
      if (s.shared('crown')) floodlight(s, 0.9, 0, 0.6, -0.3, 0.12, LED, 3000, 0.75);
    } else if (i === 2) windsock(s, seed);
    else if (i === 3 && b.d > r + 1.9) s.spot('stand', 0, 0, 0, 2.4, Math.PI / 2);
    w.pop();
  }
  w.frame(0, 0, 0);
};

/** Drums, pump, hose reel and what the regulations ask to stand beside them. */
function fuelPoint(s: Stage, seed: number): void {
  const { w } = s;
  w.stream('core').surface(Mat.diamondPlate, 0x9a9a96, { wear: 0.8 }).box(-1.15, 0, -0.55, 1.15, 0.05, 0.6, 'b');
  w.prop('barrel_steel', -0.85, 0.05, -0.15, { yaw: 1, wear: 0.7 }).prop('barrel_steel', -0.2, 0.05, -0.22, { yaw: 3, wear: 0.9, seed }).prop('barrel_plastic', -0.55, 0.05, 0.35, { yaw: 2, scale: 0.8 });
  // Hose reel on an A-frame.
  w.stream('detail').surface(Mat.chippedPaint, 0x9a4030, { wear: 0.8 });
  for (const e of [-0.24, 0.24]) {
    bar(w, [0.7 + e, 0.05, -0.22], [0.7 + e, 0.72, 0], 0.04);
    bar(w, [0.7 + e, 0.05, 0.22], [0.7 + e, 0.72, 0], 0.04);
  }
  w.push().translate(0.7, 0.72, 0).rotate('z', Math.PI / 2);
  for (const h of [-0.2, 0.17]) lathe(w, 0, h, 0, [[0.02, 0], [0.42, 0], [0.42, 0.03], [0.02, 0.03]], 18);
  w.surface(Mat.rubber, 0x232322, { wear: 0.6 });
  for (let i = 0; i < 4; i++) for (const r of [0.2, 0.265]) w.tube(Array.from({ length: 15 }, (_, k): V3 => [Math.cos((k / 14) * 6.2832) * r, -0.13 + i * 0.082, Math.sin((k / 14) * 6.2832) * r]), 0.033, 6);
  w.pop();
  w.tube([[0.62, 0.45, 0.02], [0.6, 0.12, 0.3], [0.45, 0.08, 0.75], [0.0, 0.035, 1.05], [-0.5, 0.035, 0.85], [-0.95, 0.035, 1.15]], 0.03, 6);
  w.surface(Mat.steel, 0xb9b7ae, { wear: 0.6 }).tube([[-0.95, 0.04, 1.15], [-1.2, 0.06, 1.28]], 0.035, 7);
  w.prop('fire_extinguisher', 1.4, 0, 0.1, { yaw: 0.2, wear: 0.6 }).prop('traffic_cone', 1.5, 0, 0.95, { wear: 0.8 }).prop('traffic_cone', -1.5, 0, 1.0, { yaw: 2, wear: 0.9 }).prop('hand_truck', -1.5, 0, -0.1, { yaw: 1.2, wear: 0.7 });
}

/** Faded cone of cloth on a pole, half filled by the wind. */
function windsock(s: Stage, seed: number): void {
  const { w } = s;
  w.stream('core').surface(Mat.castConcrete, 0xb0aca2, { wear: 0.8 }).bevelBox(-0.25, 0, -0.25, 0.25, 0.2, 0.25, 0.03);
  w.stream('detail').surface(Mat.chippedPaint, 0xb9b4a8, { wear: 0.8 }).cylinder(0, 0.2, 0, 4.3, 0.045, 0.032, 8, 'top');
  obstructionLight(s, 0, 4.3, 0, false, 1);
  w.push().translate(0, 4.05, 0).rotate('y', seed * 6);
  const hoop = 0.24;
  w.surface(Mat.galvanised, 0x9a988f).tube(Array.from({ length: 13 }, (_, i): V3 => [0.12, Math.cos((i / 12) * 6.2832) * hoop, Math.sin((i / 12) * 6.2832) * hoop]), 0.01, 4);
  bar(w, [0, 0, 0], [0.12, 0, 0], 0.02);
  w.stream('foliage');
  const p = (t: number): [number, number, number] => [0.12 + 1.35 * t - 0.25 * t * t, -0.95 * t * t, hoop * (1 - 0.42 * t)];
  for (let i = 0; i < 10; i++) {
    const [ax, ay, ra] = p(i / 10);
    const [bx, by, rb] = p((i + 1) / 10);
    w.surface(Mat.fabric, i % 4 < 2 ? 0xa8502c : 0xbdb6a6, { wear: 0.7 });
    for (let k = 0; k < 9; k++) {
      const [e, g] = [(k / 9) * 6.2832, ((k + 1) / 9) * 6.2832];
      const flat = 1 - 0.35 * (i / 10);
      w.quad([ax, ay + Math.cos(e) * ra, Math.sin(e) * ra * flat], [ax, ay + Math.cos(g) * ra, Math.sin(g) * ra * flat], [bx, by + Math.cos(g) * rb, Math.sin(g) * rb * flat], [bx, by + Math.cos(e) * rb, Math.sin(e) * rb * flat]);
    }
  }
  w.pop();
  w.prop('barrel_rusty', 0.7, 0, 0.3, { seed }).prop('rope_coil', -0.6, 0, 0.45, { yaw: 1 });
}

/** One wall of light down the side that has the most air before it. */
export const monolith: Builder = (s) => {
  const { w, formation: f } = s;
  const { grid } = s.town;
  const inside = new Set(f.cells);
  const top = levelTop(f.level);
  let best: readonly [number, number] | null = null;
  let score = -Infinity;
  for (const c of f.cells)
    for (let k = 0; k < 4; k++) {
      if (inside.has(s.town.neighbor(c, k))) continue;
      const l = edgeOut(w, corners(grid, c), k, 0);
      let air = 0;
      for (const d of [2, 7, 13, 20]) {
        const [x, , z] = w.point(l / 2, 0, d);
        const n = grid.cellAt(x, z);
        air += (f.level - Math.max(0, n >= 0 ? s.town.top(n) : 0)) / Math.sqrt(d);
      }
      air += l * 0.3;
      if (air > score) [best, score] = [[c, k], air];
    }
  if (!best) return;
  const [c, k] = best;
  const l = edgeOut(w, corners(grid, c), k, 0);
  const n = s.town.neighbor(c, k);
  const foot = Math.max(levelTop(Math.max(0, n >= 0 ? s.town.top(n) : 0)) + 3.1, levelTop(1) + 0.4);
  const [x0, x1, y1] = [0.75, l - 0.75, top - 0.5];
  if (y1 - foot < 3 || x1 - x0 < 1.5) return;
  const z = 0.95;
  s.beat(0.1, ...w.point(l / 2, foot, z));
  // Cabinets on a frame of channels, with a service gap behind.
  w.stream('core').surface(Mat.darkMetal, 0x3a3b3a, { wear: 0.7 });
  w.box(x0 - 0.1, foot - 0.1, z - 0.24, x1 + 0.1, y1 + 0.1, z, 'f');
  for (const [a, b, c2, d] of [[x0 - 0.1, foot - 0.1, x1 + 0.1, foot], [x0 - 0.1, y1, x1 + 0.1, y1 + 0.1], [x0 - 0.1, foot, x0, y1], [x1, foot, x1 + 0.1, y1]] as const) w.box(a, b, z - 0.02, c2, d, z + 0.05, 'k');
  w.surface(Mat.galvanised, 0x8f8d85, { wear: 0.8 });
  for (let y = foot + 0.5; y < y1; y += FLOOR_H / 2) {
    for (const x of [x0 + 0.1, (x0 + x1) / 2, x1 - 0.1]) bar(w, [x, y, -0.35], [x, y, z - 0.24], 0.06, 0.1);
    bar(w, [x0 - 0.1, y, z - 0.34], [x1 + 0.1, y, z - 0.34], 0.07, 0.12);
  }
  for (const x of [x0 - 0.16, x1 + 0.16]) bar(w, [x, foot - 0.4, z - 0.32], [x, y1 + 0.5, z - 0.32], 0.09, 0.09);
  // Few, large pictures: as tall as the wall allows.
  const wide = x1 - x0;
  const rows = Math.max(1, Math.round((y1 - foot) / (wide * 2.2)));
  const tall = (y1 - foot) / rows;
  for (let i = 0; i < rows; i++) {
    const y = foot + i * tall;
    const film = FILMS[(Math.floor(s.rnd(c, 73) * FILMS.length) + i * 17) % FILMS.length]!;
    w.stream('core').surface(Mat.screen, 0xffffff, { glow: 0.4, seed: screenSeed(film, s.rnd(c, i + 72)) }).rect(x0, y + 0.03, x1, y + tall - 0.03, z + 0.02, [0, 0, 1, 1]);
    w.light('rect', l / 2, y + tall * 0.5, z + 0.1, { color: screenLight(film, Math.min(wide, tall)), power: nits(0.4) * 0.45, w: wide, h: tall - 0.06, shadow: 0.6 });
  }
  // Catwalks at foot and head, a ladder between them, feeds down the side.
  s.beat(0.3, ...w.point(l / 2, foot, z));
  for (const y of [foot - 0.55, y1 + 0.16]) {
    w.stream('core').surface(Mat.grate, 0x8b8a84, { wear: 0.8 }).box(x0 - 0.3, y - 0.05, -0.35, x1 + 0.3, y, z + 0.62, 'k');
    w.stream('detail').surface(Mat.galvanised, 0xa09e95, { wear: 0.8 });
    for (const h of [0.5, 1.02]) w.tube([[x0 - 0.3, y + h, -0.3], [x0 - 0.3, y + h, z + 0.6], [x1 + 0.3, y + h, z + 0.6], [x1 + 0.3, y + h, -0.3]], 0.018, 5);
    for (let i = 0; i <= 4; i++) w.tube([[x0 - 0.3 + ((wide + 0.6) * i) / 4, y, z + 0.6], [x0 - 0.3 + ((wide + 0.6) * i) / 4, y + 1.02, z + 0.6]], 0.018, 5);
    for (const x of [x0, x1]) bar(w, [x, y - 0.05, z + 0.5], [x, y - 0.75, -0.33], 0.06);
  }
  w.stream('detail').surface(Mat.galvanised, 0xa09e95, { wear: 0.8 });
  for (const e of [-0.2, 0.2]) bar(w, [x1 + 0.38, foot - 0.5, z - 0.3 + e], [x1 + 0.38, y1 + 1, z - 0.3 + e], 0.02, 0.05);
  for (let y = foot - 0.3; y < y1 + 0.9; y += 0.32) w.tube([[x1 + 0.38, y, z - 0.5], [x1 + 0.38, y, z - 0.1]], 0.011, 4);
  w.surface(Mat.rubber, 0x1d1d1c);
  for (let i = 0; i < 5; i++) w.tube([[x0 - 0.22 - i * 0.05, y1 + 0.3, -0.28], [x0 - 0.22 - i * 0.05, foot + i * 0.8, -0.28], [x0 + 0.1, foot + 0.2 + i * 0.8, z - 0.3]], 0.02, 4);
  w.prop('electric_cabinet_wide', l / 2, foot - 0.55, -0.05, { wear: 0.8 });
  for (const t of [0.2, 0.55, 0.8]) w.decal('leak', x0 + wide * t - 0.4, foot - 3.2, x0 + wide * t + 0.4, foot - 0.6, -0.35, { seed: t });
  w.frame(0, 0, 0);
};

/** Trussed footbridge between towers, services slung beneath. */
export const skybridge: Builder = (s) => {
  const { w, formation: f } = s;
  const { grid } = s.town;
  const y = levelBase(f.level);
  const inside = new Set(f.cells);
  const deep = 1.35;
  let first = true;
  f.cells.forEach((c, i) => {
    const foot = corners(grid, c);
    const seed = s.rnd(c, 2);
    s.beat(0.1 + (i % 12) * 0.06, grid.centers[c * 2]!, y, grid.centers[c * 2 + 1]!);
    for (let k = 0; k < 4; k++) {
      const n = s.town.neighbor(c, k);
      const l = edgeOut(w, foot, k, y);
      if (inside.has(n)) continue;
      const held = s.town.has(n, f.level) && s.town.has(n, f.level - 1);
      if (held) {
        let below = f.level - 1;
        while (below >= 0 && !s.town.has(c, below)) below--;
        // Struts spring from the tower's wall, unless people pass beneath.
        if (y - (below < 0 ? 0 : levelTop(below)) < 6) continue;
        w.stream('core').surface(Mat.chippedPaint, 0x6b706a, { wear: 0.9 });
        for (const x of [0.9, l - 0.9]) {
          bar(w, [x, -3.0, 0.34], [x, -0.1, -2.7], 0.2, 0.2);
          bar(w, [x, -1.4, 0.34], [x, -0.7, -2.1], 0.1, 0.1);
          w.bevelBox(x - 0.28, -3.4, 0.3, x + 0.28, -2.6, 0.38, 0.02);
        }
        bar(w, [0.9, -1.55, -1.3], [l - 0.9, -1.55, -1.3], 0.1);
        for (const e of [0.9, l - 0.9]) w.decal('rust', e - 0.2, -5, e + 0.2, -3.35, 0.35, { seed });
        continue;
      }
      if (s.town.has(n, f.level)) continue;
      // Riveted truss under every free side, gussets at its joints.
      const bays = Math.max(2, Math.round(l / 1.9));
      const z = -0.45;
      w.stream('core').surface(Mat.chippedPaint, 0x6b706a, { wear: 0.9 });
      bar(w, [0, -deep, z], [l, -deep, z], 0.16, 0.18);
      bar(w, [0, -0.08, z], [l, -0.08, z], 0.16, 0.16);
      for (let b = 0; b <= bays; b++) {
        const x = (l * b) / bays;
        bar(w, [x, -deep, z], [x, -0.05, z], 0.09, 0.09);
        if (b < bays) bar(w, [x, b & 1 ? -deep : -0.05, z], [x + l / bays, b & 1 ? -0.05 : -deep, z], 0.1, 0.07);
        w.stream('detail');
        for (const yy of [-deep, -0.1]) w.box(x - 0.24, yy - 0.17, z + 0.05, x + 0.24, yy + 0.17, z + 0.1, 'k');
        w.stream('core');
      }
      w.decal('rust', l * seed * 0.7, -deep - 0.08, l * seed * 0.7 + 0.4, -deep + 0.08, z + 0.08, { seed });
      if (k % 2 === 0) {
        // Pipes and a cable tray hang on the outside.
        w.run('pipe', [[0, -deep - 0.32, z + 0.05], [l, -deep - 0.32, z + 0.05]], { tint: 0x8a7a62, wear: 0.9, seed });
        w.stream('detail').surface(Mat.rubber, 0x1d1d1c);
        for (let q = 0; q < 3; q++) w.cable([0, -deep + 0.22 - q * 0.05, z + 0.14], [l, -deep + 0.22 - q * 0.05, z + 0.14], 0.1 + 0.12 * ((seed * (q + 3)) % 1), 0.014, 4);
        w.surface(Mat.galvanised, 0x9a988f, { wear: 0.8 });
        for (let x = 0.5; x < l; x += 1.6) w.box(x - 0.02, -deep - 0.4, z - 0.02, x + 0.02, -deep - 0.08, z + 0.12, '');
      } else {
        // Inspection gangway.
        w.surface(Mat.grate, 0x8b8a84, { wear: 0.8 }).box(0, -deep - 0.62, z + 0.12, l, -deep - 0.57, z + 0.82, '');
        w.stream('detail').surface(Mat.galvanised, 0xa09e95, { wear: 0.8 });
        for (const h of [0.0, 0.5]) w.tube([[0, -deep + h, z + 0.82], [l, -deep + h, z + 0.82]], 0.018, 5);
        for (let b = 0; b <= bays; b++) {
          const x = Math.min(l - 0.03, 0.03 + (l * b) / bays);
          w.tube([[x, -deep - 0.6, z + 0.82], [x, -deep + 0.5, z + 0.82]], 0.018, 5);
          bar(w, [x, -deep - 0.62, z + 0.8], [x, -deep, z + 0.05], 0.04);
        }
      }
      // Red to port, green to starboard, as over any fairway.
      if (first || i === f.cells.length - 1) {
        const color = k & 1 ? 0x3cff7a : OBSTRUCTION;
        w.stream('detail').surface(Mat.galvanised, 0x9a988f).box(l / 2 - 0.09, -deep - 0.28, z + 0.08, l / 2 + 0.09, -deep - 0.1, z + 0.2, 'k');
        w.stream('core').surface(Mat.neon, color, { glow: 0.5 });
        lathe(w, l / 2, -deep - 0.5, z + 0.16, [[0.03, 0], [0.08, 0.05], [0.085, 0.16], [0.06, 0.22]], 9);
        w.light('point', l / 2, -deep - 0.42, z + 0.3, { color, power: 70, w: 0.16 });
        s.glow(l / 2, -deep - 0.42, z + 0.2, color, 1, 0.6);
        first = false;
      }
    }
    // Bay lamps throw the light down in cones.
    w.frame(grid.centers[c * 2]!, y, grid.centers[c * 2 + 1]!);
    w.stream('core').surface(Mat.chippedPaint, 0x6b706a, { wear: 0.9 });
    for (const e of [-1.5, 0, 1.5]) bar(w, [-2.6, -0.16, e], [2.6, -0.16, e], 0.12, 0.22);
    w.prop('security_light', 0, -0.62, 0.05, { glow: 1, wear: 0.8 });
    downlight(w, 0, -0.72, 0.3, SODIUM, 1500, 0.95, { w: 0.35, shadow: 0.95 });
  });
  w.frame(0, 0, 0);
};
