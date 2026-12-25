import { Mat, type MeshWriter } from '../../../../engine';
import type { WallCtx } from '../../context';
import { barsUp, band, cableRun, clearSpan, downlight, FLUORESCENT, type Hole, holedWall, laundry, mixColor, shade, sill, slats, standpipe, TUNGSTEN } from '../common';
import { glazing } from './glass';
import { concrete, drumTint, GROW, infill, type Look, PLAIN, rust } from './look';
import { bush, climbers, fern, green, hedgeRow, ivyPatch, vineCurtain } from './plants';

type Kind = 'grow' | 'balcony' | 'glazed' | 'window' | 'blind' | 'shutter' | 'door';
interface Bay {
  kind: Kind;
  x0: number;
  x1: number;
  i: number;
}

const COLUMN = 0.4;
const PROUD = 0.1;
const SLAB = 0.3;
const LEDGE = 0.17;
const REACH = 1.1;

/** Water comes down one side of every wall; growth is thickest there and thins out across it. */
const wet = (c: WallCtx, x: number): number => {
  const e = c.wall.edge;
  const from = c.frnd(e, 1) < 0.5 ? x : c.w - x;
  return Math.max(0, 1 - from / (2.2 + 3 * c.frnd(e, 2)));
};

/** Strung with cables for climbers from the pavement to the roof. */
const trellised = (c: WallCtx, k: Look): boolean => c.grounded && c.w > 2.6 && c.frnd(c.wall.edge, 8) < 0.55 * k.grown;

function bays(c: WallCtx, k: Look): Bay[] {
  const e = c.wall.edge;
  const n = Math.max(1, Math.round(c.w / 3.1));
  const step = c.w / n;
  const out: Bay[] = [];
  const strung = trellised(c, k);
  const open = c.opposite > 5 && !c.wall.walkOut && c.level > 1;
  const middle = Math.floor(n / 2);
  const [near, far] = clearSpan(c, REACH);
  for (let i = 0; i < n; i++) {
    const [x0, x1] = [i * step + COLUMN / 2 + (i ? 0 : 0.18), (i + 1) * step - COLUMN / 2 - (i + 1 < n ? 0 : 0.18)];
    const s = c.frnd(e, 10 + i) * 0.72 + c.rnd(20 + e * 5 + i) * 0.28;
    let kind: Kind;
    if (c.door && i === middle) kind = 'door';
    else if (c.level === 1) kind = s < 0.34 ? 'grow' : s < 0.6 ? 'window' : s < 0.74 ? 'shutter' : 'blind';
    else if (open && x0 > near - 0.15 && x1 < far + 0.15 && s < (strung ? 0.18 : 0.36 + 0.2 * k.grown)) kind = strung || s < 0.13 ? 'glazed' : 'balcony';
    else kind = s < 0.62 ? 'window' : s < 0.8 ? 'grow' : 'blind';
    if (c.rise > 0.3 && kind !== 'door') kind = 'blind';
    out.push({ kind, x0, x1, i });
  }
  return out;
}

