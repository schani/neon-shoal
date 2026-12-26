import { Mat, type MatId, type MeshWriter } from '../../../../engine';
import { hash } from '../../../../model';
import type { WallCtx } from '../../context';
import { type Act, build, cageOver, coolerAt, did, grilleOver, hoodOver, painted } from '../../plan';
import { buildingSign, cableRun, damaged, doorLight, downlight, extra, festoon, fireEscape, FLUORESCENT, lettering, mixColor, mural, overhead, riser, type Rung, scaffold, shade, standpipe, streaks, tubeLight, TUNGSTEN, weave, woundOn } from '../common';
import { coatOf, type Root, rootsOf } from './cover';
import { glazing } from './glass';
import { concrete, DARK, drumTint, GROW, type Look, lookFor, roll, rust } from './look';
import { balcony, fill, shelf, type Spot, stateOf, type Tray, trough } from './openings';
import { type Coat, creeper, fern, garland, hedgeRow, ivyPatch, pot, stem, vineCurtain } from './plants';
import { signs } from './signs';
import { type Fill, type Hole, reachOf, type Site, siteOf, type Tall } from './rules';

/** Slab edge at a ceiling: how tall, and how far it stands out. */
interface Slab {
  tall: number;
  out: number;
}
/** A storey while it is drawn. */
interface Job {
  c: WallCtx;
  k: Look;
  s: Site;
  slab: Slab | null;
  coat: Omit<Coat, 'front' | 'clear'>;
  lush(x: number): number;
}

/** One storey of the estate: its structure, what fills it, who lives there and what grows on it. */
export function storey(w: MeshWriter, c: WallCtx, gangway: boolean): void {
  const k = lookFor(c);
  const s = siteOf(c, gangway);
  const { lx, lz, rx, rz, y0, edge } = c.wall;
  const roots = rootsOf(c, k, y0);
  const coat = coatOf(roots, (x) => [lx + rx * x, lz + rz * x], y0);
  const light = lightAndWater(c, k);
  const j: Job = { c, k, s, slab: slabOf(c, k, s), coat, lush: (x) => Math.min(1, Math.max(light(x), coat.cover(x, 1))) };
  const spot = (seed: number, x: number): Spot => ({ c, k, slab: j.slab?.tall ?? 0, lush: j.lush(x), r: (n) => hash(Math.floor(seed * 0x3fffffff), c.level, n, 67) });
  const hang = (o: Hole, draw: (flat: Hole, at: Spot) => void) => {
    w.push().translate(0, 0, o.z);
    draw({ ...o, z: 0 }, spot(o.r(100), (o.x0 + o.x1) / 2));
    w.pop();
  };
  const act = (draw: (flat: Hole, a: Act, at: Spot) => void) => (a: Act, o: Hole) => hang(o, (flat, at) => draw(flat, a, at));
  const paint = (a: Act) => ([k.paint, 0x6d7a72, 0x7a6b58, 0x6b5148] as const)[Math.floor(a.r(60) * 4)]!;
  const hung = (kind: 'awning' | 'laundry') => act((o, a) => extra(w, kind, o, { paint: paint(a), deep: o.reveal, r: (n) => a.r(70 + n) }));

  build<Fill>(w, s, {
    skin: (part, f) => {
      if (part === 'slab') concrete(w, k);
      else w.surface(...skinOf(j, f), { wear: 0.9 });
    },
    fill: new Proxy({} as Record<Fill, (o: Hole) => void>, { get: () => (o: Hole) => hang(o, (flat, at) => (fill(w, flat, at), french(w, j, flat, at))) }),
    acts: {
      box: act((o, a, at) => trough(w, o.x0 - 0.05 - 0.2 * a.r(20), o.x1 + 0.05 + 0.2 * a.r(21), o.y0 - 0.02, 0.07, a.r(22), at.lush)),
      shelf: act((o, a) => shelf(w, o, (n) => a.r(n))),
      cage: act((o, a, at) => (cageOver(w, c, o, a, paint(a)), hedgeRow(w, o.x0, o.x1, o.y0 - 0.06, 0.2, a.r(50), 0.5 + 0.3 * at.lush))),
      hood: act((o, a) => hoodOver(w, o, a, paint(a))),
      cooler: act((o, a) => coolerAt(w, o, a)),
      grille: act((o, a) => grilleOver(w, o, a)),
      gated: act((o, a) => grilleOver(w, o, a)),
      painted: act((o, a) => painted(w, c, o, a, { mat: a.r(61) < 0.6 ? Mat.peelingPlaster : Mat.plaster, color: mixColor(paint(a), k.infillColor, 0.6), wear: 0.9 })),
      awning: hung('awning'),
      laundry: hung('laundry'),
      sprouting: act((o, a, at) => sprouting(w, o, a, at)),
    },
    features: {
      house: (f) => house(w, j, f),
      box: (f) => box(w, j, f),
      tower: (f) => tower(w, j, f),
      gallery: (f) => gallery(w, j, f, spot),
      fins: (f) => fins(w, j, f),
      ledge: (f) => ledge(w, j, f),
      bed: (f) => bedOnWall(w, j, f),
      shaft: (f) => {
        if (roll(c, edge, c.level, 81) < 0.2) downlight(w, (f.x0 + f.x1) / 2, c.h * 0.5, 0.1, f.r(120) < 0.5 ? FLUORESCENT : TUNGSTEN, 14, 1.4);
      },
      escape: (f) => fireEscape(w, rung(j, f)),
      scaffold: (f) => scaffold(w, rung(j, f)),
      mural: (f) => mural(w, rung(j, f), k.infillColor, buildingSign(c, 'tall', f.r(4), { kinds: ['painted'], tags: ['plant', 'mushroom', 'food'] })),
      number: (f) => lettering(w, rung(j, f), String(Math.floor(f.r(121) * 10 ** (f.to - f.from + 1))).padStart(f.to - f.from + 1, '0'), k.infillColor),
      riser: (f) => riser(w, rung(j, f)),
    },
  });
  frame(w, j);
  wear(w, j);
  growth(w, j, roots);
  if (c.level === 1) {
    foot(w, j);
    pathLight(w, j);
  }
  strung(w, j);
  if (c.above === 0 && c.opposite >= 3 && c.opposite < 14) overhead(w, c, 0x8a877c);
  signs(w, c, k, s);
}

