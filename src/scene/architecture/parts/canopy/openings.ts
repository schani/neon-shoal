import { Mat, type MeshWriter } from '../../../../engine';
import type { WallCtx } from '../../context';
import { did, litness, window } from '../../plan';
import { barsUp, canvasAwning, cloth, downlight, FLUORESCENT, grille, type Hole as Rect, holedWall, hood, laundry, mixColor, shade, sill, slats, tubeLight, TUNGSTEN } from '../common';
import { glazing } from './glass';
import { concrete, drumTint, GROW, lampOf, type Look, type Rail, rust } from './look';
import { bush, fern, hedgeRow, vineCurtain } from './plants';
import type { Fill, Hole } from './rules';

/** An opening's surroundings, and stable 0..1 values. `lush`: how well plants do here, 0..1. */
export interface Spot {
  c: WallCtx;
  k: Look;
  lush: number;
  /** Height of the slab edge at the ceiling. */
  slab: number;
  r(n: number): number;
}
/** Slab with a railing, and what became of the space behind it. */
export interface Tray {
  x0: number;
  x1: number;
  reach: number;
  rail: Rail;
  use: 'open' | 'beds' | 'glazed' | 'screen' | 'laundry';
  /** Whether it stops at its left and right. */
  ends: readonly [boolean, boolean];
}

const WHOLE = { l: false, r: false, u: false, d: false };

type State = 'window' | 'glass' | 'louvre' | 'block' | 'brick' | 'infill' | 'board' | 'sheet' | 'dark' | 'loggia' | 'door' | 'shutter';
const BUILT: Readonly<Record<Fill, State>> = {
  window: 'window', pair: 'window', bath: 'window', wide: 'window', cell: 'window', band: 'window', bay: 'infill', glass: 'glass', house: 'glass', loggia: 'loggia', french: 'window', entry: 'door', stair: 'block', shaft: 'louvre', shutter: 'shutter', store: 'glass', door: 'door',
};
const BECAME: Readonly<Record<string, State>> = { bricked: 'brick', boarded: 'board', nailed: 'board', sheeted: 'sheet', louvred: 'louvre', blocked: 'block', ruined: 'dark', glazed: 'glass', walled: 'infill' };
/** What an opening is by now. */
export const stateOf = (o: Hole): State => {
  if (o.kind === 'loggia' && did(o, 'closed')) return 'glass';
  for (const a of o.acts) if (BECAME[a.what]) return BECAME[a.what]!;
  return BUILT[o.kind];
};

/** The racks are worked in shifts: more people are up at night than elsewhere. */
const onShift = (o: Hole): Hole => ({ ...o, tenant: { ...o.tenant, lit: 0.2 + 0.8 * o.tenant.lit } });