/** One storey of the estate: a cast frame, whatever fills its bays, and what grows on it. */
export function storey(w: MeshWriter, c: WallCtx, k: Look): void {
  const { h } = c;
  const e = c.wall.edge;
  const list = bays(c, k);
  const holes: Hole[] = list.flatMap((b) => {
    const m = (b.x0 + b.x1) / 2;
    const half = (b.x1 - b.x0) / 2;
    switch (b.kind) {
      case 'grow':
        return [{ x0: b.x0 + 0.04, x1: b.x1 - 0.04, y0: c.level === 1 ? 0.42 : 0.14, y1: h - SLAB - 0.08 }];
      case 'window':
        return [{ x0: m - Math.min(0.75, half - 0.15), x1: m + Math.min(0.75, half - 0.15), y0: 0.95, y1: 2.4 }];
      case 'balcony':
      case 'glazed':
        return [{ x0: m - Math.min(0.95, half - 0.2), x1: m + Math.min(0.95, half - 0.2), y0: 0.04, y1: 2.25 }];
      case 'door':
        return [{ x0: m - 0.5, x1: m + 0.5, y0: 0, y1: 2.12 }];
      case 'shutter':
        return [{ x0: b.x0 + 0.1, x1: b.x1 - 0.1, y0: 0, y1: 2.5 }];
      default:
        return [];
    }
  });
  infill(w.stream('core'), k);
  holedWall(w, 0, 0, c.w, h, holes, 0.22);
  concrete(w, k);
  for (const o of holes) if (o.y0 === 0) w.quad([o.x0, 0.015, 0], [o.x1, 0.015, 0], [o.x1, 0.015, -0.22], [o.x0, 0.015, -0.22]);
  frame(w, c, k, list);
  for (const b of list) {
    const hole = holes.find((o) => o.x0 >= b.x0 - 0.01 && o.x1 <= b.x1 + 0.01);
    fillBay(w, c, k, b, hole);
  }
  if (trellised(c, k)) trellis(w, c, holes, list);
  growth(w, c, k, list);
  const drain = c.frnd(e, 1) < 0.5 ? 0.12 : c.w - 0.12;
  if (c.grounded && c.w > 2.6) {
    standpipe(w, drain, PROUD + 0.09, 0, h, 0.055, 0x7d7a70, Mat.galvanised);
    w.decal('moss', drain - 0.35, 0, drain + 0.35, 1.1, PROUD + 0.002, { seed: c.frnd(e, 3), opacity: 0.9 });
  }
  if (c.frnd(e, 4) < 0.45) cableRun(w, [[0.3, h - SLAB - 0.12, 0.04], [c.w * 0.5, h - SLAB - 0.2, 0.04], [c.w - 0.3, h - SLAB - 0.1, 0.04]], 2, c.frnd(e, 5));
}

/** Columns and the slab edge, standing proud of the walls. */
function frame(w: MeshWriter, c: WallCtx, k: Look, list: readonly Bay[]): void {
  const { h } = c;
  concrete(w.stream('core'), k);
  band(w, c, h - SLAB, h, LEDGE, 0.02);
  const top = h - SLAB;
  const left = c.wall.left === 'convex' ? c.ml * PROUD : 0;
  const right = c.wall.right === 'convex' ? c.mr * PROUD : 0;
  w.box(-left, 0, 0, COLUMN, top, PROUD, left ? 'ktbl' : 'ktb');
  w.box(c.w - COLUMN, 0, 0, c.w + right, top, PROUD, right ? 'ktbr' : 'ktb');
  for (const b of list.slice(1)) w.box((c.w * b.i) / list.length - COLUMN / 2, 0, 0, (c.w * b.i) / list.length + COLUMN / 2, top, PROUD, 'ktb');
  const e = c.wall.edge;
  for (let i = 0; i < 3; i++) {
    const s = c.rnd(40 + e * 8 + i);
    const x = 0.1 + (c.w - 1.2) * ((i + s) / 3);
    if (s < 0.8) w.decal('leak', x, h - SLAB - 0.9 - s * 1.3, x + 0.35 + s * 0.5, h - SLAB, 0.002, { seed: s, opacity: 0.9 });
    if (s > 0.4) w.decal('leak', x + 0.2, h - SLAB, x + 0.9, h - 0.02, LEDGE + 0.002, { seed: 1 - s, opacity: 0.8 });
    if (s > 0.55) w.decal('rust', x, h - SLAB + 0.02, x + 0.3, h - 0.06, LEDGE + 0.003, { seed: s });
  }
  if (c.level > 1 && k.grown > 0.45) {
    // Moss along the ledge of the storey below.
    const x0 = c.frnd(e, 6) * c.w * 0.4;
    const x1 = Math.min(c.w, x0 + c.w * (0.3 + 0.4 * k.grown));
    w.surface(Mat.moss, 0x6b7450, { wear: 0.7 }).quad([x0, 0.014, LEDGE - 0.02], [x1, 0.014, LEDGE - 0.02], [x1, 0.03, 0], [x0, 0.03, 0]);
  }
}

