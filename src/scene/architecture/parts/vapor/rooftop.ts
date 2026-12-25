import { Mat, type MeshWriter } from '../../../../engine';
import { hash } from '../../../../model';
import type { RoofCtx, RoomCtx } from '../../context';
import { bulb, edgeOut, tubeLight } from '../common';
import { bush, fern, palm, vineCurtain } from '../canopy/plants';
import { BOUGAINVILLEA, ROUND, isVapor, spine, SPINE_HALF } from './facade';
import { band, capEnd, edgePath, enter, mix, patch, roundedFoot, sweep } from './outline';
import { flamingo, lounger, parasol, roofSign } from './props';

type Use = 'pool' | 'sundeck' | 'garden';
/** What a roof is for, by neighbourhood, so adjoining roofs agree and can merge. */
export function roofUse(c: RoomCtx, cell: number, level: number): Use {
  const { centers } = c.town.grid;
  const t = hash(Math.round(centers[cell * 2]! / 13), Math.round(centers[cell * 2 + 1]! / 13), level, 58);
  return t < 0.4 ? 'pool' : t < 0.75 ? 'sundeck' : 'garden';
}

/** Low stucco wall with a lip, rounded at the corners, stepping up over a spine. */
export function parapet(w: MeshWriter, c: RoofCtx): void {
  const { swatch } = c;
  for (let k = 0; k < 4; k++) {
    if (c.edges[k] === 'joined') continue;
    const p = edgePath(c, k, c.edges[k] === 'open' ? ROUND : 0);
    enter(w, p, c.y).stream('core');
    if (c.edges[k] === 'abuts') {
      w.surface(Mat.metal, mix(swatch.trim, 0x707880, 0.4)).quad([0, 0, -0.12], [p.width, 0, -0.12], [p.width, 0.22, 0.36], [0, 0.22, 0.36]);
      continue;
    }
    const profile = [0, 0, 0.5, 0, 0.5, 0.1, 0.72, 0.1, 0.72, -0.2, 0, -0.2];
    w.surface(Mat.stucco, swatch.wall, { wear: 0.35 });
    sweep(w, p, profile.slice(0, 4));
    w.surface(Mat.stucco, swatch.trim, { wear: 0.25 });
    sweep(w, p, profile.slice(2));
    const lip = [0, 0, 0.72, 0.1, 0.72, -0.2, 0, -0.2];
    if (c.edges[(k + 1) % 4] !== 'open') capEnd(w, p, lip, 0);
    if (c.edges[(k + 3) % 4] !== 'open') capEnd(w, p, lip, 1);
    if (c.above === 0) {
      w.surface(Mat.neon, swatch.neon, { glow: 0.36 });
      sweep(w, p, [0.53, 0.09, 0.555, 0.17, 0.645, 0.17, 0.67, 0.09]);
      tubeLight(w, [p.x0, 0.6, 0.18], [p.x1, 0.6, 0.18], swatch.neon, 0.36, 0.1);
    }
    const kind = spine(c, k);
    if (kind === 'none' && c.rnd(70 + k) < 0.3) {
      const wide = Math.min(2.4, p.x1 - p.x0 - 0.4);
      const at = p.x0 + 0.2 + (p.x1 - p.x0 - 0.4 - wide) * c.rnd(74 + k);
      if (wide > 0.6) vineCurtain(w, at, 0.72, 0.2, wide, 1.5 + c.rnd(78 + k), c.rnd(79 + k), c.rnd(76 + k) < 0.6 ? BOUGAINVILLEA : undefined);
    }
    if (kind !== 'none') crest(w, p.width / 2, swatch, kind === 'brick' ? swatch.neon2 : swatch.neon);
  }
}

/** Stepped deco gable over a spine, outlined in light. */
function crest(w: MeshWriter, m: number, s: RoofCtx['swatch'], neon: number): void {
  const a = SPINE_HALF;
  w.stream('core').surface(Mat.stucco, s.trim, { wear: 0.25 });
  w.box(m - a - 0.62, 0.3, -0.24, m + a + 0.62, 1.15, 0.16, 'b');
  w.box(m - a - 0.11, 0, -0.28, m + a + 0.11, 1.75, 0.34, 'b');
  w.box(m - 0.38, 0, -0.24, m + 0.38, 2.5, 0.62, '');
  w.surface(Mat.neon, neon, { glow: 0.38 });
  w.box(m - 0.06, 0.1, 0.62, m + 0.06, 3.0, 0.7, 'b').box(m - 0.06, 2.5, -0.06, m + 0.06, 3.0, 0.62, 'fb');
  for (const d of [-1, 1]) {
    w.box(m + d * (a - 0.16) - 0.04, 0.1, 0.34, m + d * (a - 0.16) + 0.04, 1.62, 0.41, 'k');
    w.box(m + d * (a + 0.42) - 0.04, 0.72, 0.16, m + d * (a + 0.42) + 0.04, 1.04, 0.23, 'k');
  }
  bulb(w, m, 2, 0.9, neon, 200, { w: 0.8 });
}

