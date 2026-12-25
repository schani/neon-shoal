import { Mat, type MeshWriter } from '../../../../engine';
import type { WallCtx } from '../../context';
import { type Act, did, type EventRule, type Feature, type FeatureRule, lerp, litness, type Rules, type Slice, type ZoneRule } from '../../plan';
import { barsUp, batten, bulb, type Choices, FLUORESCENT, glazing, mixColor, nook, roomBehind, shade, signCase, signSeed, signStack, TUNGSTEN, wallSign } from '../common';
import { ledge } from '../common/ledges';
import { type Lot, pick, type Tower } from './house';
import type { Room } from './rooms';
import { EVENTS, family, type Light, OPENINGS } from './rules';

/** Kitchens, bathrooms and lifts on the walls towards the neighbours. */
const FLANKS: Choices<ZoneRule<Light>> = [
  [{ bay: [1.4, 2.5], uneven: 0.9, pier: [0.3, 1], order: 'columns', odd: 0.24, align: [0, 1], fill: [['small', 3.4], [null, 0.5], ['slot', 1], ['wide', 1.2]] }, 2],
  [{ bay: [2, 3.2], uneven: 0.8, pier: [0.3, 1], order: 'columns', odd: 0.24, align: [0, 1], fill: [['landing', 1.6], ['small', 2], ['strip', 1.6], ['wide', 1], [null, 0.4]] }, 1.6],
  [{ bay: [2.6, 5], uneven: 0.8, pier: [0.3, 0.9], order: 'rows', odd: 0.3, align: [0, 1], fill: [['strip', 3], ['louvre', 1.4], ['wide', 1.6]] }, 1.2],
  [{ bay: [1.5, 2.4], uneven: 0.6, pier: [0.3, 0.8], order: 'free', align: [0, 1], fill: [['small', 3], ['wide', 2], ['tall', 1.4], ['slot', 0.6], [null, 0.5]] }, 1.6],
];
const BACKS: Choices<ZoneRule<Light>> = [
  [{ bay: [1.4, 2.2], uneven: 0.8, pier: [0.3, 0.9], order: 'columns', odd: 0.24, align: [0, 1], fill: [['small', 4], ['landing', 1.4], [null, 0.4], ['wide', 1.2]] }, 1.4],
  [{ bay: [1.8, 3], uneven: 0.7, pier: [0.3, 0.8], order: 'free', align: [0, 1], fill: [['small', 2.4], ['strip', 1.6], ['landing', 1.4], ['wide', 1.4]] }, 1],
];
/** The bar with the view. */
const CROWNS: Choices<ZoneRule<Light>> = [
  [{ bay: [4, 9], uneven: 0.4, pier: [0.2, 0.4], order: 'rows', across: true, fill: [['glass', 2], ['deck', 1.4], ['louvre', 0.8]] }, 2],
  [{ bay: [1.8, 3], uneven: 0.6, pier: [0.3, 0.7], order: 'columns', odd: 0.1, fill: [['strip', 2], ['tall', 2], ['wide', 1]] }, 1.4],
];

const HUNG: readonly FeatureRule<Light>[] = [
  { what: 'duct', chance: 0.36, on: ['side', 'rear'], width: [0.4, 0.6], storeys: [3, 14], clears: true, inset: [0.2, 1.4] },
  { what: 'duct', chance: 0.3, on: ['side', 'rear'], width: [0.3, 0.4], storeys: [2, 8], share: 0.5, clears: true, inset: [0.2, 1.4] },
  { what: 'duct', chance: 0.3, on: ['front'], width: [0.3, 0.4], storeys: [2, 8], share: 0.5, clears: true, inset: [0.2, 1.4] },
  { what: 'riser', chance: 0.8, width: [0.24, 0.3], storeys: [3, 24], share: 0.8, clears: true },
  { what: 'riser', chance: 0.5, on: ['side', 'rear'], width: [0.24, 0.3], storeys: [2, 12], share: 0.7, clears: true },
  { what: 'mural', chance: 0.4, on: ['side', 'rear'], width: [2, 3.6], storeys: [2, 5], clears: true },
  { what: 'box', chance: 0.4, on: ['side', 'rear'], width: [1.4, 2.8], storeys: [1, 4], share: 0.36, push: [0.3, 0.8], inset: [0.1, 0.8] },
  { what: 'parcel', chance: 0.4, on: ['side', 'rear'], bays: [1, 2], storeys: [1, 6], share: 0.4, inset: [0, 0.8] },
  { what: 'lanterns', chance: 0.4, on: ['front'], width: [1.6, 4.5], storeys: [1, 1], share: 0.24 },
  { what: 'sheet', chance: 0.6, on: ['side', 'rear'], width: [0.8, 3.4], storeys: [1, 3], share: 0.4, inset: [0.3, 1.5] },
];
const HOMELY = ['futon', 'tin', 'pots', 'blind', 'rail', 'painted', 'meters'];
/** Nobody airs a bed above a bar. */
const TENANTS: readonly EventRule<Light>[] = EVENTS.filter((e) => !HOMELY.includes(e.what)).map((e) => (e.what === 'lamp' ? { ...e, weight: 0.7 } : e));

