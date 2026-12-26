import { Mat, type MatId, type MeshWriter } from '../../../../engine';
import type { Town } from '../../../../model';
import type { RoofCtx } from '../../context';
import { axisOf, type Building, cover, type Deck, edgeOut, type Form, houseRoof, type HouseLook, insetBy, type Laid, landmarkAt, measures, mixColor, pitchOf, pushed, shade, sheets, thinWall } from '../common';
import { glazing } from './glass';
import { GREENHOUSE } from './greenhouses';
import { concrete, DARK, lampOf, type Look, rust } from './look';
import { cascade, creeper, green, hedgeRow } from './plants';

/** A roof of one form for the whole house, a storey of sheet and boards on it, one that never got its walls, or a greenhouse. */
type Top = Form | 'shack' | 'bare' | 'greenhouse';

/** Dealt to the houses; those that touch get different ones. */
const TOPS: readonly Exclude<Top, 'greenhouse'>[] = ['flat', 'teeth', 'steps', 'shack', 'flat', 'barrel', 'ridge', 'flat', 'bare', 'steps', 'slope', 'flat'];
const glazed = (town: Town, cell: number): boolean => landmarkAt(town.grid, cell, GREENHOUSE) >= 0;
export const topOf = (town: Town, cell: number, b: Building): Top => (glazed(town, cell) ? 'greenhouse' : TOPS[b.family(TOPS.length)]!);
const isForm = (top: Top): top is Form => top !== 'shack' && top !== 'bare' && top !== 'greenhouse';
/** Height of its slopes above the walls. */
export function canopyPitch(town: Town, cell: number, b: Building): number {
  const top = topOf(town, cell, b);
  return isForm(top) ? pitchOf(b, top) : 0;
}

const TIN: readonly (readonly [MatId, number])[] = [[Mat.rustCorrugated, 0xffffff], [Mat.corrugated, 0x86857a], [Mat.boxProfile, 0x6f7a70], [Mat.rustCorrugated, 0xd8cfc4]];
/** What burns under the glass of a roof. */
const lampFor = (k: Look): number | null => (k.rnd(176) < 0.88 ? lampOf(k, k.rnd(177)) : null);
function laidOn(k: Look, top: Form): Laid {
  const t = k.rnd(174);
  // Vaults are palm houses, dim under their dirt, or mossed shells.
  if (top === 'barrel' && t < 0.4) return { as: 'ribbed', mat: Mat.glasshouse, color: mixColor(lampFor(k) ?? DARK, DARK, 0.4), glow: lampFor(k) === null ? 0 : 0.1 };
  if (top === 'barrel' && t < 0.75) return { as: 'cast', mat: Mat.mossConcrete, color: 0x84867a };
  if (top === 'ridge' && t < 0.5) return { as: 'tile', mat: Mat.clayTile, color: t < 0.25 ? 0x86654f : 0x6f6a5e };
  const [mat, color] = TIN[Math.floor(k.rnd(175) * TIN.length)]!;
  return { as: 'sheet', mat, color };
}

/** What stands on the roof. Gives where more may stand on top of it. */
export function crown(w: MeshWriter, c: RoofCtx, k: Look, top: Exclude<Top, 'greenhouse'>): Deck | null {
  const look: HouseLook = {
    wall: { mat: k.infill, color: k.infillColor, wear: 0.95 }, slab: k.frameColor, paint: shade(k.paint, -0.1), frame: k.sash, laid: laidOn(k, isForm(top) ? top : 'slope'),
    joins: (cell) => !glazed(c.town, cell),
    panes(l, y0, y1) {
      const r = (n: number) => c.crnd(180 + n);
      glazing(w, 0.02, y0, l - 0.02, y1, { lamp: lampFor(k), rnd: (i) => r(20 + (i % 60)), broken: 0.12, pane: 0.5 + 0.35 * k.rnd(178), sort: k.rnd(179) });
    },
  };
  if (isForm(top)) {
    const deck = houseRoof(w, c, top, look);
    if (top === 'slope' || top === 'ridge') overgrown(w, c, k, top);
    return deck;
  }
  if (top === 'bare') bare(w, c, k, (n) => c.crnd(180 + n));
  else shack(w, c, k, look);
  return null;
}

