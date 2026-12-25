import { Mat, type MeshWriter, signSlot } from '../../../../engine';
import { hash } from '../../../../model';
import type { WallCtx } from '../../context';
import { downlight, face, LED, tubeLight, tuft, wallSign } from '../common';
import { eachMullion, type Facade, glazing, modules, shaft, trim } from './facade';
import { tower } from './form';
import { dark, frame, led, stone } from './look';
import { type Panel, panelAt, rail, skin, sweep } from './outline';

const WHITE = 0xe8f4ff;
const WARM = 0xffd9a8;
const LEAF = 0x4f9a62;

/** Round column standing on the rail at depth z, at the right end of the panel. */
function cornerColumn(w: MeshWriter, f: Facade, z: number, h: number): void {
  if (f.p.right.kind === 'straight') return;
  const pts = rail(f.p, z);
  const q = pts[pts.length - 1]!;
  stone(w, f.k).cylinder(q.x, 0, q.z, h, 0.2, 0.2, 10, 'none');
}

/** Street level: tall bright glazing, a portal where people can walk in, columns under the overhang. */
export function lobby(w: MeshWriter, f: Facade): void {
  const { c, k, t, x0, x1 } = f;
  const e = c.wall.edge;
  const tall = t.floors >= 5;
  glazing(w, f, 0, c.h, 0.66, 3.36, 0.16);
  stone(w, k);
  trim(w, f, [[0, 0], [0, 0.1], [0.2, 0.1], [0.2, 0]]);
  if (!tall) {
    frame(w, k);
    trim(w, f, [[2.85, 0], [2.85, 0.24], [c.h, 0.24], [c.h, 0]]);
    led(w, k.neon);
    trim(w, f, [[2.8, 0.14], [2.8, 0.22], [2.87, 0.26]]);
    w.emit(c.w / 2, 2.6, 0.7, k.neon, 1.6);
  }
  const n = modules(x0, x1);
  const step = (x1 - x0) / n;
  const doorAt = c.door ? Math.floor(n / 2) : -1;
  frame(w, k);
  eachMullion(f, null, (x) => w.box(x - 0.05, 0.2, 0, x + 0.05, c.h, 0.16, 'ktb'));
  if (t.inset > 0.3) cornerColumn(w, f, 0.36, c.h);
  face(w, x0, 0.3, x1, 2.7, 0.2, WARM, 0.22, 0.6, { shadow: 0.6 });
  if (doorAt < 0) return;
  const x = x0 + step * (doorAt + 0.5);
  portal(w, f, x, Math.min(step, 1.9) / 2);
  if (n >= 3 && c.frnd(e, 5) < 0.6) {
    const side = c.frnd(e, 6) < 0.5 ? x0 + step * 0.5 : x1 - step * 0.5;
    if (Math.abs(side - x) > 1.2) wallSign(w, 'icon', c.crnd(7), side, 1.1, 0.9, 0.9, k.neon, 0.36, 0.04);
  }
}

function portal(w: MeshWriter, f: Facade, x: number, half: number): void {
  const { k, t } = f;
  const reach = t.inset > 0.3 ? 0.5 : 0.95;
  stone(w, k);
  for (const s of [-1, 1]) w.box(x + s * half - 0.11, 0, 0, x + s * half + 0.11, 2.62, 0.34, 'kb');
  w.surface(Mat.glass, WARM, { glow: 0.3, seed: f.c.rnd(8) }).rect(x - half, 0.02, x + half, 2.4, 0.12, [0, 0.7, 1.5, 3.3]);
  dark(w).box(x - 0.03, 0, 0.12, x + 0.03, 2.4, 0.17, 'kb');
  frame(w, k).box(x - half - 0.2, 2.42, 0, x + half + 0.2, 2.62, reach);
  led(w, k.neon, 0.4).box(x - half - 0.12, 2.38, reach - 0.12, x + half + 0.12, 2.43, reach - 0.04, 't');
  downlight(w, x, 2.36, reach - 0.1, LED, 420, 1.15, { w: 0.5, shadow: 1 });
  // A clean mat and two clipped bushes say somebody is paid to look after this.
  w.stream('detail').surface(Mat.fabric, 0x23262b);
  w.quad([x - half + 0.15, 0.02, 1.2], [x + half - 0.15, 0.02, 1.2], [x + half - 0.15, 0.02, 0.2], [x - half + 0.15, 0.02, 0.2]);
  for (const s of [-1, 1]) {
    const px = x + s * (half + 0.5);
    if (px < f.x0 + 0.1 || px > f.x1 - 0.1) continue;
    w.stream('detail');
    stone(w, k).cylinder(px, 0, 0.45, 0.5, 0.2, 0.28, 8, 'none');
    tuft(w, px, 0.42, 0.45, 0.8, LEAF, f.c.rnd(40 + s), 3);
  }
  w.stream('core').anchor('door', x, 0, reach + 0.3);
}

