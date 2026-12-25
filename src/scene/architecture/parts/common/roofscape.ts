import { Mat, type MatId, type MeshWriter } from '../../../../engine';
import { hash } from '../../../../model';
import type { RoofCtx } from '../../context';
import { cloth } from './cloth';
import { mixColor, shade } from './colors';
import { edgeOut } from './frames';
import { festoon, TUNGSTEN } from './lamps';
import { dish, ventPipe } from './rooftop';
import { type Choices, choose, leadOf } from './variety';

/** A piece of a roof, in metres of the frame in its middle. */
export interface Plot {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}
/** Something on a roof: where, and stable 0..1 values of its own. */
export interface Stand<K> {
  use: K;
  plot: Plot;
  r(n: number): number;
}
/** What a building puts on its roofs. `K` with a least size each, long side first. */
export interface RoofFamily<K extends string> {
  /** Share of its cells with nothing on them. */
  bare: number;
  /** Metres of roof along the longer side for each thing. */
  apart: number;
  uses: Choices<K>;
  /** For the corners where none of them fits. */
  small?: K;
}

/**
 * What stands on this cell's part of a building's roof, `hx` × `hz` metres either way of the middle with x along the longer side.
 * Every cell of a building draws from what the others left; a use may come in a cluster, never in two places.
 */
export function roofPlan<K extends string>(c: RoofCtx, family: RoofFamily<K>, hx: number, hz: number, least: Readonly<Record<K, readonly [number, number]>>): Stand<K>[] {
  const { building: b, town } = c;
  const lead = leadOf(town.grid, c.cell);
  const order = c.cell === lead ? 0 : 1 + [0, 1, 2, 3].map((k) => town.neighbor(lead, k)).indexOf(c.cell);
  const fits = family.uses.filter(([use]) => least[use][0] <= 2 * hx - 0.2 && least[use][1] <= 2 * hz);
  if (!fits.length) return [];
  const taken: K[] = [];
  const draw = (cell: number, uses: Choices<K>): { use: K; r(n: number): number }[] => {
    const q = (n: number) => hash(b.id, cell, n, 91);
    if (q(0) < family.bare) return [];
    const n = Math.max(1, Math.min(4, Math.round((2 * hx) / family.apart + q(1) - 0.35)));
    const out: { use: K; r(n: number): number }[] = [];
    for (let i = 0; i < n; i++) {
      const use = i && q(10 + i) < 0.3 ? out[i - 1]!.use : choose(uses, q(20 + i), ...taken);
      if (!taken.includes(use)) taken.push(use);
      out.push({ use, r: (s) => hash(b.id, cell * 8 + i, s, 92) });
    }
    return out;
  };
  for (let i = 0; i < order; i++) draw(i, family.uses);
  const list = draw(order, fits);
  // Uneven lots along the roof, each thing somewhere in its own.
  const share = list.map((o) => 0.6 + 0.9 * o.r(0));
  const sum = share.reduce((x, y) => x + y, 0);
  let x = -hx;
  return list.flatMap((o, i) => {
    const lot = (2 * hx * share[i]!) / sum;
    const from = x;
    x += lot;
    // Too large for its lot: something else the family keeps goes there.
    const narrow = (use: K) => lot < least[use][0] + 0.2 && least[use][0] <= 2 * hz;
    const use = [o.use, ...family.uses.map(([k]) => k), ...(family.small ? [family.small] : [])].find((k) => least[k][narrow(k) ? 1 : 0] <= lot - 0.2 && least[k][narrow(k) ? 0 : 1] <= 2 * hz);
    if (!use) return [];
    const [turned, [lx, lz]] = [narrow(use), least[use]];
    const [wide, deep] = turned ? [lz, lx] : [lx, lz];
    const room = lot - 0.2;
    const [w, d] = [wide + (room - wide) * (0.25 + 0.75 * o.r(1)), deep + (2 * hz - deep) * o.r(2) ** 1.5];
    const [px, pz] = [from + 0.1 + (room - w) * o.r(3), o.r(4) < 0.4 ? -hz : o.r(4) < 0.8 ? hz - d : -hz + (2 * hz - d) * o.r(5)];
    return [{ use, r: o.r, plot: { x0: px, x1: px + w, z0: pz, z1: pz + d } }];
  });
}

