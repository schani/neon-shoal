import { Mat, type MeshWriter, signSlot } from '../../../../engine';
import type { WallCtx } from '../../context';
import { acUnit, awning, band, bars, bladeSign, cable, doorUnit, downlight, face, FLUORESCENT, type Hole, holedWall, louvre, mixColor, pane, railing, riser, screen, shade, sheet, shutter, streetClutter, strip, tray, tubeLight, tuft, TUNGSTEN, wallSign, windowUnit } from '../common';
import { cagedBalcony, fireEscape, glazedBay } from './balconies';
import { CLOTHES, finish, signColor } from './look';

/** What a facade does on every floor. */
type Kit = 'punched' | 'caged' | 'glazed' | 'gallery';

export function stacksWall(w: MeshWriter, c: WallCtx): void {
  const { mat, color } = finish(c);
  if (c.level === 1 && c.door) street(w, c);
  else if (c.level === 1) plinth(w, c);
  else upper(w, c);

  // Storey line, corner piers and services that run over all floors.
  const e = c.wall.edge;
  w.stream('core').surface(Mat.concrete, c.swatch.trim, { wear: 0.6 });
  if (!(c.level === 1 && c.door)) band(w, c, c.h - 0.22, c.h, 0.1, 0.03);
  w.surface(mat, shade(color, -0.12), { wear: 0.7 });
  if (c.wall.left === 'convex') w.box(-0.06, 0, 0, 0.3, c.h - 0.2, 0.06, 'ktb');
  if (c.wall.right === 'convex') w.box(c.w - 0.3, 0, 0, c.w + 0.06, c.h - 0.2, 0.06, 'ktb');
  // Now and then a stack wears its corners in neon.
  if (c.wall.left === 'convex' && c.level > 1 && c.under + c.above > 2 && c.crnd(15) < 0.24) {
    w.surface(Mat.neon, signColor(c, c.crnd(16)), { glow: 0.42 }).cylinder(-0.1 * c.ml, 0.15, 0.1, c.h - 0.15, 0.05, 0.05, 5, 'none');
    tubeLight(w, [-0.1 * c.ml, 0.15, 0.1], [-0.1 * c.ml, c.h - 0.15, 0.1], signColor(c, c.crnd(16)), 0.42, 0.1);
  }
  if (c.wall.left === 'concave') riser(w, 0.2, 0.16, 0, c.h, 0.08, 0x59615f);
  if (c.wall.right !== 'convex' && c.frnd(e, 3) < 0.6) {
    riser(w, c.w - 0.18, 0.13, 0, c.h, 0.06, 0x6f5a4c);
    if (c.frnd(e, 4) < 0.5) riser(w, c.w - 0.38, 0.14, 0, c.h, 0.09, 0x8a9290);
  }
}

/** Cable bundles and conduits clipped along the storey line, from house to house. */
function conduits(w: MeshWriter, c: WallCtx): void {
  const r = c.crnd(14);
  if (r > 0.7) return;
  w.stream('detail').surface(Mat.plastic, 0x1d2123);
  const y = c.h - 0.42;
  cable(w, [0, y, 0.12], [c.w, y, 0.12], 0.07 + r * 0.12, 0.035, 4);
  if (r < 0.35) cable(w, [0, y - 0.1, 0.1], [c.w, y - 0.08, 0.1], 0.16, 0.03, 4);
  w.surface(Mat.panel, 0x6f7a78, { wear: 0.7 }).box(c.w * 0.5 - 0.16, y - 0.42, 0, c.w * 0.5 + 0.16, y - 0.02, 0.16);
}

/** Preferred kit of the facade; single floors may have to fall back to plain windows. */
function facadeKit(c: WallCtx): Kit {
  const r = c.frnd(c.wall.edge, 2);
  return r < 0.3 ? 'caged' : r < 0.52 ? 'glazed' : r < 0.7 ? 'gallery' : 'punched';
}

const kitOf = (c: WallCtx): Kit => (c.opposite < 6 || c.rise > 0 ? 'punched' : facadeKit(c));

