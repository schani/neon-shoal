import { Mat, type MatId, type MeshWriter } from '../../../../engine';
import { FLOOR_H } from '../../../../model';
import type { RoofCtx } from '../../context';
import { alongEdges, centreFrame, dryingLines, edgeOut, insetBy, leftovers, onPlot, openEdge, rim, type RimLook, type RoofFamily, roofPlan, shade, shed, sitting, solarRow, stairCore, strungLights, tank, TUNGSTEN } from '../common';
import { coatOf, rootsOf } from './cover';
import { bed } from './facade';
import { GLOW, glazing, within } from './glass';
import { concrete, DARK, drumTint, GROW, type Kind, lampOf, type Look, lookFor, PLAIN, rust } from './look';
import { crown, topOf } from './tops';
import { bush, cascade, creeper, green, hedgeRow, overgrow, tree, vineCurtain } from './plants';

type Rnd = (n: number) => number;
const pick = <T>(list: readonly T[], t: number): T => list[Math.floor(t * list.length)]!;

type Use = 'house' | 'leanto' | 'skeleton' | 'tunnel' | 'shed' | 'tank' | 'beds' | 'tree' | 'pergola' | 'frames' | 'lines' | 'solar' | 'junk' | 'wild' | 'sit';
const LEAST: Readonly<Record<Use, readonly [number, number]>> = {
  house: [2.6, 2.2], leanto: [2.2, 1.4], skeleton: [2.6, 2.2], tunnel: [2.8, 1.8], shed: [1.9, 1.7], tank: [1.3, 1.2], beds: [1.8, 1], tree: [1.5, 1.4],
  pergola: [2.4, 1.6], frames: [1.3, 1], lines: [2.4, 1], solar: [2.2, 1.2], junk: [0.8, 0.9], wild: [0.8, 0.9], sit: [1.9, 1.8],
};
/** What each kind of building keeps on its roof. */
const FAMILIES: Readonly<Record<Kind, RoofFamily<Use>>> = {
  gallery: { bare: 0.1, apart: 2.4, small: 'wild', uses: [['beds', 3], ['leanto', 3], ['lines', 2.4], ['sit', 2.4], ['tank', 2], ['shed', 1.5], ['wild', 1]] },
  glass: { bare: 0.05, apart: 2.7, small: 'wild', uses: [['house', 5], ['leanto', 2.4], ['tunnel', 1.4], ['beds', 1.4], ['tank', 1]] },
  grid: { bare: 0.14, apart: 2.8, small: 'wild', uses: [['house', 3], ['solar', 2], ['tank', 2], ['wild', 2], ['skeleton', 1.4], ['shed', 1], ['tree', 2.4]] },
  panels: { bare: 0.16, apart: 2.6, small: 'junk', uses: [['tunnel', 2.4], ['shed', 2], ['tank', 1.6], ['sit', 1.6], ['lines', 1.4], ['solar', 1]] },
  loggia: { bare: 0.08, apart: 2.6, small: 'wild', uses: [['tree', 4], ['pergola', 2.6], ['house', 1.6], ['beds', 2], ['wild', 1.4], ['sit', 1.4]] },
  ribbon: { bare: 0.12, apart: 2.9, small: 'wild', uses: [['tunnel', 4], ['frames', 2], ['house', 1.6], ['tank', 1.2], ['beds', 1]] },
  frame: { bare: 0.15, apart: 2.4, small: 'junk', uses: [['junk', 2.4], ['shed', 2], ['skeleton', 2], ['tunnel', 1.6], ['tree', 3], ['tank', 1]] },
  boxes: { bare: 0.1, apart: 2.3, small: 'junk', uses: [['shed', 2.4], ['house', 2.4], ['lines', 2], ['sit', 2], ['tree', 1.8], ['frames', 1.2]] },
};
/** Low enough for a string of bulbs above. */
const LOW: readonly Use[] = ['beds', 'lines', 'frames', 'junk', 'wild', 'sit', 'solar', 'pergola'];
const FLOORS: readonly (readonly [MatId, number])[] = [[Mat.mossConcrete, 0x62665a], [Mat.stainedConcrete, 0x6d6c64], [Mat.bitumen, 0x54534b], [Mat.paving, 0x6a6a62], [Mat.stainedConcrete, 0x7a766a]];