function fillBay(w: MeshWriter, c: WallCtx, k: Look, b: Bay, o: Hole | undefined): void {
  const e = c.wall.edge;
  const r = (n: number) => c.rnd(100 + e * 200 + b.i * 40 + n);
  const f = (n: number) => c.frnd(e, 100 + b.i * 20 + n);
  const lamp = f(1) < (b.kind === 'glazed' ? 0.42 : 0.3) ? (f(2) < 0.75 ? GROW : PLAIN) : null;
  if (!o) {
    if (b.x1 - b.x0 > 1) {
      w.decal(r(1) < 0.5 ? 'crack' : 'patch', b.x0 + 0.1, 0.6 + r(2), b.x0 + 1.1, 1.8 + r(2), 0, { seed: r(3), tint: shade(k.infillColor, -0.1) });
      if (r(4) < 0.5) w.prop('vent_fan', (b.x0 + b.x1) / 2, 2.2, 0, { seed: r(5), wear: 0.9 });
    }
    return;
  }
  switch (b.kind) {
    case 'grow':
      w.push().translate(0, 0, -0.16);
      glazing(w, o.x0, o.y0, o.x1, o.y1, { lamp, rnd: r, broken: 0.1 + 0.14 * k.grown });
      w.pop();
      sill(w, o, 0, k.frameColor, r(6), k.frame);
      break;
    case 'window':
      window_(w, c, k, o, r);
      break;
    case 'balcony':
      balcony(w, k, b, o, r);
      break;
    case 'glazed':
      winterGarden(w, c, k, b, o, lamp, r);
      break;
    case 'shutter':
      w.stream('core').surface(Mat.shutter, mixColor(k.paint, 0x77756a, 0.5), { wear: 1 });
      slats(w, o.x0, 0, o.x1, o.y1, -0.12);
      w.stream('detail').surface(Mat.galvanised, 0x85827a, { wear: 1 }).box(o.x0, 2.26, -0.14, o.x1, 2.5, 0.03, 'kt');
      if (r(7) < 0.6) w.decal('tag', o.x0 + 0.2, 0.5, o.x0 + 1.5, 1.5, -0.1, { seed: r(8) });
      w.decal('rust', o.x0, 0, o.x1, 0.8, -0.1, { seed: r(9) });
      break;
    case 'door':
      door(w, c, k, o, r);
  }
}

function window_(w: MeshWriter, c: WallCtx, k: Look, o: Hole, r: (n: number) => number): void {
  const z = -0.2;
  w.stream('core').surface(Mat.window, r(1) < 0.5 ? 0x7d7a6e : 0x5a5348, { seed: r(2), wear: 1 }).rect(o.x0, o.y0, o.x1, o.y1, z, [0, 0, 1, 1]);
  rust(w.stream('detail'));
  for (const x of [o.x0, o.x1 - 0.05]) w.box(x, o.y0, z, x + 0.05, o.y1, z + 0.05, 'ktb');
  for (const y of [o.y0, o.y1 - 0.05]) w.box(o.x0, y, z, o.x1, y + 0.05, z + 0.05, 'klr');
  sill(w, o, 0, k.frameColor, r(3), k.frame);
  if (c.level > 1 && c.wall.walkOut) return;
  if (r(4) < 0.4 + 0.4 * k.grown) trough(w, o.x0 - 0.12, o.x1 + 0.12, o.y0 - 0.02, 0.09, r(5), k.grown);
  else if (r(4) > 0.86) w.prop('ac_unit_rusty', (o.x0 + o.x1) / 2, o.y0 - 0.55, 0, { seed: r(6), wear: 1 });
}

