import { Mat, type MatId, type MeshWriter, signSlot } from '../../../../engine';
import { bar, cheek, roomDepth, shelf, washed } from '../spire/solids';
import type { Bay, Part } from './halls';
import { dark, FIRE, MERCURY, SODIUM, steel, zinc } from './look';
import { fill, opening } from './openings';
import { DRESSED } from './rules';
import { clear } from './services';
import { bulkhead, flood, wallLamp } from './steelwork';

type V3 = readonly [number, number, number];

/** What stands at street level, by what the works does. */
export function planGate(f: Bay): Part[] {
  const { c, p, col, shop } = f;
  const [x0, x1] = way(f);
  const wide = x1 - x0;
  const r = col(60);
  const [m, v] = [(x0 + x1) / 2, shop.b.rnd(330)];
  const at = (what: string, half: number, y0: number, y1: number): Part[] => [{ what, i: 0, x0: m - half, x1: m + half, y0, y1 }];
  if (shop.low && !c.door) return p.w > 1.8 ? pane(f, [x0, m], 0, col).concat(wide > 4 ? pane(f, [m, x1], 1, col) : []) : [];
  if (shop.low && wide > 3.6 && r > 0.6) {
    // A gate for the workshop, and a window beside it.
    const left = col(83) < 0.5;
    const [a, b] = left ? [x0 + 0.3, x0 + 2.2] : [x1 - 2.2, x1 - 0.3];
    return [{ what: col(59) < 0.5 ? 'sliding' : 'dock', i: 0, x0: a, x1: b, y0: 0, y1: 2.35 }, ...pane(f, left ? [b + 0.35, x1] : [x0, a - 0.35], 1, col)];
  }
  if (c.door) {
    const hot = shop.works === 'mill' || shop.works === 'brick' ? 0.5 : shop.works === 'still' ? 0.12 : 0.24;
    const high = 2.35 + 0.45 * v;
    if (!shop.low && wide > 3.4 && r < hot) return at('furnace', Math.min(1.35 + 0.7 * v, wide / 2 - 0.35), 0, high);
    if (!shop.low && wide > 3 && r < 0.8) return at(col(59) < 0.45 ? 'sliding' : 'dock', Math.min(1.1 + 0.8 * v, wide / 2 - 0.35), 0, high);
    if (wide > 1.4) {
      const d = col(83) < 0.5 ? x0 + 0.85 : x1 - 0.85;
      return [{ what: 'entry', i: 0, x0: d - 0.47, x1: d + 0.47, y0: 0, y1: 2.1 }];
    }
    return [];
  }
  return p.w > 2.6 && r < 0.6 ? at(r < 0.3 ? 'louvre' : 'fan', 0.5 + 0.5 * v, 1.5, 2.3 + 0.5 * v) : [];
}

/** A window somewhere between x0 and x1. */
export function pane(f: Bay, [x0, x1]: readonly [number, number], i: number, r: (salt: number) => number): Part[] {
  const wide = Math.min(x1 - x0 - 0.3, 0.95 + 0.8 * r(180 + i));
  if (wide < 0.7) return [];
  const a = x0 + 0.15 + (x1 - x0 - 0.3 - wide) * r(184 + i);
  const t = r(188 + i);
  return [{ what: t < 0.7 ? DRESSED[Math.floor(t * 4.28)]! : f.own(190) < 0.6 ? 'night' : 'sash', i, x0: a, x1: a + wide, y0: 0.9 + 0.25 * r(192 + i), y1: 2.15 + 0.3 * r(196 + i) }];
}

/** Stretch where a gate can open: things pile up in the corners between two houses. */
function way(f: Bay): readonly [x0: number, x1: number] {
  const [a, b] = clear(f);
  if (!f.c.door) return [a, b];
  const [x0, x1] = [f.p.left.kind === 'concave' ? Math.max(a, 2.25) : a, f.p.right.kind === 'concave' ? Math.min(b, f.p.w - 1.25) : b];
  return x1 - x0 > 1.45 ? [x0, x1] : [a, b];
}