/** Upper half of a double-height lobby. */
export function gallery(w: MeshWriter, f: Facade): void {
  const { c, k, t } = f;
  glazing(w, f, 0, c.h, 0.66, 3.36, 0.12);
  frame(w, k);
  eachMullion(f, null, (x) => w.box(x - 0.05, 0, 0, x + 0.05, c.h, 0.16, 'ktb'));
  dark(w);
  trim(w, f, [[c.h - 0.4, 0], [c.h - 0.4, 0.08], [c.h, 0.08]]);
  if (t.inset > 0.3) cornerColumn(w, f, 0.36, c.h);
  w.emit(c.w / 2, 1.6, 0.6, WARM, 2);
}

/** Recessed garden storey: hedge on the terrace, glowing glass, a ring of light under the next floor. */
export function sky(w: MeshWriter, f: Facade): void {
  const { c, k, p } = f;
  const { town, cell, level } = c;
  glazing(w, f, 0, c.h, 0.66, 3.36, 0.12);
  frame(w, k);
  eachMullion(f, null, (x) => w.box(x - 0.04, 0, 0, x + 0.04, c.h, 0.1, 'ktb'));
  w.emit(c.w / 2, 1.5, 0.5, WARM, 2);

  // The terrace follows the wider floors below and above, not our own wall.
  const next = town.neighbor(cell, c.wall.edge);
  const base = c.wall.y0;
  const own = (q: Panel, draw: () => void) => {
    w.push().frame(q.lx, base, q.lz, q.rx, q.rz);
    draw();
    w.pop();
  };
  if (!town.has(next, level + 1)) {
    const upper = panelAt(town, cell, level + 1, c.wall.edge);
    own(upper, () => {
      led(w, k.neon, 0.4);
      sweep(w, upper, [[c.h - 0.05, -0.3], [c.h - 0.05, -0.12]]);
      tubeLight(w, [0, c.h - 0.06, -0.2], [upper.w, c.h - 0.06, -0.2], k.neon, 0.4, 0.12);
    });
  }
  if (town.has(next, level - 1)) return;
  const lower = panelAt(town, cell, level - 1, c.wall.edge);
  own(lower, () => {
    stone(w, k);
    const depth = (x: number) => {
      // Clear width of the terrace at x: how far our wall lies behind the lower one.
      const at = (s: number) => {
        const wx = p.lx + p.rx * s;
        const wz = p.lz + p.rz * s;
        return -((wx - lower.lx) * -lower.rz + (wz - lower.lz) * lower.rx);
      };
      const s = Math.max(0, Math.min(1, x / lower.w));
      return at(0) * (1 - s) + at(p.w) * s;
    };
    sweep(w, lower, [[0, -0.06], [0.42, -0.06], [0.42, -0.4]]);
    if (lower.right.cut) {
      const pts = rail(lower, -0.3);
      const q = pts[pts.length - 1]!;
      w.cylinder(q.x, 0, q.z, c.h, 0.16, 0.16, 8, 'none');
    }
    const n = Math.round((lower.w - 0.4) / 0.62);
    for (let i = 0; i < n; i++) {
      const x = 0.2 + ((lower.w - 0.4) * (i + 0.5)) / n;
      if (depth(x) < 0.34) continue;
      const s = c.rnd(60 + i + c.wall.edge * 11);
      tuft(w, x, 0.36, -0.24, s > 0.8 ? 1.7 : 0.7 + s * 0.35, s > 0.8 ? 0x6fb06a : LEAF, s, s > 0.8 ? 3 : 2);
    }
  });
}