/** What closes an opening. The writer's frame lies in the plane of the wall around it. */
export function fill(w: MeshWriter, opening: Hole, s: Spot): void {
  const o = onShift(opening);
  const { c, k, r } = s;
  const z = -o.reveal;
  const tall = o.y1 - o.y0;
  const { on } = o;
  switch (stateOf(o)) {
    case 'window':
      window(w, c, o, look(k, o));
      break;
    case 'glass': {
      const many = o.kind === 'house';
      const lamp = o.r(103) < (many ? 0.92 : 0.8) && r(3) < 0.88 ? lampOf(k, o.r(104)) : null;
      w.push().translate(0, 0, z + 0.05);
      glazing(w, o.x0, o.y0, o.x1, o.y1, { lamp, rnd: r, broken: 0.04 + 0.24 * k.grown * o.r(105), pane: 0.42 + 0.4 * o.r(106), shine: !many || (c.level & 1) === 0 });
      // Floors behind the glass.
      if (many && on.d) rust(w.stream('detail')).box(o.x0, 0, 0, o.x1, 0.16, 0.1, 'klr');
      w.pop();
      if (!on.d && o.y0 > 0.1 && !many) sill(w, o, 0, k.frameColor, r(6), k.frame);
      break;
    }
    case 'louvre':
      blades(w, o, z, o.r(107));
      break;
    case 'block':
      w.stream('core').surface(Mat.glassBlock, r(8) < 0.2 ? 0xffdcb0 : 0xc9d6c4, { seed: o.use === 'common' && o.r(108) < 0.7 ? 0.97 : litness(o), wear: 0.8 }).rect(o.x0, o.y0, o.x1, o.y1, z + 0.02);
      break;
    case 'dark':
      ruin(w, o, s);
      break;
    case 'brick':
      w.stream('core').surface(r(10) < 0.6 ? Mat.brick : r(10) < 0.8 ? Mat.concrete : Mat.peelingPlaster, r(10) < 0.6 ? 0x8f7468 : 0x86857b, { wear: 0.9 }).rect(o.x0, o.y0, o.x1, o.y1, z);
      if (tall > 0.8 && r(11) < 0.3) w.prop(r(12) < 0.5 ? 'vent_fan' : 'vent_grille', (o.x0 + o.x1) / 2, o.y1 - 0.4, z, { seed: r(13), wear: 0.9 });
      break;
    case 'infill':
      infill(w, o, s);
      break;
    case 'board':
      boarded(w, o, s);
      break;
    case 'sheet':
      sheeted(w, o, s);
      break;
    case 'shutter':
      w.stream('core').surface(Mat.shutter, mixColor(did(o, 'repainted') ? shade(k.paint, 0.2 - 0.5 * r(19)) : k.paint, 0x77756a, 0.5), { wear: 1 });
      slats(w, o.x0, 0, o.x1, o.y1, z + 0.06);
      w.stream('detail').surface(Mat.galvanised, 0x85827a, { wear: 1 }).box(o.x0, o.y1 - 0.24, z, o.x1, o.y1, 0.03, 'kt');
      if (r(14) < 0.6) w.decal('tag', o.x0 + 0.15, 0.5, o.x0 + 1.3, 1.5, z + 0.065, { seed: r(15) });
      w.decal('rust', o.x0, 0, o.x1, 0.8, z + 0.065, { seed: r(16) });
      break;
    case 'door':
      door(w, o, s, o.kind === 'door' && c.door);
      break;
    case 'loggia':
      loggia(w, o, s);
  }
}

/** Steel windows as the estate had them, a pane or two to the metre. */
export const look = (k: Look, o: Pick<Hole, 'x0' | 'x1' | 'kind'>) => ({
  frame: k.sash,
  bar: 0.05,
  cols: Math.max(1, Math.round((o.x1 - o.x0) / (0.55 + 0.6 * k.rnd(160)))),
  rows: o.kind === 'bath' ? 1 : k.rnd(161) < 0.45 ? 2 : 1,
  sill: k.rnd(162) < 0.7 ? k.frameColor : undefined,
  hood: k.rnd(163) < 0.3 && o.kind !== 'cell' && o.kind !== 'band' ? k.frameColor : undefined,
  hoodReach: 0.14 + 0.24 * k.rnd(164),
  panel: o.kind === 'french' ? { mat: Mat.chippedPaint, color: k.paint, wear: 1 } : undefined,
});

/** Slats of bent sheet in a frame, some missing. */
function blades(w: MeshWriter, o: Rect, z: number, seed: number): void {
  w.stream('core').surface(Mat.rubber, 0x0c0e0c, { wear: 1 }).rect(o.x0, o.y0, o.x1, o.y1, z + 0.005);
  w.surface(seed < 0.5 ? Mat.galvanised : Mat.chippedPaint, seed < 0.5 ? 0x8b897e : 0x5f6a5c, { wear: 0.95 });
  const n = Math.max(3, Math.round((o.y1 - o.y0) / 0.17));
  const h = (o.y1 - o.y0) / n;
  for (let i = 0; i < n; i++) {
    if ((seed * 97 + i * 0.377) % 1 < 0.08) continue;
    const y = o.y0 + i * h;
    w.quad([o.x0, y, z + 0.1], [o.x1, y, z + 0.1], [o.x1, y + h * 0.95, z + 0.02], [o.x0, y + h * 0.95, z + 0.02]);
  }
  rust(w.stream('detail'));
  for (const x of [o.x0, o.x1 - 0.05]) w.box(x, o.y0, z, x + 0.05, o.y1, z + 0.13, 'ktb');
}

