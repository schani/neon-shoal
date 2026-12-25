import { Mat, type MeshWriter } from '../../../../engine';
import { hash } from '../../../../model';
import { fills, infill, lines } from './fills';
import { body, cast, dark, metal, plane } from './look';
import { sweep } from './outline';
import { type Front, piers } from './shaft';
import { bar, boss, course, rib, shelf } from './solids';

/** Black curtain wall between stone piers. Rhythms: hairline mullions, steel rails, tall fins. */
export function glassWall(w: MeshWriter, f: Front): void {
  const { k, h, p, s, d } = f;
  const [deep, out] = [0.2, 0.1];
  body(w, k);
  const [x0, x1] = piers(w, f, out, deep, 0.24 + 0.3 * ((d.id * 0.37) % 1));
  const at = lines(x0, x1, 1.5 * d.bay, s.rhythm === 2 ? 1 : 0);
  const kinds = fills(f, at.length - 1);
  const foot = s.at === 0 && f.down ? 0.24 : 0;
  // Spandrel of the same black glass, then the panes.
  if (0.64 - foot > 0.05) w.surface(Mat.polishedStone, k.glass, { wear: 0.15 }).rect(x0, foot, x1, 0.64, -deep);
  kinds.forEach((kind, i) => infill(w, f, kind, at[i]!, 0.64, at[i + 1]!, h - 0.03, -deep, i));
  if (foot) {
    // Shadow gap where the rhythm changes.
    dark(w).rect(x0, 0, x1, foot, -deep - 0.12);
    metal(w, k);
    bar(w, x0, x1, foot - 0.05, foot, -deep - 0.12, 0.04, 0.008);
  }
  metal(w, k);
  if (s.rhythm === 1) {
    for (const [y, t] of [[0.6, 0.1], [h - 0.08, 0.08]] as const) bar(w, x0, x1, y, y + t, -deep, 0.09, 0.012);
    w.stream('detail');
    for (let i = 1; i < at.length - 1; i++) rib(w, at[i]! - 0.02, at[i]! + 0.02, 0.7, h - 0.08, -deep, -deep + 0.09, 0.006);
    w.stream('core');
  } else {
    at.slice(1, -1).forEach((x, i) => {
      const tall = s.rhythm === 2 && i % 2 === 0;
      rib(w, x - (tall ? 0.045 : 0.028), x + (tall ? 0.045 : 0.028), foot, h, -deep, tall ? 0.34 : 0.03, 0.01);
    });
    bar(w, x0, x1, 0.6, 0.66, -deep, -deep + 0.09, 0.008);
  }
  if (s.at === s.of - 1 || !f.up) {
    metal(w, k);
    course(w, p, h - 0.2, h, -deep, out + 0.12, { left: f.endL, right: f.endR });
  }
}