/** How its edge is made: a wall, a kerb with a railing, or boards on posts. */
interface Edge {
  height: number;
  rail: 'none' | 'pipe' | 'cables' | 'boards';
  thick: number;
  cap: RimLook['cap'];
}
function edgeFor(k: Look): Edge {
  const [t, v, u] = [k.rnd(150), k.rnd(151), k.rnd(153)];
  const color = shade(0x7c7b70, 0.2 * (u - 0.5));
  // No more than a slab that stands out over the wall.
  if (t < 0.24) return { height: 0.03 + 0.06 * v, rail: v < 0.5 ? 'none' : 'cables', thick: 0.3, cap: { color: k.frameColor, thick: 0.1 + 0.08 * u, lip: 0.22 + 0.3 * k.rnd(154) } };
  const cap = k.rnd(154) < 0.6 ? { color, thick: 0.05 + 0.05 * u, lip: 0.02 + 0.05 * k.rnd(148) } : null;
  if (t < 0.6) return { height: 0.35 + 0.85 * v, rail: 'none', thick: 0.09 + 0.12 * u, cap };
  return { height: 0.12 + 0.22 * v, rail: t < 0.76 ? 'pipe' : t < 0.88 ? 'cables' : 'boards', thick: 0.12 + 0.08 * u, cap };
}

export function rooftop(w: MeshWriter, c: RoofCtx): void {
  const k = lookFor(c);
  const edge = edgeFor(k);
  const [floor, tint] = FLOORS[Math.floor(k.rnd(152) * FLOORS.length)]!;
  w.stream('core').surface(floor, tint, { wear: 1 }).slab(c.foot, c.y);
  const top = topOf(c, k);
  const covered = top === 'flat' || top === 'stairs' ? [] : crown(w, c, k, top);
  rim(w, c, { ...edge, mat: k.frame, color: k.frameColor, worn: edge.cap && edge.cap.lip > 0.2 ? 0.2 : 0.75 }, covered);
  for (let e = 0; e < 4; e++) {
    if (c.edges[e] !== 'open' || covered.includes(e)) continue;
    if (edge.rail !== 'none') fence(w, c, k, e, edge);
    overhang(w, c, k, e, edge.height);
  }
  if (covered.length) return alongEdges(w, c, covered);
  if (c.reserved || c.headroom < 4.5) return;
  let margin = 0.45;
  const hedged: number[] = [];
  const core = top === 'stairs' ? openEdge(c, Math.floor(4 * c.crnd(173))) : -1;
  let deep = 0;
  if (core >= 0) {
    const l = Math.hypot(c.foot[core * 2]! - c.foot[((core + 1) % 4) * 2]!, c.foot[core * 2 + 1]! - c.foot[((core + 1) % 4) * 2 + 1]!);
    deep = stairCore(w, c, core, (n) => c.crnd(260 + n), 0.35, l - 0.35, { mat: k.infill, color: k.infillColor, trim: shade(k.frameColor, -0.08), paint: k.paint });
    hedged.push(core);
  }
  for (let e = 0; e < 4; e++) {
    if (e === core || c.edges[e] !== 'open' || c.frnd(e, 36) > 0.5 * k.grown) continue;
    hedge(w, c, k, e);
    hedged.push(e);
    margin = 0.95;
  }
  alongEdges(w, c, hedged);
  let { hx, hz } = centreFrame(w, insetBy(c.foot, (e) => (e === core ? deep + 0.3 : margin)), c.y, 0);
  if (hx < hz) {
    [hx, hz] = [hz, hx];
    w.rotate('y', Math.PI / 2);
  }
  for (let i = 0; i < 4; i++) {
    const s = c.rnd(30 + i);
    const [x, z, d] = [-hx + (2 * hx - 1.4) * s, -hz + (2 * hz - 1) * c.rnd(34 + i), 0.7 + 1.5 * c.rnd(38 + i)];
    w.groundDecal(s < 0.4 ? 'moss' : s < 0.7 ? 'puddle' : 'grime', x, z, x + d, z + d * 0.8, 0.01, { seed: s });
  }
  // Nothing tall under the beams of an unfinished storey.
  const plan = roofPlan(c, FAMILIES[k.kind], hx, hz, LEAST).filter(({ use }) => top !== 'bare' || LOW.includes(use));
  if (plan.length && c.rnd(42) < 0.65 && hx > 1.6 && plan.every(({ use }) => LOW.includes(use))) strungLights(w, hx, hz, c.rnd, k.rnd(166) < 0.6 ? TUNGSTEN : k.rnd(166) < 0.8 ? 0xff9a6a : GROW);
  for (const { use, plot, r } of plan) {
    if (use === 'tank') tank(w, plot, r);
    else if (use === 'sit') sitting(w, plot, r);
    else if (use === 'shed') shed(w, plot, r, { wall: k.infill, color: k.infillColor, paint: k.paint });
    else if (use === 'lines') dryingLines(w, plot, r);
    else if (use === 'solar') solarRow(w, plot, r);
    else if (use === 'junk') leftovers(w, plot, r);
    else {
      const { hx: a, hz: b } = onPlot(w, plot);
      if (use === 'house') glasshouse(w, k, a, b, r);
      else if (use === 'leanto') leanTo(w, k, a, b, r);
      else if (use === 'skeleton') skeleton(w, k, a, b, r);
      else if (use === 'tunnel') tunnel(w, k, a, b, r);
      else if (use === 'beds') beds(w, k, a, b, r);
      else if (use === 'tree') grove(w, k, a, b, r, c.headroom);
      else if (use === 'pergola') pergola(w, k, a, b, r);
      else if (use === 'frames') coldFrames(w, a, b, r);
      else overgrow(w, -a, -b, a, b, 0, r(20)), hedgeRow(w, -a, a, 0, -b * 0.3, r(21), 0.7 + 0.5 * k.grown);
      w.pop();
    }
  }
}