const pick = <T>(list: readonly T[], t: number): T => list[Math.min(list.length - 1, Math.floor(t * list.length))]!;
type Rnd = (n: number) => number;

/** Frame in the middle of a plot, x along its longer side. Gives half its size. Pop when done. */
export function onPlot(w: MeshWriter, p: Plot): { hx: number; hz: number } {
  const [a, b] = [(p.x1 - p.x0) / 2, (p.z1 - p.z0) / 2];
  w.push().translate((p.x0 + p.x1) / 2, 0, (p.z0 + p.z1) / 2);
  if (a >= b) return { hx: a, hz: b };
  w.rotate('y', Math.PI / 2);
  return { hx: b, hz: a };
}

/** What runs along a parapet: aerials, pipes, ducts, condensers, in the half metre behind it. `taken`: edges with something else there. */
export function alongEdges(w: MeshWriter, c: RoofCtx, taken: readonly number[] = []): void {
  for (let e = 0; e < 4; e++) {
    if (c.edges[e] === 'joined' || taken.includes(e)) continue;
    const l = edgeOut(w, c.foot, e, c.y);
    if (l < 2.4) continue;
    const r = (n: number) => c.frnd(e, 380 + n);
    const [z, m] = [-0.36, 0.7 + (l - 1.4) * r(1)];
    const t = r(0);
    if (t < 0.24) {
      const [x0, x1] = [0.6 + (l - 1.2) * 0.35 * r(2), l - 0.6 - (l - 1.2) * 0.35 * r(3)];
      const y = 0.24 + 0.12 * r(4);
      w.run('duct_round', [[x0, y, z], [x1, y, z], ...(r(5) < 0.5 ? [[x1, y + 0.7 + r(6), z] as const] : [])], { seed: r(7), wear: 0.9 });
    } else if (t < 0.5) {
      const kind = r(2) < 0.4 ? 'pipe' : r(2) < 0.7 ? 'pipe_pvc' : 'pipe_thin';
      for (let i = 0; i < 1 + Math.floor(3 * r(3)); i++) w.run(kind, [[0.5, 0.12 + 0.13 * i, z + 0.05], [l - 0.5 - i * 0.3, 0.12 + 0.13 * i, z + 0.05]], { seed: r(7 + i), wear: 0.9 });
    } else if (t < 0.62) for (let i = 0; i < 1 + Math.floor(2.6 * r(2)) && m + i * 1.05 < l - 0.6; i++) w.prop('ac_condenser', m + i * 1.05, 0.04, z - 0.5, { yaw: Math.PI, seed: r(7 + i), wear: 0.6 + 0.4 * r(8 + i) });
    // Somebody comes up here to look over the edge.
    if (c.edges[e] === 'open' && r(20) < 0.35) w.push().translate(0.8 + (l - 1.6) * r(21), 1, -0.35).rotate('y', Math.PI).anchor('counter', 0, 0, 0).pop();
    if (r(12) < 0.42) {
      for (let i = 0; i < 1 + Math.floor(2.4 * r(13) ** 2); i++) w.prop('antenna_tv', Math.min(l - 0.4, 0.5 + (l - 1) * r(14) + i * 0.8), 0, z + 0.05, { yaw: r(15 + i) * 6.3, scale: 0.8 + 0.5 * r(17 + i), wear: 0.8, seed: r(16 + i) });
    } else if (r(12) < 0.62) for (let i = 0; i < 1 + Math.floor(2 * r(13)); i++) dish(w, Math.min(l - 0.4, 0.5 + (l - 1) * r(14) + i * 0.85), 0.05, z, 0.3 + 0.25 * r(17), r(15) * 6.3);
    else if (r(12) < 0.8) for (let i = 0; i < 2 + Math.floor(2 * r(13)); i++) ventPipe(w, Math.min(l - 0.4, 0.5 + (l - 1.6) * r(14) + i * (0.3 + 0.3 * r(17))), z, 0.5 + 0.9 * r(18 + i), 0.05 + 0.04 * r(15), i === 0 && r(16) < 0.25);
  }
}

