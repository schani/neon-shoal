import { Mat, type MeshWriter, signSlot } from '../../../../engine';
import type { WallCtx } from '../../context';
import { build, cageOver, coolerAt, type Feature, grilleOver, hoodOver, painted, pierced, type Rect, riser, type Slice } from '../../plan';
import { airCon, arrises, band, barsUp, branch, cableRun, choose, type Choices, cloth, dish, flue, mixColor, overhead, shade, standpipe } from '../common';
import { ledge } from '../common/ledges';
import { type Block, blockOf, type Finish, standing, worn } from './building';
import { escape, escapes } from './escape';
import { balcony, dock, fin, gallery, loggia, oriel, ribbon, stairwell, terraceDoor } from './fronts';
import { boxed, DUST, type Home, home, pick, poles, sheet, SHEETS, shelf, through } from './homes';
import { awning, line, plate, rack, racked, tube, unit } from './hung';
import { type Kind, storey } from './rules';
import { filmed, ledWall, signs } from './signs';

type Storey = Slice<Kind>;
type Part = Feature<Kind>;
const PIPES = [0x8d8a80, 0x6b6f6a, 0x7a6a58] as const;
/** What tenants paint their own piece of the front. */
const OWN = [[Mat.plaster, 0xa9a08c], [Mat.whiteTile, 0xb1ab9a], [Mat.peelingPlaster, 0x7f938c], [Mat.plaster, 0x8c7a6b], [Mat.mosaic, 0x7d8a86], [Mat.stucco, 0x6e7a80], [Mat.plaster, 0xa58f6a], [Mat.peelingPlaster, 0x7d6a72]] as const;
const SKINS = [Mat.corrugated, Mat.rustCorrugated, Mat.galvanised, Mat.plaster, Mat.whiteTile, Mat.boxProfile] as const;

/** Any storey above the shops. */
export function upper(w: MeshWriter, c: WallCtx): void {
  const f = blockOf(c);
  const half = filmed(c);
  const s = half < 0 ? storey(c, f) : null;
  const set = (k: Finish) => w.stream('core').surface(k.mat, k.color, worn(k));
  if (!s) {
    set(f.wall);
    const [x0, x1] = arrises(w, c, 0, c.h);
    w.rect(x0, 0, x1, c.h, 0);
    ledWall(w, c, half);
    return signs(w, c);
  }
  const fill = (draw: (w: MeshWriter, c: WallCtx, o: Home, f: Block) => void) => (o: Home) => draw(w, c, o, f);
  const tone = pick(PIPES, f.rnd(71));
  build<Kind>(w, s, {
    skin: (part, g) => set(part === 'slab' ? { mat: Mat.stainedConcrete, color: f.slab, wear: 0.85 } : part === 'push' ? skinOf(g!, f) : f.wall),
    fill: {
      window: fill(home), wide: fill(home), pair: fill(home), bath: fill(home), tall: fill(through), balcony: fill(balcony), oriel: fill(oriel), loggia: fill(loggia),
      gallery: fill(gallery), ribbon: fill(ribbon), dock: fill(dock), fin: fill(fin), stair: fill(stairwell), door: fill(terraceDoor),
    },
    acts: {
      painted: (a, o) => {
        const [mat, color] = pick(OWN, a.r(100));
        painted(w, c, o, a, { mat, color: mixColor(color, f.wall.color, 0.15 + 0.4 * a.r(101)), wear: 0.5 + 0.4 * a.r(102) });
      },
      cage: (a, o) => cageOver(w, c, o, a, f.paint),
      boxed: (a, o) => boxed(w, c, o as Home, a, f),
      grille: (a, o) => grilleOver(w, { ...o, z: o.z + o.reach }, a),
      hood: (a, o) => hoodOver(w, { ...o, z: o.z + o.reach, y1: o.y1 + (o.reach ? 0.1 : 0) }, a, f.paint),
      shelf: (a, o) => shelf(w, o as Home, a),
      poles: (a, o) => poles(w, { ...(o as Home), z: o.z + o.reach }, a),
      sheet: (a, o) => sheet(w, o as Home, a),
      dish: (a, o) => dish(w, (a.at!.x0 + a.at!.x1) / 2, (a.at!.y0 + a.at!.y1) / 2, o.z + 0.05, 0.24 + 0.14 * a.r(20), (a.r(21) - 0.5) * 1.4),
      cooler: (a, o) => coolerAt(w, o, a),
      unit: (a, o) => unit(w, o as Home, a),
      line: (a, o) => line(w, o as Home, a),
      tube: (a, o) => tube(w, c, o as Home, a),
      plate: (a, o) => plate(w, c, o as Home, a),
    },
    features: {
      riser: (g) => riser(w, c, g, s.openings, tone),
      shaft: (g) => shaft(w, c, g, f, tone),
      well: (g) => well(w, g, f, tone),
      box: (g) => hung(w, g),
      escape: (g) => void (escapes(c, g) && escape(w, c, g, f)),
      rack: (g) => void (racked(c, g) && rack(w, c, g, f)),
      awning: (g) => awning(w, c, g, f),
      mural: (g) => mural(w, c, g),
      render: (g) => {
        set(g.r(100) < 0.7 ? f.patch : { ...f.wall, color: shade(f.wall.color, (g.r(101) - 0.5) * 0.4) });
        pierced(w, g, flat(s), 0.003);
      },
    },
  });
  structure(w, s, f);
  terrace(w, c, f);
  runs(w, c, f, s);
  signs(w, c);
}