/** How far each kit stands out from the wall. */
const REACH: Record<Kit, number> = { punched: 0, caged: 0.95, glazed: 0.85, gallery: 1.05 };

function upper(w: MeshWriter, c: WallCtx): void {
  const { mat, color } = finish(c);
  const e = c.wall.edge;
  const kit = kitOf(c);
  const n = Math.max(1, Math.round(c.w / 2.6));
  const bay = c.w / n;
  if (c.above === 0 && c.under >= 1 && c.rise === 0 && c.crnd(12) < 0.34) {
    penthouse(w, c);
    return;
  }
  if (kit === 'gallery' && !c.door) {
    gallery(w, c);
    signs(w, c);
    return;
  }
  const doorAt = c.door ? Math.floor(c.frnd(e, 6) * n) : -1;
  const low = c.rise + 0.15;
  const holes = Array.from({ length: n }, (_, i): Hole => {
    const m = bay * (i + 0.5);
    if (i === doorAt) return { x0: m - 0.48, x1: m + 0.48, y0: 0.02, y1: 2.15 };
    if (kit === 'caged') return { x0: m - 0.7, x1: m + 0.7, y0: 0.12, y1: 2.3 };
    if (kit === 'glazed') return { x0: m - bay / 2 + 0.28, x1: m + bay / 2 - 0.28, y0: 0.9, y1: 2.3 };
    const wide = c.frnd(e, 20 + i) < 0.4 ? 0.85 : 0.6;
    const y0 = Math.max(0.95, low);
    return { x0: m - wide, x1: m + wide, y0, y1: Math.max(2.35, y0 + 0.7) };
  });
  const glazed = (i: number) => kit === 'glazed' && i !== doorAt;

  w.surface(mat, color, { wear: 0.55 });
  holedWall(w, 0, 0, c.w, c.h, holes.filter((_, i) => !glazed(i)), 0.2);
  const accent = [c.swatch.trim, shade(c.swatch.wall, 0.22), 0x5f8a86, 0x9a5b45, 0x8d9196][Math.floor(c.frnd(e, 7) * 5)]!;
  holes.forEach((h, i) => {
    const seed = c.rnd(30 + i + e * 7);
    if (i === doorAt) doorUnit(w, h, accent, 0xffc890);
    else if (kit === 'glazed') {
      glazedBay(w, c, h, accent, seed);
      if (c.rnd(230 + i + e * 5) < 0.35) acUnit(w, (h.x0 + h.x1) / 2, 0.42, 0.79);
    } else if (kit === 'caged') {
      windowUnit(w, h, seed, { frame: 0x6d7476, deep: 0.2, power: 1 });
      cagedBalcony(w, c, h, accent, 100 + i * 50 + e * 7);
    } else {
      windowUnit(w, h, seed, { frame: 0x646b6d, sill: c.swatch.trim, deep: 0.2 });
      punchedExtras(w, c, h, i, low);
    }
  });

  const free = kit === 'punched' && !c.door && c.rise === 0;
  if (free && c.opposite >= 6 && c.grounded && c.frnd(e, 8) < 0.3 && c.w > 4) fireEscape(w, c, c.w / 2 - 1.5, c.w / 2 + 1.5);
  if (c.opposite <= 9) alley(w, c);
  if (kit === 'punched' && (c.level === 2 || c.opposite <= 9)) conduits(w, c);
  if (c.wall.right !== 'concave' && c.frnd(e, 9) < 0.16 && c.under > 0 && c.opposite > 4) {
    // Kitchen exhaust climbing the wall.
    w.stream('detail').surface(Mat.metal, 0x8d9597, { wear: 0.7 }).box(c.w - 0.95, 0, 0.08, c.w - 0.45, c.h, 0.5, 'ktb');
    w.box(c.w - 1, 1.5, 0.05, c.w - 0.4, 1.6, 0.55, 'k');
    if (c.above === 0) w.box(c.w - 0.95, c.h, -0.5, c.w - 0.45, c.h + 1.3, 0.5, 'b').anchor('steam', c.w - 0.7, c.h + 1.4, 0, 0.7, 0xdfe6ea);
  }
  signs(w, c);
}

