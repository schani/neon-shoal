import { Mat, type MatId, type MeshWriter } from '../../../../engine';
import { FLOOR_H } from '../../../../model';
import type { RoofCtx } from '../../context';
import { alongEdges, centreFrame, dryingLines, edgeOut, goesOn, insetBy, landmarkAt, leftovers, onPlot, openEdge, pick, rim, type RimLook, type RoofFamily, roofPlan, shade, shed, sitting, solarRow, type Stand, stairCore, strungLights, tank, TUNGSTEN } from '../common';
import { coatOf, rootsOf } from './cover';
import { bed } from './facade';
import { GREENHOUSE, greenhouse } from './greenhouses';
import { concrete, DARK, drumTint, GROW, type Kind, lampOf, type Look, lookFor, PLAIN, rust } from './look';
import { canopyPitch, crown, topOf } from './tops';
import { bush, cascade, creeper, green, hedgeRow, overgrow, tree, vineCurtain } from './plants';

type Rnd = (n: number) => number;

type Use = 'shed' | 'tank' | 'beds' | 'tree' | 'pergola' | 'frames' | 'lines' | 'solar' | 'junk' | 'wild' | 'sit';
const LEAST: Readonly<Record<Use, readonly [number, number]>> = {
  shed: [1.9, 1.7], tank: [1.3, 1.2], beds: [1.8, 1], tree: [1.5, 1.4],
  pergola: [2.4, 1.6], frames: [1.3, 1], lines: [2.4, 1], solar: [2.2, 1.2], junk: [0.8, 0.9], wild: [0.8, 0.9], sit: [1.9, 1.8],
};
/** What each kind of building keeps on its roof. */
const FAMILIES: Readonly<Record<Kind, RoofFamily<Use>>> = {
  gallery: { bare: 0.1, apart: 2.4, small: 'wild', uses: [['beds', 4], ['lines', 2.4], ['sit', 2.4], ['tank', 2], ['shed', 1.5], ['wild', 1]] },
  glass: { bare: 0.05, apart: 2.7, small: 'wild', uses: [['beds', 4], ['frames', 2.4], ['tree', 2], ['pergola', 1.4], ['tank', 1.4], ['wild', 1]] },
  grid: { bare: 0.14, apart: 2.8, small: 'wild', uses: [['beds', 2.4], ['solar', 2], ['tank', 2], ['wild', 2], ['shed', 1], ['tree', 2.4]] },
  panels: { bare: 0.16, apart: 2.6, small: 'junk', uses: [['beds', 2], ['frames', 1], ['shed', 2], ['tank', 1.6], ['sit', 1.6], ['lines', 1.4], ['solar', 1]] },
  loggia: { bare: 0.08, apart: 2.6, small: 'wild', uses: [['tree', 4], ['pergola', 2.6], ['beds', 3], ['wild', 1.4], ['sit', 1.4]] },
  ribbon: { bare: 0.12, apart: 2.9, small: 'wild', uses: [['beds', 4], ['frames', 2.4], ['tank', 1.2], ['tree', 1.4], ['sit', 1]] },
  frame: { bare: 0.15, apart: 2.4, small: 'junk', uses: [['junk', 2.4], ['shed', 2], ['wild', 2], ['beds', 1.6], ['tree', 3], ['tank', 1]] },
  boxes: { bare: 0.1, apart: 2.3, small: 'junk', uses: [['shed', 2.4], ['pergola', 1.6], ['lines', 2], ['sit', 2], ['tree', 1.8], ['frames', 1.2]] },
};
/** What is carried up to the lid of a storey set back. */
const LID: RoofFamily<Use> = { bare: 0.1, apart: 2, small: 'tank', uses: [['tree', 4], ['tank', 2.4], ['beds', 2.4], ['frames', 1.4], ['solar', 1.4], ['junk', 0.8]] };
/** What grows and is used under the beams of an unfinished storey: nothing tall. */
const UNDER: RoofFamily<Use> = { bare: 0, apart: 1.9, small: 'wild', uses: [['beds', 4], ['wild', 3], ['sit', 2], ['lines', 1.6], ['frames', 1.4], ['junk', 1]] };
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
  const own = topOf(c.town, c.cell, c.building);
  const glass = own === 'greenhouse' && !c.reserved && c.headroom > 5.5 ? landmarkAt(c.town.grid, c.cell, GREENHOUSE) : -1;
  const top = c.reserved || own === 'greenhouse' || (c.headroom < 6.5 && (own === 'shack' || own === 'bare')) ? 'flat' : own;
  const pitched = top !== 'flat' && canopyPitch(c.town, c.cell, c.building) > 0;
  if (!pitched) {
    const [floor, tint] = FLOORS[Math.floor(k.rnd(152) * FLOORS.length)]!;
    w.stream('core').surface(floor, tint, { wear: 1 }).slab(c.foot, c.y);
    rim(w, c, { ...edge, mat: k.frame, color: k.frameColor, worn: edge.cap && edge.cap.lip > 0.2 ? 0.2 : 0.75 });
  }
  const deck = top === 'flat' ? null : crown(w, c, k, top);
  for (let e = 0; e < 4; e++) {
    if (c.edges[e] !== 'open') continue;
    if (!pitched && edge.rail !== 'none') fence(w, c, k, e, edge);
    overhang(w, c, k, e, pitched ? 0 : edge.height);
  }
  if (pitched || c.reserved || c.headroom < 4.5) return;
  if (top === 'shack') return alongEdges(w, c);
  if (deck) {
    const planted = [0, 1, 2, 3].filter((e) => c.edges[e] === 'open' && c.frnd(e, 36) < 0.7 * k.grown);
    for (const e of planted) {
      const l = edgeOut(w, c.foot, e, c.y);
      hedgeRow(w, 0.2, l - 0.2, 0, -0.42, c.frnd(e, 37));
    }
    alongEdges(w, c, planted);
    // The lid has its own garden, which hangs over its edge.
    for (let e = 0; e < 4; e++) {
      if (goesOn(c, {}, e) || c.frnd(e, 38) > 0.25 + 0.6 * k.grown) continue;
      const l = edgeOut(w, deck.foot, e, deck.y);
      hedgeRow(w, 0.1, l - 0.1, 0, 0, c.frnd(e, 39), 0.8);
      if (c.edges[e] === 'open') cascade(w, 0.1, l - 0.1, 0, 0.5, 0.4 + 0.9 * k.grown, c.frnd(e, 40), green(k.rnd(140)));
    }
    const { hx, hz } = centreFrame(w, insetBy(deck.foot, () => 0.3), deck.y, 0);
    for (let i = 0; i < 2; i++) w.groundDecal('moss', -hx, -hz + hz * i, -hx + hx * (1 + c.rnd(30 + i)), hz * i, 0.01, { seed: c.rnd(32 + i) });
    return furnish(w, c, k, roofPlan(c, LID, hx, hz, LEAST));
  }
  let margin = glass < 0 ? 0.45 : edge.thick + 0.1;
  const hedged: number[] = [];
  const core = top === 'flat' && glass < 0 && c.crnd(170) < 0.4 ? openEdge(c, Math.floor(4 * c.crnd(173))) : -1;
  let deep = 0;
  if (core >= 0) {
    const l = Math.hypot(c.foot[core * 2]! - c.foot[((core + 1) % 4) * 2]!, c.foot[core * 2 + 1]! - c.foot[((core + 1) % 4) * 2 + 1]!);
    deep = stairCore(w, c, core, (n) => c.crnd(260 + n), 0.35, l - 0.35, { mat: k.infill, color: k.infillColor, trim: shade(k.frameColor, -0.08), paint: k.paint });
    hedged.push(core);
  }
  for (let e = 0; e < 4; e++) {
    if (e === core || glass >= 0 || c.edges[e] !== 'open' || c.frnd(e, 36) > 0.5 * k.grown) continue;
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
  if (glass >= 0 && hx > 1.3 && hz > 1) return greenhouse(w, k, glass, hx, hz, (n) => c.crnd(400 + n));
  const plan = roofPlan(c, top === 'bare' ? UNDER : FAMILIES[k.kind], hx, hz, LEAST);
  if (plan.length && c.rnd(42) < 0.65 && hx > 1.6 && plan.every(({ use }) => LOW.includes(use))) strungLights(w, hx, hz, c.rnd, k.rnd(166) < 0.6 ? TUNGSTEN : k.rnd(166) < 0.8 ? 0xff9a6a : GROW);
  furnish(w, c, k, plan);
}

