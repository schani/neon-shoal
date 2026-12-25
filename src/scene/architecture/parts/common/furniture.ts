import { Mat, type MeshWriter } from '../../../../engine';
import { DECK_Y, type StyleId } from '../../../../model';
import type { DeckCtx } from '../../context';
import type { Rim } from '../../streetPlan';
import { type Character, characterAt, stretchAt } from './character';
import { clustersOf } from './clutter';
import { edgeIn } from './frames';
import { kerbItemsOf } from './kerbItems';
import { downlight, HALOGEN } from './lamps';
import type { Paving } from './paving';
import { posts } from './posts';
import { quayUse } from './quay';
import { harbourLight, quayside } from './quayEdge';

/** Districts with cars worth keeping off the pavement, with scooters at the kerb, and with street sweepers. */
const BOLLARDS = new Set<StyleId>([0, 2, 5]);
const PARKED = new Set<StyleId>([0, 1, 5]);
const TIDY = new Set<StyleId>([2]);
/** A deck with this many models on it gets nothing more at its kerbs. */
const FULL = 16;

/** How much of everything a street has: shares of the corners, quays and kerbs that are taken, scooters, works, sheets of litter. */
interface Fill {
  corner: number;
  quay: number;
  kerb: number;
  scooter: number;
  works: number;
  litter: number;
}
const FILL: Record<Character | 'passage', Fill> = {
  living: { corner: 0.8, quay: 0.45, kerb: 0.45, scooter: 0.38, works: 0.03, litter: 3 },
  market: { corner: 0.95, quay: 0.7, kerb: 0.75, scooter: 0.24, works: 0, litter: 6 },
  service: { corner: 0.92, quay: 0.4, kerb: 0.6, scooter: 0.2, works: 0.08, litter: 5 },
  wide: { corner: 0.5, quay: 0.22, kerb: 0.3, scooter: 0.1, works: 0.05, litter: 1 },
  passage: { corner: 0.95, quay: 0.3, kerb: 0.85, scooter: 0.45, works: 0, litter: 4 },
};

/** What stands on a street: rails and moorings at the water, lamps, and the things people leave there. */
export function furnish(w: MeshWriter, c: DeckCtx, p: Paving): void {
  for (let k = 0; k < 4; k++) if (c.edges[k] === 'open') quayside(w, c, k);
  posts(w, c, p);
  if (c.reserved) return;
  const fill = FILL[c.covered && c.headroom < 9 ? 'passage' : characterAt(c.style, c.cx, c.cz)];
  corners(w, c, fill);
  for (let k = 0; k < 4; k++) if (c.edges[k] === 'open') place(w, c, k, fill);
  harbourLight(w, c);
  kerbside(w, c, p, fill);
  litter(p, c, fill);
}

/** Dead corners between two houses fill up. */
function corners(w: MeshWriter, c: DeckCtx, fill: Fill): void {
  const { quads } = c.town.grid;
  for (let k = 0; k < 4; k++) {
    if (c.edges[k] !== 'abuts' || c.edges[(k + 3) & 3] !== 'abuts' || c.frnd(k, 160) > fill.corner) continue;
    const kind = clustersOf(c.town.grid, c.style).corner(quads[c.cell * 4 + k]!);
    const l = edgeIn(w, c.foot, k, DECK_Y);
    if (!kind || l < kind.wide + 1.2) continue;
    w.translate(0.05, 0, -0.18);
    kind.draw(w, (i) => c.frnd(k, 1000 + i));
  }
}

/** Benches, carts and tables along the water, clear of the railing. */
function place(w: MeshWriter, c: DeckCtx, k: number, fill: Fill): void {
  if (c.frnd(k, 170) > fill.quay || (c.covered && c.headroom < 3) || quayUse(c, k) === 'steps') return;
  const kind = clustersOf(c.town.grid, c.style).place(c.town.grid.quads[c.cell * 4 + k]!);
  const l = edgeIn(w, c.foot, k, DECK_Y);
  if (!kind || l < kind.wide + 1.4) return;
  // Someone sitting here looks across the lane or out to sea.
  w.translate(l * 0.5 - kind.wide / 2 + (c.frnd(k, 172) - 0.5) * (l - kind.wide - 1.2), 0, 0.95);
  kind.draw(w, (i) => c.frnd(k, 1300 + i));
}

