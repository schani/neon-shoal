import { Mat, type MeshWriter } from '../../../../engine';
import { hash } from '../../../../model';
import type { RoofCtx, RoomCtx } from '../../context';
import { at, bench, bulb, centreFrame, edgeOut, tubeLight, waterTank } from '../common';
import { band, mix, patch, type Patch } from '../vapor/outline';
import { growLight, hasFig, isCanopy, paneTint, STEEL, timber } from './facade';
import { BLOOMS, bush, crown, fern, flower, grassTuft, green, hedgeRow, leafCard, leafSurface, mushroomPatch, smallTree, trunk, vineCurtain } from './plants';
import { festoon } from './timber';

type Use = 'glass' | 'meadow' | 'farm';
/** What a roof is for, by neighbourhood, so adjoining roofs agree and can merge. */
export function roofUse(c: RoomCtx, cell: number, level: number): Use {
  const { centers } = c.town.grid;
  const t = hash(Math.round(centers[cell * 2]! / 12), Math.round(centers[cell * 2 + 1]! / 12), level, 47);
  return t < 0.46 ? 'glass' : t < 0.78 ? 'meadow' : 'farm';
}

const mates = (c: RoofCtx, use: Use) => (n: number) => isCanopy(c, n) && !c.town.has(n, c.level + 1) && !c.isReserved(n, c.level) && roofUse(c, n, c.level) === use;

export function rooftop(w: MeshWriter, c: RoofCtx): void {
  const wood = timber(c);
  w.surface(Mat.wood, mix(wood, 0x8a8478, 0.45), { wear: 0.6 }).slab(c.foot, c.y);
  eaves(w, c, wood);
  if (c.reserved || c.headroom < 5) return;
  const joins = c.edges.filter((e) => e === 'joined').length;
  const use = roofUse(c, c.cell, c.level);
  const fig = [0, 1, 2, 3].some((k) => c.edges[k] === 'open' && hasFig(c, k));
  if (fig && joins <= 2) bigTree(w, c);
  else if (use !== 'glass' && c.under >= 4 && joins <= 1) turbine(w, c);
  else if (use === 'glass') {
    const p = patch(c, 0.78, mates(c, 'glass'));
    if (!p.joined.some(Boolean) && c.crnd(14) < 0.55) dome(w, c);
    else glasshouse(w, c, p);
  } else if (use === 'meadow') meadow(w, c);
  else farm(w, c);
}

/** Timber edge with a planted gutter; flashing against taller neighbours. */
function eaves(w: MeshWriter, c: RoofCtx, wood: number): void {
  for (let k = 0; k < 4; k++) {
    if (c.edges[k] === 'joined') continue;
    const l = edgeOut(w, c.foot, k, c.y);
    w.stream('core');
    if (c.edges[k] === 'abuts') {
      w.surface(Mat.metal, 0x8a8d7c, { wear: 0.6 }).quad([0, 0, -0.1], [l, 0, -0.1], [l, 0.2, 0.36], [0, 0.2, 0.36]);
      continue;
    }
    const j = (k + 1) % 4;
    const rx = (c.foot[k * 2]! - c.foot[j * 2]!) / l;
    const rz = (c.foot[k * 2 + 1]! - c.foot[j * 2 + 1]!) / l;
    const ml = -(c.out[j * 2]! * rx + c.out[j * 2 + 1]! * rz);
    const mr = c.out[k * 2]! * rx + c.out[k * 2 + 1]! * rz;
    const e = { w: l, ml, mr };
    const a = (z: number) => -e.ml * z;
    const b = (z: number) => e.w + e.mr * z;
    w.surface(Mat.wood, wood, { wear: 0.5 });
    w.quad([a(0.34), -0.12, 0.34], [b(0.34), -0.12, 0.34], [b(0.4), 0.42, 0.4], [a(0.4), 0.42, 0.4], [0, 0.01, l / 3, 0.39]);
    w.quad([a(0), -0.24, 0], [b(0), -0.24, 0], [b(0.34), -0.12, 0.34], [a(0.34), -0.12, 0.34]);
    w.quad([a(0.4), 0.42, 0.4], [b(0.4), 0.42, 0.4], [b(0.3), 0.42, 0.3], [a(0.3), 0.42, 0.3]);
    w.quad([b(-0.12), 0, -0.12], [a(-0.12), 0, -0.12], [a(-0.12), 0.34, -0.12], [b(-0.12), 0.34, -0.12]);
    w.quad([a(-0.12), 0.34, -0.12], [b(-0.12), 0.34, -0.12], [b(-0.2), 0, -0.2], [a(-0.2), 0, -0.2]);
    w.surface(Mat.soil, 0x3c3424).quad([a(0.3), 0.34, 0.3], [b(0.3), 0.34, 0.3], [b(-0.12), 0.34, -0.12], [a(-0.12), 0.34, -0.12]);
    const s = c.rnd(60 + k);
    hedgeRow(w, 0.1, l - 0.1, 0.32, 0.1, s, 1, 0.25);
    if (s > 0.3) vineCurtain(w, l * 0.6 * c.rnd(64 + k), 0.38, 0.4, 1.6 + s, 0.8 + 1.3 * s, s);
  }
}