const SEATS = ['chair_plastic', 'chair_bistro', 'stool_plastic', 'chair_school', 'stool_wood'] as const;
/** Table and whatever could be carried up to sit on, a bulb over it. */
export function sitting(w: MeshWriter, plot: Plot, r: Rnd): void {
  const { hx, hz } = onPlot(w, plot);
  w.prop(pick(['table_round', 'table_bistro', 'barrel_steel'] as const, r(20)), 0, 0, 0, { yaw: r(21) * 6, seed: r(22), wear: 0.9 });
  const n = 2 + Math.floor(3 * r(23));
  const far = Math.min(hx, hz, 0.95);
  for (let i = 0; i < n; i++) {
    const a = r(24) * 6 + ((i + 0.3 * r(25 + i)) * 6.2832) / n;
    w.push().translate(Math.sin(a) * far * 0.86, 0, Math.cos(a) * far * 0.86).rotate('y', a + Math.PI + (r(30 + i) - 0.5) * 0.7);
    w.prop(r(29) < 0.6 ? pick(SEATS, r(28)) : pick(SEATS, r(35 + i)), 0, 0, 0, { seed: r(40 + i), wear: 0.8 });
    if (r(45 + i) < 0.75) w.anchor('seat', 0, 0.45, 0);
    w.pop();
  }
  if (hx > 1.4 && r(26) < 0.5) w.prop('parasol', 0, 0, 0, { yaw: r(27) * 6, seed: r(27), wear: 0.9 });
  else {
    const [x, y] = [far * 0.9, 2.2 + 0.3 * r(27)];
    w.stream('detail').surface(Mat.rust, 0x6d5748, { wear: 0.9 }).box(x - 0.02, 0, -0.02, x + 0.02, y, 0.02, 'b').tube([[x, y - 0.02, 0], [x * 0.5, y + 0.12, 0], [0, y, 0]], 0.012, 4);
    w.surface(Mat.neon, TUNGSTEN, { glow: 0.55 }).box(-0.035, y - 0.13, -0.035, 0.035, y - 0.03, 0.035, '');
    w.light('point', 0, y - 0.15, 0, { color: TUNGSTEN, power: 55, w: 0.12 });
  }
  w.pop();
}

/** Strings of bulbs from post to post over the free middle of a roof. */
export function strungLights(w: MeshWriter, hx: number, hz: number, r: Rnd, color = TUNGSTEN): void {
  const y = 2.5 + 0.4 * r(60);
  const post = (x: number, z: number) => (w.stream('detail').surface(Mat.galvanised, 0x86837a, { wear: 1 }).cylinder(x, 0, z, y + 0.05, 0.025, 0.025, 6, 'none'), [x, y, z] as const);
  const from = post(-hx, r(61) < 0.5 ? -hz : hz);
  const to = [post(hx, -from[2]), ...(r(62) < 0.6 ? [post(hx, from[2])] : [])];
  to.forEach((p, i) => festoon(w, from, p, 0.25 + 0.3 * r(63 + i), r(65 + i), color));
}

const legs = (w: MeshWriter, a: number, b: number, tall: number, t = 0.035): void => {
  w.stream('detail').surface(Mat.rust, 0x6d5748, { wear: 0.9 });
  for (const [x, z] of [[-a, -b], [a, -b], [a, b], [-a, b]] as const) w.box(x - t, 0, z - t, x + t, tall, z + t, 'tb');
  if (tall < 0.9) return;
  for (const z of [-b, b]) w.tube([[-a, 0.1, z], [a, tall - 0.1, z]], 0.014, 3);
  for (const x of [-a, a]) w.tube([[x, tall - 0.1, -b], [x, 0.1, b]], 0.014, 3);
};

