import { Mat, type MeshWriter } from '../../../../engine';
import { DECK_Y, hash, type StyleId } from '../../../../model';
import type { DeckCtx } from '../../context';
import { type Rim, swell } from '../../streetPlan';
import { shade } from './colors';
import { edgeIn } from './frames';
import { Paving, type PavingLook, type Skin } from './paving';
import { furnish } from './furniture';

const GRANITE: Skin = [Mat.concrete, 0x6f7072, 0.35];
const CAST: Skin = [Mat.concrete, 0x7d7c78, 0.7];
const TAR: Skin = [Mat.asphalt, 0x33363a, 0.6];

/** Indexed by StyleId. */
const LOOKS: Record<StyleId, PavingLook> = {
  0: { walk: [Mat.paving, 0x8a8984, 0.7], corner: [Mat.concreteFloor, 0x7f7e79, 0.7], lane: TAR, square: [Mat.paving, 0x75756f, 0.8], kerb: CAST, gutter: [Mat.concreteFloor, 0x5d5c58, 0.9], drain: 'gutter', painted: true, dug: true },
  1: { walk: [Mat.stonePaving, 0x5e5a53, 0.8], corner: [Mat.stonePaving, 0x5e5a53, 0.8], lane: [Mat.cobble, 0x57544e, 0.8], square: [Mat.cobble, 0x57544e, 0.8], kerb: [Mat.concrete, 0x5c5953, 0.8], gutter: [Mat.concreteFloor, 0x6a6863, 0.9], drain: 'lids' },
  2: { walk: [Mat.polishedStone, 0x4a4c4f, 0.35], corner: [Mat.concrete, 0x5a5b5c, 0.35], lane: [Mat.asphalt, 0x2c2e31, 0.35], square: [Mat.polishedStone, 0x3c3e42, 0.35], kerb: GRANITE, gutter: [Mat.concreteFloor, 0x4c4d4f, 0.6], drain: 'gutter', painted: true },
  3: { walk: [Mat.concreteFloor, 0x6b6964, 0.95], corner: [Mat.concreteFloor, 0x6b6964, 0.95], lane: [Mat.crackedAsphalt, 0x3a3835, 0.95], square: [Mat.concreteFloor, 0x5d5b56, 1], kerb: CAST, gutter: [Mat.concreteFloor, 0x4d4b47, 1], drain: 'gutter', painted: true, dug: true },
  4: { walk: [Mat.mossConcrete, 0x6f726a, 0.9], corner: [Mat.mossConcrete, 0x6f726a, 0.9], lane: [Mat.stonePaving, 0x5f6259, 1], square: [Mat.gravel, 0x6b6a62, 0.9], kerb: [Mat.mossConcrete, 0x686b62, 1], gutter: [Mat.gravel, 0x5e5d56, 1], drain: 'gutter' },
  5: { walk: [Mat.terrazzo, 0xb3aaa0, 0.5], corner: [Mat.terrazzo, 0xb3aaa0, 0.5], lane: [Mat.concreteFloor, 0x8d8880, 0.6], square: [Mat.terrazzo, 0xa69e95, 0.5], kerb: [Mat.concrete, 0xa39d94, 0.6], gutter: [Mat.concreteFloor, 0x77726b, 0.8], drain: 'gutter' },
};

/** Street between buildings: ground, traces of use, and whatever stands around. A cell that a formation furnishes gets the ground only. */
export function streetDeck(w: MeshWriter, c: DeckCtx): Paving {
  const look = LOOKS[c.style];
  const p = new Paving(w, c, look);
  p.lay();
  repairs(p, c, look);
  mended(p, c, look);
  if (!c.reserved) markings(p, c, look);
  furnish(w, c, p);
  return p;
}

type Spot = readonly [x: number, z: number];

/** Middle of the way across a seam. */
export function gate(p: Paving, side: number, t = 0.5): Spot {
  const seam = p.plan.rim().filter((r) => r.side === side && p.plan.sides[side] === 'joined');
  const [a, b] = [seam[0]!, seam.at(-1)!];
  return [a.gx + (b.gx - a.gx) * t, a.gz + (b.gz - a.gz) * t];
}

