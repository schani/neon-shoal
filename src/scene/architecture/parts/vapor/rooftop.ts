import { Mat, type MatId, type MeshWriter } from '../../../../engine';
import { hash } from '../../../../model';
import type { RoofCtx, RoomCtx } from '../../context';
import { alongEdges, at, buildingOf, centreFrame, dish, dryingLines, edgeIn, edgeOut, insetBy, leftovers, mixColor, onPlot, openEdge, type RoofFamily, roofPlan, shade, shed, sitting, solarRow, stairCore, strungLights, tank, TUNGSTEN, ventPipe } from '../common';
import { palm } from '../canopy/plants';
import { steelLetters, wordWidth } from './letters';
import { body, chrome, isVapor, lit, type Look, lookFor, panel, steel, trim } from './look';
import { capEnd, cut, edgePath, enter, flatBack, nose, part, patch, type Patch, type Path, plate, roundedFoot, sweep } from './outline';
import { line, tubeOf } from './neon';
import { lined, named } from './plan';
import { crown, topOf } from './tops';

type Rnd = (n: number) => number;
type Use = 'head' | 'motor' | 'tank' | 'cooling' | 'chairs' | 'solarium' | 'bar' | 'palms' | 'lines' | 'solar' | 'junk' | 'shed' | 'sit';
const LEAST: Readonly<Record<Use, readonly [number, number]>> = {
  head: [2.4, 2.1], motor: [2.2, 2], tank: [1.3, 1.2], cooling: [1.3, 1.1], chairs: [2, 2], solarium: [2.6, 2], bar: [2.4, 2.4], palms: [0.9, 0.9], lines: [2.4, 1], solar: [2.2, 1.2], junk: [0.8, 0.9], shed: [1.9, 1.7], sit: [1.9, 1.8],
};
/** Hotels with guests, hotels without, houses let by the room, places where only the machines are left. */
const FAMILIES: readonly RoofFamily<Use>[] = [
  { bare: 0.05, apart: 2.4, small: 'palms', uses: [['chairs', 4], ['palms', 3], ['bar', 3], ['head', 1.6], ['sit', 1.4]] },
  { bare: 0.15, apart: 2.7, small: 'junk', uses: [['motor', 3], ['cooling', 3], ['tank', 1.5], ['solar', 1]] },
  { bare: 0.1, apart: 2.3, small: 'junk', uses: [['lines', 4], ['sit', 2.6], ['tank', 2.4], ['shed', 2], ['junk', 1]] },
  { bare: 0.08, apart: 2.9, small: 'palms', uses: [['solarium', 4], ['palms', 2], ['head', 1.4], ['sit', 1.4]] },
  { bare: 0.22, apart: 2.9, small: 'junk', uses: [['head', 3], ['sit', 2], ['junk', 1.4], ['tank', 1.4], ['cooling', 1.4]] },
  { bare: 0.1, apart: 2.6, small: 'junk', uses: [['solar', 3], ['cooling', 2], ['motor', 2], ['shed', 1]] },
];
const LOW: readonly Use[] = ['chairs', 'lines', 'sit', 'junk', 'solar', 'cooling'];
/** A pool takes the whole of a building. */
const hasPool = (c: RoomCtx, k: Look): boolean => k.rnd(80) < 0.24 && c.building.to > 1;

/** Height of the parapet, and whether a ship's rail stands on it. */
interface Edge {
  height: number;
  rail: boolean;
  /** Coping: how thick, and how far it stands out. */
  cap: number;
  lip: number;
}
function edgeOf(k: Look): Edge {
  const [t, v, u] = [k.rnd(81), k.rnd(82), k.rnd(73)];
  // A slab standing out over the wall, with or without a rail.
  if (t < 0.24) return { height: 0.02 + 0.05 * v, rail: v < 0.55, cap: 0.1 + 0.08 * u, lip: 0.24 + 0.4 * k.rnd(74) };
  const [cap, lip] = [0.05 + 0.07 * u, 0.025 + 0.06 * k.rnd(74)];
  return t < 0.5 ? { height: 0.16 + 0.25 * v, rail: true, cap, lip } : { height: 0.4 + 0.85 * v, rail: false, cap, lip };
}