/** Window box on brackets, of planks or rusted sheet, dripping on the wall below. */
export function trough(w: MeshWriter, x0: number, x1: number, y: number, z: number, seed: number, lush: number): void {
  w.stream('detail').surface(seed < 0.5 ? Mat.planks : Mat.rust, seed < 0.5 ? 0x7b7060 : 0x7a5c48, { wear: 0.95 });
  w.box(x0, y - 0.3, z, x1, y, z + 0.3, 't');
  w.surface(Mat.soil, 0x40352a).rect(x0, y - 0.3, x0, y - 0.3, z).quad([x0 + 0.02, y - 0.04, z + 0.28], [x1 - 0.02, y - 0.04, z + 0.28], [x1 - 0.02, y - 0.04, z + 0.02], [x0 + 0.02, y - 0.04, z + 0.02]);
  rust(w);
  for (const x of [x0 + 0.12, x1 - 0.12]) w.box(x - 0.015, y - 0.34, 0, x + 0.015, y - 0.3, z + 0.3, 'k');
  hedgeRow(w, x0 + 0.05, x1 - 0.05, y - 0.05, z + 0.15, seed, 0.7 + 0.3 * lush);
  vineCurtain(w, x0 + 0.05, y - 0.02, z + 0.31, (x1 - x0) * (0.4 + 0.5 * lush), 0.5 + 0.9 * lush, seed + 0.3);
  w.decal('leak', x0, y - 1.5, x0 + 0.5, y - 0.25, 0.001, { seed, opacity: 0.8 });
}

/** Balcony of the old estate turned into a bed: soil bags, barrels, everything that wants light pushed to the front. */
function balcony(w: MeshWriter, k: Look, b: Bay, o: Hole, r: (n: number) => number): void {
  const [x0, x1] = [b.x0 + 0.02, b.x1 - 0.02];
  w.stream('core').surface(Mat.window, 0x6b675c, { seed: r(1), wear: 1 }).rect(o.x0, o.y0, o.x1, o.y1, -0.2, [0, 0, 1, 1]);
  concrete(w, k).box(x0, -0.17, 0, x1, 0.01, REACH, 'k');
  const z = REACH - 0.07;
  const top = 0.98;
  const kind = r(2) < 0.75 ? k.rail : 'sheet';
  if (kind === 'panel') {
    w.surface(k.frame, k.frameColor, { wear: 1 });
    w.bevelBox(x0, 0.07, z, x1, top, REACH + 0.02, 0.012);
    for (const [a, q] of [[x0, x0 + 0.06], [x1 - 0.06, x1]] as const) w.box(a, 0.01, 0, q, top, z, 'kfb');
  } else {
    rust(w.stream('detail'));
    w.box(x0, top - 0.03, z, x1, top + 0.01, z + 0.05, '');
    for (const x of [x0 + 0.02, x1 - 0.02]) w.box(x - 0.018, top - 0.03, 0, x + 0.018, top + 0.01, z, 'kf').box(x - 0.018, 0, z, x + 0.018, top, z + 0.045, 'tb');
    if (kind === 'bars') {
      barsUp(w, x0 + 0.1, x1 - 0.1, 0.09, top - 0.03, z + 0.02, 0.12, 0.014);
      w.box(x0, 0.07, z, x1, 0.1, z + 0.04, '');
    } else {
      const n = Math.max(2, Math.round((x1 - x0) / 0.8));
      for (let i = 0; i < n; i++) {
        const [p, q] = [x0 + ((x1 - x0) * i) / n, x0 + ((x1 - x0) * (i + 1)) / n];
        const s = r(10 + i);
        w.surface(s < 0.4 ? Mat.rustCorrugated : s < 0.8 ? Mat.corrugated : Mat.plywood, s < 0.4 ? 0xffffff : s < 0.8 ? k.paint : 0x857a66, { wear: 0.95 });
        w.box(p, 0.05 - s * 0.04, z + 0.045, q + 0.03, top - 0.05 + s * 0.12, z + 0.058 + s * 0.01, '');
      }
    }
  }
  const lush = 0.5 + 0.5 * k.grown * (0.5 + 0.5 * r(3));
  hedgeRow(w, x0 + 0.1, x1 - 0.1, kind === 'panel' ? top - 0.08 : 0.4, z - 0.16, r(4), 0.95 * lush + 0.2);
  if (kind !== 'panel') {
    w.stream('detail').surface(Mat.planks, 0x7a6e5e, { wear: 0.95 }).box(x0 + 0.08, 0.02, z - 0.34, x1 - 0.08, 0.42, z - 0.02, 'b');
  }
  const [px, qx] = r(5) < 0.5 ? [x0 + 0.45, x1 - 0.5] : [x1 - 0.45, x0 + 0.5];
  bush(w, px, 0.05, 0.45, r(6), 0.9 + 0.7 * r(7));
  fern(w, (px + qx) / 2, 0.35, 0.5, r(8), 1.1);
  w.prop(r(9) < 0.5 ? 'pachira' : 'shrub', px, 0.01, 0.5, { yaw: r(9) * 6, seed: r(6), scale: 0.9 });
  if (r(14) < 0.45) w.prop('barrel_plastic', qx, 0.01, 0.35, { yaw: r(15) * 6, seed: r(16), tint: drumTint(r(16)), wear: 0.9 });
  else if (r(14) > 0.8) laundry(w, x0 + 0.2, x1 - 0.2, 2.25, 0.75, (i) => r(20 + (i % 16)), 0.6);
  const s = r(17);
  vineCurtain(w, x0 + (x1 - x0) * s * 0.4, kind === 'panel' ? top : -0.02, REACH + 0.03, (x1 - x0) * (0.35 + 0.4 * lush), 0.7 + 1.4 * lush * r(18), s);
  w.decal('leak', x0 + 0.1, -0.17, x0 + 0.7, 0.05, REACH + 0.003, { seed: s });
}

