import { Mat, type MatId, type MeshWriter } from '../../../../engine';
import { hash } from '../../../../model';
import type { WallCtx } from '../../context';
import { cableRun, downlight, fireEscape, FLUORESCENT, mural, riser, type Rung, scaffold, shade, standpipe, TUNGSTEN } from '../common';
import { coverOf, type Root, rootsOf } from './cover';
import { concrete, drumTint, type Look, roll, rust } from './look';
import { balcony, fill, oriel, pierced, type Spot, trough } from './openings';
import { type Feature, planStorey, type Scrap, type Storey } from './plan';
import { creeper, fern, hedgeRow, stem, vineCurtain } from './plants';

/** One storey of the estate: its structure, what fills it, who lives there and what grows on it. */
export function storey(w: MeshWriter, c: WallCtx): void {
  const p = planStorey(c);
  const { k } = p;
  const e = c.wall.edge;
  const { h, level } = c;
  const roots = rootsOf(c, k);
  const cover = coverOf(roots);
  const { lx, lz, rx, rz, y0 } = c.wall;
  const grown = (x: number, y: number) => cover(lx + rx * x, y0 + y, lz + rz * x);
  const lushness = lightAndWater(c, k);
  const spot = (i: number, x: number): Spot => ({ c, p, lush: Math.min(1, Math.max(lushness(x), grown(x, 1))), r: (n) => hash(c.cell * 4 + e, level * 64 + i, n, 67) });

  w.push().translate(0, 0, p.jut);
  const [xl, xr] = [-c.ml * p.jut, c.w + c.mr * p.jut];
  skin(w.stream('core'), p);
  pierced(w, xl, 0, xr, h, p.openings);
  if (p.jut) {
    // A storey put on top and wider than the house.
    for (const [x, s] of [[xl, -1], [xr, 1]] as const) w.quad([x, 0, s < 0 ? -p.jut : 0], [x, 0, s < 0 ? 0 : -p.jut], [x, h, s < 0 ? 0 : -p.jut], [x, h, s < 0 ? -p.jut : 0]);
    concrete(w, k);
    if (level === p.zone.from) w.quad([xl, 0, -p.jut], [xr, 0, -p.jut], [xr, 0, 0], [xl, 0, 0]);
    if (level === p.zone.to) w.quad([xl, h, 0], [xr, h, 0], [xr, h, -p.jut], [xl, h, -p.jut]);
    if (level === p.zone.from) for (let i = 0, n = Math.round(c.w / 1.6); i <= n; i++) w.box((c.w * i) / n - 0.07, -0.34, -p.jut, (c.w * i) / n + 0.07, 0, -0.03, 'kt');
  }
  frame(w, c, p);
  p.openings.forEach((o, i) => fill(w, o, spot(i, (o.x0 + o.x1) / 2)));
  p.trays.forEach((t, i) => balcony(w, t, spot(20 + i, (t.x0 + t.x1) / 2), [!p.trays.some((o) => Math.abs(o.x1 - t.x0) < 0.02), !p.trays.some((o) => Math.abs(o.x0 - t.x1) < 0.02)]));
  p.boxes.forEach((b, i) => oriel(w, b, spot(30 + i, (b.x0 + b.x1) / 2)));
  for (const f of p.features) feature(w, c, p, f);
  for (const o of p.scraps) scrap(w, p, o, roll(c, e, level, 95));
  dress(w, c, p, spot(40, c.w / 2));
  stains(w, c, p);
  growth(w, c, p, roots, grown, lushness);
  if (level === 1) foot(w, c, p, lushness);
  w.pop();
}

function skin(w: MeshWriter, p: Storey): void {
  const { k } = p;
  const [mat, color]: [MatId, number] = p.skin === 'cladding' ? [k.cladding, k.claddingColor] : p.skin === 'other' ? [k.other, k.otherColor] : [k.infill, k.infillColor];
  w.surface(mat, color, { wear: 0.9 });
}