const rung = ({ c }: Job, f: Tall): Rung => ({ x0: f.x0, x1: f.x1, h: c.h, index: c.level - f.from, count: f.to - f.from + 1, r: (n) => f.r(130 + n), s: (n) => hash(Math.floor(f.r(99) * 0x3fffffff), c.level, n, 68) });

/** The wall as it was built, storeys done later in another way, and what stands out of it. */
function skinOf({ k, s, c }: Job, f?: Tall): readonly [MatId, number] {
  const { building: b } = c;
  const later = s.zone.kind === 'top' && c.level > 2 && b.to - b.from > 2 && b.rnd(130) < 0.42;
  if (f?.what === 'house') return [Mat.rust, 0x74594a];
  if (f?.what === 'tower') return [k.other, k.otherColor];
  if (f?.what === 'recess') return [k.other, shade(k.otherColor, -0.12)];
  if (f) return f.r(122) < 0.42 ? [k.cladding, k.claddingColor] : f.r(122) < 0.7 ? [k.frame, k.frameColor] : [k.other, k.otherColor];
  if (later) return [k.cladding, k.claddingColor];
  if (c.level === 1 && b.to > 1) return [k.foot, k.footColor];
  return s.zone.kind === 'middle' && s.zone.index % 2 === 0 && b.rnd(131) < 0.55 ? [k.other, k.otherColor] : [k.infill, k.infillColor];
}