function punchedExtras(w: MeshWriter, c: WallCtx, h: Hole, i: number, low: number): void {
  const s = 200 + i * 9 + c.wall.edge * 40;
  const r = c.rnd(s);
  const m = (h.x0 + h.x1) / 2;
  if (r < 0.42) {
    const y = h.y0 - 0.78;
    if (y > low - 0.1 && y > 0.05) {
      acUnit(w, m + (c.rnd(s + 1) - 0.5) * 0.4, y, 0);
      w.stream('detail').surface(Mat.concrete, shade(c.swatch.wall, -0.4), { wear: 1 }).rect(m - 0.12, 0, m + 0.2, y - 0.08, 0.012);
    }
  } else if (r < 0.62) {
    w.stream('detail').surface(Mat.metal, 0x7d8486, { wear: 0.8 });
    bars(w, h.x0 - 0.03, h.x1 + 0.03, h.y0 - 0.02, h.y1, 0.26, 0.26, 0.05);
    w.box(h.x0 - 0.06, h.y0 - 0.06, 0, h.x1 + 0.06, h.y0, 0.29).box(h.x0 - 0.06, h.y1, 0, h.x1 + 0.06, h.y1 + 0.05, 0.29);
  }
  if (c.rnd(s + 3) < 0.4) {
    const hood = c.rnd(s + 4) < 0.5;
    w.stream('core').surface(hood ? Mat.corrugated : Mat.fabric, hood ? 0x6d7a78 : mixColor(c.swatch.neon, 0x60605a, 0.55), { wear: 0.8 });
    w.quad([h.x0 - 0.15, h.y1 + 0.02, 0.5], [h.x1 + 0.15, h.y1 + 0.02, 0.5], [h.x1 + 0.15, h.y1 + 0.3, 0], [h.x0 - 0.15, h.y1 + 0.3, 0]);
    w.quad([h.x0 - 0.15, h.y1 + 0.27, 0], [h.x1 + 0.15, h.y1 + 0.27, 0], [h.x1 + 0.15, h.y1 - 0.01, 0.5], [h.x0 - 0.15, h.y1 - 0.01, 0.5]);
  }
}

/** Top floor set back behind a terrace, under a deep roof slab. */
function penthouse(w: MeshWriter, c: WallCtx): void {
  const { color } = finish(c);
  const e = c.wall.edge;
  const d = 0.95;
  const x0 = c.wall.left === 'convex' ? c.ml * d : 0;
  const x1 = c.w - (c.wall.right === 'convex' ? c.mr * d : 0);
  const accent = shade(c.swatch.wall, 0.18);
  w.surface(Mat.paving, 0x6d6a64).quad([0, 0.01, 0], [c.w, 0.01, 0], [x1, 0.01, -d], [x0, 0.01, -d]);
  w.surface(Mat.concrete, c.swatch.trim).quad([x0, c.h - 0.22, -d], [x1, c.h - 0.22, -d], [c.w, c.h - 0.22, 0], [0, c.h - 0.22, 0]);
  const n = Math.max(1, Math.round((x1 - x0) / 1.7));
  const bay = (x1 - x0) / n;
  const holes = Array.from({ length: n }, (_, i): Hole => ({ x0: x0 + bay * i + 0.12, x1: x0 + bay * (i + 1) - 0.12, y0: 0.12, y1: 2.45 }));
  w.surface(Mat.stucco, accent, { wear: 0.5 });
  holedWall(w, x0, 0, x1, c.h - 0.22, holes, 0.12, -d);
  if (c.wall.left !== 'convex') w.quad([0, 0, 0], [0, 0, -d], [0, c.h - 0.22, -d], [0, c.h - 0.22, 0]);
  if (c.wall.right !== 'convex') w.quad([c.w, 0, -d], [c.w, 0, 0], [c.w, c.h - 0.22, 0], [c.w, c.h - 0.22, -d]);
  holes.forEach((h, i) => windowUnit(w, h, c.rnd(700 + i + e * 7), { frame: 0x3f474a, deep: 0.12, power: 1.1 }, -d));
  w.surface(Mat.concrete, shade(color, -0.1), { wear: 0.6 });
  for (const x of [c.w * 0.02, c.w * 0.98]) w.box(x - 0.13, 0, -0.26, x + 0.13, c.h - 0.2, 0, 'tb');
  railing(w, 0.2, c.w - 0.2, 0, -0.08, 0x5c6568, 1, 3);
  for (let i = 0; i < 3; i++) if (c.rnd(710 + i + e) < 0.6) tuft(w, c.w * (0.2 + 0.3 * i), 0, -0.4, 0.8 + c.rnd(720 + i) * 0.5, 0x5f8f4a, c.rnd(730 + i), 3);
  strip(w, x0 + 0.3, 2.75, x1 - 0.3, 2.82, -d + 0.02, 0xffc890, 1.6, 0.36);
}