/** What a different render on the main face must leave open. */
const flat = (s: Storey): Rect[] => [...s.openings.filter((o) => !o.z), ...s.features.filter((g) => g.z)];

function skinOf(g: Part, f: Block): Finish {
  if (g.what === 'well') return { ...f.patch, wear: 0.9 };
  if (g.what === 'tower') return g.r(100) < 0.5 ? f.wall : f.patch;
  const mat = pick(SKINS, g.r(100));
  return { mat, color: mixColor(f.paint, 0x9a958a, 0.35 + 0.55 * g.r(101)), wear: 0.8 };
}

const EDGES: Choices<'none' | 'line' | 'lip' | 'deep'> = [['none', 5], ['line', 1.4], ['lip', 1.2], ['deep', 0.6]];
const BELTS: Choices<'none' | 'line' | 'lip' | 'deep'> = [['none', 2], ['line', 1], ['lip', 2], ['deep', 1.4]];

/** What holds the house up, where it shows: columns and beams, fins, the edges of some slabs. */
function structure(w: MeshWriter, s: Storey, f: Block): void {
  const { c, bays, zone } = s;
  const set = (k: Finish) => w.stream('core').surface(k.mat, k.color, worn(k));
  const slab: Finish = { mat: Mat.stainedConcrete, color: f.slab, wear: 0.85 };
  const free = (x: number) => !s.features.some((g) => (g.z || g.rule.opening || g.what === 'shaft') && x > g.x0 - 0.05 && x < g.x1 + 0.05);
  // Piers between two bays, and what is left at the corners.
  const piers = bays.slice(1).map((b, i) => [bays[i]!.x1, b.x0] as const).filter(([a, b]) => b > 0.02 && a < c.w - 0.02);
  if (f.kind === 'frame') {
    // Some storeys were rendered over, beam and all.
    const deep = 0.2 + 0.24 * f.rnd(48);
    const out = 0.045 + 0.07 * f.rnd(47);
    const hidden = c.frnd(c.wall.edge, 160 + c.level) < 0.25;
    for (const b of bays) {
      const r = c.frnd(c.wall.edge, 170 + c.level * 8 + Math.round(b.x0));
      const field = { x0: Math.max(0, b.x0 - 0.03), x1: Math.min(c.w, b.x1 + 0.03), y0: 0, y1: hidden ? c.h : c.h - deep };
      if (r > 0.5 || field.x1 - field.x0 < 0.4 || !free((b.x0 + b.x1) / 2)) continue;
      set(r < 0.3 ? f.patch : { ...pickOwn(r / 0.5), wear: 0.8 });
      pierced(w, field, flat(s), 0.004);
    }
    set(slab);
    if (!hidden) ledge(w, s, c.h - deep, c.h, out + 0.02, 0.015);
    for (const [a, b] of piers) if (free((a + b) / 2)) w.box(Math.max(0, a + 0.02), 0, 0, Math.min(c.w, b - 0.02), hidden ? c.h : c.h - deep, out, 'ktb');
    if (bays.length) {
      if (c.wall.left !== 'concave' && bays[0]!.x0 > 0 && free(0.1)) w.box(-c.ml * out, 0, 0, Math.max(0.24, bays[0]!.x0 - 0.05), c.h, out, 'ktb');
      if (c.wall.right !== 'concave' && bays.at(-1)!.x1 < c.w && free(c.w - 0.1)) w.box(Math.min(c.w - 0.24, bays.at(-1)!.x1 + 0.05), 0, 0, c.w + c.mr * out, c.h, out, 'ktb');
    }
    return;
  }
  if (f.kind === 'fins' && c.building.aspects[c.wall.edge] === 'front' && s.rule.bay[1] < 2.2) {
    const [reach, half] = [0.18 + 0.28 * f.rnd(49), 0.045 + 0.05 * f.rnd(50)];
    set({ ...f.wall, color: shade(f.wall.color, 0.08) });
    const foot = c.level === Math.max(2, f.from) || c.level === zone.from;
    for (const [a, b] of piers) if (free((a + b) / 2)) w.box(Math.max(0, (a + b) / 2 - half), 0, 0, Math.min(c.w, (a + b) / 2 + half), c.h, reach, foot ? 'kt' : 'ktb');
    if (c.level !== zone.to && c.level !== f.to) return;
    set(slab);
    return ledge(w, s, c.h - 0.22, c.h, reach + 0.06 + 0.1 * f.rnd(51), 0.02);
  }
  const belt = c.level === zone.to || c.level === f.to;
  const kind = belt ? choose(BELTS, f.rnd(80 + zone.index)) : choose(EDGES, f.rnd(92 + zone.index));
  if (kind === 'none') return;
  set(kind === 'line' ? { ...f.wall, color: shade(f.wall.color, -0.12) } : slab);
  const t = f.rnd(104 + zone.index);
  if (kind === 'line') ledge(w, s, c.h - 0.05 - 0.06 * t, c.h, 0.022);
  else if (kind === 'lip') ledge(w, s, c.h - 0.1 - 0.14 * t, c.h, 0.04 + 0.04 * t, 0.015);
  else ledge(w, s, c.h - 0.2 - 0.2 * t, c.h, 0.1 + 0.1 * t, 0.02);
}