const PAINT = [0x8b8d88, 0x6f7f7c, 0x9a8f7c, 0x5f6a6c, 0x7c6552] as const;
/** Water for the house below: upright or lying drums, concrete or sectional tanks, a few plastic ones side by side. */
export function tank(w: MeshWriter, plot: Plot, r: Rnd): void {
  const { hx, hz } = onPlot(w, plot);
  const kind = r(20);
  const paint = pick(PAINT, r(21));
  const small = Math.min(hx, hz);
  if (kind < 0.3) {
    const [rad, tall, up] = [Math.min(small, 0.5 + 0.6 * r(22)), 1 + 1.5 * r(23), r(24) < 0.35 ? 0.16 : 0.7 + 1.7 * r(24)];
    legs(w, rad * 0.7, rad * 0.7, up);
    w.box(-rad * 0.8, up - 0.08, -rad * 0.8, rad * 0.8, up, rad * 0.8, '');
    w.stream('core').surface(r(25) < 0.4 ? Mat.galvanised : r(25) < 0.7 ? Mat.chippedPaint : Mat.rust, r(25) < 0.7 ? paint : 0x7a5a45, { wear: 0.9 });
    w.cylinder(0, up, 0, up + tall, rad, rad, 14, 'none').cylinder(0, up + tall, 0, up + tall + rad * (0.1 + 0.4 * r(26)), rad * 1.03, rad * 0.12, 14, 'top');
    w.stream('detail').surface(Mat.rust, 0x6d5748, { wear: 1 }).cylinder(0, up + tall * 0.5, 0, up + tall * 0.5 + 0.06, rad * 1.02, rad * 1.02, 14, 'none').tube([[rad * 1.05, up + 0.12, 0], [rad * 1.25, up + 0.12, 0], [rad * 1.25, 0.04, 0], [rad * 1.25, 0.04, hz + 0.3]], 0.03, 5);
  } else if (kind < 0.55) {
    const [a, b, tall] = [Math.min(hx, 0.8 + 0.7 * r(22)), Math.min(hz, 0.7 + 0.4 * r(23)), 0.9 + 0.9 * r(24)];
    w.stream('core').surface(Mat.stainedConcrete, shade(0x8a887d, 0.1 - 0.3 * r(25)), { wear: 1 });
    for (const x of [-a * 0.7, a * 0.7]) w.box(x - 0.12, 0, -b, x + 0.12, 0.3, b, 'tb');
    w.box(-a, 0.3, -b, a, 0.3 + tall, b, 'b').box(-a - 0.05, 0.3 + tall, -b - 0.05, a + 0.05, 0.4 + tall, b + 0.05, '');
    w.surface(Mat.rust, 0x7a5a45, { wear: 1 }).box(a * 0.1, 0.4 + tall, -b * 0.4, a * 0.1 + 0.6, 0.46 + tall, -b * 0.4 + 0.6, 'b');
    w.decal('leak', -a + 0.1, 0.3, -a + 0.8, 0.3 + tall, b + 0.004, { seed: r(26) }).decal('moss', 0, 0.3, a, 0.3 + tall * 0.6, b + 0.004, { seed: r(27) });
  } else if (kind < 0.72) {
    const [rad, a] = [Math.min(small * 0.9, 0.42 + 0.3 * r(22)), Math.min(hx, 0.9 + 0.8 * r(23))];
    w.stream('core').surface(r(24) < 0.5 ? Mat.chippedPaint : Mat.galvanised, paint, { wear: 1 });
    w.push().translate(-a, rad + 0.3, 0).rotate('z', -Math.PI / 2).cylinder(0, 0, 0, 2 * a, rad, rad, 14, 'both').pop();
    w.stream('detail').surface(Mat.stainedConcrete, 0x8a887d, { wear: 1 });
    for (const x of [-a * 0.6, a * 0.6]) w.box(x - 0.1, 0, -rad * 0.8, x + 0.1, 0.42, rad * 0.8, 'b');
    w.surface(Mat.rust, 0x6d5748, { wear: 1 }).cylinder(0, rad * 2 + 0.28, 0, rad * 2 + 0.42, 0.14, 0.14, 8, 'top');
  } else if (kind < 0.88) {
    // Plastic drums of one delivery.
    const n = Math.max(1, Math.min(4, Math.floor(hx / 0.6)));
    const tint = pick([0x2f3638, 0x4c6672, 0x9b9a90, 0x3d5148] as const, r(22));
    const [rad, tall, up] = [Math.min(0.56, small, (hx * 0.94) / n), 1.1 + 0.6 * r(23), 0.12 + 0.5 * r(24)];
    legs(w, hx * 0.9, rad * 0.8, up);
    w.box(-hx * 0.95, up - 0.05, -rad, hx * 0.95, up, rad, '');
    for (let i = 0; i < n; i++) {
      if (n > 2 && r(30 + i) < 0.2) continue;
      const x = -hx + (2 * hx * (i + 0.5)) / n;
      w.stream('core').surface(Mat.plastic, shade(tint, 0.2 * r(34 + i) - 0.05), { wear: 0.9 }).cylinder(x, up, 0, up + tall, rad, rad * 0.98, 12, 'none').cylinder(x, up + tall, 0, up + tall + 0.16, rad * 0.98, rad * 0.4, 12, 'top');
      for (const t of [0.3, 0.6]) w.cylinder(x, up + tall * t, 0, up + tall * t + 0.05, rad * 1.03, rad * 1.03, 12, 'none');
    }
  } else w.prop('water_tank_wood', 0, 0, 0, { seed: r(22), yaw: r(23) * 6, wear: 1, scale: 0.7 + 0.4 * r(24) });
  w.pop();
}

