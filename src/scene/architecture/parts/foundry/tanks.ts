import { Mat, type MeshWriter } from '../../../../engine';
import type { RoomCtx, RoofCtx, WallCtx } from '../../context';
import { pierced } from '../../plan';
import { edgeOut, shrunk } from '../common';
import { buildingOf, zoneOf } from '../common/variety';
import { arc } from '../spire/outline';
import { louvres } from '../spire/solids';
import type { Part } from './halls';
import { BEACON, dark, FIRE, grating, lit, type Look, lookAt, MERCURY, pipe, railing, sheet, SODIUM, steel, zinc } from './look';
import { drum, pump } from './plant';
import { brace, bulkhead, column, flood, gusset, ladder } from './steelwork';
import { isTank } from './works';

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

/**
 * What stands in the frame, zone by zone. tower: one column. pair: two slim ones. drums: one lying on every floor. house: sheeted
 * rooms for the men on shift. stairs: a way up between the lines.
 */
const VESSELS = ['tower', 'pair', 'drums', 'house', 'stairs'] as const;
type Vessel = (typeof VESSELS)[number];

function vesselAt({ town, cell }: RoomCtx, level: number): Vessel {
  const b = buildingOf(town, cell, level);
  const { kind, index } = zoneOf(b, level);
  return b.to - b.from < 5 || kind === 'top' ? 'tower' : VESSELS[(Math.floor(b.rnd(371) * 5) + index * 2) % 5]!;
}

/** What stiffens a side of the frame, floor by floor: rods, one or two, knees, sheets against the wind, nothing where a door leads out. */
const TIES = ['cross', 'panel', 'knees', 'rise', 'louvre', 'panel', 'bare'] as const;

export function frame(c: WallCtx): readonly Part[] {
  const e = c.wall.edge;
  if (!isColumn(c)) return [{ what: 'shell', i: 0, x0: 0, x1: c.w, y0: 0, y1: c.h }];
  if (vesselAt(c, c.level) === 'house') {
    const wide = c.door ? 0.95 : Math.min(c.w - 1, 0.7 + 1.3 * c.frnd(e, 960 + c.level));
    const x = 0.4 + (c.w - 0.8 - wide) * c.frnd(e, 980 + c.level);
    const [y0, y1] = c.door ? [0.04, 2.1] : [0.9 + 0.5 * c.frnd(e, 1000 + c.level), 2.1 + 0.5 * c.frnd(e, 1020 + c.level)];
    return [{ what: c.door ? 'door' : 'pane', i: 0, x0: x, x1: x + wide, y0, y1 }];
  }
  const what = c.door ? 'bare' : TIES[(Math.floor(c.frnd(e, 86) * 7) + c.level * 3 + Math.floor(c.level / 7) * 2) % 7]!;
  const share = what === 'panel' || what === 'louvre' ? 0.45 + 0.55 * c.frnd(e, 860 + c.level) : 1;
  const a = 0.3 + (c.w - 0.6) * (1 - share) * c.frnd(e, 880 + c.level);
  return [{ what, i: 0, x0: a, x1: a + (c.w - 0.6) * share, y0: 0.08, y1: what === 'panel' ? 1.3 + 1.6 * c.frnd(e, 900 + c.level) : c.h - 0.34 }];
}

/** Sheeted side of the men's rooms, one window or door in it. */
function room(w: MeshWriter, c: WallCtx, k: Look, o: Part): void {
  const { x0, y0, x1, y1 } = o;
  const [z, seed] = [-0.16, c.frnd(c.wall.edge, 1040 + c.level)];
  sheet(w, { ...k, skin: c.rnd(870) < 0.5 ? Mat.corrugated : Mat.boxProfile });
  pierced(w, { x0: 0.12, y0: 0.02, x1: c.w - 0.12, y1: c.h - 0.3 }, [o], z);
  if (o.what === 'door') dark(w).rect(x0, y0, x1, y1, z - 0.05);
  else w.surface(Mat.window, 0x5a5c58, { seed, glow: seed > 0.55 ? 0.45 : 0, wear: 0.8 }).rect(x0, y0, x1, y1, z - 0.05, [0, 0, 1, 1]);
  steel(w.stream('detail'), k);
  w.box(x0 - 0.05, y1, z, x1 + 0.05, y1 + 0.05, z + 0.12, 'k').box(x0 - 0.05, y0, z - 0.05, x0, y1, z + 0.03, 'k').box(x1, y0, z - 0.05, x1 + 0.05, y1, z + 0.03, 'k');
  if (o.what === 'pane') w.box((x0 + x1) / 2 - 0.02, y0, z - 0.05, (x0 + x1) / 2 + 0.02, y1, z - 0.02, 'ktb').box(x0 - 0.05, y0 - 0.04, z, x1 + 0.05, y0, z + 0.06, 'k');
  w.stream('core');
}