export function gate(w: MeshWriter, f: Bay, o: Part): void {
  const [x0, x1] = way(f);
  if (o.what === 'furnace') furnace(w, f, o);
  else if (o.what === 'dock') dock(w, f, o, x0);
  else if (o.what === 'sliding') sliding(w, f, o);
  else if (o.what === 'entry') entry(w, f, o, x0, x1);
  else if (o.what === 'louvre' || o.what === 'fan') fill(w, f, o, -0.12);
  else opening(w, f, o, -0.16, true);
}

/** Steel frame round a gate, scraped by what goes through it. */
function gateFrame(w: MeshWriter, f: Bay, o: Part): void {
  steel(w, f.k, 0.95);
  for (const x of [o.x0, o.x1]) w.box(x - 0.09, 0, -0.28, x + 0.09, o.y1 + 0.09, 0.06, 'b');
  w.box(o.x0 + 0.09, o.y1 - 0.02, -0.28, o.x1 - 0.09, o.y1 + 0.09, 0.06, 'lr');
  w.surface(Mat.diamondPlate, 0x5c5a56, { wear: 0.9 });
  shelf(w, o.x0, o.x1, 0.012, -0.3, 0.05, true);
  w.rect(o.x0, -0.06, o.x1, 0.012, 0.05);
  // Housing of the shutter.
  zinc(w, 0.9);
  bar(w, o.x0 - 0.12, o.x1 + 0.12, o.y1 + 0.09, o.y1 + 0.42, 0, 0.36, 0.05);
  cheek(w, o.x0 - 0.12, o.y1 + 0.09, o.y1 + 0.42, 0, 0.33, -1);
  cheek(w, o.x1 + 0.12, o.y1 + 0.09, o.y1 + 0.42, 0, 0.33, 1);
}

/** Posts that keep lorries off the frame; their yellow is nearly gone. */
function posts(w: MeshWriter, o: Part): void {
  w.surface(Mat.chippedPaint, 0x8a6c28, { wear: 0.98 });
  for (const x of [o.x0 - 0.3, o.x1 + 0.3]) w.cylinder(x, 0, 0.42, 1.02, 0.075, 0.075, 12, 'top');
}

function shutter(w: MeshWriter, f: Bay, o: Part, open: number): void {
  const z = -0.2;
  w.surface(Mat.shutter, [0x6a665e, 0x5c6462, 0x7a5a48][Math.floor(f.col(61) * 3)]!, { wear: 0.9, seed: f.col(62) }).rect(o.x0 + 0.09, open, o.x1 - 0.09, o.y1, z);
  dark(w).box(o.x0 + 0.09, open, z - 0.03, o.x1 - 0.09, open + 0.1, z + 0.035, '');
  w.decal('hands', (o.x0 + o.x1) / 2 - 0.5, open, (o.x0 + o.x1) / 2 + 0.5, open + 0.9, z + 0.002);
  handles(w, f, o, open, z + 0.035);
  w.decal('rust', o.x0 + 0.1, open, o.x0 + 1.1, o.y1, z + 0.003, { seed: f.col(63), opacity: 0.8 });
}