/** Room nobody lives in: open to the rain, and to whatever grows there. */
function ruin(w: MeshWriter, o: Hole, { c, lush, r }: Spot): void {
  const z = -o.reveal;
  w.stream('core').surface(Mat.rubber, 0x090b09, { wear: 1 }).rect(o.x0, o.y0, o.x1, o.y1, z);
  const wide = o.x1 - o.x0;
  hedgeRow(w, o.x0 + 0.1, o.x1 - 0.1, o.y0, -0.16, r(20), 0.9 + 0.5 * lush);
  if (wide > 1.2) w.prop(r(21) < 0.5 ? 'fern_large' : 'shrub', o.x0 + wide * (0.3 + 0.4 * r(22)), o.y0, -0.3, { yaw: r(22) * 6, seed: r(21), scale: 0.8 });
  if (lush > 0.3) vineCurtain(w, o.x0 + wide * 0.4 * r(23), o.y1, -0.06, wide * (0.3 + 0.3 * lush), (o.y1 - o.y0) * (0.25 + 0.4 * lush), r(24));
  if (o.y0 < 0.3 && c.level > 1) {
    // A rail across, so that nobody falls out.
    rust(w.stream('detail'));
    for (const y of [o.y0 + 0.5, o.y0 + 1]) w.box(o.x0, y, -0.08, o.x1, y + 0.035, -0.045, 'klr');
  }
}

/** Wall of whatever was to hand, with a smaller window left in it. */
function infill(w: MeshWriter, o: Hole, s: Spot): void {
  const { c, k, r } = s;
  const z = -o.reveal;
  const [wide, tall] = [o.x1 - o.x0, o.y1 - o.y0];
  const t = r(30);
  const [mat, tint] = t < 0.28 ? [Mat.brick, 0x8f7568] : t < 0.5 ? [k.other, k.otherColor] : t < 0.66 ? [Mat.concrete, 0x84847a] : t < 0.8 ? [Mat.peelingPlaster, shade(k.infillColor, 0.1)] : t < 0.9 ? [k.cladding, k.claddingColor] : [Mat.plywood, 0x887b65];
  const a = Math.min(wide * (0.35 + 0.5 * r(31)), 2.2);
  const [x, y] = [o.x0 + (wide - a) * (0.08 + 0.84 * r(32)), o.y0 + 0.75 + 0.3 * r(33)];
  const hole = { x0: x, x1: x + a, y0: y, y1: Math.min(o.y1 - 0.12, y + 0.9 + 0.6 * r(34)) };
  w.stream('core').surface(mat, tint, { wear: 0.9 });
  holedWall(w, o.x0, o.y0, o.x1, o.y1, tall > 1.6 && a > 0.5 && r(35) < 0.86 ? [hole] : [], 0.1, z);
  if (tall > 1.6 && a > 0.5 && r(35) < 0.86) {
    window(w, c, { ...o, ...hole, kind: 'window', z, reveal: 0.1, on: WHOLE }, { ...look(k, { ...hole, kind: 'window' }), sill: 0x8a887d, hood: undefined });
    if (r(38) < 0.3) grille(w, hole, z + 0.02, 0x5c5a50, r(39));
  }
  if (r(40) < 0.4) w.stream('detail').surface(Mat.planks, 0x786d5c, { wear: 1 }).box(o.x0 + 0.05, o.y0, z, o.x1 - 0.05, o.y0 + 0.32, -0.04, 'klrt'), hedgeRow(w, o.x0 + 0.15, o.x1 - 0.15, o.y0 + 0.28, z * 0.5, r(41), 0.6 + 0.4 * s.lush);
}

/** Boards nailed across, not all of them. */
function boarded(w: MeshWriter, o: Hole, { r }: Spot): void {
  const z = -Math.min(0.1, o.reveal);
  w.stream('core').surface(Mat.rubber, 0x0b0c0b, { wear: 1 }).rect(o.x0, o.y0, o.x1, o.y1, -o.reveal);
  if (r(50) < 0.5) {
    const n = Math.max(1, Math.round((o.x1 - o.x0) / 1.1));
    for (let i = 0; i < n; i++) {
      const [a, b] = [o.x0 + ((o.x1 - o.x0) * i) / n, o.x0 + ((o.x1 - o.x0) * (i + 1)) / n];
      const s = r(51 + i);
      w.surface(Mat.plywood, shade(0x8b7e68, (s - 0.5) * 0.4), { wear: 1 }).rect(a + 0.01, o.y0 + (s < 0.2 ? 0.3 : 0.02), b - 0.01, o.y1 - (s > 0.8 ? 0.35 : 0.03), z + s * 0.02);
    }
    if (r(55) < 0.35) w.decal('tag', o.x0 + 0.1, o.y0 + 0.2, Math.min(o.x1, o.x0 + 1.2), o.y0 + 1.1, z + 0.024, { seed: r(56) });
    return;
  }
  const n = Math.max(3, Math.round((o.y1 - o.y0) / 0.24));
  const h = (o.y1 - o.y0) / n;
  for (let i = 0; i < n; i++) {
    const s = r(51 + (i % 9));
    if (s < 0.16) continue;
    const tilt = (s - 0.5) * 0.06;
    w.surface(Mat.planks, shade(0x7d7160, (s - 0.5) * 0.4), { wear: 1 }).quad([o.x0 - 0.06, o.y0 + i * h + 0.01 - tilt, 0.012 + s * 0.012], [o.x1 + 0.06, o.y0 + i * h + 0.01 + tilt, 0.012 + s * 0.012], [o.x1 + 0.06, o.y0 + (i + 1) * h - 0.015 + tilt, 0.012 + s * 0.012], [o.x0 - 0.06, o.y0 + (i + 1) * h - 0.015 - tilt, 0.012 + s * 0.012]);
  }
}