/** Steel sashes came in more sizes than joiners' ones. */
const SASHES: Rules<Light>['openings'] = {
  ...OPENINGS,
  small: { ...OPENINGS.small, width: [0.4, 1.35], sill: [0.5, 1.6], head: [1.8, 2.8] },
  wide: { ...OPENINGS.wide, width: [1.1, 2.6], sill: [0.35, 1.1], head: [1.85, 2.75] },
};

const tower = (middle: Choices<ZoneRule<Light>>, features: readonly FeatureRule<Light>[] = [], more: Partial<Rules<Light>> = {}): Rules<Light> =>
  family(middle, [...features, ...HUNG], { zones: { middle, top: CROWNS, side: FLANKS, rear: BACKS }, openings: SASHES, events: TENANTS, steady: 0.5, altered: 0.6, added: [0.44, 0.5], ...more });

export const TOWER_RULES: Record<Tower, Rules<Light>> = {
  /** A landing on the street beside every bar. */
  stairs: tower([
    [{ bay: [1.4, 3.6], uneven: 1, pier: [0.2, 0.4], order: 'columns', odd: 0.06, fill: [['glass', 3], ['landing', 3], ['tall', 0.6]] }, 3],
    [{ bay: [2, 4.4], uneven: 0.9, pier: [0.24, 0.5], order: 'columns', odd: 0.08, fill: [['strip', 4], ['landing', 2.4], ['small', 0.5]] }, 2],
  ]),
  /** Glass from wall to wall, and on each parapet the name of whoever is behind it. */
  boards: tower(
    [
      [{ bay: [4, 9], uneven: 0.5, pier: [0.2, 0.4], order: 'rows', odd: 0.04, across: true, fill: [['glass', 1]] }, 3],
      [{ bay: [2.4, 4.6], uneven: 0.9, pier: [0.2, 0.4], order: 'columns', odd: 0.05, fill: [['glass', 4], ['slot', 1]] }, 3],
    ],
    [{ what: 'board', chance: 1, on: ['front'], width: [3, 9], storeys: [1, 1], share: 0.86 }],
  ),
  /** One sash like the other, as in an office of the sixties. */
  sashes: tower([
    [{ bay: [1.1, 1.6], uneven: 0.15, pier: [0.3, 0.5], order: 'columns', odd: 0.06, fill: [['tall', 7], [null, 0.2]] }, 3],
    [{ bay: [1.5, 2.6], uneven: 0.9, pier: [0.3, 0.8], order: 'columns', odd: 0.08, align: [0.2, 0.8], fill: [['tall', 4], ['slot', 1], ['wide', 1]] }, 2],
  ]),
  /** Brick, with iron shutters against the fire next door. */
  vaults: tower(
    [
      [{ bay: [1.4, 2.2], uneven: 0.4, pier: [0.5, 1], order: 'columns', odd: 0.1, fill: [['vault', 4], ['tall', 1]] }, 3],
      [{ bay: [2.4, 4], uneven: 0.7, pier: [0.5, 1], order: 'columns', odd: 0.1, fill: [['vault', 3], ['strip', 2]] }, 2],
    ],
    [{ what: 'escape', chance: 0.8, on: ['side', 'rear'], width: [2.5, 3.3], storeys: [4, 12] }],
  ),
  /** The only stairs climb the front. */
  flights: tower(
    [[{ bay: [1.7, 2.6], uneven: 0.5, pier: [0.3, 0.7], order: 'columns', odd: 0.14, align: [0.2, 0.8], fill: [['wide', 3], ['strip', 2], ['small', 1]] }, 3]],
    [{ what: 'escape', chance: 1, on: ['front'], width: [2.6, 3.3], storeys: [4, 14] }],
  ),
  /** Rooms that want no daylight. */
  louvres: tower([
    [{ bay: [2.8, 6], uneven: 0.7, pier: [0.2, 0.4], order: 'rows', odd: 0.1, fill: [['louvre', 4], ['glass', 1]] }, 3],
    [{ bay: [1.6, 3], uneven: 0.9, pier: [0.24, 0.5], order: 'columns', odd: 0.06, fill: [['louvre', 3], ['slot', 1], ['strip', 1.4]] }, 3],
  ]),
  /** A frame, and metal rooms hung on it by whoever rented the floor. */
  pods: tower(
    [[{ bay: [1.9, 2.8], uneven: 0.5, pier: [0.2, 0.4], order: 'free', align: [0, 1], fill: [['wide', 3], ['small', 1.4], ['strip', 2.4], ['slot', 0.5]] }, 3]],
    [
      { what: 'box', chance: 1, on: ['front'], width: [2.2, 4], storeys: [1, 1], share: 0.9, push: [0.35, 0.8], inset: [0.12, 0.3] },
      { what: 'box', chance: 0.4, on: ['side'], width: [1.8, 3], storeys: [1, 2], share: 0.4, push: [0.3, 0.6], inset: [0.12, 0.3] },
    ],
  ),
  /** Every floor open to the air behind a parapet. */
  decks: tower([
    [{ bay: [4, 9], uneven: 0.6, pier: [0.2, 0.4], order: 'rows', odd: 0.06, fill: [['deck', 1]] }, 3],
    [{ bay: [2.4, 4.4], uneven: 0.8, pier: [0.2, 0.5], order: 'columns', odd: 0.06, fill: [['deck', 4], ['slot', 1.2], ['strip', 1]] }, 3],
  ]),
};

