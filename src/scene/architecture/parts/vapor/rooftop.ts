import { Mat, type MeshWriter } from '../../../../engine';
import { hash } from '../../../../model';
import type { RoofCtx, RoomCtx } from '../../context';
import { at, buildingOf, centreFrame, dish, edgeIn, edgeOut, leadOf, mixColor, openEdge, shade, shrunk, TUNGSTEN, ventPipe } from '../common';
import { palm } from '../canopy/plants';
import { steelLetters, wordWidth } from './letters';
import { body, chrome, isVapor, lit, type Look, lookFor, panel, steel, trim } from './look';
import { capEnd, edgePath, enter, nose, part, patch, type Patch, type Path, plate, roundedFoot, sweep } from './outline';
import { named } from './plan';

const USES = ['terrace', 'plant', 'solarium', 'bar', 'palms'] as const;
type Use = (typeof USES)[number] | 'pool';

/** What a roof is for. A pool takes the whole of a building, otherwise its cells differ. */
function roofUse(c: RoomCtx, k: Look): Use {
  const { building: b } = c;
  if (k.rnd(80) < 0.24 && b.to > 1) return 'pool';
  const other = c.cell === leadOf(c.town.grid, c.cell) ? 0 : 1 + Math.floor(c.crnd(47) * (USES.length - 1));
  return USES[(b.family(USES.length + 3) + other) % USES.length]!;
}

/** Height of the parapet, and whether a ship's rail stands on it. */
const edgeOf = (k: Look): { height: number; rail: boolean } => (k.rnd(81) < 0.36 ? { height: 0.22 + 0.25 * k.rnd(82), rail: true } : { height: 0.6 + 0.55 * k.rnd(82), rail: false });