/** Railing on a low kerb. */
function fence(w: MeshWriter, c: RoofCtx, k: Look, e: number, { height, rail }: Edge): void {
  const l = edgeOut(w, c.foot, e, c.y);
  const [x0, x1, y, top] = [0.08, l - 0.08, height, 1.02 + 0.2 * k.rnd(155)];
  if (x1 - x0 < 0.6) return;
  const z = -0.1;
  const n = Math.max(1, Math.round((x1 - x0) / (1.1 + 0.6 * k.rnd(156))));
  rust(w.stream('detail'));
  for (let i = 0; i <= n; i++) {
    const x = x0 + ((x1 - x0) * i) / n;
    w.box(x - 0.022, y, z - 0.022, x + 0.022, top, z + 0.022, 'b');
  }
  if (rail === 'pipe') for (const t of [0.5, 1]) w.tube([[x0, y + (top - y) * t, z], [x1, y + (top - y) * t, z]], 0.02, 5);
  else if (rail === 'cables') for (let i = 0; i < 5; i++) w.tube([[x0, y + 0.1 + (top - y - 0.13) * (i / 4), z], [x1, y + 0.1 + (top - y - 0.13) * (i / 4), z]], i < 4 ? 0.007 : 0.018, 3);
  else {
    for (let i = 0; i < n; i++) {
      const s = c.rnd(120 + e * 12 + i);
      if (s < 0.12) continue;
      w.surface(s < 0.6 ? Mat.planks : Mat.rustCorrugated, s < 0.6 ? 0x7b7060 : 0xffffff, { wear: 1 }).box(x0 + ((x1 - x0) * i) / n, y + 0.05, z + 0.022, x0 + ((x1 - x0) * (i + 1)) / n, top - 0.1 + 0.25 * s, z + 0.045, '');
    }
  }
}

/** Trough of soil behind the parapet with shrubs grown taller than it. */
function hedge(w: MeshWriter, c: RoofCtx, k: Look, e: number): void {
  const l = edgeOut(w, c.foot, e, c.y);
  const [x0, x1] = [0.55, l - 0.55];
  if (x1 - x0 < 1.2) return;
  const [z0, z1] = [-0.78, -0.18];
  const s = c.frnd(e, 37);
  w.stream('detail').surface(s < 0.5 ? Mat.planks : Mat.rust, s < 0.5 ? 0x746a5b : 0x74594a, { wear: 0.95 }).box(x0, 0, z0, x1, 0.5, z1, 'btf');
  w.surface(Mat.soil, 0x43372b).quad([x0, 0.44, z1], [x1, 0.44, z1], [x1, 0.44, z0], [x0, 0.44, z0]);
  hedgeRow(w, x0, x1, 0.42, -0.36, s, 1.35);
  hedgeRow(w, x0, x1, 0.42, -0.62, s + 0.37, 1.2);
  const n = Math.max(1, Math.round((x1 - x0) / 1.7));
  for (let i = 0; i < n; i++) {
    const t = c.rnd(100 + e * 10 + i);
    if (t > 0.45 + 0.5 * k.grown) continue;
    const name = (['shrub', 'pachira_tall', 'shrub_tall', 'shrub', 'fern_large', 'anthurium'] as const)[Math.floor(t * 23) % 6]!;
    w.prop(name, x0 + ((x1 - x0) * (i + 0.5)) / n, 0.42, -0.48, { yaw: t * 40, seed: t, scale: 0.75 + 0.3 * ((t * 7) % 1) });
  }
}