/** Rendered parapet with a cast coping, rounded with the wall below; over the street it may step up. */
function parapet(w: MeshWriter, c: RoofCtx, k: Look, skip: readonly number[]): void {
  const { height, rail, cap, lip } = edgeOf(k);
  for (let e = 0; e < 4; e++) {
    if (c.edges[e] === 'joined' || skip.includes(e)) continue;
    const p = edgePath(c, e, c.edges[e] === 'open' ? k.round : 0);
    enter(w, p, c.y).stream('core');
    if (c.edges[e] === 'abuts') {
      w.surface(Mat.bitumen, 0x4a4845, { wear: 0.8 }).quad([p.width, 0, -0.1], [0, 0, -0.1], [0, 0.22, 0.02], [p.width, 0.22, 0.02]);
      continue;
    }
    const span = p.x1 - p.x0;
    const stretch = (q: Path, h: number, whole: boolean) => {
      body(w.stream('core'), k);
      sweep(w, q, [0, 0, h, 0]);
      w.surface(Mat.plaster, shade(k.wall, -0.2), { wear: 1 });
      sweep(w, q, [h, -0.2, 0, -0.2]);
      if (!whole) return sweep(w.surface(Mat.brick, 0x8a6a5a, { wear: 1 }), q, [h, 0, h, -0.2]);
      trim(w, k);
      sweep(w, q, [h, 0, h, lip, h + 0.012, lip + 0.015, h + cap - 0.03, lip + 0.015, h + cap, -0.24, h, -0.24]);
    };
    /** Outline of its end, from the height it has beside it. */
    const outline = (from: number, h: number) => [from, 0, h + cap - 0.02, lip, h + cap, -0.24, from, -0.2];
    // Years ago somebody raised a part of it, or a storm took one.
    const s = c.frnd(e, 74);
    const [m0, m1] = [p.x0 + span * (0.12 + 0.3 * c.frnd(e, 75)), p.x1 - span * (0.12 + 0.3 * c.frnd(e, 76))];
    const raised = !rail && s < 0.2;
    if (span < 2 || cap > 0.12 || rail || s > 0.46 || (k.crown && !raised)) stretch(p, height, true);
    else {
      const parts = [cut(p, p.u[0]!, m0), cut(p, m1, p.u.at(-1)!)] as const;
      for (const q of parts) stretch(q, height, true);
      if (raised) {
        const [q, high] = [cut(p, m0, m1), height + 0.25 + 0.5 * c.frnd(e, 77)];
        stretch(q, high, true);
        body(w, k);
        for (const end of [0, 1] as const) capEnd(w, q, outline(height, high), end);
      } else {
        const n = 3 + Math.floor(3 * c.frnd(e, 77));
        const hs = Array.from({ length: n }, (_, i) => height * (0.1 + 0.6 * c.frnd(e, 78 + i)));
        hs.forEach((h, i) => {
          const q = cut(p, m0 + ((m1 - m0) * i) / n, m0 + ((m1 - m0) * (i + 1)) / n);
          stretch(q, h, false);
          for (const end of [0, 1] as const) if (h > (hs[i + (end ? 1 : -1)] ?? height)) capEnd(w, q, [0, 0, h, 0, h, -0.2, 0, -0.2], end);
        });
        w.surface(Mat.brick, 0x8a6a5a, { wear: 1 });
        capEnd(w, parts[0], outline(0, height), 1);
        capEnd(w, parts[1], outline(0, height), 0);
      }
    }
    body(w.stream('core'), k);
    if (c.edges[(e + 1) % 4] !== 'open' || skip.includes((e + 1) % 4)) capEnd(w, p, outline(0, height), 0);
    if (c.edges[(e + 3) % 4] !== 'open' || skip.includes((e + 3) % 4)) capEnd(w, p, outline(0, height), 1);
    if (rail) {
      steel(w.stream('detail'), k);
      const line = (y: number) => p.x.map((x, i) => [x - p.mx[i]! * 0.09, y, p.z[i]! - p.mz[i]! * 0.09] as const);
      for (const t of [0.35, 0.68, 1]) w.tube(line(height + 0.1 + (0.98 - height) * t), t === 1 ? 0.024 : 0.015, 6);
      const n = Math.max(1, Math.round(span / 1.4));
      for (let i = 0; i <= n; i++) w.cylinder(p.x0 + 0.05 + ((span - 0.1) * i) / n, height + 0.05, -0.09, 1.08, 0.018, 0.018, 6, 'none');
    } else if (c.building.aspects[e] === 'front' && span > 2.6 && s > 0.46 && k.rnd(83) < 0.55) crest(w, k, p.x0 + 0.1, p.x1 - 0.1, height + cap - 0.02);
    if (k.crown && c.edges[e] === 'open' && c.building.aspects[e] !== 'rear' && !lined(c.building, k)) {
      const t = tubeOf(k, c.frnd(e, 70), 0.12);
      for (let i = 0; i < (k.rnd(97) < 0.4 && !rail ? 2 : 1); i++) line(w, p, (p.first ? p.u[0]! : 0) + 0.05, p.x1 - 0.05, height - 0.07 - 0.16 * i, { ...t, seed: t.seed + i * 0.3 }, i ? 0 : 1.3);
    }
    // Water leaves the coping where it has cracked.
    if (span > 1.4 && height > 0.3) {
      for (let i = 0; i < 2; i++) {
        const s = c.rnd(60 + e * 2 + i);
        const x = p.x0 + 0.1 + (span - 1.1) * ((i + s) / 2);
        w.decal('leak', x, 0, x + 0.4 + s * 0.5, height, 0, { seed: s, opacity: 0.6 + 0.4 * s });
      }
    }
  }
}

/** Raised part of a parapet: two or three steps, to one side of the front. */
function crest(w: MeshWriter, k: Look, x0: number, x1: number, y: number): void {
  const wide = (x1 - x0) * (0.4 + 0.35 * k.rnd(84));
  const a = x0 + (x1 - x0 - wide) * k.rnd(85);
  const n = 1 + Math.floor(3 * k.rnd(86));
  const step = 0.24 + 0.3 * k.rnd(87);
  for (let i = 0; i < n; i++) {
    const inset = (i * wide * 0.3) / n;
    const [p, q] = [a + inset * (k.rnd(88) < 0.5 ? 0.4 : 1), a + wide - inset];
    body(w.stream('core'), k).box(p, y + i * step - (i ? 0 : 0.1), -0.22, q, y + (i + 1) * step, 0.02, 'b');
    w.quad([q, y + i * step, -0.22], [p, y + i * step, -0.22], [p, y + (i + 1) * step, -0.22], [q, y + (i + 1) * step, -0.22]);
    trim(w, k).box(p - 0.03, y + (i + 1) * step, -0.25, q + 0.03, y + (i + 1) * step + 0.06, 0.06, '');
  }
  w.decal('leak', a + 0.1, y, a + 0.7, y + step, 0.022, { seed: k.rnd(89) });
}