/** Greenhouse whose ridge runs on over every joined roof. */
function glasshouse(w: MeshWriter, c: RoofCtx, p: Patch): void {
  const { q, joined, inner } = p;
  const glow = growLight(c);
  const eave = 2;
  const ridge = 3.35;
  const y = c.y;
  const cx = (q[0]! + q[2]! + q[4]! + q[6]!) / 4;
  const cz = (q[1]! + q[3]! + q[5]! + q[7]!) / 4;
  type P = [number, number, number];
  const top: P = [cx, y + ridge, cz];
  const corner = (k: number): P => [q[(k % 4) * 2]!, y + (inner[k % 4] ? ridge : eave), q[(k % 4) * 2 + 1]!];
  const mid = (k: number): P => {
    const a = corner(k);
    const b = corner(k + 1);
    return [(a[0] + b[0]) / 2, joined[k] ? y + ridge : y + eave, (a[2] + b[2]) / 2];
  };
  w.frame(0, 0, 0);
  const pane = (a: P, b: P) => {
    // Up-facing triangle top-b-a, lifted clear of the bars.
    const e1 = [b[0] - top[0], b[1] - top[1], b[2] - top[2]] as const;
    const e2 = [a[0] - top[0], a[1] - top[1], a[2] - top[2]] as const;
    const n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]] as const;
    const l = Math.hypot(...n) || 1;
    const i = w.vertex(...top, n[0] / l, n[1] / l, n[2] / l, top[0], top[2]);
    w.vertex(...b, n[0] / l, n[1] / l, n[2] / l, b[0], b[2]);
    w.vertex(...a, n[0] / l, n[1] / l, n[2] / l, a[0], a[2]);
    w.tri(i, i + 1, i + 2);
  };
  w.stream('holo').surface(Mat.glass, paneTint(glow), { glow: 0.015 });
  for (let k = 0; k < 4; k++) {
    pane(corner(k), mid(k));
    pane(mid(k), corner(k + 1));
  }
  w.stream('core').surface(Mat.metal, STEEL, { wear: 0.25 });
  for (let k = 0; k < 4; k++) {
    const m = mid(k);
    w.tube([top, corner(k)], 0.055, 4);
    w.tube([top, m], joined[k] ? 0.07 : 0.045, 4);
    if (joined[k]) {
      // Drawn by one of the two neighbours only.
      if (c.cell < c.town.neighbor(c.cell, k)) for (const e of [corner(k), corner(k + 1)]) if (e[1] < m[1] - 0.1) w.tube([m, e], 0.05, 4);
    }
  }
  for (let k = 0; k < 4; k++) {
    if (joined[k]) continue;
    const l = edgeOut(w, q, k, y);
    w.stream('core').surface(Mat.wood, timber(c), { wear: 0.5 }).box(-0.04, 0, -0.1, l + 0.04, 0.5, 0.06, 'b');
    w.surface(Mat.metal, STEEL, { wear: 0.25 }).box(-0.06, eave - 0.08, -0.08, l + 0.06, eave + 0.06, 0.08, 'k');
    const n = Math.max(2, Math.round(l / 1.1));
    for (let i = 0; i <= n; i++) w.box((l * i) / n - 0.035, 0.5, -0.03, (l * i) / n + 0.035, eave - 0.08, 0.05, 'tb');
    w.stream('holo').surface(Mat.glass, paneTint(glow), { glow: 0.015 }).rect(0, 0.5, l, eave, 0.02);
  }
  growRoom(w, c, q, glow);
}