/** What a shutter is worked by: two lift handles, a lock with its hasp, and by the jamb a chain or a box of buttons. */
function handles(w: MeshWriter, f: Bay, o: Part, open: number, z: number): void {
  const { col } = f;
  const m = (o.x0 + o.x1) / 2;
  const half = (o.x1 - o.x0) / 2;
  w.stream('detail');
  zinc(w, 0.6);
  for (const s of [-1, 1]) {
    const x = m + s * half * 0.5;
    w.box(x - 0.09, open + 0.03, z, x - 0.07, open + 0.07, z + 0.05, 'k').box(x + 0.07, open + 0.03, z, x + 0.09, open + 0.07, z + 0.05, 'k').box(x - 0.09, open + 0.035, z + 0.05, x + 0.09, open + 0.06, z + 0.07, '');
  }
  if (!open) {
    w.box(m - 0.05, 0.02, z, m + 0.05, 0.13, z + 0.02, 'kb');
    w.surface(Mat.metal, 0x9a7f42, { wear: 0.6 }).box(m - 0.03, 0.03, z + 0.02, m + 0.03, 0.09, z + 0.05, 'k');
  }
  const x = col(57) < 0.5 ? o.x0 - 0.24 : o.x1 + 0.24;
  if (col(58) < 0.5) {
    zinc(w, 0.9);
    for (const s of [-0.035, 0.035]) w.box(x + s - 0.008, 0.75, 0.1, x + s + 0.008, o.y1 + 0.12, 0.116, 'tb');
    w.box(x - 0.043, 0.735, 0.1, x + 0.043, 0.75, 0.116, '');
  } else {
    steel(w, f.k).box(x - 0.07, 1.15, 0.01, x + 0.07, 1.45, 0.1, 'k');
    [0x3f7a4a, 0x2a2c2c, 0x9a2c20].forEach((color, i) => w.surface(Mat.plastic, color, { wear: 0.5 }).box(x - 0.022, 1.37 - i * 0.085, 0.1, x + 0.022, 1.41 - i * 0.085, 0.115, 'k'));
    zinc(w, 0.8).box(x - 0.012, 1.45, 0.01, x + 0.012, o.y1 + 0.2, 0.034, 'tbk');
  }
  w.stream('core');
}

/** Works at heat: the light of the furnace spills under a shutter left half up. */
function furnace(w: MeshWriter, f: Bay, o: Part): void {
  const { c, col } = f;
  const [m, half] = [(o.x0 + o.x1) / 2, (o.x1 - o.x0) / 2];
  const open = 1.15 + 0.75 * col(64);
  gateFrame(w, f, o);
  shutter(w, f, o, open);
  posts(w, o);
  const front = -0.28;
  const back = front - roomDepth(c, -front);
  const [a, b] = [o.x0, o.x1];
  const top = o.y1;
  const mx = m + (col(65) - 0.5) * half * 0.7;
  const hearth: V3 = [mx, 0.85, back + 0.62];
  // Radiance falls with the square of the distance to the mouth: glow with the distance itself.
  const heat = (q: V3) => Math.min(0.3, 0.15 / (0.3 + Math.hypot(q[0] - hearth[0], q[1] - hearth[1], q[2] - hearth[2])));
  const wash = (mat: MatId, color: number, at: (u: number, v: number) => V3, n: V3, size: readonly [number, number]) =>
    washed(w, mat, color, 5, 4, at, n, (u, v) => heat(at(u, v)), size);
  const deep = front - back;
  wash(Mat.paintedBrick, 0xe0601c, (u, v) => [a + (b - a) * u, top * v, back], [0, 0, 1], [b - a, top]);
  wash(Mat.paintedBrick, 0xe0601c, (u, v) => [a, top * v, front - deep * u], [1, 0, 0], [deep, top]);
  wash(Mat.paintedBrick, 0xe0601c, (u, v) => [b, top * v, back + deep * u], [-1, 0, 0], [deep, top]);
  wash(Mat.plaster, 0xd0561a, (u, v) => [a + (b - a) * u, 0.015, front - deep * v], [0, 1, 0], [b - a, deep]);
  wash(Mat.corrugated, 0xc04c18, (u, v) => [a + (b - a) * u, top, back + deep * v], [0, -1, 0], [b - a, deep]);
  // The furnace: a brick block bound in steel, its mouth white hot.
  const z = back + Math.min(0.6, deep * 0.4);
  w.surface(Mat.brick, 0x4a3830, { wear: 0.9 }).box(mx - 0.85, 0.015, back, mx + 0.85, 1.75, z, 'kb');
  dark(w);
  for (const s of [-0.85, -0.42, 0.36, 0.79]) w.box(mx + s, 0.015, z, mx + s + 0.06, 1.75, z + 0.05, 'kb');
  w.box(mx - 0.4, 1.15, z, mx + 0.4, 1.24, z + 0.09, 'k').box(mx - 0.4, 0.5, z, mx + 0.4, 0.58, z + 0.14, 'k');
  washed(w, Mat.plastic, 0xff6a1c, 9, 7, (u, v) => [mx - 0.34 + 0.68 * u, 0.58 + 0.57 * v, z + 0.01], [0, 0, 1], (u, v) => Math.max(0.03, 0.34 - 0.5 * Math.hypot(u - 0.5, v - 0.2)) * (0.6 + 0.4 * Math.sin(u * 29 + v * 11) * Math.sin(v * 23 - u * 7)), [1, 1]);
  // Moulds and a trough, black against it.
  dark(w).box(mx - 0.16, 0.36, z + 0.05, mx + 0.16, 0.5, front - 0.5, 'k');
  for (let i = 0; i < 3; i++) {
    const x = a + 0.4 + (b - a - 0.8) * col(66 + i);
    if (Math.abs(x - mx) > 0.45) w.box(x - 0.24, 0.015, front - 0.75 - 0.5 * col(70 + i), x + 0.24, 0.45 + 0.4 * col(73 + i), front - 0.4 - 0.3 * col(70 + i), 'b');
  }
  // What gets out under the shutter falls on the pavement.
  w.light('spot', mx, open - 0.15, -0.1, { color: FIRE, power: 800, angle: 1.05, w: 0.5, dir: [0, -1, 0.9], mode: 2, shadow: 1 });
  w.anchor('sparks', mx, 0.7, front + 0.1, 1, 0xffa040).anchor('door', m, 0, 0.7);
  w.decal('grime', o.x0, o.y1 + 0.42, o.x1, c.h - 0.35, 0.013, { tint: 0x14100e });
  if (col(76) < 0.5) bulkhead(w, o.x1 + 0.45, 2.35, 0.02, 60, MERCURY);
}