function tie(w: MeshWriter, c: WallCtx, k: Look, { what, x0, x1, y0, y1 }: Part): void {
  const z = -0.14;
  steel(w, k);
  const falls = c.frnd(c.wall.edge, 940 + c.level) < 0.5;
  if (what === 'cross' || (what === 'rise' && !falls)) brace(w, [x0, y0], [x1, y1], z);
  if (what === 'cross' || (what === 'rise' && falls)) brace(w, [x0, y1], [x1, y0], z - 0.06);
  if (what === 'knees') {
    const s = Math.min(1.1, (x1 - x0) * 0.35);
    brace(w, [x0, y1 - s], [x0 + s, y1], z);
    brace(w, [x1 - s, y1], [x1, y1 - s], z);
  } else if (what === 'panel') {
    const t = c.frnd(c.wall.edge, 920 + c.level);
    (t < 0.5 ? w.surface(k.patch, k.patchColor, { wear: 0.95, seed: t }) : sheet(w, k)).box(x0, y0, z - 0.02, x1, y1, z + 0.01, 'tb');
  } else if (what === 'louvre') {
    zinc(w, 0.9);
    louvres(w, x0, x1, y0 + 0.2, y1, z + 0.05, 0.3);
    for (const x of [x0, (x0 + x1) / 2, x1]) w.box(x - 0.03, y0, z - 0.06, x + 0.03, y1, z + 0.06, 'tbk');
  }
  if (what === 'bare' || what === 'panel') return;
  w.stream('detail');
  steel(w, k);
  gusset(w, x0, y1, z + 0.01, 0.15);
  gusset(w, x1, y1, z + 0.01, 0.15);
  w.stream('core');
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
    if (!based) w.surface(Mat.concrete, 0x6c6a64, { wear: 0.9 }).slab(c.foot, c.wall.y0 + 0.02);
    if (!isTank(town, cell, level + 1) && town.has(cell, level + 1)) dark(w).slab(c.foot, c.wall.y0 + h - 0.01, false);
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
  const house = vesselAt(c, level) === 'house';
  for (const o of frame(c)) (house ? room : tie)(w, c, k, o);
  if (based && !house) {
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
  else if (c.frnd(e, 88) < 0.55) bulkhead(w, 0.5, 2.2, -0.08, c.frnd(e, 88) < 0.35 ? 60 : 0, c.frnd(e, 89) < 0.3 ? MERCURY : SODIUM);
  if (level === 1 && e === 1 && !house) {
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

/** Frame posts, floor, what stands on it and the lines beside it. World axes about the centre. */
function columnCore(w: MeshWriter, c: WallCtx, k: Look, foot: ArrayLike<number>, based: boolean): void {
  const { h, level } = c;
  const posts = shrunk(foot, 0.21);
  steel(w, k);
  for (let i = 0; i < 4; i++) column(w, posts[i * 2]!, posts[i * 2 + 1]!, 0, h);
  if (c.above > 0) {
    const inner = shrunk(c.foot, 0.3);
    grating(w).slab(inner, c.wall.y0 + h);
    w.slab(inner, c.wall.y0 + h - 0.05, false);
  }
  const kind = vesselAt(c, level);
  if (kind === 'house') return;
  const turn = c.crnd(82) * 6.283;
  const [x, z] = [Math.cos(turn) * 0.35, Math.sin(turn) * 0.35];
  lines(w, c, x, z, turn + Math.PI, kind === 'tower' ? shellRadius(c, level) : 0);
  const [foot0, head] = [!based || vesselAt(c, level - 1) !== kind, isTank(c.town, c.cell, level + 1) && vesselAt(c, level + 1) !== kind];
  if (kind === 'drums') {
    w.push().rotate('y', turn + (level % 2) * (Math.PI / 2));
    drum(w, k, 0, 1.05 + 0.3 * c.rnd(84), 0, 0.42 + 0.16 * c.rnd(85), Math.min(1.7, tankRadius(c) - 0.5), c.crnd(83));
    w.pop();
    return;
  }
  if (kind === 'stairs') {
    flights(w, k, h, Math.min(1.3, tankRadius(c) - 0.45), turn + level * Math.PI);
    return;
  }
  if (kind === 'pair') {
    const q = Math.min(0.62, tankRadius(c) * 0.3);
    for (const s of [-1, 1]) {
      w.push().translate(Math.cos(turn) * s * q * 1.3, 0, Math.sin(turn) * s * q * 1.3);
      shell(w, k, q, h, foot0, head, c.crnd(83 + s), 12);
      if (!foot0) hoop(steel(w, k), q, h * (0.25 + 0.5 * c.rnd(86 + s)));
      w.pop();
    }
    return;
  }
  const r = shellRadius(c, level);
  const at = based ? shellRadius(c, level - 1) : r;
  w.push().translate(x, 0, z);
  if (foot0 || head || at === r) shell(w, k, r, h, foot0 && based, head, c.crnd(83), 18);
  else arc(pipe(w, c.crnd(83)), Math.PI * 2, 0, [[0, at], [0.5, r], [h, r]], 18);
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
}

/** Ring of steel round a vessel at height y. */
const hoop = (w: MeshWriter, r: number, y: number): void => arc(w, Math.PI * 2, 0, [[y, r + 0.004], [y, r + 0.05], [y + 0.07, r + 0.05], [y + 0.07, r + 0.004]], 12);

/** One storey of an upright vessel. foot: it stands on a skirt here. head: it ends here in a dome, its line goes on. */
function shell(w: MeshWriter, k: Look, r: number, h: number, foot: boolean, head: boolean, seed: number, seg: number): void {
  const full = Math.PI * 2;
  if (foot) steel(w, k).cylinder(0, 0.02, 0, 0.5, r * 0.86, r * 0.86, seg, 'none');
  pipe(w, seed);
  const top = h - 0.75;
  arc(w, full, 0, [...(foot ? [[0.42, r * 0.6], [0.56, r]] as const : [[0, r]] as const), ...(head ? [[top - r * 0.45, r], [top - r * 0.14, r * 0.7], [top, 0]] as const : [[h, r]] as const)], seg);
  if (head) w.cylinder(0, top - 0.05, 0, h, 0.09, 0.09, 8, 'none');
}

/** Two flights of grating with a landing between them, `reach` to either side. */
function flights(w: MeshWriter, k: Look, h: number, reach: number, turn: number): void {
  w.push().rotate('y', turn);
  const m = h / 2;
  steel(w, k);
  for (const [z, a, b, y] of [[0.42, -reach, reach, 0], [-0.42, reach, -reach, m]] as const) {
    for (const s of [-0.36, 0.36]) {
      const [l, q] = [a < b ? 0 : m, a < b ? m : 0];
      w.quad([-reach, y + l - 0.1, z + s], [reach, y + q - 0.1, z + s], [reach, y + q + 0.12, z + s], [-reach, y + l + 0.12, z + s]);
      w.quad([reach, y + q - 0.1, z + s], [-reach, y + l - 0.1, z + s], [-reach, y + l + 0.12, z + s], [reach, y + q + 0.12, z + s]);
    }
  }
  const n = 9;
  grating(w);
  for (const [z, d, y] of [[0.42, 1, 0], [-0.42, -1, m]] as const)
    for (let i = 0; i < n; i++) {
      const [x, s] = [d * (-reach + (2 * reach * (i + 0.5)) / n), reach / n];
      w.box(x - s, y + (m * (i + 0.5)) / n - 0.02, z - 0.35, x + s, y + (m * (i + 0.5)) / n + 0.01, z + 0.35, 'lr');
    }
  railing(w.stream('detail'));
  for (const [z, d, y] of [[0.78, 1, 0], [-0.78, -1, m]] as const) w.tube([[-d * reach, y + 1, z], [d * reach, y + m + 1, z]], 0.022, 4);
  w.stream('core').pop();
}

/** Lines that climb the whole tower beside its vessels. */
function lines(w: MeshWriter, c: WallCtx, x: number, z: number, side: number, r: number): void {
  const { h, level } = c;
  const s = shellRadius(c, level) + 0.75;
  for (let i = 0; i < 3; i++) {
    const a = side + (i - 1) * 0.55;
    const pr = [0.15, 0.09, 0.06][i]!;
    pipe(w, c.crnd(84 + i)).cylinder(x + Math.cos(a) * s, 0, z + Math.sin(a) * s, h, pr, pr, 8, 'none');
    if ((level + i) % 3 === 0) w.cylinder(x + Math.cos(a) * s, 1.4, z + Math.sin(a) * s, 1.5, pr + 0.05, pr + 0.05, 9, 'both');
  }
  if (level % 3 === 1 && r) {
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
  grating(w).slab(c.foot, c.y + 0.02);
  dark(w).slab(c.foot, c.y - 0.3, false);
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
