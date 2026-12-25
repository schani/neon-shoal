import { Mat, type MeshWriter } from '../../../../engine';
import { hash, roomHue, type Town } from '../../../../model';
import type { RoomCtx, RoofCtx, WallCtx } from '../../context';
import { edgeOut, shrunk } from '../common';
import { arc, type End, rail, skin, sweep } from '../spire/outline';
import type { Bay } from './halls';
import { BEACON, dark, FIRE, grating, isFoundry, lit, type Look, lookAt, lookFor, MERCURY, pipe, railing, sheet, SODIUM, steel, zinc } from './look';
import { flange, wheel } from './services';
import { brace, bulkhead, column, flood, girder, guard, gusset, ladder } from './steelwork';

/** Floors without cladding, full of machinery. The same floors in all cells of a works, with exceptions; what spans a street is a pipe bridge. */
export function openStorey(town: Town, cell: number, level: number): boolean {
  if (level < 2 || !isFoundry(town, cell, level)) return false;
  if (!town.has(cell, level - 1)) return true;
  const hue = roomHue(town.get(cell, level));
  return hash(hue, level, 83) < (lookFor(hue).works === 'plant' ? 0.6 : 0.1) && hash(cell, level >> 1, 84) < 0.85;
}

/** Depth of an open floor up to its inner wall. */
const DEEP = 1.35;

/** Open floor: columns, grating, handrail, and one group of machines under a lamp. */
export function openBay(w: MeshWriter, f: Bay): void {
  const { c, p, k, h, own } = f;
  const [tipL, tipR] = [rail(p, 0)[0]!, rail(p, 0).at(-1)!];
  const [inL, inR] = [rail(p, -DEEP)[0]!, rail(p, -DEEP).at(-1)!];
  if (inR.x - inL.x < 0.3) return;
  const top = h - 0.3;
  sheet(w, k, 0.95);
  skin(w, p, 0, top, -DEEP);
  if (!opens(c, p.left)) w.quad([tipL.x, 0, tipL.z], [inL.x, 0, inL.z], [inL.x, top, inL.z], [tipL.x, top, tipL.z]);
  if (!opens(c, p.right)) w.quad([inR.x, 0, inR.z], [tipR.x, 0, tipR.z], [tipR.x, top, tipR.z], [inR.x, top, inR.z]);
  grating(w);
  sweep(w, p, [[0.02, 0], [0.02, -DEEP]]);
  zinc(w);
  sweep(w, p, [[top, -DEEP], [top, 0]]);
  steel(w, k);
  girder(w, p, h - 0.32, h, 0.16, { left: f.left, right: f.right });
  for (const right of [false, true]) {
    const e = right ? p.right : p.left;
    if (e.kind === 'concave' || (!right && opens(c, e))) continue;
    const q = rail(p, -0.17).at(right ? -1 : 0)!;
    column(w, q.x, q.z, 0, h - 0.3);
  }
  const n = Math.max(1, Math.round(p.w / 2));
  for (let i = 0; i < n; i++) {
    const x = inL.x + ((inR.x - inL.x) * (i + 0.5)) / n;
    w.box(x - 0.05, top - 0.16, -DEEP, x + 0.05, top, 0, 'ktf');
  }
  w.stream('detail');
  guard(w, p, 0.02, -0.06, {});
  w.stream('core');
  machines(w, f, inL.x + 0.25, inR.x - 0.25);
  if (own(61) < 0.6) {
    const x = p.w * (0.3 + 0.4 * own(62));
    const color = own(63) < 0.3 ? MERCURY : SODIUM;
    dark(w).box(x - 0.34, top - 0.14, -0.42, x + 0.34, top - 0.04, -0.24);
    lit(w, color, 0.72).box(x - 0.3, top - 0.18, -0.38, x + 0.3, top - 0.14, -0.28, 'kt');
    w.light('spot', x, top - 0.22, -0.3, { color, power: 420, angle: 1.25, w: 0.5, shadow: 0.7, dir: [0, -1, -0.35] });
    w.anchor('lamp', x, top - 0.2, -0.3, 1, color);
  }
}

const opens = (c: WallCtx, e: End): boolean => openStorey(c.town, e.cell, c.level);