const FLOORS: readonly (readonly [MatId, number])[] = [[Mat.terrazzo, 0x958c80], [Mat.stonePaving, 0x8f887c], [Mat.bitumen, 0x56534e], [Mat.stainedConcrete, 0x8a867a], [Mat.mosaic, 0x8f9a94]];
export function rooftop(w: MeshWriter, c: RoofCtx): void {
  const k = lookFor(c);
  const swim = !c.reserved && hasPool(c, k);
  w.stream('core');
  if (swim) pool(w, c, k);
  else {
    const [mat, tint] = FLOORS[Math.floor(k.rnd(90) * FLOORS.length)]!;
    w.surface(mat, mixColor(tint, k.wall, mat === Mat.bitumen ? 0 : 0.15), { wear: 0.9 }).slab(roundedFoot(c, k.round), c.y);
  }
  const sign = c.reserved ? -1 : signEdge(c, k);
  const chosen = swim ? 'flat' : topOf(c, k);
  const top = sign >= 0 && chosen !== 'stairs' ? 'flat' : chosen;
  const covered = top === 'flat' || top === 'stairs' ? [] : crown(w, c, k, top);
  parapet(w, c, k, covered);
  if (c.reserved) return;
  if (sign >= 0) roofLetters(w, c, k, sign);
  if (swim || top === 'tiled') return;
  if (top === 'pent' || top === 'shack') return alongEdges(w, c, covered);
  const start = Math.floor(4 * c.crnd(173));
  const core = top === 'stairs' ? ([0, 1, 2, 3].map((i) => (start + i) % 4).find((e) => e !== sign && c.edges[e] === 'open') ?? -1) : -1;
  let deep = 0;
  if (core >= 0) {
    const { x0, x1 } = edgePath(c, core, k.round);
    if (x1 - x0 > 2.4) deep = stairCore(w, c, core, (n) => c.crnd(260 + n), x0 + 0.3, x1 - 0.3, { mat: k.body, color: k.wall, trim: k.trim, paint: k.cloth });
  }
  alongEdges(w, c, deep ? [sign, core] : [sign]);
  let { hx, hz } = centreFrame(w, insetBy(c.foot, (e) => (e === core && deep ? deep + 0.3 : 0.55)), c.y, 0);
  if (hx < hz) {
    [hx, hz] = [hz, hx];
    w.rotate('y', Math.PI / 2);
  }
  for (let i = 0; i < 3; i++) {
    const s = c.rnd(40 + i);
    const [x, z, d] = [-hx + (2 * hx - 1.6) * s, -hz + (2 * hz - 1.2) * c.rnd(43 + i), 0.8 + 1.4 * c.rnd(46 + i)];
    w.groundDecal(s < 0.35 ? 'crack' : s < 0.7 ? 'puddle' : 'grime', x, z, x + d, z + d * 0.7, 0.004, { seed: s });
  }
  const plan = roofPlan(c, FAMILIES[c.building.family(8) % FAMILIES.length]!, hx, hz, LEAST);
  if (plan.length && c.rnd(49) < 0.55 && hx > 1.6 && plan.every(({ use }) => LOW.includes(use))) strungLights(w, hx, hz, c.rnd, k.rnd(98) < 0.6 ? TUNGSTEN : k.lamp);
  for (const { use, plot, r } of plan) {
    if (use === 'tank') tank(w, plot, r);
    else if (use === 'sit') sitting(w, plot, r);
    else if (use === 'shed') shed(w, plot, r, { wall: k.body, color: k.wall, paint: k.cloth });
    else if (use === 'lines') dryingLines(w, plot, r);
    else if (use === 'solar') solarRow(w, plot, r);
    else if (use === 'junk') leftovers(w, plot, r);
    else {
      const { hx: a, hz: b } = onPlot(w, plot);
      if (r(19) < 0.5) w.rotate('y', Math.PI);
      if (use === 'chairs') terrace(w, k, a, b, r);
      else if (use === 'solarium') solarium(w, k, a, b, r);
      else if (use === 'bar') bar(w, k, a, b, r);
      else if (use === 'palms') palms(w, k, a, b, r, c.headroom);
      else if (use === 'head') stairHead(w, k, a, b, r);
      else if (use === 'motor') motorRoom(w, k, a, b, r);
      else cooling(w, a, b, r);
      w.pop();
    }
  }
}

/** Edge that carries the hotel's name, or -1: one roof in a group, over the street, unless the name is on the wall. */
function signEdge(c: RoofCtx, k: Look): number {
  if (c.under < 1 || c.headroom < 8 || k.rnd(40) < 0.55 || named(c.building, k)) return -1;
  const mine = hash(c.cell, c.level, 88);
  for (let i = 0; i < 4; i++) {
    const n = c.town.neighbor(c.cell, i);
    if (n >= 0 && isVapor(c, n) && hash(n, c.level, 88) > mine) return -1;
  }
  return openEdge(c, Math.floor(c.crnd(41) * 4));
}

