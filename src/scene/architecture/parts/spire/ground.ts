import { Mat, type MeshWriter } from '../../../../engine';
import { DECK_Y } from '../../../../model';
import type { DeckCtx, QuayCtx } from '../../context';
import { standardDeck, standardQuay } from '../common';
import { led } from './look';
import { lookFor } from './facade';

const STONE = 0x8e969d;

/** Pale plaza. Flush light lines link the middle of every deck cell to its neighbours, so streets draw themselves. */
export function deck(w: MeshWriter, c: DeckCtx): void {
  const k = lookFor(c);
  standardDeck(w, c, { ground: Mat.paving, color: 0x7d858c, kerb: STONE, light: k.neon, lamp: 0xeaf4ff, railing: 0xaeb6bd, leaf: 0x4f9a62 });
  if (c.reserved) return;
  w.stream('core').frame(0, DECK_Y + 0.02, 0);
  led(w, k.neon, 0.15);
  c.edges.forEach((e, i) => {
    if (e !== 'joined') return;
    const j = (i + 1) % 4;
    const mx = (c.foot[i * 2]! + c.foot[j * 2]!) / 2;
    const mz = (c.foot[i * 2 + 1]! + c.foot[j * 2 + 1]!) / 2;
    const l = Math.hypot(mx - c.cx, mz - c.cz) || 1;
    const nx = (-(mz - c.cz) / l) * 0.08;
    const nz = ((mx - c.cx) / l) * 0.08;
    w.quad([c.cx - nx, 0, c.cz - nz], [c.cx + nx, 0, c.cz + nz], [mx + nx, 0, mz + nz], [mx - nx, 0, mz - nz]);
  });
}

export function quay(w: MeshWriter, c: QuayCtx): void {
  const k = lookFor(c);
  standardQuay(w, c, { wall: 0x3a4249, coping: STONE, light: k.neon });
}
