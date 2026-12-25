import { Mat, type MeshWriter } from '../../../../engine';
import { DECK_Y, type StyleId } from '../../../../model';
import type { DeckCtx } from '../../context';
import type { Rim } from '../../streetPlan';
import { CORNERS, PLACES } from './clutter';
import { edgeIn } from './frames';
import { downlight, HALOGEN } from './lamps';
import type { Paving } from './paving';
import { posts } from './posts';
import { quayUse, stepsAt } from './quay';
import { block } from './shapes';

/** Districts with cars worth keeping off the pavement, with scooters at the kerb, and with street sweepers. */
const BOLLARDS = new Set<StyleId>([0, 2, 5]);
const PARKED = new Set<StyleId>([0, 1, 5]);
const TIDY = new Set<StyleId>([2]);

/** What stands on a street: rails and moorings at the water, lamps, and the things people leave there. */
export function furnish(w: MeshWriter, c: DeckCtx, p: Paving): void {
  for (let k = 0; k < 4; k++) if (c.edges[k] === 'open') quayside(w, c, k);
  posts(w, c, p);
  if (c.reserved) return;
  corners(w, c);
  for (let k = 0; k < 4; k++) if (c.edges[k] === 'open') place(w, c, k);
  harbourLight(w, c);
  kerbside(w, c, p);
  litter(p, c);
}

/** Dead corners between two houses fill up. */
function corners(w: MeshWriter, c: DeckCtx): void {
  const kinds = CORNERS[c.style];
  for (let k = 0; k < 4; k++) {
    if (!kinds.length || c.edges[k] !== 'abuts' || c.edges[(k + 3) & 3] !== 'abuts' || c.frnd(k, 160) > 0.85) continue;
    const kind = kinds[Math.floor(c.frnd(k, 161) * kinds.length)]!;
    const l = edgeIn(w, c.foot, k, DECK_Y);
    if (l < kind.wide + 1.2) continue;
    w.translate(0.05, 0, -0.18);
    kind.draw(w, (i) => c.frnd(k, 1000 + i));
  }
}

/** Mast on a corner of the quay with a red or green lamp for the boats. */
function harbourLight(w: MeshWriter, c: DeckCtx): void {
  const k = [0, 1, 2, 3].find((i) => c.edges[i] === 'open' && c.edges[(i + 3) & 3] === 'open');
  if (k === undefined || c.frnd(k, 175) > 0.3 * (1 - c.homely)) return;
  const color = c.frnd(k, 176) < 0.6 ? 0xff2416 : 0x28ff7a;
  edgeIn(w, c.foot, k, DECK_Y);
  const [x, z] = [0.55, 0.55];
  w.stream('detail').surface(Mat.metal, color === 0x28ff7a ? 0x2f5a45 : 0x7a2f26, { wear: 1 });
  w.cylinder(x, 0, z, 0.35, 0.16, 0.14, 10, 'top').cylinder(x, 0.35, z, 2.9, 0.05, 0.045, 8, 'none').cylinder(x, 2.9, z, 2.95, 0.12, 0.12, 10, 'both').cylinder(x, 3.17, z, 3.25, 0.12, 0.03, 10, 'both');
  w.stream('core').surface(Mat.neon, color, { glow: 0.45 }).cylinder(x, 2.95, z, 3.17, 0.08, 0.08, 9, 'none');
  w.light('point', x, 3.06, z, { color, power: 14, w: 0.2 });
}

/** Benches, carts and tables along the water, clear of the railing. */
function place(w: MeshWriter, c: DeckCtx, k: number): void {
  const kinds = PLACES[c.style];
  if (c.frnd(k, 170) > 0.42 || (c.covered && c.headroom < 3) || quayUse(c, k) === 'steps') return;
  const kind = kinds[Math.floor(c.frnd(k, 171) * kinds.length)]!;
  const l = edgeIn(w, c.foot, k, DECK_Y);
  if (l < kind.wide + 1.4) return;
  // Someone sitting here looks across the lane or out to sea.
  w.translate(l * 0.5 - kind.wide / 2 + (c.frnd(k, 172) - 0.5) * (l - kind.wide - 1.2), 0, 0.95);
  kind.draw(w, (i) => c.frnd(k, 1300 + i));
}