/** Rendered parapet with a cast coping, rounded with the wall below; over the street it may step up. */
function parapet(w: MeshWriter, c: RoofCtx, k: Look): void {
  const { height, rail } = edgeOf(k);
  for (let e = 0; e < 4; e++) {
    if (c.edges[e] === 'joined') continue;
    const p = edgePath(c, e, c.edges[e] === 'open' ? k.round : 0);
    enter(w, p, c.y).stream('core');
    if (c.edges[e] === 'abuts') {
      w.surface(Mat.bitumen, 0x4a4845, { wear: 0.8 }).quad([0, 0, -0.1], [p.width, 0, -0.1], [p.width, 0.22, 0.02], [0, 0.22, 0.02]);
      continue;
    }
    body(w, k);
    sweep(w, p, [0, 0, height, 0]);
    w.surface(Mat.plaster, shade(k.wall, -0.2), { wear: 1 });
    sweep(w, p, [height, -0.2, 0, -0.2]);
    trim(w, k);
    const coping = [height, -0.24, height, 0.055, height + 0.012, 0.07, height + 0.07, 0.07, height + 0.1, -0.24, height, -0.24];
    sweep(w, p, coping.slice(2));
    sweep(w, p, coping.slice(0, 4));
    const lip = [0, 0, height + 0.08, 0.05, height + 0.1, -0.24, 0, -0.2];
    if (c.edges[(e + 1) % 4] !== 'open') capEnd(w, p, lip, 0);
    if (c.edges[(e + 3) % 4] !== 'open') capEnd(w, p, lip, 1);
    const span = p.x1 - p.x0;
    if (rail) {
      steel(w.stream('detail'), k);
      const line = (y: number) => p.x.map((x, i) => [x - p.mx[i]! * 0.09, y, p.z[i]! - p.mz[i]! * 0.09] as const);
      for (const t of [0.35, 0.68, 1]) w.tube(line(height + 0.1 + (0.98 - height) * t), t === 1 ? 0.024 : 0.015, 6);
      const n = Math.max(1, Math.round(span / 1.4));
      for (let i = 0; i <= n; i++) w.cylinder(p.x0 + 0.05 + ((span - 0.1) * i) / n, height + 0.05, -0.09, 1.08, 0.018, 0.018, 6, 'none');
    } else if (c.building.aspects[e] === 'front' && span > 2.6 && k.rnd(83) < 0.55) crest(w, k, p.x0 + 0.1, p.x1 - 0.1, height + 0.08);
    // Water leaves the coping where it has cracked.
    if (span > 1.4) {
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

export function rooftop(w: MeshWriter, c: RoofCtx): void {
  const k = lookFor(c);
  const use = c.reserved ? 'plant' : roofUse(c, k);
  w.stream('core');
  if (use === 'pool') pool(w, c, k);
  else (use === 'plant' ? w.surface(Mat.bitumen, 0x56534e, { wear: 0.9 }) : w.surface(k.rnd(90) < 0.6 ? Mat.terrazzo : Mat.stonePaving, mixColor(0x958c80, k.wall, 0.15), { wear: 0.9 })).slab(roundedFoot(c, k.round), c.y);
  parapet(w, c, k);
  if (c.reserved) return;
  const sign = signEdge(c, k);
  if (sign >= 0) roofLetters(w, c, k, sign);
  if (use === 'pool') return;
  const { hx, hz } = centreFrame(w, shrunk(c.foot, 0.55), c.y, Math.floor(c.crnd(3) * 4));
  if (use === 'terrace') terrace(w, c, k, hx, hz);
  else if (use === 'solarium') solarium(w, c, k, hx, hz);
  else if (use === 'bar') bar(w, c, k, hx, hz);
  else if (use === 'palms') palms(w, c, k, hx, hz);
  else plant(w, c, k, hx, hz);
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
  steelLetters(w, k.name, m, y, z - 0.02, h, { paint: shade(k.trim, -0.15), lamp: k.lamp, seed: c.crnd(42), alive: 0.8 });
  w.surface(Mat.galvanised, 0x908d84, { wear: 0.9 }).box(m + wide / 2 - 0.3, 0.1, z - 0.5, m + wide / 2 + 0.05, 0.62, z - 0.22, '');
}

/** Tanks, condensers, ducts: what keeps an old hotel running. */
function plant(w: MeshWriter, c: RoofCtx, k: Look, hx: number, hz: number): void {
  const s = c.rnd(5);
  if (s < 0.42 && hx > 1.3 && hz > 1.3) stairHead(w, k, -hx + 1.15, -hz + 1.35, c.rnd(6));
  else if (s < 0.72) {
    w.stream('core').surface(Mat.concrete, 0x8c887e, { wear: 0.8 }).box(-hx + 0.1, 0, -hz + 0.1, -hx + 1.7, 0.3, -hz + 1.7, 'b');
    w.prop(s < 0.58 ? 'water_tank_wood' : 'water_tank', -hx + 0.9, 0.3, -hz + 0.9, { seed: s, wear: 0.8 });
  }
  const n = 1 + Math.floor(c.rnd(7) * 3);
  for (let i = 0; i < n; i++) w.prop('ac_condenser', hx - 0.5, 0.06, -hz + 0.6 + i * 1.05, { yaw: -Math.PI / 2, seed: c.rnd(8 + i), wear: 0.8 });
  w.run('pipe', [[hx - 0.8, 0.18, -hz + 0.2], [hx - 0.8, 0.18, hz - 0.2]], { seed: s, wear: 0.8 });
  if (c.rnd(12) < 0.6) ventPipe(w, 0.2, hz - 0.5, 0.9, 0.12, c.rnd(13) < 0.4, 0x8c8980);
  if (c.rnd(14) < 0.4) w.prop('antenna_tv', -hx + 0.3, 0, hz - 0.3, { yaw: c.rnd(15) * 6, wear: 0.7 });
  if (c.rnd(16) < 0.4) dish(w, -0.4, 0.5, hz - 0.2, 0.42, c.rnd(17) * 2 - 1);
}

/** Rendered stair head with a rounded slab for a roof, a door and its lamp. */
function stairHead(w: MeshWriter, k: Look, x: number, z: number, seed: number): void {
  body(w.stream('core'), k).box(x - 0.95, 0, z - 1.2, x + 0.95, 2.35, z + 1, 'b');
  trim(w, k).bevelBox(x - 1.15, 2.35, z - 1.4, x + 1.15, 2.5, z + 1.3, 0.02);
  w.surface(Mat.chippedPaint, 0x5c6b66, { wear: 0.9 }).box(x - 0.42, 0.04, z + 1, x + 0.42, 2.0, z + 1.03, 'kb');
  steel(w.stream('detail'), k).box(x - 0.48, 0, z + 1, x - 0.42, 2.06, z + 1.06, 'kb').box(x + 0.42, 0, z + 1, x + 0.48, 2.06, z + 1.06, 'kb').box(x - 0.48, 2.0, z + 1, x + 0.48, 2.06, z + 1.06, 'k');
  lit(w, TUNGSTEN, seed < 0.6 ? 0.4 : 0).box(x - 0.08, 2.16, z + 1, x + 0.08, 2.24, z + 1.07, 'k');
  if (seed < 0.6) w.light('point', x, 2.15, z + 1.25, { color: TUNGSTEN, power: 45, w: 0.15 });
  w.push().translate(x, 0, z + 1);
  w.decal('leak', -0.95, 0.4, -0.45, 2.35, 0, { seed }).decal('grime', -0.95, 0, 0.95, 0.6, 0, { seed });
  w.pop();
}

/** Deck chairs that wait for a season: a stack, a few left out, palms in tubs. */
function terrace(w: MeshWriter, c: RoofCtx, k: Look, hx: number, hz: number): void {
  if (c.headroom > 7 && c.rnd(20) < 0.55) palmTub(w, k, -hx + 0.7, -hz + 0.7, c.rnd(21), 0.75);
  if (c.rnd(22) < 0.5) {
    const n = 3 + Math.floor(c.rnd(23) * 3);
    at(w, hx - 0.8, 0, -hz + 1.1, 0.06, () => {
      for (let i = 0; i < n; i++) lounger(w, (i % 2) * 0.02, i * 0.13, (i % 3) * 0.02, true);
      if (c.rnd(24) < 0.5) w.surface(Mat.tarp, 0x5f7478, { wear: 0.8 }).box(-0.36, n * 0.13 + 0.16, -0.8, 0.36, n * 0.13 + 0.18, 0.4, '').box(-0.36, n * 0.13 - 0.2, 0.4, 0.36, n * 0.13 + 0.18, 0.42, '');
    });
  }
  for (let i = 0; i < 3; i++) if (c.rnd(26 + i) < 0.5) at(w, -hx + 1 + i * 0.95, 0, hz - 1, c.rnd(29 + i) * 0.5 - 0.25, () => lounger(w, 0, 0, 0, false));
  if (c.rnd(33) < 0.4) w.prop('parasol', 0.3, 0, 0, { yaw: c.rnd(34) * 6, seed: c.rnd(35), wear: 0.8 });
  if (c.rnd(36) < 0.5) for (const s of [-1, 1]) w.prop(s < 0 ? 'planter_box_long' : 'pachira', s * hx * 0.5, 0, hz - 0.1, { seed: c.rnd(37), yaw: s });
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

/** Screen of glass blocks against the wind, bent round a corner, and what is left of the furniture. */
function solarium(w: MeshWriter, c: RoofCtx, k: Look, hx: number, hz: number): void {
  const [a, b, r, tall] = [hx * (0.5 + 0.4 * c.crnd(50)), hz * (0.5 + 0.35 * c.crnd(51)), 0.7, 1.7 + 0.5 * c.crnd(52)];
  const q = nose(-a, a, 2 * b, Math.min(r, b, a - 0.1));
  w.push().translate(0, 0, -b);
  trim(w.stream('core'), k);
  // The side towards the sun stays open.
  const s = part(q, 0, q.x.length - 2);
  sweep(w, s, [0, 0.06, 0.35, 0.06, 0.35, -0.06, 0, -0.06]);
  w.surface(Mat.glassBlock, 0xffdcb4, { seed: c.crnd(53) * 0.5, wear: 0.7 });
  sweep(w, s, [0.35, 0.045, tall, 0.045]);
  sweep(w, s, [tall, -0.045, 0.35, -0.045]);
  trim(w, k);
  sweep(w, s, [tall, 0.07, tall + 0.08, 0.07, tall + 0.08, -0.07, tall, -0.07]);
  for (const end of [0, 1] as const) capEnd(w, s, [0, -0.06, 0, 0.06, tall + 0.08, 0.06, tall + 0.08, -0.06], end);
  w.pop();
  const n = Math.max(1, Math.floor((2 * a - 0.6) / 1.05));
  for (let i = 0; i < n; i++) if (c.rnd(54 + i) < 0.75) at(w, -a + 0.75 + i * 1.05, 0, 0.1 - 0.3 * c.rnd(58 + i), c.rnd(62 + i) * 0.5 - 0.25, () => lounger(w, 0, 0, 0, c.rnd(66 + i) < 0.4));
  if (c.rnd(70) < 0.5) palmTub(w, k, a * 0.7, b * 0.6, c.rnd(71), 0.6);
}

/** Bar with a rounded counter under a slab, shut for the winter or for good. */
function bar(w: MeshWriter, c: RoofCtx, k: Look, hx: number, hz: number): void {
  const [a, b] = [Math.min(1.7, hx * 0.75) * (0.8 + 0.2 * c.crnd(50)), Math.min(1.25, hz * 0.6)];
  const q = nose(-a, a, 2 * b, Math.min(0.75, b, a - 0.1));
  const top = 2.35 + 0.3 * c.crnd(51);
  w.push().translate(0, 0, -hz + 0.15);
  panel(w.stream('core'), k);
  sweep(w, q, [0, 0, 1.02, 0]);
  w.rect(-a, 0, a, top, 0);
  steelTop(w, q);
  w.surface(Mat.shutter, k.cloth, { wear: 0.9 });
  sweep(w, q, [1.07, -0.12, top, -0.12]);
  trim(w, k);
  const roof = [top, -0.2, top, 0.5, top + 0.14, 0.5, top + 0.18, 0.42];
  sweep(w, q, roof);
  w.surface(Mat.bitumen, 0x56534e, { wear: 0.9 });
  plate(w, q, top + 0.18, true, 0.42);
  for (let i = 0; i < 3; i++) if (c.rnd(54 + i) < 0.7) w.prop('stool_bar', -a * 0.7 + i * a * 0.7, 0, 2 * b + 0.42, { yaw: c.rnd(57 + i) * 6, seed: c.rnd(60 + i), wear: 0.8 });
  if (c.rnd(63) < 0.4) {
    lit(w.stream('detail'), TUNGSTEN, 0.42).cylinder(0, top - 0.07, 2 * b + 0.25, top, 0.07, 0.07, 9, 'both');
    w.light('point', 0, top - 0.2, 2 * b + 0.25, { color: TUNGSTEN, power: 50, w: 0.15 });
  }
  w.pop();
  if (hz > 2) w.prop('parasol', hx * 0.6, 0, hz * 0.6, { yaw: c.rnd(64) * 6, seed: c.rnd(65), wear: 0.8 });
}
function steelTop(w: MeshWriter, q: Path): void {
  w.surface(Mat.steel, 0xa8a59b, { wear: 0.8 });
  sweep(w, q, [1.02, 0, 1.02, 0.12, 1.07, 0.12, 1.07, -0.14]);
}

/** A few palms in tubs that nobody waters, on a floor of cracked tiles. */
function palms(w: MeshWriter, c: RoofCtx, k: Look, hx: number, hz: number): void {
  const n = 1 + Math.floor(3 * c.crnd(50));
  for (let i = 0; i < n; i++) {
    const s = c.crnd(51 + i);
    const [x, z] = [-hx + 0.6 + (2 * hx - 1.2) * ((i + 0.2 + 0.6 * s) / n), (hz - 0.6) * (i % 2 ? 0.8 : -0.8)];
    if (c.headroom > 7 && s < 0.7) palmTub(w, k, x, z, s, 0.5 + 0.45 * s);
    else w.prop('planter_box_long', x, 0, z, { yaw: s * 3, seed: s, wear: 1 }).prop(s < 0.85 ? 'shrub_dry' : 'shrub', x, 0.36, z, { yaw: s * 9, seed: s, scale: 0.8 });
  }
  w.prop('bench_street', 0, 0, 0, { yaw: c.crnd(55) * 6, seed: c.crnd(56), wear: 0.9, scale: 0.85 });
  if (c.rnd(57) < 0.5) w.prop('chair_bistro', hx * 0.5, 0, 0.2, { yaw: c.rnd(58) * 6, wear: 0.9 });
  for (let i = 0; i < 2; i++) w.groundDecal('crack', -hx + hx * c.rnd(59 + i), -hz + i, hx * c.rnd(61 + i), hz * 0.4 + i * 0.5, 0.004, { seed: c.rnd(63 + i) });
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