/** Balcony closed in with salvaged glazing: a hothouse hung on the wall. */
function winterGarden(w: MeshWriter, c: WallCtx, k: Look, b: Bay, o: Hole, lamp: number | null, r: (n: number) => number): void {
  const [x0, x1] = [b.x0 + 0.02, b.x1 - 0.02];
  w.stream('core').surface(Mat.window, 0x6b675c, { seed: r(1), wear: 1 }).rect(o.x0, o.y0, o.x1, o.y1, -0.2, [0, 0, 1, 1]);
  concrete(w, k).box(x0, -0.17, 0, x1, 0.01, REACH, 'k');
  const apron = 0.55;
  const top = c.h - SLAB - 0.35;
  w.surface(r(2) < 0.5 ? Mat.rustCorrugated : Mat.corrugated, r(2) < 0.5 ? 0xffffff : k.paint, { wear: 0.95 }).box(x0, 0.01, 0, x1, apron, REACH, 'ktb');
  w.push().translate(0, 0, REACH);
  glazing(w, x0, apron, x1, top, { lamp, rnd: r, broken: 0.16 });
  w.pop();
  for (const side of [0, 1]) {
    w.push();
    if (side) w.translate(x1, 0, REACH).rotate('y', Math.PI / 2);
    else w.translate(x0, 0, 0).rotate('y', -Math.PI / 2);
    glazing(w, 0.02, apron, REACH - 0.02, top, { lamp, rnd: (i) => r(i + 7), broken: 0.12, shine: false });
    w.pop();
  }
  // Lean-to roof of old sheets.
  w.stream('core').surface(Mat.rustCorrugated, 0xffffff, { wear: 1 });
  w.quad([x0 - 0.06, top, REACH + 0.12], [x1 + 0.06, top, REACH + 0.12], [x1 + 0.06, top + 0.3, 0], [x0 - 0.06, top + 0.3, 0]);
  w.quad([x1 + 0.06, top - 0.012, REACH + 0.12], [x0 - 0.06, top - 0.012, REACH + 0.12], [x0 - 0.06, top + 0.288, 0], [x1 + 0.06, top + 0.288, 0]);
  w.decal('rust', x0, -0.6, x0 + 0.5, 0.01, 0.003, { seed: r(4) });
  vineCurtain(w, x0 + (x1 - x0) * 0.5 * r(5), -0.02, REACH + 0.02, (x1 - x0) * 0.4, 1.1, r(6));
}

