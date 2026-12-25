import type { MeshWriter } from '../../../../engine';
import type { DeckCtx, QuayCtx } from '../../context';
import { streetDeck, standardQuay } from '../common';
import { lookFor } from './facade';

const STONE = 0x8e969d;

/** Dark stone and clean asphalt. */
export function deck(w: MeshWriter, c: DeckCtx): void {
  streetDeck(w, c);
}

export function quay(w: MeshWriter, c: QuayCtx): void {
  const k = lookFor(c);
  standardQuay(w, c, { wall: 0x3a4249, coping: STONE, light: k.neon });
}
