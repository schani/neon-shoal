import { Mat, type MeshWriter } from '../../../../engine';
import { DECK_Y } from '../../../../model';
import type { DeckCtx, QuayCtx, UnderCtx } from '../../context';
import { shrunk, standardDeck, standardQuay, underside } from '../common';
import { lookFor, trim } from './look';
import { ROUND, roundedFoot } from './outline';
import { palmTub } from './rooftop';

/** Terrazzo pavements round a worn carriageway, palms in tubs where nobody walks. */
export function deck(w: MeshWriter, c: DeckCtx): void {
  standardDeck(w, c, { ground: Mat.terrazzo, color: 0x8f877c, street: Mat.asphalt, streetColor: 0x4b4a48, kerb: 0x9a9387, light: 0xffc890, lamp: 0xffc58c, railing: 0x6f746f });
  if (c.reserved || c.covered || c.headroom < 9) return;
  const k = lookFor(c);
  // Corners between two walls or two sea edges are out of everyone's way.
  for (let i = 0; i < 4; i++) {
    if (c.edges[i] === 'joined' || c.edges[(i + 3) % 4] === 'joined' || c.rnd(30 + i) > 0.55) continue;
    const [gx, gz] = [c.cx - c.foot[i * 2]!, c.cz - c.foot[i * 2 + 1]!];
    const l = Math.hypot(gx, gz) || 1;
    w.frame(c.foot[i * 2]! + (gx / l) * 1.35, DECK_Y, c.foot[i * 2 + 1]! + (gz / l) * 1.35);
    palmTub(w, k, 0, 0, c.rnd(40 + i), 0.95 + 0.3 * c.rnd(44 + i));
  }
}

export const quay = (w: MeshWriter, c: QuayCtx): void => standardQuay(w, c, { wall: 0x8d877c, coping: 0xa39b8d, light: 0xffc890 });

/** Rendered soffit, rounded with the wall above, over the beams that carry it. */
export function soffit(w: MeshWriter, c: UnderCtx): void {
  const k = lookFor(c);
  trim(w.stream('core'), k).slab(roundedFoot(c, ROUND), c.y, false);
  underside(w, { ...c, foot: shrunk(c.foot, 0.4) }, { mat: Mat.plaster, color: k.trim, beam: k.trim, light: 0xffc890 });
}