/** The edge of the floor above, the same all round the house. */
function slabOf(c: WallCtx, k: Look, s: Site): Slab | null {
  const { level, building: b } = c;
  if (level === 1) return { tall: 0.3, out: 0.17 };
  const last = level === s.zone.to && level < b.to;
  const t = b.rnd(124);
  switch (k.kind) {
    case 'panels':
    case 'boxes':
      return last && t < 0.6 ? { tall: 0.22, out: 0.12 } : null;
    case 'grid':
      return t < 0.5 ? { tall: 0.2, out: 0.05 } : null;
    case 'glass':
      return t < 0.4 ? { tall: 0.3, out: 0.1 + 0.14 * b.rnd(125) } : last ? { tall: 0.24, out: 0.16 } : null;
    case 'frame':
      return { tall: 0.22 + 0.12 * b.rnd(122), out: 0.06 };
    case 'ribbon':
      return last || t < 0.4 ? { tall: 0.16, out: last ? 0.24 : 0.12 } : null;
    default:
      return { tall: 0.18 + 0.2 * t, out: 0.04 + 0.16 * b.rnd(125) + (last ? 0.1 : 0) };
  }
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

type Span = readonly [number, number];
/** What is left of the wall's width between things. */
function between(c: WallCtx, things: readonly { x0: number; x1: number }[]): Span[] {
  const out: Span[] = [];
  let x = 0;
  for (const t of [...things].sort((a, b) => a.x0 - b.x0)) {
    if (t.x0 - x > 0.1) out.push([x, t.x0]);
    x = Math.max(x, t.x1);
  }
  if (c.w - x > 0.1) out.push([x, c.w]);
  return out;
}

/** Ledge along a part of the wall, mitred where that reaches a corner of the house, closed at both ends. */
function course(w: MeshWriter, c: WallCtx, [a, b]: Span, y0: number, y1: number, z: number): void {
  const [l, r] = [a < 0.01 ? -c.ml * z : a, b > c.w - 0.01 ? c.w + c.mr * z : b];
  w.quad([l, y0, z], [r, y0, z], [r, y1, z], [l, y1, z]).quad([l, y1, z], [r, y1, z], [b, y1, 0], [a, y1, 0]).quad([a, y0, 0], [b, y0, 0], [r, y0, z], [l, y0, z]);
  if (a > 0.01 || c.wall.left !== 'convex') w.quad([a, y0, 0], [l, y0, z], [l, y1, z], [a, y1, 0]);
  if (b < c.w - 0.01 || c.wall.right !== 'convex') w.quad([r, y0, z], [b, y0, 0], [b, y1, 0], [r, y1, z]);
}

/** Walls left standing between the bays. */
function piers({ c, s: { bays } }: Job): Span[] {
  const ends = [0, ...bays.flatMap((b) => [b.x0, b.x1]), c.w];
  const out: Span[] = [];
  for (let i = 0; i < ends.length; i += 2) {
    const [a, b] = [Math.max(0, ends[i]!), Math.min(c.w, ends[i + 1]!)];
    if (b - a > 0.09 && b - a < 0.9) out.push([a, b]);
  }
  return out;
}

/** Slab edges, columns, joints between cast panels. */
function frame(w: MeshWriter, j: Job): void {
  const { c, k, s, slab } = j;
  const { h, building: b } = c;
  concrete(w.stream('core'), k);
  const top = slab ? h - slab.tall : h;
  if (slab) for (const span of between(c, s.features.filter((f) => (f.z || f.rule.opening) && f.y1 > top))) course(w, c, span, top, h, slab.out);
  const posts = k.kind === 'frame' || (k.kind === 'loggia' && b.rnd(123) < 0.6);
  if (posts && c.level > 1) {
    const out = k.kind === 'frame' ? 0.04 : 0.05 + 0.1 * b.rnd(126);
    for (const [a, q] of piers(j)) if (!s.features.some((f) => (f.z || f.rule.clears) && f.x0 < q && f.x1 > a)) w.box(a < 0.01 && c.ml > 0 ? -c.ml * out : a, 0, 0, q > c.w - 0.01 && c.mr > 0 ? c.w + c.mr * out : q, top, out, `ktb${a < 0.01 && c.wall.left === 'straight' ? 'l' : ''}${q > c.w - 0.01 && c.wall.right === 'straight' ? 'r' : ''}`);
  }
  if (k.kind !== 'panels' && !(k.kind === 'ribbon' && b.rnd(127) < 0.6)) return;
  // Joints stand above each other over the whole height, whatever was cut into the panels since.
  w.stream('detail').surface(Mat.rubber, 0x2a2a27, { wear: 1 });
  const pitch = 2.3 + 1.6 * b.rnd(128);
  const shut = [...s.openings, ...s.features.filter((f) => f.z || f.rule.clears || f.rule.opening)];
  for (let i = Math.ceil(s.u / pitch); i * pitch < s.u + c.w; i++) {
    const x = i * pitch - s.u;
    let y = 0;
    for (const o of [...shut.filter((o) => o.x0 < x + 0.02 && o.x1 > x - 0.02).sort((p, q) => p.y0 - q.y0), { y0: h, y1: h }]) {
      if (o.y0 - y > 0.05) w.rect(x - 0.012, y, x + 0.012, o.y0, 0.003);
      y = Math.max(y, o.y1);
    }
  }
  for (const [a, q] of between(c, shut.filter((o) => o.y0 < 0.05))) w.rect(a, 0, q, 0.024, 0.003);
}

/** French windows: the balcony in front of them. */
function french(w: MeshWriter, { c, k }: Job, o: Hole, at: Spot): void {
  if (o.kind !== 'french' || !o.reach) return;
  const r = (n: number) => o.r(110 + n);
  const [x0, x1] = [o.on.l ? 0 : Math.max(0.1, o.x0 - 0.15 - 0.7 * r(0) ** 2), o.on.r ? c.w : Math.min(c.w - 0.1, o.x1 + 0.15 + 0.7 * r(1) ** 2)];
  const use: Tray['use'] = did(o, 'planted') ? 'beds' : did(o, 'washing') ? 'laundry' : did(o, 'screened') ? 'screen' : did(o, 'closed') ? 'glazed' : 'open';
  balcony(w, { x0, x1, reach: o.reach, rail: r(2) < 0.75 ? k.rail : 'sheet', use, ends: [!o.on.l, !o.on.r] }, at);
}

const USES = [['open', 3], ['beds', 3], ['glazed', 1.4], ['screen', 1.2], ['laundry', 1.6]] as const;
const RAILS: readonly Look['rail'][] = ['panel', 'bars', 'sheet', 'wired', 'timber'];
/** Open walk along the flats, over storeys and from cell to cell. Every flat has done something else with its stretch. */
function gallery(w: MeshWriter, { c, k, s }: Job, f: Tall, spot: (seed: number, x: number) => Spot): void {
  const reach = reachOf(f);
  const seed = Math.floor(f.r(99) * 0x3fffffff);
  // Stretches are measured along the whole of it, so that both halves at a joint agree.
  const cuts = [f.whole.x0];
  while (cuts.at(-1)! < f.whole.x1 - 1) cuts.push(cuts.at(-1)! + 1.9 + 2.4 * hash(seed, cuts.length, 70));
  cuts[cuts.length - 1] = f.whole.x1;
  const uses = weave<Tray['use']>(USES, cuts.length, c.level - f.from + 1, (i, l) => hash(seed, i, l, 71));
  const posts = f.r(103) < 0.55;
  for (let i = 0; i + 1 < cuts.length; i++) {
    const [x0, x1] = [Math.max(f.x0, cuts[i]!), Math.min(f.x1, cuts[i + 1]!)];
    if (x1 - x0 < 0.25) continue;
    const at = spot(hash(seed, i, 72), (x0 + x1) / 2);
    const [first, last] = [cuts[i]! <= f.x0 + 0.01 && !f.on.l, cuts[i + 1]! >= f.x1 - 0.01 && !f.on.r];
    const closed = (n: number) => uses[n] === 'glazed' || uses[n] === 'screen';
    balcony(w, { x0, x1, reach, rail: hash(seed, i, 73) < 0.7 ? k.rail : RAILS[Math.floor(hash(seed, i, 74) * 5)]!, use: x1 - x0 < 0.8 ? 'open' : uses[i]!, ends: [first || (closed(i) && !closed(i - 1)), last || (closed(i) && !closed(i + 1))] }, at);
    concrete(w.stream('core'), k);
    if (posts && (i || first) && x0 === cuts[i]) w.box(x0, 0.01, reach - 0.2, x0 + 0.16, c.h - 0.16, reach - 0.02, 'tb');
    // Party wall between two flats.
    if (i && x0 === cuts[i] && hash(seed, i, 75) < 0.4) w.box(x0 - 0.04, 0.01, 0, x0 + 0.04, 2.1, reach - 0.25, 'kb');
  }
  if (posts && !f.on.r) w.box(f.x1 - 0.16, 0.01, reach - 0.2, f.x1, c.h - 0.16, reach - 0.02, 'tb');
  if (c.level === f.to && f.r(104) < 0.6) {
    if (f.r(105) < 0.5) w.box(f.x0, c.h - 0.16, 0, f.x1, c.h - 0.02, reach + 0.05, 'k');
    else w.surface(f.r(106) < 0.5 ? Mat.corrugated : Mat.galvanised, f.r(106) < 0.5 ? k.paint : 0x8a877c, { wear: 1 }).quad([f.x0, 2.75, reach + 0.2], [f.x1, 2.75, reach + 0.2], [f.x1, 3.05, 0], [f.x0, 3.05, 0]).quad([f.x1, 2.73, reach + 0.2], [f.x0, 2.73, reach + 0.2], [f.x0, 3.03, 0], [f.x1, 3.03, 0]);
  }
  if (roll(c, c.wall.edge, c.level, 76) < 0.6) {
    const x = f.x0 + (f.x1 - f.x0) * s.c.frnd(c.wall.edge, 77);
    w.stream('detail').surface(Mat.neon, TUNGSTEN, { glow: 0.42 }).box(x - 0.05, 2.62, 0.2, x + 0.05, 2.7, 0.3, '');
    w.light('point', x, 2.5, 0.4, { color: TUNGSTEN, power: 34, w: 0.1 });
  }
}

/** Sun-breaks of cast concrete: uprights between the cells and a shelf at every floor. */
function fins(w: MeshWriter, j: Job, f: Tall): void {
  const { c, k } = j;
  const out = reachOf(f);
  concrete(w.stream('core'), k);
  const thick = 0.07 + 0.07 * f.r(101);
  const xs = piers(j).map(([a, b]) => (a + b) / 2).filter((x) => x > f.x0 + 0.3 && x < f.x1 - 0.3);
  for (const x of [...(f.on.l ? [] : [f.x0 + thick]), ...xs, ...(f.on.r ? [] : [f.x1 - thick])]) w.box(x - thick, c.level === f.from ? 0.12 : 0, 0, x + thick, c.h - 0.1, out - 0.015, 'ktb');
  if (c.level === f.from) course(w, c, [f.x0, f.x1], 0, 0.12, out);
  course(w, c, [f.x0, f.x1], c.h - 0.1, c.h, out);
  if (f.r(102) < 0.35) course(w, c, [f.x0, f.x1], c.h * 0.52, c.h * 0.52 + 0.09, out * 0.8);
}

/** Concrete eyebrow over a run of windows. */
function ledge(w: MeshWriter, { c, k }: Job, f: Tall): void {
  const y = 2.7 + 0.2 * f.r(101);
  concrete(w.stream('core'), k);
  course(w, c, [f.x0, f.x1], y, y + 0.1, reachOf(f));
}

/** Long trough under a row of windows, on brackets, with the pipe that waters it. */
function bedOnWall(w: MeshWriter, { c, s, lush }: Job, f: Tall): void {
  const low = Math.min(1.1, ...s.openings.filter((o) => o.x0 < f.x1 && o.x1 > f.x0 && !o.z).map((o) => o.y0)) - 0.05;
  if (low < 0.4) return;
  trough(w, f.x0, f.x1, low, 0.05, f.r(101), Math.max(0.35, lush((f.x0 + f.x1) / 2)));
  w.stream('detail').surface(Mat.galvanised, 0x858278, { wear: 1 }).tube([[f.x0 - 0.05, low - 0.42, 0.07], [f.x1 - 0.05, low - 0.4, 0.07]], 0.03, 5);
}

/** Roof, brackets and glass sides of a greenhouse that stands out of the wall. */
function house(w: MeshWriter, { c, k, lush }: Job, f: Tall): void {
  const z = f.z;
  if (!z) return;
  const [low, high] = [Math.max(0, f.whole.y0), Math.min(c.h, f.whole.y1)];
  for (const [end, x, turn] of [[f.on.l, f.x0, -1], [f.on.r, f.x1, 1]] as const) {
    if (end || z < 0.35) continue;
    w.push().translate(x + turn * 0.012, 0, turn > 0 ? z : 0).rotate('y', (turn * Math.PI) / 2);
    glazing(w, 0.03, low + 0.03, z - 0.03, high - 0.03, { lamp: null, rnd: (i) => roll(c, c.wall.edge, c.level, 140 + (i % 50) + turn), broken: 0.1, pane: 0.5, shine: false });
    w.pop();
  }
  if (c.level === f.to) {
    // Glass or sheet, sloping back to the wall.
    const up = Math.min(c.h - f.y1 - 0.03, 0.15 + z * (0.3 + 0.5 * f.r(123)));
    const [a, b, y, o] = [f.on.l ? f.x0 : f.x0 - 0.06, f.on.r ? f.x1 : f.x1 + 0.06, f.y1, z + 0.08];
    if (up > 0.05) {
      const sheet = f.r(124) < 0.45;
      w.stream('core').surface(sheet ? Mat.galvanised : Mat.glasshouse, sheet ? 0x8a877c : DARK, { wear: 1 }).quad([a, y, o], [b, y, o], [b, y + up, 0], [a, y + up, 0], [0, 0, b - a, Math.hypot(o, up)]);
      rust(w);
      if (!f.on.l) w.tri(w.vertex(a, y, 0, -1, 0, 0, 0, 0), w.vertex(a, y, o, -1, 0, 0, o, 0), w.vertex(a, y + up, 0, -1, 0, 0, 0, up));
      if (!f.on.r) w.tri(w.vertex(b, y, o, 1, 0, 0, 0, 0), w.vertex(b, y, 0, 1, 0, 0, o, 0), w.vertex(b, y + up, 0, 1, 0, 0, o, up));
    }
  }
  if (c.level !== f.from || (c.level === 1 && f.y0 < 0.2)) return;
  rust(w.stream('detail'));
  const n = Math.max(1, Math.round((f.x1 - f.x0) / 1.5));
  for (let i = 0; i <= n; i++) {
    const x = f.x0 + 0.1 + ((f.x1 - f.x0 - 0.2) * i) / n;
    w.box(x - 0.03, f.y0 - 0.1, 0, x + 0.03, f.y0, z - 0.04, 'kt').tube([[x, f.y0 - 0.15 - z * 0.8, 0.02], [x, f.y0 - 0.08, z * 0.8]], 0.025, 4);
  }
  if (lush(f.x0) > 0.2) vineCurtain(w, f.x0 + (f.x1 - f.x0) * 0.5 * f.r(125), f.y0 - 0.02, z + 0.01, (f.x1 - f.x0) * 0.4, 0.5 + 1.2 * k.grown, f.r(126));
}

/** Room hung on the wall: its brackets, its roof and what grows there. */
function box(w: MeshWriter, { c, k, lush }: Job, f: Tall): void {
  const { x0, x1, z } = f;
  if (c.level === f.to && f.y1 < c.h - 0.05) {
    const up = Math.min(c.h - f.y1 - 0.02, 0.1 + 0.3 * f.r(123));
    const [a, b] = [f.on.l ? x0 : x0 - 0.07, f.on.r ? x1 : x1 + 0.07];
    if (f.r(124) < 0.55) w.stream('core').surface(f.r(125) < 0.4 ? Mat.rustCorrugated : Mat.corrugated, f.r(125) < 0.4 ? 0xffffff : k.paint, { wear: 1 }).quad([a, f.y1 + 0.02, z + 0.1], [b, f.y1 + 0.02, z + 0.1], [b, f.y1 + up, 0], [a, f.y1 + up, 0]).rect(a, f.y1 - 0.02, b, f.y1 + 0.02, z + 0.1);
    else if (lush((x0 + x1) / 2) > 0.2) hedgeRow(w, x0 + 0.1, x1 - 0.1, f.y1, z * 0.6, f.r(126), 0.6 + 0.6 * k.grown), vineCurtain(w, x0 + (x1 - x0) * 0.4 * f.r(127), f.y1 + 0.03, z + 0.02, (x1 - x0) * (0.2 + 0.4 * k.grown), 0.4 + 1.2 * k.grown, f.r(128));
  }
  if (c.level !== f.from) return;
  rust(w.stream('detail'));
  for (const x of [x0 + 0.2, x1 - 0.26]) w.box(x, f.y0 - 0.08, 0, x + 0.06, f.y0, z - 0.1, 'kt').tube([[x + 0.03, f.y0 - 0.2 - z * 0.6, 0.02], [x + 0.03, f.y0 - 0.05, z * 0.75]], 0.028, 4);
}

/** Cap of a stair tower. */
function tower(w: MeshWriter, { c, k }: Job, f: Tall): void {
  if (c.level !== f.to) return;
  concrete(w.stream('core'), k).box(f.x0 - 0.06, Math.min(c.h - 0.16, f.y1), 0, f.x1 + 0.06, Math.min(c.h, f.y1 + 0.16), f.z + 0.08, 'k');
}

/** What came up by itself in an opening. */
function sprouting(w: MeshWriter, o: Hole, a: Act, at: Spot): void {
  const wide = o.x1 - o.x0;
  hedgeRow(w, o.x0 + 0.05, o.x1 - 0.05, o.y0, -0.07, a.r(20), 0.7 + 0.5 * at.lush);
  if (a.r(21) < 0.6) vineCurtain(w, o.x0 + wide * 0.5 * a.r(22), o.y0 + 0.03, 0.02, wide * (0.2 + 0.3 * a.r(23)), 0.4 + 1.2 * at.lush, a.r(24));
}

/** Water has run down the same way for years; where it got in, the wall was put right. */
function wear(w: MeshWriter, j: Job): void {
  const { c, s, slab } = j;
  const { level, h } = c;
  const e = c.wall.edge;
  streaks(w, c, 4);
  const v = (n: number) => roll(c, e, level, 60 + n);
  const hurt = c.w > 2.2 && v(0) < 0.45 && woundOn(c.w, slab ? h - slab.tall : h, level === 0, [...s.openings, ...s.features], (n) => v(n));
  if (hurt) damaged(w, hurt, v(7), ...skinOf(j));
  if (!slab || s.features.some((f) => reachOf(f))) return;
  for (let i = 0, n = Math.ceil(c.w / 3.2); i < n; i++) {
    const t = roll(c, e, level, 74 + i);
    const x = (c.w - 0.9) * ((i + t) / n);
    if (t > 0.4 && !s.features.some((f) => f.x0 < x + 0.8 && f.x1 > x)) w.decal(t > 0.75 ? 'rust' : 'leak', x + 0.2, h - slab.tall, x + 0.8, h, slab.out + 0.002, { seed: 1 - t, opacity: 0.8 });
  }
}

/** Creepers inside the outline of their roots, curtains where they meet a ledge, moss on what stays wet. */
function growth(w: MeshWriter, j: Job, roots: readonly Root[]): void {
  const { c, k, s, slab, coat, lush } = j;
  const { h, level } = c;
  const e = c.wall.edge;
  const hue = k.rnd(140);
  const grown = coat.cover;
  const edge = slab ? h - slab.tall : h;
  const standing = s.features.filter((f) => f.z || f.what === 'fins');
  const front = (x: number, y: number): number => {
    const f = standing.find((o) => x > o.x0 - 0.15 && x < o.x1 + 0.15 && y > o.y0 - 0.15 && y < o.y1 + 0.15);
    return f ? f.z || reachOf(f) : slab && y > edge - 0.2 ? slab.out : k.kind === 'frame' || k.kind === 'loggia' ? 0.1 : 0;
  };
  if (roots.length) {
    const gone = ['board', 'brick', 'sheet', ...(k.grown > 0.5 ? ['dark'] : [])];
    const clear = [
      ...s.openings.filter((o) => !gone.includes(stateOf(o))).map((o) => (o.kind === 'door' ? { x0: o.x0 - 0.3, x1: o.x1 + 0.3, y0: 0, y1: o.y1 + 0.4 } : o)),
      ...s.features.filter((f) => ['house', 'gallery', 'escape'].includes(f.what)),
      ...s.openings.filter((o) => o.kind === 'french' && (did(o, 'closed') || did(o, 'screened'))).map((o) => ({ x0: o.x0 - 0.6, x1: o.x1 + 0.6, y0: 0, y1: h })),
    ];
    creeper(w, c.w, h, { ...coat, front, clear }, hash(c.cell * 4 + e, level, 69), hue);
  }
  for (const o of roots) {
    if (!o.up) continue;
    // Woody stems go up from the root; only the wall they stand on shows them.
    for (const [side, x, z] of [[1, c.wall.lx, c.wall.lz], [-1, c.wall.lx + c.wall.rx * c.w, c.wall.lz + c.wall.rz * c.w]] as const) {
      if (Math.hypot(o.x - x, o.z - z) > 1.2) continue;
      for (let i = 0; i < 3; i++)
        stem(w, (y) => {
          const t = (c.wall.y0 + y - o.y) / (o.long * (0.5 + 0.15 * i));
          const off = 0.12 + 0.1 * i + (0.3 + 0.8 * i) * t + 0.13 * Math.sin(y * 1.1 + i * 2 + level * 3.74);
          return t < 1 ? [side > 0 ? off : c.w - off, 0.045 * (1 - t) + 0.012] : null;
        }, h, (x_, y) => front(x_, y) + 0.05);
    }
  }
  const walk = s.features.find((f) => f.what === 'gallery');
  const drops = [...(slab ? between(c, standing).map(([x0, x1]) => ({ x0: x0 + 0.1, x1: x1 - 0.1, y: h - 0.04, z: slab.out })) : []), ...(walk ? [{ x0: walk.x0, x1: walk.x1, y: 0.02, z: reachOf(walk) + 0.02 }] : [])];
  for (const d of drops) {
    const n = Math.max(1, Math.round((d.x1 - d.x0) / 0.9));
    for (let i = 0; i < n; i++) {
      const x = d.x0 + ((d.x1 - d.x0) * i) / n;
      const v = grown(x + 0.45, d.y);
      const t = roll(c, e, level, 90 + i);
      if (v >= 0.12 && t <= v * 1.5) vineCurtain(w, x, d.y, d.z + 0.01, (d.x1 - d.x0) / n, 0.4 + 1.8 * v * t, hue * 7 + t * 3);
    }
  }
  const drain = c.frnd(e, 1) < 0.5;
  if (slab && level > 1 && k.grown > 0.35 && c.flush.down) {
    // Moss on the ledge of the storey below, thickest near the drain.
    const l = c.w * (0.15 + 0.5 * lush(drain ? 0 : c.w));
    const x = drain ? 0 : c.w - l;
    w.stream('detail').surface(Mat.moss, 0x6b7450, { wear: 0.7 }).quad([x, 0.014, slab.out - 0.02], [x + l, 0.014, slab.out - 0.02], [x + l, 0.03, 0], [x, 0.03, 0]);
  }
  if (c.grounded && c.w > 2.6 && c.frnd(e, 4) < 0.6) {
    const x = drain ? 0.14 : c.w - 0.14;
    const z = Math.max(front(x, 1), front(x, h)) + 0.08;
    standpipe(w, x, z, 0, h, 0.05, 0x7d7a70, Mat.galvanised);
    if (level < 4) w.decal('moss', x - 0.4, 0, x + 0.4, 0.6 + roll(c, e, level, 88), 0.004, { seed: roll(c, e, level, 89), opacity: 0.9 });
  }
  if (!standing.length && roll(c, e, level, 87) < 0.25 && level > 1) cableRun(w, [[0.2, edge - 0.12, 0.04], [c.w * (0.3 + 0.4 * roll(c, e, level, 86)), edge - 0.22, 0.04], [c.w - 0.2, edge - 0.1, 0.04]], 2, roll(c, e, level, 85));
}

/** Cables across the street, for a lamp or a line once. */
function strung(w: MeshWriter, { c, k, s }: Job): void {
  const e = c.wall.edge;
  const f = (n: number) => c.frnd(e, 20 + n);
  if (c.level !== 2 + Math.floor(3 * f(0)) || c.opposite < 2.5 || c.opposite > 10 || c.rise > 0 || c.wall.walkOut || f(1) > 0.4 + 0.6 * k.grown) return;
  for (let i = 0; i < 1 + Math.floor(3 * f(2) ** 1.5); i++) {
    const x = c.w * (0.18 + 0.64 * f(3 + i));
    if ([...s.features.filter((o) => o.z || reachOf(o)), ...s.openings.filter((o) => o.y1 > 2.8 || o.reach)].some((o) => x > o.x0 - 0.15 && x < o.x1 + 0.15)) continue;
    const ends = [[x, 2.95 - 0.3 * i, 0], [x + 2.4 * (f(6 + i) - 0.5), 2.7 + 0.4 * f(8 + i), c.opposite + 0.5]] as const;
    if (f(14 + i) < 0.4) festoon(w, ends[0], ends[1], 0.3 + 0.4 * f(10 + i), f(12 + i));
    else garland(w, ends[0], ends[1], 0.2 + 0.5 * f(10 + i), f(12 + i), 0.4 + 0.6 * k.grown);
  }
}

/** Where no door has a lamp, one hangs out of the leaves over the path. */
function pathLight(w: MeshWriter, { c, s: { openings } }: Job): void {
  if (c.opposite < 2.5 || c.rise > 0.3 || openings.some((o) => o.kind === 'door')) return;
  const [a, b] = between(c, openings.filter((o) => o.y1 > 2.2)).reduce((p, q) => (q[1] - q[0] > p[1] - p[0] ? q : p), [0, 0]);
  if (b - a > 0.6) doorLight(w, c, (a + b) / 2, 2.6, 0.12, c.frnd(c.wall.edge, 90), 240, 1);
}

/** Beds of old planks and sheet steel along the wall, water butts, weeds where the wall meets the ground. */
function foot(w: MeshWriter, { c, k, s: { openings }, coat, lush }: Job): void {
  if (c.opposite < 3.5 || c.rise > 0.3) return;
  const e = c.wall.edge;
  const shut = openings.filter((o) => o.y0 < 0.3).map((o) => [o.x0 - 0.35, o.x1 + 0.35] as const).sort((a, b) => a[0] - b[0]);
  let x = 0.2;
  let i = 0;
  for (const [a, b] of [...shut, [c.w - 0.2, c.w] as const]) {
    // Creepers from the beds, as high as somebody has strung wires for them; pots on brackets.
    const t = c.frnd(e, 34 + i);
    if (a - x > 1.5 && t < 0.2 + 0.3 * k.grown && coat.cover((a + x) / 2, 1) < 0.1) ivyPatch(w, x, 0, Math.min(a, x + 1.4 + 2 * t * 2), 1.5 + 1.8 * c.frnd(e, 40 + i), 0, t);
    else if (a - x > 0.9 && t > 0.45) hanging(w, x + 0.3 + (a - x - 0.6) * c.frnd(e, 46 + i), t);
    for (; a - x > 0.7 && i < 6; i++) {
      const s = c.rnd(80 + e * 9 + i);
      const long = Math.min(a - x, 0.9 + 1.9 * c.rnd(85 + e * 7 + i));
      const l = lush(x);
      if (s < 0.56 && long > 1.1) bed(w, x, 0, 0.12, long, 0.42 + 0.25 * s, 0.25 + 0.4 * c.rnd(86 + e * 7 + i), s, l, s < 0.2);
      else if (s < 0.68) {
        w.prop('barrel_plastic', x + 0.35, 0, 0.42, { yaw: s * 9, seed: s, tint: drumTint(s), wear: 0.9 });
        if (long > 1.2) w.prop('barrel_rusty', x + 1, 0, 0.4, { yaw: s * 5, seed: s });
      } else if (s < 0.8) {
        w.prop(s < 0.74 ? 'potted_plant_tall' : 'potted_plant_broad', x + 0.35, 0, 0.35, { yaw: s * 6, seed: s });
        fern(w, x + 0.9, 0, 0.22, s * 3, 0.9);
      } else if (s < 0.9) hedgeRow(w, x, x + long, 0, 0.16, s, 0.6 + 0.4 * l);
      x += long + 0.15;
    }
    x = Math.max(x, b);
  }
}

/** Pot on a bracket at a lintel's height. */
function hanging(w: MeshWriter, x: number, seed: number): void {
  rust(w.stream('detail')).box(x - 0.012, 2.72, 0, x + 0.012, 2.745, 0.42, 'k').tube([[x, 2.5, 0.01], [x, 2.72, 0.3]], 0.008, 3).box(x - 0.006, 2.5, 0.36, x + 0.006, 2.72, 0.372, 'tb');
  pot(w, x, 2.27, 0.366, 0.6, seed * 7 % 1 < 0.5 ? 0x8a5f48 : 0x5f6a62);
  fern(w, x, 2.48, 0.366, seed, 0.75);
  if (seed * 13 % 1 < 0.6) vineCurtain(w, x - 0.2, 2.5, 0.5, 0.4, 0.55, seed);
}

/** Raised bed: boards or rusted plates between posts, thick growth on top. Origin at its left back corner. `lamp`: a grow lamp hangs over it. */
export function bed(w: MeshWriter, x: number, y: number, z: number, long: number, deep: number, tall: number, seed: number, lush: number, lamp = false): void {
  if (lamp) {
    const [top, m] = [y + tall + 1.25, z + deep / 2];
    const ends = [x + 0.06, x + long - 0.06] as const;
    rust(w.stream('detail'));
    for (const p of ends) w.box(p - 0.015, y + tall - 0.1, m - 0.015, p + 0.015, top + 0.06, m + 0.015, 'b');
    w.surface(Mat.galvanised, 0x8a877c, { wear: 0.9 }).box(x, top + 0.02, m - 0.06, x + long, top + 0.06, m + 0.06, '');
    w.surface(Mat.neon, GROW, { glow: 0.52 }).tube([[ends[0] + 0.05, top, m], [ends[1] - 0.05, top, m]], 0.016, 5);
    tubeLight(w, [ends[0] + 0.05, top - 0.02, m], [ends[1] - 0.05, top - 0.02, m], GROW, 0.52, 0.024, { range: 4 });
  }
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