/** Letters of sheet steel on an angle-iron frame. */
function roofLetters(w: MeshWriter, c: RoofCtx, k: Look, e: number): void {
  const l = edgeOut(w, c.foot, e, c.y);
  const h = Math.min(1.15, ((l - 0.7) / wordWidth(k.name, 1)) * 0.98);
  if (h < 0.6) return;
  const wide = wordWidth(k.name, h);
  const m = l / 2;
  const [z, y] = [-0.55, 1.25];
  w.stream('detail').surface(Mat.rust, 0x7d5a44, { wear: 0.9 });
  const n = Math.max(2, Math.round(wide / 1.3));
  for (let i = 0; i <= n; i++) {
    const x = m - wide / 2 + (wide * i) / n;
    w.box(x - 0.03, 0, z - 0.12, x + 0.03, y + h * 0.9, z - 0.06, 'b');
    w.push().translate(x, 0, z - 1.25).rotate('x', Math.atan2(1.15, y + h * 0.6)).box(-0.022, 0, -0.022, 0.022, Math.hypot(1.15, y + h * 0.6), 0.022, 'tb').pop();
    if (i < n) {
      const step = wide / n;
      const a = Math.atan2(y - 0.3, step);
      w.push().translate(x, 0.2, z - 0.1).rotate('z', a).box(0, -0.015, -0.015, Math.hypot(step, y - 0.3), 0.015, 0.015, 'lr').pop();
    }
  }
  for (const yy of [y - 0.05, y + h * 0.5, y + h * 0.88]) w.box(m - wide / 2 - 0.15, yy - 0.025, z - 0.06, m + wide / 2 + 0.15, yy + 0.025, z - 0.02, '');
  steelLetters(w, k.name, m, y, z - 0.02, h, { paint: shade(k.trim, -0.15), lamp: k.letters, seed: c.crnd(42), alive: 0.8 });
  w.surface(Mat.galvanised, 0x908d84, { wear: 0.9 }).box(m + wide / 2 - 0.3, 0.1, z - 0.5, m + wide / 2 + 0.05, 0.62, z - 0.22, '');
}

/** Condensers in a row or back to back, their pipes, an aerial. */
function cooling(w: MeshWriter, hx: number, hz: number, r: Rnd): void {
  const n = Math.max(1, Math.floor((2 * hx) / (0.95 + 0.3 * r(20))));
  const rows = hz > 1 && r(21) < 0.5 ? 2 : 1;
  const big = 0.85 + 0.35 * r(22);
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < n; i++) {
      const s = r(30 + j * 8 + i);
      if (s < 0.18) continue;
      w.prop('ac_condenser', -hx + (2 * hx * (i + 0.5)) / n, 0.05, rows > 1 ? (j ? 0.55 : -0.55) : 0, { yaw: j ? 0 : Math.PI, seed: s, wear: 0.5 + 0.5 * s, scale: big });
    }
  w.run('pipe', [[-hx, 0.18, hz * 0.95], [hx, 0.18, hz * 0.95]], { seed: r(23), wear: 0.8 });
  if (r(24) < 0.4) ventPipe(w, hx - 0.15, -hz + 0.15, 0.6 + 0.7 * r(25), 0.12, r(26) < 0.4, 0x8c8980);
  if (r(27) < 0.4) w.prop('antenna_tv', -hx + 0.15, 0, -hz + 0.15, { yaw: r(28) * 6, wear: 0.7 });
}

/** Rendered stair head, square or with one round corner, under a slab that keeps the rain off its door. */
function stairHead(w: MeshWriter, k: Look, hx: number, hz: number, r: Rnd): void {
  const [a, b, tall] = [Math.min(hx, 1.05 + 0.6 * r(20)), Math.min(hz, 0.95 + 0.4 * r(21)), 2.25 + 0.6 * r(22)];
  const q = nose(-a, a, 2 * b, r(23) < 0.55 ? Math.min(b, a) * (0.3 + 0.6 * r(24)) : 0.03);
  w.push().translate(0, 0, -b);
  body(w.stream('core'), k);
  sweep(w, q, [0, 0, tall, 0]);
  flatBack(w, q, [0, 0, tall, 0]);
  trim(w, k);
  const out = 0.1 + 0.3 * r(25);
  const slab = [tall, 0, tall, out, tall + 0.13, out, tall + 0.16, 0];
  sweep(w, q, slab);
  flatBack(w, q, slab);
  w.surface(Mat.bitumen, 0x5a5750, { wear: 1 });
  plate(w, q, tall + 0.155, true, 0);
  w.translate(0, 0, 2 * b);
  const x = (r(26) - 0.5) * a * 0.5;
  w.stream('detail').surface(Mat.chippedPaint, mixColor(k.cloth, 0x5c6b66, 0.6), { wear: 0.9 }).box(x - 0.42, 0.04, 0, x + 0.42, 2.0, 0.03, 'kb');
  steel(w, k).box(x - 0.48, 0, 0, x - 0.42, 2.06, 0.06, 'kb').box(x + 0.42, 0, 0, x + 0.48, 2.06, 0.06, 'kb').box(x - 0.48, 2.0, 0, x + 0.48, 2.06, 0.06, 'k');
  const on = r(27) < 0.4;
  lit(w, TUNGSTEN, on ? 0.4 : 0).box(x - 0.08, 2.12, 0, x + 0.08, 2.2, 0.07, 'k');
  if (on) w.light('point', x, 2.1, 0.25, { color: TUNGSTEN, power: 45, w: 0.15 });
  w.decal('leak', -a * 0.6, 0.4, -a * 0.6 + 0.5, tall, 0.004, { seed: r(28) }).decal('grime', -a * 0.6, 0, a * 0.6, 0.6, 0.004, { seed: r(29) });
  w.pop();
}