function machines(w: MeshWriter, f: Bay, x0: number, x1: number): void {
  const { c, k, h, own } = f;
  const wide = x1 - x0;
  const top = h - 0.3;
  // Header pipes under the ceiling.
  [0.085, 0.055].forEach((r, i) => {
    const y = top - 0.36 - i * 0.24;
    pipe(w, own(65 + i)).tube([[x0 - 0.2, y, -DEEP + 0.25], [x1 + 0.2, y, -DEEP + 0.25]], r, 7);
  });
  if (wide < 1.2) return;
  const m = (x0 + x1) / 2;
  const q = own(64);
  if (q < 0.34) {
    const n = Math.max(1, Math.min(3, Math.floor(wide / 1.25)));
    for (let i = 0; i < n; i++) vessel(w, k, x0 + (wide * (i + 0.5)) / n, -DEEP / 2 - 0.12, 0.42 - 0.08 * own(67 + i), 0.55, top - 0.75 - 0.3 * own(70 + i), own(73 + i), top);
  } else if (q < 0.5 && wide > 2) conveyor(w, k, x0, x1, own(74));
  else if (q < 0.62) {
    const half = Math.min(1.7, wide / 2 - 0.1);
    drum(w, k, m, 1.02, -DEEP / 2 - 0.08, 0.48, half, own(74));
    pipe(w, own(75)).tube([[m - half * 0.4, 1.4, -0.75], [m - half * 0.4, 2.1, -0.75], [m - half * 0.4, 2.2, -0.85], [m - half * 0.4, 2.2, -DEEP]], 0.06, 7);
  } else if (q < 0.82) {
    // Pumps on plinths with their valves.
    const n = Math.max(1, Math.min(3, Math.floor(wide / 1.3)));
    for (let i = 0; i < n; i++) pump(w, k, x0 + (wide * (i + 0.5)) / n, -0.72, own(76 + i));
  } else {
    // Switchgear.
    const n = Math.max(2, Math.min(5, Math.floor(wide / 0.72)));
    const a = m - n * 0.35;
    w.surface(Mat.chippedPaint, 0x6f7872, { wear: 0.5 }).box(a, 0.02, -DEEP, a + n * 0.7, 2, -DEEP + 0.5);
    w.stream('detail');
    dark(w);
    for (let i = 1; i < n; i++) w.rect(a + i * 0.7 - 0.006, 0.1, a + i * 0.7 + 0.006, 1.95, -DEEP + 0.502);
    for (let i = 0; i < n; i++) w.box(a + i * 0.7 + 0.56, 0.95, -DEEP + 0.5, a + i * 0.7 + 0.6, 1.15, -DEEP + 0.54);
    for (let i = 0; i < n; i++) lit(w, own(80 + i) < 0.6 ? 0x46ff7a : 0xff3a24, own(85 + i) < 0.7 ? 0.45 : 0).box(a + i * 0.7 + 0.12, 1.7, -DEEP + 0.5, a + i * 0.7 + 0.15, 1.73, -DEEP + 0.515);
    w.stream('core');
  }
  if (c.level % 2 === 0 && own(68) < 0.6) w.stream('detail').prop('barrel_steel', x1 - 0.2, 0.02, -0.5, { seed: own(69), wear: 0.8 }).stream('core');
}