/** Bollards where cars might mount a corner; scooters left in the gutter. */
function kerbside(w: MeshWriter, c: DeckCtx, p: Paving): void {
  const { plan } = p;
  if (plan.square) return;
  for (const { points, closed } of plan.kerbs()) {
    if (closed) continue;
    const s = c.crnd(180 + points[0]!.side);
    const round = points.every((r) => r.side < 0 || plan.sides[r.side] === 'joined');
    if (round && BOLLARDS.has(c.style) && s < 0.6) {
      w.frame(0, 0, 0).stream('detail').surface(Mat.steel, 0xa9adb0, { wear: 0.6 });
      p.along(points, 1.35, (a, b, i) => {
        if (!i) return;
        const [x, z] = [a.x - a.ox * 0.3, a.z - a.oz * 0.3];
        const y = DECK_Y + plan.walkway(x, z);
        w.cylinder(x, y, z, y + 0.9, 0.055, 0.055, 9, 'none').cylinder(x, y + 0.9, z, y + 0.93, 0.055, 0.035, 9, 'top').cylinder(x, y + 0.78, z, y + 0.82, 0.057, 0.057, 9, 'none');
      });
    }
    const run = points.filter((r) => r.side >= 0 && plan.sides[r.side] === 'wall');
    if (run.length >= 3 && c.crnd(210) < 0.06 && c.style !== 1) {
      roadworks(w, c, p, run[run.length >> 1]!);
      break;
    }
    if (run.length < 3 || s < 0.62 || !PARKED.has(c.style)) continue;
    const n = s > 0.88 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const r = run[Math.min(run.length - 1, Math.floor(run.length / 2) + i)]!;
      const [x, z] = [r.x + r.ox * 0.48, r.z + r.oz * 0.48];
      const l = Math.hypot(r.ox, r.oz);
      w.frame(x, DECK_Y + plan.lane(x, z).y, z, r.oz / l, -r.ox / l).stream('detail');
      w.prop('scooter', 0, 0, 0, { yaw: Math.PI / 2 + (c.crnd(190 + i) - 0.5) * 0.3, seed: c.crnd(192 + i), tint: [0xffffff, 0x8a4038, 0x4d6a5a, 0x3f4f66][Math.floor(c.crnd(194 + i) * 4)]!, wear: 0.7 });
    }
  }
}

/** A hole somebody is still working on: barriers, cones, spoil and a work lamp. */
function roadworks(w: MeshWriter, c: DeckCtx, p: Paving, r: Rim): void {
  const [x, z] = [r.x + r.ox * 1.05, r.z + r.oz * 1.05];
  const turn = Math.atan2(-r.ox, r.oz);
  p.patch(x, z, 1.7, 0.75, turn, [Mat.soil, 0x2f2a24, 1], 0.009);
  w.frame(x, DECK_Y + p.plan.lane(x, z).y, z, Math.cos(turn), Math.sin(turn)).stream('detail');
  const s = (i: number) => c.crnd(211 + i);
  for (const [i, e] of [-1.15, 1.15].entries()) w.prop('barrier_striped', e, 0, 0, { yaw: Math.PI / 2 + (s(i) - 0.5) * 0.3, scale: 0.8, seed: s(i), wear: 0.8 });
  for (let i = 0; i < 4; i++) w.prop('traffic_cone', -0.9 + i * 0.6 + (s(4 + i) - 0.5) * 0.2, 0, 0.62 + (s(8 + i) - 0.5) * 0.15, { yaw: s(4 + i) * 6, seed: s(4 + i), wear: 0.8 });
  w.prop('rubble', -0.2, 0, -0.35, { yaw: s(12) * 6, scale: 0.55, seed: s(12) }).prop('cement_bag', 0.6, 0, -0.42, { yaw: 1.4, seed: s(13), wear: 0.7 });
  w.prop('flood_light_floor', 0.95, 0.02, -0.35, { yaw: -1.2, glow: 1, seed: s(14) });
  downlight(w, 0.85, 0.35, -0.3, HALOGEN, 220, 0.9, { dir: [-1, -0.15, 0.3], w: 0.2, shadow: 0.6 });
}

/** Paper trodden into the ground, weeds in the joints. */
function litter(p: Paving, c: DeckCtx): void {
  const { w, plan } = p;
  const rim = plan.rim().filter((r) => r.kerb);
  if (!rim.length || TIDY.has(c.style)) return;
  for (let i = 0; i < 3; i++) {
    const r = rim[Math.floor(c.crnd(200 + i) * rim.length)]!;
    const s = c.crnd(203 + i);
    if (s < 0.45) p.mark('flyers', r.x + r.ox * (0.2 + s), r.z + r.oz * (0.2 + s), 0.3 + s * 0.5, 0.3 + s * 0.5, s * 40, { seed: s * 2, opacity: 0.8 });
    else if (s < 0.75) {
      const [x, z] = [r.x + (r.sx - r.x) * 0.72, r.z + (r.sz - r.z) * 0.72];
      w.frame(x, DECK_Y, z).stream('detail').prop('weeds', 0, 0, 0, { yaw: s * 40, scale: 0.7 + s * 0.6, seed: s });
    }
  }
}