/** Sheets of iron or a tarpaulin in front of the hole. */
function sheeted(w: MeshWriter, o: Hole, { r }: Spot): void {
  w.stream('core');
  if (r(60) < 0.35) {
    w.surface(Mat.rubber, 0x0b0c0b, { wear: 1 }).rect(o.x0, o.y0, o.x1, o.y1, -o.reveal);
    w.surface(Mat.tarp, ([0x4d5f63, 0x5b6550, 0x7a7366] as const)[Math.floor(r(61) * 3)]!, { wear: 1 });
    cloth(w, o.x0 - 0.08, o.x1 + 0.08, o.y1 + 0.06, o.y1 - o.y0 + (r(62) - 0.4) * 0.5, 0.03, { folds: 2 + (o.x1 - o.x0), depth: 0.07, seed: r(63) });
    return;
  }
  const n = Math.max(1, Math.round((o.x1 - o.x0) / 0.85));
  for (let i = 0; i < n; i++) {
    const s = r(64 + i);
    const [a, b] = [o.x0 - 0.04 + ((o.x1 - o.x0 + 0.08) * i) / n, o.x0 + ((o.x1 - o.x0 + 0.08) * (i + 1)) / n];
    w.surface(s < 0.55 ? Mat.rustCorrugated : Mat.corrugated, s < 0.55 ? 0xffffff : s < 0.8 ? 0x7c8276 : 0x6c7d80, { wear: 0.95 }).box(a, o.y0 - 0.05 - s * 0.1, 0, b, o.y1 + 0.02 + s * 0.12, 0.018 + s * 0.02, 'k');
  }
}

function door(w: MeshWriter, o: Hole, { c, k, r }: Spot, main: boolean): void {
  const z = -o.reveal;
  const x = (o.x0 + o.x1) / 2;
  const t = r(70);
  w.stream('core').surface(main || t < 0.5 ? Mat.chippedPaint : t < 0.75 ? Mat.paintedWood : Mat.plywood, main ? shade(k.paint, -0.2) : ([k.paint, 0x5a6a60, 0x6a5145, 0x7d7867] as const)[Math.floor(r(71) * 4)]!, { wear: 1 }).rect(o.x0, o.y0, o.x1, o.y1, z);
  rust(w.stream('detail'));
  w.box(o.x0, o.y0, z, o.x0 + 0.05, o.y1, z + 0.06, 'kbl').box(o.x1 - 0.05, o.y0, z, o.x1, o.y1, z + 0.06, 'kbr').box(o.x0 + 0.05, o.y1 - 0.05, z, o.x1 - 0.05, o.y1, z + 0.06, 'klrt');
  w.surface(Mat.galvanised, 0x8b887e, { wear: 0.9 }).box(o.x1 - 0.16, 0.95, z, o.x1 - 0.12, 1.15, z + 0.06, 'k');
  w.decal('hands', o.x0 + 0.1, 0.75, o.x1 - 0.05, 1.45, z + 0.002, { seed: r(72) }).decal('rust', o.x0, o.y0, o.x1, 0.7, z + 0.002, { seed: r(73) });
  if (!main && r(74) > 0.22) return;
  const cold = r(75) < 0.4;
  w.surface(Mat.darkMetal, 0x3a3b38, { wear: 0.9 }).box(x - 0.13, o.y1 + 0.2, 0, x + 0.13, o.y1 + 0.34, 0.07, 'k');
  w.surface(Mat.neon, cold ? FLUORESCENT : TUNGSTEN, { glow: 0.42 }).box(x - 0.1, o.y1 + 0.215, 0.07, x + 0.1, o.y1 + 0.32, 0.12, 'k');
  downlight(w, x, o.y1 + 0.24, 0.2, cold ? FLUORESCENT : TUNGSTEN, c.level === 1 ? 110 : 45, 1.25, { shadow: 0.5 });
  if (!main) return;
  // Some keep the rain off the step.
  const cover = r(76);
  const [a, b, y, out] = [o.x0 - 0.12 - 0.4 * r(77), o.x1 + 0.12 + 0.4 * r(78), o.y1 + 0.5 + 0.2 * r(79), 0.55 + 0.45 * r(80)];
  if (cover < 0.28) concrete(w.stream('core'), k).box(a, y, 0, b, y + 0.12, out, 'k');
  else if (cover < 0.42) hood(w, a, b, y, out, 0.1 + 0.2 * r(81), Mat.corrugated, k.paint);
  else if (cover < 0.52) hood(w, a, b, y, out, 0.1 + 0.2 * r(81), Mat.rustCorrugated, 0xffffff);
  else if (cover < 0.66) canvasAwning(w, a, b, Math.max(y, 2.77), out * 1.2, 0.35, mixColor(k.paint, 0x8b8474, 0.4), 1);
  w.anchor('door', x, 0, 0.7);
}