/** Shut gate under a flood lamp. */
function dock(w: MeshWriter, f: Bay, o: Part, x0: number): void {
  const { col } = f;
  const [m, half] = [(o.x0 + o.x1) / 2, (o.x1 - o.x0) / 2];
  gateFrame(w, f, o);
  shutter(w, f, o, 0);
  posts(w, o);
  if (col(77) < 0.55) flood(w, m + half * 0.4, o.y1 + 0.55, 0.05, 1000, col(78) < 0.35 ? MERCURY : SODIUM, 0.35);
  plate(w, m - half * 0.55, 1.75, -0.19, 0.3, col(79));
  w.stream('detail');
  if (col(80) < 0.5) w.prop('pallet', x0 + 0.2, 0, 0.75, { yaw: 0.2, seed: col(81) }).prop('crate_wood_long', x0 + 0.2, 0.14, 0.75, { yaw: 0.3, seed: col(82), wear: 0.7 });
  w.stream('core').anchor('door', m, 0, 0.7);
}

/** Sheet door on a rail, pushed open by a hand's breadth or a man's width; whoever welds behind it lights the gap. */
function sliding(w: MeshWriter, f: Bay, o: Part): void {
  const { c, k, col } = f;
  const wide = o.x1 - o.x0;
  const gap = col(77) < 0.5 ? 0.45 + 0.5 * col(78) : 0.08;
  const arcing = gap > 0.3 && f.shop.b.rnd(331) < 0.6;
  steel(w, k, 0.95);
  for (const x of [o.x0, o.x1]) w.box(x - 0.07, 0, -0.16, x + 0.07, o.y1 + 0.07, 0.03, 'b');
  const back = -roomDepth(c, 0) * 0.7;
  const color = arcing ? 0xbfd6ff : 0xffc080;
  const on = arcing ? 0.16 : 0.03;
  washed(w, Mat.plaster, color, 2, 4, (u, v) => [o.x0 + (gap + 0.4) * u, o.y1 * v, back], [0, 0, 1], (_, v) => on * (1 - 0.7 * v), [gap, o.y1]);
  washed(w, Mat.plaster, color, 3, 3, (u, v) => [o.x0, o.y1 * v, back * u], [1, 0, 0], (u) => on * (0.2 + 0.8 * u), [-back, o.y1]);
  washed(w, Mat.plaster, color, 1, 3, (u, v) => [o.x0 + (gap + 0.4) * u, 0.015, back * v], [0, 1, 0], (_, v) => on * (0.25 + 0.75 * v), [gap, -back]);
  dark(w).rect(o.x0 + gap, 0, o.x1, o.y1, -0.15);
  w.surface(k.patch, k.patchColor, { wear: 0.9, seed: col(79) }).box(o.x0 + gap, 0.04, 0.05, o.x1 + gap * 0.6, o.y1 + 0.12, 0.11, 'k');
  steel(w, k);
  for (const y of [0.1, o.y1 * 0.5, o.y1 - 0.08]) w.box(o.x0 + gap, y, 0.11, o.x1 + gap * 0.6, y + 0.1, 0.135, 'k');
  w.box(o.x0 - 0.15, o.y1 + 0.14, 0, o.x1 + Math.min(wide * 0.6, 0.6), o.y1 + 0.24, 0.16, '');
  // Hung from wheels, drawn by a long handle, a padlock on its hasp.
  w.stream('detail');
  dark(w);
  for (const u of [0.15, 0.85]) {
    const x = o.x0 + gap + (wide - gap * 0.4) * u;
    w.box(x - 0.04, o.y1 - 0.12, 0.135, x + 0.04, o.y1 + 0.26, 0.175, 'k');
  }
  zinc(w, 0.5);
  const grip = o.x0 + gap + 0.16;
  w.box(grip - 0.02, 0.8, 0.11, grip + 0.02, 0.84, 0.2, 'k').box(grip - 0.02, 1.36, 0.11, grip + 0.02, 1.4, 0.2, 'k').box(grip - 0.018, 0.78, 0.18, grip + 0.018, 1.42, 0.21, '');
  if (gap < 0.3) {
    w.box(o.x0 - 0.08, 1.16, 0.03, grip - 0.04, 1.23, 0.15, 'k');
    w.surface(Mat.metal, 0x9a7f42, { wear: 0.6 }).box(o.x0 + 0.02, 1.07, 0.15, o.x0 + 0.09, 1.16, 0.18, 'k');
  }
  w.stream('core');
  if (gap > 0.3) w.light('point', o.x0 + gap / 2, 1, 0.12, { color, power: arcing ? 260 : 60, w: 0.25, ...(arcing && { mode: 1 }) });
  if (arcing) w.anchor('sparks', o.x0 + gap * 0.6, 0.6, back + 0.3, 0.7, 0xcfe0ff);
  w.decal('rust', o.x0 + gap + 0.1, 0.1, o.x1 - 0.1, o.y1, 0.137, { seed: col(63), opacity: 0.7 });
  w.anchor('door', o.x0 + gap / 2, 0, 0.7);
}

