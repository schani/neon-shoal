import { Mat, type MeshWriter } from '../../../../engine';
import { hash } from '../../../../model';
import type { RoofCtx, RoomCtx } from '../../context';
import { at, centreFrame, dish, edgeIn, edgeOut, openEdge, shade, shrunk, TUNGSTEN, ventPipe } from '../common';
import { palm } from '../canopy/plants';
import { steelLetters, wordWidth } from './letters';
import { body, chrome, isVapor, lit, type Look, lookFor, steel, trim } from './look';
import { band, capEnd, edgePath, enter, patch, ROUND, roundedFoot, sweep } from './outline';

type Use = 'pool' | 'terrace' | 'plant';
/** What a roof is for, by neighbourhood, so adjoining roofs agree and pools can merge. */
function roofUse(c: RoomCtx, cell: number, level: number): Use {
  const { centers } = c.town.grid;
  const t = hash(Math.round(centers[cell * 2]! / 13), Math.round(centers[cell * 2 + 1]! / 13), level, 58);
  return t < 0.22 ? 'pool' : t < 0.55 ? 'terrace' : 'plant';
}

const HEIGHT = 0.78;

/** Rendered parapet with a cast coping, rounded with the wall below. */
function parapet(w: MeshWriter, c: RoofCtx, k: Look): void {
  for (let e = 0; e < 4; e++) {
    if (c.edges[e] === 'joined') continue;
    const p = edgePath(c, e, c.edges[e] === 'open' ? ROUND : 0);
    enter(w, p, c.y).stream('core');
    if (c.edges[e] === 'abuts') {
      w.surface(Mat.bitumen, 0x4a4845, { wear: 0.8 }).quad([0, 0, -0.1], [p.width, 0, -0.1], [p.width, 0.22, 0.02], [0, 0.22, 0.02]);
      continue;
    }
    body(w, k);
    sweep(w, p, [0, 0, HEIGHT, 0]);
    w.surface(Mat.plaster, shade(k.wall, -0.2), { wear: 1 });
    sweep(w, p, [HEIGHT, -0.2, 0, -0.2]);
    trim(w, k);
    const coping = [HEIGHT, -0.24, HEIGHT, 0.055, HEIGHT + 0.012, 0.07, HEIGHT + 0.07, 0.07, HEIGHT + 0.1, -0.24, HEIGHT, -0.24];
    sweep(w, p, coping.slice(2));
    sweep(w, p, coping.slice(0, 4));
    const lip = [0, 0, HEIGHT + 0.08, 0.05, HEIGHT + 0.1, -0.24, 0, -0.2];
    if (c.edges[(e + 1) % 4] !== 'open') capEnd(w, p, lip, 0);
    if (c.edges[(e + 3) % 4] !== 'open') capEnd(w, p, lip, 1);
    // Water leaves the coping where it has cracked.
    const span = p.x1 - p.x0;
    if (span > 1.4) {
      for (let i = 0; i < 2; i++) {
        const s = c.rnd(60 + e * 2 + i);
        const x = p.x0 + 0.1 + (span - 1.1) * ((i + s) / 2);
        w.decal('leak', x, 0, x + 0.4 + s * 0.5, HEIGHT, 0, { seed: s, opacity: 0.6 + 0.4 * s });
      }
    }
  }
}

export function rooftop(w: MeshWriter, c: RoofCtx): void {
  const k = lookFor(c);
  const use = c.reserved ? 'plant' : roofUse(c, c.cell, c.level);
  w.stream('core');
  if (use === 'pool') pool(w, c, k);
  else (use === 'terrace' ? w.surface(Mat.terrazzo, 0x958c80, { wear: 0.9 }) : w.surface(Mat.bitumen, 0x56534e, { wear: 0.9 })).slab(roundedFoot(c, ROUND), c.y);
  parapet(w, c, k);
  if (c.reserved) return;
  const sign = signEdge(c, k);
  if (sign >= 0) roofLetters(w, c, k, sign);
  if (use === 'pool') return;
  const { hx, hz } = centreFrame(w, shrunk(c.foot, 0.55), c.y, Math.floor(c.crnd(3) * 4));
  if (use === 'terrace') terrace(w, c, k, hx, hz);
  else plant(w, c, k, hx, hz);
}

