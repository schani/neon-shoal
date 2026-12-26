import { Mat, type MeshWriter } from '../../../../engine';
import { DECK_Y } from '../../../../model';
import type { DeckCtx, UnderCtx, WallCtx } from '../../context';
import { area } from '../../floor';
import { insetBy, NEUTRAL, standardQuay, streetDeck, underside } from '../common';
import { lookFor, trim } from './look';
import { roundedFoot } from './outline';
import { palmTub } from './rooftop';

/** Terrazzo pavements round a worn carriageway, palms in tubs where nobody walks. */
export function deck(w: MeshWriter, c: DeckCtx): void {
  const p = streetDeck(w, c);
  if (c.reserved || c.covered || c.headroom < 9) return;
  const k = lookFor(c);
  // Corners between two walls or two sea edges are out of everyone's way.
  for (let i = 0; i < 4; i++) {
    if (c.edges[i] === 'joined' || c.edges[(i + 3) % 4] === 'joined' || c.rnd(30 + i) > 0.08 + 0.47 * c.lived) continue;
    const [gx, gz] = [c.cx - c.foot[i * 2]!, c.cz - c.foot[i * 2 + 1]!];
    const l = Math.hypot(gx, gz) || 1;
    if (l < 3) continue;
    const [x, z] = [c.foot[i * 2]! + (gx / l) * 1.35, c.foot[i * 2 + 1]! + (gz / l) * 1.35];
    const size = 0.95 + 0.3 * c.rnd(44 + i);
    const r = 0.6 * size;
    if (!p.floor.put(area(x - r, z - r, x + r, z + r))) continue;
    w.frame(x, DECK_Y, z);
    palmTub(w, k, 0, 0, c.rnd(40 + i), size);
    w.anchor('block', 0, 0, 0, r);
  }
}

export const quay = (w: MeshWriter, c: WallCtx): void => standardQuay(w, c, { wall: 0x8d877c, coping: 0xa39b8d });

/** Rendered soffit, rounded with the wall above, over the beams that carry it. */
export function soffit(w: MeshWriter, c: UnderCtx): void {
  const k = lookFor(c);
  trim(w.stream('core'), k).slab(roundedFoot(c, k.round), c.y + 0.005, false);
  underside(w, { ...c, foot: insetBy(c.foot, (k) => (c.edges[k] === 'open' ? 0.55 : 0)) }, { mat: Mat.plaster, color: k.trim, beam: k.trim, light: NEUTRAL });
}