/** What spills over the parapet, and the hoppers that drain the roof through it. */
function overhang(w: MeshWriter, c: RoofCtx, k: Look, e: number, high: number): void {
  const l = edgeOut(w, c.foot, e, c.y);
  const [i, j] = [e * 2, ((e + 1) % 4) * 2];
  const at = (x: number) => [c.foot[j]! + ((c.foot[i]! - c.foot[j]!) * x) / l, c.foot[j + 1]! + ((c.foot[i + 1]! - c.foot[j + 1]!) * x) / l] as const;
  const coat = coatOf(rootsOf(c, k, c.y - FLOOR_H), at, c.y);
  // Over the coping and down the other side.
  creeper(w, l, high + 0.35, { ...coat, front: () => 0.06, clear: [] }, c.frnd(e, 31), k.rnd(140));
  // Where it is thick it closes over the coping.
  for (let x = 0.2; x < l; x += 0.38) if (coat.cover(x, high) > 0.18) bush(w, x, high - 0.05, -0.1, c.frnd(e, 40) * 30 + x, 0.75, green(k.rnd(140)));
  // Hanging gardens: the beds on some roofs have grown far down the wall.
  if (k.rnd(167) < 0.4 && c.frnd(e, 38) < 0.7) cascade(w, 0.1, l - 0.1, high, 0.09, 1.2 + 4.5 * k.grown * k.rnd(168), c.frnd(e, 39), green(k.rnd(140)));
  concrete(w.stream('core'), k);
  for (let i = 0; i < 2; i++) {
    const t = c.frnd(e, 34 + i);
    w.decal(t < 0.6 ? 'leak' : 'moss', (l - 0.8) * ((i + t) / 2), 0, (l - 0.8) * ((i + t) / 2) + 0.8, high, 0.002, { seed: t });
  }
}

/** Gabled greenhouse, some with a lantern along the ridge. Ridge along x. */
function glasshouse(w: MeshWriter, k: Look, hx: number, hz: number, r: Rnd): void {
  const [a, b] = [hx, Math.min(hz, 0.95 + 1.3 * r(39))];
  const [base, eave] = [0.15 + 0.6 * r(42), 1.7 + 1.1 * r(43)];
  const pitch = 0.35 + 0.65 * r(44);
  const up = Math.hypot(b, b * pitch);
  const lean = Math.atan2(b, b * pitch);
  const s = r(35);
  const lamp = s < 0.88 ? lampOf(k, r(34)) : null;
  const vent = r(45) < 0.45;
  const pane = 0.45 + 0.4 * r(46);
  const q = (n: number) => (i: number) => r(200 + n * 60 + (i % 60));
  const broken = 0.03 + 0.45 * r(47) ** 2;
  const sort = r(36);
  if (r(48) < 0.5) concrete(w.stream('core'), k);
  else w.stream('core').surface(Mat.brick, 0x8f7568, { wear: 0.9 });
  w.box(-a, 0, -b, a, base, b, 'bt');
  for (const side of [0, 1]) {
    w.push().rotate('y', side * Math.PI);
    w.push().translate(0, 0, b);
    glazing(w, -a, base, a, eave, { lamp, rnd: q(side), broken, pane, sort });
    w.pop();
    // Slope, up to the lantern.
    w.push().translate(0, eave, b).rotate('x', -lean);
    glazing(w, -a, 0, a, up - (vent ? 0.42 : 0), { lamp, rnd: q(2 + side), broken: broken * 1.3, shine: false, pane, sort });
    w.pop();
    // Gable end.
    w.push().translate(a, 0, 0).rotate('y', Math.PI / 2);
    glazing(w, -b, base, b, eave, { lamp, rnd: q(4 + side), broken, shine: false, pane, sort });
    gable(w, b, eave, pitch, sort);
    w.pop().pop();
  }
  const top = eave + b * pitch;
  if (vent) {
    // Louvred sides under a cap of sheet zinc.
    w.stream('core').surface(Mat.grate, 0x4a4238, { wear: 0.9 }).box(-a, top - 0.3, -0.33, a, top + 0.02, 0.33, 'tb');
    w.surface(Mat.galvanised, 0x8a877c, { wear: 1 });
    for (const q of [-1, 1]) w.quad([-q * (a + 0.08), top, q * 0.46], [q * (a + 0.08), top, q * 0.46], [q * (a + 0.08), top + 0.2, 0], [-q * (a + 0.08), top + 0.2, 0]);
  } else rust(w.stream('detail')).box(-a - 0.03, top - 0.04, -0.05, a + 0.03, top + 0.05, 0.05, '');
  rust(w.stream('detail')).box(-a - 0.04, eave - 0.05, -b - 0.05, a + 0.04, eave + 0.04, b + 0.05, 'tb');
  if (lamp !== null) within(w, eave + 0.3, lamp, 70);
  if (r(37) < 0.5) w.prop('barrel_plastic', a + 0.02, 0, b + 0.05, { yaw: s * 9, seed: s, tint: drumTint(s) });
  if (r(49) < 0.4) w.anchor('steam', 0, top + 0.3, 0, 0.8, 0xdfe6ea);
}