/** Loaded belt on idlers, waist-high along the bay; its head drum tips into a chute through the floor. */
function conveyor(w: MeshWriter, k: Look, x0: number, x1: number, seed: number): void {
  const [z, half, y] = [-DEEP / 2 - 0.02, 0.34, 0.86];
  const n = Math.max(2, Math.round((x1 - x0) / 1.1));
  const X = (i: number) => x0 + 0.1 + ((x1 - x0 - 0.8) * i) / n;
  steel(w, k);
  for (const s of [-1, 1]) {
    w.box(x0, y - 0.16, z + s * (half + 0.06) - 0.03, x1 - 0.35, y, z + s * (half + 0.06) + 0.03, '');
    for (let i = 0; i <= n; i++) w.box(X(i) - 0.035, 0.02, z + s * (half + 0.06) - 0.035, X(i) + 0.035, y - 0.16, z + s * (half + 0.06) + 0.035, 'tb');
  }
  // Troughed belt, its return strand, the load.
  w.surface(Mat.rubber, 0x161616, { wear: 0.9 });
  for (const s of [-1, 1]) {
    const [a, b] = s < 0 ? [z - half, z - half * 0.4] : [z + half * 0.4, z + half];
    const [ya, yb] = s < 0 ? [y + 0.13, y + 0.02] : [y + 0.02, y + 0.13];
    w.quad([x0, yb, b], [x1 - 0.4, yb, b], [x1 - 0.4, ya, a], [x0, ya, a]).quad([x0, ya, a], [x1 - 0.4, ya, a], [x1 - 0.4, yb, b], [x0, yb, b]);
  }
  w.box(x0, y - 0.3, z - half, x1 - 0.3, y - 0.28, z + half, '');
  w.surface(Mat.asphalt, 0x3a332c, { wear: 1, seed });
  for (const s of [-1, 1]) {
    const m = [x1 - 0.42, y + 0.21, z] as const;
    const e = [x0 + 0.02, y + 0.17, z] as const;
    const out = z + s * half * 0.72;
    if (s > 0) w.quad([e[0], y + 0.07, out], [m[0], y + 0.07, out], m, e);
    else w.quad([m[0], y + 0.07, out], [e[0], y + 0.07, out], e, m);
  }
  dark(w).push().translate(x1 - 0.42, y - 0.13, z - half - 0.05).rotate('x', Math.PI / 2).cylinder(0, 0, 0, half * 2 + 0.1, 0.17, 0.17, 12, 'both').pop();
  zinc(w, 0.95).box(x1 - 0.3, 0.02, z - half, x1 + 0.12, y + 0.42, z + half, 'b');
  w.stream('detail');
  dark(w);
  for (let i = 0; i <= n; i++) w.box(X(i) - 0.03, y - 0.06, z - half, X(i) + 0.03, y, z + half, 'lr');
  w.stream('core');
}

/** Upright pressure vessel on a skirt, with a line from its head. */
function vessel(w: MeshWriter, k: Look, x: number, z: number, r: number, y0: number, y1: number, seed: number, ceiling: number): void {
  steel(w, k).cylinder(x, 0.02, z, y0, r * 0.8, r * 0.8, 12, 'none');
  pipe(w, seed);
  w.push().translate(x, 0, z);
  arc(w, Math.PI * 2, 0, [[y0 - 0.02, r * 0.6], [y0 + 0.12, r], [y1 - 0.14, r], [y1 - 0.03, r * 0.72], [y1 + 0.02, 0]], 14);
  w.pop();
  steel(w, k).cylinder(x, (y0 + y1) / 2, z, (y0 + y1) / 2 + 0.05, r + 0.03, r + 0.03, 14, 'both');
  pipe(w, seed + 0.3).cylinder(x, y1 - 0.05, z, ceiling, 0.06, 0.06, 7, 'none');
}

/** Lying drum on saddles, axis along x. */
function drum(w: MeshWriter, k: Look, x: number, y: number, z: number, r: number, half: number, seed: number): void {
  w.push().translate(x, y, z).rotate('z', -Math.PI / 2);
  pipe(w, seed);
  const body = half - 0.16;
  arc(w, Math.PI * 2, 0, [[-half, 0], [-half + 0.05, r * 0.7], [-body, r], [body, r], [half - 0.05, r * 0.7], [half, 0]], 14);
  steel(w, k);
  for (const s of [-body * 0.6, body * 0.6]) w.cylinder(0, s, 0, s + 0.08, r + 0.015, r + 0.015, 14, 'both');
  w.pop();
  for (const s of [-body * 0.6, body * 0.6]) w.box(x + s - 0.01, 0.02, z - r * 0.7, x + s + 0.09, y - r * 0.5, z + r * 0.7, 'tb');
  w.push().translate(x + body * 0.3, y, z + r - 0.03).rotate('x', Math.PI / 2);
  dark(w).cylinder(0, 0, 0, 0.09, 0.19, 0.19, 12, 'top');
  w.pop();
}

