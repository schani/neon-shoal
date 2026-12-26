import { Mat, type MeshWriter } from '../../../../engine';
import type { Rect } from '../../plan';
import { doorLight } from '../common/doorLights';
import { bar, louvres, shelf } from '../spire/solids';
import { extractor, hasWheel } from './extractors';
import type { Bay, Part } from './halls';
import { dark, MERCURY, steel, zinc } from './look';
import { strut } from './steelwork';

/** Fill an opening at depth z and dress its edges. */
export function opening(w: MeshWriter, f: Bay, o: Part, z: number, brick: boolean): void {
  const { c, k, own } = f;
  const { what, i, x0, y0, x1, y1 } = o;
  const m = (x0 + x1) / 2;
  if (what === 'door') {
    w.surface(Mat.chippedPaint, 0x4e5350, { wear: 0.8 }).rect(x0, 0.02, x1, y1, -0.12);
    shelf(w, x0, x1, 0.02, -0.12, 0.02, true);
    doorLight(w, c, m, y1 + 0.34, 0, f.col(42), 70);
    w.anchor('door', m, 0, 0.6);
    return;
  }
  fill(w, f, o, z);
  // Openings that go on over the floor have no edge there.
  const [sill, head] = [y0 > 0.02, y1 < f.h - 0.02];
  if (brick) {
    w.surface(Mat.concrete, 0x74716a, { wear: 0.8 });
    if (sill) bar(w, x0 - 0.1, x1 + 0.1, y0 - 0.1, y0, 0, 0.07, 0.015);
    if (head) steel(w, k).box(x0 - 0.15, y1, 0, x1 + 0.15, y1 + 0.2, 0.012);
  } else {
    zinc(w);
    if (sill) bar(w, x0 - 0.05, x1 + 0.05, y0 - 0.05, y0, 0, 0.05, 0.008);
    if (head) w.quad([x0 - 0.08, y1 - 0.02, 0.1], [x1 + 0.08, y1 - 0.02, 0.1], [x1 + 0.08, y1 + 0.07, 0], [x0 - 0.08, y1 + 0.07, 0]);
  }
  if (sill && own(38 + i) < 0.4) {
    const x = x0 + (x1 - x0) * own(39 + i) * 0.8;
    w.decal(c.level % 2 ? 'rust' : 'leak', x, Math.max(0, y0 - 1.3), x + 0.4, y0 - 0.05, 0.002, { seed: own(40 + i) });
  }
}