/** Trenches that run on from cell to cell and end at a manhole, squares of newer asphalt, covers in the pavement. */
function repairs(p: Paving, c: DeckCtx, look: PavingLook): void {
  const { w } = p;
  const { quads } = c.town.grid;
  const ends: Spot[] = [];
  if (look.dug)
    for (let k = 0; k < 4; k++) {
      if (p.plan.sides[k] !== 'joined' || p.plan.differs(k)) continue;
      const [a, b] = [quads[c.cell * 4 + k]!, quads[c.cell * 4 + ((k + 1) & 3)]!];
      if (hash(Math.min(a, b), Math.max(a, b), 815) > 0.42) continue;
      const t = 0.3 + 0.4 * hash(Math.min(a, b), Math.max(a, b), 816);
      ends.push(gate(p, k, a < b ? t : 1 - t));
    }
  const mid: Spot = [c.cx + (c.crnd(81) - 0.5) * 1.2, c.cz + (c.crnd(82) - 0.5) * 1.2];
  w.stream('core');
  const fresh = (i: number): Skin => [Mat.asphalt, shade(look.lane[1], [-0.35, 0.1, -0.15][i % 3]!), 0.2];
  if (ends.length === 2) p.ribbon(bend(ends[0]!, mid, ends[1]!), 0.75, fresh(c.cell));
  else ends.forEach((e, i) => p.ribbon(bend(e, [(e[0] + mid[0]) / 2, (e[1] + mid[1]) / 2], mid), 0.7, fresh(c.cell + i)));
  if (look.dug && c.crnd(99) < 0.08 && !p.plan.square) {
    // Ramp over a cable laid across the road.
    const turn = c.crnd(100) * 6.3;
    const r = across(p, c.cx, c.cz, turn) / 2;
    p.ribbon([-1, -0.5, 0, 0.5, 1].map((t): Spot => [c.cx + Math.cos(turn) * r * t, c.cz + Math.sin(turn) * r * t]), 0.3, [Mat.rubber, 0x17181a, 0.9], 0.028);
  }
  const lids = c.crnd(83);
  if (ends.length % 2 || lids < 0.22) manhole(p, c, mid);
  if (look.dug && lids > 0.6) {
    const [x, z] = [c.cx + (c.crnd(84) - 0.5) * 3, c.cz + (c.crnd(85) - 0.5) * 3];
    if (!p.plan.paved(x, z)) p.patch(x, z, 0.8 + c.crnd(86) * 1.4, 0.7 + c.crnd(87) * 1.6, c.crnd(88) * 6.3, fresh(c.cell + 1));
  }
  if (c.crnd(89) < 0.5 && !p.plan.paved(c.cx, c.cz)) p.mark('crack', c.cx + (c.crnd(90) - 0.5) * 2, c.cz + (c.crnd(91) - 0.5) * 2, 1.6, 2.6, c.crnd(92) * 6.3, { seed: c.crnd(93) });
  if (c.crnd(94) < 0.4) p.mark('oil', c.cx + (c.crnd(95) - 0.5) * 2.5, c.cz + (c.crnd(96) - 0.5) * 2.5, 0.9, 0.7, c.crnd(97) * 6.3, { seed: c.crnd(98), opacity: 0.8 });
}

/** Slabs that have been changed, rock or have sunk, and trenches filled in from the kerb to a house. */
function mended(p: Paving, c: DeckCtx, look: PavingLook): void {
  const { w, plan } = p;
  const rim = plan.rim().filter((r) => r.kerb && r.side >= 0 && plan.sides[r.side] === 'wall');
  rim.forEach((r, i) => {
    const s = (n: number) => c.crnd(320 + i * 7 + n);
    const deep = Math.hypot(r.x - r.sx, r.z - r.sz);
    if (deep < 0.6 || s(0) > 0.45) return;
    const turn = Math.atan2(-r.ox, r.oz);
    if (look.dug && s(0) < 0.09) {
      const t = 0.06 / deep;
      p.patch(r.sx + (r.x - r.sx) * (0.5 - t), r.sz + (r.z - r.sz) * (0.5 - t), 0.5 + s(1) * 0.3, deep - 0.2, turn, [Mat.asphalt, 0x303236, 0.4], 0.005);
      return;
    }
    const t = 0.3 + s(1) * 0.4;
    const [x, z] = [r.sx + (r.x - r.sx) * t, r.sz + (r.z - r.sz) * t];
    const [mat, tint, wear] = look.walk;
    const h = (s(2) < 0.5 ? 0.42 : 0.3) / 2;
    const [a, b] = [(s(3) - 0.5) * 0.05, (s(4) - 0.5) * 0.05];
    const y = (u: number, v: number) => 0.012 + u * a + v * b;
    w.push().frame(x, DECK_Y + plan.walkway(x, z), z, Math.cos(turn), Math.sin(turn)).stream('detail');
    w.surface(mat === Mat.paving || mat === Mat.stonePaving ? Mat.concrete : mat, shade(tint, (s(5) - 0.5) * 0.3), { wear });
    const at = [[-h, h], [h, h], [h, -h], [-h, -h]].map(([u, v]) => [u!, y(u!, v!), v!] as const);
    w.quad(at[0]!, at[1]!, at[2]!, at[3]!, [x, z, x + h * 2, z + h * 2]);
    for (let k = 0; k < 4; k++) {
      const [e, f] = [at[k]!, at[(k + 1) & 3]!];
      w.quad([e[0], -0.01, e[2]], [f[0], -0.01, f[2]], f, e);
    }
    w.pop();
  });
}