/** Bronze frame outside bronze glass, crossed over every two storeys. Rhythms: crosses, single diagonals, bare frame with sun blades. */
export function braceWall(w: MeshWriter, f: Front): void {
  const { k, h, p, s, d, c } = f;
  const deep = 0.42;
  body(w, k);
  const [x0, x1] = piers(w, f, 0.16, deep, 0.36);
  const at = lines(x0, x1, 1.32 * d.bay, s.rhythm === 1 ? 1 : 0);
  const kinds = fills(f, at.length - 1);
  // Bronze spandrel, pressed with a shallow panel per bay.
  plane(w, k).rect(x0, 0, x1, 0.78, -deep + 0.04);
  for (let i = 0; i < kinds.length; i++) {
    cast(w, k.plane, k.planeColor, hash(c.cell, c.level, i, 741), 0.24);
    boss(w, at[i]! + 0.1, 0.16, at[i + 1]! - 0.1, 0.66, -deep + 0.04, -deep + 0.075, 0.03);
  }
  shelf(w, x0, x1, 0.78, -deep, -deep + 0.04, true);
  kinds.forEach((kind, i) => infill(w, f, kind, at[i]!, 0.78, at[i + 1]!, h - 0.26, -deep, i));
  // I-section mullions.
  body(w, k);
  for (const x of at.slice(1, -1)) {
    w.box(x - 0.012, 0, -deep, x + 0.012, h - 0.26, -deep + 0.2, 'ktb');
    w.box(x - 0.055, 0, -deep + 0.2, x + 0.055, h - 0.26, -deep + 0.222, 'tb');
  }
  // Edge girder: flanges and a web with stiffeners.
  sweep(w, p, [[h - 0.3, -deep], [h - 0.3, 0.2], [h - 0.27, 0.2], [h - 0.27, 0.07], [h - 0.03, 0.07], [h - 0.03, 0.2], [h, 0.2], [h, -deep]], { left: f.endL, right: f.endR });
  w.stream('detail');
  for (const x of at) w.box(x - 0.01, h - 0.27, 0.07, x + 0.01, h - 0.03, 0.18, 'ktb');
  w.stream('core');
  const m = p.w / 2;
  const [a, b] = [0.2, p.w - 0.2];
  if (s.rhythm < 2 && p.w > 2.6) {
    const low = c.level % 2 === 1;
    const [y0, y1] = [low ? 0.12 : -0.02, low ? h : h - 0.14];
    if (s.rhythm === 0) for (const [q, r] of low ? [[a, m], [b, m]] : [[m, a], [m, b]]) member(w, f, q!, y0, r!, y1);
    else member(w, f, low ? a : m, y0, low ? m : b, y1);
    // Node plates where members meet.
    const nodes: readonly (readonly [number, number])[] = s.rhythm === 0 ? (low ? [[a, 0.1], [b, 0.1]] : [[m, 0], [a, h - 0.15], [b, h - 0.15]]) : low ? [[a, 0.1]] : [[m, 0], [b, h - 0.15]];
    for (const [x, y] of nodes) {
      const [r, z] = [0.34, 0.325];
      const oct = Array.from({ length: 8 }, (_, i) => [x + Math.cos((i + 0.5) * 0.785) * r, y + Math.sin((i + 0.5) * 0.785) * r, z] as const);
      for (let i = 0; i < 3; i++) w.quad(oct[i]!, oct[i + 1]!, oct[6 - i]!, oct[7 - i]!);
    }
  } else if (s.rhythm === 2) {
    // Sun blades on brackets.
    metal(w, k);
    for (const y of [h - 0.85, h - 0.6]) {
      w.quad([x0, y, -0.02], [x1, y, -0.02], [x1, y + 0.03, -0.3], [x0, y + 0.03, -0.3]).quad([x1, y - 0.02, -0.02], [x0, y - 0.02, -0.02], [x0, y + 0.01, -0.3], [x1, y + 0.01, -0.3]);
      w.rect(x0, y - 0.02, x1, y, -0.02);
    }
    w.stream('detail');
    for (const x of at) w.box(x - 0.01, h - 0.9, -deep, x + 0.01, h - 0.3, -0.03, 'ktb');
    w.stream('core');
  }
}

/** Box girder on the slant, standing in front of the frame. */
function member(w: MeshWriter, f: Front, xa: number, ya: number, xb: number, yb: number): void {
  const l = Math.hypot(xb - xa, yb - ya);
  const t = 0.13;
  // Level cuts at both ends, so that the storeys' halves meet.
  const s = (t * l) / Math.abs(yb - ya);
  const [z0, z1] = [0.18, 0.32];
  body(w, f.k);
  w.quad([xa - s, ya, z1], [xa + s, ya, z1], [xb + s, yb, z1], [xb - s, yb, z1]);
  w.quad([xa + s, ya, z0], [xa - s, ya, z0], [xb - s, yb, z0], [xb + s, yb, z0]);
  w.quad([xa - s, ya, z0], [xa - s, ya, z1], [xb - s, yb, z1], [xb - s, yb, z0]);
  w.quad([xa + s, ya, z1], [xa + s, ya, z0], [xb + s, yb, z0], [xb + s, yb, z1]);
}