/** Plants do well in the light, high up and across a wide street, and next to whatever leaks. */
function lightAndWater(c: WallCtx, k: Look): (x: number) => number {
  const { building: b, level, wall } = c;
  const sun = 0.5 + 0.5 * (wall.nz * 0.8 + wall.nx * 0.6);
  const sky = Math.min(1, c.opposite / 16) * 0.6 + (0.4 * level) / Math.max(4, b.to);
  const drain = c.frnd(wall.edge, 1) < 0.5 ? 0 : c.w;
  const wet = Math.max(level === b.to ? 0.7 : 0, level < 3 ? 0.5 : 0);
  return (x) => k.grown * Math.min(1, 0.15 + 0.4 * sun * sky + 0.55 * Math.max(wet, 1 - Math.abs(x - drain) / (1.5 + 3 * c.frnd(wall.edge, 2))));
}

/** Course round the building, closed at both ends. */
function course(w: MeshWriter, c: WallCtx, y0: number, y1: number, z: number): void {
  const [l, r] = [-c.ml * z, c.w + c.mr * z];
  w.quad([l, y0, z], [r, y0, z], [r, y1, z], [l, y1, z]).quad([l, y1, z], [r, y1, z], [c.w, y1, 0], [0, y1, 0]).quad([0, y0, 0], [c.w, y0, 0], [r, y0, z], [l, y0, z]);
  w.quad([0, y0, 0], [l, y0, z], [l, y1, z], [0, y1, 0]).quad([r, y0, z], [c.w, y0, 0], [c.w, y1, 0], [r, y1, z]);
}

/** Columns, slab edge, joints and sun-breaks. */
function frame(w: MeshWriter, c: WallCtx, p: Storey): void {
  const { k, slab, fins } = p;
  const { h } = c;
  concrete(w.stream('core'), k);
  const top = slab ? h - slab.tall : h;
  if (slab) course(w, c, top, h, slab.out);
  for (const { x0, x1, out } of p.columns) w.box(x0 < 0.01 && c.ml > 0 ? -c.ml * out : x0, 0, 0, x1 > c.w - 0.01 && c.mr > 0 ? c.w + c.mr * out : x1, top, out, 'ktb');
  if (fins) {
    for (const y of fins.ys) course(w, c, y, y + 0.12, fins.out);
    course(w, c, h - 0.1, h, fins.out);
    for (const x of fins.xs) {
      const [a, b] = [Math.max(0, x - fins.thick), Math.min(c.w, x + fins.thick)];
      w.box(a, 0.12, 0, b, h - 0.1, fins.out - 0.015, 'ktb');
    }
  }
  if (p.joints.length) {
    w.stream('detail').surface(Mat.rubber, 0x2a2a27, { wear: 1 });
    for (const x of p.joints) w.rect(x - 0.012, 0, x + 0.012, h, 0.003);
    w.rect(0, 0, c.w, 0.024, 0.003);
  }
}

/** What runs along under the windows, or over them. */
function dress(w: MeshWriter, c: WallCtx, p: Storey, s: Spot): void {
  if (!p.dress || c.wall.walkOut || c.opposite < 3) return;
  const { k } = p;
  const low = Math.min(...p.openings.map((o) => o.y0), 1.2);
  if (p.dress === 'trough') {
    // Not all of it is still there.
    const [a, b] = [0.15 + c.w * 0.3 * s.r(1), c.w - 0.15 - c.w * 0.3 * s.r(2)];
    if (b - a > 1) trough(w, a, b, low - 0.04, 0.05, s.r(3), s.lush);
  } else if (p.dress === 'hood') {
    concrete(w.stream('core'), k);
    course(w, c, 2.74, 2.84, 0.42 + 0.2 * c.frnd(c.wall.edge, 60));
  } else {
    w.stream('detail').surface(Mat.galvanised, 0x858278, { wear: 1 });
    for (const [y, r] of [[low - 0.24, 0.045], [low - 0.4, 0.03]] as const) w.tube([[0.05, y, 0.1], [c.w - 0.05, y + 0.02, 0.1]], r, 6);
    for (let x = 0.5; x < c.w; x += 1.5) w.box(x, low - 0.46, 0, x + 0.03, low - 0.16, 0.1, 'k');
  }
}