/** Room of the lift's motor, stepped like the front of the house, louvres on its sides and an aerial on top. */
function motorRoom(w: MeshWriter, k: Look, hx: number, hz: number, r: Rnd): void {
  const [a, b, tall] = [Math.min(hx, 1.05 + 0.7 * r(20)), Math.min(hz, 0.95 + 0.6 * r(21)), 2.4 + 1.5 * r(22)];
  body(w.stream('core'), k).box(-a, 0, -b, a, tall, b, 'b');
  let y = tall;
  const steps = Math.floor(3 * r(23));
  for (let i = 1; i <= steps; i++) {
    const f = 1 - i * (0.14 + 0.14 * r(24));
    const up = 0.25 + 0.5 * r(24 + i);
    body(w, k).box(-a * f, y, -b * f, a * f, y + up, b * f, 'b');
    y += up;
  }
  const f = steps ? 1 - steps * (0.14 + 0.14 * r(24)) : 1;
  trim(w, k).box(-a * f - 0.06, y, -b * f - 0.06, a * f + 0.06, y + 0.1, b * f + 0.06, '');
  const [p, q] = [-a * 0.5, a * (0.1 + 0.4 * r(28))];
  w.surface(Mat.rubber, 0x15171a).rect(p, 0.9, q, 1.9, b + 0.005);
  steel(w.stream('detail'), k);
  for (let i = 0; i < 6; i++) w.quad([p, 0.92 + i * 0.165, b + 0.07], [q, 0.92 + i * 0.165, b + 0.07], [q, 1.06 + i * 0.165, b + 0.01], [p, 1.06 + i * 0.165, b + 0.01]);
  w.push().translate(0, 0, b);
  w.decal('leak', -a, tall * 0.4, -a + 0.8, tall, 0.004, { seed: r(29) }).decal('leak', a * 0.4, tall * 0.3, a, tall, 0.004, { seed: r(30) });
  w.pop();
  if (r(31) < 0.5) w.prop('antenna_tv', a * f * 0.5, y + 0.1, 0, { yaw: r(32) * 6, wear: 0.7 });
  else if (r(31) < 0.7) dish(w, -a * f * 0.4, y + 0.1, 0, 0.36, r(32) * 2 - 1);
}

/** Deck chairs that wait for a season: a stack, a few left out. */
function terrace(w: MeshWriter, k: Look, hx: number, hz: number, r: Rnd): void {
  const from = r(20) < 0.55 ? 1 : 0;
  if (from) {
    const n = 3 + Math.floor(r(23) * 4);
    at(w, hx - 0.4, 0, -hz + 0.95, 0.06, () => {
      for (let i = 0; i < n; i++) lounger(w, (i % 2) * 0.02, i * 0.13, (i % 3) * 0.02, true);
      if (r(24) < 0.5) w.surface(Mat.tarp, 0x5f7478, { wear: 0.8 }).box(-0.36, n * 0.13 + 0.16, -0.8, 0.36, n * 0.13 + 0.18, 0.4, '').box(-0.36, n * 0.13 - 0.2, 0.4, 0.36, n * 0.13 + 0.18, 0.42, '');
    });
  }
  const n = Math.floor((2 * hx - from * 1) / 0.95);
  for (let i = 0; i < n; i++) if (r(26 + i) < 0.6) at(w, -hx + 0.45 + i * 0.95, 0, hz - 1 + 0.4 * r(36 + i), r(46 + i) * 0.7 - 0.35, () => lounger(w, 0, 0, 0, r(56 + i) < 0.3));
  if (r(33) < 0.4) w.prop('parasol', 0.3, 0, 0, { yaw: r(34) * 6, seed: r(35), wear: 0.8 });
  if (r(66) < 0.4) w.prop('pachira', -hx + 0.3, 0, -hz + 0.3, { seed: r(67), yaw: r(68) * 6 });
}

/** Slatted steel lounger, 1.8 m long, head towards -z. */
export function lounger(w: MeshWriter, x: number, y: number, z: number, flat: boolean): void {
  w.push().translate(x, y, z);
  w.stream('detail').surface(Mat.fabric, 0xa39b8b, { wear: 0.8 });
  w.box(-0.29, 0.3, -0.35, 0.29, 0.325, 0.95, '');
  w.push().translate(0, 0.3, -0.35).rotate('x', flat ? 0 : 0.75).box(-0.29, 0, -0.72, 0.29, 0.025, 0, '').pop();
  w.surface(Mat.galvanised, 0x9d9a92, { wear: 0.9 });
  for (const s of [-0.3, 0.3]) {
    w.tube([[s, 0.29, -0.38], [s, 0.29, 0.96]], 0.016, 5);
    for (const q of [-0.3, 0.75]) w.tube([[s, 0.29, q], [s, 0, q + 0.08]], 0.014, 4);
  }
  w.pop();
}

/** Cast tub with a palm in it. */
export function palmTub(w: MeshWriter, k: Look, x: number, z: number, seed: number, size = 1): void {
  const s = Math.max(0.8, size);
  w.stream('detail').surface(Mat.concrete, shade(k.trim, -0.12), { wear: 0.8 }).cylinder(x, 0, z, 0.52, 0.44 * s, 0.56 * s, 14, 'none').cylinder(x, 0.52, z, 0.6, 0.6 * s, 0.6 * s, 14, 'none');
  w.surface(Mat.soil, 0x4a3c30).cylinder(x, 0.4, z, 0.53, 0.56 * s, 0.56 * s, 10, 'top');
  palm(w, x, 0.5, z, seed, size);
  for (let i = 0; i < 2; i++) w.prop((['fern', 'anthurium_small', 'weeds'] as const)[Math.floor(((seed * 7 + i * 0.4) % 1) * 3)]!, x + Math.cos(seed * 9 + i * 2.6) * 0.3 * s, 0.52, z + Math.sin(seed * 9 + i * 2.6) * 0.3 * s, { yaw: seed * 20 + i, scale: 0.7, seed });
}

