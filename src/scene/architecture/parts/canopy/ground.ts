import { Mat, type MeshWriter } from '../../../../engine';
import { DECK_Y } from '../../../../model';
import type { DeckCtx, UnderCtx, WallCtx } from '../../context';
import { area } from '../../floor';
import { bend, edgeOut, FLUORESCENT, gate, type Paving, shade, standardQuay, streetDeck, underside } from '../common';
import { concrete, lookFor } from './look';
import { fern, grassTuft, green, HAND, hedgeRow, leafSurface, tree, vineCurtain } from './plants';

/** Concrete streets coming apart, with trees where they were planted and where they were not. */
export function deck(w: MeshWriter, c: DeckCtx): void {
  const p = streetDeck(w, c);
  if (c.reserved) return;
  duckboards(w, c, p);
  overgrown(w, c, p);
  for (let i = 0; i < 4; i++) {
    const [a, b] = [c.edges[i]!, c.edges[(i + 3) % 4]!];
    if (a === 'joined' || b === 'joined') continue;
    const [gx, gz] = [c.cx - c.foot[i * 2]!, c.cz - c.foot[i * 2 + 1]!];
    const l = Math.hypot(gx, gz) || 1;
    const [x, z] = [c.foot[i * 2]! + (gx / l) * 1.35, c.foot[i * 2 + 1]! + (gz / l) * 1.35];
    w.frame(x, DECK_Y, z, gz / l, -gx / l);
    const s = c.rnd(70 + i);
    const free = () => p.floor.put(area(-PIT, -PIT, PIT, PIT), { x, z, dx: gz / l, dz: -gx / l });
    if (l > 3.1 && !c.covered && c.headroom > 6 && s < 0.12 + 0.6 * c.lived && free()) treePit(w, c, s, Math.min(8.5, c.headroom * 0.75));
    else {
      fern(w, 0, 0, 0, s, 1.3);
      fern(w, 0.6, 0, 0.3, s + 0.2, 0.9);
      hedgeRow(w, -0.8, 0.8, 0, -0.3, s, 1);
    }
    litter(w, 0, 0.3, 1.5, s);
    if (c.covered) w.emit(0, 0.4, 0, 0x5f9a7c, 0.35);
  }
}

/** Boards laid through the wet from one side of the cell to the other. */
function duckboards(w: MeshWriter, c: DeckCtx, p: Paving): void {
  const joined = [0, 1, 2, 3].filter((k) => p.plan.sides[k] === 'joined');
  if (joined.length < 2 || c.crnd(240) > (p.plan.square ? 0.6 : 0.22)) return;
  const [a, b] = [joined[0]!, joined.at(-1)!];
  const path = bend(gate(p, a), [c.cx, c.cz], gate(p, b), 40);
  w.stream('detail');
  path.slice(0, -1).forEach(([x, z], i) => {
    const s = c.crnd(241 + i);
    if (s < 0.04) return;
    const [nx, nz] = path[i + 1]!;
    const l = Math.hypot(nx - x, nz - z) || 1;
    // Local x runs across the path.
    w.frame(x, DECK_Y + p.plan.height(x, z), z, -(nz - z) / l, (nx - x) / l);
    w.surface(Mat.timber, shade(s > 0.9 ? 0x9a8a70 : 0x685e50, (s - 0.5) * 0.3), { wear: 1, seed: s });
    w.box(-0.46 - s * 0.03, 0.008, -l * 0.42, 0.45 + s * 0.04, 0.034 + s * 0.006, l * 0.42, 'b');
  });
  w.frame(0, 0, 0);
}

/** Moss creeping out of the gutters and across the road, leaves blown up against the kerbs. */
function overgrown(w: MeshWriter, c: DeckCtx, p: Paving): void {
  const s = (i: number) => c.crnd(300 + i);
  for (let i = 0; i < 3; i++) p.mark('moss', c.cx + (s(i) - 0.5) * 4, c.cz + (s(3 + i) - 0.5) * 4, 1.2 + s(6 + i) * 1.6, 1 + s(9 + i) * 1.4, s(12 + i) * 6.3, { seed: s(15 + i) });
  p.plan.rim().filter((r) => r.kerb).forEach((r, i) => {
    const t = s(20 + i);
    if (t > 0.55) return;
    const [x, z] = [r.x + r.ox * 0.25, r.z + r.oz * 0.25];
    if (t < 0.32) p.mark('moss', x, z, 1.3 + t * 2, 0.7 + t, Math.atan2(-r.ox, r.oz), { seed: t * 3 });
    if (t < 0.12 || t > 0.42) {
      w.frame(x, DECK_Y + p.plan.lane(x, z).y, z);
      litter(w, 0, 0, 0.55 + t, t);
    }
  });
  w.frame(0, 0, 0);
}