type Draw = (w: MeshWriter, c: WallCtx, o: Room, lot: Lot) => void;

/** Shutters rolled down over a front that is not let, one of them not quite. */
export function closed(w: MeshWriter, o: Room, { r }: Act, lot: Lot): void {
  const z = o.z - o.reveal + 0.03;
  const n = Math.max(1, Math.round((o.x1 - o.x0) / (1.7 + r(100))));
  const color = mixColor(lot.paint, 0x9a9a94, 0.5 + 0.4 * r(101));
  for (let i = 0; i < n; i++) {
    const [x0, x1] = [lerp([o.x0, o.x1], i / n), lerp([o.x0, o.x1], (i + 1) / n)];
    const y = o.y0 + (r(102 + i) < 0.25 ? 0.2 + 0.4 * r(110 + i) : 0);
    if (y > o.y0) w.stream('core').surface(Mat.darkMetal, 0x0e0e0e).rect(x0, o.y0, x1, y, z - 0.03);
    w.stream('core').surface(Mat.shutter, shade(color, 0.16 * (r(118 + i) - 0.5)), { wear: 0.8 }).rect(x0 + 0.03, y, x1 - 0.03, o.y1, z);
    w.surface(Mat.chippedPaint, shade(color, -0.3), { wear: 0.8 }).box(x1 - 0.03, o.y0, z - 0.03, x1 + 0.03, o.y1, z + 0.04, 'ktb');
  }
}

/** Light on the stairs, all night. */
export const slot: Draw = (w, _c, o, lot) => {
  const block = lot.rnd(100) < 0.5;
  w.stream('core').surface(block ? Mat.glassBlock : Mat.glassFrosted, block ? 0xd8ffe6 : 0x9a978c, { seed: 0.99, glow: 0.1 + 0.06 * o.r(20), wear: 0.8 }).rect(o.x0, o.y0, o.x1, o.y1, o.z - o.reveal + 0.02);
};

/** Blades of metal before a window that nobody is to look into. */
export const louvre: Draw = (w, _c, o, lot) => {
  const { z, r } = o;
  const back = z - o.reveal;
  glazing(w, o, back, { frame: 0x2a2c2e, seed: litness(o), wear: 0.8, mat: Mat.glassFrosted });
  const color = mixColor(lot.paint, pick([0x8d8f8c, 0x4a4c4e, 0x9a8a6c], lot.rnd(101)), 0.7);
  w.stream('detail').surface(Mat.chippedPaint, color, { wear: 0.5 });
  const pitch = 0.13 + 0.09 * lot.rnd(102);
  const [part, shut] = [did(o, 'half') ?? did(o, 'split'), did(o, 'reduced')];
  const from = part ? lerp([o.y0, o.y1], 0.25 + 0.4 * part.r(100)) : o.y0;
  for (let y = from; y < o.y1 - 0.02; y += pitch) w.quad([o.x0, y, z + 0.01], [o.x1, y, z + 0.01], [o.x1, y + pitch * (shut ? 0.98 : 0.6), back + 0.05], [o.x0, y + pitch * (shut ? 0.98 : 0.6), back + 0.05]);
  const n = Math.max(1, Math.round((o.x1 - o.x0) / (0.9 + 0.6 * lot.rnd(103))));
  for (let i = 0; i <= n; i++) {
    const x = lerp([o.x0 + 0.02, o.x1 - 0.02], i / n);
    w.box(x - 0.02, o.y0, back + 0.02, x + 0.02, o.y1, z + 0.02, 'ktb');
  }
  if (r(21) < 0.3) w.decal('rust', o.x0 + 0.1, o.y0 - 0.8, o.x0 + 0.4, o.y0, z, { seed: r(22) });
};