/** Glass screen against the wind, bent round a corner, and what is left of the furniture. */
function solarium(w: MeshWriter, k: Look, hx: number, hz: number, r_: Rnd): void {
  const [a, b, r, tall] = [hx - 0.1, hz - 0.1, 0.35 + 0.8 * r_(50), 1.4 + 0.8 * r_(52)];
  const q = nose(-a, a, 2 * b, Math.min(r, b, a - 0.1));
  w.push().translate(0, 0, -b);
  trim(w.stream('core'), k);
  // The side towards the sun stays open.
  const s = part(q, 0, q.x.length - 2);
  sweep(w, s, [0, 0.06, 0.35, 0.06, 0.35, -0.06, 0, -0.06]);
  w.surface(k.blocks ? Mat.glassBlock : Mat.glass, k.blocks ? 0xffdcb4 : 0x59686a, { seed: r_(53) * 0.5, wear: 0.7 });
  sweep(w, s, [0.35, 0.045, tall, 0.045]);
  sweep(w, s, [tall, -0.045, 0.35, -0.045]);
  trim(w, k);
  sweep(w, s, [tall, 0.07, tall + 0.08, 0.07, tall + 0.08, -0.07, tall, -0.07]);
  for (const end of [0, 1] as const) capEnd(w, s, [0, -0.06, 0, 0.06, tall + 0.08, 0.06, tall + 0.08, -0.06], end);
  w.pop();
  const n = Math.max(1, Math.floor((2 * a - 0.6) / 1.05));
  for (let i = 0; i < n; i++) if (r_(54 + i) < 0.75) at(w, -a + 0.75 + i * 1.05, 0, 0.1 - 0.3 * r_(58 + i), r_(62 + i) * 0.5 - 0.25, () => lounger(w, 0, 0, 0, r_(66 + i) < 0.4));
}

/** Bar with a rounded counter under a slab, shut for the winter or for good. */
function bar(w: MeshWriter, k: Look, hx: number, hz: number, r_: Rnd): void {
  const [a, b] = [Math.min(2, hx) * (0.8 + 0.2 * r_(50)), Math.min(1.35, hz * 0.7)];
  const q = nose(-a, a, 2 * b, Math.min(0.75, b, a - 0.1));
  const top = 2.35 + 0.3 * r_(51);
  w.push().translate(0, 0, -hz + 0.15);
  panel(w.stream('core'), k);
  sweep(w, q, [0, 0, 1.02, 0]);
  flatBack(w, q, [0, 0, 1.02, 0, 1.02, 0.12, 1.07, 0.12, 1.07, -0.12, top, -0.12]);
  steelTop(w, q);
  w.surface(Mat.shutter, k.cloth, { wear: 0.9 });
  sweep(w, q, [1.07, -0.12, top, -0.12]);
  trim(w, k);
  const roof = [top, -0.2, top, 0.5, top + 0.14, 0.5, top + 0.18, 0.42];
  sweep(w, q, roof);
  flatBack(w, q, roof);
  w.surface(Mat.bitumen, 0x56534e, { wear: 0.9 });
  plate(w, q, top + 0.18, true, 0.42);
  for (let i = 0; i < 3; i++) if (r_(54 + i) < 0.7) w.prop('stool_bar', -a * 0.7 + i * a * 0.7, 0, 2 * b + 0.42, { yaw: r_(57 + i) * 6, seed: r_(60 + i), wear: 0.8 });
  if (r_(63) < 0.4) {
    lit(w.stream('detail'), TUNGSTEN, 0.42).cylinder(0, top - 0.07, 2 * b + 0.25, top, 0.07, 0.07, 9, 'both');
    w.light('point', 0, top - 0.2, 2 * b + 0.25, { color: TUNGSTEN, power: 50, w: 0.15 });
  }
  w.pop();
}
function steelTop(w: MeshWriter, q: Path): void {
  w.surface(Mat.steel, 0xa8a59b, { wear: 0.8 });
  sweep(w, q, [1.02, 0, 1.02, 0.12, 1.07, 0.12, 1.07, -0.14]);
}

/** Palms in tubs that nobody waters, dry shrubs in boxes. */
function palms(w: MeshWriter, k: Look, hx: number, hz: number, r: Rnd, headroom: number): void {
  const n = Math.max(1, Math.min(4, Math.round(hx * (0.5 + 0.8 * r(50)))));
  for (let i = 0; i < n; i++) {
    const s = r(51 + i);
    const [x, z] = [-hx + 0.6 + (2 * hx - 1.2) * ((i + 0.2 + 0.6 * s) / n), (hz - 0.6) * (2 * r(61 + i) - 1)];
    if (headroom > 7 && s < 0.62) palmTub(w, k, x, z, s, 0.45 + 0.7 * r(71 + i));
    else w.prop('planter_box_long', x, 0, z, { yaw: s * 3, seed: s, wear: 1 }).prop(s < 0.85 ? 'shrub_dry' : 'shrub', x, 0.36, z, { yaw: s * 9, seed: s, scale: 0.8 });
  }
  if (hx > 1 && r(55) < 0.35) w.prop('bench_street', 0, 0, 0, { yaw: r(55) * 16, seed: r(56), wear: 0.9, scale: 0.85 });
}