export function rooftop(w: MeshWriter, c: RoofCtx): void {
  const { swatch } = c;
  const floor = mix(swatch.trim, 0xd8c8b8, 0.4);
  const use = c.reserved ? 'garden' : roofUse(c, c.cell, c.level);
  const plan = roundedFoot(c, ROUND);
  if (c.reserved || use !== 'pool') {
    w.surface(use === 'sundeck' ? Mat.wood : Mat.tile, use === 'sundeck' ? 0xc9a987 : floor, { wear: 0.3 }).slab(plan, c.y);
  }
  parapet(w, c);
  if (c.reserved) return;
  const opens = c.edges.filter((e) => e === 'open').length;
  const joins = c.edges.filter((e) => e === 'joined').length;
  if (use !== 'pool' && c.under >= 3 && joins <= 1) {
    crown(w, c);
    return;
  }
  w.frame(c.cx, c.y, c.cz, Math.cos(c.crnd(3) * 6.3), Math.sin(c.crnd(3) * 6.3));
  if (use === 'pool') pool(w, c, floor);
  else if (use === 'sundeck') {
    const t = c.rnd(5);
    if (t < 0.45) {
      parasol(w, 0, 0, 0, mix(swatch.neon, 0xffffff, 0.25), 0xffffff);
      lounger(w, -0.95, 0, 0.1, 0.2, mix(swatch.neon2, 0xffffff, 0.35));
      lounger(w, 0.95, 0, 0, -0.15, mix(swatch.neon2, 0xffffff, 0.35));
    } else if (t < 0.75) cabana(w, c);
    else if (opens > 1) roofSign(w, 0, 0, 0, 3.6, c.rnd(6), swatch.neon, 0xf4f4f0);
    else palmTub(w, 0, 0, c.rnd(7), swatch.trim);
    if (c.rnd(8) < 0.18) flamingo(w, 1.5, 0, 1.5, c.rnd(9) * 6);
  } else {
    palmTub(w, 0.3, 0.2, c.rnd(7), swatch.trim);
    if (c.rnd(10) < 0.5) palmTub(w, -1.3, -1.1, c.rnd(11), swatch.trim, 0.72);
    fern(w, 1.4, 0, -1.2, c.rnd(12), 1.2);
  }
}

/** Round white tub with a palm and undergrowth. */
export function palmTub(w: MeshWriter, x: number, z: number, seed: number, trim: number, size = 1): void {
  w.stream('detail').surface(Mat.stucco, trim, { wear: 0.25 }).cylinder(x, 0, z, 0.5, 0.62 * size, 0.72 * size, 10, 'none');
  w.surface(Mat.soil, 0x4a3c30).cylinder(x, 0.36, z, 0.42, 0.6 * size, 0.6 * size, 8, 'top');
  palm(w, x, 0.4, z, seed, size);
  bush(w, x + 0.25 * size, 0.4, z + 0.2 * size, seed + 0.3, 0.6 * size);
}

/** Four posts, striped roof, a curtain of light round the top. */
function cabana(w: MeshWriter, c: RoofCtx): void {
  const { swatch } = c;
  w.stream('detail').surface(Mat.wood, 0xf6f0e6, { wear: 0.2 });
  for (const x of [-1.3, 1.3]) for (const z of [-1, 1]) w.box(x - 0.06, 0, z - 0.06, x + 0.06, 2.3, z + 0.06, 'tb');
  const a = mix(swatch.neon2, 0xffffff, 0.3);
  for (let i = 0; i < 7; i++) {
    const x0 = -1.5 + (i * 3) / 7;
    w.surface(Mat.fabric, i % 2 ? a : 0xffffff, { wear: 0.1 }).box(x0, 2.3, -1.2, x0 + 3 / 7, 2.42, 1.2, 'lrb');
  }
  w.surface(Mat.fabric, 0xa89aa4).box(-1.5, 2.29, -1.2, 1.5, 2.3, 1.2, 'lrkft');
  w.surface(Mat.neon, swatch.neon2, { glow: 0.34 }).box(-1.5, 2.2, 1.2, 1.5, 2.27, 1.27, '').box(-1.5, 2.2, -1.27, 1.5, 2.27, -1.2, '');
  bulb(w, 0, 2.1, 0, swatch.neon2, 120, { w: 1.6 });
  lounger(w, -0.5, 0, 0, 0, a);
  lounger(w, 0.5, 0, 0, 0, a);
}