/** Motor, coupling and pump on a concrete plinth, suction and delivery lines with a valve. */
function pump(w: MeshWriter, k: Look, x: number, z: number, seed: number): void {
  w.surface(Mat.concrete, 0x74726c, { wear: 0.8 }).box(x - 0.5, 0.02, z - 0.28, x + 0.5, 0.28, z + 0.28, 'b');
  w.push().translate(x, 0.55, z).rotate('z', -Math.PI / 2);
  steel(w, k).cylinder(0, -0.45, 0, -0.02, 0.19, 0.19, 12, 'both');
  dark(w).cylinder(0, -0.02, 0, 0.16, 0.05, 0.05, 8, 'none');
  pipe(w, seed).cylinder(0, 0.16, 0, 0.36, 0.24, 0.24, 14, 'both');
  w.pop();
  steel(w, k).box(x - 0.4, 0.28, z - 0.15, x - 0.08, 0.42, z + 0.15, 'b');
  pipe(w, seed).tube([[x + 0.26, 0.7, z], [x + 0.26, 1.9, z], [x + 0.26, 2.02, z - 0.1], [x + 0.26, 2.02, -DEEP]], 0.07, 7);
  w.stream('detail');
  flange(w, x + 0.38, 0.55, z, 0.07);
  wheel(w, x + 0.26, 1.35, z + 0.24, 0.11);
  w.stream('core');
}

/** A column that stands alone carries a vessel instead of a hall. A single floor is somebody's workshop. */
export function isTank(town: Town, cell: number, level: number): boolean {
  if (level === 1 && !town.has(cell, 2)) return false;
  if (!isFoundry(town, cell, level) || hash(cell, 80, 77) > 0.62) return false;
  for (let k = 0; k < 4; k++) if (town.has(town.neighbor(cell, k), level)) return false;
  return true;
}

/** Tall ones are process columns in an open steel frame, low ones storage tanks. */
const isColumn = (c: RoomCtx): boolean => c.above + c.under >= 2;

function tankRadius(c: RoomCtx): number {
  let r = 99;
  for (let k = 0; k < 4; k++) {
    const j = (k + 1) % 4;
    const dx = c.foot[j * 2]! - c.foot[k * 2]!;
    const dz = c.foot[j * 2 + 1]! - c.foot[k * 2 + 1]!;
    r = Math.min(r, Math.abs((c.foot[k * 2]! - c.cx) * dz - (c.foot[k * 2 + 1]! - c.cz) * dx) / (Math.hypot(dx, dz) || 1));
  }
  return r;
}

/** One storey of a lone vessel. The first wall draws what stands inside. */
export function tankWall(w: MeshWriter, c: WallCtx): void {
  const { town, cell, level, h } = c;
  const e = c.wall.edge;
  const k = lookAt(town, cell, level);
  const based = isTank(town, cell, level - 1);
  if (c.door) w.anchor('door', c.w / 2, 0, -0.2, 0.7);
  if (e === 0) {
    w.push().frame(c.cx, c.wall.y0, c.cz);
    const local = c.foot.map((v, i) => v - (i % 2 ? c.cz : c.cx));
    if (!based) w.surface(Mat.concrete, 0x6c6a64, { wear: 0.9 }).slab(local, 0.02);
    if (!isTank(town, cell, level + 1) && town.has(cell, level + 1)) dark(w).slab(local, h - 0.01, false);
    if (isColumn(c)) columnCore(w, c, k, local, based);
    else storage(w, c, k, based);
    w.pop();
  }
  if (!isColumn(c)) {
    if (level === 1 && e % 2 === 0) flood(w, c.w * 0.5, h - 0.5, -0.3, 900, SODIUM, 0.5);
    return;
  }
  steel(w, k);
  w.box(0.05, h - 0.3, -0.34, c.w - 0.05, h, -0.08, 'lr');
  const bare = c.door || c.frnd(e, 86) < 0.35;
  if (!bare) {
    const up = level % 2 === 0;
    const [lo, hi] = [0.08, h - 0.34];
    const [a, b] = [0.3, c.w - 0.3];
    brace(w, [a, up ? lo : hi], [b, up ? hi : lo], -0.14);
    if (c.frnd(e, 87) < 0.6) brace(w, [a, up ? hi : lo], [b, up ? lo : hi], -0.2);
    w.stream('detail');
    steel(w, k);
    gusset(w, a, hi, -0.13, 0.15);
    gusset(w, b, hi, -0.13, 0.15);
    w.stream('core');
  }
  if (based) {
    w.stream('detail');
    railing(w);
    const z = -0.12;
    for (const y of [0.55, 1.08]) w.box(0.2, y - 0.018, z - 0.018, c.w - 0.2, y + 0.018, z + 0.018, 'lr');
    w.box(0.2, 0, z - 0.008, c.w - 0.2, 0.12, z + 0.008, 'lrb');
    const n = Math.max(1, Math.round(c.w / 1.5));
    for (let i = 1; i < n; i++) w.box((c.w * i) / n - 0.018, 0, z - 0.018, (c.w * i) / n + 0.018, 1.08, z + 0.018, 'tb');
    w.stream('core');
  }
  if (level === 1 && c.frnd(e, 88) < 0.5) flood(w, c.w * 0.4, h - 0.45, -0.1, 900, SODIUM, 0.4);
  else if (c.frnd(e, 88) < 0.3) bulkhead(w, 0.5, 2.2, -0.08, c.frnd(e, 88) < 0.15 ? 60 : 0, c.frnd(e, 89) < 0.3 ? MERCURY : SODIUM);
  if (level === 1 && e === 1) {
    w.push().translate(c.w * 0.6, 0, -0.8);
    pump(w, k, 0, 0, c.crnd(89));
    w.pop();
  }
}