/** Half the width of the square round a tree. */
const PIT = 0.72;
/** Tree in a square of cast kerbs, roots over the edge, ferns below. */
function treePit(w: MeshWriter, c: DeckCtx, s: number, tall: number): void {
  const k = lookFor(c);
  concrete(w.stream('detail'), k);
  const a = PIT;
  const [t, h] = [0.13, 0.26];
  w.anchor('block', 0, 0, 0, 0.9).box(-a, 0, -a, a, h, -a + t, 'b').box(-a, 0, a - t, a, h, a, 'b').box(-a, 0, -a + t, -a + t, h, a - t, 'bkf').box(a - t, 0, -a + t, a, h, a - t, 'bkf');
  w.surface(Mat.soil, 0x453a2e).quad([-a, h - 0.05, a], [a, h - 0.05, a], [a, h - 0.05, -a], [-a, h - 0.05, -a]);
  tree(w, 0, h - 0.08, 0, tall * (0.55 + 0.6 * s), s * 7);
  for (let i = 0; i < 4; i++) {
    const q = c.rnd(80 + i);
    const [x, z] = [(i % 2 ? 1 : -1) * 0.42, (i < 2 ? 1 : -1) * 0.42];
    if (q < 0.6) fern(w, x, h - 0.05, z, q, 0.8 + 0.4 * q);
    else grassTuft(w, x, h - 0.05, z, q, 1.1);
  }
  w.prop('roots', 0, h - 0.02, 0, { yaw: s * 6, scale: 0.55, seed: s });
}

/** Wet leaves lying on the ground. */
function litter(w: MeshWriter, x: number, z: number, r: number, seed: number): void {
  w.stream('foliage');
  const tones = [0x8a7a42, 0x6f7a48, 0x7a5f3a] as const;
  for (let i = 0; i < 4; i++) {
    const t = (seed * 17 + i * 0.29) % 1;
    leafSurface(w, 'cluster', (HAND + 0.1 + 0.8 * t) / 3, tones[i % 3]!);
    const a = t * 6.28;
    const [px, pz] = [x + Math.cos(a) * r * 0.55, z + Math.sin(a) * r * 0.55];
    const [c, s] = [Math.cos(a * 3) * r * 0.6, Math.sin(a * 3) * r * 0.6];
    const y = 0.02 + i * 0.004;
    w.quad([px - c + s, y, pz - s - c], [px - c - s, y, pz - s + c], [px + c - s, y, pz + s + c], [px + c + s, y, pz + s - c], [0, 0, 1, 1]);
  }
  w.stream('detail');
}

/** Harbour wall with whatever hangs from its coping. */
export function quay(w: MeshWriter, c: WallCtx): void {
  standardQuay(w, c, { builds: ['cast', 'timber', 'brick', 'granite'], wall: 0x75776b, coping: 0x85867a });
  const e = c.wall.edge;
  if (c.frnd(e, 51) < 0.6) vineCurtain(w, c.w * 0.5 * c.frnd(e, 52), c.h - 0.05, 0.14, c.w * 0.45, 2.2, c.frnd(e, 53), green(c.crnd(7)));
}

/** Ribbed slab, stained and dripping, creepers along its free edges. */
export function soffit(w: MeshWriter, c: UnderCtx): void {
  const k = lookFor(c);
  underside(w, c, { mat: k.frame, color: k.frameColor, beam: k.frameColor, light: FLUORESCENT });
  for (let e = 0; e < 4; e++) {
    if (c.edges[e] !== 'open' || c.rnd(20 + e) > 0.3 + 0.5 * k.grown) continue;
    const l = edgeOut(w, c.foot, e, c.y);
    vineCurtain(w, l * 0.4 * c.rnd(24 + e), 0.02, 0.05, l * 0.55, 1.2 + 1.2 * c.rnd(28 + e), c.rnd(32 + e));
  }
}