/** Water has run down the same way for years: long streaks through the storeys, others from every ledge. */
function stains(w: MeshWriter, c: WallCtx, p: Storey): void {
  const { building: b, level, h } = c;
  const e = c.wall.edge;
  const out = p.slab?.out ?? 0;
  for (let i = 0; i < 2; i++) {
    const x = 0.2 + (c.w - 1.4) * c.frnd(e, 62 + i);
    // From the roof down, or from a pipe that burst somewhere.
    const from = i ? b.from + Math.floor((b.to - b.from + 1) * c.frnd(e, 64)) : b.to;
    const fade = 1 - (from - level) / (3 + 7 * c.frnd(e, 66 + i));
    if (level <= from && fade > 0) w.decal('leak', x, 0, x + 0.7 + 0.5 * c.frnd(e, 68), h + 0.15, 0.003, { seed: roll(c, e, level, 71 + i), opacity: 0.35 + 0.65 * fade });
  }
  if (!out) return;
  const n = Math.ceil(c.w / 2.6);
  for (let i = 0; i < n; i++) {
    const s = roll(c, e, level, 74 + i);
    const x = (c.w - 0.9) * ((i + s) / n);
    if (s < 0.7) w.decal('leak', x, h - 1.1 - s * 1.4, x + 0.3 + s * 0.6, h - (p.slab?.tall ?? 0), 0.002, { seed: s, opacity: 0.85 });
    if (s > 0.4) w.decal(s > 0.75 ? 'rust' : 'leak', x + 0.2, h - (p.slab?.tall ?? 0), x + 0.8, h, out + 0.002, { seed: 1 - s, opacity: 0.8 });
  }
}

/** What was hung on a blank stretch, or put right on it. */
function scrap(w: MeshWriter, { k }: Storey, { kind, x, y }: Scrap, s: number): void {
  switch (kind) {
    case 'grille':
      w.prop('vent_grille', x, y + 0.6, 0, { seed: s, wear: 1 }).decal('leak', x - 0.3, y - 0.9, x + 0.3, y + 0.5, 0.001, { seed: s });
      break;
    case 'fan':
      w.prop('vent_fan', x, y + 0.5, 0, { seed: s, wear: 1 }).decal('grime', x - 0.4, y - 0.2, x + 0.4, y + 1, 0.001, { seed: s });
      break;
    case 'dish':
      w.prop('satellite_dish', x, y + 0.4, 0, { seed: s, wear: 1 });
      break;
    case 'box':
      w.prop('electric_box', x, y, 0, { seed: s, wear: 1 });
      cableRun(w, [[x, y + 0.25, 0.03], [x + (s - 0.5) * 0.6, 3.1, 0.03]], 2, s);
      break;
    case 'mended':
      w.decal('patch', x - 0.5 - 0.5 * s, y - 0.8, x + 0.5 + 0.5 * s, y + 0.5 + s * 0.6, 0.001, { seed: s, tint: shade(k.infillColor, s < 0.5 ? 0.12 : -0.14) }).decal('crack', x - 0.8, y - 0.4, x + 0.7, y + 1, 0.002, { seed: s });
      break;
    case 'bricks': {
      // An opening somebody closed.
      const [a, b] = [0.38 + 0.2 * s, y - 0.1];
      w.stream('detail').surface(s < 0.6 ? Mat.brick : Mat.concrete, s < 0.6 ? 0x8c7468 : 0x8a897f, { wear: 0.9 }).rect(x - a, b, x + a, b + 1 + 0.5 * s, 0.006);
      concrete(w, k).box(x - a - 0.12, b + 1 + 0.5 * s, 0, x + a + 0.12, b + 1.14 + 0.5 * s, 0.02, 'k');
      w.decal('leak', x - a, b - 0.8, x, b + 0.1, 0.002, { seed: s });
    }
  }
}