/** Benches of seedlings under lamp bars. */
function growRoom(w: MeshWriter, c: RoofCtx, q: readonly number[], glow: number): void {
  const { hx, hz } = centreFrame(w, q, c.y);
  const a = hx - 0.45;
  const seed = c.rnd(70);
  for (const s of [-1, 1]) {
    const z = s * Math.max(0.55, hz * 0.55);
    w.stream('detail').surface(Mat.wood, 0x9a7a55, { wear: 0.5 }).box(-a, 0.55, z - 0.38, a, 0.72, z + 0.38, '');
    w.surface(Mat.darkMetal, 0x3a3f3c).box(-a + 0.1, 0, z - 0.05, -a + 0.2, 0.55, z + 0.05, 'tb').box(a - 0.2, 0, z - 0.05, a - 0.1, 0.55, z + 0.05, 'tb');
    w.stream('foliage');
    const n = Math.max(3, Math.round(a * 2.6));
    for (let i = 0; i < n; i++) {
      const t = c.rnd(71 + i + (s > 0 ? 20 : 0));
      leafSurface(w, t < 0.7 ? 'cluster' : 'blossom', t, t < 0.7 ? green(t) : BLOOMS[Math.floor(t * 37) % 6]!, 0.09);
      const x = -a + 0.25 + ((2 * a - 0.5) * i) / (n - 1);
      leafCard(w, x, 0.66, z, t * 6, 0.2, 0.85, 0.75 + 0.4 * t);
      leafCard(w, x, 0.66, z, t * 6 + 1.6, 0.25, 0.85, 0.7 + 0.4 * t);
    }
    w.stream('core').surface(Mat.neon, glow, { glow: 0.44 }).box(-a, 1.86, z - 0.07, a, 1.96, z + 0.07, '');
  }
  if (seed < 0.4) smallTree(w, 0, 0, 0, seed, 0.75);
  bulb(w, 0, 1.75, 0, glow, 420, { w: 1 });
}

/** Ribbed dome over a garden, for a roof that stands alone. */
function dome(w: MeshWriter, c: RoofCtx): void {
  const { hx, hz } = centreFrame(w, c.foot, c.y);
  const r = Math.min(hx, hz) - 0.42;
  const glow = growLight(c);
  const seg = 10;
  const rows = 4;
  const lift = 0.55;
  const pt = (i: number, j: number, rr: number): [number, number, number] => {
    const a = (i / seg) * Math.PI * 2;
    const e = (j / rows) * (Math.PI / 2);
    return [Math.cos(a) * Math.cos(e) * rr, lift + Math.sin(e) * rr * 1.08, Math.sin(a) * Math.cos(e) * rr];
  };
  w.stream('core').surface(Mat.wood, timber(c), { wear: 0.5 }).cylinder(0, 0, 0, lift, r + 0.08, r + 0.08, 14, 'none');
  w.surface(Mat.soil, 0x465a34).cylinder(0, 0, 0, 0.3, r, r, 10, 'top');
  w.surface(Mat.metal, STEEL, { wear: 0.25 });
  for (let i = 0; i < seg; i++) {
    const rib = Array.from({ length: rows + 1 }, (_, j) => pt(i, j, r));
    w.tube(rib, 0.05, 3);
  }
  for (const j of [0, 2]) {
    const ring = Array.from({ length: seg + 1 }, (_, i) => pt(i, j, r));
    w.tube(ring, 0.055, 3);
  }
  w.stream('holo').surface(Mat.glass, paneTint(glow), { glow: 0.015 });
  const base = w.count;
  for (let j = 0; j <= rows; j++)
    for (let i = 0; i <= seg; i++) {
      const p = pt(i, j, r + 0.02);
      const l = Math.hypot(p[0], p[1] - lift, p[2]) || 1;
      w.vertex(...p, p[0] / l, (p[1] - lift) / l, p[2] / l, (i / seg) * r * 6, (j / rows) * r * 1.6);
    }
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < seg; i++) {
      const a = base + j * (seg + 1) + i;
      const b = a + seg + 1;
      w.tri(a, b, b + 1);
      w.tri(a, b + 1, a + 1);
    }
  smallTree(w, 0, 0.25, 0, c.rnd(80), Math.min(0.85, r / 2.7), green(c.rnd(81)), 0xff9ad0);
  for (let i = 0; i < 5; i++) {
    const a = i * 1.26 + c.rnd(82);
    const d = r * 0.68;
    if (i % 2) bush(w, Math.cos(a) * d, 0.28, Math.sin(a) * d, c.rnd(83 + i), 0.8);
    else fern(w, Math.cos(a) * d, 0.3, Math.sin(a) * d, c.rnd(83 + i), 1);
  }
  w.stream('core').surface(Mat.neon, glow, { glow: 0.42 }).cylinder(0, lift + r * 0.98, 0, lift + r * 1.03, 0.34, 0.34, 8, 'both');
  bulb(w, 0, 1.8, 0, glow, 420, { w: 0.7 });
}