export interface ShedLook {
  /** What the house itself is built of, and its paint. */
  wall: MatId;
  color: number;
  paint: number;
}
const ROOFS: readonly (readonly [MatId, number])[] = [[Mat.rustCorrugated, 0xffffff], [Mat.corrugated, 0x7d8480], [Mat.bitumen, 0x54534b], [Mat.galvanised, 0x8a877c], [Mat.concrete, 0x8d8c82]];

/** A room on the roof in whatever was at hand: masonry, sheet, planks or a steel box, under a flat, sloping or pitched roof. */
export function shed(w: MeshWriter, plot: Plot, r: Rnd, look: ShedLook): void {
  const { hx, hz } = onPlot(w, plot);
  const [a, b] = [Math.min(hx, 0.9 + 1.5 * r(20)), Math.min(hz, 0.8 + 0.8 * r(21))];
  const tall = 1.95 + 0.7 * r(22);
  if (r(23) < 0.5) w.rotate('y', Math.PI);
  const m = r(24);
  const [mat, color] = m < 0.34 ? [look.wall, look.color] : m < 0.52 ? [Mat.brick, 0x8f7568] : m < 0.7 ? [Mat.corrugated, look.paint] : m < 0.84 ? [Mat.planks, 0x786d5c] : [Mat.boxProfile, mixColor(look.paint, 0x7f8078, 0.5)];
  const solid = m < 0.52;
  const form = solid ? (r(25) < 0.7 ? 'flat' : 'lean') : r(25) < 0.55 ? 'lean' : r(25) < 0.8 ? 'flat' : 'pitched';
  const rise = form === 'flat' ? 0 : 0.18 + 0.5 * r(26);
  const [front, back] = form === 'lean' ? (r(27) < 0.5 ? [tall + rise, tall] : [tall, tall + rise]) : [tall, tall];
  const walls = () => w.stream('core').surface(mat, color, { wear: 0.9 });
  const x = -a + 0.2 + (2 * a - 1.3) * r(28);
  walls().quad([a, 0, -b], [-a, 0, -b], [-a, back, -b], [a, back, -b]);
  for (const s of [-1, 1]) {
    const [p, q] = s > 0 ? [b, -b] : [-b, b];
    const top = (z: number) => (z > 0 ? front : back);
    w.quad([s * a, 0, p], [s * a, 0, q], [s * a, top(q), q], [s * a, top(p), p]);
    if (form === 'pitched') w.tri(w.vertex(s * a, tall, p, s, 0, 0, 0, tall), w.vertex(s * a, tall, q, s, 0, 0, 2 * b, tall), w.vertex(s * a, tall + rise, 0, s, 0, 0, b, tall + rise));
  }
  w.rect(-a, 0, x, front, b).rect(x + 0.86, 0, a, front, b).rect(x, 2, x + 0.86, front, b);
  w.surface(pick([Mat.chippedPaint, Mat.plywood, Mat.paintedWood, Mat.rust], r(29)), mixColor(look.paint, 0x5d5a50, 0.3 + 0.5 * r(30)), { wear: 1 }).rect(x, 0, x + 0.86, 2, b - 0.06);
  if (2 * a > 2.1 && r(31) < 0.7) {
    const left = x + 0.43 > 0;
    const [p, q] = left ? [-a + 0.2, x - 0.2] : [x + 1.06, a - 0.2];
    if (q - p > 0.45) w.surface(Mat.window, 0x77746a, { seed: r(32) * 0.9, wear: 1 }).rect(p, 0.95, Math.min(q, p + 1.2), 1.75, b + 0.012, [0, 0, 1, 1]);
  }
  const [cover, tint] = pick(ROOFS, r(33));
  const o = solid && form === 'flat' ? 0.1 + 0.15 * r(34) : 0.1 + 0.2 * r(34);
  const lid = solid && form === 'flat' ? 0.14 : 0.03;
  if (solid && form === 'flat') w.surface(Mat.stainedConcrete, shade(look.color, -0.12), { wear: 1 });
  else w.surface(cover, tint, { wear: 1 });
  const slab = (z0: number, y0: number, z1: number, y1: number) => {
    w.quad([-a - o, y1 + lid, z1], [a + o, y1 + lid, z1], [a + o, y0 + lid, z0], [-a - o, y0 + lid, z0]).quad([a + o, y1, z1], [-a - o, y1, z1], [-a - o, y0, z0], [a + o, y0, z0]);
    w.quad([-a - o, y1, z1], [a + o, y1, z1], [a + o, y1 + lid, z1], [-a - o, y1 + lid, z1]).quad([a + o, y0, z0], [-a - o, y0, z0], [-a - o, y0 + lid, z0], [a + o, y0 + lid, z0]);
    for (const s of [-1, 1]) w.quad([s * (a + o), s > 0 ? y1 : y0, s > 0 ? z1 : z0], [s * (a + o), s > 0 ? y0 : y1, s > 0 ? z0 : z1], [s * (a + o), (s > 0 ? y0 : y1) + lid, s > 0 ? z0 : z1], [s * (a + o), (s > 0 ? y1 : y0) + lid, s > 0 ? z1 : z0]);
  };
  const eave = (o * rise) / (form === 'pitched' ? b : 2 * b);
  if (form === 'pitched') slab(0, tall + rise, b + o, tall - eave), w.push().rotate('y', Math.PI), slab(0, tall + rise, b + o, tall - eave), w.pop();
  else slab(-b - o, back + Math.sign(back - front) * eave, b + o, front + Math.sign(front - back) * eave);
  const top = (z: number) => (form === 'pitched' ? tall + rise * (1 - Math.abs(z) / b) : back + ((front - back) * (z + b)) / (2 * b)) + lid;
  if (r(35) < 0.35) w.prop('tyre', a * (r(36) - 0.5), top(b * 0.4), b * 0.4, { yaw: r(37) * 6 });
  else if (r(35) < 0.6) w.stream('detail').surface(Mat.galvanised, 0x7f7c72, { wear: 1 }).cylinder(a * (r(36) - 0.5), top(0) - 0.1, 0, top(0) + 0.6, 0.06, 0.06, 7, 'none').cylinder(a * (r(36) - 0.5), top(0) + 0.66, 0, top(0) + 0.8, 0.13, 0.03, 7, 'both');
  w.push().translate(0, 0, b);
  w.decal('leak', -a, 0.4, -a + 0.7, front, 0.004, { seed: r(38) }).decal('grime', -a, 0, a, 0.6, 0.004, { seed: r(39) });
  w.pop().pop();
}