/** How far the verticals of a cell shoot past the roof. Neighbours differ, so wide towers get a stepped crown. */
function crownRise(c: Pick<WallCtx, 'town' | 'level' | 'isReserved'>, cell: number, floors: number): number {
  if (c.isReserved(cell, c.level) || tower(c.town, cell, c.level).zone !== 'crown') return 0;
  const step = [0.6, 1, 1.65][Math.floor(hash(cell, 70, 77) * 3)]!;
  return (floors >= 18 ? 5.6 : floors >= 14 ? 4.4 : floors >= 9 ? 3.2 : floors >= 5 ? 1.7 : 0) * step;
}

/** Top floor. Facade verticals run on into an open frame closed by a ring of light. */
export function crown(w: MeshWriter, f: Facade): void {
  const { c, k, t, x0, x1 } = f;
  const { h } = c;
  const rise = crownRise(c, c.cell, t.floors);
  shaft(w, f, rise);
  parapet(w, f);
  if (rise) {
    frame(w, k);
    const y = h + rise;
    const level = (cell: number) => crownRise(c, cell, t.floors) === rise;
    const caps = { left: !level(f.p.left.cell), right: !level(f.p.right.cell) };
    const trim = (w: MeshWriter, f: Facade, profile: readonly (readonly [number, number])[]) => sweep(w, f.p, profile, caps);
    trim(w, f, [[y - 0.16, -0.2], [y - 0.16, 0.34], [y + 0.16, 0.34], [y + 0.16, -0.2], [y - 0.16, -0.2]]);
    led(w, k.neon, 0.42);
    trim(w, f, [[y - 0.05, 0.35], [y + 0.05, 0.35]]);
    trim(w, f, [[y - 0.17, -0.02], [y - 0.17, 0.12]]);
    tubeLight(w, [0, y, 0.4], [c.w, y, 0.4], k.neon, 0.42, 0.1);
    if (t.floors >= 14) {
      frame(w, k);
      const m = h + rise * 0.5;
      trim(w, f, [[m - 0.08, -0.12], [m - 0.08, 0.2], [m + 0.08, 0.2], [m + 0.08, -0.12], [m - 0.08, -0.12]]);
    }
  }
  if (t.floors >= 4 && x1 - x0 > 2.4 && c.opposite > 7 && c.crnd(12) < 0.55 && signEdge(f)) logo(w, f, (x0 + x1) / 2, 0.75, 2.1);
}

/** At most one wall of a cell carries the company's mark. */
function signEdge(f: Facade): boolean {
  const { town, cell, level, wall, frnd } = f.c;
  return [0, 1, 2, 3].every((k) => k === wall.edge || town.has(town.neighbor(cell, k), level) || frnd(k, 13) < frnd(wall.edge, 13));
}

/** Company mark: back plate, glowing sign, halo on the glass. */
function logo(w: MeshWriter, f: Facade, x: number, y: number, size: number): void {
  const { c, k } = f;
  const slot = signSlot('icon', c.crnd(9));
  dark(w).box(x - size / 2 - 0.1, y - 0.1, 0, x + size / 2 + 0.1, y + size + 0.1, 0.36);
  w.surface(Mat.sign, k.neon, { glow: 0.5, seed: c.crnd(9) }).rect(x - size / 2, y, x + size / 2, y + size, 0.37, [...slot.uv]);
  face(w, x - size / 2, y, x + size / 2, y + size, 0.4, k.neon, 0.5, 0.35);
}