function door(w: MeshWriter, c: WallCtx, k: Look, o: Hole, r: (n: number) => number): void {
  const z = -0.19;
  w.stream('core').surface(Mat.chippedPaint, shade(k.paint, -0.2), { wear: 1 }).rect(o.x0, 0, o.x1, o.y1, z);
  rust(w.stream('detail'));
  w.box(o.x0, 0, z, o.x0 + 0.05, o.y1, z + 0.06, 'kbl').box(o.x1 - 0.05, 0, z, o.x1, o.y1, z + 0.06, 'kbr').box(o.x0 + 0.05, o.y1 - 0.05, z, o.x1 - 0.05, o.y1, z + 0.06, 'klrt');
  w.surface(Mat.galvanised, 0x8b887e, { wear: 0.9 }).box(o.x1 - 0.16, 0.95, z, o.x1 - 0.12, 1.15, z + 0.06, 'k');
  w.decal('hands', o.x0 + 0.1, 0.75, o.x1 - 0.05, 1.45, z + 0.002, { seed: r(1) }).decal('rust', o.x0, 0, o.x1, 0.7, z + 0.002, { seed: r(2) });
  const x = (o.x0 + o.x1) / 2;
  const cold = r(3) < 0.4;
  w.surface(Mat.darkMetal, 0x3a3b38, { wear: 0.9 }).box(x - 0.13, o.y1 + 0.2, 0, x + 0.13, o.y1 + 0.34, 0.07, 'k');
  w.surface(Mat.neon, cold ? FLUORESCENT : TUNGSTEN, { glow: 0.42 }).box(x - 0.1, o.y1 + 0.215, 0.07, x + 0.1, o.y1 + 0.32, 0.12, 'k');
  downlight(w, x, o.y1 + 0.24, 0.2, cold ? FLUORESCENT : TUNGSTEN, c.level === 1 ? 110 : 60, 1.25, { shadow: 0.5 });
  // Rusted sheet over the door.
  w.stream('core').surface(Mat.rustCorrugated, 0xffffff, { wear: 1 });
  const y = o.y1 + 0.46;
  w.quad([o.x0 - 0.3, y, 0.75], [o.x1 + 0.3, y, 0.75], [o.x1 + 0.3, y + 0.18, 0], [o.x0 - 0.3, y + 0.18, 0]).quad([o.x1 + 0.3, y - 0.012, 0.75], [o.x0 - 0.3, y - 0.012, 0.75], [o.x0 - 0.3, y + 0.168, 0], [o.x1 + 0.3, y + 0.168, 0]);
  w.anchor('door', x, 0, 0.7);
}

/** Steel cables on stand-offs and what has climbed them. */
function trellis(w: MeshWriter, c: WallCtx, holes: readonly Hole[], list: readonly Bay[]): void {
  const e = c.wall.edge;
  const z = LEDGE + 0.07;
  const top = c.h * (c.above ? 1 : 0.86);
  const n = Math.round(c.w / 0.62);
  w.stream('detail').surface(Mat.galvanised, 0x85847b, { wear: 0.9 });
  for (let i = 0; i <= n; i++) {
    const x = 0.25 + ((c.w - 0.5) * i) / n;
    const over = holes.find((o) => o.y0 === 0 && x > o.x0 - 0.1 && x < o.x1 + 0.1);
    w.tube([[x, over ? over.y1 + 0.7 : 0, z], [x, top, z]], 0.006, 3);
    if (i % 2 === 0) w.tube([[x, c.h - SLAB / 2, LEDGE], [x, c.h - SLAB / 2, z + 0.01]], 0.012, 4);
  }
  const low = c.level === 1 ? 0.1 : -0.3;
  const clear = holes.map((o) => (o.y0 < 0.1 ? { x0: o.x0 - 0.35, x1: o.x1 + 0.35, y0: 0, y1: o.y1 + 0.5 } : o));
  for (const b of list) if (b.kind === 'glazed') clear.push({ x0: b.x0, x1: b.x1, y0: 0, y1: c.h - SLAB });
  climbers(w, 0.1, low, c.w - 0.1, top + 0.1, z - 0.04, c.rnd(66 + e), c.frnd(e, 9), clear);
}