/** Glass triangle over a gable wall. */
function gable(w: MeshWriter, b: number, y: number, pitch: number, sort: number): void {
  w.stream('core').surface(Mat.glasshouse, DARK, { wear: 1, seed: sort });
  const i = w.vertex(-b, y, 0, 0, 0, 1, 0, 0);
  w.vertex(b, y, 0, 0, 0, 1, b * 2, 0);
  w.vertex(0, y + b * pitch, 0, 0, 0, 1, b, b * pitch);
  w.tri(i, i + 1, i + 2);
  rust(w.stream('detail'));
  for (const s of [-1, 1]) w.push().translate(s * b, y, 0).rotate('z', s > 0 ? Math.PI - Math.atan(pitch) : Math.atan(pitch)).box(0, -0.03, -0.02, Math.hypot(b, b * pitch), 0.03, 0.07, 'k').pop();
  for (const x of [-b / 2, 0, b / 2]) w.box(x - 0.012, y, 0, x + 0.012, y + (b - Math.abs(x)) * pitch, 0.04, 'ktb');
}

/** Glass on one slope against a wall of brick or board. */
function leanTo(w: MeshWriter, k: Look, a: number, hz: number, r: Rnd): void {
  const b = Math.min(hz, 0.7 + 0.6 * r(39));
  const [base, eave, back] = [0.2 + 0.5 * r(42), 1.5 + 0.5 * r(43), 2.3 + 0.8 * r(44)];
  const s = r(35);
  const lamp = s < 0.8 ? lampOf(k, r(34)) : null;
  const pane = 0.45 + 0.4 * r(46);
  const look = { lamp, broken: 0.04 + 0.4 * r(47) ** 2, pane, sort: r(36) };
  w.stream('core').surface(k.infill, k.infillColor, { wear: 0.9 }).box(-a, 0, -b - 0.15, a, back + 0.1, -b, 'b').box(-a, 0, -b, a, base, b, 'bkt');
  w.push().translate(0, 0, b);
  glazing(w, -a, base, a, eave, { ...look, rnd: (i) => r(200 + (i % 60)) });
  w.pop();
  w.push().translate(0, eave, b).rotate('x', -Math.atan2(2 * b, back - eave));
  glazing(w, -a, 0, a, Math.hypot(2 * b, back - eave), { ...look, rnd: (i) => r(260 + (i % 60)), shine: false });
  w.pop();
  for (const side of [-1, 1]) {
    w.push().translate(side * a, 0, 0).rotate('y', (side * Math.PI) / 2);
    glazing(w, -b, base, b, eave, { ...look, rnd: (i) => r(320 + (i % 60) + side), shine: false });
    w.stream('core').surface(Mat.glasshouse, DARK, { wear: 1, seed: look.sort });
    w.tri(w.vertex(-b, eave, 0, 0, 0, 1, 0, 0), w.vertex(b, eave, 0, 0, 0, 1, b * 2, 0), w.vertex(side > 0 ? b : -b, back, 0, 0, 0, 1, side > 0 ? b * 2 : 0, back - eave));
    w.pop();
  }
  rust(w.stream('detail')).box(-a - 0.03, eave - 0.04, b - 0.04, a + 0.03, eave + 0.04, b + 0.06, '');
}

/** Greenhouse that lost its glass: rusted ribs, and what outgrew them. */
function skeleton(w: MeshWriter, k: Look, a: number, hz: number, r: Rnd): void {
  const b = Math.min(hz, 0.95 + 1.1 * r(39));
  const [base, eave, top] = [0.2 + 0.3 * r(42), 1.6 + 0.7 * r(43), 2.6 + 0.9 * r(44)];
  concrete(w.stream('core'), k);
  for (const z of [-b, b - 0.12]) w.box(-a, 0, z, a, base, z + 0.12, 'b');
  const n = Math.max(2, Math.round((2 * a) / 0.95));
  rust(w.stream('detail'));
  const t = 0.022;
  for (let i = 0; i <= n; i++) {
    const x = -a + (2 * a * i) / n;
    if (i && i < n && r(50 + i) < 0.15) continue;
    for (const z of [-b, b]) {
      w.box(x - t, base, z - t, x + t, eave, z + t, 'tb');
      if (r(60 + i) > 0.12) w.tube([[x, eave, z], [x, top, 0]], t, 4);
    }
  }
  for (const z of [-b, b]) for (const y of [(base + eave) / 2, eave]) w.box(-a, y - t, z - t, a, y + t, z + t, '');
  w.box(-a, top - t, -t, a, top + t, t, '');
  // One corner still has some of it.
  w.push().translate(0, 0, b);
  const m = -a + 2 * a * (0.25 + 0.4 * r(45));
  glazing(w, -a, base, m, eave, { lamp: null, rnd: (i) => r(200 + (i % 60)), broken: 0.4 });
  w.pop();
  hedgeRow(w, -a + 0.2, a - 0.2, 0.05, -b * 0.4, r(46), 1.5);
  hedgeRow(w, -a + 0.2, a - 0.2, 0.05, b * 0.4, r(47), 1.2);
  for (let i = 0; i < 2; i++) w.prop(r(70 + i) < 0.5 ? 'shrub_tall' : 'pachira_tall', a * (r(72 + i) * 1.4 - 0.7), 0, b * (r(74 + i) - 0.5), { yaw: r(76 + i) * 6, seed: r(78 + i), scale: 1 + 0.5 * r(80 + i) });
}