/** Raised lawn that flows across joined roofs, with whatever wants to live on it. */
function meadow(w: MeshWriter, c: RoofCtx): void {
  const p = patch(c, 1.05, mates(c, 'meadow'));
  const rim = patch(c, 0.9, mates(c, 'meadow'));
  const lawn = mix(0x86a052, c.swatch.wall, 0.15);
  w.surface(Mat.soil, lawn, { wear: 0.9 }).slab(p.q, c.y + 0.22);
  w.surface(Mat.wood, timber(c), { wear: 0.6 });
  band(w, rim.q, p.q, c.y + 0.26);
  for (let k = 0; k < 4; k++) {
    if (rim.joined[k]) continue;
    const l = edgeOut(w, rim.q, k, c.y);
    w.stream('core').surface(Mat.wood, timber(c), { wear: 0.6 }).rect(0, 0, l, 0.26, 0);
  }
  const { hx, hz } = centreFrame(w, p.q, c.y + 0.22);
  const spot = (i: number): [number, number] => [(c.rnd(90 + i) - 0.5) * 1.8 * hx, (c.rnd(110 + i) - 0.5) * 1.8 * hz];
  for (let i = 0; i < 9; i++) {
    const [x, z] = spot(i);
    if (i < 6) grassTuft(w, x, 0, z, c.rnd(130 + i), 1.15, mix(lawn, 0x9ab84a, 0.4));
    else flower(w, x, 0, z, c.rnd(130 + i), 1.1, i === 8 ? c.swatch.neon2 : undefined, i === 8 ? 0.13 : 0);
  }
  if (c.rnd(149) < 0.45 && hx > 1.3) {
    w.stream('detail').surface(Mat.wood, timber(c), { wear: 0.5 });
    w.box(-hx + 0.02, 0, -hz + 0.02, -hx + 0.12, 2.5, -hz + 0.12, 'b');
    w.box(hx - 0.12, 0, hz - 0.12, hx - 0.02, 2.5, hz - 0.02, 'b');
    festoon(w, [-hx + 0.07, 2.45, -hz + 0.07], [hx - 0.07, 2.45, hz - 0.07], 0.4, 0xffc070, 7);
  } else {
    const [x, z] = spot(16);
    glowJar(w, x, 0, z, c.rnd(148) < 0.6 ? 0xffc070 : c.swatch.neon2);
    mushroomPatch(w, -x, 0, -z, c.rnd(147), 1.5, 3);
  }
  const t = c.rnd(150);
  if (t < 0.42) smallTree(w, spot(12)[0] * 0.5, 0, spot(12)[1] * 0.5, t, 0.95 + 0.3 * c.rnd(151), green(c.rnd(152)), c.rnd(153) < 0.4 ? BLOOMS[Math.floor(t * 14)]! : 0);
  else if (t < 0.68) {
    beehives(w, c, hx, hz);
  } else if (t < 0.85) at(w, 0, 0, 0, c.rnd(154) * 6.3, () => bench(w, 0, 0, 0, 0x8a6a4a));
  else {
    bush(w, 0.6, 0, 0.4, t, 1.5);
    bush(w, -0.5, 0, 0.1, t + 0.4, 1.2);
  }
}

/** Lamp in a jar, set down among the plants. */
function glowJar(w: MeshWriter, x: number, y: number, z: number, color: number): void {
  w.stream('detail').surface(Mat.neon, color, { glow: 0.3 }).cylinder(x, y + 0.08, z, y + 0.36, 0.13, 0.13, 7, 'none');
  w.surface(Mat.wood, 0x6a5038).cylinder(x, y, z, y + 0.08, 0.16, 0.16, 7, 'none').cylinder(x, y + 0.36, z, y + 0.44, 0.17, 0.12, 7, 'top');
  bulb(w, x, y + 0.24, z, color, 60, { w: 0.26 });
  w.anchor('lamp', x, y + 0.3, z, 0.5, color);
}