/** Steel cabins plugged into a concrete core, some pulled out further, some gone. */
export function capsuleWall(w: MeshWriter, f: Front): void {
  const { k, h, s, d, c, t } = f;
  const { edge } = c.wall;
  const deep = 0.16;
  body(w, k);
  const [x0, x1] = piers(w, f, 0, deep, 0.2);
  plane(w, k).rect(x0, 0, x1, h, -deep);
  const door = c.door;
  const wide = s.rhythm === 2 ? 2.6 : 2.15 * (0.94 + 0.2 * (d.bay - 0.84));
  const n = Math.max(1, Math.floor((x1 - x0 + 0.3) / (wide + 0.12)));
  const gap = (x1 - x0 - n * wide) / (n + 1);
  // Cabins of alternate floors lean to alternate sides.
  const lean = s.rhythm === 1 ? Math.max(0, gap) * (c.level % 2 ? 0.8 : -0.8) : 0;
  const kinds = fills(f, n);
  for (let i = 0; i < n; i++) {
    const r = (j: number) => hash(c.cell * 4 + edge, c.level, i, 750 + j);
    const fit = Math.min(wide, x1 - x0 - 0.04);
    const a = Math.max(x0 + 0.02, x0 + gap * (i + 1) + wide * i + lean);
    const b = Math.min(x1 - 0.02, a + fit);
    if (door && i === n >> 1) {
      infill(w, f, 'door', a, 0, b, h, -deep, i);
      continue;
    }
    if (kinds[i] === 'louvre' || (kinds[i] === 'panel' && t.above > 0)) {
      socket(w, f, a, b, -deep, r(1));
      continue;
    }
    cabin(w, f, a, 0.28, b, h - 0.3, -deep, 0.34 + 0.13 * Math.floor(r(2) * 4), r);
  }
  // Service risers in the gaps.
  if (gap > 0.2) {
    w.stream('detail').surface(Mat.galvanised, 0x8a8c8e, { wear: 0.7 });
    for (let i = 0; i <= n; i += 2) {
      const x = x0 + (gap + wide) * i + gap / 2;
      if (x > x0 + 0.1 && x < x1 - 0.1) w.box(x - 0.045, 0, -deep, x + 0.045, h, -deep + 0.09, 'ktb');
    }
    w.stream('core');
  }
}

function cabin(w: MeshWriter, f: Front, x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, r: (j: number) => number): void {
  const { k } = f;
  const [cx, cy] = [(x0 + x1) / 2, (y0 + y1) / 2 + 0.1];
  const color = [0xc9c6ba, 0xb7b4ad, 0x9e9c9c, 0xb3a791][Math.floor(r(3) * 4)]!;
  cast(w, Mat.metal, color, r(4), 0.2);
  boss(w, x0, y0, x1, y1, z0, z1, 0.09);
  // Weld seams and a drip under the roof edge.
  w.stream('detail');
  for (const y of [y0 + 0.42, y1 - 0.4]) w.box(x0 - 0.012, y, z0, x1 + 0.012, y + 0.03, z1 + 0.012, 'k');
  w.stream('core');
  w.decal('leak', x0 + 0.15, y0 + 0.1, x1 - 0.15, cy, z1, { seed: r(5), opacity: 0.75 });
  if (r(5) < 0.4) w.decal('rust', x0 + 0.1, y0 + 0.05, x0 + 0.4, y0 + 1, z1, { seed: r(4) });
  const shape = r(6);
  const seed = r(7);
  if (shape < 0.62) porthole(w, k.metal, cx, cy, Math.min(0.62, (x1 - x0) * 0.3), z1, seed);
  else if (shape < 0.82) {
    const q = (x1 - x0) * 0.21;
    porthole(w, k.metal, cx - q, cy + 0.1, 0.33, z1, seed);
    porthole(w, k.metal, cx + q, cy + 0.1, 0.33, z1, seed);
  } else {
    w.surface(Mat.window, 0x4a4c4e, { seed, wear: 0.6 }).rect(x0 + 0.35, cy - 0.45, x1 - 0.35, cy + 0.55, z1 + 0.012, [0, 0, 1, 1]);
    metal(w, k);
    w.box(x0 + 0.28, cy - 0.52, z1, x0 + 0.36, cy + 0.62, z1 + 0.05, 'k').box(x1 - 0.36, cy - 0.52, z1, x1 - 0.28, cy + 0.62, z1 + 0.05, 'k').box(x0 + 0.36, cy + 0.54, z1, x1 - 0.36, cy + 0.62, z1 + 0.05, 'klr').box(x0 + 0.36, cy - 0.52, z1, x1 - 0.36, cy - 0.44, z1 + 0.05, 'klr');
  }
  if (r(8) < 0.3) w.prop('ac_unit_rusty', x0 + 0.5, y0 + 0.02 - 0.2, z1 - 0.02, { seed, wear: 0.8, scale: 0.8 });
}

