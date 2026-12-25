import type { MeshWriter } from '../../../../engine';
import type { DeckCtx, QuayCtx } from '../../context';
import { streetDeck, standardQuay } from '../common';
import { COOL } from './look';

/** Dark stone and clean asphalt. */
export function deck(w: MeshWriter, c: DeckCtx): void {
  streetDeck(w, c);
}

export function quay(w: MeshWriter, c: QuayCtx): void {
  standardQuay(w, c, { wall: 0x5a5f62, coping: 0x7c8082, light: COOL });
}