function beehives(w: MeshWriter, c: RoofCtx, hx: number, hz: number): void {
  const colors = [0xf2c94a, 0xe8e2cc, 0x7ab8b0];
  for (let i = 0; i < 3; i++)
    at(w, (i - 1) * Math.min(0.95, hx * 0.5), 0, -hz * 0.4, (c.rnd(160 + i) - 0.5) * 0.4, () => {
      w.stream('detail').surface(Mat.wood, colors[i]!, { wear: 0.4 });
      w.box(-0.26, 0.18, -0.24, 0.26, 0.5, 0.24, 'b').box(-0.25, 0.52, -0.23, 0.25, 0.8, 0.23, 'b');
      w.surface(Mat.wood, 0x6a5038).box(-0.3, 0.8, -0.28, 0.3, 0.88, 0.28, '').box(-0.22, 0, -0.2, 0.22, 0.18, 0.2, 'tb');
      w.surface(Mat.darkMetal, 0x2a241c).rect(-0.14, 0.22, 0.14, 0.27, 0.25);
    });
}

/** Raised beds in rows, a water tank, a scarecrow of sorts. */
function farm(w: MeshWriter, c: RoofCtx): void {
  const { hx, hz } = centreFrame(w, c.foot, c.y);
  const a = hx - 0.6;
  const rows = hz > 2.4 ? 3 : 2;
  const tank = c.rnd(170) < 0.4;
  for (let i = 0; i < rows; i++) {
    const z = (i - (rows - 1) / 2) * 1.45;
    const x1 = tank && i === 0 ? a - 1.9 : a;
    if (x1 + a < 1) continue;
    w.stream('detail').surface(Mat.wood, 0x8c6c4a, { wear: 0.6 }).box(-a, 0, z - 0.4, x1, 0.36, z + 0.4, 'bt');
    w.surface(Mat.soil, 0x43352a).box(-a + 0.04, 0.2, z - 0.36, x1 - 0.04, 0.32, z + 0.36, 'lrbkf');
    const crop = Math.floor(c.rnd(171 + i) * 4);
    const n = Math.round((x1 + a) / 0.6);
    for (let k = 0; k < n; k++) {
      const x = -a + 0.3 + ((x1 + a - 0.6) * k) / Math.max(1, n - 1);
      const s = c.rnd(180 + i * 12 + k);
      if (crop === 0) bush(w, x, 0.3, z, s, 0.62, 0x7faa4a);
      else if (crop === 1) grassTuft(w, x, 0.32, z, s, 1.5, 0xa8a848);
      else if (crop === 2) flower(w, x, 0.32, z, s, 1.2);
      else fern(w, x, 0.32, z, s, 0.75);
    }
  }
  if (tank) waterTank(w, a - 0.85, -((rows - 1) / 2) * 1.45, 0.72, 1.5, 0x8a9a88, 0.7);
  if (c.rnd(172) < 0.5) {
    const z = ((rows - 1) / 2) * 1.45;
    w.stream('detail').surface(Mat.metal, STEEL).box(-a, 0.3, z - 0.03, -a + 0.06, 1.75, z + 0.03, 'b').box(a - 0.06, 0.3, z - 0.03, a, 1.75, z + 0.03, 'b').box(-a, 1.7, z - 0.04, a, 1.78, z + 0.04, '');
    w.surface(Mat.neon, growLight(c), { glow: 0.42 }).box(-a + 0.1, 1.62, z - 0.05, a - 0.1, 1.7, z + 0.05, 't');
    tubeLight(w, [-a + 0.1, 1.62, z], [a - 0.1, 1.62, z], growLight(c), 0.42, 0.1);
  } else glowJar(w, a - 0.2, 0.32, ((rows - 1) / 2) * 1.45, 0xffc070);
}