export function fill(w: MeshWriter, f: Bay, o: Part, z: number): void {
  const { own, c } = f;
  const { what, i, x0, y0, x1, y1 } = o;
  const m = (x0 + x1) / 2;
  if (what === 'fan' || hasWheel(f, o)) extractor(w, f, o, z);
  else if (what === 'louvre') {
    dark(w).rect(x0, y0, x1, y1, z);
    zinc(w, 0.9);
    louvres(w, x0 + 0.03, x1 - 0.03, y0 + 0.02, y1 - 0.02, z + 0.13, 0.17);
    for (const x of x1 - x0 > 1.3 ? [x0, m, x1] : [x0, x1]) w.box(x - 0.03, y0, z, x + 0.03, y1, z + 0.15, 'ktb');
  } else if (what === 'sheet') {
    w.surface(own(231 + i) < 0.5 ? Mat.rustCorrugated : Mat.plywood, own(231 + i) < 0.5 ? 0xffffff : 0x8a7a64, { wear: 0.9, seed: own(232 + i) }).rect(x0, y0, x1, y1, z + 0.03);
    w.surface(Mat.planks, 0x6a5c4a, { wear: 0.9 });
    for (const t of [0.24, 0.72]) w.box(x0 - 0.02, y0 + (y1 - y0) * t, z + 0.03, x1 + 0.02, y0 + (y1 - y0) * t + 0.1, z + 0.07, 'k');
  } else if (what === 'blocked') w.surface(own(233 + i) < 0.5 ? Mat.brick : Mat.concrete, own(233 + i) < 0.5 ? 0x7c6c60 : 0x7a7872, { wear: 0.6, seed: own(234 + i) }).rect(x0, y0, x1, y1, z + 0.06);
  else if (what === 'hatch') {
    const color = [0x4c5a54, 0x5a4a40, 0x45505a, 0x6a5a30][Math.floor(own(235 + i) * 4)]!;
    w.surface(Mat.chippedPaint, color, { wear: 0.9 });
    for (const [a, b] of [[x0, m - 0.01], [m + 0.01, x1]] as const) {
      w.rect(a, y0, b, y1, z + 0.04);
      w.box(a, y0 + 0.12, z + 0.04, b, y0 + 0.2, z + 0.07, 'k').box(a, y1 - 0.2, z + 0.04, b, y1 - 0.12, z + 0.07, 'k');
    }
    dark(w).box(m - 0.03, (y0 + y1) / 2 - 0.2, z + 0.05, m + 0.03, (y0 + y1) / 2 + 0.2, z + 0.09, 'k');
  } else if (what === 'slats') {
    dark(w).rect(x0, y0, x1, y1, z);
    const n = Math.max(3, Math.round((y1 - y0) / 0.24));
    for (let j = 0; j < n; j++) {
      const [y, t] = [y0 + ((y1 - y0) * j) / n, own(237 + j)];
      if (t < 0.12) continue;
      w.surface(Mat.planks, t < 0.5 ? 0x7a6a54 : 0x5c5244, { wear: 0.9, seed: t }).quad([x0, y + 0.03 * t, z + 0.05], [x1, y + 0.03 * (1 - t), z + 0.05], [x1, y + 0.17, z + 0.05], [x0, y + 0.18, z + 0.05]);
    }
  } else if (what === 'tarp') {
    dark(w).rect(x0, y0, x1, y1, z);
    w.surface(Mat.tarp, own(238 + i) < 0.5 ? 0x4c5c50 : 0x54606c, { wear: 0.9, seed: own(239 + i) });
    // It hangs from its upper edge and bellies out over the sill.
    const foot = y0 - 0.12 + 0.5 * own(240 + i);
    w.quad([x0 - 0.06, y1 - 0.35, z + 0.2], [x1 + 0.06, y1 - 0.35, z + 0.2], [x1 + 0.06, y1 + 0.06, -z * 0.1 + 0.02], [x0 - 0.06, y1 + 0.06, -z * 0.1 + 0.02]);
    w.quad([x0 - 0.02, foot + 0.1, z + 0.17], [x1 + 0.04, foot, z + 0.2], [x1 + 0.06, y1 - 0.35, z + 0.2], [x0 - 0.06, y1 - 0.35, z + 0.2]);
  } else if (what === 'mesh') {
    w.surface(Mat.glassFrosted, 0x3a3c3a, { seed: own(237), wear: 0.95 }).rect(x0, y0, x1, y1, z, [0, 0, 1, 1]);
    w.surface(Mat.grate, 0x7c8080, { wear: 0.9 }).rect(x0, y0, x1, y1, z + 0.09);
    zinc(w, 0.9);
    for (const x of [x0, m, x1]) w.box(x - 0.025, y0, z + 0.07, x + 0.025, y1, z + 0.11, 'ktb');
    w.box(x0, y1 - 0.05, z + 0.07, x1, y1, z + 0.11, 'klr').box(x0, y0, z + 0.07, x1, y0 + 0.05, z + 0.11, 'klr');
  } else {
    sash(w, f, o, z, c.rnd(3 + i + c.wall.edge * 4), what === 'night' ? 0.1 + 0.05 * own(236 + i) : 0);
    dress(w, f, o);
  }
}