/** A bar that has done without its front wall: parapet, stools, a string of lamps. */
export const deck: Draw = (w, c, o, lot) => {
  const { r, z } = o;
  const [span, DEEP] = [o.x1 - o.x0, 1 + 0.3 * lot.rnd(59)];
  const front = z - o.reveal;
  const seed = litness(o);
  const frame = shade(lot.paint, -0.2);
  const top = 0.88 + 0.2 * lot.rnd(62);
  const wall = () => w.stream('core').surface(lot.rnd(104) < 0.5 ? lot.main.mat : Mat.castConcrete, lot.rnd(104) < 0.5 ? lot.main.color : 0x9a968e, { wear: 0.8 });
  const shut = did(o, 'shut');
  if (shut || did(o, 'glassed') || roomBehind(c, { x0: o.x0 - 0.25, x1: o.x1 + 0.25, y0: 0, y1: 1 }, DEEP + o.reveal) < DEEP + o.reveal) {
    wall().rect(o.x0, o.y0, o.x1, top, z - 0.05);
    return shut ? closed(w, { ...o, y0: top }, shut, lot) : glazing(w, { ...o, y0: top }, z - 0.08, { frame, seed, wear: 0.6 });
  }
  nook(w, { x0: o.x0, x1: o.x1, y0: o.y0, y1: o.y1, z0: front, depth: DEEP, wall: Mat.plaster, wallColor: mixColor(lot.paint, 0x7a6a58, 0.5), floor: Mat.concreteFloor, floorColor: 0x5d5a54 });
  const back = front - DEEP + 0.03;
  const n = Math.max(2, Math.round(span / (0.9 + 0.5 * lot.rnd(60))));
  for (let i = 0; i < n; i++) glazing(w, { x0: lerp([o.x0, o.x1], i / n) + 0.04, x1: lerp([o.x0, o.x1], (i + 1) / n) - 0.03, y0: 0.05, y1: 2.15 }, back, { frame, seed: Math.max(0, seed - (r(140 + i) < 0.3 ? 0.4 : 0)), wear: 0.5 });
  if (lot.rnd(105) < 0.55) {
    wall().box(o.x0, o.y0, z - 0.14, o.x1, top, z - 0.01, 'blr');
    if (r(23) < 0.6 && c.opposite >= 3) wallSign(w, 'wide', signSeed(c, 80 + c.level * 4 + c.wall.edge), lerp([o.x0, o.x1], 0.3 + 0.4 * r(24)), 0.2, top - 0.3, span - 0.3, c.swatch.neon, 0.36, z, { tags: ['drink', 'food', 'play'], color: undefined });
  } else {
    w.stream('detail').surface(Mat.chippedPaint, lot.paint, { wear: 0.8 });
    barsUp(w, o.x0 + 0.05, o.x1 - 0.05, o.y0 + 0.05, top, z - 0.06, 0.11 + 0.04 * lot.rnd(64), 0.014);
    w.box(o.x0, top, z - 0.1, o.x1, top + 0.045, z - 0.02, 'klr');
  }
  for (let i = 0, x = o.x0 + 0.35 + 0.5 * r(25); x < o.x1 - 0.3 && i < 6; i++, x += 0.55 + 0.9 * r(26 + i)) w.prop(r(32 + i) < 0.75 ? 'stool_plastic' : 'crate_plastic_red', x, o.y0, front - 0.32, { yaw: 6 * r(38 + i), seed: r(44 + i), wear: 0.7 });
  const rolled = did(o, 'rolled');
  if (rolled) {
    const m = Math.max(1, Math.round(span / (1 + 0.6 * rolled.r(100))));
    w.stream('core').surface(Mat.fabric, mixColor(0xa89a78, lot.paint, 0.4 * rolled.r(102)), { wear: 0.7 });
    for (let i = 0; i < m; i++) if (rolled.r(103 + i) < 0.8) w.box(lerp([o.x0, o.x1], i / m) + 0.03, lerp([top - 0.1, o.y1 - 0.3], rolled.r(111 + i) ** 1.5), z - 0.17, lerp([o.x0, o.x1], (i + 1) / m) - 0.03, o.y1, z - 0.15, 't');
  }
  if (seed < 0.4) return;
  if (r(27) < 0.35) return batten(w, lerp([o.x0, o.x1], 0.5), o.y1 - 0.01, front - DEEP * 0.5, Math.min(1.1, span - 0.3), { color: r(28) < 0.5 ? TUNGSTEN : FLUORESCENT, light: c.level < 10 });
  const k = Math.max(2, Math.round(span / (0.5 + 0.4 * r(29))));
  for (let i = 0; i < k; i++) w.prop('bulb_bare', lerp([o.x0, o.x1], (i + 0.5) / k), o.y1 - 0.01, front - 0.3, { glow: 0.85 });
  if (c.level < 10) bulb(w, lerp([o.x0, o.x1], 0.5), o.y1 - 0.35, front - 0.3, TUNGSTEN, 24 * k, { w: 0.5, range: 6, shadow: 0.3 });
};