/** Open access deck: parapet, doors and windows along it, tube light under the next floor. */
function gallery(w: MeshWriter, c: WallCtx): void {
  const { mat, color } = finish(c);
  const e = c.wall.edge;
  const inset = (kind: string) => (kind === 'convex' ? 0 : kind === 'concave' ? 1.15 : 0.04);
  const x0 = inset(c.wall.left);
  const x1 = c.w - inset(c.wall.right);
  const holes: Hole[] = [
    { x0: c.w * 0.25 - 0.45, x1: c.w * 0.25 + 0.45, y0: 0.02, y1: 2.15 },
    { x0: c.w * 0.62 - 0.75, x1: c.w * 0.62 + 0.75, y0: 0.95, y1: 2.2 },
  ];
  w.surface(mat, shade(color, 0.1), { wear: 0.5 });
  holedWall(w, 0, 0, c.w, c.h, holes, 0.14);
  w.surface(Mat.panel, [0x4f7f86, 0x9a4a3c, 0x7a8a52, 0xb08a3c][Math.floor(c.rnd(50 + e) * 4)]!, { wear: 0.6 }).rect(holes[0]!.x0, 0.02, holes[0]!.x1, 2.15, -0.14);
  windowUnit(w, holes[1]!, c.rnd(51 + e), { frame: 0x6d7476, deep: 0.14 });
  w.stream('core').surface(Mat.concrete, c.swatch.trim, { wear: 0.6 });
  tray(w, x0, x1, 0.08, 1.05, 0.95, mat, color);
  if (c.rnd(53 + e) < 0.5) acUnit(w, c.w * 0.44, 2.25, 0);
  strip(w, c.w * 0.3, 2.98, c.w * 0.7, 3.06, 0.5, 0xdff4ff, 1.6, 0.42);
  if (c.rnd(52 + e) < 0.55) {
    w.stream('detail');
    for (let i = 0, x = x0 + 0.5; x < x1 - 0.6; i++, x += 0.8) {
      if (c.rnd(60 + i + e) < 0.35) continue;
      w.surface(Mat.fabric, CLOTHES[Math.floor(c.rnd(70 + i + e) * CLOTHES.length)]!);
      sheet(w, x, 0.45, x + 0.6, 1.06, 1.08, 0.03);
    }
  }
}