/** Radius of a process column: it steps in once on its way up. */
const shellRadius = (c: RoomCtx, level: number): number => {
  const r = Math.min(1.25, tankRadius(c) * 0.5);
  return level > 2 + Math.floor(c.crnd(81) * 3) ? r * 0.78 : r;
};

/** Frame posts, floor, the big column and its companions. World axes about the centre. */
function columnCore(w: MeshWriter, c: WallCtx, k: Look, foot: ArrayLike<number>, based: boolean): void {
  const { h, level } = c;
  const posts = shrunk(foot, 0.21);
  steel(w, k);
  for (let i = 0; i < 4; i++) column(w, posts[i * 2]!, posts[i * 2 + 1]!, 0, h);
  const inner = shrunk(foot, 0.3);
  if (c.above > 0) {
    grating(w).slab(inner, h);
    w.slab(inner, h - 0.05, false);
  }
  const r = shellRadius(c, level);
  const at = based ? shellRadius(c, level - 1) : r;
  const turn = c.crnd(82) * 6.283;
  const [x, z] = [Math.cos(turn) * 0.35, Math.sin(turn) * 0.35];
  w.push().translate(x, 0, z);
  pipe(w, c.crnd(83));
  arc(w, Math.PI * 2, 0, at === r ? [[0, r], [h, r]] : [[0, at], [0.5, r], [h, r]], 18);
  if (!based) {
    w.surface(Mat.concrete, 0x6a6862, { wear: 0.9 });
    arc(w, Math.PI * 2, 0, [[0, r + 0.18], [0.5, r + 0.18], [0.5, r]], 18);
  }
  // Weld bands, manhole, nameplate.
  zinc(w);
  for (const y of [h * 0.3, h * 0.72]) arc(w, Math.PI * 2, 0, [[y, r + 0.004], [y, r + 0.03], [y + 0.07, r + 0.03], [y + 0.07, r + 0.004]], 18);
  w.push().rotate('y', c.rnd(82) * 6.283).translate(0, 1.2, r - 0.03).rotate('x', Math.PI / 2);
  steel(w, k).cylinder(0, 0, 0, 0.16, 0.28, 0.28, 14, 'none').cylinder(0, 0.16, 0, 0.22, 0.35, 0.35, 14, 'both');
  w.pop();
  w.pop();
  // Reboiler or receiver beside it, and lines that climb the whole tower.
  const side = turn + Math.PI;
  const s = r + 0.75;
  for (let i = 0; i < 3; i++) {
    const a = side + (i - 1) * 0.55;
    const pr = [0.15, 0.09, 0.06][i]!;
    pipe(w, c.crnd(84 + i)).cylinder(x + Math.cos(a) * s, 0, z + Math.sin(a) * s, h, pr, pr, 8, 'none');
    if ((level + i) % 3 === 0) w.cylinder(x + Math.cos(a) * s, 1.4, z + Math.sin(a) * s, 1.5, pr + 0.05, pr + 0.05, 9, 'both');
  }
  if (level % 3 === 1) {
    pipe(w, c.crnd(87)).tube([[x + Math.cos(side) * s, 2.3, z + Math.sin(side) * s], [x + Math.cos(side) * r * 0.9, 2.3, z + Math.sin(side) * r * 0.9]], 0.1, 8);
  }
}