function furnish(w: MeshWriter, c: RoofCtx, k: Look, plan: readonly Stand<Use>[]): void {
  for (const { use, plot, r } of plan) {
    if (use === 'tank') tank(w, plot, r);
    else if (use === 'sit') sitting(w, plot, r);
    else if (use === 'shed') shed(w, plot, r, { wall: k.infill, color: k.infillColor, paint: k.paint });
    else if (use === 'lines') dryingLines(w, plot, r);
    else if (use === 'solar') solarRow(w, plot, r);
    else if (use === 'junk') leftovers(w, plot, r);
    else {
      const { hx: a, hz: b } = onPlot(w, plot);
      if (use === 'beds') beds(w, k, a, b, r);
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

/** What spills over the parapet, `high` or 0 under eaves, and the hoppers that drain the roof through it. */
function overhang(w: MeshWriter, c: RoofCtx, k: Look, e: number, high: number): void {
  const l = edgeOut(w, c.foot, e, c.y);
  const [i, j] = [e * 2, ((e + 1) % 4) * 2];
  const at = (x: number) => [c.foot[j]! + ((c.foot[i]! - c.foot[j]!) * x) / l, c.foot[j + 1]! + ((c.foot[i + 1]! - c.foot[j + 1]!) * x) / l] as const;
  const coat = coatOf(rootsOf(c, k, c.y - FLOOR_H), at, c.y);
  // Over the coping and down the other side.
  creeper(w, l, high + 0.35, { ...coat, front: () => 0.06, clear: [] }, c.frnd(e, 31), k.rnd(140));
  if (!high) return;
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