/** Irrigation line, creepers down the drain, curtains from the slab, and beds at the foot of the wall. */
function growth(w: MeshWriter, c: WallCtx, k: Look, list: readonly Bay[]): void {
  const e = c.wall.edge;
  const { h } = c;
  const hue = green(c.crnd(7));
  const y = h - SLAB;
  if (c.frnd(e, 7) < 0.6 && c.level > 1) {
    w.stream('detail').surface(Mat.plastic, 0x55656a, { wear: 0.9 }).tube([[0.1, y - 0.05, 0.13], [c.w - 0.1, y - 0.05, 0.13]], 0.02, 5);
    for (const b of list) w.tube([[b.x0 + 0.05, y - 0.05, 0.14], [b.x0 + 0.05, y - 0.5, 0.14]], 0.009, 3);
  }
  for (const b of list) {
    const damp = Math.max(wet(c, (b.x0 + b.x1) / 2), 0.25 * k.grown);
    const s = c.rnd(60 + e * 9 + b.i);
    const over = b.kind === 'door' ? 0.35 : b.kind === 'balcony' ? 0.9 : b.kind === 'glazed' ? 0 : 1.9;
    if (over && !trellised(c, k) && s < 0.12 + damp * (0.55 + 0.75 * k.grown)) vineCurtain(w, b.x0 + (b.x1 - b.x0) * 0.35 * s, h - 0.05, LEDGE + 0.01, (b.x1 - b.x0) * (0.55 + 0.45 * damp), 0.6 + over * (0.45 + 0.6 * damp), s * 7, hue);
    if (b.kind === 'blind' && s < 0.35 + damp) ivyPatch(w, b.x0 - 0.3, 0, b.x1 + 0.3, h - SLAB, 0.01, s * 5, Math.round(16 + 34 * damp * k.grown), hue);
  }
  if (c.grounded && !trellised(c, k) && wet(c, c.frnd(e, 1) < 0.5 ? 0 : c.w) * k.grown > 0.4) {
    const x = c.frnd(e, 1) < 0.5 ? 0.15 : c.w - 0.15;
    ivyPatch(w, x - 0.45, 0, x + 0.45, h, PROUD + 0.03, c.rnd(70 + e), 16, hue);
  }
  if (c.level === 1) footBeds(w, c, k, list);
}

/** Beds of old planks and sheet steel along the wall, water butts, weeds where the wall meets the ground. */
function footBeds(w: MeshWriter, c: WallCtx, k: Look, list: readonly Bay[]): void {
  const e = c.wall.edge;
  for (const b of list) {
    const s = c.rnd(80 + e * 9 + b.i);
    const wide = b.x1 - b.x0;
    if (b.kind === 'door' || b.kind === 'shutter' || c.opposite < 3.5) {
      if (b.kind === 'door' && c.w > 3) {
        const m = (b.x0 + b.x1) / 2;
        for (const d of [-1, 1]) if (c.rnd(90 + e + d) < 0.6 && b.x0 < m + d * 0.95 && b.x1 > m + d * 0.95) w.prop(d < 0 ? 'potted_plant_tall' : 'potted_plant_broad', m + d * 0.95, 0, 0.35, { yaw: s * 6, seed: s });
      }
      continue;
    }
    if (s < 0.62 && wide > 1.2) {
      const long = Math.min(wide, 1.3 + 1.4 * c.rnd(85 + e));
      const x = b.x0 + (wide - long) * s;
      bed(w, x, 0, 0.14, long, 0.55, 0.42, s, k.grown);
    } else if (s < 0.82) {
      w.prop('barrel_plastic', b.x0 + 0.4, 0, 0.42, { yaw: s * 9, seed: s, tint: drumTint(s), wear: 0.9 }).prop('barrel_rusty', b.x0 + 1.02, 0, 0.4, { yaw: s * 5, seed: s });
      fern(w, b.x0 + 1.6, 0, 0.25, s * 3, 1);
    } else hedgeRow(w, b.x0, b.x1, 0, 0.16, s, 0.8);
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