/** Personnel door with a lamp, a barred window, switch boxes. */
function entry(w: MeshWriter, f: Bay, o: Part, x0: number, x1: number): void {
  const { col } = f;
  const wide = x1 - x0;
  const left = col(83) < 0.5;
  const d = (o.x0 + o.x1) / 2;
  w.surface(Mat.chippedPaint, [0x4c5a54, 0x5a4a40, 0x45505a][Math.floor(col(84) * 3)]!, { wear: 0.9 }).rect(o.x0, 0.02, o.x1, o.y1, -0.12);
  steel(w, f.k);
  for (const x of [o.x0, o.x1]) w.box(x - 0.045, 0, -0.12, x + 0.045, o.y1 + 0.045, 0.03, 'b');
  w.box(o.x0 + 0.045, o.y1 - 0.045, -0.12, o.x1 - 0.045, o.y1 + 0.045, 0.03, 'lr');
  w.surface(Mat.concrete, 0x78766f, { wear: 0.8 }).box(o.x0 - 0.1, -0.02, 0, o.x1 + 0.1, 0.05, 0.35, 'kb');
  w.stream('detail');
  dark(w).box(d + (left ? 0.3 : -0.36), 0.95, -0.12, d + (left ? 0.36 : -0.3), 1.12, -0.05);
  zinc(w, 0.8).rect(o.x0 + 0.05, 0.03, o.x1 - 0.05, 0.27, -0.116);
  for (const y of [0.3, 1, 1.75]) w.cylinder(left ? o.x0 + 0.055 : o.x1 - 0.055, y, -0.1, y + 0.12, 0.016, 0.016, 6, 'top');
  w.decal('hands', o.x0, 0.6, o.x1, 1.5, -0.118);
  plate(w, d, 1.62, -0.116, 0.22, col(85));
  w.stream('core');
  wallLamp(w, f.shop, d, 2.42, 0.02, 85);
  w.stream('detail');
  zinc(w);
  w.box(d - 0.012, 2.54, 0, d + 0.012, 3.06, 0.026).box(d - 0.06, 2.98, 0, d + 0.06, 3.08, 0.05);
  w.stream('core').anchor('door', d, 0, 0.7);
  if (wide < 3) return;
  const m = left ? Math.min(x1 - 0.9, d + 2.1) : Math.max(x0 + 0.9, d - 2.1);
  if (f.shop.low || col(87) < 0.6) {
    // Office window with bars, light on now and then.
    const on = col(88) < (f.shop.low ? 0.7 : 0.4);
    steel(w, f.k).box(m - 0.66, 1.2, 0, m + 0.66, 2.3, 0.05);
    w.surface(Mat.window, 0x33383a, { seed: f.own(88), wear: 0.8, glow: on ? 0.1 : 0 }).rect(m - 0.6, 1.26, m + 0.6, 2.24, 0.052, [0, 0, 1, 1]);
    w.stream('detail');
    dark(w);
    for (let i = 0; i <= 8; i++) w.box(m - 0.62 + i * 0.155 - 0.007, 1.22, 0.1, m - 0.62 + i * 0.155 + 0.007, 2.28, 0.114, 'k');
    for (const y of [1.3, 1.75, 2.2]) w.box(m - 0.64, y - 0.012, 0.05, m + 0.64, y + 0.012, 0.115, 'k');
    w.stream('core');
  } else {
    const n = 2 + Math.floor(col(89) * 2);
    w.surface(Mat.chippedPaint, 0x6a7268, { wear: 0.85 }).box(m - n * 0.3, 0.12, 0, m + n * 0.3, 1.65, 0.4);
    w.stream('detail');
    dark(w);
    for (let i = 0; i < n; i++) w.box(m + (i - n / 2) * 0.6 + 0.48, 0.85, 0.4, m + (i - n / 2) * 0.6 + 0.52, 1.02, 0.43);
    zinc(w);
    for (let i = 0; i < 3; i++) w.box(m - 0.3 + i * 0.12, 1.65, 0.12, m - 0.26 + i * 0.12, 3.1, 0.16, 'tb');
    w.stream('core');
  }
}

/** Enamel plate, a hand or two high. */
export function plate(w: MeshWriter, x: number, y: number, z: number, h: number, seed: number): void {
  const slot = signSlot('label', seed, { tags: ['notice'] });
  const half = (h * slot.aspect) / 2;
  w.surface(Mat.sign, 0xb8b09a, { wear: 0.9 }).rect(x - half, y - h / 2, x + half, y + h / 2, z + 0.006, slot.uv);
}