/** Pool sunk into the roof. Neighbouring pools flow together. */
function pool(w: MeshWriter, c: RoofCtx, floor: number): void {
  const { town, level, swatch } = c;
  const mate = (n: number) => isVapor(c, n) && !town.has(n, level + 1) && roofUse(c, n, level) === 'pool';
  const rim = patch(c, 1.3, mate);
  const basin = patch(c, 1.6, mate);
  w.stream('core').surface(Mat.tile, floor, { wear: 0.3 });
  ringTo(w, roundedFoot(c, ROUND), rim.q, c);
  w.surface(Mat.stucco, 0xffffff, { wear: 0.15 });
  band(w, rim.q, basin.q, c.y + 0.12);
  w.surface(Mat.tile, 0x46c8d8, { wear: 0.1 }).slab(basin.q, c.y - 0.75);
  for (let k = 0; k < 4; k++) {
    if (rim.joined[k]) continue;
    const l = edgeOut(w, rim.q, k, c.y);
    w.stream('core').surface(Mat.stucco, 0xffffff, { wear: 0.15 }).rect(0, 0, l, 0.12, 0);
    const n = edgeOut(w, basin.q, k, c.y);
    w.surface(Mat.tile, 0x46c8d8, { wear: 0.1 }).quad([n, -0.75, 0], [0, -0.75, 0], [0, 0.12, 0], [n, 0.12, 0]);
    w.surface(Mat.neon, 0x5af0ff, { glow: 0.3 }).quad([n, -0.42, -0.03], [0, -0.42, -0.03], [0, -0.3, -0.03], [n, -0.3, -0.03]);
  }
  w.stream('holo').surface(Mat.glass, 0x35d8f0, { glow: 0.12 }).slab(basin.q, c.y - 0.06);
  w.stream('detail').frame(c.cx, c.y, c.cz);
  w.emit(0, 0.6, 0, 0x2ad8f0, 5);
  if (!rim.joined.some(Boolean) || c.rnd(20) < 0.35) {
    const k = rim.joined.indexOf(false);
    if (k >= 0) {
      const l = edgeOut(w, rim.q, k, c.y);
      if (c.rnd(21) < 0.5) lounger(w, l / 2, 0, 0.42, Math.PI / 2, mix(swatch.neon, 0xffffff, 0.3));
      else {
        w.stream('detail').surface(Mat.metal, 0xf4f8f8);
        for (const s of [-0.22, 0.22]) w.tube([[l / 2 + s, 0.1, 0.25], [l / 2 + s, 0.85, 0.15], [l / 2 + s, 0.85, -0.3], [l / 2 + s, -0.6, -0.45]], 0.035, 4);
      }
    }
  }
  if (c.rnd(22) < 0.22) {
    w.frame(c.cx, c.y - 0.05, c.cz);
    w.stream('detail').surface(Mat.plastic, 0xff7ab0, { wear: 0.05 });
    const ring: [number, number, number][] = [];
    for (let i = 0; i <= 8; i++) ring.push([Math.cos((i / 8) * 6.283) * 0.42, 0.06, Math.sin((i / 8) * 6.283) * 0.42]);
    w.tube(ring, 0.13, 5);
  }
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

/** Ziggurat of shrinking drums with a fin through the top. */
function crown(w: MeshWriter, c: RoofCtx): void {
  const { swatch } = c;
  w.frame(c.cx, c.y, c.cz, Math.cos(c.crnd(4) * 1.5), Math.sin(c.crnd(4) * 1.5));
  let y = 0;
  for (let i = 0; i < 3; i++) {
    const r = 2.15 - i * 0.6;
    const h = 1.15 - i * 0.2;
    w.stream('core').surface(Mat.stucco, i % 2 ? swatch.trim : swatch.wall, { wear: 0.3 }).cylinder(0, y, 0, y + h, r, r, 14, 'top');
    w.surface(Mat.neon, i % 2 ? swatch.neon2 : swatch.neon, { glow: 0.36 }).cylinder(0, y + h - 0.2, 0, y + h - 0.08, r + 0.07, r + 0.07, 14, 'top');
    y += h;
  }
  w.surface(Mat.stucco, swatch.trim, { wear: 0.2 });
  for (let i = 0; i < 2; i++) {
    w.push().rotate('y', (i * Math.PI) / 2);
    w.box(-2.5, 0, -0.09, 2.5, 0.75, 0.09, 'b').box(-1.75, 0.75, -0.09, 1.75, 1.75, 0.09, 'b').box(-1.1, 1.75, -0.09, 1.1, 2.9, 0.09, 'b').box(-0.45, 2.9, -0.09, 0.45, 4.1, 0.09, 'b');
    w.pop();
  }
  w.surface(Mat.neon, swatch.neon, { glow: 0.4 }).cylinder(0, 4.1, 0, 6.2, 0.07, 0.04, 5, 'top');
  w.emit(0, 5, 0, swatch.neon, 5).emit(2.6, 1.4, 0, swatch.neon, 2).emit(-2.6, 1.4, 0, swatch.neon2, 2);
}