/** Room open to the air: a wall set back, a rail, and somebody's garden in between. */
function loggia(w: MeshWriter, o: Hole, s: Spot): void {
  const { c, k, lush, r } = s;
  const z = -o.reveal;
  const wide = o.x1 - o.x0;
  const flip = r(80) < 0.5;
  const gap = { x0: flip ? o.x1 - 1.05 : o.x0 + 0.2, x1: flip ? o.x1 - 0.2 : o.x0 + 1.05, y0: o.y0 + 0.02, y1: 2.15 };
  const pane = { x0: flip ? o.x0 + 0.25 : o.x0 + 1.35, x1: flip ? o.x1 - 1.35 : o.x1 - 0.25, y0: 0.95, y1: 2.15 };
  const both = pane.x1 - pane.x0 > 0.5;
  w.stream('core').surface(k.other, k.otherColor, { wear: 0.9 });
  holedWall(w, o.x0, o.y0, o.x1, o.y1, both ? [gap, pane] : [gap], 0.1, z);
  w.surface(Mat.chippedPaint, r(81) < 0.5 ? k.paint : 0x6a5d50, { wear: 1 }).rect(gap.x0, gap.y0, gap.x1, gap.y1, z - 0.1);
  if (both) window(w, c, { ...o, ...pane, kind: 'window', z, reveal: 0.1, on: WHOLE }, { ...look(k, { ...pane, kind: 'window' }), sill: undefined, hood: undefined });
  rail(w, k, o.x0, o.x1, -0.07, r(83) < 0.75 ? k.rail : 'sheet', s);
  if (did(o, 'planted')) {
    hedgeRow(w, o.x0 + 0.1, o.x1 - 0.1, 0.55, -0.3, r(85), 0.7 + 0.5 * lush);
    bush(w, o.x0 + wide * r(86), 0.05, -0.5, r(87), 0.9 + 0.5 * lush);
    if (wide > 1.6) w.prop(r(88) < 0.5 ? 'pachira' : 'shrub_tall', o.x0 + wide * (0.2 + 0.6 * r(89)), o.y0, -0.55, { yaw: r(89) * 6, seed: r(88), scale: 0.8 });
    vineCurtain(w, o.x0 + wide * 0.5 * r(90), o.y1 - 0.01, -0.12, wide * (0.2 + 0.4 * lush), 0.4 + 1.1 * lush, r(91));
  } else if (did(o, 'washing')) laundry(w, o.x0 + 0.15, o.x1 - 0.15, 2.3, -0.35, (i) => r(92 + (i % 20)), 0.7);
  else if (r(84) < 0.5) w.prop(r(84) < 0.25 ? 'potted_plant_tall' : 'chair_plastic', o.x0 + wide * (0.2 + 0.6 * r(89)), o.y0, -0.5, { yaw: r(89) * 6, seed: r(88), wear: 0.8 });
  if (r(93) < 0.4) {
    w.stream('detail').surface(Mat.neon, TUNGSTEN, { glow: 0.42 }).cylinder((o.x0 + o.x1) / 2, o.y1 - 0.14, -0.55, o.y1 - 0.03, 0.05, 0.05, 7, 'both');
    w.light('point', (o.x0 + o.x1) / 2, o.y1 - 0.2, -0.55, { color: TUNGSTEN, power: 36, w: 0.1 });
  }
}