/** Cables and washing lines to the building across. */
function alley(w: MeshWriter, c: WallCtx): void {
  const e = c.wall.edge;
  const r = c.rnd(90 + e);
  const far = c.opposite + 0.7;
  const x = c.w * (0.25 + 0.5 * c.rnd(91 + e));
  if (c.level < 5 && c.level > 1 && c.wall.outBelow === 0 && c.opposite >= 4.5 && c.rnd(96 + e) < 0.16) hangingSign(w, c, x, far);
  else if (r < 0.34) {
    w.stream('detail').surface(Mat.plastic, 0x15181a);
    for (let i = 0; i < 2; i++) cable(w, [x + i * 0.5, 2.7 - i * 0.3, 0], [x + (c.rnd(92 + i) - 0.5) * 2.5, 2.4 + c.rnd(94 + i) * 0.8, far], 0.35 + i * 0.2, 0.035);
  } else if (r < 0.6 && c.level < 7) {
    w.stream('detail').surface(Mat.plastic, 0xc8c4b8);
    const y = 2.5;
    w.tube([[x, y, 0], [x, y - 0.12, far / 2], [x, y, far]], 0.025, 3);
    w.push().translate(x, y - 0.1, 0).rotate('y', -Math.PI / 2);
    for (let i = 0, z = 0.8; z < far - 1; i++, z += 0.75) {
      if (c.rnd(110 + i) < 0.3) continue;
      w.surface(Mat.fabric, CLOTHES[Math.floor(c.rnd(130 + i) * CLOTHES.length)]!);
      sheet(w, z, -0.55 - c.rnd(150 + i) * 0.4, z + 0.55, 0, 0, 0.05);
    }
    w.pop();
  }
}

/** Lit board on a wire over the middle of the lane, readable from both ends. */
function hangingSign(w: MeshWriter, c: WallCtx, x: number, far: number): void {
  const e = c.wall.edge;
  const seed = c.frnd(e, 320 + c.level);
  const slot = signSlot('wide', seed);
  const width = Math.min(3, far - 2);
  const h = width / slot.aspect;
  const y = 2;
  w.stream('detail').surface(Mat.plastic, 0x15181a);
  for (const dy of [0.25, h + 0.35]) w.tube([[x, y - h + dy, 0], [x, y - h + dy, far]], 0.03, 3);
  w.push().translate(x, y - h, far / 2).rotate('y', -Math.PI / 2);
  w.stream('core').surface(Mat.darkMetal, 0x1c1f22).box(-width / 2 - 0.06, -0.06, -0.08, width / 2 + 0.06, h + 0.06, 0.08, '');
  const color = signColor(c, c.frnd(e, 330 + c.level));
  w.surface(Mat.sign, color, { glow: 0.42, seed }).rect(-width / 2, 0, width / 2, h, 0.09, [...slot.uv]);
  face(w, -width / 2, 0, width / 2, h, 0.12, color, 0.42, 0.4);
  w.rotate('y', Math.PI).rect(-width / 2, 0, width / 2, h, 0.09, [...slot.uv]);
  face(w, -width / 2, 0, width / 2, h, 0.12, color, 0.42, 0.4);
  w.pop();
}

/** Blade signs stacked up the corner, each spanning whole floors, and the odd wall-sized advert. */
function signs(w: MeshWriter, c: WallCtx): void {
  const e = c.wall.edge;
  if (c.opposite < 4.5 || c.rise > 0) return;
  const overStreet = c.town.has(c.wall.outCell, 0) || c.opposite < 24;
  const left = c.wall.left !== 'concave' && (c.wall.right === 'concave' || c.frnd(e, 300) < 0.5);
  if (!left && c.wall.right === 'concave') return;
  const x = left ? 0.32 : c.w - 0.32;
  // Floors 2-3, 4-5 and 6-8 each hold at most one sign.
  const slot = c.level === 2 ? 0 : c.level === 4 ? 1 : c.level === 6 ? 2 : -1;
  if (slot >= 0 && c.grounded && c.frnd(e, 301 + slot) < (overStreet ? 0.62 : 0.24) - slot * 0.12) {
    const floors = Math.min(c.above + 1, slot === 2 ? 3 : 2);
    const height = floors * c.h - 0.7;
    bladeSign(w, c.frnd(e, 305 + slot), x, 0.25, height, Math.min(overStreet ? 1.75 : 1.4, c.opposite * 0.22), signColor(c, c.frnd(e, 309 + slot)), 0.42, REACH[facadeKit(c)]);
  } else if (c.level === 3 && c.above > 0 && c.opposite > 9 && c.frnd(e, 313) < 0.07 && c.w > 4.4 && kitOf(c) === 'punched') {
    screen(w, 0.6, 0.4, c.w - 0.6, c.h + 2.6, 0.05, c.frnd(e, 314), signColor(c, c.frnd(e, 315)), 0.36);
  }
}