const pickOwn = (r: number) => {
  const [mat, color] = pick(OWN, r);
  return { mat, color };
};

/** What stands along the edge where a storey steps back. */
function terrace(w: MeshWriter, c: WallCtx, f: Block): void {
  if (c.flush.down || c.level < 3 || c.rise > 0) return;
  const d = standing(c.town, c.building, c.cell, c.wall.edge, c.level - 1) - c.offset;
  if (d < 0.35) return;
  if (f.rnd(44) < 0.5) {
    w.stream('core').surface(f.patch.mat, f.patch.color, worn(f.patch));
    band(w, c, 0, 0.85, d - 0.02, 0, d - 0.14);
    w.quad([c.w + c.mr * (d - 0.14), 0, d - 0.14], [-c.ml * (d - 0.14), 0, d - 0.14], [-c.ml * (d - 0.14), 0.85, d - 0.14], [c.w + c.mr * (d - 0.14), 0.85, d - 0.14]);
    w.surface(Mat.concrete, f.slab, { wear: 0.8 });
    band(w, c, 0.85, 0.93, d + 0.02, 0.01, d - 0.17);
  } else {
    w.stream('detail').surface(Mat.chippedPaint, f.paint, { wear: 0.85 });
    barsUp(w, 0.05, c.w - 0.05, 0, 1, d - 0.05, 0.13, 0.016);
    for (const y of [0.1, 1]) w.box(0, y, d - 0.07, c.w, y + 0.035, d - 0.03, '');
  }
  for (let i = 0, x = 0.6 + c.rnd(30); x < c.w - 0.5; i++, x += 0.7 + 1.6 * c.rnd(31 + i)) {
    const v = c.rnd(37 + i);
    if (v < 0.7) w.prop(v < 0.15 ? 'potted_plant_broad' : v < 0.3 ? 'fern' : v < 0.42 ? 'bucket' : v < 0.56 ? 'chair_plastic' : 'cardboard_box', x, 0, d - 0.36, { yaw: v * 30, seed: v });
  }
}