/** Two steps of slats with pots on them, under a window. */
export function shelf(w: MeshWriter, o: Rect, r: (n: number) => number): void {
  const y = o.y0 - 0.06;
  const up = 0.36 + 0.14 * r(104);
  w.stream('detail').surface(Mat.galvanised, 0x807d72, { wear: 1 }).box(o.x0, y - 0.03, 0.02, o.x1, y, 0.34, 'k').box(o.x0, y + up, 0.02, o.x1, y + up + 0.03, 0.2, 'k');
  for (const x of [o.x0 + 0.02, o.x1 - 0.045]) w.box(x, y - 0.35, 0, x + 0.025, y + up, 0.03, 'k').tube([[x, y - 0.33, 0.02], [x, y - 0.03, 0.32]], 0.012, 4);
  w.prop(r(102) < 0.5 ? 'potted_plant_broad' : 'potted_plant_tall', o.x0 + (o.x1 - o.x0) * (0.25 + 0.5 * r(103)), y, 0.18, { yaw: r(103) * 6, seed: r(102), scale: 0.62 });
  hedgeRow(w, o.x0 + 0.05, o.x1 - 0.05, y, 0.17, r(105), 0.62);
}

/** Window box on brackets, of planks or rusted sheet, dripping on the wall below. */
export function trough(w: MeshWriter, x0: number, x1: number, y: number, z: number, seed: number, lush: number): void {
  w.stream('detail').surface(seed < 0.5 ? Mat.planks : Mat.rust, seed < 0.5 ? 0x7b7060 : 0x7a5c48, { wear: 0.95 });
  w.box(x0, y - 0.3, z, x1, y, z + 0.3, 't');
  w.surface(Mat.soil, 0x40352a).quad([x0 + 0.02, y - 0.04, z + 0.28], [x1 - 0.02, y - 0.04, z + 0.28], [x1 - 0.02, y - 0.04, z + 0.02], [x0 + 0.02, y - 0.04, z + 0.02]);
  rust(w);
  for (const x of [x0 + 0.12, x1 - 0.12]) w.box(x - 0.015, y - 0.34, 0, x + 0.015, y - 0.3, z + 0.3, 'k');
  hedgeRow(w, x0 + 0.05, x1 - 0.05, y - 0.05, z + 0.15, seed, 0.7 + 0.3 * lush);
  if (lush > 0.25) vineCurtain(w, x0 + 0.05 + (x1 - x0) * 0.3 * seed, y - 0.02, z + 0.31, (x1 - x0) * (0.2 + 0.5 * lush), 0.4 + 0.9 * lush, seed + 0.3);
  w.decal('leak', x0, y - 1.5, x0 + 0.5, y - 0.25, 0.001, { seed, opacity: 0.8 });
}

/** Railing along x at depth z, one metre high. */
function rail(w: MeshWriter, k: Look, x0: number, x1: number, z: number, kind: Look['rail'], { r }: Spot): void {
  const top = 0.98;
  if (kind === 'panel') {
    concrete(w.stream('core'), k).bevelBox(x0, 0.07, z - 0.04, x1, top, z + 0.05, 0.012);
    return;
  }
  rust(w.stream('detail'));
  w.box(x0, top - 0.03, z, x1, top + 0.01, z + 0.05, '');
  for (const x of [x0 + 0.02, x1 - 0.02]) w.box(x - 0.018, 0, z, x + 0.018, top, z + 0.045, 'tb');
  if (kind === 'bars') {
    barsUp(w, x0 + 0.1, x1 - 0.1, 0.09, top - 0.03, z + 0.02, 0.12, 0.014);
    w.box(x0, 0.07, z, x1, 0.1, z + 0.04, '');
  } else if (kind === 'wired') {
    w.surface(Mat.glassFrosted, 0x8c958a, { wear: 0.8 }).box(x0 + 0.04, 0.08, z + 0.012, x1 - 0.04, top - 0.04, z + 0.03, 'tb');
  } else {
    const n = Math.max(2, Math.round((x1 - x0) / (kind === 'timber' ? 0.24 : 0.8)));
    for (let i = 0; i < n; i++) {
      const [a, b] = [x0 + ((x1 - x0) * i) / n, x0 + ((x1 - x0) * (i + 1)) / n];
      const s = r(130 + (i % 11));
      if (kind === 'timber') w.surface(Mat.planks, shade(0x7b7060, (s - 0.5) * 0.35), { wear: 1 }).box(a + 0.015, 0.05, z + 0.045, b - 0.015, top - 0.04 + s * 0.05, z + 0.07, 'b');
      else w.surface(s < 0.4 ? Mat.rustCorrugated : s < 0.8 ? Mat.corrugated : Mat.plywood, s < 0.4 ? 0xffffff : s < 0.8 ? k.paint : 0x857a66, { wear: 0.95 }).box(a, 0.05 - s * 0.04, z + 0.045, b + 0.03, top - 0.05 + s * 0.12, z + 0.058 + s * 0.01, '');
    }
  }
}