/** What the people of a house put before a window. */
function dress(w: MeshWriter, { k, own, p, drafted }: Bay, { what, i, x0, x1, y0, y1 }: Part): void {
  if (what === 'awning') {
    const [a, b, out] = [x0 - 0.18, x1 + 0.18, 0.5 + 0.25 * own(241 + i)];
    const [hi, lo] = [y1 + 0.34, y1 + 0.34 - out * 0.5];
    w.surface(own(242 + i) < 0.5 ? Mat.rustCorrugated : Mat.corrugated, own(242 + i) < 0.5 ? 0xffffff : k.patchColor, { wear: 0.85, seed: own(243 + i) });
    w.quad([a, lo, out], [b, lo, out], [b, hi, 0.02], [a, hi, 0.02]).quad([b, lo - 0.02, out], [a, lo - 0.02, out], [a, hi - 0.02, 0.02], [b, hi - 0.02, 0.02]);
    steel(w, k).box(a, lo - 0.05, out - 0.03, b, lo, out, '');
    for (const x of [a + 0.05, b - 0.05]) strut(w, [x, y1 - 0.25, 0], [x, lo - 0.04, out - 0.03], 0.016);
  } else if (what === 'leaves') {
    const half = Math.min(0.55, (x1 - x0) / 2);
    w.surface(Mat.chippedPaint, [0x4c6a60, 0x7a4a3a, 0x4a5a6c, 0x8a7442][Math.floor(own(244 + i) * 4)]!, { wear: 0.8, seed: own(245 + i) });
    for (const [a, b] of [[x0 - half - 0.03, x0 - 0.03], [x1 + 0.03, x1 + half + 0.03]] as const) {
      if (a < 0.1 || b > p.w - 0.1 || drafted.openings.some((o) => o.x0 < b && o.x1 > a)) continue;
      w.box(a, y0, 0.02, b, y1, 0.055, 'k');
      for (const y of [y0 + 0.12, y1 - 0.2]) w.box(a + 0.04, y, 0.055, b - 0.04, y + 0.08, 0.075, 'k');
    }
  } else if (what === 'trough') {
    const y = y0 - 0.32;
    zinc(w, 0.9).box(x0, y, 0.04, x1, y + 0.24, 0.3, 'k').quad([x0 + 0.02, y + 0.2, 0.28], [x1 - 0.02, y + 0.2, 0.28], [x1 - 0.02, y + 0.2, 0.04], [x0 + 0.02, y + 0.2, 0.04]);
    steel(w, k);
    for (const x of [x0 + 0.15, x1 - 0.15]) strut(w, [x, y - 0.25, 0], [x, y - 0.03, 0.26], 0.014);
    w.stream('detail');
    const n = Math.max(2, Math.round((x1 - x0) / 0.42));
    for (let j = 0; j < n; j++) w.prop((['fern', 'calathea', 'anthurium_small'] as const)[Math.floor(own(246 + i * 5 + j) * 3)]!, x0 + ((x1 - x0) * (j + 0.5)) / n, y + 0.17, 0.18, { seed: own(250 + j), yaw: 6.28 * own(251 + j), scale: 0.6 + 0.25 * own(252 + j) });
    w.stream('core');
  }
}

/** Steel sash: frame, glazing bars, dirty glass, panes that were boarded up. */
function sash(w: MeshWriter, f: Bay, { x0, y0, x1, y1 }: Rect, z: number, seed: number, glow: number): void {
  const { own, shop } = f;
  const cols = Math.max(2, Math.round((x1 - x0) / 0.62));
  const rows = Math.max(1, Math.round((y1 - y0) / 0.62));
  const X = (i: number) => x0 + ((x1 - x0) * i) / cols;
  const Y = (i: number) => y0 + ((y1 - y0) * i) / rows;
  w.surface(own(170) < 0.75 && !shop.low ? Mat.glassFrosted : Mat.window, glow ? (own(169) < 0.4 ? MERCURY : 0xffb868) : 0x3a3c3a, { seed, wear: 0.95, glow }).rect(x0, y0, x1, y1, z, [0, 0, 1, 1]);
  dark(w);
  for (let i = 0; i <= cols; i++) {
    const t = i % 3 ? 0.014 : 0.028;
    const x = Math.min(x1 - t, Math.max(x0 + t, X(i)));
    w.box(x - t, y0, z, x + t, y1, z + 0.03, 'ktb');
  }
  for (let i = 0; i <= rows; i++) {
    const y = Math.min(y1 - 0.016, Math.max(y0 + 0.016, Y(i)));
    w.box(x0, y - 0.016, z, x1, y + 0.016, z + 0.028, 'klr');
  }
  for (let i = 0; i < 3; i++) {
    if (own(171 + i) > 0.55) continue;
    const [a, b] = [Math.floor(own(175 + i) * cols), Math.floor(own(178 + i) * rows)];
    w.surface(i ? Mat.galvanised : Mat.plywood, i ? 0x7a7c7a : 0x8a7a64, { wear: 0.9 }).rect(X(a) + 0.02, Y(b) + 0.02, X(a + 1) - 0.02, Y(b + 1) - 0.02, z + 0.012);
  }
}