/** Creepers that came up over the eaves, thickest where they did. */
function overgrown(w: MeshWriter, c: RoofCtx, k: Look, top: 'slope' | 'ridge'): void {
  const turn = axisOf(c.town, c.cell, c.building);
  const { low, rise } = measures(c.building, top);
  for (const e of top === 'slope' ? [(turn + 2) % 4] : [turn, (turn + 2) % 4]) {
    const r = (n: number) => c.frnd(e, 190 + n);
    if (r(0) > 1.1 * k.grown) continue;
    const mid = (i: number) => [0, 1].map((a) => (c.foot[(i % 4) * 2 + a]! + c.foot[((i + 1) % 4) * 2 + a]!) / 2) as [number, number];
    const [[ax, az], [bx, bz]] = [mid(e), mid(e + 2)];
    const run = Math.hypot(ax - bx, az - bz) / (top === 'ridge' ? 2 : 1);
    const wide = edgeOut(w, c.foot, e, c.y);
    const high = Math.hypot(run, rise);
    const [root, far] = [wide * r(1), 0.6 + 0.9 * r(2)];
    w.push().translate(0, low, 0).rotate('x', -Math.atan2(run, rise));
    creeper(w, wide, high, {
      cover: (x, y) => Math.min(1, 1.1 * far * k.grown + 0.3 - Math.abs(x - root) / wide - (0.8 * y) / high + 0.25 * Math.sin(x * 2.3 + r(3) * 9) * Math.sin(y * 1.9 + r(4) * 9)),
      dead: () => 0.12, swell: (x, y) => 0.45 + 0.4 * Math.sin(x * 2.1 + y * 1.4 + r(5) * 20), front: () => 0.04, clear: [],
    }, r(6), k.rnd(140));
    w.pop();
  }
}

/** Storey of sheet and boards, all over the house but for a way round it here and there and along taller walls. */
function shack(w: MeshWriter, c: RoofCtx, k: Look, look: HouseLook): void {
  const r = (n: number) => k.rnd(180 + n);
  const back = [0, 1, 2, 3].map((e) => (c.edges[e] === 'abuts' ? 0.95 : c.edges[e] === 'open' && c.frnd(e, 171) < 0.45 ? 0.9 + 0.9 * c.frnd(e, 172) : 0));
  const turn = axisOf(c.town, c.cell, c.building);
  const door = back.findIndex(Boolean);
  const walls = ([[k.cladding, k.claddingColor], [Mat.rustCorrugated, 0xffffff], [Mat.plywood, 0x857862], [Mat.brick, 0x86695a], [k.other, k.otherColor]] as const)[Math.floor(5 * r(8))]!;
  cover(w, {
    foot: insetBy(c.foot, (e) => back[e]!), y: c.y, turn, free: (e) => c.edges[e] === 'open' || back[e]! > 0,
    form: r(9) < 0.7 ? 'slope' : 'ridge', low: 1.95 + 0.5 * r(5), rise: 0.35 + 0.6 * r(6), over: 0.22 + 0.22 * r(10),
    draw: {
      slope: (...q) => sheets(w, [look.laid.mat, look.laid.color], (n) => c.crnd(300 + n), q),
      light: () => {},
      wall: (e, l, line) => thinWall(w, walls, (n) => c.frnd(e, 180 + n), l, line, { paint: look.paint, door: e === (door < 0 ? (turn + 1) % 4 : door) }),
    },
  });
}

/** Columns and beams of a storey nobody finished, overgrown from the beds under it. */
function bare(w: MeshWriter, c: RoofCtx, k: Look, r: (n: number) => number): void {
  const q = pushed(c, -0.32);
  const high = 2.5 + 0.5 * r(20);
  const half = 0.13 + 0.05 * r(21);
  const stands = [0, 1, 2, 3].map((i) => c.crnd(210 + i) < 0.8);
  w.push().frame(0, c.y, 0);
  concrete(w.stream('core'), k);
  for (let i = 0; i < 4; i++) {
    const [x, z] = [q[i * 2]!, q[i * 2 + 1]!];
    const top = stands[i] ? high : 0.7 + 1.2 * r(22 + i);
    w.box(x - half, 0, z - half, x + half, top, z + half, 'b');
    rust(w.stream('detail'));
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      const [dx, dz, up] = [a * half * 0.7, b * half * 0.7, 0.35 + 0.5 * c.crnd(220 + i * 4 + a + 2 * b)];
      w.tube([[x + dx, top - 0.02, z + dz], [x + dx, top + up * 0.6, z + dz], [x + dx * (1 + r(26)), top + up, z + dz * (1 + r(27))]], 0.009, 3);
    }
    concrete(w.stream('core'), k);
  }
  w.pop();
  for (let e = 0; e < 4; e++) {
    const j = (e + 1) % 4;
    if (!stands[e] || !stands[j] || c.crnd(230 + e) < 0.2) continue;
    const [ax, az, bx, bz] = [q[j * 2]!, q[j * 2 + 1]!, q[e * 2]!, q[e * 2 + 1]!];
    const l = Math.hypot(bx - ax, bz - az);
    w.push().frame(ax, c.y, az, (bx - ax) / l, (bz - az) / l);
    concrete(w.stream('core'), k).box(half, high - 0.32, -0.11, l - half, high - 0.02, 0.11, '');
    if (c.crnd(234 + e) < 0.35 + 0.5 * k.grown) cascade(w, half, l - half, high - 0.02, 0.12, 0.5 + 1.6 * k.grown * c.crnd(238 + e), c.crnd(242 + e), green(k.rnd(140)));
    if (c.crnd(246 + e) < 0.5) hedgeRow(w, half + 0.1, l - half - 0.1, high - 0.03, 0, c.crnd(250 + e), 0.7);
    w.pop();
  }
}