/** The part of something tall that crosses this storey. */
function feature(w: MeshWriter, c: WallCtx, p: Storey, f: Feature): void {
  const { k } = p;
  const { h, level } = c;
  const e = c.wall.edge;
  const r = (n: number) => hash(c.cell * 4 + e, f.from, n, 68);
  const s = (n: number) => roll(c, e, level, 80 + n);
  const [first, last] = [level === f.from, level === f.to];
  const m = (f.x0 + f.x1) / 2;
  const rung: Rung = { x0: f.x0, x1: f.x1, h, index: level - f.from, count: f.to - f.from + 1, r, s };
  switch (f.kind) {
    case 'escape':
      fireEscape(w, rung);
      break;
    case 'scaffold':
      scaffold(w, rung);
      break;
    case 'mural':
      mural(w, rung, k.infillColor);
      break;
    case 'riser':
      riser(w, rung);
      break;
    case 'lift': {
      const deep = 1.45;
      w.stream('core').surface(k.other, k.otherColor, { wear: 0.9 });
      const slit = { x0: m - 0.3, x1: m + 0.3, y0: 0.3, y1: h - 0.3, fill: 'block', act: null, deep: 0.1 } as const;
      w.box(f.x0, 0, 0, f.x1, h, deep, 'kftb');
      w.push().translate(0, 0, deep);
      pierced(w, f.x0, 0, f.x1, h, [slit]);
      w.surface(r(13) < 0.5 ? Mat.glassBlock : Mat.grate, r(13) < 0.5 ? 0xd6dcc8 : 0x55514a, { seed: s(13), wear: 0.9 }).rect(slit.x0, slit.y0, slit.x1, slit.y1, -0.08);
      w.pop();
      if (last) w.surface(Mat.bitumen, 0x54534b, { wear: 1 }).box(f.x0 - 0.08, h, 0, f.x1 + 0.08, h + 0.16, deep + 0.08, 'k');
      else if (first) concrete(w, k).box(f.x0 - 0.05, -0.2, 0, f.x1 + 0.05, 0, deep + 0.05, 'k');
      if (s(14) < 0.4) w.decal('rust', f.x0 + 0.1, h - 1.6, f.x0 + 0.6, h, deep + 0.002, { seed: s(15) });
      break;
    }
    case 'shaft':
      rust(w.stream('detail'));
      if (s(16) < 0.3) downlight(w, m, h * 0.5, 0.1, s(16) < 0.15 ? FLUORESCENT : TUNGSTEN, 14, 1.4);
  }
}