/** Round window in a deep steel ring. */
function porthole(w: MeshWriter, color: number, x: number, y: number, r: number, z: number, seed: number): void {
  const seg = 18;
  w.surface(Mat.window, 0x3c3e40, { seed, wear: 0.5 });
  const o = w.vertex(x, y, z + 0.012, 0, 0, 1, 0.5, 0.5);
  const at = (i: number) => [Math.cos((i / seg) * Math.PI * 2), Math.sin((i / seg) * Math.PI * 2)] as const;
  for (let i = 0; i <= seg; i++) w.vertex(x + at(i)[0] * r, y + at(i)[1] * r, z + 0.012, 0, 0, 1, 0.5 + at(i)[0] / 2, 0.5 + at(i)[1] / 2);
  for (let i = 0; i < seg; i++) w.tri(o, o + 1 + i, o + 2 + i);
  w.surface(Mat.metal, color, { wear: 0.6 });
  const profile = [[r - 0.03, 0], [r - 0.01, 0.09], [r + 0.05, 0.1], [r + 0.09, 0]] as const;
  for (let j = 0; j < 3; j++) {
    const [[ra, za], [rb, zb]] = [profile[j]!, profile[j + 1]!];
    for (let i = 0; i < seg; i++) {
      const [[c0, s0], [c1, s1]] = [at(i), at(i + 1)];
      w.quad([x + c0 * ra, y + s0 * ra, z + za], [x + c0 * rb, y + s0 * rb, z + zb], [x + c1 * rb, y + s1 * rb, z + zb], [x + c1 * ra, y + s1 * ra, z + za]);
    }
  }
}

/** Place of a cabin that was taken away: bolts, capped pipes, a tarpaulin or nothing. */
function socket(w: MeshWriter, f: Front, x0: number, x1: number, z: number, r: number): void {
  const { h } = f;
  dark(w).rect(x0 + 0.3, 0.5, x1 - 0.3, h - 0.55, z + 0.003);
  w.surface(Mat.rust, 0xffffff, { wear: 0.9 });
  for (const y of [0.34, h - 0.5]) w.box(x0 + 0.15, y, z, x1 - 0.15, y + 0.12, z + 0.14, 'k');
  w.stream('detail');
  for (const x of [x0 + 0.5, x0 + 0.68]) w.tube([[x, h - 0.7, z], [x, h - 0.7, z + 0.2], [x, h - 0.95, z + 0.24]], 0.04, 6);
  w.stream('core');
  if (r < 0.5) w.surface(Mat.tarp, 0x5a6a70, { wear: 0.8, seed: r }).quad([x0 + 0.2, 0.42, z + 0.16], [x1 - 0.2, 0.46, z + 0.2], [x1 - 0.15, h - 0.42, z + 0.13], [x0 + 0.15, h - 0.42, z + 0.13]);
  w.decal('rust', x0 + 0.2, 0.1, x1 - 0.2, 1.3, z + 0.004, { seed: r });
}