/** Polythene over hoops, slack and torn, open at one end. */
function tunnel(w: MeshWriter, k: Look, a: number, hz: number, r: Rnd): void {
  const b = Math.min(hz, 0.85 + 0.75 * r(39));
  const tall = b * (0.95 + 0.4 * r(40));
  const n = Math.max(2, Math.round((2 * a) / (0.9 + 0.5 * r(41))));
  const parts = 8;
  const arc = (i: number, sag = 1): readonly [number, number] => {
    const t = (i / parts) * Math.PI;
    return [Math.sin(t) ** 0.8 * tall * sag, -Math.cos(t) * b * (0.97 + 0.03 * sag)];
  };
  rust(w.stream('detail'));
  for (let i = 0; i <= n; i++) w.tube(Array.from({ length: parts + 1 }, (_, j) => [-a + (2 * a * i) / n, ...arc(j)] as const), 0.018, 4);
  w.box(-a, tall - 0.02, -0.02, a, tall + 0.02, 0.02, '');
  const tint = shade(0x9aa096, -0.35 * r(42));
  // Some were glazed later, and lit.
  const lamp = r(33) < 0.6 ? lampOf(k, r(34)) : null;
  for (let i = 0; i < n; i++) {
    const s = r(50 + i);
    if (s < 0.16) continue;
    const [x0, x1] = [-a + (2 * a * i) / n, -a + (2 * a * (i + 1)) / n];
    const stop = s < 0.32 ? 4 : parts;
    w.stream('core').surface(Mat.tarp, shade(tint, 0.12 * (s - 0.5)), { wear: 1 });
    for (let j = 0; j < stop; j++) {
      const [[y0, z0], [y1, z1]] = [arc(j, 1.015), arc(j + 1, 1.015)];
      const m = (x0 + x1) / 2;
      const [[p0, q0], [p1, q1]] = [arc(j, 0.965), arc(j + 1, 0.965)];
      // Slack between the hoops, inside and out.
      for (const [u, v, f] of [[x0, m, 0], [m, x1, 1]] as const) {
        const [ya, za, yb, zb, yc, zc, yd, zd] = f ? [p0, q0, y0, z0, y1, z1, p1, q1] : [y0, z0, p0, q0, p1, q1, y1, z1];
        if (lamp !== null) w.surface(Mat.glasshouse, lamp, { wear: 1, seed: 0.75 + 0.24 * r(36), glow: GLOW });
        w.quad([v, yb, zb], [u, ya, za], [u, yd, zd], [v, yc, zc], lamp === null ? undefined : [(2 * i + f + 1) * 0.62, j * 0.575, (2 * i + f) * 0.62, (j + 1) * 0.575]);
        if (lamp === null) w.quad([u, ya - 0.01, za], [v, yb - 0.01, zb], [v, yc - 0.01, zc], [u, yd - 0.01, zd]);
      }
    }
  }
  bed(w, -a + 0.1, 0, -b * 0.75, 2 * a - 0.3, b * 0.55, 0.3, r(43), k.grown, r(49) < 0.5);
  hedgeRow(w, -a + 0.1, a - 0.2, 0.05, b * 0.45, r(44), 1);
  if (lamp !== null) within(w, tall + 0.35, lamp, 55);
}