/** Coping stones, then a railing for walkers or bollards for boats. */
function quayside(w: MeshWriter, c: DeckCtx, k: number): void {
  const l = edgeIn(w, c.foot, k, DECK_Y);
  w.stream('core');
  const n = Math.max(2, Math.round(l / 1.3));
  for (let i = 0; i < n; i++) {
    const [a, b] = [(l * i) / n, (l * (i + 1)) / n];
    const s = c.frnd(k, 120 + i);
    w.surface(Mat.concrete, [0x7d7b76, 0x73726e, 0x84827c][Math.floor(s * 3)]!, { wear: 0.7 });
    const h = 0.03 + s * 0.008;
    w.quad([a, h - 0.03, -0.03], [a, h, 0], [b, h, 0], [b, h - 0.03, -0.03]);
    w.quad([a, h, 0], [a, h, 0.42], [b, h, 0.42], [b, h, 0]);
    w.quad([a, h, 0.42], [a, 0, 0.44], [b, 0, 0.44], [b, h, 0.42]);
    w.quad([a, -0.3, -0.03], [a, h - 0.03, -0.03], [b, h - 0.03, -0.03], [b, -0.3, -0.03]);
  }
  if (c.reserved) return;
  const use = quayUse(c, k);
  const y = 0.035;
  if (use === 'steps' && l > 4.5) {
    // The landing lies between stepsAt(l) − 1.1 and stepsAt(l) from the other end.
    const gap = l - stepsAt(l);
    pipeRail(w, 0.1, gap, y, 0.16);
    pipeRail(w, gap + 1.1, l - 0.1, y, 0.16);
    w.push().translate(gap + 0.55, 0, 0).rotate('y', Math.PI).anchor('landing', 0, 0, 0).pop();
  } else if (use === 'mooring' || use === 'tyres' || use === 'piles') {
    berth(w, c, k, l, y);
  } else if (use === 'ladder') {
    const x = l * (0.7 - 0.4 * c.frnd(k, 12));
    pipeRail(w, 0.1, x - 0.4, y, 0.16);
    pipeRail(w, x + 0.4, l - 0.1, y, 0.16);
  } else pipeRail(w, 0.1, l - 0.1, y, 0.16);
}

/** Working edge: a timber kerb, bollards with their lines, now and then a lifebuoy or a coil of rope. */
function berth(w: MeshWriter, c: DeckCtx, k: number, l: number, y: number): void {
  const s = c.frnd(k, 140);
  w.stream('detail').surface(Mat.timber, 0x5b5046, { wear: 1 });
  block(w, 0.2, y + 0.05, 0.05, l - 0.2, y + 0.2, 0.2, 0.015);
  for (let x = 0.5; x < l - 0.4; x += 1.6) w.box(x, y, 0.07, x + 0.22, y + 0.06, 0.18, 'tb');
  const posts = l > 5 ? [0.24, 0.76] : [0.5];
  for (const t of posts) {
    const x = l * t;
    w.prop('bollard', x, y, 0.55, { yaw: s * 6, tint: 0x5a5d5e, wear: 0.9, seed: s });
    w.surface(Mat.fabric, 0x8d8068, { wear: 0.8 });
    if (c.frnd(k, 141 + Math.round(t * 9)) < 0.55) {
      for (const h of [0.2, 0.235, 0.27]) w.tube(Array.from({ length: 9 }, (_, i) => [x + Math.cos(i * 0.785) * 0.15, y + h, 0.55 + Math.sin(i * 0.785) * 0.15] as const), 0.016, 4);
      w.tube([[x + 0.1, y + 0.24, 0.44], [x + 0.25, y + 0.21, 0.1], [x + 0.3, y - 0.1, -0.14], [x + 0.34, y - 0.7, -0.16]], 0.015, 5);
    }
  }
  if (s < 0.4) w.prop('rope_coil', l * 0.5, y, 0.75, { yaw: s * 9, scale: 1.1, seed: s, wear: 0.7 });
  else if (s < 0.62) {
    w.surface(Mat.galvanised, 0x8d9294, { wear: 0.8 }).cylinder(l * 0.5, 0, 0.6, 1.5, 0.028, 0.028, 7, 'top');
    w.prop('lifebuoy', l * 0.5, 1.05, 0.63, { seed: s, wear: 0.6 });
  }
}

/** Galvanised pipe railing, 1.1 m high, along x. */
export function pipeRail(w: MeshWriter, x0: number, x1: number, y: number, z: number, tint = 0x8d9294): void {
  const l = x1 - x0;
  if (l < 0.5) return;
  w.stream('detail').surface(Mat.galvanised, tint, { wear: 0.7 });
  const n = Math.max(1, Math.round(l / 1.8));
  for (let i = 0; i <= n; i++) {
    const x = x0 + (l * i) / n;
    w.cylinder(x, y, z, y + 1.08, 0.024, 0.024, 6, 'none').box(x - 0.06, y, z - 0.06, x + 0.06, y + 0.012, z + 0.06, 'b');
  }
  w.tube([[x0, y + 1.09, z], [x1, y + 1.09, z]], 0.026, 7).tube([[x0, y + 0.72, z], [x1, y + 0.72, z]], 0.018, 6).tube([[x0, y + 0.36, z], [x1, y + 0.36, z]], 0.018, 6);
}