/** Lines between posts, with washing on some. */
export function dryingLines(w: MeshWriter, plot: Plot, r: Rnd): void {
  const { hx, hz } = onPlot(w, plot);
  const high = 1.9 + 0.3 * r(20);
  w.stream('detail').surface(Mat.galvanised, 0x86837a, { wear: 1 });
  for (const x of [-hx, hx]) {
    w.cylinder(x, 0, 0, high, 0.025, 0.025, 6, 'none');
    w.box(x - 0.02, high - 0.06, -hz * 0.8, x + 0.02, high - 0.02, hz * 0.8, '');
  }
  const n = 2 + Math.floor(2 * r(21));
  for (let i = 0; i < n; i++) {
    const z = hz * 0.8 * (-1 + (2 * i) / (n - 1));
    w.surface(Mat.rubber, 0x6a675e).tube([[-hx, high, z], [0, high - 0.08, z], [hx, high, z]], 0.012, 3);
    for (let x = -hx + 0.15 + 1.2 * r(30 + i), k = 0; x < hx - 0.4 && r(22) < 0.8; k++) {
      const t = r(40 + i * 9 + k);
      const wide = Math.min(hx - x, 0.35 + 1.3 * t * t);
      if (t < 0.75) cloth(w.surface(Mat.fabric, pick([0xa8a294, 0x7f8c90, 0x9a7f74, 0x8a8f7a, 0xb0a48c] as const, r(60 + i * 9 + k)), { wear: 0.7 }), x, x + wide, high - 0.07, 0.5 + 0.8 * r(70 + k), z, { folds: 1 + wide * 1.5, depth: 0.05, seed: t });
      x += wide + 0.08 + 0.5 * t;
    }
  }
  w.pop();
}