/** Waste pipes, cables, and machines on whatever brackets were left: what serves a whole stack of kitchens. */
function shaft(w: MeshWriter, c: WallCtx, g: Part, f: Block, tone: number): void {
  const { r, whole, y0, y1 } = g;
  if (g.x1 - g.x0 < 0.6) return;
  const s = r(100) < 0.5 ? 1 : -1;
  const m = (g.x0 + g.x1) / 2;
  const at = (k: number) => m + s * ((g.x1 - g.x0) / 2 - 0.08 - k);
  standpipe(w, at(0), 0.11, y0, y1, 0.045 + 0.02 * r(101), tone);
  if (r(102) < 0.75) standpipe(w, at(0.16), 0.08, y0, y1, 0.036, shade(tone, -0.2), Mat.rust);
  if (r(103) < 0.5) standpipe(w, at(0.27), 0.07, y0, y1, 0.026, 0x9a978c);
  branch(w, at(0), 0.11, s > 0 ? g.x0 - 0.5 * c.rnd(71) : g.x1 + 0.5 * c.rnd(71), y0 + 0.3 + 1.2 * c.rnd(70), 0.034, tone);
  // They hang where there was room, whatever the floors do.
  if (c.opposite > 3)
    for (let i = 0, y = whole.y0 + 0.3 + r(104); y < whole.y1 - 0.9 && i < 24; i++, y += 0.95 + 2.6 * r(110 + i) ** 2) {
      if (y < 0 || y >= c.h || r(140 + i) < 0.2) continue;
      airCon(w, at(0.62) + (r(170 + i) - 0.5) * 0.2, y, 0, r(200 + i), r(230 + i) < 0.6);
    }
  w.decal('leak', g.x0, y0, g.x1, y1, 0, { seed: r(105) });
  if (!g.on.u) w.stream('detail').surface(Mat.plastic, tone, { wear: 0.8 }).cylinder(at(0), y1, 0.11, y1 + 0.3, 0.075, 0.075, 7, 'top');
  if (!g.on.d) w.decal('moss', g.x0 - 0.2, y0, g.x1 + 0.2, y0 + 0.8, 0, { seed: r(106), tint: f.slab });
}

/** Light well: its pipes, and what fell to the bottom. */
function well(w: MeshWriter, g: Part, f: Block, tone: number): void {
  const x = g.r(100) < 0.5 ? g.x0 + 0.1 : g.x1 - 0.1;
  if (!(g.r(100) < 0.5 ? g.on.l : g.on.r)) standpipe(w, x, g.z + 0.1, g.y0, g.y1, 0.05, tone);
  w.decal('leak', g.x0, g.y0, g.x1, g.y1, g.z, { seed: g.r(101) });
  if (!g.on.d) w.decal('moss', g.x0, g.y0, g.x1, g.y0 + 0.9, g.z, { seed: g.r(102), tint: f.slab });
}