/** Kinds of bollard, one to a stretch of street: height, radius, material, tint, and whether a band runs round it. */
const BOLLARD_KINDS = [
  [0.9, 0.055, Mat.steel, 0xa9adb0, true],
  [0.7, 0.13, Mat.concrete, 0x8a8880, false],
  [0.95, 0.07, Mat.chippedPaint, 0x2f3437, true],
  [0.8, 0.05, Mat.plastic, 0xb0602c, true],
  [1, 0.045, Mat.chippedPaint, 0x9a8436, false],
] as const;

/** Bollards where cars might mount a corner; one thing or another beside the kerb; scooters left in the gutter. */
function kerbside(w: MeshWriter, c: DeckCtx, p: Paving, fill: Fill): void {
  const { plan } = p;
  if (plan.square) return;
  plan.kerbs().forEach(({ points, closed }, n) => {
    if (closed) return;
    const s = c.crnd(180 + points[0]!.side);
    const round = points.every((r) => r.side < 0 || plan.sides[r.side] === 'joined');
    if (round && BOLLARDS.has(c.style) && s < 0.6) bollards(w, c, p, points);
    const run = points.filter((r) => r.side >= 0 && plan.sides[r.side] === 'wall');
    if (run.length < 3) return;
    if (n === 0 && c.crnd(210) < fill.works && c.style !== 1) return roadworks(w, c, p, run[run.length >> 1]!);
    const t = c.crnd(182 + n);
    if (t < fill.kerb && w.props.length < FULL) {
      const r = run[1 + Math.floor((t / fill.kerb) * (run.length - 2))]!;
      const l = Math.hypot(r.ox, r.oz) || 1;
      const [x, z] = [r.x - (r.ox / l) * 0.4, r.z - (r.oz / l) * 0.4];
      w.frame(x, DECK_Y + plan.walkway(x, z), z, r.oz / l, -r.ox / l);
      kerbItemsOf(c.town.grid, c.style)(c.cell, n)(w, (i) => c.crnd(700 + n * 50 + i));
    }
    if (s > fill.scooter || w.props.length > FULL || !PARKED.has(c.style)) return;
    for (let i = 0; i < (s < fill.scooter * 0.3 ? 2 : 1); i++) {
      const r = run[Math.min(run.length - 1, Math.floor(run.length / 2) + i)]!;
      const [x, z] = [r.x + r.ox * 0.48, r.z + r.oz * 0.48];
      const l = Math.hypot(r.ox, r.oz);
      w.frame(x, DECK_Y + plan.lane(x, z).y, z, r.oz / l, -r.ox / l).stream('detail');
      w.prop('scooter', 0, 0, 0, { yaw: Math.PI / 2 + (c.crnd(190 + i) - 0.5) * 0.3, seed: c.crnd(192 + i), tint: [0xffffff, 0x8a4038, 0x4d6a5a, 0x3f4f66, 0xa08a50][Math.floor(c.crnd(194) * 5 + i * 2) % 5]!, wear: 0.7 });
    }
  });
}

/** A row along the kerb; here and there one leans or has gone. */
function bollards(w: MeshWriter, c: DeckCtx, p: Paving, points: readonly Rim[]): void {
  const [h, r, mat, tint, band] = BOLLARD_KINDS[Math.floor(stretchAt(c.cx, c.cz, 22, 4) * BOLLARD_KINDS.length)]!;
  p.along(points, 1.35, (a, _, i) => {
    const s = c.crnd(220 + i);
    if (!i || s < 0.1) return;
    const [x, z] = [a.x - a.ox * 0.3, a.z - a.oz * 0.3];
    w.frame(x, DECK_Y + p.plan.walkway(x, z), z).rotate('z', s > 0.88 ? (s - 0.94) * 4 : 0).stream('detail').surface(mat, tint, { wear: 0.8 });
    w.cylinder(0, 0, 0, h, r, r * 0.92, 9, 'none').cylinder(0, h, 0, h + r * 0.6, r * 0.92, r * 0.5, 9, 'top');
    if (band) w.surface(Mat.metal, 0xb8b6aa, { wear: 0.7 }).cylinder(0, h * 0.8, 0, h * 0.88, r + 0.003, r + 0.003, 9, 'none');
  });
}