/** Panels on a frame, some gone, tilted all one way. */
export function solarRow(w: MeshWriter, plot: Plot, r: Rnd): void {
  const { hx, hz } = onPlot(w, plot);
  const n = Math.max(1, Math.floor((2 * hx) / 1.06));
  const deep = Math.min(2 * hz, 1.7);
  const lift = 0.3 + 0.5 * r(20);
  const [y0, y1] = [0.25, 0.25 + lift];
  for (let i = 0; i < n; i++) {
    if (r(30 + i) < 0.14) continue;
    const x = -hx + (2 * hx * i) / n;
    const [a, b, f, k] = [x + 0.02, x + 1.02, deep / 2, -deep / 2];
    w.stream('core').surface(Mat.steel, 0x1c2836, { wear: 0.7 }).quad([a, y0, f], [b, y0, f], [b, y1, k], [a, y1, k]);
    w.surface(Mat.galvanised, 0x7f8078, { wear: 1 }).quad([b, y0 - 0.03, f], [a, y0 - 0.03, f], [a, y1 - 0.03, k], [b, y1 - 0.03, k]).quad([a, y0 - 0.03, f], [b, y0 - 0.03, f], [b, y0, f], [a, y0, f]);
    w.stream('detail').box(a + 0.1, 0, k + 0.1, a + 0.14, y1 - 0.03, k + 0.14, 'tb').box(b - 0.14, 0, k + 0.1, b - 0.1, y1 - 0.03, k + 0.14, 'tb').box(a + 0.1, 0, f - 0.14, a + 0.14, y0, f - 0.1, 'tb');
  }
  w.pop();
}

/** What was carried up and never down again: planks, pipes, sheets, drums. */
export function leftovers(w: MeshWriter, plot: Plot, r: Rnd): void {
  const { hx, hz } = onPlot(w, plot);
  const [x, z] = [hx * (r(20) - 0.5), hz * (r(21) - 0.5)];
  const t = r(22);
  w.stream('detail');
  if (t < 0.4) {
    const n = 3 + Math.floor(5 * r(23));
    w.surface(r(24) < 0.6 ? Mat.planks : Mat.rust, r(24) < 0.6 ? 0x7d7160 : 0x6d5748, { wear: 1 });
    for (let i = 0; i < n; i++) {
      const s = r(30 + i);
      const y = Math.floor(i / 3) * 0.08;
      w.push().translate(x, y, z + (i % 3) * 0.24 - 0.24).rotate('y', (s - 0.5) * 0.22).box(-hx * (0.5 + 0.4 * s), 0, 0, hx * (0.5 + 0.4 * r(40 + i)), 0.07, 0.2, '').pop();
    }
  } else if (t < 0.7) {
    for (let i = 0; i < 2 + Math.floor(3 * r(23)); i++) w.prop(pick(['barrel_rusty', 'barrel_plastic', 'crate_wood', 'bucket', 'barrel_steel'] as const, r(30 + i)), x + (r(34 + i) - 0.5) * Math.min(1.6, hx), 0, z + (i - 1) * 0.62, { yaw: r(38 + i) * 6, seed: r(42 + i), wear: 1 });
  } else {
    w.surface(Mat.tarp, pick([0x55666c, 0x5f6552, 0x7a7364] as const, r(23)), { wear: 1 });
    const [a, b, y] = [Math.min(hx, 0.9), Math.min(hz, 0.7), 0.5 + 0.4 * r(24)];
    w.quad([x - a, 0, z + b], [x + a, 0.02, z + b], [x + a * 0.8, y, z], [x - a * 0.7, y * 0.9, z]).quad([x + a, 0.02, z - b], [x - a, 0, z - b], [x - a * 0.7, y * 0.9, z], [x + a * 0.8, y, z]);
    w.tri(w.vertex(x - a, 0, z - b, -1, 0.3, 0, 0, 0), w.vertex(x - a, 0, z + b, -1, 0.3, 0, 1, 0), w.vertex(x - a * 0.7, y * 0.9, z, -1, 0.3, 0, 0.5, 1));
    w.tri(w.vertex(x + a, 0.02, z + b, 1, 0.3, 0, 0, 0), w.vertex(x + a, 0.02, z - b, 1, 0.3, 0, 1, 0), w.vertex(x + a * 0.8, y, z, 1, 0.3, 0, 0.5, 1));
  }
  w.pop();
}