/** Creepers inside the outline of their roots, curtains where they meet a ledge, moss on what stays wet. */
function growth(w: MeshWriter, c: WallCtx, p: Storey, roots: readonly Root[], grown: (x: number, y: number) => number, lush: (x: number) => number): void {
  const { h, level } = c;
  const { k, slab, fins } = p;
  const e = c.wall.edge;
  const hue = k.rnd(140);
  const edge = slab ? h - slab.tall : h;
  const front = (x: number, y: number): number => {
    if (fins) return fins.out;
    const column = p.columns.find((o) => x > o.x0 - 0.2 && x < o.x1 + 0.2);
    return Math.max(slab && y > edge - 0.2 ? slab.out : 0, column?.out ?? 0);
  };
  const kept = p.openings.filter((o) => o.fill !== 'board' && o.fill !== 'brick' && o.fill !== 'sheet' && !(o.fill === 'dark' && k.grown > 0.5));
  const clear = [...kept.map((o) => (o.fill === 'door' ? { ...o, x0: o.x0 - 0.3, x1: o.x1 + 0.3, y1: o.y1 + 0.4 } : o)), ...p.boxes, ...p.features.filter((f) => f.kind !== 'mural' && f.kind !== 'riser' && f.kind !== 'scaffold').map((f) => ({ x0: f.x0, x1: f.x1, y0: 0, y1: h }))];
  const taken = p.trays.filter((t) => t.use === 'glazed' || t.use === 'screen').map((t) => ({ x0: t.x0, x1: t.x1, y0: 0, y1: h }));
  creeper(w, c.w, h, grown, front, [...clear, ...taken], hash(c.cell * 4 + e, level, 69), hue);
  for (const o of roots) {
    if (!o.up) continue;
    // Woody stems go up from the root; only the wall they stand on shows them.
    for (const [side, x, z] of [[1, c.wall.lx, c.wall.lz], [-1, c.wall.lx + c.wall.rx * c.w, c.wall.lz + c.wall.rz * c.w]] as const) {
      if (Math.hypot(o.x - x, o.z - z) > 1.2) continue;
      for (let i = 0; i < 3; i++) stem(w, (y) => {
        const t = (c.wall.y0 + y - o.y) / (o.long * (0.5 + 0.15 * i));
        const off = 0.12 + 0.1 * i + (0.3 + 0.8 * i) * t + 0.13 * Math.sin(y * 1.1 + i * 2 + level * 3.74);
        return t < 1 ? [side > 0 ? off : c.w - off, 0.045 * (1 - t) + 0.008] : null;
      }, h, (x_, y) => front(x_, y) + 0.05);
    }
  }
  // Over the edge of slabs and balconies.
  const drops = [...(slab ? [{ x0: 0.1, x1: c.w - 0.1, y: h - 0.04, z: slab.out }] : []), ...p.trays.filter((t) => t.use !== 'glazed').map((t) => ({ x0: t.x0, x1: t.x1, y: 0.02, z: t.reach + 0.02 }))];
  for (const d of drops) {
    const n = Math.max(1, Math.round((d.x1 - d.x0) / 0.9));
    for (let i = 0; i < n; i++) {
      const x = d.x0 + ((d.x1 - d.x0) * i) / n;
      const v = grown(x + 0.45, d.y);
      const s = roll(c, e, level, 90 + i);
      if (v < 0.12 || s > v * 1.5 || p.features.some((f) => f.kind !== 'mural' && x < f.x1 && x + 0.9 > f.x0)) continue;
      vineCurtain(w, x, d.y, d.z + 0.01, (d.x1 - d.x0) / n, 0.4 + 1.8 * v * s, hue * 7 + s * 3);
    }
  }
  if (slab && level > 1 && k.grown > 0.35) {
    // Moss on the ledge of the storey below, thickest near the drain.
    const drain = c.frnd(e, 1) < 0.5;
    const l = c.w * (0.15 + 0.5 * lush(drain ? 0 : c.w));
    const x = drain ? 0 : c.w - l;
    w.stream('detail').surface(Mat.moss, 0x6b7450, { wear: 0.7 }).quad([x, 0.014, slab.out - 0.02], [x + l, 0.014, slab.out - 0.02], [x + l, 0.03, 0], [x, 0.03, 0]);
  }
  if (c.grounded && c.w > 2.6 && c.frnd(e, 4) < 0.6) {
    const x = c.frnd(e, 1) < 0.5 ? 0.14 : c.w - 0.14;
    const z = Math.max(front(x, 1), front(x, h)) + 0.08;
    standpipe(w, x, z, 0, h, 0.05, 0x7d7a70, Mat.galvanised);
    w.decal('moss', x - 0.4, 0, x + 0.4, 0.6 + roll(c, e, level, 88), 0.004, { seed: roll(c, e, level, 89), opacity: 0.9 });
  }
  if (roll(c, e, level, 87) < 0.3 && level > 1) cableRun(w, [[0.2, edge - 0.12, 0.04], [c.w * (0.3 + 0.4 * roll(c, e, level, 86)), edge - 0.22, 0.04], [c.w - 0.2, edge - 0.1, 0.04]], 2, roll(c, e, level, 85));
}