/** Edge that carries the hotel's name, or -1: one roof in a group, over the street. */
function signEdge(c: RoofCtx, k: Look): number {
  if (c.under < 1 || c.headroom < 8 || k.rnd(40) < 0.35) return -1;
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

/** Tiled pool sunk into the roof, lit under water. Neighbouring pools flow together. */
function pool(w: MeshWriter, c: RoofCtx, k: Look): void {
  const { town, level } = c;
  const mate = (n: number) => isVapor(c, n) && !town.has(n, level + 1) && roofUse(c, n, level) === 'pool';
  const rim = patch(c, 1.35, mate);
  const basin = patch(c, 1.65, mate);
  w.surface(Mat.terrazzo, 0x9d9488, { wear: 0.8 });
  ringTo(w, roundedFoot(c, ROUND), rim.q, c);
  w.surface(Mat.stonePaving, 0xa39b8e, { wear: 0.7 });
  band(w, rim.q, basin.q, c.y + 0.1);
  const tiles = () => w.stream('core').surface(Mat.mosaic, 0x79aeb0, { wear: 0.6 });
  tiles().slab(basin.q, c.y - 0.85);
  for (let e = 0; e < 4; e++) {
    if (rim.joined[e]) continue;
    const l = edgeOut(w, rim.q, e, c.y);
    w.stream('core').surface(Mat.stonePaving, 0x958d80, { wear: 0.7 }).rect(0, 0, l, 0.1, 0);
    const n = edgeIn(w, basin.q, e, c.y);
    tiles().rect(0, -0.85, n, 0.1, 0);
    for (const x of n > 2.4 ? [n * 0.27, n * 0.73] : [n / 2]) {
      w.stream('detail');
      chrome(w).push().translate(x, -0.45, 0).rotate('x', Math.PI / 2).cylinder(0, 0, 0, 0.02, 0.13, 0.12, 12, 'top');
      lit(w, 0xd8fff2, 0.5).cylinder(0, 0.021, 0, 0.026, 0.095, 0.095, 12, 'top').pop();
    }
  }
  w.stream('holo').surface(Mat.glass, 0x2f8f94, { glow: 0.1 }).slab(basin.q, c.y - 0.08);
  w.frame(c.cx, c.y, c.cz).stream('detail');
  w.light('rect', 0, 0, 0, { color: 0x7fe3d4, power: 55, dir: [0, 1, 0], along: [1, 0, 0], w: 2.4, h: 2.4 });
  const e = rim.joined.indexOf(false);
  if (e < 0) return;
  const l = edgeOut(w, rim.q, e, c.y);
  if (c.rnd(21) < 0.6) {
    chrome(w.stream('detail'));
    for (const s of [-0.24, 0.24]) w.tube([[l / 2 + s, 0.05, 0.28], [l / 2 + s, 0.8, 0.2], [l / 2 + s, 0.88, -0.05], [l / 2 + s, 0.75, -0.34], [l / 2 + s, -0.7, -0.38]], 0.02, 6);
  } else for (const d of [-0.5, 0.45]) at(w, l / 2 + d, 0, 0.62, Math.PI / 2 + c.rnd(23) * 0.3, () => lounger(w, 0, 0, 0, d < 0));
  void k;
}

/** Fill between a rounded room plan and a four-cornered plan inside it. */
function ringTo(w: MeshWriter, outer: readonly number[], q: readonly number[], c: RoofCtx): void {
  // Each outer point belongs to its nearest corner of the room.
  const n = outer.length / 2;
  const per: number[] = [];
  for (let i = 0; i < n; i++) {
    let best = 0;
    let d = Infinity;
    for (let k = 0; k < 4; k++) {
      const e = (outer[i * 2]! - c.foot[k * 2]!) ** 2 + (outer[i * 2 + 1]! - c.foot[k * 2 + 1]!) ** 2;
      if (e < d) {
        d = e;
        best = k;
      }
    }
    per.push(best);
  }
  w.push().frame(0, 0, 0);
  const v = (x: number, z: number) => w.vertex(x, c.y, z, 0, 1, 0, x, z);
  const inner = [0, 1, 2, 3].map((k) => v(q[k * 2]!, q[k * 2 + 1]!));
  const o = Array.from({ length: n }, (_, i) => v(outer[i * 2]!, outer[i * 2 + 1]!));
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    w.tri(inner[per[i]!]!, o[j]!, o[i]!);
    if (per[i] !== per[j]) w.tri(inner[per[i]!]!, inner[per[j]!]!, o[j]!);
  }
  w.pop();
}