/** Welded storage tank with a stair winding up. */
function storage(w: MeshWriter, c: WallCtx, k: Look, based: boolean): void {
  const { h } = c;
  const r = tankRadius(c) - 0.72;
  const seg = 26;
  const full = Math.PI * 2;
  w.surface(Mat.chippedPaint, storageColor(c), { wear: 0.75 });
  arc(w, full, 0, [[0, r], [h, r]], seg);
  if (!based) {
    w.surface(Mat.concrete, 0x6c6a64, { wear: 0.9 });
    arc(w, full, 0, [[0, r + 0.2], [0.3, r + 0.2], [0.34, r]], seg);
  }
  // Courses of plate.
  w.stream('detail');
  for (const y of [h * 0.02, h * 0.35, h * 0.68]) arc(w, full, 0, [[y, r], [y + 0.012, r + 0.012], [y + 0.024, r]], seg);
  w.stream('core');
  steel(w, k);
  arc(w, full, 0, [[h - 0.1, r], [h - 0.1, r + 0.1], [h, r + 0.1], [h, r]], seg);
  stair(w, r + 0.02, h, c.crnd(81) * full);
  for (let i = 0; i < 5; i++) {
    const a = c.rnd(90 + i) * full;
    w.push().rotate('y', Math.PI / 2 - a);
    w.decal(i < 3 ? 'leak' : 'rust', -0.45, h * 0.15, 0.45, h - 0.12, r + 0.004, { seed: c.rnd(95 + i) });
    w.pop();
  }
}

const storageColor = (c: RoomCtx): number => [0x9c9a90, 0x8c8f8c, 0x7f8a88, 0xa09480][Math.floor(c.crnd(80) * 4)]!;

/** Helical stair with grated treads: most of a turn per storey. */
function stair(w: MeshWriter, r: number, h: number, start: number): void {
  const n = 18;
  const turn = 0.8 * Math.PI * 2;
  const [q0, q1] = [r + 0.02, r + 0.66];
  const P = (i: number, q: number, y: number) => [Math.cos(start - (turn * i) / n) * q, y, Math.sin(start - (turn * i) / n) * q] as const;
  w.stream('detail');
  grating(w);
  for (let i = 0; i < n; i++) {
    const y = (h * (i + 1)) / n;
    w.quad(P(i, q1, y), P(i + 1, q1, y), P(i + 1, q0, y), P(i, q0, y));
    w.quad(P(i + 1, q1, y - 0.04), P(i, q1, y - 0.04), P(i, q0, y - 0.04), P(i + 1, q0, y - 0.04));
  }
  railing(w);
  const line = (q: number, dy: number, pr: number) => w.tube(Array.from({ length: n + 1 }, (_, i) => P(i, q, (h * i) / n + dy)), pr, 4);
  line(q1, 1.05, 0.02);
  line(q1, 0.58, 0.016);
  line(q1, 0.02, 0.04);
  for (let i = 0; i <= n; i += 3) {
    const [x, y, z] = P(i, q1, (h * i) / n);
    w.box(x - 0.018, y, z - 0.018, x + 0.018, y + 1.05, z + 0.018, 'tb');
  }
  w.stream('core');
}