/** Brackets under a room somebody hung on the outside, tin on its top. */
function hung(w: MeshWriter, { x0, x1, y0, y1, z, on, r }: Part): void {
  if (!on.u) {
    const [lip, rise] = [0.06 + 0.12 * r(102), 0.14 + 0.2 * r(103)];
    const [a, b] = [on.l ? x0 : x0 - lip, on.r ? x1 : x1 + lip];
    w.stream('core').surface(pick(SHEETS, r(104)), 0x9a9488, { wear: 0.9 });
    w.quad([a, y1 + 0.02, z + lip], [b, y1 + 0.02, z + lip], [b, y1 + rise, 0], [a, y1 + rise, 0]).rect(a, y1 - 0.02, b, y1 + 0.02, z + lip);
    w.quad([a, y1 - 0.02, 0], [b, y1 - 0.02, 0], [b, y1 - 0.02, z + lip], [a, y1 - 0.02, z + lip]);
    w.quad([a, y1 - 0.02, 0], [a, y1 - 0.02, z + lip], [a, y1 + 0.02, z + lip], [a, y1 + rise, 0]).quad([b, y1 - 0.02, z + lip], [b, y1 - 0.02, 0], [b, y1 + rise, 0], [b, y1 + 0.02, z + lip]);
  }
  if (on.d) return;
  w.stream('detail').surface(Mat.rust, 0xffffff, { wear: 0.7 });
  const n = Math.max(2, Math.round((x1 - x0) / (0.7 + 0.5 * r(105))));
  for (let i = 0; i < n; i++) {
    const x = x0 + 0.08 + ((x1 - x0 - 0.16) * i) / (n - 1);
    w.box(x - 0.035, y0 - 0.1, 0, x + 0.035, y0, z - 0.04, 'kt').tube([[x, y0 - z, 0.02], [x, y0 - 0.06, z - 0.12]], 0.022, 4);
  }
}

/** Advertisement on a bare wall, several floors tall, that outlived its trade. */
function mural(w: MeshWriter, c: WallCtx, { whole, x0, x1, y0, y1, r }: Part): void {
  const { uv, aspect } = signSlot('tall', r(101), { kinds: ['painted'] });
  const height = Math.min(whole.y1 - whole.y0 - 0.5, (whole.x1 - whole.x0 - 0.2) / aspect);
  const [l, b] = [(whole.x0 + whole.x1 - height * aspect) / 2, whole.y0 + 0.2 + (whole.y1 - whole.y0 - height - 0.3) * r(100)];
  const cut = { x0: Math.max(x0, l), x1: Math.min(x1, l + height * aspect), y0: Math.max(y0, b), y1: Math.min(y1, b + height) };
  if (cut.x1 - cut.x0 < 0.05 || cut.y1 - cut.y0 < 0.05) return;
  const u = (x: number) => uv[0] + ((uv[2] - uv[0]) * (x - l)) / (height * aspect);
  const v = (y: number) => uv[1] + ((uv[3] - uv[1]) * (y - b)) / height;
  w.stream('core').surface(Mat.sign, 0xffffff, { glow: 0, seed: 0.4, wear: 0.9 }).rect(cut.x0, cut.y0, cut.x1, cut.y1, 0.006, [u(cut.x0), v(cut.y0), u(cut.x1), v(cut.y1)]);
}

/** Pipes in the corners, cables, ducts and lines over the street. */
function runs(w: MeshWriter, c: WallCtx, f: Block, { openings }: Storey): void {
  const e = c.wall.edge;
  if (c.wall.left === 'concave') standpipe(w, 0.1, 0.105, 0, c.h, 0.055, pick(PIPES, f.rnd(71)));
  if (c.wall.right === 'concave') standpipe(w, c.w - 0.1, 0.095, 0, c.h, 0.05, pick(PIPES, f.rnd(72)));
  if (c.crnd(65) < 0.7 && c.rnd(65) < 0.7) {
    const y = c.h - 0.1 - 0.2 * c.rnd(66);
    const z = 0.1;
    const mid = c.w * (0.35 + 0.3 * c.rnd(67));
    cableRun(w, [[-c.ml * z, y, z], [mid, y - 0.03, z], [c.w + c.mr * z, y, z]], 1 + Math.floor(c.rnd(68) * 4), c.rnd(69));
  }
  if (c.frnd(e, 73) < 0.12 && c.wall.right !== 'concave' && c.opposite > 4.5 && !openings.some((o) => o.x1 > c.w - 0.7)) flue(w, c.w - 0.42, 0.3, 0, c.above ? c.h : c.h + 1.2, 0.4, c.above ? 'through' : 'cowl');
  if (c.opposite <= 12 && c.level < 12) overhead(w, c, mixColor(f.paint, DUST, 0.1));
}