type Loop = { x: number; z: number; open: boolean }[];
/** Corners of a patch rounded where two of its free edges meet. `open`: the stretch after a point is a free edge. */
function loop({ q, joined }: Patch, r: number): Loop {
  const out: Loop = [];
  for (let k = 0; k < 4; k++) {
    const [px, pz] = [q[k * 2]!, q[k * 2 + 1]!];
    const before = (k + 3) % 4;
    if (joined[k] || joined[before]) {
      out.push({ x: px, z: pz, open: !joined[k] });
      continue;
    }
    const to = (j: number): [number, number, number] => {
      const [x, z] = [q[j * 2]! - px, q[j * 2 + 1]! - pz];
      const l = Math.hypot(x, z) || 1;
      return [x / l, z / l, l];
    };
    const [ax, az, al] = to(before);
    const [bx, bz, bl] = to((k + 1) % 4);
    const t = Math.min(r, al * 0.42, bl * 0.42);
    for (let i = 0; i <= 5; i++) {
      // Quadratic curve between the two tangent points.
      const f = i / 5;
      const [u, v] = [(1 - f) ** 2 * t, f * f * t];
      out.push({ x: px + ax * u + bx * v, z: pz + az * u + bz * v, open: true });
    }
  }
  return out;
}

/** Strip between two loops of the same make along their free edges, facing up or towards the middle. */
function rail(w: MeshWriter, a: Loop, y0: number, b: Loop, y1: number): void {
  for (let i = 0; i < a.length; i++) {
    const j = (i + 1) % a.length;
    if (!a[i]!.open) continue;
    w.quad([a[j]!.x, y0, a[j]!.z], [a[i]!.x, y0, a[i]!.z], [b[i]!.x, y1, b[i]!.z], [b[j]!.x, y1, b[j]!.z]);
  }
}
const flat = (l: Loop): number[] => l.flatMap((p) => [p.x, p.z]);

/** Tiled pool sunk into the roof, lit under water. The pools of one building flow together. */
function pool(w: MeshWriter, c: RoofCtx, k: Look): void {
  const { town, level } = c;
  const mate = (n: number) => town.has(n, level) && !town.has(n, level + 1) && !c.isReserved(n, level) && buildingOf(town, n, level).id === c.building.id;
  const wide = 0.24 + 0.1 * k.rnd(91);
  const inset = 1.2 + 0.25 * k.rnd(92);
  const round = 0.35 + 1.1 * k.rnd(93);
  const [drain, rim, lip, basin] = [inset - 0.16, inset, inset + 0.03, inset + wide].map((d) => patch(c, d, mate)) as [Patch, Patch, Patch, Patch];
  const [dl, rl, ll, bl] = [loop(drain, round + 0.3), loop(rim, round + wide), loop(lip, round + wide), loop(basin, round)];
  const nose = loop(patch(c, inset + wide + 0.035, mate), round);
  const deep = 1.05;
  w.surface(k.rnd(94) < 0.6 ? Mat.terrazzo : Mat.stonePaving, 0x9d9488, { wear: 0.8 });
  loft(w, roundedFoot(c, k.round), flat(dl), c);
  w.push().frame(0, c.y, 0);
  w.surface(Mat.grate, 0x4a4a46, { wear: 0.8 });
  rail(w, dl, 0, rl, 0.004);
  for (let i = 0; i < dl.length; i++) {
    const j = (i + 1) % dl.length;
    if (!dl[i]!.open) w.surface(Mat.terrazzo, 0x9d9488, { wear: 0.8 }).quad([dl[j]!.x, 0, dl[j]!.z], [dl[i]!.x, 0, dl[i]!.z], [rl[i]!.x, 0, rl[i]!.z], [rl[j]!.x, 0, rl[j]!.z]);
  }
  // Coping of cast stone with a rounded nose over the water.
  w.surface(Mat.stonePaving, k.rnd(95) < 0.5 ? 0xa39b8e : 0x8f8a84, { wear: 0.7 });
  rail(w, rl, 0, rl, 0.05);
  rail(w, rl, 0.05, ll, 0.075);
  rail(w, ll, 0.075, bl, 0.075);
  rail(w, bl, 0.075, nose, 0.05);
  rail(w, nose, 0.05, nose, 0.02);
  rail(w, nose, 0.02, bl, 0.01);
  const tile = k.rnd(96) < 0.6 ? 0x79aeb0 : 0x8fb0a4;
  w.surface(Mat.mosaic, shade(tile, -0.45), { wear: 0.5 });
  rail(w, bl, 0.01, bl, -0.24);
  w.surface(Mat.mosaic, tile, { wear: 0.6 });
  rail(w, bl, -0.24, bl, -deep);
  w.slab(flat(bl), c.y - deep);
  w.pop();
  w.stream('holo').surface(Mat.glass, 0x2f8f94, { glow: 0.1 }).slab(flat(bl), c.y - 0.1);
  w.frame(c.cx, c.y, c.cz).light('point', 0, 0, 0, { color: 0x7fe3d4, power: 150, w: 0.8, mode: 3 });
  const free = [0, 1, 2, 3].filter((e) => !basin.joined[e]);
  free.forEach((e, i) => {
    const n = edgeIn(w, basin.q, e, c.y);
    for (const x of n > 3 ? [n * 0.3, n * 0.7] : [n / 2]) {
      chrome(w.stream('detail')).push().translate(x, -0.5, 0).rotate('x', Math.PI / 2).cylinder(0, 0, 0, 0.02, 0.13, 0.12, 14, 'top');
      lit(w, 0xd8fff2, 0.5).cylinder(0, 0.021, 0, 0.026, 0.095, 0.095, 12, 'top').pop();
    }
    if (n < 2 * round + 1.2) return;
    if (i === 0) stairs(w, n / 2 - 0.55, 1.1, deep, tile);
    else if (i === 1) ladder(w, n / 2 + 0.2);
  });
  if (free.length < 2) return;
  const e = free[free.length - 1]!;
  const l = edgeOut(w, rim.q, e, c.y);
  const n = Math.min(3, Math.floor((l - 0.6) / 2.05));
  for (let i = 0; i < n; i++) if (c.rnd(23 + i) < 0.8) at(w, l / 2 + (i - (n - 1) / 2) * 2.05, 0, 0.62, Math.PI / 2 + (c.rnd(26 + i) - 0.5) * 0.25, () => lounger(w, 0, 0, 0, c.rnd(29 + i) < 0.4));
  if (c.rnd(32) < 0.4) w.prop('parasol', l * 0.12, 0, 0.5, { yaw: c.rnd(33) * 6, seed: c.rnd(34), wear: 0.8 });
}