/** Panel under the windows of the next floor, as wide as its bar, with the name on it. */
export function board(w: MeshWriter, c: WallCtx, g: Feature<Light>, lot: Lot): void {
  const { x0, x1, r } = g;
  const [y0, y1] = [c.h - 0.5 - 0.16 * lot.rnd(106), c.h + 0.06];
  if (c.opposite < 3.4 || c.rise > 0 || !c.above || !c.flush.up || x1 - x0 < 1.5) return;
  w.stream('core').surface(pick([Mat.metal, Mat.chippedPaint, Mat.boxProfile], r(100)), mixColor(pick([0x2c2f33, 0x8d8a82, 0x5a3a34, 0x30434a], r(101)), lot.paint, 0.25), { wear: 0.55 }).box(x0, y0, 0, x1, y1, 0.07, 'k');
  wallSign(w, 'wide', signSeed(c, 90 + c.level * 3 + c.wall.edge), lerp([x0, x1], 0.32 + 0.36 * r(102)), y0 + 0.05, y1 - y0 - 0.1, (x1 - x0) * 0.92, c.swatch.neon, r(103) < 0.85 ? 0.38 : 0, 0.075, { tags: ['drink', 'food', 'play', 'stay'], color: undefined });
}

/** Names over one another up the corner, a box for each floor that has a tenant. */
export function directory(w: MeshWriter, c: WallCtx, lot: Lot): void {
  const e = c.wall.edge;
  if (c.building.aspects[e] !== 'front' || c.opposite < 4.5 || c.rise > 0) return;
  if (c.level % 3 !== 2 || c.frnd(e, 541 + c.level) > 0.85 - 0.03 * c.level) return;
  const left = c.wall.left !== 'concave' && (c.wall.right === 'concave' || lot.rnd(24) < 0.5);
  if (!left && c.wall.right === 'concave') return;
  const floors = Math.min(lot.to - c.level + 1, 3);
  const [seed, x, reach] = [signSeed(c, e * 31 + c.level), left ? 0.2 : c.w - 0.2, Math.min(1.35, c.opposite * 0.22)];
  const top = floors * c.h - 0.5;
  // One case for the whole house, or a blade from each tenant, or both.
  const tall = c.frnd(e, 560 + c.level) < 0.5 ? signCase(w, seed, x, 0.3, Math.min(Math.floor((top - 0.3) / 0.36), 5 + Math.floor(6 * lot.rnd(26))), reach * (0.85 + 0.3 * lot.rnd(27)), 0.05, { tags: ['food', 'drink', 'play', 'health', 'stay'] }) + 0.3 : 0;
  if (top - tall > 1.2) signStack(w, (seed + 0.31) % 1, x, 0.25 + tall, top, reach, c.swatch.neon, 0.05);
}

/** Edges of the slabs, where this builder let them show. */
export function slabs(w: MeshWriter, s: Slice<Light>, lot: Lot): void {
  const { c } = s;
  const v = (k: number) => lot.rnd(110 + k);
  if (lot.kind === 'boards' || (v(0) < 0.3 && lot.kind !== 'decks')) return;
  w.stream('core').surface(Mat.stainedConcrete, mixColor(0x8f8b82, lot.main.color, 0.3 * v(3)), { wear: 0.85 });
  ledge(w, s, c.h - 0.1 - 0.16 * v(1), c.h, lot.kind === 'decks' ? 0.1 + 0.16 * v(2) : 0.03 + 0.08 * v(2), 0.015);
}