function parapet(w: MeshWriter, f: Facade): void {
  const { c, k } = f;
  const { h } = c;
  frame(w, k);
  trim(w, f, [[h - 0.12, 0], [h - 0.12, 0.12], [h + 0.62, 0.12], [h + 0.68, 0.06], [h + 0.68, -0.1], [h, -0.1]]);
  if (f.t.floors < 5 || c.isReserved(c.cell, c.level)) {
    led(w, k.neon);
    trim(w, f, [[h + 0.42, 0.13], [h + 0.5, 0.13]]);
    w.emit(c.w / 2, h + 0.4, 0.6, k.neon, 1.6);
  }
}

/** A single storey: glass box under a thin floating roof. */
export function pavilion(w: MeshWriter, f: Facade): void {
  const { c, k, x0, x1 } = f;
  const { h } = c;
  const top = 2.95;
  glazing(w, f, 0, top, 0.66, 3.3, 0.18);
  stone(w, k);
  trim(w, f, [[0, 0], [0, 0.1], [0.16, 0.1], [0.16, 0]]);
  dark(w);
  skin(w, f.p, top, h - 0.3);
  frame(w, k);
  eachMullion(f, null, (x) => w.box(x - 0.045, 0.16, 0, x + 0.045, top, 0.2, 'ktb'));
  const out = Math.min(0.62, c.opposite * 0.15);
  frame(w, k);
  trim(w, f, [[h - 0.32, 0], [h - 0.2, out], [h - 0.06, out], [h + 0.02, out - 0.1], [h + 0.02, -0.2]]);
  led(w, k.neon, 0.38);
  trim(w, f, [[h - 0.3, out * 0.45], [h - 0.255, out * 0.45 + 0.12]]);
  tubeLight(w, [0, h - 0.27, out * 0.45 + 0.1], [c.w, h - 0.27, out * 0.45 + 0.1], k.neon, 0.38, 0.1);
  w.emit(c.w / 2, 1.5, 0.6, WHITE, 2.6);
  if (c.door) {
    const n = modules(x0, x1);
    portal(w, f, x0 + ((x1 - x0) * (Math.floor(n / 2) + 0.5)) / n, Math.min((x1 - x0) / n, 1.9) / 2);
  }
}

/** Window-cleaning cradle hanging from the roof of a tall tower. Cables run over every floor in between. */
export function cradle(w: MeshWriter, f: Facade): void {
  const { c, t, k, x0, x1 } = f;
  const e = c.wall.edge;
  if (t.floors < 8 || c.frnd(e, 15) > 0.16 || c.opposite < 6 || x1 - x0 < 2.6) return;
  const at = 3 + Math.floor(c.frnd(e, 16) * (t.floors - 6));
  if (t.under < at || tower(c.town, c.cell, c.level).inset > 0.5) return;
  const x = x0 + (x1 - x0) * 0.5;
  const z = 0.72;
  w.stream('detail').surface(Mat.darkMetal, 0x16191c);
  for (const s of [-0.95, 0.95]) w.box(x + s - 0.02, t.under === at ? 1 : 0, z - 0.02, x + s + 0.02, c.h, z + 0.02, 'tb');
  if (t.above === 0) for (const s of [-0.95, 0.95]) w.box(x + s - 0.06, c.h - 0.1, -0.1, x + s + 0.06, c.h + 0.04, z + 0.08);
  if (t.under !== at) return;
  w.surface(Mat.hazard, 0xffc21e, { wear: 0.2 }).box(x - 1.1, 0.1, z - 0.3, x + 1.1, 0.32, z + 0.3, '');
  w.surface(Mat.metal, k.stone).box(x - 1.1, 0.95, z + 0.26, x + 1.1, 1.02, z + 0.32, '').box(x - 1.1, 0.95, z - 0.32, x + 1.1, 1.02, z - 0.26, '');
  for (const s of [-1.07, 0, 1.07]) w.box(x + s - 0.03, 0.3, z + 0.27, x + s + 0.03, 0.96, z + 0.32, 'tb');
  w.surface(Mat.neon, WHITE, { glow: 0.45 }).box(x - 0.5, 1.04, z - 0.32, x + 0.5, 1.1, z - 0.24, '');
  tubeLight(w, [x - 0.5, 1.12, z - 0.28], [x + 0.5, 1.12, z - 0.28], WHITE, 0.45, 0.08);
}