/** Tiled steps down into the water between two chrome rails. */
function stairs(w: MeshWriter, x: number, wide: number, deep: number, tile: number): void {
  const n = 4;
  for (let i = 0; i < n; i++) {
    const [y, z0, z1] = [-0.22 - (i * (deep - 0.22)) / n, i * 0.27, (i + 1) * 0.27];
    w.stream('core').surface(Mat.mosaic, tile, { wear: 0.6 }).box(x, -deep, z0, x + wide, y, z1, 'kb');
    w.stream('detail').surface(Mat.mosaic, shade(tile, -0.45), { wear: 0.5 }).quad([x, y + 0.003, z1], [x + wide, y + 0.003, z1], [x + wide, y + 0.003, z1 - 0.05], [x, y + 0.003, z1 - 0.05]);
  }
  chrome(w);
  for (const s of [x - 0.06, x + wide + 0.06]) w.tube([[s, 0.07, -0.22], [s, 0.72, -0.2], [s, 0.84, -0.1], [s, 0.8, 0.05], [s, 0.1, 0.75], [s, -0.75, 0.78]], 0.021, 7);
}

/** Chrome ladder hooked over the coping. */
function ladder(w: MeshWriter, x: number): void {
  chrome(w.stream('detail'));
  for (const s of [-0.24, 0.24]) {
    w.tube([[x + s, 0.07, -0.42], [x + s, 0.66, -0.4], [x + s, 0.8, -0.3], [x + s, 0.82, -0.12], [x + s, 0.7, 0.04], [x + s, 0.3, 0.09], [x + s, -0.85, 0.09]], 0.02, 7);
    w.cylinder(x + s, 0.075, -0.42, 0.095, 0.045, 0.04, 8, 'top');
  }
  for (const y of [-0.25, -0.5, -0.75]) w.box(x - 0.23, y, 0.06, x + 0.23, y + 0.025, 0.14, '');
}

/** Roof between two convex outlines, one inside the other. */
function loft(w: MeshWriter, outer: readonly number[], inner: readonly number[], c: RoofCtx): void {
  const angles = (l: readonly number[], from: number): number[] => {
    const n = l.length / 2;
    const out: number[] = [];
    for (let i = 0; i <= n; i++) {
      const k = ((from + i) % n) * 2;
      let a = Math.atan2(l[k + 1]! - c.cz, l[k]! - c.cx);
      // They run against the sense of atan2 or with it, but always one way.
      if (i) while (Math.abs(a - out[i - 1]!) > Math.PI) a += a < out[i - 1]! ? 2 * Math.PI : -2 * Math.PI;
      out.push(a);
    }
    return out;
  };
  const [n, m] = [outer.length / 2, inner.length / 2];
  const A = angles(outer, 0);
  const turn = Math.sign(A[n]! - A[0]!);
  let from = 0;
  let least = Infinity;
  for (let i = 0; i < m; i++) {
    const a = Math.atan2(inner[i * 2 + 1]! - c.cz, inner[i * 2]! - c.cx) - A[0]!;
    const d = Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
    if (d < least) [least, from] = [d, i];
  }
  const B = angles(inner, from);
  while (B[0]! - A[0]! > Math.PI) for (let i = 0; i <= m; i++) B[i]! -= 2 * Math.PI;
  while (B[0]! - A[0]! < -Math.PI) for (let i = 0; i <= m; i++) B[i]! += 2 * Math.PI;
  w.push().frame(0, 0, 0);
  const put = (l: readonly number[], i: number) => w.vertex(l[i * 2]!, c.y, l[i * 2 + 1]!, 0, 1, 0, l[i * 2]!, l[i * 2 + 1]!);
  const o = Array.from({ length: n }, (_, i) => put(outer, i));
  const q = Array.from({ length: m }, (_, i) => put(inner, i));
  for (let i = 0, j = 0; i < n || j < m; ) {
    const b = q[(from + j) % m]!;
    if (j >= m || (i < n && (A[i + 1]! - B[j + 1]!) * turn <= 0)) {
      w.tri(b, o[(i + 1) % n]!, o[i % n]!);
      i++;
    } else {
      w.tri(b, q[(from + j + 1) % m]!, o[i % n]!);
      j++;
    }
  }
  w.pop();
}