/** Head of a lone vessel. Frame: world axes at the middle of the roof. */
export function tankTop(w: MeshWriter, c: RoofCtx): void {
  const full = Math.PI * 2;
  const local = c.foot.map((v, i) => v - (i % 2 ? c.cz : c.cx));
  if (!isColumn(c)) {
    const r = tankRadius(c) - 0.72;
    w.surface(Mat.chippedPaint, storageColor(c), { wear: 0.85 });
    arc(w, full, 0, [[0, r + 0.1], [0.42, r * 0.25], [0.5, 0]], 26);
    if (c.reserved) return;
    w.stream('detail');
    railing(w);
    const n = 16;
    const ring = (y: number) => w.tube(Array.from({ length: n + 1 }, (_, i) => [Math.cos((i / n) * full) * (r + 0.04), y, Math.sin((i / n) * full) * (r + 0.04)] as const), 0.02, 4);
    ring(0.58);
    ring(1.08);
    for (let i = 0; i < n; i += 2) {
      const [x, z] = [Math.cos((i / n) * full) * (r + 0.04), Math.sin((i / n) * full) * (r + 0.04)];
      w.box(x - 0.018, 0, z - 0.018, x + 0.018, 1.08, z + 0.018, 'tb');
    }
    zinc(w).cylinder(0, 0.4, 0, 1.1, 0.11, 0.11, 9, 'none').cylinder(0, 1.14, 0, 1.3, 0.22, 0.06, 10, 'both').cylinder(r * 0.5, 0.2, 0, 0.42, 0.3, 0.3, 12, 'top');
    w.stream('core');
    return;
  }
  grating(w).slab(local, 0.02);
  dark(w).slab(local, -0.3, false);
  if (c.reserved) return;
  for (let e = 0; e < 4; e++) {
    const l = edgeOut(w, c.foot, e, c.y);
    w.stream('detail');
    railing(w);
    for (const y of [0.55, 1.08]) w.box(0.1, y - 0.018, -0.14, l - 0.1, y + 0.018, -0.1, 'lr');
    for (let i = 0; i <= 3; i++) w.box(0.12 + ((l - 0.24) * i) / 3 - 0.018, 0, -0.138, 0.12 + ((l - 0.24) * i) / 3 + 0.018, 1.08, -0.102, 'tb');
    w.stream('core');
  }
  w.frame(c.cx, c.y, c.cz);
  if (c.headroom < 7) return;
  const turn = c.crnd(82) * full;
  const r = shellRadius(c, c.level + 1);
  const at = shellRadius(c, c.level);
  const h = 2.2 + 2.6 * c.crnd(91);
  const s = r + 0.75;
  w.push().translate(Math.cos(turn) * 0.35, 0, Math.sin(turn) * 0.35);
  pipe(w, c.crnd(83));
  arc(w, full, 0, [[0, at], [0.4, r], [h, r], [h + r * 0.35, r * 0.75], [h + r * 0.5, r * 0.3], [h + r * 0.52, 0]], 18);
  // Vapour line over the head and down the side.
  const side = turn + Math.PI;
  const [dx, dz] = [Math.cos(side), Math.sin(side)];
  const y = h + r * 0.5 + 0.7;
  pipe(w, c.crnd(84)).tube([[0, h + r * 0.4, 0], [0, y - 0.25, 0], [dx * 0.25, y, dz * 0.25], [dx * (s - 0.25), y, dz * (s - 0.25)], [dx * s, y - 0.25, dz * s], [dx * s, 0, dz * s]], 0.15, 9);
  w.push().rotate('y', Math.PI / 2 - turn).translate(0, 0, r);
  ladder(w, 0, 0, h + r * 0.2, 0.2, true);
  w.pop();
  lit(w, BEACON, 0.75).cylinder(dx * (s + 0.05), y + 0.16, dz * (s + 0.05), y + 0.36, 0.07, 0.055, 8, 'both');
  w.light('point', dx * (s + 0.05), y + 0.5, dz * (s + 0.05), { color: BEACON, power: 26, w: 0.15, range: 9 });
  w.push().rotate('y', Math.PI / 2 - turn + 0.8).translate(0, h * 0.8, r);
  bulkhead(w, 0, 0, 0, 90, c.crnd(92) < 0.5 ? MERCURY : SODIUM);
  w.pop();
  if (c.crnd(93) < 0.35) w.anchor('steam', 0, y + 0.2, 0, 1, 0xd4d8d6);
  w.pop();
}

/** Flare stack at the frame's origin: a guyed pipe burning at its tip. */
export function flare(w: MeshWriter, k: Look, h: number): void {
  steel(w, k).cylinder(0, 0, 0, h, 0.13, 0.11, 9, 'none');
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    w.tube([[Math.cos(a) * 1.1, 0, Math.sin(a) * 1.1], [Math.cos(a) * 0.1, h * 0.75, Math.sin(a) * 0.1]], 0.035, 5);
  }
  w.push().translate(0, 0, 0.14);
  ladder(w, 0, 0, h - 0.8, 0.12, false);
  w.pop();
  dark(w).cylinder(0, h - 0.7, 0, h, 0.2, 0.24, 10, 'none');
  lit(w, 0xffb060, 0.8).cylinder(0, h - 0.06, 0, h - 0.04, 0.2, 0.2, 10, 'top');
  w.light('point', 0, h + 0.6, 0, { color: FIRE, power: 1300, w: 0.6, mode: 2 });
  w.anchor('flame', 0, h, 0, 1.3, FIRE);
}