/** Beds of old planks and sheet steel along the wall, water butts, weeds where the wall meets the ground. */
function foot(w: MeshWriter, c: WallCtx, p: Storey, lush: (x: number) => number): void {
  if (c.opposite < 3.5 || c.rise > 0.3) return;
  const e = c.wall.edge;
  const shut = p.openings.filter((o) => o.y0 < 0.3).map((o) => [o.x0 - 0.35, o.x1 + 0.35] as const).sort((a, b) => a[0] - b[0]);
  let x = 0.2;
  let i = 0;
  for (const [a, b] of [...shut, [c.w - 0.2, c.w] as const]) {
    for (; a - x > 0.7 && i < 6; i++) {
      const s = c.rnd(80 + e * 9 + i);
      const long = Math.min(a - x, 0.9 + 1.9 * c.rnd(85 + e * 7 + i));
      const l = lush(x);
      if (s < 0.45 && long > 1.1) bed(w, x, 0, 0.12, long, 0.42 + 0.25 * s, 0.25 + 0.4 * c.rnd(86 + e * 7 + i), s, l);
      else if (s < 0.6) {
        w.prop('barrel_plastic', x + 0.35, 0, 0.42, { yaw: s * 9, seed: s, tint: drumTint(s), wear: 0.9 });
        if (long > 1.2) w.prop('barrel_rusty', x + 1, 0, 0.4, { yaw: s * 5, seed: s });
      } else if (s < 0.75) {
        w.prop(s < 0.68 ? 'potted_plant_tall' : 'potted_plant_broad', x + 0.35, 0, 0.35, { yaw: s * 6, seed: s });
        fern(w, x + 0.9, 0, 0.22, s * 3, 0.9);
      } else if (s < 0.9) hedgeRow(w, x, x + long, 0, 0.16, s, 0.6 + 0.4 * l);
      x += long + 0.15;
    }
    x = Math.max(x, b);
  }
}

/** Raised bed: boards or rusted plates between posts, thick growth on top. Origin at its left back corner. */
export function bed(w: MeshWriter, x: number, y: number, z: number, long: number, deep: number, tall: number, seed: number, lush: number): void {
  const planks = seed % 0.4 < 0.22;
  w.stream('detail').surface(planks ? Mat.planks : Mat.rust, planks ? 0x7a6f60 : 0x76594a, { wear: 0.95 });
  w.box(x, y, z, x + long, y + tall, z + deep, 'bt');
  if (planks) for (const p of [x - 0.02, x + long - 0.05]) w.box(p, y, z + deep, p + 0.07, y + tall + 0.05, z + deep + 0.04, 'kb');
  else w.box(x - 0.015, y + tall - 0.04, z - 0.01, x + long + 0.015, y + tall, z + deep + 0.02, 'b');
  w.surface(Mat.soil, 0x43372b).quad([x, y + tall - 0.06, z + deep], [x + long, y + tall - 0.06, z + deep], [x + long, y + tall - 0.06, z], [x, y + tall - 0.06, z]);
  const t = y + tall - 0.08;
  hedgeRow(w, x + 0.1, x + long - 0.1, t, z + deep * 0.72, seed, 0.75 + 0.35 * lush);
  hedgeRow(w, x + 0.15, x + long - 0.15, t, z + deep * 0.3, seed + 0.41, 1 + 0.4 * lush);
  const n = Math.max(1, Math.round(long / 0.9));
  for (let i = 0; i < n; i++) {
    const s = (seed * 13 + i * 0.37) % 1;
    w.prop((['fern_large', 'shrub', 'anthurium', 'fern', 'calathea', 'shrub_dry'] as const)[Math.floor(s * 6)]!, x + (long * (i + 0.5)) / n, t, z + deep * 0.45, { yaw: s * 30, seed: s, scale: 0.75 + 0.35 * s });
  }
}