/** Helical wind turbine on a tripod with a nest of plants at its foot. */
function turbine(w: MeshWriter, c: RoofCtx): void {
  w.frame(c.cx, c.y, c.cz).rotate('y', c.crnd(15) * 6);
  const h = 6.4;
  w.stream('core').surface(Mat.metal, STEEL, { wear: 0.3 }).cylinder(0, 0, 0, h, 0.1, 0.06, 6, 'top');
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    w.tube([[Math.cos(a) * 1.3, 0, Math.sin(a) * 1.3], [0, 1.9, 0]], 0.05, 4);
    const inner: [number, number, number][] = [];
    const outer: [number, number, number][] = [];
    for (let k = 0; k <= 6; k++) {
      const t = k / 6;
      const b = a + t * 1.9;
      const r = 1.05 * Math.sin(Math.PI * (0.12 + 0.76 * t)) + 0.12;
      const y = 2.4 + t * 3.6;
      inner.push([Math.cos(b) * r, y, Math.sin(b) * r]);
      outer.push([Math.cos(b + 0.34) * r * 1.06, y, Math.sin(b + 0.34) * r * 1.06]);
    }
    for (let k = 0; k < 6; k++) {
      w.quad(inner[k]!, outer[k]!, outer[k + 1]!, inner[k + 1]!);
      w.quad(outer[k]!, inner[k]!, inner[k + 1]!, outer[k + 1]!);
    }
    for (const k of [1, 5]) w.tube([[0, inner[k]![1], 0], inner[k]!], 0.035, 3);
  }
  w.surface(Mat.neon, c.swatch.neon, { glow: 0.4 }).cylinder(0, h, 0, h + 0.2, 0.1, 0.05, 6, 'top');
  bulb(w, 0, h + 0.1, 0, c.swatch.neon, 70);
  w.anchor('perch', 0, h + 0.2, 0);
  for (let i = 0; i < 6; i++) {
    const a = i * 1.05 + c.rnd(190);
    const d = 1.5 + 0.5 * c.rnd(191 + i);
    if (i % 3 === 0) bush(w, Math.cos(a) * d, 0, Math.sin(a) * d, c.rnd(192 + i), 1.1);
    else if (i % 3 === 1) fern(w, Math.cos(a) * d, 0.05, Math.sin(a) * d, c.rnd(192 + i), 1.2);
    else grassTuft(w, Math.cos(a) * d, 0, Math.sin(a) * d, c.rnd(192 + i), 1.4);
  }
}

/** The fig whose roots climb the wall below: a crown wider than the house, hung with lamps. */
function bigTree(w: MeshWriter, c: RoofCtx): void {
  w.frame(c.cx, c.y, c.cz);
  const seed = c.crnd(16);
  const s = c.headroom > 20 ? 1 : 0.62;
  // Paler than the shrubs: a crown shades itself.
  const leaf = mix(green(seed + 0.2), 0xd8f088, 0.45);
  w.stream('core').surface(Mat.soil, 0x6a7c46).cylinder(0, 0, 0, 0.35, 1.6, 1.2, 9, 'top');
  const turn = seed * 6.3;
  const [tx, ty, tz] = trunk(w, 0, 0.2, 0, 2.3 * s, 0.3 * s, 0.4 * s, turn);
  for (let i = 0; i < 4; i++) {
    const a = turn + i * 1.57;
    const d = 1.35 * s;
    const [x, y, z] = [tx + Math.sin(a) * d, ty + (0.55 + 0.35 * ((i * 0.37 + seed) % 1)) * s, tz + Math.cos(a) * d];
    w.stream('detail').surface(Mat.bark, 0x5d4a3a, { wear: 0.6 }).tube([[tx, ty - 0.3 * s, tz], [(tx + x) / 2, y - 0.25 * s, (tz + z) / 2], [x, y, z]], 0.1 * s, 4);
    crown(w, x, y - 0.1, z, 1.35 * s, 1.1 * s, seed + i * 0.13, 7, leaf);
  }
  crown(w, tx, ty + 0.9 * s, tz, 1.4 * s, 1.2 * s, seed + 0.7, 6, leaf);
  const glow = c.swatch.neon2;
  for (let i = 0; i < 4; i++) {
    const a = turn + i * 1.57 + 0.6;
    const [x, z] = [tx + Math.sin(a) * 1.5 * s, tz + Math.cos(a) * 1.5 * s];
    const y = ty - (0.2 + 0.22 * i) * s;
    w.surface(Mat.wood, 0x3a3026).box(x - 0.02, y, z - 0.02, x + 0.02, ty + 0.7 * s, z + 0.02, 'tb');
    w.surface(Mat.neon, glow, { glow: 0.3 }).cylinder(x, y - 0.26, z, y, 0.13, 0.09, 6, 'both');
  }
  bulb(w, 0, 1.7, 0, glow, 160, { w: 1.2 });
  for (let i = 0; i < 4; i++) fern(w, Math.cos(i * 1.6 + 1) * 1.2, 0.2, Math.sin(i * 1.6 + 1) * 1.2, c.rnd(210 + i), 1.1);
}