/** Curve from a to b, pulled towards m. */
export const bend = (a: Spot, m: Spot, b: Spot, parts = 6): Spot[] =>
  Array.from({ length: parts + 1 }, (_, i) => {
    const t = i / parts;
    const [p, q, r] = [(1 - t) * (1 - t), 2 * t * (1 - t), t * t];
    return [a[0] * p + m[0] * q + b[0] * r, a[1] * p + m[1] * q + b[1] * r] as const;
  });

function manhole(p: Paving, c: DeckCtx, [x, z]: Spot): void {
  if (p.plan.paved(x, z)) return;
  const { w } = p;
  w.frame(x, DECK_Y + p.plan.lane(x, z).y, z);
  w.stream('detail').prop('manhole_cover', 0, -0.055, 0, { yaw: c.crnd(79) * 6.3, seed: c.crnd(78) });
  if (c.headroom > 20 && c.crnd(46) < 0.4) w.anchor('steam', 0, 0.05, 0, 0.6, 0xcfd8dd);
}

/** Paint where cars once went: edge lines along the kerb, a crossing, a stop. */
function markings(p: Paving, c: DeckCtx, look: PavingLook): void {
  const { plan } = p;
  if (!look.painted || plan.square) return;
  const white = { tint: 0xb9b6aa, seed: c.crnd(70), opacity: 0.8 };
  // Whole stretches of road have lost their lines; they fade out rather than stop.
  const left = Math.min(0.8, 3 * swell(c.cx / 24, c.cz / 24) - 1.05);
  if (left > 0.08) for (const { points, closed } of plan.kerbs()) if (!closed) p.line(points, 0.42, 0.1, { ...white, opacity: left });
  const through = [0, 1].find((k) => plan.sides[k] === 'joined' && plan.sides[k + 2] === 'joined' && plan.sides[k + 1] !== 'joined' && plan.sides[(k + 3) & 3] !== 'joined');
  if (through === undefined) return;
  const [a, b] = [gate(p, through), gate(p, through + 2)];
  const turn = Math.atan2(b[0] - a[0], a[1] - b[1]);
  const [m, n]: Spot = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  const kind = c.crnd(71);
  if (kind < 0.12) p.mark('crossing', m, n, across(p, m, n, turn), 2.6, turn, white);
  else if (kind < 0.24) p.mark('stop', m, n, 1.5, 2.8, turn, white);
  else if (kind < 0.4) p.mark('tyre', m, n, 1.6, 4.5, turn + (c.crnd(72) - 0.5) * 0.3, { seed: c.crnd(73), opacity: 0.6 });
}

/** Clear width of the lane at a point, seen along `turn`. */
export function across(p: Paving, x: number, z: number, turn: number): number {
  const [dx, dz] = [Math.cos(turn), Math.sin(turn)];
  let r = 0.6;
  while (r < 4 && !p.plan.paved(x + dx * (r + 0.6), z + dz * (r + 0.6)) && !p.plan.paved(x - dx * (r + 0.6), z - dz * (r + 0.6))) r += 0.2;
  return r * 2;
}

/** Points of the kerb line beside one wall or quay, with the frame set along it: x from corner to corner, z inwards. */
export const kerbOf = (p: Paving, side: number): Rim[] => p.plan.rim().filter((r) => r.kerb && r.side === side);

/** Frame on one side of the deck, z inwards. Returns its length. */
export const sideFrame = (w: MeshWriter, c: DeckCtx, k: number): number => edgeIn(w, c.foot, k, DECK_Y);