/** Bamboo and netting on a building under repair. No two lifts were tied alike, and the wind has had some of the net. */
export function scaffold(w: MeshWriter, c: WallCtx): void {
  const z = 1.05;
  const [a, b] = [c.wall.left === 'convex' ? -c.ml * z * 0.4 : 0.05, c.wall.right === 'convex' ? c.w + c.mr * z * 0.4 : c.w - 0.05];
  const n = Math.max(2, Math.round((b - a) / 1.35));
  const r = (k: number) => c.rnd(300 + c.wall.edge * 60 + k);
  const at = (i: number) => a + ((b - a) * i) / n + (i % n ? (c.frnd(c.wall.edge, 80 + i) - 0.5) * 0.5 : 0);
  w.stream('detail').surface(Mat.timber, 0x9a8656, { wear: 0.6 });
  for (let i = 0; i <= n; i++) {
    const x = at(i);
    w.tube([[x, -0.1, z], [x + 0.02, c.h + 0.15, z]], 0.038, 5);
    if (r(i) < 0.5) w.tube([[x, 1.5 + 0.9 * r(i + 10), z], [x, 1.5 + 0.9 * r(i + 10), 0]], 0.028, 4);
  }
  const lifts = [0.1 + 0.5 * r(20), 1.6 + 0.7 * r(21)] as const;
  for (const y of lifts) w.tube([[a - 0.1 - 0.4 * r(22), y, z + 0.05], [b + 0.1 + 0.4 * r(23), y + 0.12 * (r(24) - 0.5), z + 0.05]], 0.033, 5);
  if (r(25) < 0.6) {
    const [p, q] = r(26) < 0.5 ? [a, b] : [b, a];
    w.tube([[p, 0.1, z + 0.08], [q, c.h, z + 0.08]], 0.03, 4);
  }
  if (r(27) < 0.7) w.surface(Mat.plywood, 0x8a7a5c, { wear: 0.9 }).box(a + (b - a) * 0.4 * r(28), lifts[0] + 0.03, z - 0.5, b - (b - a) * 0.4 * r(29), lifts[0] + 0.07, z - 0.04, '');
  // Net tied to the poles in lengths, sagging where the ties have gone.
  w.stream('core').surface(Mat.tarp, mixColor(pick([0x4a7a5e, 0x466a86, 0x8a8468], c.building.rnd(330)), DUST, 0.1 + 0.3 * r(60)), { wear: 0.8 });
  for (let i = 0; i < n; ) {
    const long = Math.min(n - i, 1 + Math.floor(r(30 + i) * 4));
    if (r(40 + i) < 0.7) {
      const [low, high] = [r(45 + i) < 0.5 ? 0 : 0.3 + 1.2 * r(50 + i), r(55 + i) < 0.6 ? c.h : c.h - 0.2 - 1.1 * r(35 + i)];
      cloth(w, at(i), at(i + long), high, high - low, z + 0.09, { folds: long * (0.5 + 0.5 * r(65 + i)), depth: 0.05 + 0.05 * r(70 + i), lean: 0.12 * (r(75 + i) - 0.4), seed: r(80 + i), taper: 0.94 + 0.08 * r(85 + i), rows: 3 });
    }
    i += long;
  }
}