/** Trees in a kerbed bed, or in what is left of a light well. */
function grove(w: MeshWriter, k: Look, hx: number, hz: number, r: Rnd, headroom: number): void {
  const s = r(40);
  const [a, b, high] = [Math.min(1.3, hx), Math.min(1.1, hz), 0.35 + 0.45 * r(41)];
  if (r(42) < 0.5) concrete(w.stream('core'), k);
  else w.stream('core').surface(r(42) < 0.75 ? Mat.rust : Mat.planks, r(42) < 0.75 ? 0x74594a : 0x786d5c, { wear: 1 });
  w.box(-a, 0, -b, a, high, -b + 0.12, 'b').box(-a, 0, b - 0.12, a, high, b, 'b').box(-a, 0, -b + 0.12, -a + 0.12, high, b - 0.12, 'bkf').box(a - 0.12, 0, -b + 0.12, a, high, b - 0.12, 'bkf');
  w.surface(Mat.moss, 0x66704a).quad([-a, high - 0.1, b], [a, high - 0.1, b], [a, high - 0.1, -b], [-a, high - 0.1, -b]);
  tree(w, (r(43) - 0.5) * a * 0.6, high - 0.12, 0, Math.min(3.2 + 3.8 * s, headroom - 0.8), s);
  hedgeRow(w, -a + 0.2, a - 0.2, high - 0.1, b - 0.3, s, 1.1);
  hedgeRow(w, -a + 0.2, a - 0.2, high - 0.1, -b + 0.35, s + 0.3, 1.2);
  if (r(45) < 0.6) {
    // A lamp among the ferns, turned up into the leaves.
    const [x, z, color] = [a * (r(46) - 0.5), (b - 0.3) * (r(47) < 0.5 ? -1 : 1), r(48) < 0.55 ? TUNGSTEN : lampOf(k, r(49))];
    w.surface(Mat.neon, color, { glow: 0.45 }).cylinder(x, high - 0.1, z, high + 0.12, 0.05, 0.05, 7, 'both');
    w.light('point', x, high + 0.35, z, { color, power: 60, w: 0.1 });
  }
  if (r(44) < 0.35 && hz > b + 0.4) w.prop('bench_street', 0, 0, b + 0.35, { seed: s, wear: 1, scale: 0.8 });
}

/** Rows of raised beds, hoops with torn netting over one of them. */
function beds(w: MeshWriter, k: Look, hx: number, hz: number, r: Rnd): void {
  const n = Math.max(1, Math.floor((hz * 2 + 0.3) / (1.15 + 0.4 * r(45))));
  const step = (hz * 2) / n;
  for (let i = 0; i < n; i++) {
    const s = r(50 + i);
    if (n > 1 && s > 0.88) continue;
    const [z, x, deep] = [-hz + step * i + 0.1, -hx + s * 0.5, 0.55 + 0.3 * r(54 + i)];
    const long = hx * 2 - 0.2 - s * 1.3 * r(58 + i);
    bed(w, x, 0, z, long, deep, 0.25 + 0.35 * r(62 + i), s, k.grown, r(66 + i) < 0.4);
    if (s < 0.3) hoops(w, x, z, long, deep, 0.4);
  }
  const s = r(56);
  if (s < 0.6) w.prop(s < 0.3 ? 'barrel_plastic' : 'barrel_steel', hx - 0.3, 0, hz - 0.3, { seed: s, yaw: s * 6, tint: drumTint(s), wear: 0.9 });
}

function hoops(w: MeshWriter, x: number, z: number, long: number, deep: number, y: number): void {
  const n = Math.max(2, Math.round(long / 0.8));
  const arc = (i: number) => {
    const a = (i / 6) * Math.PI;
    return [y + Math.sin(a) * 0.62, z + deep / 2 - Math.cos(a) * (deep / 2)] as const;
  };
  w.stream('detail').surface(Mat.galvanised, 0x8f8c82, { wear: 0.9 });
  for (let k = 0; k <= n; k++) w.tube(Array.from({ length: 7 }, (_, i) => [x + (long * k) / n, ...arc(i)] as const), 0.011, 4);
  // Shade cloth pulled over part of them.
  w.stream('core').surface(Mat.tarp, 0x5d6a5c, { wear: 1 });
  const x1 = x + (long * Math.ceil(n * 0.55)) / n;
  for (let i = 1; i < 6; i++) {
    const [[y0, z0], [y1, z1]] = [arc(i - 1), arc(i)];
    w.quad([x1, y0 + 0.01, z0], [x, y0 + 0.01, z0], [x, y1 + 0.01, z1], [x1, y1 + 0.01, z1]).quad([x, y0, z0], [x1, y0, z0], [x1, y1, z1], [x, y1, z1]);
  }
}