/** A hole somebody is still working on, fenced with whatever was on the van. */
function roadworks(w: MeshWriter, c: DeckCtx, p: Paving, r: Rim): void {
  const [x, z] = [r.x + r.ox * 1.05, r.z + r.oz * 1.05];
  const turn = Math.atan2(-r.ox, r.oz);
  const s = (i: number) => c.crnd(211 + i);
  const kind = s(20);
  p.patch(x, z, 1.5 + s(21) * 0.6, 0.75, turn, [Mat.soil, 0x2f2a24, 1], 0.009);
  w.frame(x, DECK_Y + p.plan.lane(x, z).y, z, Math.cos(turn), Math.sin(turn)).stream('detail');
  const cone = (i: number, cx: number, cz: number) => w.prop('traffic_cone', cx + (s(4 + i) - 0.5) * 0.2, 0, cz + (s(8 + i) - 0.5) * 0.15, { yaw: s(4 + i) * 6, seed: s(4 + i), wear: 0.8 });
  if (kind < 0.4) {
    for (const [i, e] of [-1.15, 1.15].entries()) w.prop('barrier_striped', e, 0, 0, { yaw: Math.PI / 2 + (s(i) - 0.5) * 0.3, scale: 0.8, seed: s(i), wear: 0.8 });
    for (let i = 0; i < 4; i++) cone(i, -0.9 + i * 0.6, 0.62);
    w.prop('rubble', -0.2, 0, -0.35, { yaw: s(12) * 6, scale: 0.55, seed: s(12) }).prop('cement_bag', 0.6, 0, -0.42, { yaw: 1.4, seed: s(13), wear: 0.7 });
  } else if (kind < 0.7) {
    // Pins and orange tape.
    const pins = [[-1.2, -0.5], [-1.25, 0.6], [0, 0.68], [1.2, 0.6], [1.15, -0.5]] as const;
    w.surface(Mat.rust, 0x6a5040, { wear: 1 });
    for (const [i, [a, b]] of pins.entries()) w.tube([[a, 0, b], [a + (s(i) - 0.5) * 0.12, 1, b]], 0.011, 5);
    w.stream('foliage').surface(Mat.plastic, 0xb5622c, { wear: 0.6 });
    pins.slice(1).forEach(([a, b], i) => {
      const [e, f] = pins[i]!;
      const [m, n] = [0.62 + s(5 + i) * 0.2, 0.62 + s(6 + i) * 0.2];
      w.quad([e, m, f], [a, n, b], [a, n + 0.09, b], [e, m + 0.09, f]);
    });
    w.stream('detail').prop('rubble', 0.35, 0, -0.3, { yaw: s(12) * 6, scale: 0.65, seed: s(12) }).prop('bucket', -0.7, 0, -0.35, { yaw: s(13) * 6, scale: 0.8, seed: s(13) });
    w.surface(Mat.timber, 0x7a664e, { wear: 1 }).box(-0.55, 0.01, -0.5, -0.3, 0.05, 0.55, 'b').box(-0.27, 0.01, -0.45, -0.03, 0.05, 0.6, 'b');
  } else {
    // Closed for the night with plates.
    w.surface(Mat.diamondPlate, 0x4a4843, { wear: 1 }).box(-0.95, 0.008, -0.5, 0.1, 0.032, 0.5, 'b').box(0.14, 0.008, -0.46, 1.05, 0.03, 0.52, 'b');
    cone(0, -1.2, 0.45);
    cone(1, 1.25, 0.3);
    w.prop('barrier_striped', 0.1, 0, 0.72, { yaw: (s(0) - 0.5) * 0.2, scale: 0.8, seed: s(0), wear: 0.9 });
    return;
  }
  w.prop('flood_light_floor', 0.95, 0.02, -0.35, { yaw: -1.2, glow: 1, seed: s(14) });
  downlight(w, 0.85, 0.35, -0.3, HALOGEN, 220, 0.9, { dir: [-1, -0.15, 0.3], w: 0.2, shadow: 0.6 });
}

/** Paper trodden into the ground, weeds in the joints. */
function litter(p: Paving, c: DeckCtx, fill: Fill): void {
  const { w, plan } = p;
  const rim = plan.rim().filter((r) => r.kerb);
  if (!rim.length || TIDY.has(c.style)) return;
  for (let i = 0; i < fill.litter; i++) {
    const r = rim[Math.floor(c.crnd(200 + i * 2) * rim.length)]!;
    const s = c.crnd(201 + i * 2);
    if (s < 0.45) p.mark('flyers', r.x + r.ox * (0.2 + s), r.z + r.oz * (0.2 + s), 0.3 + s * 0.5, 0.3 + s * 0.5, s * 40, { seed: s * 2, opacity: 0.8 });
    else if (s < 0.75) {
      const [x, z] = [r.x + (r.sx - r.x) * 0.72, r.z + (r.sz - r.z) * 0.72];
      w.frame(x, DECK_Y, z).stream('detail').prop('weeds', 0, 0, 0, { yaw: s * 40, scale: 0.7 + s * 0.6, seed: s });
    }
  }
}