/** Balcony or a stretch of gallery. */
export function balcony(w: MeshWriter, t: Tray, s: Spot): void {
  const { c, k, slab, lush, r } = s;
  const { x0, x1, reach, ends } = t;
  const wide = x1 - x0;
  concrete(w.stream('core'), k).box(x0, -0.16, 0, x1, 0.01, reach, 'k');
  w.decal('leak', x0 + 0.1, -0.16, x0 + 0.7, 0.05, reach + 0.003, { seed: r(1) }).decal('rust', x1 - 0.5, -0.14, x1 - 0.1, 0.01, reach + 0.003, { seed: r(2) });
  const z = reach - 0.07;
  const top = c.h - Math.max(0.1, slab) - 0.32;
  const side = (x: number, draw: (l: number) => void, out: boolean) => {
    w.push();
    if (out) w.translate(x, 0, reach).rotate('y', Math.PI / 2);
    else w.translate(x, 0, 0).rotate('y', -Math.PI / 2);
    draw(reach);
    w.pop();
  };
  if (t.use === 'glazed' || t.use === 'screen') {
    const glass = t.use === 'glazed';
    const apron = glass ? 0.45 + 0.35 * r(3) : 0;
    const lamp = r(4) < 0.75 ? lampOf(k, r(5)) : null;
    const m = r(6);
    if (glass) {
      w.stream('core').surface(m < 0.4 ? Mat.rustCorrugated : m < 0.7 ? Mat.corrugated : Mat.planks, m < 0.4 ? 0xffffff : m < 0.7 ? k.paint : 0x7c705e, { wear: 0.95 }).box(x0, 0.01, 0, x1, apron, reach, 'ktb');
      w.push().translate(0, 0, reach);
      glazing(w, x0, apron, x1, top, { lamp, rnd: r, broken: 0.14 });
      w.pop();
      for (const out of [false, true]) if (ends[out ? 1 : 0]) side(out ? x1 : x0, (l) => glazing(w, 0.02, apron, l - 0.02, top, { lamp, rnd: (i) => r(i + 7), broken: 0.12, shine: false }), out);
    } else {
      // Boards, sheets and cloth up to the roof, gaps for the light.
      w.stream('core').surface(m < 0.5 ? Mat.planks : k.cladding, m < 0.5 ? 0x7c7060 : k.claddingColor, { wear: 1 });
      const n = Math.max(3, Math.round(wide / 0.42));
      for (let i = 0; i < n; i++) {
        const q = r(140 + (i % 15));
        if (q < 0.18) continue;
        w.box(x0 + (wide * i) / n + 0.02, q < 0.5 ? 0.02 : 0.1, reach - 0.03, x0 + (wide * (i + 1)) / n - 0.02, q > 0.75 ? top - 0.5 : top, reach, 'tb');
      }
      for (const out of [false, true]) if (ends[out ? 1 : 0]) side(out ? x1 : x0, (l) => w.box(0.02, 0.02, -0.02, l - 0.05, top, 0, 'tb'), out);
    }
    const [cover, tint] = m < 0.3 ? [Mat.rustCorrugated, 0xffffff] : m < 0.6 ? [Mat.corrugated, k.paint] : [Mat.galvanised, 0x8a877c];
    w.stream('core').surface(cover, tint, { wear: 1 });
    const [a, b, y, u] = [ends[0] ? x0 - 0.05 : x0, ends[1] ? x1 + 0.05 : x1, top, top + 0.26];
    w.quad([a, y, reach + 0.12], [b, y, reach + 0.12], [b, u, 0], [a, u, 0]).quad([b, y - 0.012, reach + 0.12], [a, y - 0.012, reach + 0.12], [a, u - 0.012, 0], [b, u - 0.012, 0]);
    if (lush > 0.35) vineCurtain(w, x0 + wide * 0.5 * r(7), top + 0.02, reach + 0.13, wide * (0.2 + 0.4 * lush), 0.5 + 1.3 * lush, r(8));
    return;
  }
  const kind = r(9) < 0.8 ? t.rail : 'sheet';
  rail(w, k, x0, x1, z, kind, s);
  for (const out of [false, true]) if (ends[out ? 1 : 0]) side(out ? x1 - 0.02 : x0 + 0.02, (l) => rail(w, k, 0.02, l - 0.08, -0.03, kind === 'timber' ? 'bars' : kind, s), out);
  if (t.use === 'laundry') {
    laundry(w, x0 + 0.2, x1 - 0.2, 2.25, reach * 0.7, (i) => r(20 + (i % 16)), 0.75);
    w.prop(r(10) < 0.5 ? 'chair_plastic' : 'bucket', x0 + wide * (0.2 + 0.6 * r(11)), 0.01, reach * 0.45, { yaw: r(12) * 6, seed: r(13), wear: 0.9 });
    if (lush > 0.4) fern(w, x1 - 0.4, 0.05, reach * 0.6, r(14), 1);
    return;
  }
  if (t.use === 'open') {
    if (r(15) < 0.6) w.prop(r(15) < 0.3 ? 'potted_plant_tall' : 'pachira', x0 + wide * (0.15 + 0.7 * r(16)), 0.01, reach * 0.55, { yaw: r(16) * 6, seed: r(15), scale: 0.85 });
    if (lush > 0.55) vineCurtain(w, x0 + wide * 0.4 * r(17), kind === 'panel' ? 0.98 : -0.02, reach + 0.03, wide * 0.3, 0.6 + lush, r(18));
    return;
  }
  if (r(29) < 0.5 && wide > 1) {
    // Hung from the slab above for the winter, and left.
    const [y, a, b] = [c.h - 0.55 - 0.3 * r(30), x0 + 0.2, x1 - 0.2];
    w.stream('detail').surface(Mat.galvanised, 0x8a877c, { wear: 0.9 }).box(a, y + 0.02, reach * 0.5 - 0.06, b, y + 0.06, reach * 0.5 + 0.06, '');
    for (const x of [a + 0.1, b - 0.1]) w.box(x - 0.005, y + 0.06, reach * 0.5 - 0.005, x + 0.005, c.h - 0.16, reach * 0.5 + 0.005, 'tb');
    w.surface(Mat.neon, GROW, { glow: 0.55 }).tube([[a + 0.05, y, reach * 0.5], [b - 0.05, y, reach * 0.5]], 0.016, 5);
    tubeLight(w, [a + 0.05, y - 0.03, reach * 0.5], [b - 0.05, y - 0.03, reach * 0.5], GROW, 0.55, 0.06);
  }
  if (kind !== 'panel') w.stream('detail').surface(Mat.planks, 0x7a6e5e, { wear: 0.95 }).box(x0 + 0.08, 0.02, z - 0.34, x1 - 0.08, 0.42, z - 0.02, 'b');
  hedgeRow(w, x0 + 0.1, x1 - 0.1, kind === 'panel' ? 0.9 : 0.4, z - 0.16, r(19), 0.95 * lush + 0.35);
  const px = x0 + wide * (0.15 + 0.7 * r(20));
  bush(w, px, 0.05, reach * 0.4, r(21), 0.8 + 0.8 * lush);
  if (wide > 1.4) w.prop(r(22) < 0.5 ? 'pachira' : 'shrub', px, 0.01, reach * 0.45, { yaw: r(22) * 6, seed: r(21), scale: 0.9 });
  if (wide > 2 && r(23) < 0.4) w.prop('barrel_plastic', x0 + 0.4, 0.01, 0.35, { yaw: r(24) * 6, seed: r(25), tint: drumTint(r(25)), wear: 0.9 });
  if (lush > 0.2) vineCurtain(w, x0 + wide * r(26) * 0.5, kind === 'panel' ? 0.98 : -0.02, reach + 0.03, wide * (0.2 + 0.5 * lush), 0.5 + 1.8 * lush * r(27), r(28));
}