/** Beams on posts with everything that climbs, a bench in the shade under them. */
function pergola(w: MeshWriter, k: Look, a: number, b: number, r: Rnd): void {
  const y = 2.1 + 0.5 * r(33);
  const steel = r(34) < 0.5;
  w.stream('detail').surface(steel ? Mat.rust : Mat.timber, steel ? 0x7a5a45 : 0x6f6455, { wear: 1 });
  const t = steel ? 0.03 : 0.055;
  const n = Math.max(1, Math.round((2 * a) / (1.8 + 0.8 * r(35))));
  for (let i = 0; i <= n; i++) for (const z of [-b, b]) w.box(-a + (2 * a * i) / n - t, 0, z - t, -a + (2 * a * i) / n + t, y, z + t, 'tb');
  for (const z of [-b, b]) w.box(-a - 0.2, y, z - t, a + 0.2, y + 0.12, z + t, '');
  const m = Math.round((2 * a) / 0.6);
  for (let i = 0; i <= m; i++) if (r(50 + i) > 0.14) w.box(-a + (2 * a * i) / m - 0.025, y + 0.12, -b - 0.25, -a + (2 * a * i) / m + 0.025, y + 0.2, b + 0.25, '');
  // Thick at the post it climbed, thin at the far end.
  const from = r(36) < 0.5 ? -1 : 1;
  const count = Math.round(4 * a * b * (0.7 + 1.3 * k.grown));
  for (let i = 0; i < count; i++) {
    const q = r(80 + i * 3) ** (1.6 - 0.6 * k.grown);
    bush(w, from * a * (1 - 2 * q), y + 0.12, b * (2 * r(81 + i * 3) - 1), r(82 + i * 3), 0.9 + 0.5 * (1 - q), green(r(37)));
  }
  for (const z of [-1, 1]) {
    w.push().rotate('y', z < 0 ? Math.PI : 0);
    const wide = a * (0.4 + 0.8 * k.grown * r(38 + z));
    vineCurtain(w, z * from < 0 ? -a : a - wide, y + 0.16, b + 0.1, wide, 0.5 + 1.3 * k.grown, r(40 + z), green(r(37)));
    w.pop();
  }
  const s = r(30);
  if (s < 0.7) w.prop('bench_street', 0, 0, -b * 0.4, { seed: s, wear: 1, scale: 0.8 }).anchor('seat', -0.4, 0.4, -b * 0.4 + 0.05);
  if (s > 0.4) w.prop(s < 0.7 ? 'chair_bistro' : 'chair_plastic', a * 0.55, 0, b * 0.2, { yaw: 3 + s * 2, seed: s, wear: 0.9 });
  if (s > 0.55) {
    const color = pick([0xffd9a8, 0xff9a7a, 0xffb0e0] as const, r(31));
    for (let i = 0; i < 2; i++) w.prop(r(32) < 0.5 ? 'lantern_paper' : 'lantern_paper_long', a * (i - 0.5), y, b * (r(20 + i) - 0.5), { seed: r(22 + i), tint: color, glow: 1 });
    w.light('point', 0, y - 0.4, 0, { color, power: 45, w: 0.4 });
  } else if (s < 0.35) {
    w.stream('detail').surface(Mat.neon, PLAIN, { glow: 0.42 }).cylinder(0, y - 0.22, 0, y - 0.1, 0.05, 0.05, 7, 'both');
    w.light('point', 0, y - 0.3, 0, { color: PLAIN, power: 45, w: 0.1 });
  }
}

/** Low glass boxes on the floor for seedlings. */
function coldFrames(w: MeshWriter, hx: number, hz: number, r: Rnd): void {
  for (let i = 0, x = -hx; i < 5; i++) {
    const s = r(61 + i);
    const [wide, deep] = [0.9 + 0.9 * s, Math.min(2 * hz, 0.8 + 0.7 * r(66 + i))];
    if (x + wide > hx + 0.05) break;
    const z = -hz + (2 * hz - deep) * r(71 + i);
    const [low, high] = [0.18 + 0.16 * r(76), 0.42 + 0.25 * r(77)];
    w.stream('detail').surface(Mat.planks, shade(0x7a6f60, (s - 0.5) * 0.6), { wear: 1 }).box(x, 0, z, x + wide, low, z + deep, 'tb');
    w.quad([x, low, z + deep], [x, low, z], [x, high, z], [x, high, z]).quad([x + wide, low, z], [x + wide, low, z + deep], [x + wide, high, z], [x + wide, high, z]).quad([x + wide, low, z], [x, low, z], [x, high, z], [x + wide, high, z]);
    w.push().translate(x, low, z + deep).rotate('x', -Math.atan2(deep, high - low));
    w.stream('core').surface(Mat.glasshouse, DARK, { seed: s, wear: 0.9 }).rect(0, 0, wide, Math.hypot(deep, high - low), 0.01, [0, 0, wide, 1.15]);
    rust(w.stream('detail'));
    for (let j = 0; j <= 2; j++) w.box((wide * j) / 2 - 0.02, 0, 0.01, (wide * j) / 2 + 0.02, Math.hypot(deep, high - low), 0.05, 'k');
    w.pop();
    x += wide + 0.2 + 0.4 * s;
  }
  w.prop('bucket', hx - 0.3, 0, -hz + 0.3, { yaw: r(78) * 6 });
}