/** Street level: shops, shutters and stairwell doors under a canopy, or a service alley. */
function street(w: MeshWriter, c: WallCtx): void {
  const { mat, color } = finish(c);
  const e = c.wall.edge;
  const narrow = c.opposite < 6;
  const n = Math.max(1, Math.round(c.w / 2.5));
  const bay = c.w / n;
  const entry = Math.floor(c.frnd(e, 400) * n);
  const shops = Array.from({ length: n }, (_, i) => i !== entry && c.frnd(e, 401 + i) < (narrow ? 0.25 : 0.8));
  if (n === 1 && !narrow) shops[0] = c.frnd(e, 401) < 0.5;
  const holes = Array.from({ length: n }, (_, i): Hole | null => {
    const m = bay * (i + 0.5);
    if (shops[i]) return { x0: m - bay / 2 + 0.22, x1: m + bay / 2 - 0.22, y0: 0.04, y1: 2.45 };
    if (i === entry) return { x0: m - 0.5, x1: m + 0.5, y0: 0.02, y1: 2.15 };
    return narrow ? null : { x0: m - bay / 2 + 0.3, x1: m + bay / 2 - 0.3, y0: 0.04, y1: 2.4 };
  });
  w.surface(mat, shade(color, -0.1), { wear: 0.75 });
  holedWall(w, 0, 0, c.w, c.h, holes.filter((h) => h !== null), 0.22);

  const spans: [number, number][] = [];
  holes.forEach((h, i) => {
    const m = bay * (i + 0.5);
    const seed = c.frnd(e, 420 + i);
    const neon = signColor(c, c.frnd(e, 430 + i));
    if (!h) {
      louvre(w, m - 0.5, 1.5, m + 0.5, 2.2);
      spans.push([m - bay / 2 + 0.15, m + bay / 2 - 0.15]);
    } else if (shops[i]) shop(w, c, h, seed, neon);
    else if (i === entry) {
      doorUnit(w, h, 0x4c6468, narrow ? 0xffb060 : 0xffd8a8, 0, 0.22);
      w.stream('core').surface(Mat.concrete, c.swatch.trim).box(h.x0 - 0.25, 2.36, 0, h.x1 + 0.25, 2.48, 0.7);
      if (bay > 1.9) spans.push([m + 0.65, m + bay / 2 - 0.1]);
    } else {
      shutter(w, h, [0x7c8a8c, 0x8a5a48, 0x5d7a70][Math.floor(seed * 3)]!, 0, 0, 0.22);
      const tag = signSlot('icon', seed);
      w.stream('detail').surface(Mat.sign, neon, { glow: 0.1, seed }).rect(m - 0.6, 0.5, m + 0.6, 1.7, -0.16, [...tag.uv]);
      spans.push([h.x0, h.x1]);
    }
  });
  streetClutter(w, spans, { swatch: c.swatch, rnd: (i) => c.frnd(e, 500 + i) }, narrow ? 0.85 : 0.6);

  // Concrete canopy shared by the whole block front.
  const reach = narrow ? 0.35 : 1.15;
  w.stream('core').surface(Mat.concrete, c.swatch.trim, { wear: 0.6 });
  band(w, c, c.h - 0.2, c.h, reach, 0.04);
  if (!narrow) {
    strip(w, c.w * 0.12, c.h - 0.15, c.w * 0.88, c.h - 0.05, reach + 0.01, signColor(c, c.crnd(440)), 2.2, 0.42);
    w.stream('detail').surface(Mat.plastic, 0x15181a);
    cable(w, [0.2, c.h - 0.25, reach - 0.2], [c.w - 0.2, c.h - 0.25, reach - 0.2], 0.12, 0.03, 4);
  } else {
    w.stream('detail').surface(Mat.metal, 0x7f8886, { wear: 0.8 });
    w.tube([[0, 2.75, 0.18], [c.w, 2.75, 0.18]], 0.1, 6).tube([[0, 2.95, 0.14], [c.w, 2.95, 0.14]], 0.05, 5);
  }
}

