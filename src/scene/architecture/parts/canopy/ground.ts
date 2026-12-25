import { Mat, type MeshWriter } from '../../../../engine';
import { DECK_Y } from '../../../../model';
import type { DeckCtx, QuayCtx, UnderCtx } from '../../context';
import { edgeOut, standardDeck, standardQuay, underside } from '../common';
import { concrete, lookFor } from './look';
import { fern, grassTuft, green, HAND, hedgeRow, leafSurface, smallTree, vineCurtain } from './plants';

/** Concrete streets coming apart, with trees where they were planted and where they were not. */
export function deck(w: MeshWriter, c: DeckCtx): void {
  standardDeck(w, c, { ground: Mat.mossConcrete, color: 0x787a6f, street: Mat.crackedAsphalt, streetColor: 0x4b4c47, kerb: 0x7c7d72, light: 0xffe0c0, lamp: 0xffd9b0, railing: 0x6b5a4a });
  if (c.reserved) return;
  const k = lookFor(c);
  for (let i = 0; i < 4; i++) {
    const [a, b] = [c.edges[i]!, c.edges[(i + 3) % 4]!];
    if (a === 'joined' || b === 'joined') continue;
    const [gx, gz] = [c.cx - c.foot[i * 2]!, c.cz - c.foot[i * 2 + 1]!];
    const l = Math.hypot(gx, gz) || 1;
    w.frame(c.foot[i * 2]! + (gx / l) * 1.45, DECK_Y, c.foot[i * 2 + 1]! + (gz / l) * 1.45, gz / l, -gx / l);
    const s = c.rnd(70 + i);
    if (!c.covered && c.headroom > 6 && s < 0.72) treePit(w, c, s, Math.min(2.1, c.headroom / 4));
    else {
      fern(w, 0, 0, 0, s, 1.3);
      fern(w, 0.6, 0, 0.3, s + 0.2, 0.9);
      hedgeRow(w, -0.8, 0.8, 0, -0.3, s, 1);
    }
    litter(w, 0, 0.3, 1.5, s);
    if (c.covered) w.emit(0, 0.4, 0, 0x5f9a7c, 0.35);
  }
  void k;
}

/** Tree in a square of cast kerbs, roots over the edge, ferns below. */
function treePit(w: MeshWriter, c: DeckCtx, s: number, size: number): void {
  const k = lookFor(c);
  concrete(w.stream('detail'), k);
  const a = 0.72;
  const [t, h] = [0.13, 0.26];
  w.box(-a, 0, -a, a, h, -a + t, 'b').box(-a, 0, a - t, a, h, a, 'b').box(-a, 0, -a + t, -a + t, h, a - t, 'bkf').box(a - t, 0, -a + t, a, h, a - t, 'bkf');
  w.surface(Mat.soil, 0x453a2e).quad([-a, h - 0.05, a], [a, h - 0.05, a], [a, h - 0.05, -a], [-a, h - 0.05, -a]);
  smallTree(w, 0, h - 0.08, 0, s * 7, Math.max(1.2, size) * (0.85 + 0.4 * s));
  for (let i = 0; i < 4; i++) {
    const q = c.rnd(80 + i);
    const [x, z] = [(i % 2 ? 1 : -1) * 0.42, (i < 2 ? 1 : -1) * 0.42];
    if (q < 0.6) fern(w, x, h - 0.05, z, q, 0.8 + 0.4 * q);
    else grassTuft(w, x, h - 0.05, z, q, 1.1);
  }
  w.prop('roots', 0, h - 0.02, 0, { yaw: s * 6, scale: 0.55, seed: s });
}

/** Wet leaves lying on the ground. */
export function litter(w: MeshWriter, x: number, z: number, r: number, seed: number): void {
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
export function quay(w: MeshWriter, c: QuayCtx): void {
  standardQuay(w, c, { wall: 0x75776b, coping: 0x85867a, light: 0xffe0c0 });
  const e = c.wall.edge;
  if (c.frnd(e, 51) < 0.6) vineCurtain(w, c.w * 0.5 * c.frnd(e, 52), c.h - 0.05, 0.14, c.w * 0.45, 2.2, c.frnd(e, 53), green(c.crnd(7)));
}

/** Ribbed slab, stained and dripping, creepers along its free edges. */
export function soffit(w: MeshWriter, c: UnderCtx): void {
  const k = lookFor(c);
  underside(w, c, { mat: k.frame, color: k.frameColor, beam: k.frameColor, light: 0xffe0c0 });
  for (let e = 0; e < 4; e++) {
    if (c.edges[e] !== 'open' || c.rnd(20 + e) > 0.3 + 0.5 * k.grown) continue;
    const l = edgeOut(w, c.foot, e, c.y);
    vineCurtain(w, l * 0.4 * c.rnd(24 + e), 0.02, 0.05, l * 0.55, 1.2 + 1.2 * c.rnd(28 + e), c.rnd(32 + e));
  }
}