function shop(w: MeshWriter, c: WallCtx, h: Hole, seed: number, neon: number): void {
  const m = (h.x0 + h.x1) / 2;
  const e = c.wall.edge;
  w.stream('core');
  pane(w, { ...h, y0: 0.55 }, -0.2, seed, 0, 0x3f474a, 0.35);
  face(w, h.x0, 0.55, h.x1, h.y1, -0.15, seed < 0.6 ? TUNGSTEN : FLUORESCENT, 0.3, 0.6, { shadow: 0.7 });
  w.surface(Mat.tile, shade(c.swatch.wall, -0.15)).box(h.x0, 0.04, -0.2, h.x1, 0.55, -0.02, 'klrb');
  shutter(w, h, 0x7c8a8c, 0.86, 0, 0.22);
  if (seed < 0.62) awning(w, h.x0 - 0.1, h.x1 + 0.1, 2.5, 0.85, mixColor(neon, 0x3a3438, 0.45), 0.35);
  wallSign(w, 'wide', c.frnd(e, 450 + Math.floor(m)), m, 2.62, 0.5, h.x1 - h.x0, neon, 0.42, 0.04);
  // Goods on the pavement.
  w.stream('detail');
  const colors = [0xd8552e, 0x6fa03c, 0xe0b23c, 0xb8405a, 0xd9d2c0];
  for (let i = 0; i < 3; i++) {
    const x = h.x0 + ((h.x1 - h.x0) * (i + 0.5)) / 3;
    w.surface(Mat.wood, 0x8a6e50, { wear: 0.6 }).box(x - 0.3, 0, 0.05, x + 0.3, 0.42, 0.5, 'kt');
    w.surface(Mat.plastic, colors[Math.floor(c.frnd(e, 460 + i + Math.floor(m)) * colors.length)]!, { wear: 0.5 });
    w.quad([x - 0.27, 0.42, 0.48], [x + 0.27, 0.42, 0.48], [x + 0.27, 0.56, 0.05], [x - 0.27, 0.56, 0.05]);
  }
  w.anchor('counter', m, 0, 1);
}

/** Lowest storey with nothing to step out on: massive, few openings, all services. */
function plinth(w: MeshWriter, c: WallCtx): void {
  const { mat, color } = finish(c);
  const e = c.wall.edge;
  const n = Math.max(1, Math.round(c.w / 2.2));
  const holes: Hole[] = [];
  for (let i = 0; i < n; i++) {
    const m = (c.w * (i + 0.5)) / n;
    if (c.frnd(e, 600 + i) < 0.62) holes.push({ x0: m - 0.6, x1: m + 0.6, y0: 1.35, y1: 2.3 });
  }
  w.surface(mat, shade(color, -0.12), { wear: 0.8 });
  holedWall(w, 0, 0.5, c.w, c.h, holes, 0.22);
  holes.forEach((h, i) => windowUnit(w, h, c.rnd(610 + i + e * 7), { frame: 0x5d6466, sill: c.swatch.trim, deep: 0.22 }));
  w.surface(Mat.concrete, shade(c.swatch.trim, -0.1), { wear: 0.9 });
  band(w, c, 0, 0.5, 0.14, 0.05);
  w.stream('detail').surface(Mat.metal, 0x7f8886, { wear: 0.85 });
  w.tube([[0, 0.8, 0.2], [c.w, 0.8, 0.2]], 0.11, 6).tube([[0, 1.05, 0.15], [c.w, 1.05, 0.15]], 0.06, 5);
  if (c.frnd(e, 620) < 0.4) {
    const x = c.w * 0.5;
    w.surface(Mat.darkMetal, 0x2a2e30).box(x - 0.2, 2.7, 0, x + 0.2, 2.8, 0.3);
    w.stream('core').surface(Mat.neon, 0xffb868, { glow: 0.5 }).box(x - 0.15, 2.63, 0.08, x + 0.15, 2.7, 0.26, 'kt');
    downlight(w, x, 2.6, 0.18, TUNGSTEN, 420, 1.15, { shadow: 0.9 });
  }
}
